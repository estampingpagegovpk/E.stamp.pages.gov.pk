import crypto from 'node:crypto';
import type { DbClient, DbExecutor } from './db.ts';

export function getPktDateParts(date: Date): {
  logDate: string;
  timeDisplay: string;
  fullDisplay: string;
} {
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
  const hh = String(hours).padStart(2, '0');
  return {
    logDate: `${yyyy}-${mm}-${dd}`,
    timeDisplay: `${hh}:${minutes}:${seconds} ${ampm}`,
    fullDisplay: `${dd}/${mm}/${yyyy} ${hh}:${minutes}:${seconds} ${ampm}`,
  };
}

export interface StampLogEntryInput {
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  category: 'low' | 'high';
  accessMode: 'stock' | 'paid_challan' | 'direct_free';
  stampId: string;
  challanId?: string;
  psid?: string;
  amount: number;
  partyMode: 'low' | 'single-party' | 'two-party';
  purpose: string;
  reason?: string;
  applicantName: string;
  applicantCnic: string;
  secondPartyName?: string;
  issuedAtIso?: string;
}

export async function recordStampIssuanceLog(
  exec: DbExecutor,
  entry: StampLogEntryInput,
): Promise<void> {
  const stampId = String(entry.stampId || '').trim();
  if (!stampId) return;
  const issuedDate = entry.issuedAtIso ? new Date(entry.issuedAtIso) : new Date();
  const safeDate = Number.isNaN(issuedDate.getTime()) ? new Date() : issuedDate;
  const pkt = getPktDateParts(safeDate);
  const logId = `LOG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

  await exec.execute(
    `INSERT INTO stamp_issuance_logs (
      id, log_date, issued_time_display, issued_at_display,
      vendor_uid, vendor_name, vendor_code,
      category, access_mode, stamp_id, challan_id, psid,
      amount, party_mode, purpose, reason,
      applicant_name, applicant_cnic, second_party_name, created_at
    ) VALUES (
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?
    ) ON CONFLICT (stamp_id) DO NOTHING`,
    [
      logId,
      pkt.logDate,
      pkt.timeDisplay,
      pkt.fullDisplay,
      String(entry.vendorUid || ''),
      String(entry.vendorName || '').slice(0, 120),
      String(entry.vendorCode || '').slice(0, 40),
      entry.category === 'high' ? 'high' : 'low',
      entry.accessMode === 'direct_free'
        ? 'direct_free'
        : entry.accessMode === 'paid_challan'
        ? 'paid_challan'
        : 'stock',
      stampId,
      String(entry.challanId || '').slice(0, 60),
      String(entry.psid || '').slice(0, 40),
      Math.max(0, Math.floor(Number(entry.amount) || 0)),
      entry.partyMode === 'two-party'
        ? 'two-party'
        : entry.partyMode === 'single-party'
        ? 'single-party'
        : 'low',
      String(entry.purpose || '').slice(0, 260),
      String(entry.reason || '').slice(0, 300),
      String(entry.applicantName || '').slice(0, 120),
      String(entry.applicantCnic || '').slice(0, 30),
      String(entry.secondPartyName || '').slice(0, 120),
      safeDate.toISOString(),
    ],
  );
}

function safeJsonParseObj(raw: unknown): Record<string, unknown> {
  try {
    if (!raw || typeof raw !== 'string') return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function backfillStampIssuanceLogs(db: DbClient): Promise<void> {
  // Backfill any low-value stamps not yet logged
  const missingLow = await db.queryAll<Record<string, unknown>>(
    `SELECT s.*, v.name AS v_name, v.vendor_code AS v_code
     FROM stamps s
     LEFT JOIN vendors v ON v.uid = s.vendor_uid
     LEFT JOIN stamp_issuance_logs l ON l.stamp_id = s.id
     WHERE l.stamp_id IS NULL
     ORDER BY s.created_at ASC`,
  );

  for (const row of missingLow) {
    const infoParts = String(row.vendor_information || '').split('|').map((s) => s.trim());
    const vendorName = String(row.v_name || infoParts[0] || 'Vendor');
    const vendorCode = String(row.v_code || infoParts[1] || '');
    await recordStampIssuanceLog(db, {
      vendorUid: String(row.vendor_uid || ''),
      vendorName,
      vendorCode,
      category: 'low',
      accessMode: 'stock',
      stampId: String(row.id),
      amount: Number(row.amount) || 0,
      partyMode: 'low',
      purpose: String(row.description || ''),
      reason: String(row.reason || ''),
      applicantName: String(row.applicant_name || ''),
      applicantCnic: String(row.applicant_cnic || ''),
      issuedAtIso: String(row.created_at || ''),
    });
  }

  // Backfill any issued high-value stamps not yet logged
  const missingHigh = await db.queryAll<Record<string, unknown>>(
    `SELECT h.*
     FROM high_value_challans h
     LEFT JOIN stamp_issuance_logs l ON l.stamp_id = h.stamp_id
     WHERE h.status = 'issued' AND h.stamp_id != '' AND l.stamp_id IS NULL
     ORDER BY h.issued_at ASC, h.created_at ASC`,
  );

  for (const row of missingHigh) {
    const fp = safeJsonParseObj(row.first_party_json);
    const sp = safeJsonParseObj(row.second_party_json);
    const txId = String(row.transaction_id || '');
    const isDirectFree = txId === 'DIRECT-FREE';
    await recordStampIssuanceLog(db, {
      vendorUid: String(row.vendor_uid || ''),
      vendorName: String(row.vendor_name || ''),
      vendorCode: String(row.vendor_code || ''),
      category: 'high',
      accessMode: isDirectFree ? 'direct_free' : 'paid_challan',
      stampId: String(row.stamp_id),
      challanId: String(row.id || ''),
      psid: String(row.psid || ''),
      amount: Number(row.denomination) || 0,
      partyMode: String(row.party_mode) === 'single-party' ? 'single-party' : 'two-party',
      purpose: String(row.purpose || ''),
      reason: String(row.reason || ''),
      applicantName: String(fp.name || ''),
      applicantCnic: String(fp.cnic || ''),
      secondPartyName: String(sp.name || ''),
      issuedAtIso: String(row.issued_at || row.updated_at || row.created_at || ''),
    });
  }
}

export interface DailyReportFilter {
  vendorUid?: string;
  date?: string;
  category?: 'all' | 'low' | 'high';
  q?: string;
}

export async function buildDailyStampReport(db: DbClient, filter: DailyReportFilter) {
  const todayPkt = getPktDateParts(new Date()).logDate;
  const vendorUid = String(filter.vendorUid || '').trim();
  const dateFilter = /^\d{4}-\d{2}-\d{2}$/.test(String(filter.date || '').trim())
    ? String(filter.date).trim()
    : '';
  const category =
    filter.category === 'low' || filter.category === 'high' ? filter.category : 'all';
  const q = String(filter.q || '').trim().toLowerCase();

  const whereBase: string[] = [];
  const paramsBase: unknown[] = [];

  if (vendorUid) {
    whereBase.push('vendor_uid = ?');
    paramsBase.push(vendorUid);
  }
  if (category !== 'all') {
    whereBase.push('category = ?');
    paramsBase.push(category);
  }
  if (q) {
    const like = `%${q}%`;
    whereBase.push(
      '(LOWER(stamp_id) LIKE ? OR LOWER(applicant_name) LIKE ? OR LOWER(applicant_cnic) LIKE ? OR LOWER(purpose) LIKE ? OR LOWER(reason) LIKE ? OR LOWER(vendor_name) LIKE ? OR LOWER(vendor_code) LIKE ? OR LOWER(challan_id) LIKE ?)',
    );
    paramsBase.push(like, like, like, like, like, like, like, like);
  }

  const baseWhereSql = whereBase.length > 0 ? `WHERE ${whereBase.join(' AND ')}` : '';

  // Daily summary rows across all dates matching vendor/category/search
  const summaryRows = await db.queryAll<{
    log_date: string;
    category: string;
    access_mode: string;
    amount: number | string;
    cnt: number | string;
  }>(
    `SELECT log_date, category, access_mode, amount, COUNT(*) AS cnt
     FROM stamp_issuance_logs
     ${baseWhereSql}
     GROUP BY log_date, category, access_mode, amount
     ORDER BY log_date DESC, amount ASC`,
    paramsBase,
  );

  type DailyAgg = {
    date: string;
    totalStamps: number;
    totalAmount: number;
    lowCount: number;
    lowAmount: number;
    highCount: number;
    highAmount: number;
    directFreeCount: number;
    directFreeAmount: number;
    byDenomination: Record<string, number>;
  };

  const dailyMap = new Map<string, DailyAgg>();
  for (const r of summaryRows) {
    const d = String(r.log_date);
    const amt = Number(r.amount) || 0;
    const cnt = Number(r.cnt) || 0;
    const sum = amt * cnt;
    const isHigh = String(r.category) === 'high';
    const isFree = String(r.access_mode) === 'direct_free';

    let agg = dailyMap.get(d);
    if (!agg) {
      agg = {
        date: d,
        totalStamps: 0,
        totalAmount: 0,
        lowCount: 0,
        lowAmount: 0,
        highCount: 0,
        highAmount: 0,
        directFreeCount: 0,
        directFreeAmount: 0,
        byDenomination: {},
      };
      dailyMap.set(d, agg);
    }
    agg.totalStamps += cnt;
    agg.totalAmount += sum;
    if (isHigh) {
      agg.highCount += cnt;
      agg.highAmount += sum;
    } else {
      agg.lowCount += cnt;
      agg.lowAmount += sum;
    }
    if (isFree) {
      agg.directFreeCount += cnt;
      agg.directFreeAmount += sum;
    }
    const key = String(amt);
    agg.byDenomination[key] = (agg.byDenomination[key] || 0) + cnt;
  }

  const dailySummaries = Array.from(dailyMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  // Active filter (also applies dateFilter if selected)
  const whereActive = [...whereBase];
  const paramsActive = [...paramsBase];
  if (dateFilter) {
    whereActive.push('log_date = ?');
    paramsActive.push(dateFilter);
  }
  const activeWhereSql = whereActive.length > 0 ? `WHERE ${whereActive.join(' AND ')}` : '';

  const denomRows = await db.queryAll<{
    amount: number | string;
    category: string;
    access_mode: string;
    cnt: number | string;
  }>(
    `SELECT amount, category, access_mode, COUNT(*) AS cnt
     FROM stamp_issuance_logs
     ${activeWhereSql}
     GROUP BY amount, category, access_mode
     ORDER BY amount ASC`,
    paramsActive,
  );

  const overallTotals = {
    totalStamps: 0,
    totalAmount: 0,
    lowCount: 0,
    lowAmount: 0,
    highCount: 0,
    highAmount: 0,
    directFreeCount: 0,
    directFreeAmount: 0,
  };

  const denomMap = new Map<
    number,
    { amount: number; count: number; totalAmount: number; lowCount: number; highCount: number; directFreeCount: number }
  >();

  for (const r of denomRows) {
    const amt = Number(r.amount) || 0;
    const cnt = Number(r.cnt) || 0;
    const sum = amt * cnt;
    const isHigh = String(r.category) === 'high';
    const isFree = String(r.access_mode) === 'direct_free';

    overallTotals.totalStamps += cnt;
    overallTotals.totalAmount += sum;
    if (isHigh) {
      overallTotals.highCount += cnt;
      overallTotals.highAmount += sum;
    } else {
      overallTotals.lowCount += cnt;
      overallTotals.lowAmount += sum;
    }
    if (isFree) {
      overallTotals.directFreeCount += cnt;
      overallTotals.directFreeAmount += sum;
    }

    let entry = denomMap.get(amt);
    if (!entry) {
      entry = { amount: amt, count: 0, totalAmount: 0, lowCount: 0, highCount: 0, directFreeCount: 0 };
      denomMap.set(amt, entry);
    }
    entry.count += cnt;
    entry.totalAmount += sum;
    if (isHigh) entry.highCount += cnt;
    else entry.lowCount += cnt;
    if (isFree) entry.directFreeCount += cnt;
  }

  const denominationBreakdown = Array.from(denomMap.values()).sort((a, b) => a.amount - b.amount);

  const vendorRows = await db.queryAll<{
    vendor_uid: string;
    vendor_name: string;
    vendor_code: string;
    category: string;
    access_mode: string;
    amount: number | string;
    cnt: number | string;
  }>(
    `SELECT vendor_uid, vendor_name, vendor_code, category, access_mode, amount, COUNT(*) AS cnt
     FROM stamp_issuance_logs
     ${activeWhereSql}
     GROUP BY vendor_uid, vendor_name, vendor_code, category, access_mode, amount`,
    paramsActive,
  );

  const vendorMap = new Map<
    string,
    {
      vendorUid: string;
      vendorName: string;
      vendorCode: string;
      totalStamps: number;
      totalAmount: number;
      lowCount: number;
      highCount: number;
      directFreeCount: number;
      payableDue: number;
      totalPaid: number;
      remainingBalance: number;
    }
  >();

  for (const r of vendorRows) {
    const uid = String(r.vendor_uid);
    const cnt = Number(r.cnt) || 0;
    const sum = (Number(r.amount) || 0) * cnt;
    const isHigh = String(r.category) === 'high';
    const isFree = String(r.access_mode) === 'direct_free';

    let v = vendorMap.get(uid);
    if (!v) {
      v = {
        vendorUid: uid,
        vendorName: String(r.vendor_name || 'Unknown'),
        vendorCode: String(r.vendor_code || ''),
        totalStamps: 0,
        totalAmount: 0,
        lowCount: 0,
        highCount: 0,
        directFreeCount: 0,
        payableDue: 0,
        totalPaid: 0,
        remainingBalance: 0,
      };
      vendorMap.set(uid, v);
    }
    v.totalStamps += cnt;
    v.totalAmount += sum;
    if (isHigh) v.highCount += cnt;
    else v.lowCount += cnt;
    if (isFree) v.directFreeCount += cnt;
  }

  // All-time Direct Free payable due & paid ledger (independent of date/search filters so balances never drift)
  const freeDueByVendorRows = await db.queryAll<{
    vendor_uid: string;
    total_due: number | string;
    total_cnt: number | string;
    settled_cnt: number | string;
  }>(
    `SELECT vendor_uid,
            COALESCE(SUM(amount), 0) AS total_due,
            COUNT(*) AS total_cnt,
            COALESCE(SUM(CASE WHEN payment_settled = 1 THEN 1 ELSE 0 END), 0) AS settled_cnt
     FROM stamp_issuance_logs
     WHERE access_mode = 'direct_free'
     GROUP BY vendor_uid`,
  );
  const dueByVendor = new Map<string, { due: number; cnt: number; settled: number }>();
  for (const r of freeDueByVendorRows) {
    dueByVendor.set(String(r.vendor_uid), {
      due: Number(r.total_due) || 0,
      cnt: Number(r.total_cnt) || 0,
      settled: Number(r.settled_cnt) || 0,
    });
  }

  const paidByVendorRows = await db.queryAll<{
    vendor_uid: string;
    total_paid: number | string;
  }>(
    `SELECT vendor_uid, COALESCE(SUM(amount_paid), 0) AS total_paid
     FROM vendor_ledger_payments
     GROUP BY vendor_uid`,
  );
  const paidByVendor = new Map<string, number>();
  for (const r of paidByVendorRows) {
    paidByVendor.set(String(r.vendor_uid), Number(r.total_paid) || 0);
  }

  for (const v of vendorMap.values()) {
    const d = dueByVendor.get(v.vendorUid)?.due || 0;
    const p = paidByVendor.get(v.vendorUid) || 0;
    v.payableDue = d;
    v.totalPaid = p;
    v.remainingBalance = d - p;
  }

  const vendorBreakdown = Array.from(vendorMap.values()).sort(
    (a, b) => b.totalStamps - a.totalStamps || b.totalAmount - a.totalAmount,
  );

  let totalPayableDue = 0;
  let totalPaid = 0;
  let directFreeStampsCount = 0;
  let settledStampsCount = 0;
  if (vendorUid) {
    const d = dueByVendor.get(vendorUid);
    totalPayableDue = d?.due || 0;
    directFreeStampsCount = d?.cnt || 0;
    settledStampsCount = d?.settled || 0;
    totalPaid = paidByVendor.get(vendorUid) || 0;
  } else {
    for (const d of dueByVendor.values()) {
      totalPayableDue += d.due;
      directFreeStampsCount += d.cnt;
      settledStampsCount += d.settled;
    }
    for (const p of paidByVendor.values()) {
      totalPaid += p;
    }
  }

  const paymentRows = vendorUid
    ? await db.queryAll<Record<string, unknown>>(
        `SELECT * FROM vendor_ledger_payments WHERE vendor_uid = ? ORDER BY created_at DESC LIMIT 100`,
        [vendorUid],
      )
    : await db.queryAll<Record<string, unknown>>(
        `SELECT * FROM vendor_ledger_payments ORDER BY created_at DESC LIMIT 100`,
      );

  const payments = paymentRows.map((p) => ({
    id: String(p.id),
    vendorUid: String(p.vendor_uid || ''),
    vendorName: String(p.vendor_name || ''),
    vendorCode: String(p.vendor_code || ''),
    amountPaid: Number(p.amount_paid) || 0,
    stampsCovered: Number(p.stamps_covered) || 0,
    paymentMethod: String(p.payment_method || 'Cash'),
    note: String(p.note || ''),
    linkedStampId: String(p.linked_stamp_id || ''),
    paidDate: String(p.paid_date || ''),
    paidTimeDisplay: String(p.paid_time_display || ''),
    paidAtDisplay: String(p.paid_at_display || ''),
    dueBefore: Number(p.due_before) || 0,
    balanceAfter: Number(p.balance_after) || 0,
    createdAt: String(p.created_at || ''),
  }));

  const logRows = await db.queryAll<Record<string, unknown>>(
    `SELECT * FROM stamp_issuance_logs
     ${activeWhereSql}
     ORDER BY created_at DESC
     LIMIT 500`,
    paramsActive,
  );

  const entries = logRows.map((row) => ({
    id: String(row.id),
    logDate: String(row.log_date),
    issuedTimeDisplay: String(row.issued_time_display || ''),
    issuedAtDisplay: String(row.issued_at_display || ''),
    vendorUid: String(row.vendor_uid || ''),
    vendorName: String(row.vendor_name || ''),
    vendorCode: String(row.vendor_code || ''),
    category: (String(row.category) === 'high' ? 'high' : 'low') as 'low' | 'high',
    accessMode: (String(row.access_mode) === 'direct_free'
      ? 'direct_free'
      : String(row.access_mode) === 'paid_challan'
      ? 'paid_challan'
      : 'stock') as 'stock' | 'paid_challan' | 'direct_free',
    stampId: String(row.stamp_id || ''),
    challanId: String(row.challan_id || ''),
    psid: String(row.psid || ''),
    amount: Number(row.amount) || 0,
    partyMode: (String(row.party_mode) === 'two-party'
      ? 'two-party'
      : String(row.party_mode) === 'single-party'
      ? 'single-party'
      : 'low') as 'low' | 'single-party' | 'two-party',
    purpose: String(row.purpose || ''),
    reason: String(row.reason || ''),
    applicantName: String(row.applicant_name || ''),
    applicantCnic: String(row.applicant_cnic || ''),
    secondPartyName: String(row.second_party_name || ''),
    paymentSettled: Boolean(Number(row.payment_settled)),
    paymentSettledAt: String(row.payment_settled_at || ''),
    createdAt: String(row.created_at || ''),
  }));

  return {
    todayPkt,
    selectedDate: dateFilter,
    vendorUid,
    category,
    overallTotals,
    denominationBreakdown,
    dailySummaries,
    vendorBreakdown,
    entries,
    paymentLedger: {
      totalPayableDue,
      totalPaid,
      remainingBalance: totalPayableDue - totalPaid,
      directFreeStampsCount,
      settledStampsCount,
      unsettledStampsCount: Math.max(0, directFreeStampsCount - settledStampsCount),
      payments,
    },
  };
}

export async function getVendorLedgerBalance(
  exec: DbExecutor,
  vendorUid: string,
): Promise<{ totalPayableDue: number; totalPaid: number; remainingBalance: number }> {
  const dueRow = await exec.queryOne<{ total_due: number | string }>(
    `SELECT COALESCE(SUM(amount), 0) AS total_due
     FROM stamp_issuance_logs
     WHERE vendor_uid = ? AND access_mode = 'direct_free'`,
    [vendorUid],
  );
  const paidRow = await exec.queryOne<{ total_paid: number | string }>(
    `SELECT COALESCE(SUM(amount_paid), 0) AS total_paid
     FROM vendor_ledger_payments
     WHERE vendor_uid = ?`,
    [vendorUid],
  );
  const totalPayableDue = Number(dueRow?.total_due) || 0;
  const totalPaid = Number(paidRow?.total_paid) || 0;
  return { totalPayableDue, totalPaid, remainingBalance: totalPayableDue - totalPaid };
}
