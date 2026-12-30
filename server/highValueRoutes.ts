import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { getOrCreateSettingSecret, type DbClient } from './db.ts';
import {
  createAndSendStampOtp,
  hasAnyConfiguredEmailSender,
  notifyVendorPaymentReceived,
  verifyAndConsumeStampOtp,
  type PortalMailConfig,
} from './mailer.ts';
import {
  sanitizeSlipDetails,
  verifySlipRecipient,
  type ExpectedRecipientHints,
} from './slipReader.ts';
import { sendAdminPushNotification } from './push.ts';
import {
  buildDailyStampReport,
  getPktDateParts,
  getVendorLedgerBalance,
  recordStampIssuanceLog,
} from './stampLog.ts';
import { sendTelegramAdminAlert } from './telegram.ts';

interface SessionPayload {
  uid: string;
  role: 'admin' | 'vendor';
  sid: string;
  exp: number;
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

type AsyncHandler = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>;

export interface HighValueRouteDeps {
  db: DbClient;
  wrap: (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) => void;
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void;
  getPortalConfig: () => Promise<PortalMailConfig & Record<string, unknown>>;
  validateSlipImage: (raw: unknown) => string;
  formatCnicDisplay: (raw: string) => string;
  mapVendorRow: (row: Record<string, unknown>, includeDocs?: boolean) => Promise<unknown>;
  extractExpectedRecipientHints: (cfg: Record<string, unknown>) => ExpectedRecipientHints;
  generateQrForAmount: (amount: number, cfg: Record<string, unknown>) => Promise<string>;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function underThousandToWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]);
    n %= 10;
  }
  if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

export function fullNumberToWordsPKR(num: number): string {
  let n = Math.floor(Math.max(0, num));
  if (n === 0) return 'Zero Rupees Only';
  const parts: string[] = [];
  if (n >= 10_000_000) {
    parts.push(`${underThousandToWords(Math.floor(n / 10_000_000))} Crore`);
    n %= 10_000_000;
  }
  if (n >= 100_000) {
    parts.push(`${underThousandToWords(Math.floor(n / 100_000))} Lakh`);
    n %= 100_000;
  }
  if (n >= 1000) {
    parts.push(`${underThousandToWords(Math.floor(n / 1000))} Thousand`);
    n %= 1000;
  }
  if (n > 0) {
    parts.push(underThousandToWords(n));
  }
  return `${parts.join(' ')} Rupees Only`;
}

