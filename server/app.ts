import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import QRCode from 'qrcode';
import { buildEmvQrWithAmount, parseEmvTlv, validateEmvQrPayload } from '../src/utils/emvQr.ts';
import {
  createDbClient,
  getOrCreateSettingSecret,
  type DbClient,
  type DbExecutor,
} from './db.ts';
import {
  sanitizeSlipDetails,
  verifySlipRecipient,
  type ExpectedRecipientHints,
} from './slipReader.ts';
import { registerHighValueRoutes } from './highValueRoutes.ts';
import { recordStampIssuanceLog } from './stampLog.ts';
import {
  getAdminPushStatus,
  removeAdminPushSubscription,
  saveAdminPushSubscription,
  sendAdminPushNotification,
} from './push.ts';
import {
  detectTelegramChatIds,
  getTelegramStatusForAdmin,
  handleTelegramUpdate,
  saveTelegramConfig,
  sendTelegramAdminAlert,
  sendTelegramTestMessage,
  startTelegramPollingIfEnabled,
  verifyTelegramWebhookSecret,
  type TelegramActionHandlers,
} from './telegram.ts';
import {
  countActiveEmailSenders,
  createAndSendPasswordResetOtp,
  createAndSendProfileOtp,
  createAndSendRegistrationOtp,
  createAndSendStampOtp,
  hasAnyConfiguredEmailSender,
  listEmailLogs,
  listEmailLogsPaged,
  listSafeSenders,
  notifyApplicationSubmitted,
  notifyChallanApproved,
  notifyChallanRejected,
  notifyStampIssued,
  notifyVendorApproved,
  notifyVendorDeleted,
  notifyVendorRejected,
  notifyVendorWarning,
  sendTestSenderEmail,
  upsertEmailSender,
  verifyAndConsumePasswordResetOtp,
  verifyAndConsumeProfileOtp,
  verifyAndConsumeRegistrationOtp,
  verifyAndConsumeStampOtp,
} from './mailer.ts';

dotenv.config();

const COOKIE_NAME = 'estamp_session';

const DEFAULT_CONFIG = {
  portalName: 'e-Stamping',
  subTitle: 'PRIVATE ID — STAMP VENDOR PORTAL',
  helpline: '(042) 111-22-22-77 (Monday to Saturday 9:00 AM - 5:00 PM)',
  provincePrefix: 'PB',
  paymentMode: 'normal' as 'normal' | 'card',
  showAccountDetails: false,
  bankName: '',
  accountTitle: '',
  accountNumber: '',
  iban: '',
  cardPaymentTitle: 'Online Debit / Credit Card Checkout',
  cardCheckoutUrl: '',
  cardPrivateNote: '',
  paymentQrImage: '',
  paymentTillId: '',
  showPaymentTillId: false,
  baseQrPayload: '',
  baseQrDynamic: true,
  baseQrDecimals: 0 as 0 | 2,
  baseQrMerchantName: '',
  baseQrMerchantCity: '',
  baseQrReceiverName: '',
  howToPaySteps:
    '1. Select the number of Rs 100, Rs 200, and Rs 300 stamps you need to calculate your Total Payable amount.\n2. Click "Pay with Debit / Credit Card" (or use the merchant card checkout link provided) and complete payment for the exact Total Payable amount.\n3. Note down the Payment Reference / Auth ID from your card payment receipt.\n4. Enter your Reference ID or upload your receipt screenshot, then submit Challan 32-A for verification.',
  approvalNotice:
    'Uploading a slip is for proof only — transactions are manually verified (up to 2 days / 48 hours). Your requested stamp stock (Rs 100 / 200 / 300) will be credited once verification is complete.',
  instructions:
    'Scan the QR code printed above to pay the exact Total Payable amount, then upload your payment slip for proof only (verification takes up to 2 days / 48 hours).',
  contactEmail: 'estamp-support@vendor-portal.pk',
  requireStampEmailOtp: true,
  rate100: 50,
  rate200: 100,
  rate300: 150,
  ratesUpdatedAt: '',
  siteOffline: false,
  siteOfflineMessage:
    'The e-Stamping Portal is temporarily offline for scheduled maintenance. Please check back shortly.',
  siteOfflineAt: '',
  lowStampTemplate: {
    heading: 'E-STAMP',
    subHeading: '',
    urduNote:
      'نوٹ : یہ ایک پرائیویٹ آئی ڈی ہے۔ تاریخ اجرا سے سات دنوں تک قابل استعمال اور تصدیق کیو آر کوڈ سے ممکن ہے۔',
    qrPosition: 'top-right' as 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left',
    qrCaption: 'Scan for online verification',
    logoImage: '',
    logoSize: 14,
    logoPosition: 'left' as 'left' | 'center' | 'right',
    logoOffsetX: 0,
    logoOffsetY: 0,
    watermarkImage: '',
    showWatermark: false,
    watermarkOpacity: 15,
    watermarkSize: 88,
    watermarkPosition: 'center' as
      | 'top-left'
      | 'top-center'
      | 'top-right'
      | 'center-left'
      | 'center'
      | 'center-right'
      | 'bottom-left'
      | 'bottom-center'
      | 'bottom-right',
    watermarkOffsetX: 0,
    watermarkOffsetY: 0,
    dividerText: '',
    showPageNumbers: false,
    layoutOffsets: {} as Record<string, { x: number; y: number }>,
    layoutScales: {} as Record<string, number>,
  },
  highStampTemplate: {
    heading: 'E-STAMP',
    subHeading: '(PRIVATE VENDOR ID)',
    urduNote:
      'نوٹ : یہ ایک پرائیویٹ آئی ڈی ہے۔ تاریخ اجرا سے سات دنوں تک قابل استعمال اور تصدیق کیو آر کوڈ سے ممکن ہے۔',
    qrPosition: 'bottom-right' as 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left',
    qrCaption: '',
    logoImage: '',
    logoSize: 32,
    logoPosition: 'left' as 'left' | 'center' | 'right',
    logoOffsetX: 0,
    logoOffsetY: 0,
    watermarkImage: '',
    showWatermark: true,
    watermarkOpacity: 18,
    watermarkSize: 108,
    watermarkPosition: 'center' as
      | 'top-left'
      | 'top-center'
      | 'top-right'
      | 'center-left'
      | 'center'
      | 'center-right'
      | 'bottom-left'
      | 'bottom-center'
      | 'bottom-right',
    watermarkOffsetX: 0,
    watermarkOffsetY: 18,
    dividerText: 'Please Write Below This Line',
    showPageNumbers: true,
    layoutOffsets: {} as Record<string, { x: number; y: number }>,
    layoutScales: {} as Record<string, number>,
  },
  customIcons: {} as Record<string, string>,
};

function validateHttpsCheckoutUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  let parsed: URL;
  try {
    parsed = new URL(val);
  } catch {
    throw new Error('Card Payment Link must be a valid https:// URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Card Payment Link must start with https://');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('Card Payment Link cannot point to a private or local address.');
  }
  return parsed.toString().slice(0, 500);
}

function redactConfigForPublic(cfg: typeof DEFAULT_CONFIG, includePaymentForVendor = false) {
  const {
    cardPrivateNote: _omitPrivate,
    baseQrPayload: _omitBaseQr,
    baseQrDynamic: _omitBaseDyn,
    baseQrDecimals: _omitBaseDec,
    baseQrMerchantName: _omitBaseName,
    baseQrMerchantCity: _omitBaseCity,
    baseQrReceiverName: _omitBaseReceiver,
    ...rawRest
  } = cfg;
  const rest = {
    ...rawRest,
    hasBaseQr: Boolean(String(cfg.baseQrPayload || '').trim()),
    accountTitle:
      String(rawRest.accountTitle || '').trim() === 'Portal Administrator'
        ? 'e-Stamping Treasury Account'
        : rawRest.accountTitle,
    approvalNotice: String(rawRest.approvalNotice || '').replace(
      /\bafter Admin approval\b/gi,
      'once review is complete',
    ),
  };
  if (!includePaymentForVendor) {
    return {
      ...rest,
      showAccountDetails: false,
      bankName: '',
      accountTitle: '',
      accountNumber: '',
      iban: '',
      cardCheckoutUrl: '',
      paymentQrImage: '',
      paymentTillId: '',
      showPaymentTillId: false,
    };
  }
  const tillVisible = Boolean(cfg.showPaymentTillId);
  const redactedTill = {
    showPaymentTillId: tillVisible,
    paymentTillId: tillVisible ? cfg.paymentTillId : '',
  };
  if (cfg.paymentMode === 'card' || !cfg.showAccountDetails) {
    return {
      ...rest,
      ...redactedTill,
      showAccountDetails: false,
      bankName: '',
      accountTitle: '',
      accountNumber: '',
      iban: '',
    };
  }
  return {
    ...rest,
    ...redactedTill,
    showAccountDetails: true,
  };
}