function formatPktDateTime(date: Date): string {
  const pkt = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const dd = String(pkt.getUTCDate()).padStart(2, '0');
  const mm = String(pkt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = pkt.getUTCFullYear();
  let hours = pkt.getUTCHours();
  const minutes = String(pkt.getUTCMinutes()).padStart(2, '0');
  const seconds = String(pkt.getUTCSeconds()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours %= 12;
  if (hours === 0) hours = 12;
  return `${dd}/${mm}/${yyyy} ${String(hours).padStart(2, '0')}:${minutes}:${seconds} ${ampm}`;
}

function formatPktValidityDate(date: Date, addDays = 10): string {
  const pkt = new Date(date.getTime() + 5 * 60 * 60 * 1000 + addDays * 24 * 60 * 60 * 1000);
  const dd = String(pkt.getUTCDate()).padStart(2, '0');
  const mm = String(pkt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = pkt.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function generateHvChallanId(): string {
  const year = new Date().getUTCFullYear();
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `${year}${hex}`;
}

function generatePsid(): string {
  const prefix = '4017';
  let rest = '';
  for (let i = 0; i < 13; i++) {
    rest += String(crypto.randomInt(0, 10));
  }
  return prefix + rest;
}

function generateHvStampId(prefix: string, cityCode: string): string {
  const cleanPrefix = (prefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
  const cleanCity = (cityCode || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
  const hex = crypto.randomBytes(7).toString('hex').toUpperCase();
  return `HV-${cleanPrefix}-${cleanCity}-${hex}`;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  try {
    if (!raw || typeof raw !== 'string') return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const HIGH_VALUE_SERVICE_FEE = 15;

function mapHvChallanRow(row: Record<string, unknown>) {
  const denomination = Number(row.denomination) || 0;
  const serviceFee = HIGH_VALUE_SERVICE_FEE;
  const totalPayable = denomination > 0 ? denomination + serviceFee : 0;
  return {
    id: String(row.id),
    psid: String(row.psid || ''),
    vendorUid: String(row.vendor_uid),
    vendorName: String(row.vendor_name || ''),
    vendorCode: String(row.vendor_code || ''),
    vendorPhone: String(row.vendor_phone || ''),
    vendorCnic: String(row.vendor_cnic || ''),
    stampType: String(row.stamp_type) === 'Judicial' ? ('Judicial' as const) : ('Non-Judicial' as const),
    headOfAccount: String(row.head_of_account || 'B02701 (N.J.)'),
    district: String(row.district || ''),
    tehsil: String(row.tehsil || ''),
    denomination,
    serviceFee,
    totalPayable,
    amountInWords: String(row.amount_in_words || ''),
    purpose: String(row.purpose || ''),
    partyMode:
      String(row.party_mode) === 'single-party'
        ? ('single-party' as const)
        : ('two-party' as const),
    reason: String(row.reason || ''),
    contractAmount: Number(row.contract_amount) || 0,
    propertyAddress: String(row.property_address || ''),
    tenderedBy: String(row.tendered_by) === 'Agent' ? ('Agent' as const) : ('Self' as const),
    dutyPaidBy:
      String(row.duty_paid_by) === 'Second Party'
        ? ('Second Party' as const)
        : ('First Party' as const),
    agent: safeJsonParse(row.agent_json, null),
    firstParty: safeJsonParse(row.first_party_json, {
      name: '',
      relationType: 'S/O',
      relationName: '',
      cnic: '',
      phone: '',
      email: '',
      address: '',
    }),
    secondParty: safeJsonParse(row.second_party_json, {
      name: '',
      relationType: 'S/O',
      relationName: '',
      cnic: '',
      phone: '',
      email: '',
      address: '',
    }),
    paymentMethod: String(row.payment_method || ''),
    transactionId: String(row.transaction_id || ''),
    senderAccount: String(row.sender_account || ''),
    slipImage: String(row.slip_image || ''),
    slipDetails: safeJsonParse(row.slip_meta_json, null),
    status: String(row.status || 'unpaid') as
      | 'unpaid'
      | 'pending'
      | 'approved'
      | 'rejected'
      | 'cancelled'
      | 'issued',
    stampId: String(row.stamp_id || ''),
    issuedAt: String(row.issued_at || ''),
    adminNote: String(row.admin_note || ''),
    printedOnDisplay: String(row.printed_on_display || ''),
    validTillDisplay: String(row.valid_till_display || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

const VALID_RELATIONS = new Set([
  'S/O',
  'D/O',
  'W/O',
  'F/O',
  'Guardian',
  'Representative From',
]);

export function registerHighValueRoutes(app: Express, deps: HighValueRouteDeps): void {
  const {
    db,
    wrap,
    requireAuth,
    requireAdmin,
    getPortalConfig,
    validateSlipImage,
    formatCnicDisplay,
    mapVendorRow,
    extractExpectedRecipientHints,
    generateQrForAmount,
  } = deps;

  async function signPartyToken(payload: {
    vendorUid: string;
    partyRole: 'first' | 'second' | 'agent';
    email: string;
  }): Promise<string> {
    const secret = await getOrCreateSettingSecret(db, 'hv_party_token_secret');
    const body = Buffer.from(
      JSON.stringify({
        vendorUid: payload.vendorUid,
        partyRole: payload.partyRole,
        email: payload.email.trim().toLowerCase(),
        exp: Date.now() + 30 * 60 * 1000,
      }),
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  async function verifyPartyToken(
    token: string,
    expectedVendorUid: string,
    expectedRole: 'first' | 'second' | 'agent',
    expectedEmail: string,
  ): Promise<boolean> {
    try {
      const parts = String(token || '').split('.');
      if (parts.length !== 2) return false;
      const secret = await getOrCreateSettingSecret(db, 'hv_party_token_secret');
      const expectedSig = crypto.createHmac('sha256', secret).update(parts[0]).digest('base64url');
      if (expectedSig.length !== parts[1].length) return false;
      if (!crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(parts[1]))) {
        return false;
      }
      const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        vendorUid?: string;
        partyRole?: string;
        email?: string;
        exp?: number;
      };
      if (!data.exp || data.exp < Date.now()) return false;
      return (
        data.vendorUid === expectedVendorUid &&
        data.partyRole === expectedRole &&
        data.email === expectedEmail.trim().toLowerCase()
      );
    } catch {
      return false;
    }
  }

  async function getUnlockedVendor(uid: string): Promise<Record<string, unknown> | null> {
    const row = await db.queryOne<Record<string, unknown>>('SELECT * FROM vendors WHERE uid = ?', [
      uid,
    ]);
    if (!row || String(row.status) !== 'active') return null;
    if (!Boolean(Number(row.high_value_enabled))) return null;
    return row;
  }

  async function attachHvQrs(rows: Record<string, unknown>[], cfg: Record<string, unknown>) {
    const mapped = rows.map(mapHvChallanRow);
    const uniqueAmounts = Array.from(
      new Set(mapped.map((c) => Math.floor(c.totalPayable)).filter((a) => a > 0)),
    );
    const qrCache = new Map<number, string>();
    for (const amt of uniqueAmounts) {
      try {
        qrCache.set(amt, await generateQrForAmount(amt, cfg));
      } catch {
        // leave empty if QR generation fails
      }
    }
    return mapped.map((c) => ({
      ...c,
      paymentQrForAmount: qrCache.get(Math.floor(c.totalPayable)) || '',
    }));
  }

  function sanitizePartyInput(raw: unknown, label: string) {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`${label} details are required.`);
    }
    const obj = raw as Record<string, unknown>;
    const name = String(obj.name || '').trim().slice(0, 120);
    const relationRaw = String(obj.relationType || 'S/O').trim();
    const relationType = VALID_RELATIONS.has(relationRaw) ? relationRaw : 'S/O';
    const relationName = String(obj.relationName || '').trim().slice(0, 120);
    const cnicDigits = String(obj.cnic || '').replace(/\D/g, '');
    const cnic = formatCnicDisplay(String(obj.cnic || ''));
    const phone = String(obj.phone || '').trim().slice(0, 30);
    const phoneDigits = phone.replace(/\D/g, '');
    const email = String(obj.email || '').trim().toLowerCase().slice(0, 120);
    const address = String(obj.address || '').trim().slice(0, 240);

    if (name.length < 2) throw new Error(`${label}: full name is required.`);
    if (relationName.length < 2) throw new Error(`${label}: relation / company name is required.`);
    if (cnicDigits.length !== 13) throw new Error(`${label}: valid 13-digit CNIC is required.`);
    if (phoneDigits.length < 10) throw new Error(`${label}: valid phone number is required.`);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`${label}: valid email address is required.`);
    }
    if (address.length < 3) throw new Error(`${label}: complete address is required.`);

    return {
      name,
      relationType: relationType as
        | 'S/O'
        | 'D/O'
        | 'W/O'
        | 'F/O'
        | 'Guardian'
        | 'Representative From',
      relationName,
      cnic,
      phone,
      email,
      address,
      verifiedAt: new Date().toISOString(),
    };
  }

  /* ==================== ADMIN ROUTES ==================== */

  app.patch(
    '/api/admin/vendors/:uid/high-value',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const enabled = Boolean(req.body?.enabled);
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT uid FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!row) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      if (enabled) {
        await db.execute(
          'UPDATE vendors SET high_value_enabled = 1, updated_at = ? WHERE uid = ?',
          [new Date().toISOString(), uid],
        );
      } else {
        await db.execute(
          'UPDATE vendors SET high_value_enabled = 0, high_value_free_access = 0, updated_at = ? WHERE uid = ?',
          [new Date().toISOString(), uid],
        );
      }
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      res.json({ ok: true, vendor: await mapVendorRow(updated!, true) });
    }),
  );

  app.patch(
    '/api/admin/vendors/:uid/high-value-free',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const enabled = Boolean(req.body?.enabled);
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT uid FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!row) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      if (enabled) {
        await db.execute(
          'UPDATE vendors SET high_value_enabled = 1, high_value_free_access = 1, updated_at = ? WHERE uid = ?',
          [new Date().toISOString(), uid],
        );
      } else {
        await db.execute(
          'UPDATE vendors SET high_value_free_access = 0, updated_at = ? WHERE uid = ?',
          [new Date().toISOString(), uid],
        );
      }
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      res.json({ ok: true, vendor: await mapVendorRow(updated!, true) });
    }),
  );

  app.get(
    '/api/admin/daily-stamp-report',
    requireAdmin,
    wrap(async (req, res) => {
      const vendorUid = String(req.query.vendorUid || '').trim();
      const date = String(req.query.date || '').trim();
      const categoryRaw = String(req.query.category || 'all').trim().toLowerCase();
      const category: 'all' | 'low' | 'high' =
        categoryRaw === 'low' || categoryRaw === 'high' ? categoryRaw : 'all';
      const q = String(req.query.q || '').trim();
      const report = await buildDailyStampReport(db, { vendorUid, date, category, q });
      res.json(report);
    }),
  );

  app.post(
    '/api/admin/vendor-ledger/payments',
    requireAdmin,
    wrap(async (req, res) => {
      const vendorUid = String(req.body?.vendorUid || '').trim();
      const amountPaid = Math.floor(Number(req.body?.amountPaid) || 0);
      const stampsCovered = Math.max(0, Math.floor(Number(req.body?.stampsCovered) || 0));
      const paymentMethod = String(req.body?.paymentMethod || 'Cash').trim().slice(0, 60) || 'Cash';
      const note = String(req.body?.note || '').trim().slice(0, 260);
      const linkedStampId = String(req.body?.linkedStampId || '').trim().slice(0, 80);

      if (!vendorUid) {
        res.status(400).json({ error: 'Please select a vendor.' });
        return;
      }
      if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
        res.status(400).json({ error: 'Enter a valid paid amount greater than Rs 0.' });
        return;
      }

      const vendorRow = await db.queryOne<Record<string, unknown>>(
        'SELECT uid, name, vendor_code, email FROM vendors WHERE uid = ?',
        [vendorUid],
      );
      if (!vendorRow) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const pkt = getPktDateParts(now);
      const payId = `PAY-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

      const outcome = await db.transaction(async (tx) => {
        if (linkedStampId) {
          const logRow = await tx.queryOne<{
            stamp_id: string;
            vendor_uid: string;
            payment_settled: number | string;
          }>(
            'SELECT stamp_id, vendor_uid, payment_settled FROM stamp_issuance_logs WHERE stamp_id = ?',
            [linkedStampId],
          );
          if (!logRow || String(logRow.vendor_uid) !== vendorUid) {
            return { error: 'Stamp log entry not found for this vendor.', status: 404 } as const;
          }
          if (Boolean(Number(logRow.payment_settled))) {
            return { error: 'This stamp is already marked as paid.', status: 400 } as const;
          }
        }

        const before = await getVendorLedgerBalance(tx, vendorUid);
        const balanceAfter = before.remainingBalance - amountPaid;

        await tx.execute(
          `INSERT INTO vendor_ledger_payments (
            id, vendor_uid, vendor_name, vendor_code,
            amount_paid, stamps_covered, payment_method, note, linked_stamp_id,
            paid_date, paid_time_display, paid_at_display,
            due_before, balance_after, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            payId,
            vendorUid,
            String(vendorRow.name || ''),
            String(vendorRow.vendor_code || ''),
            amountPaid,
            stampsCovered || (linkedStampId ? 1 : 0),
            paymentMethod,
            note,
            linkedStampId,
            pkt.logDate,
            pkt.timeDisplay,
            pkt.fullDisplay,
            before.remainingBalance,
            balanceAfter,
            nowIso,
          ],
        );

        if (linkedStampId) {
          await tx.execute(
            'UPDATE stamp_issuance_logs SET payment_settled = 1, payment_settled_at = ? WHERE stamp_id = ? AND vendor_uid = ?',
            [pkt.fullDisplay, linkedStampId, vendorUid],
          );
        }

        const after = await getVendorLedgerBalance(tx, vendorUid);
        const remainingText =
          after.remainingBalance > 0
            ? `Remaining Balance: Rs ${after.remainingBalance.toLocaleString()}/-`
            : after.remainingBalance < 0
            ? `Advance Credit: Rs ${Math.abs(after.remainingBalance).toLocaleString()}/-`
            : 'Remaining Balance: Rs 0/- (Cleared)';

        const notifId = `NTF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
        const notifTitle = `Payment Received: Rs ${amountPaid.toLocaleString()}/-`;
        const notifMessage = `Aap ne Rs ${amountPaid.toLocaleString()}/- pay kar diye hain (${paymentMethod}${linkedStampId ? ` · Stamp ${linkedStampId}` : ''}${stampsCovered > 0 ? ` · ${stampsCovered} stamps` : ''}). ${remainingText}. Total Paid: Rs ${after.totalPaid.toLocaleString()}/- / Total Due: Rs ${after.totalPayableDue.toLocaleString()}/-. Time: ${pkt.fullDisplay}${note ? ` · Note: ${note}` : ''}`;

        await tx.execute(
          `INSERT INTO vendor_notifications (id, vendor_uid, type, title, message, meta_json, dismissed, dismissed_at, created_at)
           VALUES (?, ?, 'payment_received', ?, ?, '', 0, '', ?)`,
          [notifId, vendorUid, notifTitle, notifMessage, nowIso],
        );

        return {
          status: 201,
          before,
          after,
          payment: {
            id: payId,
            vendorUid,
            vendorName: String(vendorRow.name || ''),
            vendorCode: String(vendorRow.vendor_code || ''),
            amountPaid,
            stampsCovered: stampsCovered || (linkedStampId ? 1 : 0),
            paymentMethod,
            note,
            linkedStampId,
            paidDate: pkt.logDate,
            paidTimeDisplay: pkt.timeDisplay,
            paidAtDisplay: pkt.fullDisplay,
            dueBefore: before.remainingBalance,
            balanceAfter: after.remainingBalance,
            createdAt: nowIso,
          },
        } as const;
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      let emailSent = false;
      let emailError = '';
      const vendorEmail = String(vendorRow.email || '').trim();
      if (vendorEmail) {
        try {
          const cfg = await getPortalConfig();
          const mailRes = await notifyVendorPaymentReceived(db, cfg, {
            name: String(vendorRow.name || ''),
            email: vendorEmail,
            vendorCode: String(vendorRow.vendor_code || ''),
            amountPaid,
            stampsCovered: outcome.payment.stampsCovered,
            totalPayable: outcome.after.totalPayableDue,
            totalPaid: outcome.after.totalPaid,
            remainingBalance: outcome.after.remainingBalance,
            paymentMethod,
            note,
            linkedStampId,
            timeDisplay: pkt.fullDisplay,
          });
          emailSent = Boolean(mailRes.sent);
          emailError = mailRes.sent ? '' : mailRes.error || '';
        } catch (err) {
          emailError = err instanceof Error ? err.message : 'Email send failed.';
        }
      }

      res.status(201).json({
        ok: true,
        payment: outcome.payment,
        totals: outcome.after,
        notificationCreated: true,
        emailSent,
        emailError,
      });
    }),
  );

  app.delete(
    '/api/admin/vendor-ledger/payments/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const outcome = await db.transaction(async (tx) => {
        const row = await tx.queryOne<{ id: string; linked_stamp_id: string; vendor_uid: string }>(
          'SELECT id, linked_stamp_id, vendor_uid FROM vendor_ledger_payments WHERE id = ?',
          [id],
        );
        if (!row) {
          return { error: 'Payment entry not found.', status: 404 } as const;
        }
        await tx.execute('DELETE FROM vendor_ledger_payments WHERE id = ?', [id]);
        if (row.linked_stamp_id) {
          await tx.execute(
            "UPDATE stamp_issuance_logs SET payment_settled = 0, payment_settled_at = '' WHERE stamp_id = ? AND vendor_uid = ?",
            [String(row.linked_stamp_id), String(row.vendor_uid)],
          );
        }
        return { ok: true, id } as const;
      });
      if ('error' in outcome) {
        res.status(outcome.status ?? 404).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    }),
  );

  app.get(
    '/api/admin/high-value-challans',
    requireAdmin,
    wrap(async (req, res) => {
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const status = String(req.query.status || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();

      const where: string[] = [];
      const params: unknown[] = [];
      if (['unpaid', 'pending', 'approved', 'issued', 'rejected'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        where.push(
          '(LOWER(id) LIKE ? OR LOWER(psid) LIKE ? OR LOWER(COALESCE(stamp_id, \'\')) LIKE ? OR LOWER(vendor_name) LIKE ? OR LOWER(vendor_code) LIKE ? OR LOWER(first_party_json) LIKE ? OR LOWER(second_party_json) LIKE ?)',
        );
        params.push(like, like, like, like, like, like, like);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRow = await db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM high_value_challans ${whereSql}`,
        params,
      );
      const total = Number(countRow?.cnt) || 0;
      const rows = await db.queryAll<Record<string, unknown>>(
        `SELECT * FROM high_value_challans ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );
      const nextOffset = offset + rows.length;
      res.json({
        challans: rows.map(mapHvChallanRow),
        total,
        hasMore: nextOffset < total,
        nextOffset,
      });
    }),
  );

  app.post(
    '/api/admin/high-value-challans/:id/approve',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row) {
        res.status(404).json({ error: 'High-value challan not found.' });
        return;
      }
      if (String(row.status) !== 'pending' && String(row.status) !== 'unpaid') {
        res.status(400).json({ error: 'Only unpaid or pending challans can be marked paid.' });
        return;
      }
      const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);
      const now = new Date().toISOString();
      await db.execute(
        "UPDATE high_value_challans SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?",
        [adminNote, now, id],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      res.json({ ok: true, challan: mapHvChallanRow(updated!) });
    }),
  );

  app.post(
    '/api/admin/high-value-challans/:id/reject',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row) {
        res.status(404).json({ error: 'High-value challan not found.' });
        return;
      }
      if (String(row.status) === 'issued') {
        res.status(400).json({ error: 'Cannot reject a challan whose stamp is already issued.' });
        return;
      }
      const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);
      const now = new Date().toISOString();
      await db.execute(
        "UPDATE high_value_challans SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?",
        [adminNote, now, id],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      res.json({ ok: true, challan: mapHvChallanRow(updated!) });
    }),
  );

  app.delete(
    '/api/admin/high-value-challans/:id/slip',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ id: string }>(
        'SELECT id FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row) {
        res.status(404).json({ error: 'High-value challan not found.' });
        return;
      }
      await db.execute(
        "UPDATE high_value_challans SET slip_image = '', updated_at = ? WHERE id = ?",
        [new Date().toISOString(), id],
      );
      res.json({ ok: true, id });
    }),
  );

  /* ==================== VENDOR HIGH-VALUE ROUTES ==================== */

  app.post(
    '/api/vendor/high-value/party/send-otp',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const partyRole: 'first' | 'second' | 'agent' =
        req.body?.partyRole === 'agent'
          ? 'agent'
          : req.body?.partyRole === 'second'
          ? 'second'
          : 'first';
      const roleLabel =
        partyRole === 'agent' ? 'Agent' : partyRole === 'second' ? 'Second Party' : 'First Party';
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: `Enter a valid email address for the ${roleLabel}.` });
        return;
      }
      const cfg = await getPortalConfig();
      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error: 'Email OTP service is not configured by Admin yet. Please ask Admin to configure a sender email.',
        });
        return;
      }
      const amount = Number(req.body?.denomination) || 500;
      const result = await createAndSendStampOtp(db, cfg, {
        vendorUid: String(vendorRow.uid),
        vendorName: String(vendorRow.name),
        vendorCode: String(vendorRow.vendor_code),
        targetEmail: email,
        amount,
        applicantName: String(req.body?.name || '').trim() || roleLabel,
        applicantCnic: formatCnicDisplay(String(req.body?.cnic || '')),
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send OTP email.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/vendor/high-value/party/verify-otp',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const partyRole: 'first' | 'second' | 'agent' =
        req.body?.partyRole === 'agent'
          ? 'agent'
          : req.body?.partyRole === 'second'
          ? 'second'
          : 'first';
      const email = String(req.body?.email || '').trim().toLowerCase();
      const otp = String(req.body?.otp || '').replace(/\D/g, '').slice(0, 6);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (otp.length !== 6) {
        res.status(400).json({ error: 'Enter the 6-digit OTP code sent to the email.' });
        return;
      }
      const check = await verifyAndConsumeStampOtp(db, String(vendorRow.uid), email, otp);
      if (!check.ok) {
        res.status(400).json({ error: check.error || 'Invalid or expired OTP code.' });
        return;
      }
      const partyToken = await signPartyToken({
        vendorUid: String(vendorRow.uid),
        partyRole,
        email,
      });
      res.json({ ok: true, partyToken });
    }),
  );

  app.get(
    '/api/vendor/high-value/challans',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const q = String(req.query.q || '').trim().toLowerCase();
      const status = String(req.query.status || '').trim().toLowerCase();

      const where: string[] = ['vendor_uid = ?'];
      const params: unknown[] = [req.session.uid];
      if (['unpaid', 'pending', 'approved', 'issued', 'rejected'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        where.push(
          '(LOWER(id) LIKE ? OR LOWER(psid) LIKE ? OR LOWER(COALESCE(stamp_id, \'\')) LIKE ? OR LOWER(first_party_json) LIKE ? OR LOWER(second_party_json) LIKE ?)',
        );
        params.push(like, like, like, like, like);
      }

      const whereSql = `WHERE ${where.join(' AND ')}`;
      const countRow = await db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM high_value_challans ${whereSql}`,
        params,
      );
      const total = Number(countRow?.cnt) || 0;
      const rows = await db.queryAll<Record<string, unknown>>(
        `SELECT * FROM high_value_challans ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      );
      const cfg = await getPortalConfig();
      const nextOffset = offset + rows.length;
      res.json({
        challans: await attachHvQrs(rows, cfg),
        total,
        hasMore: nextOffset < total,
        nextOffset,
      });
    }),
  );

  app.get(
    '/api/vendor/high-value/challans/lookup/:query',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const q = String(req.params.query || '').trim().toUpperCase();
      if (!q || q.length < 4) {
        res.status(400).json({ error: 'Enter a valid Challan ID or PSID.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE vendor_uid = ? AND (UPPER(id) = ? OR psid = ?) LIMIT 1',
        [req.session.uid, q, q],
      );
      if (!row) {
        res.status(404).json({ error: `No high-value challan found for "${q}".` });
        return;
      }
      const cfg = await getPortalConfig();
      const [withQr] = await attachHvQrs([row], cfg);
      res.json({ challan: withQr });
    }),
  );

  app.post(
    '/api/vendor/high-value/challans',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }

      const stampType: 'Non-Judicial' | 'Judicial' =
        req.body?.stampType === 'Judicial' ? 'Judicial' : 'Non-Judicial';
      const headOfAccount = stampType === 'Judicial' ? 'B02702 (J.)' : 'B02701 (N.J.)';
      const district = String(req.body?.district || '').trim().slice(0, 80);
      const tehsil = String(req.body?.tehsil || '').trim().slice(0, 80);
      const denomination = Math.floor(Number(req.body?.denomination) || 0);
      const purpose = String(req.body?.purpose || '').trim().slice(0, 220);
      const partyMode: 'two-party' | 'single-party' =
        req.body?.partyMode === 'single-party' ? 'single-party' : 'two-party';
      const reason = String(req.body?.reason || '').trim().slice(0, 500);
      const contractAmount = Math.max(0, Math.floor(Number(req.body?.contractAmount) || 0));
      const propertyAddress = String(req.body?.propertyAddress || '').trim().slice(0, 200);
      const tenderedBy: 'Self' | 'Agent' = req.body?.tenderedBy === 'Agent' ? 'Agent' : 'Self';
      const dutyPaidBy: 'First Party' | 'Second Party' =
        partyMode === 'single-party'
          ? 'First Party'
          : req.body?.dutyPaidBy === 'Second Party'
          ? 'Second Party'
          : 'First Party';

      if (district.length < 2) {
        res.status(400).json({ error: 'District is required.' });
        return;
      }
      if (tehsil.length < 2) {
        res.status(400).json({ error: 'Tehsil is required.' });
        return;
      }
      const singlePartyAllowed = new Set([100, 200, 300, 500, 1000, 1200, 2000, 3000]);
      if (partyMode === 'single-party') {
        if (!singlePartyAllowed.has(denomination)) {
          res.status(400).json({
            error:
              'Select a valid denomination for single-party stamp (Rs 100, 200, 300, 500, 1000, 1200, 2000, or 3000).',
          });
          return;
        }
      } else if (!Number.isFinite(denomination) || denomination < 500 || denomination > 5_000_000) {
        res.status(400).json({ error: 'Select a valid high-value denomination (Rs 500 or higher).' });
        return;
      }
      if (purpose.length < 3) {
        res.status(400).json({ error: 'Purpose / Deed description is required.' });
        return;
      }
      if (partyMode === 'single-party' && reason.length < 2) {
        res.status(400).json({ error: 'Reason is required for a single-party high-value stamp.' });
        return;
      }

      let agentObj: {
        name: string;
        fatherName: string;
        cnic: string;
        phone: string;
        email: string;
        verifiedAt: string;
      } | null = null;
      if (tenderedBy === 'Agent') {
        const rawAgent = (req.body?.agent || {}) as Record<string, unknown>;
        const aName = String(rawAgent.name || '').trim().slice(0, 100);
        const aFather = String(rawAgent.fatherName || '').trim().slice(0, 100);
        const aCnicDigits = String(rawAgent.cnic || '').replace(/\D/g, '');
        const aCnic = formatCnicDisplay(String(rawAgent.cnic || ''));
        const aPhone = String(rawAgent.phone || '').trim().slice(0, 30);
        const aEmail = String(rawAgent.email || '').trim().toLowerCase().slice(0, 120);
        if (
          aName.length < 2 ||
          aFather.length < 2 ||
          aCnicDigits.length !== 13 ||
          aPhone.replace(/\D/g, '').length < 10
        ) {
          res.status(400).json({
            error: 'Complete Agent Name, Father Name, 13-digit CNIC, and Phone Number are required.',
          });
          return;
        }
        if (!aEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(aEmail)) {
          res.status(400).json({
            error: 'Valid Agent Gmail / Email address is required for OTP verification.',
          });
          return;
        }
        const agentOk = await verifyPartyToken(
          String(req.body?.agentToken || ''),
          String(vendorRow.uid),
          'agent',
          aEmail,
        );
        if (!agentOk) {
          res.status(400).json({
            error: 'Agent email OTP verification has expired or is missing. Please verify Agent email first.',
          });
          return;
        }
        agentObj = {
          name: aName,
          fatherName: aFather,
          cnic: aCnic,
          phone: aPhone,
          email: aEmail,
          verifiedAt: new Date().toISOString(),
        };
      }

      let firstParty: ReturnType<typeof sanitizePartyInput>;
      let secondParty: ReturnType<typeof sanitizePartyInput> = {
        name: '',
        relationType: 'S/O',
        relationName: '',
        cnic: '',
        phone: '',
        email: '',
        address: '',
        verifiedAt: '',
      };
      try {
        firstParty = sanitizePartyInput(
          req.body?.firstParty,
          partyMode === 'single-party' ? 'Applicant' : 'First Party',
        );
        if (partyMode === 'two-party') {
          secondParty = sanitizePartyInput(req.body?.secondParty, 'Second Party');
        }
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid party details.' });
        return;
      }

      const firstPartyOk = await verifyPartyToken(
        String(req.body?.firstPartyToken || ''),
        String(vendorRow.uid),
        'first',
        firstParty.email,
      );
      if (!firstPartyOk) {
        res.status(400).json({
          error:
            partyMode === 'single-party'
              ? 'Applicant email OTP verification has expired or is missing. Please verify email first.'
              : 'First Party email OTP verification has expired or is missing. Please verify First Party email first.',
        });
        return;
      }

      if (partyMode === 'two-party') {
        const secondPartyOk = await verifyPartyToken(
          String(req.body?.secondPartyToken || ''),
          String(vendorRow.uid),
          'second',
          secondParty.email,
        );
        if (!secondPartyOk) {
          res.status(400).json({
            error: 'Second Party email OTP verification has expired or is missing. Please verify Second Party email first.',
          });
          return;
        }
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const id = generateHvChallanId();
      const psid = generatePsid();
      const amountInWords = fullNumberToWordsPKR(denomination);
      const printedOnDisplay = formatPktDateTime(now);
      const validTillDisplay = formatPktValidityDate(now, 10);
      const cfg = await getPortalConfig();
      const hasFreeAccess = Boolean(Number(vendorRow.high_value_free_access));
      const directStampId = hasFreeAccess
        ? generateHvStampId(String(cfg.provincePrefix || 'PB'), String(vendorRow.city_code || 'MLT'))
        : '';

      await db.execute(
        `INSERT INTO high_value_challans (
          id, psid, vendor_uid, vendor_name, vendor_code, vendor_phone, vendor_cnic,
          stamp_type, head_of_account, district, tehsil, denomination, amount_in_words,
          purpose, party_mode, reason, contract_amount, property_address, tendered_by, duty_paid_by, agent_json,
          first_party_json, second_party_json, payment_method, transaction_id,
          sender_account, slip_image, slip_meta_json, status, stamp_id, issued_at,
          admin_note, printed_on_display, valid_till_display, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          '', '', '', ?, ?, ?,
          ?, ?, ?, ?, ?
        )`,
        [
          id,
          psid,
          String(vendorRow.uid),
          String(vendorRow.name),
          String(vendorRow.vendor_code),
          String(vendorRow.phone),
          String(vendorRow.cnic_display),
          stampType,
          headOfAccount,
          district,
          tehsil,
          denomination,
          amountInWords,
          purpose,
          partyMode,
          reason,
          contractAmount,
          propertyAddress,
          tenderedBy,
          dutyPaidBy,
          agentObj ? JSON.stringify(agentObj) : '',
          JSON.stringify(firstParty),
          JSON.stringify(secondParty),
          hasFreeAccess ? 'Direct Free Access (Admin Enabled)' : '',
          hasFreeAccess ? 'DIRECT-FREE' : '',
          hasFreeAccess ? 'issued' : 'unpaid',
          directStampId,
          hasFreeAccess ? nowIso : '',
          hasFreeAccess ? 'Issued directly without payment/approval (vendor free access).' : '',
          printedOnDisplay,
          validTillDisplay,
          nowIso,
          nowIso,
        ],
      );

      if (hasFreeAccess && directStampId) {
        await recordStampIssuanceLog(db, {
          vendorUid: String(vendorRow.uid),
          vendorName: String(vendorRow.name),
          vendorCode: String(vendorRow.vendor_code),
          category: 'high',
          accessMode: 'direct_free',
          stampId: directStampId,
          challanId: id,
          psid,
          amount: denomination,
          partyMode,
          purpose,
          reason,
          applicantName: firstParty.name,
          applicantCnic: firstParty.cnic,
          secondPartyName: partyMode === 'two-party' ? secondParty.name : '',
          issuedAtIso: nowIso,
        });
      }

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      const [withQr] = await attachHvQrs([created!], cfg);
      const modeLabel = partyMode === 'single-party' ? 'Single-Party' : 'Two-Party';
      if (hasFreeAccess) {
        void sendAdminPushNotification(db, {
          title: 'High-Value Stamp Issued (Direct Free)',
          body: `${String(vendorRow.name)} directly issued Rs ${denomination.toLocaleString()}/- (${modeLabel}) · ${directStampId}.`,
          url: '/?page=admin-stamps',
          tag: `hv-free-${directStampId}`,
        });
        void sendTelegramAdminAlert(db, {
          title: '⚡ High-Value Stamp Issued (Direct Free Access)',
          lines: [
            `Vendor: ${String(vendorRow.name)} (${String(vendorRow.vendor_code)})`,
            `Serial: ${directStampId}`,
            `Challan: ${id}`,
            `Amount: Rs ${denomination.toLocaleString()}/-`,
            `Mode: ${modeLabel}`,
            `Purpose: ${purpose}`,
          ],
        });
      } else {
        void sendAdminPushNotification(db, {
          title: 'New High-Value Challan Created',
          body: `${String(vendorRow.name)} created Challan ${id} for Rs ${denomination.toLocaleString()}/- (${modeLabel}).`,
          url: '/?page=admin-hv-challans',
          tag: `hv-new-${id}`,
        });
        void sendTelegramAdminAlert(db, {
          title: '🏛 New High-Value Challan Created',
          lines: [
            `Challan: ${id}`,
            `PSID: ${String(withQr.psid || '')}`,
            `Vendor: ${String(vendorRow.name)}`,
            `Amount: Rs ${denomination.toLocaleString()}/-`,
            `Mode: ${modeLabel}`,
          ],
        });
      }
      res.status(201).json({ challan: withQr, directIssued: hasFreeAccess });
    }),
  );

  app.post(
    '/api/vendor/high-value/challans/:id/parse-slip',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ vendor_uid: string; status: string }>(
        'SELECT vendor_uid, status FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row || String(row.vendor_uid) !== req.session.uid) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      const extracted = sanitizeSlipDetails(req.body?.slipDetails);
      if (!extracted) {
        res.json({ ok: true, details: null });
        return;
      }
      const cfg = await getPortalConfig();
      const check = verifySlipRecipient(extracted, extractExpectedRecipientHints(cfg));
      res.json({
        ok: true,
        details: {
          ...extracted,
          recipientCheck: check.status,
          recipientCheckMessage: check.message,
        },
      });
    }),
  );

  app.post(
    '/api/vendor/high-value/challans/:id/pay',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ? AND vendor_uid = ?',
        [id, req.session.uid],
      );
      if (!row) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      if (String(row.status) !== 'unpaid' && String(row.status) !== 'rejected') {
        res.status(400).json({ error: 'Only unpaid or rejected challans accept payment proof.' });
        return;
      }

      let slipImage = '';
      try {
        slipImage = validateSlipImage(req.body?.slipImage);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid slip image.' });
        return;
      }
      const transactionId = String(req.body?.transactionId || '').trim().slice(0, 80);
      const senderAccount = String(req.body?.senderAccount || '').trim().slice(0, 80);
      const paymentMethod =
        String(req.body?.paymentMethod || 'Scan to Pay (QR Code)').trim().slice(0, 60) ||
        'Scan to Pay (QR Code)';

      const cfg = await getPortalConfig();
      const rawSlipDetails = sanitizeSlipDetails(req.body?.slipDetails);
      const slipDetails = rawSlipDetails
        ? (() => {
            const check = verifySlipRecipient(rawSlipDetails, extractExpectedRecipientHints(cfg));
            return {
              ...rawSlipDetails,
              recipientCheck: check.status,
              recipientCheckMessage: check.message,
            };
          })()
        : null;

      if (!slipImage && !transactionId && !slipDetails?.transactionId) {
        res.status(400).json({ error: 'Please upload your payment slip for proof.' });
        return;
      }

      const now = new Date().toISOString();
      await db.execute(
        `UPDATE high_value_challans
         SET payment_method = ?, transaction_id = ?, sender_account = ?, slip_image = ?, slip_meta_json = ?, status = 'pending', admin_note = '', updated_at = ?
         WHERE id = ? AND vendor_uid = ?`,
        [
          slipDetails?.bankOrApp || paymentMethod,
          transactionId || slipDetails?.transactionId || 'SLIP-UPLOADED',
          senderAccount || slipDetails?.senderName || 'QR-PAY',
          slipImage,
          slipDetails ? JSON.stringify(slipDetails) : '',
          now,
          id,
          req.session.uid,
        ],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      const [withQr] = await attachHvQrs([updated!], cfg);
      void sendAdminPushNotification(db, {
        title: 'High-Value Payment Submitted',
        body: `${withQr.vendorName} paid Rs ${withQr.denomination.toLocaleString()}/- (+ Rs 15 fee) · PSID ${withQr.psid}.`,
        url: '/?page=admin-hv-challans',
        tag: `hv-paid-${withQr.id}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '💰 High-Value Payment Submitted',
        lines: [
          `Challan: ${withQr.id}`,
          `PSID: ${withQr.psid}`,
          `Vendor: ${withQr.vendorName}`,
          `Amount: Rs ${withQr.denomination.toLocaleString()}/- (+ Rs 15 fee)`,
          `TID: ${withQr.transactionId || 'SLIP-UPLOADED'}`,
          `Method: ${withQr.paymentMethod || 'N/A'}`,
        ],
        slipImage,
        action: { kind: 'hv_challan', id: String(withQr.id) },
      });
      res.json({ ok: true, challan: withQr });
    }),
  );

  app.post(
    '/api/vendor/high-value/challans/:id/issue',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await getUnlockedVendor(req.session.uid);
      if (!vendorRow) {
        res.status(403).json({ error: 'High-value stamp access is not unlocked for your ID.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ? AND vendor_uid = ?',
        [id, req.session.uid],
      );
      if (!row) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      if (String(row.status) === 'issued' && row.stamp_id) {
        const cfg = await getPortalConfig();
        const [withQr] = await attachHvQrs([row], cfg);
        res.json({ ok: true, challan: withQr });
        return;
      }
      const hasFreeAccess = Boolean(Number(vendorRow.high_value_free_access));
      const rowStatus = String(row.status);
      const canIssueDirectly = hasFreeAccess && (rowStatus === 'unpaid' || rowStatus === 'pending');
      if (rowStatus !== 'approved' && !canIssueDirectly) {
        res.status(400).json({
          error: 'This challan is not paid/approved yet. Please wait for Admin confirmation (up to 2 days).',
        });
        return;
      }

      const cfg = await getPortalConfig();
      const stampId = generateHvStampId(
        String(cfg.provincePrefix || 'PB'),
        String(vendorRow.city_code || 'MLT'),
      );
      const now = new Date().toISOString();
      if (canIssueDirectly) {
        await db.execute(
          "UPDATE high_value_challans SET status = 'issued', stamp_id = ?, issued_at = ?, payment_method = 'Direct Free Access (Admin Enabled)', transaction_id = 'DIRECT-FREE', updated_at = ? WHERE id = ? AND vendor_uid = ?",
          [stampId, now, now, id, req.session.uid],
        );
      } else {
        await db.execute(
          "UPDATE high_value_challans SET status = 'issued', stamp_id = ?, issued_at = ?, updated_at = ? WHERE id = ? AND vendor_uid = ?",
          [stampId, now, now, id, req.session.uid],
        );
      }
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM high_value_challans WHERE id = ?',
        [id],
      );
      const [withQr] = await attachHvQrs([updated!], cfg);
      const fpObj = withQr.firstParty as { name?: string; cnic?: string } | undefined;
      const spObj = withQr.secondParty as { name?: string } | undefined;
      await recordStampIssuanceLog(db, {
        vendorUid: String(vendorRow.uid),
        vendorName: String(withQr.vendorName || vendorRow.name),
        vendorCode: String(withQr.vendorCode || vendorRow.vendor_code),
        category: 'high',
        accessMode: canIssueDirectly ? 'direct_free' : 'paid_challan',
        stampId,
        challanId: String(withQr.id),
        psid: String(withQr.psid),
        amount: Number(withQr.denomination) || 0,
        partyMode: withQr.partyMode === 'single-party' ? 'single-party' : 'two-party',
        purpose: String(withQr.purpose || ''),
        reason: String(withQr.reason || ''),
        applicantName: String(fpObj?.name || ''),
        applicantCnic: String(fpObj?.cnic || ''),
        secondPartyName: withQr.partyMode === 'two-party' ? String(spObj?.name || '') : '',
        issuedAtIso: now,
      });
      const modeLabel =
        withQr.partyMode === 'single-party' ? 'Single-Party' : 'Two-Party';
      void sendAdminPushNotification(db, {
        title: canIssueDirectly ? 'High-Value Stamp Issued (Direct Free)' : 'High-Value E-Stamp Issued',
        body: `${withQr.vendorName} issued Rs ${withQr.denomination.toLocaleString()}/- (${modeLabel}) stamp ${stampId}.`,
        url: '/?page=admin-stamps',
        tag: `hv-stamp-${stampId}`,
      });
      void sendTelegramAdminAlert(db, {
        title: canIssueDirectly
          ? '⚡ High-Value E-Stamp Issued (Direct Free)'
          : '📜 High-Value E-Stamp Issued',
        lines: [
          `Vendor: ${withQr.vendorName} (${withQr.vendorCode})`,
          `Serial: ${stampId}`,
          `Amount: Rs ${withQr.denomination.toLocaleString()}/-`,
          `Mode: ${modeLabel}`,
          `PSID: ${withQr.psid}`,
        ],
      });
      res.json({ ok: true, challan: withQr });
    }),
  );
}