function normalizeId(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

function normalizePhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function formatCnicDisplay(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 13) {
    return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
  }
  return String(raw || '').trim().toUpperCase();
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifySecret(secret: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const SESSION_IDLE_MS = 90 * 1000; // Auto-expires if tab dies/loses network without beacon
const TAB_CLOSE_GRACE_MS = 2000; // Grace window only for same-tab reload (F5)

interface SessionPayload {
  uid: string;
  role: 'admin' | 'vendor';
  sid: string;
  exp: number;
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function verifyMutationHeader(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  if (hasBearer || hasCustomHeader) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Forbidden request origin.' });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toPakistanTime(date: Date): Date {
  return new Date(date.getTime() + 5 * 60 * 60 * 1000);
}

function formatIssueDate(date: Date): string {
  const pkt = toPakistanTime(date);
  const day = String(pkt.getUTCDate()).padStart(2, '0');
  const month = MONTHS[pkt.getUTCMonth()];
  const year = pkt.getUTCFullYear();
  let hours = pkt.getUTCHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');
  const mm = String(pkt.getUTCMinutes()).padStart(2, '0');
  const ss = String(pkt.getUTCSeconds()).padStart(2, '0');
  return `${day}-${month}-${year} ${hh}:${mm}:${ss} ${ampm}`;
}

function formatValidityDate(issueDate: Date): string {
  const pktValidity = toPakistanTime(new Date(issueDate.getTime() + 7 * 24 * 60 * 60 * 1000));
  const day = String(pktValidity.getUTCDate()).padStart(2, '0');
  const month = MONTHS[pktValidity.getUTCMonth()];
  const year = pktValidity.getUTCFullYear();
  return `${day}-${month}-${year}`;
}

function numberToWordsPKR(num: number): string {
  const n = Math.floor(num);
  if (n === 100) return 'One Hundred Rupees Only';
  if (n === 200) return 'Two Hundred Rupees Only';
  if (n === 300) return 'Three Hundred Rupees Only';
  return `${n} Rupees Only`;
}

function generateStampId(prefix: string, cityCode: string): string {
  const hex = crypto.randomBytes(8).toString('hex').toUpperCase();
  const cleanPrefix = (prefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
  const cleanCity = (cityCode || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
  return `${cleanPrefix}-${cleanCity}-${hex}`;
}

function generateChallanId(): string {
  const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `CH-${y}${m}${d}-${hex}`;
}

function generateVendorCode(prefix: string, cityCode: string): string {
  const num = crypto.randomInt(10, 999);
  const cleanPrefix = (prefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
  const cleanCity = (cityCode || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
  return `${cleanPrefix}-${cleanCity}-${num}`;
}

function validateImageDataUrl(raw: unknown, label = 'Image', maxBytes = 600_000): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const trimmed = raw.trim();
  if (trimmed.length > maxBytes) {
    throw new Error(`${label} is too large. Please choose a smaller photo.`);
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    throw new Error(`${label} format is invalid. Upload JPG, PNG, or WebP.`);
  }
  return trimmed;
}

function validateSlipImage(raw: unknown): string {
  return validateImageDataUrl(raw, 'Payment slip image', 500_000);
}

function mapChallanRow(row: Record<string, unknown>) {
  const createdAt = String(row.created_at);
  const parsedDate = new Date(createdAt);
  return {
    id: String(row.id),
    vendorUid: String(row.vendor_uid),
    vendorName: String(row.vendor_name),
    vendorCode: String(row.vendor_code),
    vendorPhone: String(row.vendor_phone),
    vendorCnic: String(row.vendor_cnic),
    qty100: Number(row.qty_100) || 0,
    qty200: Number(row.qty_200) || 0,
    qty300: Number(row.qty_300) || 0,
    rate100: Number(row.rate_100) || 50,
    rate200: Number(row.rate_200) || 100,
    rate300: Number(row.rate_300) || 150,
    totalAmount: Number(row.total_amount) || 0,
    paymentMethod: String(row.payment_method),
    transactionId: String(row.transaction_id),
    senderAccount: String(row.sender_account),
    slipImage: String(row.slip_image || ''),
    slipDetails: (() => {
      const raw = String(row.slip_meta_json || '').trim();
      if (!raw) return null;
      try {
        return sanitizeSlipDetails(JSON.parse(raw));
      } catch {
        return null;
      }
    })(),
    note: String(row.note || ''),
    status: String(row.status) as 'unpaid' | 'pending' | 'approved' | 'rejected' | 'cancelled',
    adminNote: String(row.admin_note || ''),
    createdDisplay: Number.isNaN(parsedDate.getTime()) ? createdAt : formatIssueDate(parsedDate),
    createdAt,
    updatedAt: String(row.updated_at),
  };
}

const CHALLAN_PACK_LIST = [0, 1, 5, 7, 15, 20, 50] as const;
const ALLOWED_PACK_QTYS = new Set<number>(CHALLAN_PACK_LIST);

function computePackAmountCatalog(rate100: number, rate200: number, rate300: number) {
  const r100 = Math.max(1, Math.floor(Number(rate100) || 50));
  const r200 = Math.max(1, Math.floor(Number(rate200) || 100));
  const r300 = Math.max(1, Math.floor(Number(rate300) || 150));

  const map = new Map<number, { amount: number; isSinglePack: boolean; samplePacks: string[] }>();
  for (const q1 of CHALLAN_PACK_LIST) {
    for (const q2 of CHALLAN_PACK_LIST) {
      for (const q3 of CHALLAN_PACK_LIST) {
        if (q1 === 0 && q2 === 0 && q3 === 0) continue;
        const amount = q1 * r100 + q2 * r200 + q3 * r300;
        const nonZero = (q1 > 0 ? 1 : 0) + (q2 > 0 ? 1 : 0) + (q3 > 0 ? 1 : 0);
        const parts: string[] = [];
        if (q1 > 0) parts.push(`${q1}×Rs100`);
        if (q2 > 0) parts.push(`${q2}×Rs200`);
        if (q3 > 0) parts.push(`${q3}×Rs300`);
        const label = parts.join(' + ');

        const existing = map.get(amount);
        if (!existing) {
          map.set(amount, {
            amount,
            isSinglePack: nonZero === 1,
            samplePacks: [label],
          });
        } else {
          if (nonZero === 1) {
            existing.isSinglePack = true;
            existing.samplePacks.unshift(label);
          } else if (existing.samplePacks.length < 3) {
            existing.samplePacks.push(label);
          }
          if (existing.samplePacks.length > 3) {
            existing.samplePacks = existing.samplePacks.slice(0, 3);
          }
        }
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.amount - b.amount);
}

function mapVendorNotificationRow(row: Record<string, unknown>) {
  const createdAt = String(row.created_at || '');
  const parsedDate = new Date(createdAt);
  let meta: {
    oldRates: { 100: number; 200: number; 300: number };
    newRates: { 100: number; 200: number; 300: number };
    note?: string;
  } | null = null;
  if (row.meta_json) {
    try {
      meta = JSON.parse(String(row.meta_json));
    } catch {
      meta = null;
    }
  }
  const rawType = String(row.type || 'rate_update');
  const noteOnly = meta?.note ? ` Note: ${meta.note}` : '';
  const sanitizedMessage =
    rawType === 'rate_update'
      ? `Challan Form 32-A payable amounts have been updated. Open Generate Challan 32-A to view updated totals.${noteOnly}`
      : String(row.message || '').replace(
          /\bAdmin has updated the Private Vendor ID Challan 32-A stamp rates\b/gi,
          'Challan Form 32-A payable amounts have been updated',
        );
  return {
    id: String(row.id),
    vendorUid: String(row.vendor_uid),
    type: rawType,
    title: String(row.title || 'Challan 32-A Amounts Updated'),
    message: sanitizedMessage,
    meta: rawType === 'rate_update' ? null : meta,
    dismissed: Number(row.dismissed) === 1,
    dismissedAt: String(row.dismissed_at || ''),
    createdAt,
    createdDisplay: Number.isNaN(parsedDate.getTime()) ? createdAt : formatIssueDate(parsedDate),
  };
}

function mapStampRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    serialNo: Number(row.vendor_seq) || 0,
    vendorUid: String(row.vendor_uid),
    vendorInformation: String(row.vendor_information),
    type: String(row.type) as 'Low Denomination',
    amount: Number(row.amount) as 100 | 200 | 300,
    amountInWords: String(row.amount_in_words),
    description: String(row.description),
    applicantName: String(row.applicant_name),
    applicantCnic: String(row.applicant_cnic),
    relationType: String(row.relation_type) as
      | 'S/O'
      | 'D/O'
      | 'W/O'
      | 'F/O'
      | 'Guardian'
      | 'Representative From',
    relationName: String(row.relation_name),
    applicantContact: String(row.applicant_contact || ''),
    applicantEmail: String(row.applicant_email || ''),
    agent: String(row.agent),
    address: String(row.address),
    reason: String(row.reason),
    issueDateDisplay: String(row.issue_date_display),
    validityDateDisplay: String(row.validity_date_display),
    status: String(row.status) as 'valid' | 'cancelled',
    createdAt: String(row.created_at),
  };
}

type AsyncHandler = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void;

function wrap(fn: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };
}

async function buildApiApp(): Promise<express.Express> {
  const db: DbClient = await createDbClient();
  const envSessionSecret = (process.env.SESSION_SECRET || '').trim();
  const SESSION_SECRET =
    envSessionSecret.length >= 8
      ? envSessionSecret
      : await getOrCreateSettingSecret(db, 'session_signing_key');

  async function getPortalConfig(exec: DbExecutor = db) {
    const row = await exec.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
      'portal_config',
    ]);
    if (!row) return DEFAULT_CONFIG;
    try {
      return { ...DEFAULT_CONFIG, ...JSON.parse(row.value) };
    } catch {
      return DEFAULT_CONFIG;
    }
  }

  async function getActiveVendorNotifications(exec: DbExecutor, vendorUid: string) {
    const rows = await exec.queryAll<Record<string, unknown>>(
      'SELECT * FROM vendor_notifications WHERE vendor_uid = ? AND dismissed = 0 ORDER BY created_at DESC LIMIT 20',
      [vendorUid],
    );
    return rows.map(mapVendorNotificationRow);
  }

  async function getStoredAdminHash(): Promise<string | null> {
    const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
      'admin_cnic_hash',
    ]);
    return row?.value || null;
  }

  async function isAdminConfigured(): Promise<boolean> {
    const envAdmin = normalizeId(process.env.ADMIN_ACCESS_CNIC || '');
    if (envAdmin.length >= 4) return true;
    return Boolean(await getStoredAdminHash());
  }

  async function matchesAdminSecret(rawIdentifier: string): Promise<boolean> {
    const normalized = normalizeId(rawIdentifier);
    if (normalized.length < 4) return false;

    const envAdmin = normalizeId(process.env.ADMIN_ACCESS_CNIC || '');
    if (envAdmin.length >= 4) {
      const a = Buffer.from(normalized, 'utf8');
      const b = Buffer.from(envAdmin, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
      return false;
    }

    const storedHash = await getStoredAdminHash();
    if (!storedHash) return false;
    return verifySecret(normalized, storedHash);
  }

  function createCaptchaChallenge(): { token: string; svgDataUrl: string } {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const exp = Date.now() + 25 * 60 * 1000;
    const payload = Buffer.from(JSON.stringify({ code, exp }), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`cap:${payload}`)
      .digest('base64url');
    const token = `${payload}.${sig}`;

    const chars = code
      .split('')
      .map((ch, idx) => {
        const x = 22 + idx * 28;
        const y = 30 + crypto.randomInt(-5, 6);
        const rot = crypto.randomInt(-16, 17);
        return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-family="monospace" font-size="23" font-weight="bold" fill="#1a4d2c">${ch}</text>`;
      })
      .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="166" height="44" viewBox="0 0 166 44">
      <rect width="166" height="44" fill="#f3f7f3" rx="4"/>
      <line x1="6" y1="12" x2="160" y2="32" stroke="#b9ceb9" stroke-width="1.3"/>
      <line x1="8" y1="34" x2="156" y2="10" stroke="#c8d8c8" stroke-width="1.3"/>
      ${chars}
    </svg>`;
    const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
    return { token, svgDataUrl };
  }

  function signRegEmailVerificationToken(email: string, normalizedCnic: string): string {
    const exp = Date.now() + 20 * 60 * 1000;
    const payload = Buffer.from(
      JSON.stringify({ email, cnic: normalizedCnic, exp }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`regv:${payload}`)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyRegEmailVerificationToken(
    token: string,
    email: string,
    normalizedCnic: string,
  ): boolean {
    if (!token || !email || !normalizedCnic) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`regv:${payload}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        email: string;
        cnic: string;
        exp: number;
      };
      if (!parsed.exp || Date.now() > parsed.exp) return false;
      return parsed.email === email && parsed.cnic === normalizedCnic;
    } catch {
      return false;
    }
  }

  function verifyCaptchaChallenge(token: string, answer: string): boolean {
    if (!token || !answer) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`cap:${payload}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        code: string;
        exp: number;
      };
      if (!parsed.exp || Date.now() > parsed.exp) return false;
      return parsed.code === String(answer || '').trim().toUpperCase();
    } catch {
      return false;
    }
  }

  function signSession(payload: SessionPayload): string {
    const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(data)
      .digest('base64url');
    return `${data}.${sig}`;
  }

  function verifySessionToken(token: string): SessionPayload | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(data)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
      if (!parsed.exp || Date.now() > parsed.exp) return null;
      if (!parsed.sid || !parsed.uid) return null;
      if (parsed.role !== 'admin' && parsed.role !== 'vendor') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    return '';
  }

  const ADMIN_SESSION_IDLE_MS = 365 * 24 * 60 * 60 * 1000;

  async function claimSingleSession(
    userKey: string,
    role: 'admin' | 'vendor',
  ): Promise<{ sid: string; token: string } | null> {
    const now = Date.now();
    const sid = crypto.randomBytes(16).toString('hex');
    const effectiveKey = role === 'admin' ? `admin:${sid}` : userKey;
    const ttlMs = role === 'admin' ? ADMIN_SESSION_IDLE_MS : SESSION_IDLE_MS;
    const tokenExp = role === 'admin' ? now + ADMIN_SESSION_IDLE_MS : now + 1000 * 60 * 60 * 24;

    if (role === 'admin') {
      await db.execute(
        'DELETE FROM active_sessions WHERE role = ? AND expires_at <= ?',
        ['admin', now],
      );
      await db.execute(
        'INSERT INTO active_sessions (user_key, session_id, role, last_seen, expires_at, tab_closing_at) VALUES (?, ?, ?, ?, ?, 0)',
        [effectiveKey, sid, 'admin', now, now + ttlMs],
      );
      const token = signSession({
        uid: effectiveKey,
        role: 'admin',
        sid,
        exp: tokenExp,
      });
      return { sid, token };
    }

    try {
      const claimed = await db.transaction(async (tx) => {
        await tx.execute(
          'DELETE FROM active_sessions WHERE user_key = ? AND (expires_at <= ? OR (tab_closing_at > 0 AND tab_closing_at <= ?))',
          [effectiveKey, now, now - TAB_CLOSE_GRACE_MS],
        );
        const existing = await tx.queryOne<{ session_id: string }>(
          db.isPostgres
            ? 'SELECT session_id FROM active_sessions WHERE user_key = ? FOR UPDATE'
            : 'SELECT session_id FROM active_sessions WHERE user_key = ?',
          [effectiveKey],
        );
        if (existing) {
          return false;
        }
        await tx.execute(
          'INSERT INTO active_sessions (user_key, session_id, role, last_seen, expires_at, tab_closing_at) VALUES (?, ?, ?, ?, ?, 0)',
          [effectiveKey, sid, role, now, now + ttlMs],
        );
        return true;
      });
      if (!claimed) return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/unique|constraint|23505|PRIMARY KEY/i.test(msg)) {
        return null;
      }
      throw err;
    }
    const token = signSession({
      uid: effectiveKey,
      role,
      sid,
      exp: tokenExp,
    });
    return { sid, token };
  }

  async function validateActiveSession(
    req: Request,
    forceRefresh = false,
  ): Promise<SessionPayload | null> {
    const token = extractBearerToken(req);
    const parsed = verifySessionToken(token);
    if (!parsed) return null;

    const row = await db.queryOne<{
      session_id: string;
      last_seen: number | string;
      expires_at: number | string;
      tab_closing_at: number | string;
    }>(
      'SELECT session_id, last_seen, expires_at, tab_closing_at FROM active_sessions WHERE user_key = ?',
      [parsed.uid],
    );
    if (!row || String(row.session_id) !== parsed.sid) {
      return null;
    }

    const now = Date.now();
    if (Number(row.expires_at) <= now) {
      await db.execute('DELETE FROM active_sessions WHERE user_key = ? AND session_id = ?', [
        parsed.uid,
        parsed.sid,
      ]);
      return null;
    }

    const idleMs = parsed.role === 'admin' ? ADMIN_SESSION_IDLE_MS : SESSION_IDLE_MS;
    if (
      forceRefresh ||
      Number(row.tab_closing_at) > 0 ||
      now - Number(row.last_seen) >= 10_000
    ) {
      await db.execute(
        'UPDATE active_sessions SET last_seen = ?, expires_at = ?, tab_closing_at = 0 WHERE user_key = ? AND session_id = ?',
        [now, now + idleMs, parsed.uid, parsed.sid],
      );
    }

    return parsed;
  }

  const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const ADMIN_REMEMBER_TTL_MS = 365 * 24 * 60 * 60 * 1000;

  function hashRememberToken(rawToken: string): string {
    return crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`rem:${rawToken}`)
      .digest('hex');
  }

  async function issueRememberToken(
    userKey: string,
    role: 'admin' | 'vendor',
    cnicDisplay: string,
    displayName: string,
  ): Promise<string> {
    const raw = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashRememberToken(raw);
    const now = Date.now();
    await db.execute('DELETE FROM remember_tokens WHERE expires_at <= ?', [now]);
    await db.execute(
      `INSERT INTO remember_tokens (token_hash, user_key, role, cnic_display, display_name, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        tokenHash,
        userKey,
        role,
        cnicDisplay.slice(0, 40),
        displayName.slice(0, 100),
        now + (role === 'admin' ? ADMIN_REMEMBER_TTL_MS : REMEMBER_TTL_MS),
        new Date(now).toISOString(),
      ],
    );
    return raw;
  }

  async function revokeRememberTokensForUser(userKey: string, exec: DbExecutor = db) {
    await exec.execute('DELETE FROM remember_tokens WHERE user_key = ?', [userKey]);
  }

  const requireAuth = wrap(async (req, res, next) => {
    const session = await validateActiveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Session expired or logged out. Please sign in again.' });
      return;
    }
    if (session.role !== 'admin') {
      const cfg = await getPortalConfig();
      if (cfg.siteOffline) {
        res.status(503).json({
          error:
            cfg.siteOfflineMessage ||
            'The portal is temporarily offline. Please try again later.',
          siteOffline: true,
        });
        return;
      }
    }
    req.session = session;
    next();
  });

  const requireAdmin = wrap(async (req, res, next) => {
    const session = await validateActiveSession(req);
    if (!session) {
      res.status(401).json({ error: 'Session expired or logged out. Please sign in again.' });
      return;
    }
    if (session.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    req.session = session;
    next();
  });

  interface VendorAccounting {
    issued100: number;
    issued200: number;
    issued300: number;
    totalIssued: number;
    purchased100: number;
    purchased200: number;
    purchased300: number;
  }

  async function getVendorAccountingMap(
    exec: DbExecutor,
    uids?: string[],
  ): Promise<Map<string, VendorAccounting>> {
    const map = new Map<string, VendorAccounting>();
    const ensure = (uid: string): VendorAccounting => {
      let item = map.get(uid);
      if (!item) {
        item = {
          issued100: 0,
          issued200: 0,
          issued300: 0,
          totalIssued: 0,
          purchased100: 0,
          purchased200: 0,
          purchased300: 0,
        };
        map.set(uid, item);
      }
      return item;
    };

    const singleUid = uids && uids.length === 1 ? uids[0] : null;
    const issuedRows = singleUid
      ? await exec.queryAll<{ vendor_uid: string; amount: number | string; cnt: number | string }>(
          'SELECT vendor_uid, amount, COUNT(*) AS cnt FROM stamps WHERE vendor_uid = ? GROUP BY vendor_uid, amount',
          [singleUid],
        )
      : await exec.queryAll<{ vendor_uid: string; amount: number | string; cnt: number | string }>(
          'SELECT vendor_uid, amount, COUNT(*) AS cnt FROM stamps GROUP BY vendor_uid, amount',
        );

    for (const r of issuedRows) {
      const acct = ensure(String(r.vendor_uid));
      const amt = Number(r.amount);
      const cnt = Number(r.cnt) || 0;
      if (amt === 100) acct.issued100 += cnt;
      else if (amt === 200) acct.issued200 += cnt;
      else if (amt === 300) acct.issued300 += cnt;
      acct.totalIssued = acct.issued100 + acct.issued200 + acct.issued300;
    }

    const challanRows = singleUid
      ? await exec.queryAll<{
          vendor_uid: string;
          p100: number | string;
          p200: number | string;
          p300: number | string;
        }>(
          `SELECT vendor_uid, COALESCE(SUM(qty_100), 0) AS p100, COALESCE(SUM(qty_200), 0) AS p200, COALESCE(SUM(qty_300), 0) AS p300
           FROM challans WHERE vendor_uid = ? AND status = 'approved' GROUP BY vendor_uid`,
          [singleUid],
        )
      : await exec.queryAll<{
          vendor_uid: string;
          p100: number | string;
          p200: number | string;
          p300: number | string;
        }>(
          `SELECT vendor_uid, COALESCE(SUM(qty_100), 0) AS p100, COALESCE(SUM(qty_200), 0) AS p200, COALESCE(SUM(qty_300), 0) AS p300
           FROM challans WHERE status = 'approved' GROUP BY vendor_uid`,
        );

    for (const c of challanRows) {
      const acct = ensure(String(c.vendor_uid));
      acct.purchased100 = Number(c.p100) || 0;
      acct.purchased200 = Number(c.p200) || 0;
      acct.purchased300 = Number(c.p300) || 0;
    }

    return map;
  }

  function formatVendorRow(
    row: Record<string, unknown>,
    acct: VendorAccounting,
    includeDocs = false,
  ) {
    const s100 = Number(row.stock_100) || 0;
    const s200 = Number(row.stock_200) || 0;
    const s300 = Number(row.stock_300) || 0;
    return {
      uid: String(row.uid),
      cnic: String(row.cnic_display),
      name: String(row.name),
      email: String(row.email || ''),
      phone: String(row.phone),
      vendorCode: String(row.vendor_code),
      cityCode: String(row.city_code),
      officeLocation: String(row.office_location),
      stock100: s100,
      stock200: s200,
      stock300: s300,
      issued100: acct.issued100,
      issued200: acct.issued200,
      issued300: acct.issued300,
      purchased100: acct.purchased100,
      purchased200: acct.purchased200,
      purchased300: acct.purchased300,
      balance: s100 * 100 + s200 * 200 + s300 * 300,
      totalIssued: acct.totalIssued,
      status: String(row.status) as 'pending' | 'active' | 'rejected' | 'suspended',
      adminNote: String(row.admin_note || ''),
      warningMessage: String(row.warning_message || ''),
      warningAt: String(row.warning_at || ''),
      highValueEnabled: Boolean(Number(row.high_value_enabled)),
      highValueFreeAccess: Boolean(Number(row.high_value_free_access)),
      ...(includeDocs
        ? {
            photoImage: String(row.photo_image || ''),
            cnicFrontImage: String(row.cnic_front_image || ''),
            cnicBackImage: String(row.cnic_back_image || ''),
          }
        : {}),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async function mapVendorRow(
    row: Record<string, unknown>,
    includeDocs = false,
    exec: DbExecutor = db,
  ) {
    const uid = String(row.uid);
    const map = await getVendorAccountingMap(exec, [uid]);
    const acct = map.get(uid) || {
      issued100: 0,
      issued200: 0,
      issued300: 0,
      totalIssued: 0,
      purchased100: 0,
      purchased200: 0,
      purchased300: 0,
    };
    return formatVendorRow(row, acct, includeDocs);
  }

  async function mapVendorRows(rows: Record<string, unknown>[], includeDocs = false) {
    if (rows.length === 0) return [];
    const map = await getVendorAccountingMap(db);
    return rows.map((r) => {
      const uid = String(r.uid);
      const acct = map.get(uid) || {
        issued100: 0,
        issued200: 0,
        issued300: 0,
        totalIssued: 0,
        purchased100: 0,
        purchased200: 0,
        purchased300: 0,
      };
      return formatVendorRow(r, acct, includeDocs);
    });
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', verifyMutationHeader);

  // Public portal config + bootstrap status
  app.get(
    '/api/config',
    wrap(async (req, res) => {
      const cfg = await getPortalConfig();
      const session = await validateActiveSession(req);
      const isAdmin = session?.role === 'admin';
      const isVendor = session?.role === 'vendor';
      res.json({
        config: isAdmin ? cfg : redactConfigForPublic(cfg, isVendor),
        adminSetupRequired: !(await isAdminConfigured()),
        emailOtpRequired:
          Boolean(cfg.requireStampEmailOtp) && (await hasAnyConfiguredEmailSender(db)),
      });
    }),
  );

  // One-time first-run Admin Access ID claim (disappears once claimed or env var set)
  app.post(
    '/api/auth/bootstrap-admin',
    wrap(async (req, res) => {
      if (await isAdminConfigured()) {
        res.status(403).json({ error: 'Admin access has already been configured.' });
        return;
      }
      const rawId = String(req.body?.adminCnic || '');
      const normalized = normalizeId(rawId);
      if (normalized.length < 5 || normalized.length > 32) {
        res.status(400).json({ error: 'Secret Admin ID must be 5 to 32 characters.' });
        return;
      }

      const existingVendor = await db.queryOne('SELECT uid FROM vendors WHERE cnic = ?', [
        normalized,
      ]);
      if (existingVendor) {
        res.status(409).json({ error: 'This ID is already registered as a vendor.' });
        return;
      }

      const hash = hashSecret(normalized);
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['admin_cnic_hash', hash],
      );

      const claimed = await claimSingleSession('admin', 'admin');
      if (!claimed) {
        res.status(409).json({
          error: 'This Admin ID is already logged in on another tab or device.',
        });
        return;
      }
      clearSessionCookie(res);
      res.json({ token: claimed.token, role: 'admin', vendor: null });
    }),
  );

  // CAPTCHA challenge for registration
  app.get('/api/auth/captcha', (_req, res) => {
    res.json(createCaptchaChallenge());
  });

  // Current Session (per-tab only — never auto-logged-in from cross-tab cookies)
  app.get(
    '/api/auth/me',
    wrap(async (req, res) => {
      const session = await validateActiveSession(req, true);
      if (!session) {
        res.json({ role: null, vendor: null });
        return;
      }
      if (session.role === 'admin') {
        res.json({ role: 'admin', vendor: null });
        return;
      }
      const cfg = await getPortalConfig();
      if (cfg.siteOffline) {
        res.json({ role: null, vendor: null, siteOffline: true });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>('SELECT * FROM vendors WHERE uid = ?', [
        session.uid,
      ]);
      if (!row || row.status !== 'active') {
        await db.execute('DELETE FROM active_sessions WHERE user_key = ? AND session_id = ?', [
          session.uid,
          session.sid,
        ]);
        clearSessionCookie(res);
        res.json({ role: null, vendor: null });
        return;
      }
      const [mappedVendor, notifications] = await Promise.all([
        mapVendorRow(row),
        getActiveVendorNotifications(db, session.uid),
      ]);
      res.json({ role: 'vendor', vendor: mappedVendor, notifications });
    }),
  );

  // Login (CNIC + Password for Vendors, or Hidden Secret Admin ID without password — strictly 1 active session per ID)
  app.post(
    '/api/auth/login',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const password = String(req.body?.password || '');
      const normalized = normalizeId(cnicRaw);

      if (normalized.length < 4) {
        res.status(400).json({ error: 'Please enter a valid CNIC / ID number.' });
        return;
      }

      if (await matchesAdminSecret(normalized)) {
        const claimed = await claimSingleSession('admin', 'admin');
        if (!claimed) {
          res.status(409).json({
            error:
              'This ID is already logged in on another tab or device. Only 1 active login is allowed at a time — please close that tab or log out first.',
          });
          return;
        }
        const rememberToken =
          req.body?.rememberMe === true
            ? await issueRememberToken('admin', 'admin', cnicRaw.trim(), 'Portal Administrator')
            : undefined;
        clearSessionCookie(res);
        res.json({ token: claimed.token, role: 'admin', vendor: null, rememberToken });
        return;
      }

      const cfg = await getPortalConfig();
      if (cfg.siteOffline) {
        res.status(503).json({
          error:
            cfg.siteOfflineMessage ||
            'The portal is temporarily offline. Please try again later.',
          siteOffline: true,
        });
        return;
      }

      if (!password) {
        res.status(401).json({ error: 'Invalid CNIC number or password.' });
        return;
      }

      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE cnic = ?',
        [normalized],
      );

      if (!row || !verifySecret(password, String(row.password_hash))) {
        res.status(401).json({ error: 'Invalid CNIC number or password.' });
        return;
      }

      const status = String(row.status);
      if (status === 'pending') {
        res.status(403).json({
          error:
            'Your Private Vendor ID application is currently under review. You can sign in once the review is complete.',
          accountStatus: 'pending',
        });
        return;
      }
      if (status === 'rejected') {
        const reason = String(row.admin_note || '').trim();
        res.status(403).json({
          error: reason
            ? `Your Private Vendor ID application was not approved (${reason}). You may apply again from the Apply for Private ID tab.`
            : 'Your Private Vendor ID application was not approved. You may apply again from the Apply for Private ID tab.',
          accountStatus: 'rejected',
        });
        return;
      }
      if (status === 'suspended') {
        const reason = String(row.admin_note || '').trim();
        res.status(403).json({
          error: reason
            ? `Your Private Vendor ID has been banned/suspended (${reason}).`
            : 'Your Private Vendor ID has been banned/suspended.',
          accountStatus: 'suspended',
        });
        return;
      }

      const vendor = await mapVendorRow(row);
      const claimed = await claimSingleSession(vendor.uid, 'vendor');
      if (!claimed) {
        res.status(409).json({
          error:
            'This ID is already logged in on another tab or device. Only 1 active login is allowed at a time — please close that tab or log out first.',
        });
        return;
      }
      const rememberToken =
        req.body?.rememberMe === true
          ? await issueRememberToken(vendor.uid, 'vendor', vendor.cnic, vendor.name)
          : undefined;
      const notifications = await getActiveVendorNotifications(db, vendor.uid);
      clearSessionCookie(res);
      res.json({ token: claimed.token, role: 'vendor', vendor, rememberToken, notifications });
    }),
  );

  // Saved Browser Auto-Login (validates revocable token & enforces 1-session lock)
  app.post(
    '/api/auth/remember-login',
    wrap(async (req, res) => {
      const rawToken = String(req.body?.rememberToken || '').trim();
      if (rawToken.length < 16) {
        res.status(401).json({ error: 'No valid saved login found.' });
        return;
      }
      const tokenHash = hashRememberToken(rawToken);
      const rec = await db.queryOne<{
        user_key: string;
        role: string;
        expires_at: number | string;
      }>('SELECT user_key, role, expires_at FROM remember_tokens WHERE token_hash = ?', [
        tokenHash,
      ]);

      if (!rec) {
        res.status(401).json({ error: 'Saved login was cleared or changed. Please sign in again.' });
        return;
      }
      if (Number(rec.expires_at) <= Date.now()) {
        await db.execute('DELETE FROM remember_tokens WHERE token_hash = ?', [tokenHash]);
        res.status(401).json({ error: 'Saved login expired. Please sign in again.' });
        return;
      }

      if (rec.role === 'admin') {
        // Sliding renewal so Admin always stays logged in on mobile PWA / app
        await db.execute(
          'UPDATE remember_tokens SET expires_at = ? WHERE token_hash = ?',
          [Date.now() + ADMIN_REMEMBER_TTL_MS, tokenHash],
        );
        const claimed = await claimSingleSession('admin', 'admin');
        if (!claimed) {
          res.status(409).json({
            error:
              'Could not start admin session. Please try signing in again.',
          });
          return;
        }
        clearSessionCookie(res);
        res.json({ token: claimed.token, role: 'admin', vendor: null });
        return;
      }

      const cfg = await getPortalConfig();
      if (cfg.siteOffline) {
        res.status(503).json({
          error:
            cfg.siteOfflineMessage ||
            'The portal is temporarily offline. Please try again later.',
          siteOffline: true,
        });
        return;
      }

      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [rec.user_key],
      );
      if (!row || String(row.status) !== 'active') {
        await db.execute('DELETE FROM remember_tokens WHERE token_hash = ?', [tokenHash]);
        res.status(403).json({ error: 'Account is not active. Please sign in manually.' });
        return;
      }

      const vendor = await mapVendorRow(row);
      const claimed = await claimSingleSession(vendor.uid, 'vendor');
      if (!claimed) {
        res.status(409).json({
          error:
            'This ID is already logged in on another tab or device. Only 1 active login is allowed at a time — please close that tab or log out first.',
        });
        return;
      }
      const notifications = await getActiveVendorNotifications(db, vendor.uid);
      clearSessionCookie(res);
      res.json({ token: claimed.token, role: 'vendor', vendor, notifications });
    }),
  );

  app.post(
    '/api/auth/forget-remember',
    wrap(async (req, res) => {
      const rawToken = String(req.body?.rememberToken || '').trim();
      if (rawToken.length >= 16) {
        await db.execute('DELETE FROM remember_tokens WHERE token_hash = ?', [
          hashRememberToken(rawToken),
        ]);
      }
      res.json({ ok: true });
    }),
  );

  // Forgot Password (Verify CNIC + Registered Gmail -> Send OTP -> Reset Password)
  app.post(
    '/api/auth/forgot-password/send-otp',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const email = String(req.body?.email || '').trim().toLowerCase();
      const normalized = normalizeId(cnicRaw);

      if (normalized.length < 7) {
        res.status(400).json({ error: 'Enter your registered 13-digit CNIC number.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
        res.status(400).json({ error: 'Enter your registered Gmail address.' });
        return;
      }
      if (await matchesAdminSecret(normalized)) {
        res.status(400).json({ error: 'Password reset is only for Private Vendor IDs.' });
        return;
      }

      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE cnic = ? AND LOWER(email) = ?',
        [normalized, email],
      );
      if (!row) {
        res.status(404).json({
          error: 'No Private Vendor ID found matching this CNIC number and registered Gmail address.',
        });
        return;
      }

      const status = String(row.status);
      if (status === 'pending') {
        res.status(403).json({
          error: 'Your Private Vendor ID application is currently under review.',
        });
        return;
      }
      if (status === 'rejected') {
        res.status(403).json({
          error: 'Your Private Vendor ID application was not approved.',
        });
        return;
      }
      if (status === 'suspended') {
        res.status(403).json({
          error: 'Your Private Vendor ID has been suspended.',
        });
        return;
      }

      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error:
            'Cannot send Gmail OTP right now: automated email verification service is currently unavailable.',
        });
        return;
      }

      const cfg = await getPortalConfig();
      const result = await createAndSendPasswordResetOtp(db, cfg, {
        vendorUid: String(row.uid),
        vendorName: String(row.name),
        vendorCode: String(row.vendor_code),
        vendorEmail: email,
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send Gmail OTP.' });
        return;
      }

      res.json({
        ok: true,
        sentTo: email,
        fromEmail: result.fromEmail,
      });
    }),
  );

  app.post(
    '/api/auth/forgot-password/reset',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const email = String(req.body?.email || '').trim().toLowerCase();
      const otp = String(req.body?.otp || '');
      const newPassword = String(req.body?.newPassword || '');
      const confirmPassword = String(req.body?.confirmPassword || '');
      const normalized = normalizeId(cnicRaw);

      if (normalized.length < 7) {
        res.status(400).json({ error: 'Enter your registered 13-digit CNIC number.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
        res.status(400).json({ error: 'Enter your registered Gmail address.' });
        return;
      }
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'New Password and Confirm Password do not match.' });
        return;
      }
      if (await matchesAdminSecret(normalized)) {
        res.status(400).json({ error: 'Password reset is only for Private Vendor IDs.' });
        return;
      }

      const row = await db.queryOne<Record<string, unknown>>(
        "SELECT * FROM vendors WHERE cnic = ? AND LOWER(email) = ? AND status = 'active'",
        [normalized, email],
      );
      if (!row) {
        res.status(404).json({
          error: 'No active Private Vendor ID found matching this CNIC number and registered Gmail address.',
        });
        return;
      }

      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error: 'Gmail OTP verification is currently unavailable. Please try again later.',
        });
        return;
      }

      const vendorUid = String(row.uid);
      const otpCheck = await verifyAndConsumePasswordResetOtp(db, vendorUid, otp);
      if (!otpCheck.ok) {
        res.status(400).json({ error: otpCheck.error || 'Invalid Gmail OTP verification code.' });
        return;
      }

      const pwHash = hashSecret(newPassword);
      const now = new Date().toISOString();
      await db.execute('UPDATE vendors SET password_hash = ?, updated_at = ? WHERE uid = ?', [
        pwHash,
        now,
        vendorUid,
      ]);
      await revokeRememberTokensForUser(vendorUid);
      await db.execute('DELETE FROM active_sessions WHERE user_key = ?', [vendorUid]);

      res.json({
        ok: true,
        cnicDisplay: String(row.cnic_display || formatCnicDisplay(cnicRaw)),
      });
    }),
  );

  // Vendor Application / Registration (Step 1: Send Gmail OTP, Step 2: Verify OTP, Step 3: Confirm & Submit)
  app.post(
    '/api/auth/register/send-otp',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword || '');
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const phone = String(req.body?.phone || '').trim();
      const officeLocation = String(req.body?.officeLocation || 'Tehsil Office').trim();
      const captchaToken = String(req.body?.captchaToken || '');
      const captchaAnswer = String(req.body?.captchaAnswer || '');

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        res.status(400).json({ error: 'Incorrect or expired CAPTCHA code. Please try again.' });
        return;
      }

      const normalized = normalizeId(cnicRaw);
      if (normalized.length !== 13 && (normalized.length < 7 || normalized.length > 20)) {
        res.status(400).json({ error: 'Enter a valid 13-digit CNIC number.' });
        return;
      }
      if (await matchesAdminSecret(normalized)) {
        res.status(400).json({ error: 'Cannot register with this ID number.' });
        return;
      }
      if (name.length < 2 || name.length > 100) {
        res.status(400).json({ error: 'Enter your full name.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
        res.status(400).json({ error: 'Enter a valid Gmail / Email address.' });
        return;
      }
      if (officeLocation.length < 2) {
        res.status(400).json({ error: 'Enter your office or tehsil location.' });
        return;
      }
      const phoneNorm = normalizePhoneDigits(phone);
      if (phoneNorm.length < 10) {
        res.status(400).json({ error: 'Enter a valid mobile phone number.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Password and Confirm Password do not match.' });
        return;
      }

      try {
        const p1 = validateImageDataUrl(req.body?.photoImage, 'Applicant Photo');
        const p2 = validateImageDataUrl(req.body?.cnicFrontImage, 'CNIC Front Photo');
        const p3 = validateImageDataUrl(req.body?.cnicBackImage, 'CNIC Back Photo');
        if (!p1 || !p2 || !p3) {
          res.status(400).json({
            error: 'Please upload all 3 required photos: Applicant Photo, CNIC Front, and CNIC Back.',
          });
          return;
        }
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
        return;
      }

      const activeCnic = await db.queryOne(
        "SELECT uid FROM vendors WHERE cnic = ? AND status != 'rejected'",
        [normalized],
      );
      if (activeCnic) {
        res.status(409).json({
          error: 'This CNIC number is already added on an existing or pending ID.',
        });
        return;
      }

      const activeEmail = await db.queryOne(
        "SELECT uid FROM vendors WHERE LOWER(email) = ? AND status != 'rejected'",
        [email],
      );
      if (activeEmail) {
        res.status(409).json({
          error: 'This Gmail / Email address is already added on an existing or pending ID.',
        });
        return;
      }

      const activePhone = await db.queryOne(
        "SELECT uid FROM vendors WHERE phone_norm = ? AND status != 'rejected'",
        [phoneNorm],
      );
      if (activePhone) {
        res.status(409).json({
          error: 'This phone number is already added on an existing or pending ID.',
        });
        return;
      }

      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error:
            'Cannot send Gmail OTP right now: automated email verification service is currently unavailable.',
        });
        return;
      }

      const cfg = await getPortalConfig();
      const result = await createAndSendRegistrationOtp(db, cfg, {
        name,
        email,
        cnic: formatCnicDisplay(cnicRaw),
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send Gmail OTP.' });
        return;
      }

      res.json({
        ok: true,
        sentTo: email,
        fromEmail: result.fromEmail,
      });
    }),
  );

  app.post(
    '/api/auth/register/verify-otp',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const email = String(req.body?.email || '').trim().toLowerCase();
      const otp = String(req.body?.otp || '');
      const normalized = normalizeId(cnicRaw);

      if (normalized.length < 7 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid CNIC number and Gmail address are required.' });
        return;
      }

      const otpCheck = await verifyAndConsumeRegistrationOtp(db, email, otp);
      if (!otpCheck.ok) {
        res.status(400).json({ error: otpCheck.error || 'Invalid Gmail OTP verification code.' });
        return;
      }

      const emailVerificationToken = signRegEmailVerificationToken(email, normalized);
      res.json({ ok: true, emailVerificationToken });
    }),
  );

  app.post(
    '/api/auth/register',
    wrap(async (req, res) => {
      const cnicRaw = String(req.body?.cnic || '');
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword || '');
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const phone = String(req.body?.phone || '').trim();
      const cityCode = String(req.body?.cityCode || 'MLT').trim().toUpperCase();
      const officeLocation = String(req.body?.officeLocation || 'Tehsil Office').trim();
      const captchaToken = String(req.body?.captchaToken || '');
      const captchaAnswer = String(req.body?.captchaAnswer || '');
      const emailVerificationToken = String(req.body?.emailVerificationToken || '');

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        res.status(400).json({ error: 'Incorrect or expired CAPTCHA code. Please try again.' });
        return;
      }

      const normalized = normalizeId(cnicRaw);
      if (normalized.length !== 13 && (normalized.length < 7 || normalized.length > 20)) {
        res.status(400).json({ error: 'Enter a valid 13-digit CNIC number.' });
        return;
      }
      if (!verifyRegEmailVerificationToken(emailVerificationToken, email, normalized)) {
        res.status(400).json({
          error: 'Gmail OTP verification is required before submitting your application.',
        });
        return;
      }
      if (await matchesAdminSecret(normalized)) {
        res.status(400).json({ error: 'Cannot register with this ID number.' });
        return;
      }
      if (name.length < 2 || name.length > 100) {
        res.status(400).json({ error: 'Enter your full name.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
        res.status(400).json({ error: 'Enter a valid Gmail / Email address.' });
        return;
      }
      const phoneNorm = normalizePhoneDigits(phone);
      if (phoneNorm.length < 10) {
        res.status(400).json({ error: 'Enter a valid mobile phone number.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Password and Confirm Password do not match.' });
        return;
      }

      let photoImage = '';
      let cnicFrontImage = '';
      let cnicBackImage = '';
      try {
        photoImage = validateImageDataUrl(req.body?.photoImage, 'Applicant Photo');
        cnicFrontImage = validateImageDataUrl(req.body?.cnicFrontImage, 'CNIC Front Photo');
        cnicBackImage = validateImageDataUrl(req.body?.cnicBackImage, 'CNIC Back Photo');
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
        return;
      }

      if (!photoImage || !cnicFrontImage || !cnicBackImage) {
        res.status(400).json({
          error: 'Please upload all 3 required photos: Applicant Photo, CNIC Front, and CNIC Back.',
        });
        return;
      }

      const activeCnic = await db.queryOne(
        "SELECT uid FROM vendors WHERE cnic = ? AND status != 'rejected'",
        [normalized],
      );
      if (activeCnic) {
        res.status(409).json({
          error: 'This CNIC number is already added on an existing or pending ID.',
        });
        return;
      }

      const activeEmail = await db.queryOne(
        "SELECT uid FROM vendors WHERE LOWER(email) = ? AND status != 'rejected'",
        [email],
      );
      if (activeEmail) {
        res.status(409).json({
          error: 'This Gmail / Email address is already added on an existing or pending ID.',
        });
        return;
      }

      const activePhone = await db.queryOne(
        "SELECT uid FROM vendors WHERE phone_norm = ? AND status != 'rejected'",
        [phoneNorm],
      );
      if (activePhone) {
        res.status(409).json({
          error: 'This phone number is already added on an existing or pending ID.',
        });
        return;
      }

      const cfg = await getPortalConfig();
      const cnicDisplay = formatCnicDisplay(cnicRaw);
      const now = new Date().toISOString();
      const pwHash = hashSecret(password);

      const rejectedMatch = await db.queryOne<{ uid: string; vendor_code: string }>(
        "SELECT uid, vendor_code FROM vendors WHERE status = 'rejected' AND (cnic = ? OR LOWER(email) = ? OR phone_norm = ?) LIMIT 1",
        [normalized, email, phoneNorm],
      );

      if (rejectedMatch) {
        const nextCode = rejectedMatch.vendor_code || generateVendorCode(cfg.provincePrefix, cityCode);
        await db.execute(
          `UPDATE vendors SET
            cnic = ?, cnic_display = ?, password_hash = ?, name = ?, email = ?, phone = ?, phone_norm = ?,
            vendor_code = ?, city_code = ?, office_location = ?,
            photo_image = ?, cnic_front_image = ?, cnic_back_image = ?,
            status = 'pending', admin_note = '', updated_at = ?
           WHERE uid = ?`,
          [
            normalized,
            cnicDisplay,
            pwHash,
            name,
            email,
            phone,
            phoneNorm,
            nextCode,
            cityCode.slice(0, 10) || 'MLT',
            officeLocation.slice(0, 100),
            photoImage,
            cnicFrontImage,
            cnicBackImage,
            now,
            rejectedMatch.uid,
          ],
        );

        try {
          await notifyApplicationSubmitted(db, cfg, {
            name,
            email,
            cnic: cnicDisplay,
            vendorCode: nextCode,
            officeLocation,
          });
        } catch (err) {
          console.error('Application email error:', err);
        }

        res.status(201).json({
          pending: true,
          vendorCode: nextCode,
          name,
          email,
          status: 'pending',
        });
        return;
      }

      const uid = `v_${crypto.randomBytes(8).toString('hex')}`;
      const vendorCode = generateVendorCode(cfg.provincePrefix, cityCode);

      await db.execute(
        `INSERT INTO vendors (
          uid, cnic, cnic_display, password_hash, name, email, phone, phone_norm, vendor_code, city_code,
          office_location, photo_image, cnic_front_image, cnic_back_image,
          stock_100, stock_200, stock_300, total_issued, status, admin_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 'pending', '', ?, ?)`,
        [
          uid,
          normalized,
          cnicDisplay,
          pwHash,
          name,
          email,
          phone,
          phoneNorm,
          vendorCode,
          cityCode.slice(0, 10) || 'MLT',
          officeLocation.slice(0, 100),
          photoImage,
          cnicFrontImage,
          cnicBackImage,
          now,
          now,
        ],
      );

      try {
        await notifyApplicationSubmitted(db, cfg, {
          name,
          email,
          cnic: cnicDisplay,
          vendorCode,
          officeLocation,
        });
      } catch (err) {
        console.error('Application email error:', err);
      }

      void sendAdminPushNotification(db, {
        title: 'New Vendor Application',
        body: `${name} (${cnicDisplay}) applied for a Vendor ID (${vendorCode}).`,
        url: '/?page=admin-vendors',
        tag: `vendor-${vendorCode}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '🆕 New Vendor Application',
        lines: [
          `Name: ${name}`,
          `CNIC: ${cnicDisplay}`,
          `Code: ${vendorCode}`,
          `Phone: ${phone}`,
          `Office: ${officeLocation}`,
        ],
        action: { kind: 'vendor', id: uid },
      });

      res.status(201).json({
        pending: true,
        vendorCode,
        name,
        email,
        status: 'pending',
      });
    }),
  );

  app.post(
    '/api/auth/heartbeat',
    wrap(async (req, res) => {
      const session = await validateActiveSession(req, true);
      if (!session) {
        res.status(401).json({ error: 'Session ended or expired. Please sign in again.' });
        return;
      }
      if (session.role === 'vendor') {
        const vRow = await db.queryOne<{ status: string }>(
          'SELECT status FROM vendors WHERE uid = ?',
          [session.uid],
        );
        if (!vRow || vRow.status !== 'active') {
          await db.execute('DELETE FROM active_sessions WHERE user_key = ? AND session_id = ?', [
            session.uid,
            session.sid,
          ]);
          res.status(401).json({ error: 'Vendor account is no longer active.' });
          return;
        }
        const [notifications, cfg] = await Promise.all([
          getActiveVendorNotifications(db, session.uid),
          getPortalConfig(),
        ]);
        res.json({ ok: true, notifications, config: redactConfigForPublic(cfg, true) });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/tab-close',
    wrap(async (req, res) => {
      const token = extractBearerToken(req) || String(req.body?.token || '').trim();
      const parsed = verifySessionToken(token);
      if (parsed && parsed.role !== 'admin') {
        await db.execute(
          'UPDATE active_sessions SET tab_closing_at = ? WHERE user_key = ? AND session_id = ?',
          [Date.now(), parsed.uid, parsed.sid],
        );
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/logout',
    wrap(async (req, res) => {
      const token = extractBearerToken(req) || String(req.body?.token || '').trim();
      const parsed = verifySessionToken(token);
      if (parsed) {
        await db.execute('DELETE FROM active_sessions WHERE user_key = ? AND session_id = ?', [
          parsed.uid,
          parsed.sid,
        ]);
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    }),
  );

  // Vendor Profile & Password Update (Mandatory Gmail OTP Required)
  app.post(
    '/api/vendor/profile/send-otp',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [req.session.uid],
      );
      if (!vendorRow || vendorRow.status !== 'active') {
        res.status(403).json({ error: 'Active vendor account required.' });
        return;
      }
      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error:
            'Cannot send Gmail OTP right now: automated email verification service is currently unavailable.',
        });
        return;
      }

      const cfg = await getPortalConfig();
      const result = await createAndSendProfileOtp(db, cfg, {
        vendorUid: String(vendorRow.uid),
        vendorName: String(vendorRow.name),
        vendorCode: String(vendorRow.vendor_code),
        vendorEmail: String(vendorRow.email || '').trim(),
        hasPasswordChange: Boolean(req.body?.hasPasswordChange),
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send Gmail OTP.' });
        return;
      }
      res.json({
        ok: true,
        sentTo: String(vendorRow.email || '').trim(),
      });
    }),
  );

  app.put(
    '/api/vendor/profile',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const currentVendor = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [req.session.uid],
      );
      if (!currentVendor || currentVendor.status !== 'active') {
        res.status(403).json({ error: 'Active vendor account required.' });
        return;
      }

      const existingName = String(currentVendor.name || '').trim();
      const submittedName = req.body?.name !== undefined ? String(req.body.name).trim() : '';
      if (submittedName && submittedName !== existingName) {
        res.status(403).json({
          error: 'Vendor name cannot be changed after registration.',
        });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const newPassword = String(req.body?.newPassword || '');
      const profileOtp = String(req.body?.profileOtp || '');

      const currentEmail = String(currentVendor.email || '').trim().toLowerCase();
      const hasEmailChange = Boolean(email && email !== currentEmail);
      const hasPasswordChange = Boolean(newPassword);

      if (!hasEmailChange && !hasPasswordChange) {
        res.status(400).json({
          error: 'Enter a new registered email address or a new password to update.',
        });
        return;
      }

      if (email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
          res.status(400).json({ error: 'Enter a valid Gmail / Email address.' });
          return;
        }
        if (hasEmailChange) {
          const dupEmail = await db.queryOne(
            "SELECT uid FROM vendors WHERE LOWER(email) = ? AND uid != ? AND status != 'rejected'",
            [email, req.session.uid],
          );
          if (dupEmail) {
            res
              .status(409)
              .json({ error: 'This Gmail / Email address is already used on another Vendor ID.' });
            return;
          }
        }
      }

      if (newPassword && newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error: 'Email OTP verification is currently unavailable. Please try again later.',
        });
        return;
      }

      const otpCheck = await verifyAndConsumeProfileOtp(db, req.session.uid, profileOtp);
      if (!otpCheck.ok) {
        res.status(400).json({ error: otpCheck.error || 'Invalid OTP verification code.' });
        return;
      }

      const now = new Date().toISOString();
      if (newPassword) {
        const pwHash = hashSecret(newPassword);
        await db.execute(
          `UPDATE vendors SET email = COALESCE(NULLIF(?, ''), email), password_hash = ?, updated_at = ? WHERE uid = ?`,
          [email, pwHash, now, req.session.uid],
        );
        await revokeRememberTokensForUser(req.session.uid);
      } else {
        await db.execute(
          `UPDATE vendors SET email = COALESCE(NULLIF(?, ''), email), updated_at = ? WHERE uid = ?`,
          [email, now, req.session.uid],
        );
      }

      const row = await db.queryOne<Record<string, unknown>>('SELECT * FROM vendors WHERE uid = ?', [
        req.session.uid,
      ]);
      const mappedVendor = row ? await mapVendorRow(row) : null;
      if (mappedVendor) {
        const whatChanged = newPassword
          ? email
            ? 'email and password'
            : 'password'
          : 'email address';
        void sendAdminPushNotification(db, {
          title: 'Vendor Account Updated',
          body: `${mappedVendor.name} (${mappedVendor.vendorCode}) updated their ${whatChanged}.`,
          url: '/?page=admin-vendors',
          tag: `vendor-upd-${mappedVendor.vendorCode}`,
        });
        void sendTelegramAdminAlert(db, {
          title: '🔐 Vendor Account Updated',
          lines: [
            `Vendor: ${mappedVendor.name} (${mappedVendor.vendorCode})`,
            `Updated: ${whatChanged}`,
            ...(email ? [`New Email: ${email}`] : []),
          ],
        });
      }
      res.json({ vendor: mappedVendor });
    }),
  );

  const IBAN_BANK_KEYWORDS: Record<string, string[]> = {
    TMFB: ['easypaisa', 'telenor', 'tmfb'],
    JCMA: ['jazzcash', 'mobilink', 'jcma'],
    MEZN: ['meezan'],
    HABB: ['hbl', 'habib bank'],
    UNIL: ['ubl', 'united bank'],
    ALFH: ['alfalah'],
    MUCB: ['mcb'],
    BPUN: ['punjab', 'bop'],
    ABPA: ['allied'],
    SADA: ['sadapay'],
    NAYA: ['nayapay'],
  };

  function extractExpectedRecipientHints(cfg: typeof DEFAULT_CONFIG): ExpectedRecipientHints {
    const names = new Set<string>();
    const accounts = new Set<string>();
    const bankKeywords = new Set<string>();

    const addName = (v: unknown) => {
      const s = String(v || '').trim();
      if (s && s.length >= 3 && s !== 'Raast Merchant Account' && s !== 'e-Stamping Treasury Account') {
        names.add(s);
      }
    };
    const addAcc = (v: unknown) => {
      const d = String(v || '').replace(/\D/g, '');
      if (d.length >= 4) accounts.add(d);
    };

    addName(cfg.baseQrReceiverName);
    addName(cfg.accountTitle);
    addAcc(cfg.accountNumber);
    addAcc(cfg.iban);
    if (cfg.bankName) {
      bankKeywords.add(String(cfg.bankName).trim().toLowerCase());
    }

    const basePayload = String(cfg.baseQrPayload || '').trim();
    if (basePayload) {
      const entries = parseEmvTlv(basePayload) || [];
      const getTag = (t: string) => entries.find((e) => e.tag === t)?.value || '';
      if (basePayload.startsWith('000202')) {
        // Raast P2P
        const iban = getTag('04').toUpperCase();
        if (iban) {
          addAcc(iban);
          const bankCode = iban.slice(4, 8);
          for (const kw of IBAN_BANK_KEYWORDS[bankCode] || []) bankKeywords.add(kw);
        }
        addName(getTag('03'));
      } else if (basePayload.startsWith('000201')) {
        // Merchant P2M
        addName(getTag('59'));
        for (const e of entries) {
          const n = Number(e.tag);
          if (n >= 26 && n <= 51) {
            const sub = parseEmvTlv(e.value) || [];
            for (const se of sub) {
              const sv = se.value || '';
              if (/^PK\d{2}[A-Z]{4}/i.test(sv)) {
                addAcc(sv);
                const bankCode = sv.toUpperCase().slice(4, 8);
                for (const kw of IBAN_BANK_KEYWORDS[bankCode] || []) bankKeywords.add(kw);
              } else if (/\d{7,}/.test(sv)) {
                addAcc(sv);
              }
            }
          }
        }
      }
    }

    return {
      names: Array.from(names),
      accounts: Array.from(accounts),
      bankKeywords: Array.from(bankKeywords),
    };
  }

  async function attachAmountQrs(
    challans: ReturnType<typeof mapChallanRow>[],
    cfg: typeof DEFAULT_CONFIG,
  ) {
    if (challans.length === 0) return challans;
    const amounts = Array.from(
      new Set(challans.map((c) => Math.floor(Number(c.totalAmount) || 0)).filter((a) => a > 0)),
    );
    const qrByAmount = new Map<number, string>();
    const basePayload = String(cfg.baseQrPayload || '').trim();
    const setDynamic = cfg.baseQrDynamic !== false;
    const decimalPlaces: 0 | 2 = Number(cfg.baseQrDecimals) === 2 ? 2 : 0;
    const fallbackQr = cfg.paymentQrImage || '';

    // Primary: whenever a Base QR is uploaded, generate a fresh QR with exact amount for EVERY challan
    if (basePayload) {
      for (const amt of amounts) {
        try {
          const built = buildEmvQrWithAmount(basePayload, amt, {
            setDynamic,
            decimalPlaces,
          });
          const dataUrl = await QRCode.toDataURL(built.payload, {
            width: 340,
            margin: 2,
            errorCorrectionLevel: 'M',
            color: { dark: '#000000', light: '#ffffff' },
          });
          qrByAmount.set(amt, dataUrl);
        } catch {
          // fall back cleanly below if base payload fails
        }
      }
    } else if (amounts.length > 0) {
      // Legacy fallback only when no Base QR is configured
      const placeholders = amounts.map(() => '?').join(', ');
      const rows = await db.queryAll<{ amount: number; qr_image: string }>(
        `SELECT amount, qr_image FROM amount_qr_codes WHERE amount IN (${placeholders})`,
        amounts,
      );
      for (const r of rows) {
        if (r.qr_image) {
          qrByAmount.set(Number(r.amount), String(r.qr_image));
        }
      }
    }

    return challans.map((c) => ({
      ...c,
      paymentQrForAmount: qrByAmount.get(Math.floor(Number(c.totalAmount) || 0)) || fallbackQr || '',
    }));
  }

  // Vendor Challan 32-A Routes
  app.get(
    '/api/vendor/challans',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const status = String(req.query.status || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      const where: string[] = ['vendor_uid = ?'];
      const params: unknown[] = [req.session.uid];
      if (['unpaid', 'pending', 'approved', 'rejected', 'cancelled'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        where.push('(LOWER(id) LIKE ? OR LOWER(COALESCE(transaction_id, \'\')) LIKE ?)');
        params.push(like, like);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        const d = new Date(`${from}T00:00:00.000+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at >= ?');
          params.push(d.toISOString());
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        const d = new Date(`${to}T23:59:59.999+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at <= ?');
          params.push(d.toISOString());
        }
      }

      const whereSql = `WHERE ${where.join(' AND ')}`;
      const [countRow, rows, cfg] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM challans ${whereSql}`,
          params,
        ),
        db.queryAll<Record<string, unknown>>(
          `SELECT * FROM challans ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
        getPortalConfig(),
      ]);
      const total = Number(countRow?.cnt) || 0;
      const mapped = await attachAmountQrs(rows.map(mapChallanRow), cfg);
      const nextOffset = offset + mapped.length;
      res.json({ challans: mapped, total, hasMore: nextOffset < total, nextOffset });
    }),
  );

  app.post(
    '/api/vendor/challans',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }

      const raw100 = Number(req.body?.qty100 ?? 0);
      const raw200 = Number(req.body?.qty200 ?? 0);
      const raw300 = Number(req.body?.qty300 ?? 0);

      const maxQty = 5000;
      if (
        !Number.isInteger(raw100) ||
        raw100 < 0 ||
        raw100 > maxQty ||
        !Number.isInteger(raw200) ||
        raw200 < 0 ||
        raw200 > maxQty ||
        !Number.isInteger(raw300) ||
        raw300 < 0 ||
        raw300 > maxQty
      ) {
        res.status(400).json({
          error: 'Enter a valid stamp quantity (0 to 5,000 per denomination).',
        });
        return;
      }

      const qty100 = raw100;
      const qty200 = raw200;
      const qty300 = raw300;

      if (qty100 + qty200 + qty300 <= 0) {
        res.status(400).json({ error: 'Select at least one stamp (Rs 100, 200, or 300).' });
        return;
      }

      const note = String(req.body?.note || '').trim().slice(0, 300);
      const cfg = await getPortalConfig();
      const rate100 = Math.max(1, Math.floor(Number(cfg.rate100) || 50));
      const rate200 = Math.max(1, Math.floor(Number(cfg.rate200) || 100));
      const rate300 = Math.max(1, Math.floor(Number(cfg.rate300) || 150));
      const totalAmount = qty100 * rate100 + qty200 * rate200 + qty300 * rate300;
      const vendorUid = req.session.uid;

      const outcome = await db.transaction(async (tx) => {
        const selectVendorSql = db.isPostgres
          ? 'SELECT * FROM vendors WHERE uid = ? FOR UPDATE'
          : 'SELECT * FROM vendors WHERE uid = ?';
        const vendorRow = await tx.queryOne<Record<string, unknown>>(selectVendorSql, [vendorUid]);
        if (!vendorRow) {
          return { status: 404, error: 'Vendor account not found.' } as const;
        }
        if (vendorRow.status !== 'active') {
          return { status: 403, error: 'Active vendor account required.' } as const;
        }

        const unpaidRow = await tx.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM challans WHERE vendor_uid = ? AND status = 'unpaid'",
          [vendorUid],
        );
        const unpaidCount = Number(unpaidRow?.cnt) || 0;
        if (unpaidCount >= 3) {
          return {
            status: 400,
            error:
              'You already have pending unpaid challans saved. Please pay or cancel an existing pending challan before generating a new one.',
          } as const;
        }

        const id = generateChallanId();
        const now = new Date().toISOString();

        await tx.execute(
          `INSERT INTO challans (
            id, vendor_uid, vendor_name, vendor_code, vendor_phone, vendor_cnic,
            qty_100, qty_200, qty_300, rate_100, rate_200, rate_300, total_amount,
            payment_method, transaction_id, sender_account, slip_image, note, status, admin_note, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', ?, 'unpaid', '', ?, ?)`,
          [
            id,
            String(vendorRow.uid),
            String(vendorRow.name),
            String(vendorRow.vendor_code),
            String(vendorRow.phone),
            String(vendorRow.cnic_display),
            qty100,
            qty200,
            qty300,
            rate100,
            rate200,
            rate300,
            totalAmount,
            note,
            now,
            now,
          ],
        );

        const inserted = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM challans WHERE id = ?',
          [id],
        );
        return { status: 201, row: inserted! } as const;
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      const [withQr] = await attachAmountQrs([mapChallanRow(outcome.row)], cfg);
      void sendAdminPushNotification(db, {
        title: 'New Challan Created',
        body: `${withQr.vendorName} generated Challan ${withQr.id} for Rs ${withQr.totalAmount.toLocaleString()}/- (unpaid).`,
        url: '/?page=admin-challans',
        tag: `challan-new-${withQr.id}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '🧾 New Challan Created',
        lines: [
          `Challan: ${withQr.id}`,
          `Vendor: ${withQr.vendorName} (${withQr.vendorCode})`,
          `Amount: Rs ${withQr.totalAmount.toLocaleString()}/-`,
          `Stock: 100×${withQr.qty100}, 200×${withQr.qty200}, 300×${withQr.qty300}`,
          'Status: Unpaid (awaiting payment slip)',
        ],
      });
      res.status(201).json({ challan: withQr });
    }),
  );

  app.post(
    '/api/vendor/challans/:id/pay',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const cfg = await getPortalConfig();
      const isCardMode = cfg.paymentMode === 'card';
      const paymentMethod = isCardMode
        ? 'Card Payment (Online Checkout)'
        : String(req.body?.paymentMethod || 'Scan to Pay (QR Code)').trim().slice(0, 50) ||
          'Scan to Pay (QR Code)';
      const transactionId = String(req.body?.transactionId || '').trim().slice(0, 80);
      const senderAccount = String(req.body?.senderAccount || '').trim().slice(0, 50);
      const noteInput = req.body?.note !== undefined ? String(req.body.note).trim().slice(0, 300) : undefined;

      let slipImage = '';
      try {
        slipImage = validateSlipImage(req.body?.slipImage);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid slip image.' });
        return;
      }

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
      const effectiveTid = (transactionId || slipDetails?.transactionId || '').slice(0, 80);
      const effectiveSenderFromSlip = [slipDetails?.senderName, slipDetails?.senderNumber]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 80);
      const effectivePaymentMethod = isCardMode
        ? 'Card Payment (Online Checkout)'
        : slipDetails?.bankOrApp
        ? slipDetails.bankOrApp.slice(0, 50)
        : paymentMethod;

      if (!effectiveTid && !slipImage) {
        res.status(400).json({
          error: isCardMode
            ? 'Please upload your payment receipt for proof or enter your Payment Reference / Auth ID.'
            : 'Please upload your payment slip for proof or enter a Transaction ID / Reference No.',
        });
        return;
      }
      const normalizedSenderAccount =
        senderAccount || effectiveSenderFromSlip || (isCardMode ? 'CARD-ONLINE' : 'QR-PAY');

      const vendorUid = req.session.uid;
      const outcome = await db.transaction(async (tx) => {
        const selectSql = db.isPostgres
          ? 'SELECT * FROM challans WHERE id = ? FOR UPDATE'
          : 'SELECT * FROM challans WHERE id = ?';
        const row = await tx.queryOne<Record<string, unknown>>(selectSql, [id]);
        if (!row || String(row.vendor_uid) !== vendorUid) {
          return { status: 404, error: 'Challan not found.' } as const;
        }
        if (String(row.status) !== 'unpaid') {
          return {
            status: 400,
            error: 'Only pending unpaid challans can be submitted for verification.',
          } as const;
        }

        const now = new Date().toISOString();
        const nextNote = noteInput !== undefined ? noteInput : String(row.note || '');
        const slipMetaJson = slipDetails ? JSON.stringify(slipDetails) : '';
        await tx.execute(
          `UPDATE challans
           SET payment_method = ?, transaction_id = ?, sender_account = ?, slip_image = ?, slip_meta_json = ?, note = ?, status = 'pending', updated_at = ?
           WHERE id = ? AND vendor_uid = ?`,
          [
            effectivePaymentMethod,
            effectiveTid || 'SLIP-UPLOADED',
            normalizedSenderAccount,
            slipImage,
            slipMetaJson,
            nextNote,
            now,
            id,
            vendorUid,
          ],
        );

        const updated = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM challans WHERE id = ?',
          [id],
        );
        return { status: 200, row: updated! } as const;
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      const [withQr] = await attachAmountQrs([mapChallanRow(outcome.row)], cfg);
      void sendAdminPushNotification(db, {
        title: 'Challan Payment Submitted',
        body: `${withQr.vendorName} paid Rs ${withQr.totalAmount.toLocaleString()}/- for Challan ${withQr.id}.`,
        url: '/?page=admin-challans',
        tag: `challan-${withQr.id}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '💳 Challan Payment Submitted',
        lines: [
          `Challan: ${withQr.id}`,
          `Vendor: ${withQr.vendorName} (${withQr.vendorCode})`,
          `Amount: Rs ${withQr.totalAmount.toLocaleString()}/-`,
          `Stock: 100×${withQr.qty100}, 200×${withQr.qty200}, 300×${withQr.qty300}`,
          `TID: ${withQr.transactionId || 'SLIP-UPLOADED'}`,
          `Method: ${withQr.paymentMethod || 'N/A'}`,
        ],
        slipImage,
        action: { kind: 'challan', id: withQr.id },
      });
      res.json({ challan: withQr });
    }),
  );

  app.post(
    '/api/vendor/challans/:id/cancel',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      if (req.body?.confirmed !== true) {
        res.status(400).json({ error: 'Please confirm challan cancellation before proceeding.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const vendorUid = req.session.uid;

      const outcome = await db.transaction(async (tx) => {
        const selectSql = db.isPostgres
          ? 'SELECT * FROM challans WHERE id = ? FOR UPDATE'
          : 'SELECT * FROM challans WHERE id = ?';
        const row = await tx.queryOne<Record<string, unknown>>(selectSql, [id]);
        if (!row || String(row.vendor_uid) !== vendorUid) {
          return { status: 404, error: 'Challan not found.' } as const;
        }
        if (String(row.status) !== 'unpaid') {
          return {
            status: 400,
            error: 'Only unpaid pending challans can be cancelled.',
          } as const;
        }

        const now = new Date().toISOString();
        await tx.execute(
          `UPDATE challans SET status = 'cancelled', updated_at = ? WHERE id = ? AND vendor_uid = ?`,
          [now, id, vendorUid],
        );
        const updated = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM challans WHERE id = ?',
          [id],
        );
        return { status: 200, row: updated! } as const;
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      const cancelled = mapChallanRow(outcome.row);
      void sendAdminPushNotification(db, {
        title: 'Challan Cancelled',
        body: `${cancelled.vendorName} cancelled unpaid Challan ${cancelled.id} (Rs ${cancelled.totalAmount.toLocaleString()}/-).`,
        url: '/?page=admin-challans',
        tag: `challan-cancel-${cancelled.id}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '🚫 Challan Cancelled',
        lines: [
          `Challan: ${cancelled.id}`,
          `Vendor: ${cancelled.vendorName} (${cancelled.vendorCode})`,
          `Amount: Rs ${cancelled.totalAmount.toLocaleString()}/-`,
        ],
      });
      res.json({ ok: true, challan: cancelled });
    }),
  );

  // Vendor ID Notifications (List active & Dismiss)
  app.get(
    '/api/vendor/notifications',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const notifications = await getActiveVendorNotifications(db, req.session.uid);
      res.json({ notifications });
    }),
  );

  app.post(
    '/api/vendor/notifications/:id/dismiss',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const now = new Date().toISOString();
      await db.execute(
        'UPDATE vendor_notifications SET dismissed = 1, dismissed_at = ? WHERE id = ? AND vendor_uid = ?',
        [now, id, req.session.uid],
      );
      const notifications = await getActiveVendorNotifications(db, req.session.uid);
      res.json({ ok: true, notifications });
    }),
  );

  // Vendor Stamps & Issuance Routes
  app.get(
    '/api/vendor/stamps',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const amount = Number(req.query.amount || 0);
      const q = String(req.query.q || '').trim().toLowerCase();
      const cnic = String(req.query.cnic || '').replace(/\D/g, '');
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      const where: string[] = ['vendor_uid = ?'];
      const params: unknown[] = [req.session.uid];
      if (amount === 100 || amount === 200 || amount === 300) {
        where.push('amount = ?');
        params.push(amount);
      }
      if (cnic) {
        where.push("REPLACE(applicant_cnic, '-', '') LIKE ?");
        params.push(`%${cnic}%`);
      }
      if (q) {
        const cleanedSerial = q.replace(/^#/, '');
        const serialNum = /^\d+$/.test(cleanedSerial) ? Number(cleanedSerial) : -1;
        const like = `%${q}%`;
        if (serialNum > 0) {
          where.push(
            '(serial_no = ? OR LOWER(id) LIKE ? OR LOWER(applicant_name) LIKE ? OR LOWER(COALESCE(applicant_contact, \'\')) LIKE ? OR LOWER(description) LIKE ? OR LOWER(reason) LIKE ?)',
          );
          params.push(serialNum, like, like, like, like, like);
        } else {
          where.push(
            '(LOWER(id) LIKE ? OR LOWER(applicant_name) LIKE ? OR LOWER(COALESCE(applicant_contact, \'\')) LIKE ? OR LOWER(description) LIKE ? OR LOWER(reason) LIKE ?)',
          );
          params.push(like, like, like, like, like);
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        const d = new Date(`${from}T00:00:00.000+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at >= ?');
          params.push(d.toISOString());
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        const d = new Date(`${to}T23:59:59.999+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at <= ?');
          params.push(d.toISOString());
        }
      }

      const whereSql = `WHERE ${where.join(' AND ')}`;
      const [vendorRow, countRow, rows] = await Promise.all([
        db.queryOne<Record<string, unknown>>('SELECT * FROM vendors WHERE uid = ?', [
          req.session.uid,
        ]),
        db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM stamps ${whereSql}`,
          params,
        ),
        db.queryAll<Record<string, unknown>>(
          `SELECT * FROM stamps ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
      ]);
      const total = Number(countRow?.cnt) || 0;
      const nextOffset = offset + rows.length;
      res.json({
        stamps: rows.map(mapStampRow),
        total,
        hasMore: nextOffset < total,
        nextOffset,
        vendor: vendorRow ? await mapVendorRow(vendorRow) : null,
      });
    }),
  );

  app.post(
    '/api/vendor/stamps/allocate-serial',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const amount = Number(req.body?.amount);
      if (amount !== 100 && amount !== 200 && amount !== 300) {
        res.status(400).json({ error: 'Only Rs 100, Rs 200, or Rs 300 stamps are allowed.' });
        return;
      }
      const vendorRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [req.session.uid],
      );
      if (!vendorRow) {
        res.status(404).json({ error: 'Vendor account not found.' });
        return;
      }
      if (vendorRow.status !== 'active') {
        res.status(403).json({ error: 'Your vendor account is suspended.' });
        return;
      }
      const stockCol = amount === 100 ? 'stock_100' : amount === 200 ? 'stock_200' : 'stock_300';
      const currentStock = Number(vendorRow[stockCol]) || 0;
      if (currentStock < 1) {
        res.status(400).json({
          error: `No Rs ${amount}/- stamps left in your stock. Create a Challan 32-A first.`,
        });
        return;
      }
      const cfg = await getPortalConfig();
      let serialId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
      for (let i = 0; i < 5; i++) {
        const exists = await db.queryOne('SELECT id FROM stamps WHERE id = ?', [serialId]);
        if (!exists) break;
        serialId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
      }
      const seqRow = await db.queryOne<{ current_max: number | string; total_cnt: number | string }>(
        'SELECT COALESCE(MAX(vendor_seq), 0) AS current_max, COUNT(*) AS total_cnt FROM stamps WHERE vendor_uid = ?',
        [req.session.uid],
      );
      const nextVendorSeq =
        Math.max(Number(seqRow?.current_max) || 0, Number(seqRow?.total_cnt) || 0) + 1;
      res.json({
        serialId,
        nextVendorSeq,
        totalIssued: Number(seqRow?.total_cnt) || 0,
      });
    }),
  );

  // Return up to 4 unique available serial numbers per denomination (100 / 200 / 300)
  app.get(
    '/api/vendor/stamps/available-serials',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const vendorRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [req.session.uid],
      );
      if (!vendorRow) {
        res.status(404).json({ error: 'Vendor account not found.' });
        return;
      }
      if (vendorRow.status !== 'active') {
        res.status(403).json({ error: 'Your vendor account is suspended.' });
        return;
      }
      const cfg = await getPortalConfig();
      const cityCode = String(vendorRow.city_code || 'MLT');
      const used = new Set<string>();
      const excludeParam = String(req.query.exclude || '');
      if (excludeParam) {
        for (const raw of excludeParam.split(',')) {
          const clean = raw.trim().toUpperCase();
          if (clean) used.add(clean);
        }
      }

      const makePool = async (count: number): Promise<string[]> => {
        const list: string[] = [];
        let attempts = 0;
        while (list.length < count && attempts < 60) {
          attempts++;
          const candidate = generateStampId(cfg.provincePrefix, cityCode);
          if (used.has(candidate)) continue;
          const exists = await db.queryOne('SELECT id FROM stamps WHERE id = ?', [candidate]);
          if (exists) continue;
          used.add(candidate);
          list.push(candidate);
        }
        return list;
      };

      const stock100 = Math.max(0, Number(vendorRow.stock_100) || 0);
      const stock200 = Math.max(0, Number(vendorRow.stock_200) || 0);
      const stock300 = Math.max(0, Number(vendorRow.stock_300) || 0);

      const [pool100, pool200, pool300] = await Promise.all([
        makePool(Math.min(4, stock100)),
        makePool(Math.min(2, stock200)),
        makePool(Math.min(1, stock300)),
      ]);

      const seqRow = await db.queryOne<{ current_max: number | string; total_cnt: number | string }>(
        'SELECT COALESCE(MAX(vendor_seq), 0) AS current_max, COUNT(*) AS total_cnt FROM stamps WHERE vendor_uid = ?',
        [req.session.uid],
      );
      const nextVendorSeq =
        Math.max(Number(seqRow?.current_max) || 0, Number(seqRow?.total_cnt) || 0) + 1;

      res.json({
        serials: {
          100: pool100,
          200: pool200,
          300: pool300,
        },
        nextVendorSeq,
        totalIssued: Number(seqRow?.total_cnt) || 0,
      });
    }),
  );

  // Batch issue up to 4 low-value stamps together with ONE Email OTP verification
  app.post(
    '/api/vendor/stamps/batch',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length < 1 || rawItems.length > 4) {
        res.status(400).json({ error: 'Please add between 1 and 4 stamps to issue together.' });
        return;
      }

      const applicantName = String(req.body?.applicantName || '').trim().toUpperCase().slice(0, 100);
      const applicantCnic = formatCnicDisplay(String(req.body?.applicantCnic || ''));
      const relationType = String(req.body?.relationType || 'S/O').trim();
      const relationName = String(req.body?.relationName || '').trim().toUpperCase().slice(0, 100);
      const applicantContact = String(req.body?.applicantContact || '').trim().slice(0, 30);
      const applicantEmail = String(req.body?.applicantEmail || '').trim().slice(0, 100);
      const address = String(req.body?.address || '').trim().toUpperCase().slice(0, 150);

      const isAgent =
        req.body?.applicantThrough === 'Agent' ||
        (req.body?.agent !== undefined &&
          String(req.body.agent).trim() !== '' &&
          String(req.body.agent).trim().toLowerCase() !== 'self');

      let agent = 'Self';
      if (isAgent) {
        const agentName = String(req.body?.agentName || '').trim().toUpperCase().slice(0, 80);
        const rawAgentCnic = String(req.body?.agentCnic || '');
        const agentCnicDigits = rawAgentCnic.replace(/\D/g, '');
        const agentCnic = formatCnicDisplay(rawAgentCnic);
        const agentPhone = String(req.body?.agentPhone || '').trim().slice(0, 30);

        if (agentName.length < 2) {
          res.status(400).json({ error: 'Agent full name is required.' });
          return;
        }
        if (agentCnicDigits.length !== 13) {
          res.status(400).json({ error: 'A valid 13-digit Agent CNIC number is required.' });
          return;
        }
        if (agentPhone.replace(/\D/g, '').length < 10) {
          res.status(400).json({ error: 'A valid Agent phone number is required.' });
          return;
        }
        agent = `${agentName} [${agentCnic}] (${agentPhone})`.slice(0, 180);
      }

      if (
        applicantName.length < 2 ||
        applicantCnic.length < 5 ||
        relationName.length < 2 ||
        address.length < 2
      ) {
        res.status(400).json({ error: 'Please complete all required applicant fields.' });
        return;
      }

      if (applicantContact.replace(/\D/g, '').length < 10) {
        res.status(400).json({
          error: 'A valid mobile phone number (registered in the applicant name) is required.',
        });
        return;
      }

      const items: Array<{
        reservedSerial: string;
        amount: 100 | 200 | 300;
        description: string;
        reason: string;
      }> = [];
      const seenSerials = new Set<string>();
      const needed: Record<100 | 200 | 300, number> = { 100: 0, 200: 0, 300: 0 };

      for (const raw of rawItems) {
        const amt = Number(raw?.amount);
        if (amt !== 100 && amt !== 200 && amt !== 300) {
          res.status(400).json({ error: 'Only Rs 100, Rs 200, or Rs 300 stamps are allowed.' });
          return;
        }
        const desc = String(raw?.description || '').trim().toUpperCase().slice(0, 200);
        const rsn = String(raw?.reason || '').trim().slice(0, 500);
        const ser = String(raw?.reservedSerial || '').trim().toUpperCase();
        if (desc.length < 3 || rsn.length < 2) {
          res.status(400).json({ error: 'Every stamp in the batch needs a valid purpose and reason.' });
          return;
        }
        if (ser && seenSerials.has(ser)) {
          res.status(400).json({ error: `Duplicate serial number in batch: ${ser}` });
          return;
        }
        if (ser) seenSerials.add(ser);
        needed[amt] += 1;
        items.push({ reservedSerial: ser, amount: amt, description: desc, reason: rsn });
      }
      if (needed[100] > 4) {
        res.status(400).json({ error: 'Maximum 4 Rs 100/- stamps are allowed per batch.' });
        return;
      }
      if (needed[200] > 2) {
        res.status(400).json({ error: 'Maximum 2 Rs 200/- stamps are allowed per batch.' });
        return;
      }
      if (needed[300] > 1) {
        res.status(400).json({ error: 'Maximum 1 Rs 300/- stamp is allowed per batch.' });
        return;
      }

      const allowedRelations = ['S/O', 'D/O', 'W/O', 'F/O', 'Guardian', 'Representative From'];
      const safeRelation = allowedRelations.includes(relationType) ? relationType : 'S/O';
      const cfg = await getPortalConfig();
      const otpEmailClean = applicantEmail.trim().toLowerCase();
      if (Boolean(cfg.requireStampEmailOtp)) {
        if (!otpEmailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otpEmailClean)) {
          res.status(400).json({ error: 'Please enter a valid Email for OTP Verification.' });
          return;
        }
      }

      const vendorUid = req.session.uid;
      const txOutcome = await db.transaction(async (tx) => {
        const selectVendorSql = db.isPostgres
          ? 'SELECT * FROM vendors WHERE uid = ? FOR UPDATE'
          : 'SELECT * FROM vendors WHERE uid = ?';
        const vendorRow = await tx.queryOne<Record<string, unknown>>(selectVendorSql, [vendorUid]);
        if (!vendorRow) return { status: 404, error: 'Vendor account not found.' } as const;
        if (vendorRow.status !== 'active') {
          return { status: 403, error: 'Your vendor account is suspended.' } as const;
        }

        if (
          (Number(vendorRow.stock_100) || 0) < needed[100] ||
          (Number(vendorRow.stock_200) || 0) < needed[200] ||
          (Number(vendorRow.stock_300) || 0) < needed[300]
        ) {
          return {
            status: 400,
            error: 'Insufficient stamp stock for one or more selected denominations.',
          } as const;
        }

        if (Boolean(cfg.requireStampEmailOtp) && (await hasAnyConfiguredEmailSender(tx))) {
          const otpCheck = await verifyAndConsumeStampOtp(
            tx,
            vendorUid,
            otpEmailClean,
            String(req.body?.emailOtp || ''),
          );
          if (!otpCheck.ok) {
            return {
              status: 400,
              error: otpCheck.error || 'Invalid Email OTP verification code.',
            } as const;
          }
        }

        const cleanPrefix =
          (cfg.provincePrefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
        const cleanCity =
          String(vendorRow.city_code || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
        const expectedPrefix = `${cleanPrefix}-${cleanCity}-`;

        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const issueDateDisplay = formatIssueDate(nowDate);
        const validityDateDisplay = formatValidityDate(nowDate);
        const vendorInformation = `${String(vendorRow.name)} | ${String(vendorRow.vendor_code)} | ${String(vendorRow.office_location)}`;

        const seqRow = await tx.queryOne<{ next_seq: number | string }>(
          'SELECT COALESCE(MAX(vendor_seq), 0) AS next_seq FROM stamps WHERE vendor_uid = ?',
          [vendorUid],
        );
        let nextSeq = Number(seqRow?.next_seq) || 0;

        const createdRows: Array<Record<string, unknown>> = [];
        for (const item of items) {
          let stampId = item.reservedSerial;
          if (stampId) {
            if (
              !stampId.startsWith(expectedPrefix) ||
              !/^[A-Z0-9]+-[A-Z0-9]+-[A-F0-9]{16}$/.test(stampId)
            ) {
              return { status: 400, error: `Invalid Stamp Serial Number: ${stampId}` } as const;
            }
            const already = await tx.queryOne('SELECT id FROM stamps WHERE id = ?', [stampId]);
            if (already) {
              return {
                status: 409,
                error: `Serial ${stampId} has already been issued. Please refresh available serials.`,
              } as const;
            }
          } else {
            stampId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
          }

          nextSeq += 1;
          const amountInWords = numberToWordsPKR(item.amount);
          await tx.execute(
            `INSERT INTO stamps (
              id, vendor_uid, vendor_information, type, amount, amount_in_words,
              description, applicant_name, applicant_cnic, relation_type, relation_name,
              applicant_contact, applicant_email, agent, address, reason,
              issue_date_display, validity_date_display, status, vendor_seq, created_at
            ) VALUES (?, ?, ?, 'Low Denomination', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?)`,
            [
              stampId,
              vendorUid,
              vendorInformation,
              item.amount,
              amountInWords,
              item.description,
              applicantName,
              applicantCnic,
              safeRelation,
              relationName,
              applicantContact,
              applicantEmail,
              agent,
              address,
              item.reason,
              issueDateDisplay,
              validityDateDisplay,
              nextSeq,
              nowIso,
            ],
          );
          await recordStampIssuanceLog(tx, {
            vendorUid,
            vendorName: String(vendorRow.name),
            vendorCode: String(vendorRow.vendor_code),
            category: 'low',
            accessMode: 'stock',
            stampId,
            amount: item.amount,
            partyMode: 'low',
            purpose: item.description,
            reason: item.reason,
            applicantName,
            applicantCnic,
            issuedAtIso: nowIso,
          });
          const createdStamp = await tx.queryOne<Record<string, unknown>>(
            'SELECT * FROM stamps WHERE id = ?',
            [stampId],
          );
          if (createdStamp) createdRows.push(createdStamp);
        }

        await tx.execute(
          `UPDATE vendors
           SET stock_100 = stock_100 - ?,
               stock_200 = stock_200 - ?,
               stock_300 = stock_300 - ?,
               total_issued = total_issued + ?,
               updated_at = ?
           WHERE uid = ?`,
          [needed[100], needed[200], needed[300], items.length, nowIso, vendorUid],
        );

        const updatedVendor = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM vendors WHERE uid = ?',
          [vendorUid],
        );
        return {
          status: 201,
          stampRows: createdRows,
          vendorRow: updatedVendor!,
        } as const;
      });

      if ('error' in txOutcome) {
        res.status(txOutcome.status).json({ error: txOutcome.error });
        return;
      }

      const stampsOut = txOutcome.stampRows.map((r) => mapStampRow(r));
      const vendorOut = await mapVendorRow(txOutcome.vendorRow);
      const proto =
        (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
        req.protocol ||
        'https';
      const host =
        (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
        req.get('host') ||
        '';
      const baseOrigin =
        (process.env.APP_URL || '').replace(/\/+$/, '') || (host ? `${proto}://${host}` : '');

      void sendAdminPushNotification(db, {
        title: stampsOut.length > 1 ? `${stampsOut.length} E-Stamps Issued` : 'E-Stamp Issued',
        body: `${vendorOut.name} issued ${stampsOut.length} stamp(s) for ${applicantName} (total Rs ${stampsOut.reduce((s, x) => s + x.amount, 0).toLocaleString()}/-).`,
        url: '/?page=admin-stamps',
        tag: `stamp-${stampsOut[0]?.id || 'batch'}`,
      });
      void sendTelegramAdminAlert(db, {
        title: stampsOut.length > 1 ? `📄 ${stampsOut.length} E-Stamps Issued` : '📄 E-Stamp Issued',
        lines: [
          `Vendor: ${vendorOut.name} (${vendorOut.vendorCode})`,
          `Applicant: ${applicantName}`,
          `Total: Rs ${stampsOut.reduce((s, x) => s + x.amount, 0).toLocaleString()}/-`,
          `Serials: ${stampsOut.map((x) => x.id).join(', ')}`,
        ],
      });

      for (const st of stampsOut) {
        const verifyUrl = `${baseOrigin}/zameen.gov/${encodeURIComponent(st.id)}`;
        if (vendorOut.email) {
          try {
            await notifyStampIssued(db, cfg, {
              toEmail: vendorOut.email,
              vendorCode: vendorOut.vendorCode,
              stampId: st.id,
              serialNo: st.serialNo,
              amount: st.amount,
              applicantName,
              applicantCnic,
              issueDateDisplay: st.issueDateDisplay,
              validityDateDisplay: st.validityDateDisplay,
              reason: st.reason,
              verifyUrl,
            });
          } catch (err) {
            console.error('Vendor batch stamp email error:', err);
          }
        }
        if (
          applicantEmail &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail) &&
          applicantEmail.toLowerCase() !== vendorOut.email.toLowerCase()
        ) {
          try {
            await notifyStampIssued(db, cfg, {
              toEmail: applicantEmail,
              vendorCode: vendorOut.vendorCode,
              stampId: st.id,
              serialNo: st.serialNo,
              amount: st.amount,
              applicantName,
              applicantCnic,
              issueDateDisplay: st.issueDateDisplay,
              validityDateDisplay: st.validityDateDisplay,
              reason: st.reason,
              verifyUrl,
            });
          } catch (err) {
            console.error('Applicant batch stamp email error:', err);
          }
        }
      }

      res.status(201).json({
        stamps: stampsOut,
        stamp: stampsOut[0],
        vendor: vendorOut,
      });
    }),
  );

  app.post(
    '/api/vendor/stamps/send-otp',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const amount = Number(req.body?.amount);
      if (amount !== 100 && amount !== 200 && amount !== 300) {
        res.status(400).json({ error: 'Select Rs 100, Rs 200, or Rs 300.' });
        return;
      }
      const vendorRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [req.session.uid],
      );
      if (!vendorRow || vendorRow.status !== 'active') {
        res.status(403).json({ error: 'Active vendor account required.' });
        return;
      }
      const targetEmail = String(req.body?.applicantEmail || '').trim().toLowerCase();
      if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || targetEmail.length > 120) {
        res.status(400).json({
          error: 'Please enter a valid email address for OTP verification in the form.',
        });
        return;
      }
      const cfg = await getPortalConfig();
      if (!(await hasAnyConfiguredEmailSender(db))) {
        res.status(400).json({
          error: 'Email OTP verification service is currently unavailable. Please try again later.',
        });
        return;
      }
      const result = await createAndSendStampOtp(db, cfg, {
        vendorUid: String(vendorRow.uid),
        vendorName: String(vendorRow.name),
        vendorCode: String(vendorRow.vendor_code),
        targetEmail,
        amount,
        applicantName: String(req.body?.applicantName || '').trim().toUpperCase(),
        applicantCnic: formatCnicDisplay(String(req.body?.applicantCnic || '')),
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send OTP email.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/vendor/stamps',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }

      const amount = Number(req.body?.amount);
      if (amount !== 100 && amount !== 200 && amount !== 300) {
        res.status(400).json({ error: 'Only Rs 100, Rs 200, or Rs 300 stamps are allowed.' });
        return;
      }

      const description = String(req.body?.description || '').trim().toUpperCase().slice(0, 200);
      const applicantName = String(req.body?.applicantName || '').trim().toUpperCase().slice(0, 100);
      const applicantCnic = formatCnicDisplay(String(req.body?.applicantCnic || ''));
      const relationType = String(req.body?.relationType || 'S/O').trim();
      const relationName = String(req.body?.relationName || '').trim().toUpperCase().slice(0, 100);
      const applicantContact = String(req.body?.applicantContact || '').trim().slice(0, 30);
      const applicantEmail = String(req.body?.applicantEmail || '').trim().slice(0, 100);
      const isAgent =
        req.body?.applicantThrough === 'Agent' ||
        (req.body?.agent !== undefined &&
          String(req.body.agent).trim() !== '' &&
          String(req.body.agent).trim().toLowerCase() !== 'self');

      let agent = 'Self';
      if (isAgent) {
        const agentName = String(req.body?.agentName || '').trim().toUpperCase().slice(0, 80);
        const rawAgentCnic = String(req.body?.agentCnic || '');
        const agentCnicDigits = rawAgentCnic.replace(/\D/g, '');
        const agentCnic = formatCnicDisplay(rawAgentCnic);
        const agentPhone = String(req.body?.agentPhone || '').trim().slice(0, 30);

        if (agentName.length < 2) {
          res.status(400).json({ error: 'Agent full name is required.' });
          return;
        }
        if (agentCnicDigits.length !== 13) {
          res.status(400).json({ error: 'A valid 13-digit Agent CNIC number is required.' });
          return;
        }
        if (agentPhone.replace(/\D/g, '').length < 10) {
          res.status(400).json({ error: 'A valid Agent phone number is required.' });
          return;
        }

        agent = `${agentName} [${agentCnic}] (${agentPhone})`.slice(0, 180);
      }

      const address = String(req.body?.address || '').trim().toUpperCase().slice(0, 150);
      const reason = String(req.body?.reason || '').trim().slice(0, 500);

      if (
        description.length < 3 ||
        applicantName.length < 2 ||
        applicantCnic.length < 5 ||
        relationName.length < 2 ||
        address.length < 2 ||
        reason.length < 2
      ) {
        res.status(400).json({ error: 'Please complete all required applicant and stamp fields.' });
        return;
      }

      if (applicantContact.replace(/\D/g, '').length < 10) {
        res.status(400).json({
          error: 'A valid mobile phone number (registered in the applicant name) is required.',
        });
        return;
      }

      const allowedRelations = ['S/O', 'D/O', 'W/O', 'F/O', 'Guardian', 'Representative From'];
      const safeRelation = allowedRelations.includes(relationType) ? relationType : 'S/O';
      const stockCol = amount === 100 ? 'stock_100' : amount === 200 ? 'stock_200' : 'stock_300';

      const cfg = await getPortalConfig();
      const otpEmailClean = applicantEmail.trim().toLowerCase();
      if (Boolean(cfg.requireStampEmailOtp)) {
        if (!otpEmailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otpEmailClean)) {
          res.status(400).json({
            error: 'Please enter a valid Email for OTP Verification.',
          });
          return;
        }
      }
      const requestedSerial = String(req.body?.reservedSerial || '').trim().toUpperCase();
      const vendorUid = req.session.uid;

      const txOutcome = await db.transaction(async (tx) => {
        const selectVendorSql = db.isPostgres
          ? 'SELECT * FROM vendors WHERE uid = ? FOR UPDATE'
          : 'SELECT * FROM vendors WHERE uid = ?';
        const vendorRow = await tx.queryOne<Record<string, unknown>>(selectVendorSql, [vendorUid]);

        if (!vendorRow) {
          return { status: 404, error: 'Vendor account not found.' } as const;
        }
        if (vendorRow.status !== 'active') {
          return { status: 403, error: 'Your vendor account is suspended.' } as const;
        }

        const currentStock = Number(vendorRow[stockCol]) || 0;
        if (currentStock < 1) {
          return {
            status: 400,
            error: `Insufficient balance for Rs ${amount}/- stamps. Generate a Challan 32-A to add Rs ${amount}/- stamps.`,
          } as const;
        }

        if (Boolean(cfg.requireStampEmailOtp) && (await hasAnyConfiguredEmailSender(tx))) {
          const otpCheck = await verifyAndConsumeStampOtp(
            tx,
            vendorUid,
            otpEmailClean,
            String(req.body?.emailOtp || ''),
          );
          if (!otpCheck.ok) {
            return {
              status: 400,
              error: otpCheck.error || 'Invalid Email OTP verification code.',
            } as const;
          }
        }

        const cleanPrefix =
          (cfg.provincePrefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
        const cleanCity =
          String(vendorRow.city_code || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
        let stampId: string;
        if (requestedSerial) {
          const expectedPrefix = `${cleanPrefix}-${cleanCity}-`;
          if (
            !requestedSerial.startsWith(expectedPrefix) ||
            !/^[A-Z0-9]+-[A-Z0-9]+-[A-F0-9]{16}$/.test(requestedSerial)
          ) {
            return { status: 400, error: 'Invalid Stamp Serial Number provided.' } as const;
          }
          const alreadyExists = await tx.queryOne('SELECT id FROM stamps WHERE id = ?', [
            requestedSerial,
          ]);
          if (alreadyExists) {
            return {
              status: 409,
              error: 'This Stamp Serial Number has already been issued. Please generate a new serial.',
            } as const;
          }
          stampId = requestedSerial;
        } else {
          stampId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
        }

        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const issueDateDisplay = formatIssueDate(nowDate);
        const validityDateDisplay = formatValidityDate(nowDate);
        const amountInWords = numberToWordsPKR(amount);
        const vendorInformation = `${String(vendorRow.name)} | ${String(vendorRow.vendor_code)} | ${String(vendorRow.office_location)}`;

        const seqRow = await tx.queryOne<{ next_seq: number | string }>(
          'SELECT COALESCE(MAX(vendor_seq), 0) + 1 AS next_seq FROM stamps WHERE vendor_uid = ?',
          [vendorUid],
        );
        const vendorSeq = Number(seqRow?.next_seq) || 1;

        await tx.execute(
          `UPDATE vendors SET ${stockCol} = ${stockCol} - 1, total_issued = total_issued + 1, updated_at = ? WHERE uid = ?`,
          [nowIso, vendorUid],
        );

        await tx.execute(
          `INSERT INTO stamps (
            id, vendor_uid, vendor_information, type, amount, amount_in_words,
            description, applicant_name, applicant_cnic, relation_type, relation_name,
            applicant_contact, applicant_email, agent, address, reason,
            issue_date_display, validity_date_display, status, vendor_seq, created_at
          ) VALUES (?, ?, ?, 'Low Denomination', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?)`,
          [
            stampId,
            vendorUid,
            vendorInformation,
            amount,
            amountInWords,
            description,
            applicantName,
            applicantCnic,
            safeRelation,
            relationName,
            applicantContact,
            applicantEmail,
            agent,
            address,
            reason,
            issueDateDisplay,
            validityDateDisplay,
            vendorSeq,
            nowIso,
          ],
        );

        await recordStampIssuanceLog(tx, {
          vendorUid,
          vendorName: String(vendorRow.name),
          vendorCode: String(vendorRow.vendor_code),
          category: 'low',
          accessMode: 'stock',
          stampId,
          amount,
          partyMode: 'low',
          purpose: description,
          reason,
          applicantName,
          applicantCnic,
          issuedAtIso: nowIso,
        });

        const updatedVendor = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM vendors WHERE uid = ?',
          [vendorUid],
        );
        const createdStamp = await tx.queryOne<Record<string, unknown>>(
          'SELECT * FROM stamps WHERE id = ?',
          [stampId],
        );

        return {
          status: 201,
          stampRow: createdStamp!,
          vendorRow: updatedVendor!,
          vendorSeq,
          stampId,
          issueDateDisplay,
          validityDateDisplay,
        } as const;
      });

      if ('error' in txOutcome) {
        res.status(txOutcome.status).json({ error: txOutcome.error });
        return;
      }

      const stampOut = mapStampRow(txOutcome.stampRow);
      const vendorOut = await mapVendorRow(txOutcome.vendorRow);
      const proto =
        (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
        req.protocol ||
        'https';
      const host =
        (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
        req.get('host') ||
        '';
      const baseOrigin =
        (process.env.APP_URL || '').replace(/\/+$/, '') || (host ? `${proto}://${host}` : '');
      const verifyUrl = `${baseOrigin}/zameen.gov/${encodeURIComponent(txOutcome.stampId)}`;

      void sendAdminPushNotification(db, {
        title: 'E-Stamp Issued',
        body: `${vendorOut.name} issued Rs ${amount.toLocaleString()}/- stamp (${txOutcome.stampId}) for ${applicantName}.`,
        url: '/?page=admin-stamps',
        tag: `stamp-${txOutcome.stampId}`,
      });
      void sendTelegramAdminAlert(db, {
        title: '📄 E-Stamp Issued',
        lines: [
          `Vendor: ${vendorOut.name} (${vendorOut.vendorCode})`,
          `Applicant: ${applicantName}`,
          `Amount: Rs ${amount.toLocaleString()}/-`,
          `Serial: ${txOutcome.stampId}`,
        ],
      });

      if (vendorOut.email) {
        try {
          await notifyStampIssued(db, cfg, {
            toEmail: vendorOut.email,
            vendorCode: vendorOut.vendorCode,
            stampId: txOutcome.stampId,
            serialNo: txOutcome.vendorSeq,
            amount,
            applicantName,
            applicantCnic,
            issueDateDisplay: txOutcome.issueDateDisplay,
            validityDateDisplay: txOutcome.validityDateDisplay,
            reason,
            verifyUrl,
          });
        } catch (err) {
          console.error('Vendor stamp email error:', err);
        }
      }
      if (
        applicantEmail &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail) &&
        applicantEmail.toLowerCase() !== vendorOut.email.toLowerCase()
      ) {
        try {
          await notifyStampIssued(db, cfg, {
            toEmail: applicantEmail,
            vendorCode: vendorOut.vendorCode,
            stampId: txOutcome.stampId,
            serialNo: txOutcome.vendorSeq,
            amount,
            applicantName,
            applicantCnic,
            issueDateDisplay: txOutcome.issueDateDisplay,
            validityDateDisplay: txOutcome.validityDateDisplay,
            reason,
            verifyUrl,
          });
        } catch (err) {
          console.error('Applicant stamp email error:', err);
        }
      }

      res.status(201).json({
        stamp: stampOut,
        vendor: vendorOut,
      });
    }),
  );

  // Public QR Verification (no login required)
  app.get(
    '/api/stamps/verify/:id',
    wrap(async (req, res) => {
      const cleanId = String(req.params.id || '').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,64}$/.test(cleanId)) {
        res.status(400).json({ error: 'Invalid Stamp ID format.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>('SELECT * FROM stamps WHERE id = ?', [
        cleanId,
      ]);
      if (row) {
        res.json({ stamp: mapStampRow(row) });
        return;
      }

      const hvRow = await db.queryOne<Record<string, unknown>>(
        "SELECT * FROM high_value_challans WHERE UPPER(stamp_id) = ? AND status = 'issued' LIMIT 1",
        [cleanId],
      );
      if (!hvRow) {
        res.status(404).json({ error: 'No E-Stamp record found.' });
        return;
      }

      const safeParse = (raw: unknown) => {
        try {
          return raw && typeof raw === 'string' ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          return {};
        }
      };
      const firstParty = safeParse(hvRow.first_party_json);
      const secondParty = safeParse(hvRow.second_party_json);
      const issuedDate = hvRow.issued_at ? new Date(String(hvRow.issued_at)) : new Date();
      const pkt = new Date(issuedDate.getTime() + 5 * 60 * 60 * 1000);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const pad = (n: number) => String(n).padStart(2, '0');
      let hrs = pkt.getUTCHours();
      const ampm = hrs >= 12 ? 'PM' : 'AM';
      hrs %= 12;
      if (hrs === 0) hrs = 12;
      const issueDisplay = `${pad(pkt.getUTCDate())}-${months[pkt.getUTCMonth()]}-${pkt.getUTCFullYear()}, ${pad(hrs)}:${pad(pkt.getUTCMinutes())}:${pad(pkt.getUTCSeconds())} ${ampm}`;
      const validPkt = new Date(pkt.getTime() + 7 * 24 * 60 * 60 * 1000);
      const validityDisplay = `${pad(validPkt.getUTCDate())}-${months[validPkt.getUTCMonth()]}-${validPkt.getUTCFullYear()}`;

      const stampIdOut = String(hvRow.stamp_id || cleanId);
      const psidOut = String(hvRow.psid || '');
      const challanIdOut = String(hvRow.id || '');
      const issuedIso = String(hvRow.issued_at || hvRow.created_at || '');
      const createdIso = String(hvRow.created_at || issuedIso);
      const updatedIso = String(hvRow.updated_at || issuedIso);
      const firstPartySafe = {
        name: String(firstParty.name || ''),
        relationType: (String(firstParty.relationType || 'S/O') as 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian' | 'Representative From'),
        relationName: String(firstParty.relationName || ''),
        cnic: String(firstParty.cnic || ''),
        phone: '',
        email: '',
        address: String(firstParty.address || ''),
      };
      const secondPartySafe = {
        name: String(secondParty.name || ''),
        relationType: (String(secondParty.relationType || 'S/O') as 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian' | 'Representative From'),
        relationName: String(secondParty.relationName || ''),
        cnic: String(secondParty.cnic || ''),
        phone: '',
        email: '',
        address: String(secondParty.address || ''),
      };

      const rawAgent = safeParse(hvRow.agent_json);
      const safeAgent =
        String(hvRow.tendered_by || 'Self') === 'Agent' && rawAgent.name
          ? {
              name: String(rawAgent.name || ''),
              fatherName: String(rawAgent.fatherName || ''),
              cnic: String(rawAgent.cnic || ''),
              phone: '',
            }
          : null;
      const dutyPaidBySafe: 'First Party' | 'Second Party' =
        String(hvRow.duty_paid_by || 'First Party') === 'Second Party'
          ? 'Second Party'
          : 'First Party';
      const partyModeSafe: 'two-party' | 'single-party' =
        String(hvRow.party_mode || 'two-party') === 'single-party'
          ? 'single-party'
          : 'two-party';
      const reasonSafe = String(hvRow.reason || '').trim();

      res.json({
        stamp: {
          id: stampIdOut,
          serialNo: 0,
          vendorUid: String(hvRow.vendor_uid || ''),
          vendorInformation: `${String(hvRow.vendor_name || '')} | ${String(hvRow.vendor_code || '')} | ${String(hvRow.tehsil || '')}, ${String(hvRow.district || '')}`,
          type: String(hvRow.stamp_type || 'Non-Judicial'),
          amount: Number(hvRow.denomination) || 0,
          amountInWords: String(hvRow.amount_in_words || ''),
          description: String(hvRow.purpose || ''),
          applicantName: firstPartySafe.name,
          applicantCnic: firstPartySafe.cnic,
          relationType: firstPartySafe.relationType,
          relationName: firstPartySafe.relationName,
          applicantContact: '',
          applicantEmail: '',
          agent: String(hvRow.tendered_by || 'Self'),
          address: firstPartySafe.address,
          reason:
            partyModeSafe === 'single-party'
              ? reasonSafe
              : `in the favour of ${secondPartySafe.name}`,
          issueDateDisplay: issueDisplay,
          validityDateDisplay: validityDisplay,
          status: 'valid',
          createdAt: issuedIso,
          isHighValue: true,
          psid: psidOut,
          paidThroughChallan: challanIdOut,
          highValueChallan: {
            id: challanIdOut,
            psid: psidOut,
            vendorUid: String(hvRow.vendor_uid || ''),
            vendorName: String(hvRow.vendor_name || ''),
            vendorCode: String(hvRow.vendor_code || ''),
            vendorPhone: '',
            vendorCnic: '',
            stampType: String(hvRow.stamp_type || 'Non-Judicial') === 'Judicial' ? 'Judicial' : 'Non-Judicial',
            headOfAccount: String(hvRow.head_of_account || ''),
            district: String(hvRow.district || ''),
            tehsil: String(hvRow.tehsil || ''),
            denomination: Number(hvRow.denomination) || 0,
            amountInWords: String(hvRow.amount_in_words || ''),
            purpose: String(hvRow.purpose || ''),
            partyMode: partyModeSafe,
            reason: reasonSafe,
            contractAmount: 0,
            propertyAddress: String(hvRow.property_address || ''),
            tenderedBy: String(hvRow.tendered_by || 'Self') === 'Agent' ? 'Agent' : 'Self',
            dutyPaidBy: dutyPaidBySafe,
            agent: safeAgent,
            firstParty: firstPartySafe,
            secondParty: secondPartySafe,
            paymentMethod: '',
            transactionId: '',
            senderAccount: '',
            slipImage: '',
            status: 'issued',
            stampId: stampIdOut,
            issuedAt: issuedIso,
            adminNote: '',
            printedOnDisplay: issueDisplay,
            validTillDisplay: validityDisplay,
            createdAt: createdIso,
            updatedAt: updatedIso,
          },
        },
      });
    }),
  );

  // Admin Routes
  app.get(
    '/api/admin/activity-alerts',
    requireAdmin,
    wrap(async (_req, res) => {
      const since24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      const [
        pendingChallanCount,
        pendingHvCount,
        pendingVendorCount,
        recentStampCount,
        failedEmailCount,
        pendingChallans,
        pendingHvChallans,
        pendingVendors,
        recentUnpaidHv,
        recentUnpaidChallans,
        recentStamps,
        recentHvIssued,
        failedEmails,
      ] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM challans WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM high_value_challans WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM vendors WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          'SELECT COUNT(*) AS cnt FROM stamps WHERE created_at >= ?',
          [since24hIso],
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM email_logs WHERE status = 'failed' AND created_at >= ?",
          [since24hIso],
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, vendor_name, total_amount, payment_method, transaction_id, created_at, updated_at FROM challans WHERE status = 'pending' ORDER BY updated_at DESC LIMIT 6",
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, psid, vendor_name, denomination, party_mode, created_at, updated_at FROM high_value_challans WHERE status = 'pending' ORDER BY updated_at DESC LIMIT 6",
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT uid, name, cnic_display, city_code, created_at FROM vendors WHERE status = 'pending' ORDER BY created_at DESC LIMIT 6",
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, psid, vendor_name, denomination, party_mode, created_at FROM high_value_challans WHERE status = 'unpaid' AND created_at >= ? ORDER BY created_at DESC LIMIT 4",
          [since24hIso],
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, vendor_name, total_amount, qty_100, qty_200, qty_300, created_at FROM challans WHERE status = 'unpaid' AND created_at >= ? ORDER BY created_at DESC LIMIT 4",
          [since24hIso],
        ),
        db.queryAll<Record<string, unknown>>(
          'SELECT id, vendor_information, amount, applicant_name, created_at FROM stamps WHERE created_at >= ? ORDER BY created_at DESC LIMIT 4',
          [since24hIso],
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, stamp_id, vendor_name, denomination, party_mode, issued_at FROM high_value_challans WHERE status = 'issued' AND issued_at >= ? ORDER BY issued_at DESC LIMIT 4",
          [since24hIso],
        ),
        db.queryAll<Record<string, unknown>>(
          "SELECT id, template_type, to_email, error_message, created_at FROM email_logs WHERE status = 'failed' AND created_at >= ? ORDER BY created_at DESC LIMIT 3",
          [since24hIso],
        ),
      ]);

      type AlertItem = {
        id: string;
        type:
          | 'challan_paid'
          | 'challan_created'
          | 'hv_challan_paid'
          | 'hv_challan_created'
          | 'vendor_application'
          | 'stamp_issued'
          | 'email_failed';
        title: string;
        message: string;
        target:
          | 'admin-challans'
          | 'admin-hv-challans'
          | 'admin-vendors'
          | 'admin-stamps'
          | 'admin-email';
        createdAt: string;
        isPending: boolean;
      };

      const alerts: AlertItem[] = [];

      for (const row of pendingChallans) {
        const id = String(row.id || '');
        const vendorName = String(row.vendor_name || 'Vendor');
        const total = Number(row.total_amount) || 0;
        const tid = String(row.transaction_id || '').trim();
        const ts = String(row.updated_at || row.created_at || '');
        alerts.push({
          id: `challan-${id}-${ts}`,
          type: 'challan_paid',
          title: 'Challan Payment Submitted',
          message: `${vendorName} paid Rs ${total.toLocaleString()}/- for Challan ${id}${tid ? ` (TID: ${tid})` : ''} — awaiting approval.`,
          target: 'admin-challans',
          createdAt: ts,
          isPending: true,
        });
      }

      for (const row of pendingHvChallans) {
        const id = String(row.id || '');
        const psid = String(row.psid || '');
        const vendorName = String(row.vendor_name || 'Vendor');
        const denom = Number(row.denomination) || 0;
        const mode = String(row.party_mode || 'two-party') === 'single-party' ? 'Single-Party' : 'Two-Party';
        const ts = String(row.updated_at || row.created_at || '');
        alerts.push({
          id: `hv-paid-${id}-${ts}`,
          type: 'hv_challan_paid',
          title: 'High-Value Payment Submitted',
          message: `${vendorName} paid Rs ${denom.toLocaleString()}/- (+ Rs 15 fee, ${mode}) · PSID ${psid} — awaiting approval.`,
          target: 'admin-hv-challans',
          createdAt: ts,
          isPending: true,
        });
      }

      for (const row of pendingVendors) {
        const uid = String(row.uid || '');
        const name = String(row.name || 'New Vendor');
        const cnic = String(row.cnic_display || '');
        const city = String(row.city_code || '');
        const ts = String(row.created_at || '');
        alerts.push({
          id: `vendor-${uid}`,
          type: 'vendor_application',
          title: 'New Vendor Application',
          message: `${name}${cnic ? ` (${cnic})` : ''}${city ? ` · ${city}` : ''} applied for a Vendor ID — awaiting review.`,
          target: 'admin-vendors',
          createdAt: ts,
          isPending: true,
        });
      }

      for (const row of recentUnpaidHv) {
        const id = String(row.id || '');
        const vendorName = String(row.vendor_name || 'Vendor');
        const denom = Number(row.denomination) || 0;
        const ts = String(row.created_at || '');
        alerts.push({
          id: `hv-new-${id}`,
          type: 'hv_challan_created',
          title: 'New High-Value Challan Created',
          message: `${vendorName} generated Challan ${id} for Rs ${denom.toLocaleString()}/- (unpaid).`,
          target: 'admin-hv-challans',
          createdAt: ts,
          isPending: false,
        });
      }

      for (const row of recentUnpaidChallans) {
        const id = String(row.id || '');
        const vendorName = String(row.vendor_name || 'Vendor');
        const total = Number(row.total_amount) || 0;
        const ts = String(row.created_at || '');
        alerts.push({
          id: `challan-new-${id}`,
          type: 'challan_created',
          title: 'New Challan Created',
          message: `${vendorName} generated Challan ${id} for Rs ${total.toLocaleString()}/- (unpaid).`,
          target: 'admin-challans',
          createdAt: ts,
          isPending: false,
        });
      }

      for (const row of recentHvIssued) {
        const id = String(row.id || '');
        const stampId = String(row.stamp_id || '');
        const vendorName = String(row.vendor_name || 'Vendor');
        const denom = Number(row.denomination) || 0;
        const mode = String(row.party_mode || 'two-party') === 'single-party' ? 'Single-Party' : 'Two-Party';
        const ts = String(row.issued_at || '');
        alerts.push({
          id: `hv-stamp-${id}`,
          type: 'stamp_issued',
          title: 'High-Value Stamp Issued',
          message: `${vendorName} issued Rs ${denom.toLocaleString()}/- (${mode}) stamp ${stampId}.`,
          target: 'admin-hv-challans',
          createdAt: ts,
          isPending: false,
        });
      }

      for (const row of recentStamps) {
        const id = String(row.id || '');
        const amt = Number(row.amount) || 0;
        const applicant = String(row.applicant_name || 'Applicant');
        const vendorShort = String(row.vendor_information || '').split('|')[0]?.trim() || 'Vendor';
        const ts = String(row.created_at || '');
        alerts.push({
          id: `stamp-${id}`,
          type: 'stamp_issued',
          title: 'E-Stamp Issued',
          message: `${vendorShort} issued Rs ${amt.toLocaleString()}/- stamp (${id}) for ${applicant}.`,
          target: 'admin-stamps',
          createdAt: ts,
          isPending: false,
        });
      }

      for (const row of failedEmails) {
        const id = String(row.id || '');
        const toEmail = String(row.to_email || '');
        const tplType = String(row.template_type || 'email');
        const ts = String(row.created_at || '');
        alerts.push({
          id: `email-fail-${id}`,
          type: 'email_failed',
          title: 'Email Delivery Failed',
          message: `Failed to send ${tplType} email to ${toEmail}. Check Gmail Rotation logs.`,
          target: 'admin-email',
          createdAt: ts,
          isPending: true,
        });
      }

      alerts.sort((a, b) => {
        if (a.isPending !== b.isPending) return a.isPending ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });

      const pendingChallansNum = Number(pendingChallanCount?.cnt) || 0;
      const pendingHvNum = Number(pendingHvCount?.cnt) || 0;
      const pendingVendorsNum = Number(pendingVendorCount?.cnt) || 0;
      const recentStamps24h = Number(recentStampCount?.cnt) || 0;
      const failedEmails24h = Number(failedEmailCount?.cnt) || 0;
      const totalPendingAction = pendingChallansNum + pendingHvNum + pendingVendorsNum;

      res.json({
        counts: {
          pendingChallans: pendingChallansNum,
          pendingHvChallans: pendingHvNum,
          pendingVendors: pendingVendorsNum,
          recentStamps24h,
          failedEmails24h,
          totalPendingAction,
        },
        alerts: alerts.slice(0, 15),
      });
    }),
  );

  // Admin Web Push Notification Subscriptions (PWA)
  app.get(
    '/api/admin/push/status',
    requireAdmin,
    wrap(async (_req, res) => {
      const status = await getAdminPushStatus(db);
      res.json(status);
    }),
  );

  app.post(
    '/api/admin/push/subscribe',
    requireAdmin,
    wrap(async (req, res) => {
      const subscription = req.body?.subscription;
      const ua = String(req.headers['user-agent'] || '');
      try {
        await saveAdminPushSubscription(db, subscription, ua);
        const status = await getAdminPushStatus(db);
        res.json({ ok: true, ...status });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid push subscription.',
        });
      }
    }),
  );

  app.post(
    '/api/admin/push/unsubscribe',
    requireAdmin,
    wrap(async (req, res) => {
      const endpoint = String(req.body?.endpoint || '');
      await removeAdminPushSubscription(db, endpoint);
      const status = await getAdminPushStatus(db);
      res.json({ ok: true, ...status });
    }),
  );

  app.post(
    '/api/admin/push/test',
    requireAdmin,
    wrap(async (_req, res) => {
      const result = await sendAdminPushNotification(db, {
        title: 'E-Stamp Push Alerts Active',
        body: 'Test notification received! You will get live alerts for challans, payments & applications.',
        url: '/?page=admin-challans',
        tag: 'estamp-push-test',
      });
      res.json({ ok: true, ...result });
    }),
  );

  // Admin Telegram Bot Settings & One-Tap Approval Webhook
  const telegramHandlers: TelegramActionHandlers = {
    approveChallan: async (id) => {
      const adminNote = 'Approved via Telegram Bot';
      const outcome = await db.transaction(async (tx) => {
        const selectSql = db.isPostgres
          ? 'SELECT * FROM challans WHERE id = ? FOR UPDATE'
          : 'SELECT * FROM challans WHERE id = ?';
        const challan = await tx.queryOne<Record<string, unknown>>(selectSql, [id]);
        if (!challan) return { ok: false, message: 'Challan not found.' } as const;
        if (challan.status !== 'pending') {
          return { ok: false, message: `Already ${String(challan.status)}.` } as const;
        }
        const now = new Date().toISOString();
        await tx.execute(
          `UPDATE challans SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?`,
          [adminNote, now, id],
        );
        await tx.execute(
          `UPDATE vendors SET stock_100 = stock_100 + ?, stock_200 = stock_200 + ?, stock_300 = stock_300 + ?, updated_at = ? WHERE uid = ?`,
          [
            Number(challan.qty_100) || 0,
            Number(challan.qty_200) || 0,
            Number(challan.qty_300) || 0,
            now,
            String(challan.vendor_uid),
          ],
        );
        return { ok: true, challan } as const;
      });
      if (!outcome.ok) return { ok: false, message: outcome.message };

      const challan = outcome.challan;
      const vRow = await db.queryOne<Record<string, unknown>>(
        'SELECT name, email, vendor_code, stock_100, stock_200, stock_300 FROM vendors WHERE uid = ?',
        [String(challan.vendor_uid)],
      );
      if (vRow && String(vRow.email || '').trim()) {
        try {
          await notifyChallanApproved(db, await getPortalConfig(), {
            vendorName: String(vRow.name || challan.vendor_name),
            vendorEmail: String(vRow.email),
            vendorCode: String(vRow.vendor_code || challan.vendor_code),
            challanId: id,
            totalAmount: Number(challan.total_amount) || 0,
            paymentMethod: String(challan.payment_method || ''),
            transactionId: String(challan.transaction_id || ''),
            qty100: Number(challan.qty_100) || 0,
            qty200: Number(challan.qty_200) || 0,
            qty300: Number(challan.qty_300) || 0,
            newStock100: Number(vRow.stock_100) || 0,
            newStock200: Number(vRow.stock_200) || 0,
            newStock300: Number(vRow.stock_300) || 0,
          });
        } catch (err) {
          console.error('Telegram challan approval email error:', err);
        }
      }
      return { ok: true, message: `Challan ${id} approved & stock credited.` };
    },

    rejectChallan: async (id) => {
      const adminNote = 'Rejected via Telegram Bot — payment not verified';
      const challan = await db.queryOne<{
        status: string;
        vendor_uid: string;
        vendor_name: string;
        total_amount: number;
      }>('SELECT status, vendor_uid, vendor_name, total_amount FROM challans WHERE id = ?', [id]);
      if (!challan) return { ok: false, message: 'Challan not found.' };
      if (challan.status !== 'pending') {
        return { ok: false, message: `Already ${challan.status}.` };
      }
      await db.execute(
        `UPDATE challans SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?`,
        [adminNote, new Date().toISOString(), id],
      );
      const vRow = await db.queryOne<{ email?: string }>('SELECT email FROM vendors WHERE uid = ?', [
        challan.vendor_uid,
      ]);
      if (vRow?.email) {
        try {
          await notifyChallanRejected(db, await getPortalConfig(), {
            vendorName: challan.vendor_name,
            vendorEmail: vRow.email,
            challanId: id,
            totalAmount: Number(challan.total_amount) || 0,
            reason: adminNote,
          });
        } catch (err) {
          console.error('Telegram challan rejection email error:', err);
        }
      }
      return { ok: true, message: `Challan ${id} rejected.` };
    },

    approveHvChallan: async (id) => {
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT status FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row) return { ok: false, message: 'High-value challan not found.' };
      const st = String(row.status);
      if (st !== 'pending' && st !== 'unpaid') {
        return { ok: false, message: `Already ${st}.` };
      }
      await db.execute(
        "UPDATE high_value_challans SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?",
        ['Marked paid via Telegram Bot', new Date().toISOString(), id],
      );
      return { ok: true, message: `High-value challan ${id} marked Paid.` };
    },

    rejectHvChallan: async (id) => {
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT status FROM high_value_challans WHERE id = ?',
        [id],
      );
      if (!row) return { ok: false, message: 'High-value challan not found.' };
      const st = String(row.status);
      if (st === 'issued') return { ok: false, message: 'Stamp already issued.' };
      if (st === 'rejected') return { ok: false, message: 'Already rejected.' };
      await db.execute(
        "UPDATE high_value_challans SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?",
        ['Rejected via Telegram Bot', new Date().toISOString(), id],
      );
      return { ok: true, message: `High-value challan ${id} rejected.` };
    },

    approveVendor: async (uid) => {
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) return { ok: false, message: 'Vendor not found.' };
      if (String(existing.status) === 'active') {
        return { ok: false, message: 'Already approved.' };
      }
      const adminNote = 'Approved via Telegram Bot';
      await db.execute(
        `UPDATE vendors SET status = 'active', admin_note = ?, updated_at = ? WHERE uid = ?`,
        [adminNote, new Date().toISOString(), uid],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      const mapped = await mapVendorRow(updated!, true);
      if (mapped.email) {
        try {
          await notifyVendorApproved(db, await getPortalConfig(), {
            name: mapped.name,
            email: mapped.email,
            cnic: mapped.cnic,
            vendorCode: mapped.vendorCode,
            officeLocation: mapped.officeLocation,
            adminNote,
          });
        } catch (err) {
          console.error('Telegram vendor approval email error:', err);
        }
      }
      return { ok: true, message: `Vendor ${mapped.vendorCode} approved.` };
    },

    rejectVendor: async (uid) => {
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) return { ok: false, message: 'Vendor not found.' };
      if (String(existing.status) === 'rejected') {
        return { ok: false, message: 'Already rejected.' };
      }
      const adminNote = 'Rejected via Telegram Bot';
      await db.execute(
        `UPDATE vendors SET status = 'rejected', admin_note = ?, updated_at = ? WHERE uid = ?`,
        [adminNote, new Date().toISOString(), uid],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      const mapped = await mapVendorRow(updated!, true);
      if (mapped.email) {
        try {
          await notifyVendorRejected(db, await getPortalConfig(), {
            name: mapped.name,
            email: mapped.email,
            cnic: mapped.cnic,
            reason: adminNote,
          });
        } catch (err) {
          console.error('Telegram vendor rejection email error:', err);
        }
      }
      return { ok: true, message: `Vendor ${mapped.vendorCode} rejected.` };
    },

    getPendingSummary: async () => {
      const [cRow, hvRow, vRow] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM challans WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM high_value_challans WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM vendors WHERE status = 'pending'",
        ),
      ]);
      return [
        '📊 Pending Portal Actions:',
        `• Challan Payments: ${Number(cRow?.cnt) || 0}`,
        `• High-Value Payments: ${Number(hvRow?.cnt) || 0}`,
        `• Vendor Applications: ${Number(vRow?.cnt) || 0}`,
      ].join('\n');
    },
  };

  app.get(
    '/api/admin/telegram/status',
    requireAdmin,
    wrap(async (_req, res) => {
      const status = await getTelegramStatusForAdmin(db);
      res.json(status);
    }),
  );

  app.post(
    '/api/admin/telegram/config',
    requireAdmin,
    wrap(async (req, res) => {
      try {
        const status = await saveTelegramConfig(db, {
          enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
          botToken: typeof req.body?.botToken === 'string' ? req.body.botToken : undefined,
          adminChatId: typeof req.body?.adminChatId === 'string' ? req.body.adminChatId : undefined,
          clearToken: Boolean(req.body?.clearToken),
        });
        res.json({ ok: true, status });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Could not save Telegram settings.',
        });
      }
    }),
  );

  app.post(
    '/api/admin/telegram/detect-chat',
    requireAdmin,
    wrap(async (req, res) => {
      try {
        const tokenOverride =
          typeof req.body?.botToken === 'string' ? req.body.botToken : undefined;
        const result = await detectTelegramChatIds(db, tokenOverride);
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Could not detect Chat ID.',
        });
      }
    }),
  );

  app.post(
    '/api/admin/telegram/test',
    requireAdmin,
    wrap(async (_req, res) => {
      const result = await sendTelegramTestMessage(db);
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Failed to send test message.' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/telegram/webhook',
    wrap(async (req, res) => {
      const secretHeader = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      const valid = await verifyTelegramWebhookSecret(db, secretHeader);
      if (!valid) {
        res.status(403).json({ ok: false });
        return;
      }
      if (req.body && typeof req.body === 'object') {
        void handleTelegramUpdate(db, req.body, telegramHandlers);
      }
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/admin/overview',
    requireAdmin,
    wrap(async (_req, res) => {
      const [
        challanRows,
        vendorRows,
        stampRows,
        cfg,
        challanCountRow,
        pendingChallanRow,
        vendorCountRow,
        pendingVendorRow,
        activeVendorRow,
        stampCountRow,
      ] = await Promise.all([
        db.queryAll<Record<string, unknown>>(
          "SELECT * FROM challans WHERE status NOT IN ('unpaid', 'cancelled') ORDER BY created_at DESC LIMIT 25",
        ),
        db.queryAll<Record<string, unknown>>('SELECT * FROM vendors ORDER BY created_at DESC LIMIT 25'),
        db.queryAll<Record<string, unknown>>('SELECT * FROM stamps ORDER BY created_at DESC LIMIT 25'),
        getPortalConfig(),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM challans WHERE status NOT IN ('unpaid', 'cancelled')",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM challans WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM vendors'),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM vendors WHERE status = 'pending'",
        ),
        db.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM vendors WHERE status = 'active'",
        ),
        db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) AS cnt FROM stamps'),
      ]);
      const vendors = await mapVendorRows(vendorRows, true);
      const challansTotal = Number(challanCountRow?.cnt) || 0;
      const vendorsTotal = Number(vendorCountRow?.cnt) || 0;
      const stampsTotal = Number(stampCountRow?.cnt) || 0;
      res.json({
        challans: challanRows.map(mapChallanRow),
        vendors,
        stamps: stampRows.map(mapStampRow),
        config: cfg,
        counts: {
          pendingChallans: Number(pendingChallanRow?.cnt) || 0,
          pendingVendors: Number(pendingVendorRow?.cnt) || 0,
          activeVendors: Number(activeVendorRow?.cnt) || 0,
          totalStamps: stampsTotal,
          totalChallans: challansTotal,
          totalVendors: vendorsTotal,
        },
        pagination: {
          challans: { total: challansTotal, hasMore: challanRows.length < challansTotal, nextOffset: challanRows.length },
          vendors: { total: vendorsTotal, hasMore: vendorRows.length < vendorsTotal, nextOffset: vendorRows.length },
          stamps: { total: stampsTotal, hasMore: stampRows.length < stampsTotal, nextOffset: stampRows.length },
        },
      });
    }),
  );

  app.get(
    '/api/admin/challans',
    requireAdmin,
    wrap(async (req, res) => {
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const status = String(req.query.status || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      const where: string[] = ["status NOT IN ('unpaid', 'cancelled')"];
      const params: unknown[] = [];
      if (['pending', 'approved', 'rejected'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        where.push(
          '(LOWER(id) LIKE ? OR LOWER(vendor_name) LIKE ? OR LOWER(vendor_code) LIKE ? OR LOWER(vendor_cnic) LIKE ? OR LOWER(COALESCE(transaction_id, \'\')) LIKE ?)',
        );
        params.push(like, like, like, like, like);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        const d = new Date(`${from}T00:00:00.000+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at >= ?');
          params.push(d.toISOString());
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        const d = new Date(`${to}T23:59:59.999+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at <= ?');
          params.push(d.toISOString());
        }
      }

      const whereSql = `WHERE ${where.join(' AND ')}`;
      const [countRow, rows] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM challans ${whereSql}`,
          params,
        ),
        db.queryAll<Record<string, unknown>>(
          `SELECT * FROM challans ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
      ]);
      const total = Number(countRow?.cnt) || 0;
      const nextOffset = offset + rows.length;
      res.json({ challans: rows.map(mapChallanRow), total, hasMore: nextOffset < total, nextOffset });
    }),
  );

  app.get(
    '/api/admin/vendors',
    requireAdmin,
    wrap(async (req, res) => {
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const status = String(req.query.status || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();

      const where: string[] = [];
      const params: unknown[] = [];
      if (['pending', 'active', 'suspended', 'rejected'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (q) {
        const like = `%${q}%`;
        where.push(
          '(LOWER(name) LIKE ? OR LOWER(cnic) LIKE ? OR LOWER(COALESCE(email, \'\')) LIKE ? OR LOWER(COALESCE(phone, \'\')) LIKE ? OR LOWER(vendor_code) LIKE ?)',
        );
        params.push(like, like, like, like, like);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const [countRow, rows] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM vendors ${whereSql}`,
          params,
        ),
        db.queryAll<Record<string, unknown>>(
          `SELECT * FROM vendors ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
      ]);
      const total = Number(countRow?.cnt) || 0;
      const vendors = await mapVendorRows(rows, true);
      const nextOffset = offset + vendors.length;
      res.json({ vendors, total, hasMore: nextOffset < total, nextOffset });
    }),
  );

  app.get(
    '/api/admin/stamps',
    requireAdmin,
    wrap(async (req, res) => {
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const q = String(req.query.q || '').trim().toLowerCase();
      const cnic = String(req.query.cnic || '').replace(/\D/g, '');
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();

      const where: string[] = [];
      const params: unknown[] = [];
      if (cnic) {
        where.push("REPLACE(applicant_cnic, '-', '') LIKE ?");
        params.push(`%${cnic}%`);
      }
      if (q) {
        const cleanedSerial = q.replace(/^#/, '');
        const serialNum = /^\d+$/.test(cleanedSerial) ? Number(cleanedSerial) : -1;
        const like = `%${q}%`;
        if (serialNum > 0) {
          where.push(
            '(serial_no = ? OR LOWER(id) LIKE ? OR LOWER(applicant_name) LIKE ? OR LOWER(vendor_information) LIKE ?)',
          );
          params.push(serialNum, like, like, like);
        } else {
          where.push(
            '(LOWER(id) LIKE ? OR LOWER(applicant_name) LIKE ? OR LOWER(vendor_information) LIKE ?)',
          );
          params.push(like, like, like);
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        const d = new Date(`${from}T00:00:00.000+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at >= ?');
          params.push(d.toISOString());
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        const d = new Date(`${to}T23:59:59.999+05:00`);
        if (!Number.isNaN(d.getTime())) {
          where.push('created_at <= ?');
          params.push(d.toISOString());
        }
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const [countRow, rows] = await Promise.all([
        db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM stamps ${whereSql}`,
          params,
        ),
        db.queryAll<Record<string, unknown>>(
          `SELECT * FROM stamps ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset],
        ),
      ]);
      const total = Number(countRow?.cnt) || 0;
      const nextOffset = offset + rows.length;
      res.json({ stamps: rows.map(mapStampRow), total, hasMore: nextOffset < total, nextOffset });
    }),
  );

  app.post(
    '/api/admin/challans/:id/approve',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const adminNote = String(req.body?.adminNote || 'Payment verified & stamp stock credited')
        .trim()
        .slice(0, 300);

      const outcome = await db.transaction(async (tx) => {
        const selectSql = db.isPostgres
          ? 'SELECT * FROM challans WHERE id = ? FOR UPDATE'
          : 'SELECT * FROM challans WHERE id = ?';
        const challan = await tx.queryOne<Record<string, unknown>>(selectSql, [id]);
        if (!challan) {
          return { status: 404, error: 'Challan not found.' } as const;
        }
        if (challan.status !== 'pending') {
          return { status: 400, error: 'Challan has already been processed.' } as const;
        }

        const now = new Date().toISOString();
        await tx.execute(`UPDATE challans SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?`, [
          adminNote,
          now,
          id,
        ]);

        await tx.execute(
          `UPDATE vendors SET stock_100 = stock_100 + ?, stock_200 = stock_200 + ?, stock_300 = stock_300 + ?, updated_at = ? WHERE uid = ?`,
          [
            Number(challan.qty_100) || 0,
            Number(challan.qty_200) || 0,
            Number(challan.qty_300) || 0,
            now,
            String(challan.vendor_uid),
          ],
        );

        return { status: 200, challan } as const;
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      const challan = outcome.challan;
      const vRow = await db.queryOne<Record<string, unknown>>(
        'SELECT name, email, vendor_code, stock_100, stock_200, stock_300 FROM vendors WHERE uid = ?',
        [String(challan.vendor_uid)],
      );
      if (vRow && String(vRow.email || '').trim()) {
        try {
          await notifyChallanApproved(db, await getPortalConfig(), {
            vendorName: String(vRow.name || challan.vendor_name),
            vendorEmail: String(vRow.email),
            vendorCode: String(vRow.vendor_code || challan.vendor_code),
            challanId: id,
            totalAmount: Number(challan.total_amount) || 0,
            paymentMethod: String(challan.payment_method || ''),
            transactionId: String(challan.transaction_id || ''),
            qty100: Number(challan.qty_100) || 0,
            qty200: Number(challan.qty_200) || 0,
            qty300: Number(challan.qty_300) || 0,
            newStock100: Number(vRow.stock_100) || 0,
            newStock200: Number(vRow.stock_200) || 0,
            newStock300: Number(vRow.stock_300) || 0,
          });
        } catch (err) {
          console.error('Challan approval email error:', err);
        }
      }

      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/admin/challans/:id/reject',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const adminNote = String(req.body?.adminNote || 'Payment not verified / invalid slip')
        .trim()
        .slice(0, 300);
      const challan = await db.queryOne<{
        status: string;
        vendor_uid: string;
        vendor_name: string;
        total_amount: number;
      }>('SELECT status, vendor_uid, vendor_name, total_amount FROM challans WHERE id = ?', [id]);
      if (!challan) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      if (challan.status !== 'pending') {
        res.status(400).json({ error: 'Challan already processed.' });
        return;
      }

      await db.execute(
        `UPDATE challans SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?`,
        [adminNote, new Date().toISOString(), id],
      );

      const vRow = await db.queryOne<{ email?: string }>('SELECT email FROM vendors WHERE uid = ?', [
        challan.vendor_uid,
      ]);
      if (vRow?.email) {
        try {
          await notifyChallanRejected(db, await getPortalConfig(), {
            vendorName: challan.vendor_name,
            vendorEmail: vRow.email,
            challanId: id,
            totalAmount: Number(challan.total_amount) || 0,
            reason: adminNote,
          });
        } catch (err) {
          console.error('Challan rejection email error:', err);
        }
      }

      res.json({ ok: true });
    }),
  );

  // Vendor Slip Recipient Verification (no AI key needed — OCR runs client-side in browser)
  app.post(
    '/api/vendor/challans/:id/parse-slip',
    requireAuth,
    wrap(async (req, res) => {
      if (req.session?.role !== 'vendor') {
        res.status(403).json({ error: 'Vendor access required.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ vendor_uid: string; status: string }>(
        'SELECT vendor_uid, status FROM challans WHERE id = ?',
        [id],
      );
      if (!row || String(row.vendor_uid) !== req.session.uid) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      if (String(row.status) !== 'unpaid') {
        res.status(400).json({ error: 'Slip check is available for unpaid challans only.' });
        return;
      }

      const extracted = sanitizeSlipDetails(req.body?.slipDetails);
      if (!extracted) {
        res.json({ ok: true, details: null });
        return;
      }

      const cfg = await getPortalConfig();
      const check = verifySlipRecipient(extracted, extractExpectedRecipientHints(cfg));
      const details = {
        ...extracted,
        recipientCheck: check.status,
        recipientCheckMessage: check.message,
      };
      res.json({ ok: true, details });
    }),
  );

  // Admin Delete Single Slip Image (keeps ALL challan text & extracted receipt details permanently)
  app.delete(
    '/api/admin/challans/:id/slip',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ id: string }>('SELECT id FROM challans WHERE id = ?', [id]);
      if (!row) {
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      await db.execute("UPDATE challans SET slip_image = '', updated_at = ? WHERE id = ?", [
        new Date().toISOString(),
        id,
      ]);
      res.json({ ok: true, id });
    }),
  );

  // Admin Bulk Cleanup for Processed Challan Slip Images (never touches pending challans or text records)
  app.post(
    '/api/admin/challans/clean-slips',
    requireAdmin,
    wrap(async (req, res) => {
      const olderThanDays = Math.max(0, Math.min(3650, Math.floor(Number(req.body?.olderThanDays) || 0)));
      const nowIso = new Date().toISOString();

      let clearedCount = 0;
      if (olderThanDays > 0) {
        const cutoffIso = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString();
        const toClear = await db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM challans
           WHERE status IN ('approved', 'rejected') AND slip_image != '' AND updated_at <= ?`,
          [cutoffIso],
        );
        clearedCount = Number(toClear?.cnt) || 0;
        if (clearedCount > 0) {
          await db.execute(
            `UPDATE challans SET slip_image = '', updated_at = ?
             WHERE status IN ('approved', 'rejected') AND slip_image != '' AND updated_at <= ?`,
            [nowIso, cutoffIso],
          );
        }
      } else {
        const toClear = await db.queryOne<{ cnt: number | string }>(
          `SELECT COUNT(*) AS cnt FROM challans
           WHERE status IN ('approved', 'rejected') AND slip_image != ''`,
        );
        clearedCount = Number(toClear?.cnt) || 0;
        if (clearedCount > 0) {
          await db.execute(
            `UPDATE challans SET slip_image = '', updated_at = ?
             WHERE status IN ('approved', 'rejected') AND slip_image != ''`,
            [nowIso],
          );
        }
      }

      const rem = await db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM challans WHERE slip_image != ''`,
      );
      res.json({
        ok: true,
        clearedCount,
        remainingCount: Number(rem?.cnt) || 0,
      });
    }),
  );

  // Admin Delete Stored Vendor KYC Images (keeps vendor account, CNIC text, stock & stamp history intact)
  app.delete(
    '/api/admin/vendors/:uid/photos',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const row = await db.queryOne<{ uid: string }>('SELECT uid FROM vendors WHERE uid = ?', [uid]);
      if (!row) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      await db.execute(
        `UPDATE vendors
         SET photo_image = '', cnic_front_image = '', cnic_back_image = '', updated_at = ?
         WHERE uid = ?`,
        [new Date().toISOString(), uid],
      );
      res.json({ ok: true, uid });
    }),
  );

  app.post(
    '/api/admin/vendors/:uid/approve',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor application not found.' });
        return;
      }
      const adminNote = String(req.body?.adminNote || 'Documents verified & Private Vendor ID approved')
        .trim()
        .slice(0, 250);
      await db.execute(`UPDATE vendors SET status = 'active', admin_note = ?, updated_at = ? WHERE uid = ?`, [
        adminNote,
        new Date().toISOString(),
        uid,
      ]);
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      const mapped = await mapVendorRow(updated!, true);

      if (mapped.email) {
        try {
          await notifyVendorApproved(db, await getPortalConfig(), {
            name: mapped.name,
            email: mapped.email,
            cnic: mapped.cnic,
            vendorCode: mapped.vendorCode,
            officeLocation: mapped.officeLocation,
            adminNote,
          });
        } catch (err) {
          console.error('Vendor approval email error:', err);
        }
      }

      res.json({ vendor: mapped });
    }),
  );

  app.post(
    '/api/admin/vendors/:uid/reject',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor application not found.' });
        return;
      }
      const adminNote = String(req.body?.adminNote || 'Application did not pass verification review')
        .trim()
        .slice(0, 250);
      await db.execute(
        `UPDATE vendors SET status = 'rejected', admin_note = ?, updated_at = ? WHERE uid = ?`,
        [adminNote, new Date().toISOString(), uid],
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      const mapped = await mapVendorRow(updated!, true);

      if (mapped.email) {
        try {
          await notifyVendorRejected(db, await getPortalConfig(), {
            name: mapped.name,
            email: mapped.email,
            cnic: mapped.cnic,
            reason: adminNote,
          });
        } catch (err) {
          console.error('Vendor rejection email error:', err);
        }
      }

      res.json({ vendor: mapped });
    }),
  );

  app.put(
    '/api/admin/site-status',
    requireAdmin,
    wrap(async (req, res) => {
      const offline = Boolean(req.body?.offline);
      const current = await getPortalConfig();
      const message =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim().slice(0, 320)
          : String(
              current.siteOfflineMessage ||
                'The e-Stamping Portal is temporarily offline for scheduled maintenance. Please check back shortly.',
            );
      const updated = {
        ...current,
        siteOffline: offline,
        siteOfflineMessage: message,
        siteOfflineAt: offline ? new Date().toISOString() : '',
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(updated)],
      );
      if (offline) {
        // Disconnect active vendor sessions immediately so the stop takes effect right away
        await db.execute("DELETE FROM active_sessions WHERE user_key NOT LIKE 'admin:%' AND user_key != 'admin'");
      }
      const saved = await getPortalConfig();
      res.json({ ok: true, config: saved });
    }),
  );

  app.put(
    '/api/admin/vendors/:uid',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }

      const add100 = Math.floor(Number(req.body?.add100) || 0);
      const add200 = Math.floor(Number(req.body?.add200) || 0);
      const add300 = Math.floor(Number(req.body?.add300) || 0);
      const vendorCode = String(req.body?.vendorCode ?? existing.vendor_code).trim().slice(0, 40);
      const name = String(req.body?.name ?? existing.name).trim().slice(0, 100);
      const cityCode = String(req.body?.cityCode ?? existing.city_code)
        .trim()
        .toUpperCase()
        .slice(0, 10);
      const officeLocation = String(req.body?.officeLocation ?? existing.office_location)
        .trim()
        .slice(0, 120);
      const adminNote = String(req.body?.adminNote ?? existing.admin_note ?? '')
        .trim()
        .slice(0, 300);

      if (name.length < 2) {
        res.status(400).json({ error: 'Vendor name must be at least 2 characters.' });
        return;
      }

      let nextCnic = String(existing.cnic || '');
      let nextCnicDisplay = String(existing.cnic_display || '');
      if (typeof req.body?.cnic === 'string' && req.body.cnic.trim()) {
        const normCnic = normalizeId(req.body.cnic);
        if (normCnic.length < 5) {
          res.status(400).json({ error: 'Enter a valid CNIC number.' });
          return;
        }
        if (normCnic !== nextCnic) {
          const dupCnic = await db.queryOne<{ uid: string }>(
            'SELECT uid FROM vendors WHERE cnic = ? AND uid != ? LIMIT 1',
            [normCnic, uid],
          );
          if (dupCnic) {
            res.status(409).json({ error: 'Another vendor is already registered with this CNIC.' });
            return;
          }
          nextCnic = normCnic;
          nextCnicDisplay = formatCnicDisplay(req.body.cnic.trim());
        }
      }

      let nextEmail = String(existing.email || '');
      if (typeof req.body?.email === 'string') {
        const candidateEmail = req.body.email.trim().toLowerCase();
        if (candidateEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) {
          res.status(400).json({ error: 'Enter a valid email address.' });
          return;
        }
        if (candidateEmail && candidateEmail !== nextEmail.toLowerCase()) {
          const dupEmail = await db.queryOne<{ uid: string }>(
            "SELECT uid FROM vendors WHERE LOWER(email) = ? AND uid != ? AND status != 'rejected' LIMIT 1",
            [candidateEmail, uid],
          );
          if (dupEmail) {
            res.status(409).json({ error: 'Another vendor is already registered with this email.' });
            return;
          }
        }
        nextEmail = candidateEmail;
      }

      let nextPhone = String(existing.phone || '');
      let nextPhoneNorm = String(existing.phone_norm || '');
      if (typeof req.body?.phone === 'string') {
        const candidatePhone = req.body.phone.trim().slice(0, 24);
        const candidateNorm = candidatePhone.replace(/\D/g, '');
        if (candidateNorm && candidateNorm !== nextPhoneNorm) {
          const dupPhone = await db.queryOne<{ uid: string }>(
            "SELECT uid FROM vendors WHERE phone_norm = ? AND uid != ? AND status != 'rejected' LIMIT 1",
            [candidateNorm, uid],
          );
          if (dupPhone) {
            res.status(409).json({ error: 'Another vendor is already registered with this phone number.' });
            return;
          }
        }
        nextPhone = candidatePhone;
        nextPhoneNorm = candidateNorm;
      }

      const requestedStatus = String(req.body?.status || existing.status);
      const status = ['pending', 'active', 'rejected', 'suspended'].includes(requestedStatus)
        ? requestedStatus
        : 'active';

      const next100 = Math.max(0, (Number(existing.stock_100) || 0) + add100);
      const next200 = Math.max(0, (Number(existing.stock_200) || 0) + add200);
      const next300 = Math.max(0, (Number(existing.stock_300) || 0) + add300);

      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword && newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (newPassword) {
        const pwHash = hashSecret(newPassword);
        await db.execute(
          `UPDATE vendors
           SET stock_100 = ?, stock_200 = ?, stock_300 = ?, vendor_code = ?, name = ?, cnic = ?, cnic_display = ?,
               email = ?, phone = ?, phone_norm = ?, city_code = ?, office_location = ?, admin_note = ?,
               status = ?, password_hash = ?, updated_at = ?
           WHERE uid = ?`,
          [
            next100,
            next200,
            next300,
            vendorCode,
            name,
            nextCnic,
            nextCnicDisplay,
            nextEmail,
            nextPhone,
            nextPhoneNorm,
            cityCode,
            officeLocation,
            adminNote,
            status,
            pwHash,
            nowIso,
            uid,
          ],
        );
        await db.execute('DELETE FROM active_sessions WHERE user_key = ?', [uid]);
        await revokeRememberTokensForUser(uid);
      } else {
        await db.execute(
          `UPDATE vendors
           SET stock_100 = ?, stock_200 = ?, stock_300 = ?, vendor_code = ?, name = ?, cnic = ?, cnic_display = ?,
               email = ?, phone = ?, phone_norm = ?, city_code = ?, office_location = ?, admin_note = ?,
               status = ?, updated_at = ?
           WHERE uid = ?`,
          [
            next100,
            next200,
            next300,
            vendorCode,
            name,
            nextCnic,
            nextCnicDisplay,
            nextEmail,
            nextPhone,
            nextPhoneNorm,
            cityCode,
            officeLocation,
            adminNote,
            status,
            nowIso,
            uid,
          ],
        );
      }

      if (status !== 'active') {
        await db.execute('DELETE FROM active_sessions WHERE user_key = ?', [uid]);
        await revokeRememberTokensForUser(uid);
      }

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      res.json({ vendor: await mapVendorRow(updated!, true) });
    }),
  );

  app.post(
    '/api/admin/vendors/:uid/ban',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }
      const banned = Boolean(req.body?.banned);
      const reason = String(req.body?.reason || '').trim().slice(0, 260);
      const nextStatus = banned ? 'suspended' : 'active';
      const nextNote = banned
        ? reason || 'Suspended by Portal Administrator'
        : reason || 'Account restored by Portal Administrator';

      await db.execute(
        'UPDATE vendors SET status = ?, admin_note = ?, updated_at = ? WHERE uid = ?',
        [nextStatus, nextNote, new Date().toISOString(), uid],
      );

      if (banned) {
        await db.execute('DELETE FROM active_sessions WHERE user_key = ?', [uid]);
        await revokeRememberTokensForUser(uid);
      }

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      res.json({ ok: true, banned, vendor: await mapVendorRow(updated!, true) });
    }),
  );

  app.post(
    '/api/admin/vendors/:uid/warn',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (req.body?.clear === true) {
        await db.execute(
          `UPDATE vendors SET warning_message = '', warning_at = '', updated_at = ? WHERE uid = ?`,
          [nowIso, uid],
        );
        const cleared = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM vendors WHERE uid = ?',
          [uid],
        );
        res.json({ vendor: await mapVendorRow(cleared!, true), emailSent: false, cleared: true });
        return;
      }

      const title = String(req.body?.title || 'Official Warning Notice').trim().slice(0, 120);
      const rawMessage = String(req.body?.message || '').replace(/\r\n/g, '\n');
      if (rawMessage.trim().length < 2 || rawMessage.length > 2000) {
        res.status(400).json({ error: 'Please enter a warning message (2 to 2000 characters).' });
        return;
      }

      await db.execute(
        `UPDATE vendors SET warning_message = ?, warning_at = ?, updated_at = ? WHERE uid = ?`,
        [rawMessage, nowIso, nowIso, uid],
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      const mapped = await mapVendorRow(updated!, true);

      let emailSent = false;
      let fromEmail = '';
      let emailError = '';
      if (mapped.email) {
        const mailRes = await notifyVendorWarning(db, await getPortalConfig(), {
          name: mapped.name,
          email: mapped.email,
          cnic: mapped.cnic,
          vendorCode: mapped.vendorCode,
          title,
          message: rawMessage,
          timeDisplay: formatIssueDate(new Date()),
        });
        emailSent = mailRes.sent;
        fromEmail = mailRes.fromEmail || '';
        emailError = mailRes.error || '';
      } else {
        emailError = 'Vendor does not have a Gmail address saved.';
      }

      res.json({
        vendor: mapped,
        emailSent,
        fromEmail,
        emailError,
      });
    }),
  );

  app.delete(
    '/api/admin/vendors/:uid',
    requireAdmin,
    wrap(async (req, res) => {
      const uid = String(req.params.uid || '').trim();
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM vendors WHERE uid = ?',
        [uid],
      );
      if (!existing) {
        res.status(404).json({ error: 'Vendor not found.' });
        return;
      }

      const reason = String(req.body?.reason || '').trim().slice(0, 1000);
      const vendorEmail = String(existing.email || '').trim();
      const vendorName = String(existing.name || '');
      const vendorCnic = String(existing.cnic_display || existing.cnic || '');
      const vendorCode = String(existing.vendor_code || '');

      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM active_sessions WHERE user_key = ?', [uid]);
        await tx.execute('DELETE FROM remember_tokens WHERE user_key = ?', [uid]);
        await tx.execute('DELETE FROM email_otps WHERE vendor_uid = ?', [uid]);
        await tx.execute('DELETE FROM vendor_notifications WHERE vendor_uid = ?', [uid]);
        await tx.execute('DELETE FROM challans WHERE vendor_uid = ?', [uid]);
        await tx.execute('DELETE FROM vendors WHERE uid = ?', [uid]);
      });

      let emailSent = false;
      let fromEmail = '';
      let emailError = '';
      if (vendorEmail) {
        const mailRes = await notifyVendorDeleted(db, await getPortalConfig(), {
          name: vendorName,
          email: vendorEmail,
          cnic: vendorCnic,
          vendorCode,
          reason,
          timeDisplay: formatIssueDate(new Date()),
        });
        emailSent = mailRes.sent;
        fromEmail = mailRes.fromEmail || '';
        emailError = mailRes.error || '';
      }

      res.json({ ok: true, emailSent, fromEmail, emailError });
    }),
  );

  app.post(
    '/api/admin/stamps/:id/toggle',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ status: string }>('SELECT status FROM stamps WHERE id = ?', [
        id,
      ]);
      if (!row) {
        res.status(404).json({ error: 'Stamp not found.' });
        return;
      }
      const nextStatus = row.status === 'valid' ? 'cancelled' : 'valid';
      await db.execute('UPDATE stamps SET status = ? WHERE id = ?', [nextStatus, id]);
      res.json({ status: nextStatus });
    }),
  );

  app.put(
    '/api/admin/settings',
    requireAdmin,
    wrap(async (req, res) => {
      const current = await getPortalConfig();
      let cardCheckoutUrl = current.cardCheckoutUrl || '';
      if (req.body?.cardCheckoutUrl !== undefined) {
        try {
          cardCheckoutUrl = validateHttpsCheckoutUrl(req.body.cardCheckoutUrl);
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid Card Payment Link URL.',
          });
          return;
        }
      }

      const paymentMode =
        req.body?.paymentMode === 'card'
          ? 'card'
          : req.body?.paymentMode === 'normal'
          ? 'normal'
          : current.paymentMode === 'card'
          ? 'card'
          : 'normal';

      let paymentQrImage = current.paymentQrImage || '';
      if (req.body?.paymentQrImage !== undefined) {
        try {
          paymentQrImage = req.body.paymentQrImage
            ? validateImageDataUrl(req.body.paymentQrImage, 'Payment QR Code', 450_000)
            : '';
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid Payment QR Code image.',
          });
          return;
        }
      }

      const nextConfig = {
        ...current,
        portalName: String(req.body?.portalName || current.portalName).trim().slice(0, 80),
        subTitle: String(req.body?.subTitle || current.subTitle).trim().slice(0, 120),
        helpline: String(req.body?.helpline || current.helpline).trim().slice(0, 150),
        provincePrefix:
          String(req.body?.provincePrefix || current.provincePrefix)
            .trim()
            .toUpperCase()
            .slice(0, 10) || 'PB',
        paymentMode,
        showAccountDetails: Boolean(req.body?.showAccountDetails),
        bankName: String(req.body?.bankName ?? current.bankName).trim().slice(0, 80),
        accountTitle: String(req.body?.accountTitle ?? current.accountTitle).trim().slice(0, 100),
        accountNumber: String(req.body?.accountNumber ?? current.accountNumber).trim().slice(0, 50),
        iban: String(req.body?.iban ?? current.iban).trim().slice(0, 50),
        cardPaymentTitle:
          String(req.body?.cardPaymentTitle ?? current.cardPaymentTitle).trim().slice(0, 100) ||
          DEFAULT_CONFIG.cardPaymentTitle,
        cardCheckoutUrl,
        cardPrivateNote: String(req.body?.cardPrivateNote ?? current.cardPrivateNote)
          .trim()
          .slice(0, 200),
        paymentQrImage,
        paymentTillId: String(req.body?.paymentTillId ?? current.paymentTillId ?? '')
          .trim()
          .slice(0, 80),
        showPaymentTillId:
          req.body?.showPaymentTillId !== undefined
            ? Boolean(req.body.showPaymentTillId)
            : Boolean(current.showPaymentTillId),
        howToPaySteps: String(req.body?.howToPaySteps ?? current.howToPaySteps)
          .replace(/\r\n/g, '\n')
          .trim()
          .slice(0, 1500),
        approvalNotice: String(req.body?.approvalNotice || current.approvalNotice)
          .trim()
          .slice(0, 400),
        instructions: String(req.body?.instructions || current.instructions).trim().slice(0, 500),
        contactEmail: String(req.body?.contactEmail || current.contactEmail).trim().slice(0, 100),
      };

      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );

      const newAdminIdRaw = String(req.body?.newAdminCnic || '');
      if (newAdminIdRaw.trim()) {
        const normalized = normalizeId(newAdminIdRaw);
        if (normalized.length < 5 || normalized.length > 32) {
          res.status(400).json({ error: 'Secret Admin ID must be 5 to 32 characters.' });
          return;
        }
        const collision = await db.queryOne('SELECT uid FROM vendors WHERE cnic = ?', [normalized]);
        if (collision) {
          res.status(409).json({ error: 'This ID is already used by a vendor.' });
          return;
        }
        await db.execute(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
          ['admin_cnic_hash', hashSecret(normalized)],
        );
        await revokeRememberTokensForUser('admin');
      }

      res.json({ config: nextConfig });
    }),
  );

  // Admin Single Base EMVCo / Raast QR Code (Auto-generates exact amount QRs dynamically)
  app.get(
    '/api/admin/base-qr',
    requireAdmin,
    wrap(async (_req, res) => {
      const cfg = await getPortalConfig();
      const payload = String(cfg.baseQrPayload || '').trim();
      if (!payload) {
        res.json({
          configured: false,
          baseQrDynamic: cfg.baseQrDynamic !== false,
          baseQrDecimals: Number(cfg.baseQrDecimals) === 2 ? 2 : 0,
        });
        return;
      }
      const info = validateEmvQrPayload(payload);
      res.json({
        configured: info.valid,
        qrFormat: info.qrFormat || 'p2m',
        merchantName: info.merchantName || cfg.baseQrMerchantName || '',
        merchantCity: info.merchantCity || cfg.baseQrMerchantCity || '',
        receiverName: String(cfg.baseQrReceiverName || ''),
        currency: info.currency || '586',
        initiationMethod: info.initiationMethod || '11',
        payloadLength: payload.length,
        baseQrDynamic: cfg.baseQrDynamic !== false,
        baseQrDecimals: Number(cfg.baseQrDecimals) === 2 ? 2 : 0,
      });
    }),
  );

  app.put(
    '/api/admin/base-qr',
    requireAdmin,
    wrap(async (req, res) => {
      const current = await getPortalConfig();
      let nextPayload = String(current.baseQrPayload || '').trim();
      let merchantName = String(current.baseQrMerchantName || '');
      let merchantCity = String(current.baseQrMerchantCity || '');
      let currency = '586';
      let initiationMethod = '11';
      let qrFormat: 'p2m' | 'p2p' = 'p2m';

      if (req.body?.baseQrPayload !== undefined) {
        const submitted = String(req.body.baseQrPayload || '').trim();
        const check = validateEmvQrPayload(submitted);
        if (!check.valid) {
          res.status(400).json({ error: check.error || 'Invalid payment QR code.' });
          return;
        }
        nextPayload = submitted;
        merchantName = check.merchantName || '';
        merchantCity = check.merchantCity || '';
        currency = check.currency || '586';
        initiationMethod = check.initiationMethod || '11';
        qrFormat = check.qrFormat || 'p2m';
      } else if (!nextPayload) {
        res.status(400).json({ error: 'Please upload a base QR code first.' });
        return;
      } else {
        const check = validateEmvQrPayload(nextPayload);
        if (check.valid && check.qrFormat) qrFormat = check.qrFormat;
      }

      const baseQrDynamic =
        req.body?.baseQrDynamic !== undefined
          ? Boolean(req.body.baseQrDynamic)
          : current.baseQrDynamic !== false;
      const baseQrDecimals: 0 | 2 =
        req.body?.baseQrDecimals !== undefined
          ? Number(req.body.baseQrDecimals) === 2
            ? 2
            : 0
          : Number(current.baseQrDecimals) === 2
          ? 2
          : 0;
      const baseQrReceiverName =
        req.body?.receiverName !== undefined
          ? String(req.body.receiverName || '').trim().slice(0, 100)
          : String(current.baseQrReceiverName || '');

      const nextConfig = {
        ...current,
        baseQrPayload: nextPayload,
        baseQrDynamic,
        baseQrDecimals,
        baseQrMerchantName: merchantName,
        baseQrMerchantCity: merchantCity,
        baseQrReceiverName,
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );

      res.json({
        ok: true,
        configured: true,
        qrFormat,
        merchantName,
        merchantCity,
        receiverName: baseQrReceiverName,
        currency,
        initiationMethod,
        payloadLength: nextPayload.length,
        baseQrDynamic,
        baseQrDecimals,
      });
    }),
  );

  app.post(
    '/api/admin/base-qr/preview',
    requireAdmin,
    wrap(async (req, res) => {
      const cfg = await getPortalConfig();
      const basePayload = String(cfg.baseQrPayload || '').trim();
      if (!basePayload) {
        res.status(400).json({ error: 'Upload a base QR code first to generate a test QR.' });
        return;
      }
      const amount = Number(req.body?.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
        res.status(400).json({ error: 'Enter a valid test amount (e.g., 10, 50, 250).' });
        return;
      }
      const setDynamic =
        req.body?.setDynamic !== undefined
          ? Boolean(req.body.setDynamic)
          : cfg.baseQrDynamic !== false;
      const decimalPlaces: 0 | 2 =
        req.body?.decimalPlaces !== undefined
          ? Number(req.body.decimalPlaces) === 2
            ? 2
            : 0
          : Number(cfg.baseQrDecimals) === 2
          ? 2
          : 0;

      const built = buildEmvQrWithAmount(basePayload, amount, {
        setDynamic,
        decimalPlaces,
      });
      const qrImage = await QRCode.toDataURL(built.payload, {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' },
      });
      res.json({
        amount,
        amountFormatted: built.amountFormatted,
        initiationMethod: built.initiationMethod,
        crc: built.crc,
        qrFormat: built.qrFormat,
        amountTag: built.amountTag,
        qrImage,
      });
    }),
  );

  app.delete(
    '/api/admin/base-qr',
    requireAdmin,
    wrap(async (_req, res) => {
      const current = await getPortalConfig();
      const nextConfig = {
        ...current,
        baseQrPayload: '',
        baseQrMerchantName: '',
        baseQrMerchantCity: '',
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );
      res.json({ ok: true, configured: false });
    }),
  );

  // Admin Amount-Wise Scan to Pay QR Codes
  app.get(
    '/api/admin/amount-qrs',
    requireAdmin,
    wrap(async (_req, res) => {
      const cfg = await getPortalConfig();
      const rate100 = Math.max(1, Math.floor(Number(cfg.rate100) || 50));
      const rate200 = Math.max(1, Math.floor(Number(cfg.rate200) || 100));
      const rate300 = Math.max(1, Math.floor(Number(cfg.rate300) || 150));

      const catalog = computePackAmountCatalog(rate100, rate200, rate300);
      const uploadedRows = await db.queryAll<{ amount: number; updated_at: string }>(
        'SELECT amount, updated_at FROM amount_qr_codes ORDER BY amount ASC',
      );
      const uploadedMap = new Map<number, string>();
      for (const r of uploadedRows) {
        uploadedMap.set(Number(r.amount), String(r.updated_at || ''));
      }

      const catalogAmounts = new Set(catalog.map((c) => c.amount));
      const items = catalog.map((c) => ({
        amount: c.amount,
        isSinglePack: c.isSinglePack,
        samplePacks: c.samplePacks,
        hasQr: uploadedMap.has(c.amount),
        updatedAt: uploadedMap.get(c.amount) || '',
      }));

      // Include any previously uploaded amounts from older rates so admin can manage/delete them
      for (const [amt, updatedAt] of uploadedMap.entries()) {
        if (!catalogAmounts.has(amt)) {
          items.push({
            amount: amt,
            isSinglePack: false,
            samplePacks: ['Legacy / custom rate amount'],
            hasQr: true,
            updatedAt,
          });
        }
      }
      items.sort((a, b) => a.amount - b.amount);

      res.json({
        rates: { rate100, rate200, rate300 },
        packOptions: CHALLAN_PACK_LIST,
        totalAmounts: items.length,
        singlePackCount: items.filter((i) => i.isSinglePack).length,
        uploadedCount: items.filter((i) => i.hasQr).length,
        items,
      });
    }),
  );

  app.get(
    '/api/admin/amount-qrs/:amount',
    requireAdmin,
    wrap(async (req, res) => {
      const amount = Number(req.params.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
        res.status(400).json({ error: 'Invalid amount.' });
        return;
      }
      const row = await db.queryOne<{ amount: number; qr_image: string; updated_at: string }>(
        'SELECT amount, qr_image, updated_at FROM amount_qr_codes WHERE amount = ?',
        [amount],
      );
      if (!row) {
        res.status(404).json({ error: 'No custom QR code uploaded for this amount yet.' });
        return;
      }
      res.json({
        amount: Number(row.amount),
        qrImage: String(row.qr_image),
        updatedAt: String(row.updated_at || ''),
      });
    }),
  );

  app.put(
    '/api/admin/amount-qrs/:amount',
    requireAdmin,
    wrap(async (req, res) => {
      const amount = Number(req.params.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
        res.status(400).json({ error: 'Invalid amount.' });
        return;
      }
      let qrImage = '';
      try {
        qrImage = validateImageDataUrl(req.body?.qrImage, 'Amount QR Code', 450_000);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid QR code image.',
        });
        return;
      }
      if (!qrImage) {
        res.status(400).json({ error: 'Please select a QR code image to upload.' });
        return;
      }
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO amount_qr_codes (amount, qr_image, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT (amount) DO UPDATE SET qr_image = EXCLUDED.qr_image, updated_at = EXCLUDED.updated_at`,
        [amount, qrImage, now],
      );
      res.json({ ok: true, amount, updatedAt: now });
    }),
  );

  app.delete(
    '/api/admin/amount-qrs/:amount',
    requireAdmin,
    wrap(async (req, res) => {
      const amount = Number(req.params.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
        res.status(400).json({ error: 'Invalid amount.' });
        return;
      }
      await db.execute('DELETE FROM amount_qr_codes WHERE amount = ?', [amount]);
      res.json({ ok: true, amount });
    }),
  );

  // Admin Multi-Gmail Senders & Rotation Pool Routes
  app.get(
    '/api/admin/email-senders',
    requireAdmin,
    wrap(async (_req, res) => {
      const cfg = await getPortalConfig();
      const [senders, logPage, activeCount] = await Promise.all([
        listSafeSenders(db),
        listEmailLogsPaged(db, { limit: 25, offset: 0 }),
        countActiveEmailSenders(db),
      ]);
      res.json({
        senders,
        logs: logPage.logs,
        logsTotal: logPage.total,
        logsHasMore: logPage.hasMore,
        logsNextOffset: logPage.nextOffset,
        requireStampEmailOtp: Boolean(cfg.requireStampEmailOtp),
        activeCount,
      });
    }),
  );

  app.get(
    '/api/admin/email-logs',
    requireAdmin,
    wrap(async (req, res) => {
      const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 25)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const q = String(req.query.q || '').trim();
      const status = String(req.query.status || '').trim();
      const page = await listEmailLogsPaged(db, { limit, offset, q, status });
      res.json(page);
    }),
  );

  app.post(
    '/api/admin/email-senders',
    requireAdmin,
    wrap(async (req, res) => {
      try {
        const sender = await upsertEmailSender(db, {
          label: String(req.body?.label || ''),
          email: String(req.body?.email || ''),
          appPassword: String(req.body?.appPassword || ''),
          smtpHost: String(req.body?.smtpHost || 'smtp.gmail.com'),
          smtpPort: Number(req.body?.smtpPort || 465),
          smtpUser: String(req.body?.smtpUser || ''),
          dailyLimit: Number(req.body?.dailyLimit || 450),
        });
        res.status(201).json({
          sender,
          senders: await listSafeSenders(db),
          activeCount: await countActiveEmailSenders(db),
        });
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to save Gmail sender.' });
      }
    }),
  );

  app.post(
    '/api/admin/email-senders/:id/toggle',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const row = await db.queryOne<{ enabled: number }>(
        'SELECT enabled FROM email_senders WHERE id = ?',
        [id],
      );
      if (!row) {
        res.status(404).json({ error: 'Sender not found.' });
        return;
      }
      const nextEnabled = Number(row.enabled) === 1 ? 0 : 1;
      await db.execute('UPDATE email_senders SET enabled = ? WHERE id = ?', [nextEnabled, id]);
      res.json({
        senders: await listSafeSenders(db),
        activeCount: await countActiveEmailSenders(db),
      });
    }),
  );

  app.delete(
    '/api/admin/email-senders/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      await db.execute('DELETE FROM email_senders WHERE id = ?', [id]);
      res.json({
        senders: await listSafeSenders(db),
        activeCount: await countActiveEmailSenders(db),
      });
    }),
  );

  app.post(
    '/api/admin/email-senders/:id/test',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const toEmail = String(req.body?.toEmail || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        res.status(400).json({ error: 'Enter a valid destination Gmail address for the test email.' });
        return;
      }
      const senderRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM email_senders WHERE id = ?',
        [id],
      );
      if (!senderRow) {
        res.status(404).json({ error: 'Sender account not found.' });
        return;
      }
      const cfg = await getPortalConfig();
      const senderEmail = String(senderRow.email);
      const senderLabel = String(senderRow.label || senderEmail);
      const result = await sendTestSenderEmail(db, cfg, {
        senderId: id,
        senderLabel,
        senderEmail,
        toEmail,
        timeDisplay: formatIssueDate(new Date()),
      });

      res.status(result.sent ? 200 : 400).json({
        ...result,
        senders: await listSafeSenders(db),
        logs: await listEmailLogs(db, 60),
        activeCount: await countActiveEmailSenders(db),
      });
    }),
  );

  app.put(
    '/api/admin/email-settings',
    requireAdmin,
    wrap(async (req, res) => {
      const current = await getPortalConfig();
      const nextConfig = {
        ...current,
        requireStampEmailOtp: Boolean(req.body?.requireStampEmailOtp),
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );
      res.json({
        config: nextConfig,
        emailOtpRequired:
          Boolean(nextConfig.requireStampEmailOtp) && (await hasAnyConfiguredEmailSender(db)),
      });
    }),
  );

  // Admin Stamp Rate Update Authority & Broadcast Notification to All Vendor IDs
  app.get(
    '/api/admin/rates/status',
    requireAdmin,
    wrap(async (_req, res) => {
      const cfg = await getPortalConfig();
      const rows = await db.queryAll<{
        id: string;
        vendor_uid: string;
        title: string;
        message: string;
        dismissed: number;
        dismissed_at: string;
        created_at: string;
      }>(
        "SELECT id, vendor_uid, title, message, dismissed, dismissed_at, created_at FROM vendor_notifications WHERE type = 'rate_update' ORDER BY created_at DESC LIMIT 500",
      );

      let latestCreatedAt = '';
      if (rows.length > 0) {
        latestCreatedAt = rows[0].created_at;
      }
      const latestBatch = latestCreatedAt
        ? rows.filter((r) => r.created_at === latestCreatedAt)
        : [];
      const totalSent = latestBatch.length;
      const dismissedCount = latestBatch.filter((r) => Number(r.dismissed) === 1).length;
      const pendingCount = totalSent - dismissedCount;

      res.json({
        rates: {
          rate100: Number(cfg.rate100) || 50,
          rate200: Number(cfg.rate200) || 100,
          rate300: Number(cfg.rate300) || 150,
          ratesUpdatedAt: cfg.ratesUpdatedAt || '',
        },
        latestBroadcast: latestCreatedAt
          ? {
              createdAt: latestCreatedAt,
              createdDisplay: formatIssueDate(new Date(latestCreatedAt)),
              title: latestBatch[0].title,
              message: latestBatch[0].message,
              totalSent,
              dismissedCount,
              pendingCount,
            }
          : null,
      });
    }),
  );

  app.put(
    '/api/admin/rates',
    requireAdmin,
    wrap(async (req, res) => {
      const rate100 = Math.floor(Number(req.body?.rate100));
      const rate200 = Math.floor(Number(req.body?.rate200));
      const rate300 = Math.floor(Number(req.body?.rate300));
      const note = String(req.body?.note || '').trim().slice(0, 300);

      for (const [label, val] of [
        ['Rs 100 stamp rate', rate100],
        ['Rs 200 stamp rate', rate200],
        ['Rs 300 stamp rate', rate300],
      ] as const) {
        if (!Number.isFinite(val) || val < 1 || val > 50_000) {
          res.status(400).json({ error: `${label} must be a valid amount between Rs 1 and Rs 50,000.` });
          return;
        }
      }

      const current = await getPortalConfig();
      const oldRates = {
        100: Number(current.rate100) || 50,
        200: Number(current.rate200) || 100,
        300: Number(current.rate300) || 150,
      };
      const newRates = { 100: rate100, 200: rate200, 300: rate300 };
      const nowIso = new Date().toISOString();

      const nextConfig = {
        ...current,
        rate100,
        rate200,
        rate300,
        ratesUpdatedAt: nowIso,
      };

      const notifTitle = 'Challan 32-A Amounts Updated';
      const notifMessage = note
        ? `Challan Form 32-A payable amounts have been updated. Open Generate Challan 32-A to view updated totals. Note: ${note}`
        : 'Challan Form 32-A payable amounts have been updated. Open Generate Challan 32-A to view updated totals.';
      const metaJson = JSON.stringify({
        oldRates,
        newRates,
        note,
      });

      const notifiedCount = await db.transaction(async (tx) => {
        await tx.execute(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
          ['portal_config', JSON.stringify(nextConfig)],
        );

        await tx.execute(
          "UPDATE vendor_notifications SET dismissed = 1, dismissed_at = ? WHERE type = 'rate_update' AND dismissed = 0",
          [nowIso],
        );

        const vendorRows = await tx.queryAll<{ uid: string }>(
          "SELECT uid FROM vendors WHERE status != 'rejected'",
        );

        for (const v of vendorRows) {
          const notifId = `NTF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
          await tx.execute(
            `INSERT INTO vendor_notifications (id, vendor_uid, type, title, message, meta_json, dismissed, dismissed_at, created_at)
             VALUES (?, ?, 'rate_update', ?, ?, ?, 0, '', ?)`,
            [notifId, String(v.uid), notifTitle, notifMessage, metaJson, nowIso],
          );
        }

        return vendorRows.length;
      });

      res.json({
        config: nextConfig,
        notifiedCount,
        broadcast: {
          createdAt: nowIso,
          createdDisplay: formatIssueDate(new Date(nowIso)),
          title: notifTitle,
          message: notifMessage,
          totalSent: notifiedCount,
          dismissedCount: 0,
          pendingCount: notifiedCount,
        },
      });
    }),
  );

  const VALID_QR_POS = new Set(['top-right', 'top-left', 'bottom-right', 'bottom-left']);
  const VALID_LOGO_POS = new Set(['left', 'center', 'right']);
  const VALID_WM_POS = new Set([
    'top-left',
    'top-center',
    'top-right',
    'center-left',
    'center',
    'center-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
  ]);

  function sanitizeTemplateImage(raw: unknown): string {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)) {
      throw new Error('Template image must be a PNG, JPEG, or WebP image.');
    }
    if (val.length > 700_000) {
      throw new Error('Template image is too large (max ~500 KB after compression).');
    }
    return val;
  }

  function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  const VALID_LAYOUT_IDS = new Set([
    'heading',
    'summary',
    'details',
    'divider',
    'note',
    'qr',
    'pageNumber',
  ]);

  function clampMm(raw: unknown, min: number, max: number, fallback: number): number {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n * 2) / 2));
  }

  function sanitizeLayoutOffsets(raw: unknown): Record<string, { x: number; y: number }> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, { x: number; y: number }> = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (!VALID_LAYOUT_IDS.has(key) || !val || typeof val !== 'object') continue;
      const item = val as Record<string, unknown>;
      const x = clampMm(item.x, -160, 160, 0);
      const y = clampMm(item.y, -220, 220, 0);
      if (x !== 0 || y !== 0) {
        out[key] = { x, y };
      }
    }
    return out;
  }

  function sanitizeLayoutScales(raw: unknown): Record<string, number> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (!VALID_LAYOUT_IDS.has(key)) continue;
      const max = key === 'qr' ? 220 : 200;
      const pct = clampNum(val, 50, max, 100);
      if (pct !== 100) {
        out[key] = pct;
      }
    }
    return out;
  }

  function sanitizeStampTemplate(
    raw: unknown,
    fallback: typeof DEFAULT_CONFIG.highStampTemplate,
  ) {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const qrRaw = String(obj.qrPosition || fallback.qrPosition).trim();
    const qrPosition = (VALID_QR_POS.has(qrRaw) ? qrRaw : fallback.qrPosition) as
      | 'top-right'
      | 'top-left'
      | 'bottom-right'
      | 'bottom-left';
    const logoPosRaw = String(obj.logoPosition || fallback.logoPosition).trim();
    const logoPosition = (VALID_LOGO_POS.has(logoPosRaw) ? logoPosRaw : fallback.logoPosition) as
      | 'left'
      | 'center'
      | 'right';
    const wmPosRaw = String(obj.watermarkPosition || fallback.watermarkPosition).trim();
    const watermarkPosition = (
      VALID_WM_POS.has(wmPosRaw) ? wmPosRaw : fallback.watermarkPosition
    ) as typeof fallback.watermarkPosition;

    return {
      heading: String(obj.heading ?? fallback.heading).trim().slice(0, 80) || fallback.heading,
      subHeading: String(obj.subHeading ?? fallback.subHeading).trim().slice(0, 100),
      urduNote: String(obj.urduNote ?? fallback.urduNote).trim().slice(0, 400),
      qrPosition,
      qrCaption: String(obj.qrCaption ?? fallback.qrCaption).trim().slice(0, 80),
      logoImage: sanitizeTemplateImage(obj.logoImage ?? fallback.logoImage),
      logoSize: clampNum(obj.logoSize, 10, 65, fallback.logoSize),
      logoPosition,
      logoOffsetX: clampMm(obj.logoOffsetX, -160, 160, fallback.logoOffsetX),
      logoOffsetY: clampMm(obj.logoOffsetY, -100, 220, fallback.logoOffsetY),
      watermarkImage: sanitizeTemplateImage(obj.watermarkImage ?? fallback.watermarkImage),
      showWatermark:
        typeof obj.showWatermark === 'boolean' ? obj.showWatermark : fallback.showWatermark,
      watermarkOpacity: clampNum(obj.watermarkOpacity, 0, 100, fallback.watermarkOpacity),
      watermarkSize: clampNum(obj.watermarkSize, 30, 190, fallback.watermarkSize),
      watermarkPosition,
      watermarkOffsetX: clampMm(obj.watermarkOffsetX, -120, 120, fallback.watermarkOffsetX),
      watermarkOffsetY: clampMm(obj.watermarkOffsetY, -160, 160, fallback.watermarkOffsetY),
      dividerText: String(obj.dividerText ?? fallback.dividerText).trim().slice(0, 80),
      showPageNumbers:
        typeof obj.showPageNumbers === 'boolean' ? obj.showPageNumbers : fallback.showPageNumbers,
      layoutOffsets: sanitizeLayoutOffsets(obj.layoutOffsets),
      layoutScales: sanitizeLayoutScales(obj.layoutScales),
    };
  }

  app.put(
    '/api/admin/templates',
    requireAdmin,
    wrap(async (req, res) => {
      const current = await getPortalConfig();
      let lowStampTemplate = current.lowStampTemplate || DEFAULT_CONFIG.lowStampTemplate;
      let highStampTemplate = current.highStampTemplate || DEFAULT_CONFIG.highStampTemplate;
      try {
        if (req.body?.lowStampTemplate !== undefined) {
          lowStampTemplate = sanitizeStampTemplate(
            req.body.lowStampTemplate,
            DEFAULT_CONFIG.lowStampTemplate,
          );
        }
        if (req.body?.highStampTemplate !== undefined) {
          highStampTemplate = sanitizeStampTemplate(
            req.body.highStampTemplate,
            DEFAULT_CONFIG.highStampTemplate,
          );
        }
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid template.' });
        return;
      }

      const nextConfig = {
        ...current,
        lowStampTemplate,
        highStampTemplate,
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );
      const saved = await getPortalConfig();
      res.json({ ok: true, config: saved });
    }),
  );

  const VALID_CUSTOM_ICON_KEYS = new Set([
    'header-banner',
    'challan-create',
    'challan-track',
    'issue-stamp',
    'reports',
    'high-value',
    'verify',
    'profile',
    'admin-challans',
    'admin-vendors',
    'admin-stamps',
    'admin-hv',
    'admin-settings',
    'admin-email',
    'admin-templates',
    'admin-icons',
  ]);

  function sanitizeCustomIconImage(raw: unknown, key: string): string {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)) {
      throw new Error(`Icon "${key}" must be a PNG, JPEG, or WebP image.`);
    }
    const maxLen = key === 'header-banner' ? 750_000 : 480_000;
    if (val.length > maxLen) {
      throw new Error(`Icon "${key}" is too large after compression. Please use a smaller image.`);
    }
    return val;
  }

  app.put(
    '/api/admin/custom-icons',
    requireAdmin,
    wrap(async (req, res) => {
      const current = await getPortalConfig();
      const rawIcons = req.body?.icons;
      if (!rawIcons || typeof rawIcons !== 'object' || Array.isArray(rawIcons)) {
        res.status(400).json({ error: 'Invalid icons payload.' });
        return;
      }
      const replaceAll = req.body?.mode === 'replace';
      const nextIcons: Record<string, string> = replaceAll
        ? {}
        : { ...(current.customIcons || {}) };

      try {
        for (const [key, val] of Object.entries(rawIcons as Record<string, unknown>)) {
          if (!VALID_CUSTOM_ICON_KEYS.has(key)) continue;
          const clean = sanitizeCustomIconImage(val, key);
          if (clean) {
            nextIcons[key] = clean;
          } else {
            delete nextIcons[key];
          }
        }
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid icon image.' });
        return;
      }

      const nextConfig = {
        ...current,
        customIcons: nextIcons,
      };
      await db.execute(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        ['portal_config', JSON.stringify(nextConfig)],
      );
      const saved = await getPortalConfig();
      res.json({ ok: true, config: saved });
    }),
  );

  registerHighValueRoutes(app, {
    db,
    wrap,
    requireAuth,
    requireAdmin,
    getPortalConfig,
    validateSlipImage,
    formatCnicDisplay,
    mapVendorRow,
    extractExpectedRecipientHints: (cfg) => extractExpectedRecipientHints(cfg as typeof DEFAULT_CONFIG),
    generateQrForAmount: async (amount, cfg) => {
      const basePayload = String(cfg.baseQrPayload || '').trim();
      if (basePayload) {
        try {
          const built = buildEmvQrWithAmount(basePayload, Math.floor(amount), {
            setDynamic: cfg.baseQrDynamic !== false,
            decimalPlaces: Number(cfg.baseQrDecimals) === 2 ? 2 : 0,
          });
          return await QRCode.toDataURL(built.payload, {
            width: 300,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#000000', light: '#ffffff' },
          });
        } catch {
          // fallback below
        }
      }
      return String(cfg.paymentQrImage || '');
    },
  });

  // Express error middleware for /api routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  startTelegramPollingIfEnabled(db, telegramHandlers);

  return app;
}

let cachedAppPromise: Promise<express.Express> | null = null;

export function getApiApp(): Promise<express.Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = buildApiApp().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}
