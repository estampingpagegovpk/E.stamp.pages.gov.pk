import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  countActiveEmailSenders,
  createAndSendStampOtp,
  hasAnyConfiguredEmailSender,
  initMailerTables,
  listEmailLogs,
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
  verifyAndConsumeStampOtp,
} from './server/mailer.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE_NAME = 'estamp_session';

// Ensure data directory exists
const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'estamp.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
initMailerTables(db);

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vendors (
    uid TEXT PRIMARY KEY,
    cnic TEXT UNIQUE NOT NULL,
    cnic_display TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    vendor_code TEXT NOT NULL,
    city_code TEXT NOT NULL,
    office_location TEXT NOT NULL,
    stock_100 INTEGER NOT NULL DEFAULT 0,
    stock_200 INTEGER NOT NULL DEFAULT 0,
    stock_300 INTEGER NOT NULL DEFAULT 0,
    total_issued INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS challans (
    id TEXT PRIMARY KEY,
    vendor_uid TEXT NOT NULL,
    vendor_name TEXT NOT NULL,
    vendor_code TEXT NOT NULL,
    vendor_phone TEXT NOT NULL,
    vendor_cnic TEXT NOT NULL,
    qty_100 INTEGER NOT NULL DEFAULT 0,
    qty_200 INTEGER NOT NULL DEFAULT 0,
    qty_300 INTEGER NOT NULL DEFAULT 0,
    total_amount INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    sender_account TEXT NOT NULL,
    slip_image TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    admin_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stamps (
    id TEXT PRIMARY KEY,
    vendor_uid TEXT NOT NULL,
    vendor_information TEXT NOT NULL,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    amount_in_words TEXT NOT NULL,
    description TEXT NOT NULL,
    applicant_name TEXT NOT NULL,
    applicant_cnic TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    relation_name TEXT NOT NULL,
    applicant_contact TEXT NOT NULL DEFAULT '',
    applicant_email TEXT NOT NULL DEFAULT '',
    agent TEXT NOT NULL,
    address TEXT NOT NULL,
    reason TEXT NOT NULL,
    issue_date_display TEXT NOT NULL,
    validity_date_display TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'valid',
    vendor_seq INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

// Safe migration for existing databases missing vendor_seq or vendor KYC columns
const stampCols = db.prepare('PRAGMA table_info(stamps)').all() as { name: string }[];
if (!stampCols.some((c) => c.name === 'vendor_seq')) {
  db.exec('ALTER TABLE stamps ADD COLUMN vendor_seq INTEGER NOT NULL DEFAULT 0;');
}

const vendorCols = db.prepare('PRAGMA table_info(vendors)').all() as { name: string }[];
const vendorColNames = new Set(vendorCols.map((c) => c.name));
if (!vendorColNames.has('email')) {
  db.exec("ALTER TABLE vendors ADD COLUMN email TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('phone_norm')) {
  db.exec("ALTER TABLE vendors ADD COLUMN phone_norm TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('photo_image')) {
  db.exec("ALTER TABLE vendors ADD COLUMN photo_image TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('cnic_front_image')) {
  db.exec("ALTER TABLE vendors ADD COLUMN cnic_front_image TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('cnic_back_image')) {
  db.exec("ALTER TABLE vendors ADD COLUMN cnic_back_image TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('admin_note')) {
  db.exec("ALTER TABLE vendors ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('warning_message')) {
  db.exec("ALTER TABLE vendors ADD COLUMN warning_message TEXT NOT NULL DEFAULT '';");
}
if (!vendorColNames.has('warning_at')) {
  db.exec("ALTER TABLE vendors ADD COLUMN warning_at TEXT NOT NULL DEFAULT '';");
}

// Backfill phone_norm for existing vendor rows
const unnormVendors = db
  .prepare("SELECT uid, phone FROM vendors WHERE phone_norm = '' AND phone != ''")
  .all() as { uid: string; phone: string }[];
for (const uv of unnormVendors) {
  const norm = String(uv.phone || '').replace(/\D/g, '').slice(-10);
  if (norm) {
    db.prepare('UPDATE vendors SET phone_norm = ? WHERE uid = ?').run(norm, uv.uid);
  }
}

// Backfill sequential serial numbers per vendor if any existing rows have 0
const unsequencedStamps = db
  .prepare('SELECT id, vendor_uid FROM stamps WHERE vendor_seq = 0 ORDER BY created_at ASC')
  .all() as { id: string; vendor_uid: string }[];
if (unsequencedStamps.length > 0) {
  const seqByVendor = new Map<string, number>();
  const maxRows = db
    .prepare(
      'SELECT vendor_uid, COALESCE(MAX(vendor_seq), 0) AS max_seq FROM stamps GROUP BY vendor_uid',
    )
    .all() as { vendor_uid: string; max_seq: number }[];
  for (const r of maxRows) {
    seqByVendor.set(String(r.vendor_uid), Number(r.max_seq) || 0);
  }
  const updateSeqStmt = db.prepare('UPDATE stamps SET vendor_seq = ? WHERE id = ?');
  for (const row of unsequencedStamps) {
    const nextSeq = (seqByVendor.get(row.vendor_uid) || 0) + 1;
    seqByVendor.set(row.vendor_uid, nextSeq);
    updateSeqStmt.run(nextSeq, row.id);
  }
}

const DEFAULT_CONFIG = {
  portalName: 'e-Stamping',
  subTitle: 'PRIVATE ID — STAMP VENDOR PORTAL',
  helpline: '(042) 111-22-22-77 (Monday to Saturday 9:00 AM - 5:00 PM)',
  provincePrefix: 'PB',
  bankName: 'JazzCash / Easypaisa / Meezan Bank',
  accountTitle: 'Portal Administrator',
  accountNumber: '0300-0000000',
  iban: 'PK00MEZN0000000000000000',
  approvalNotice:
    'Payment verification & Challan approval takes up to 2 working days (48 hours). Your requested stamp stock (Rs 100 / 200 / 300) will be credited after Admin approval.',
  instructions:
    'Private ID Half-Rate Schedule: Rs 50 for Rs 100 stamp, Rs 100 for Rs 200 stamp, Rs 150 for Rs 300 stamp. Send the exact Total Payable amount, then enter your TID and/or upload your payment slip.',
  contactEmail: 'estamp-support@vendor-portal.pk',
  requireStampEmailOtp: true,
};

function getPortalConfig() {
  const row = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get('portal_config') as { value: string } | undefined;
  if (!row) return DEFAULT_CONFIG;
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(row.value) };
  } catch {
    return DEFAULT_CONFIG;
  }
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

function createCaptchaChallenge(): { token: string; svgDataUrl: string } {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  const exp = Date.now() + 10 * 60 * 1000;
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

function getStoredAdminHash(): string | null {
  const row = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get('admin_cnic_hash') as { value: string } | undefined;
  return row?.value || null;
}

function isAdminConfigured(): boolean {
  const envAdmin = normalizeId(process.env.ADMIN_ACCESS_CNIC || '');
  if (envAdmin.length >= 4) return true;
  return Boolean(getStoredAdminHash());
}

function matchesAdminSecret(rawIdentifier: string): boolean {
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

  const storedHash = getStoredAdminHash();
  if (!storedHash) return false;
  return verifySecret(normalized, storedHash);
}

interface SessionPayload {
  uid: string;
  role: 'admin' | 'vendor';
  exp: number;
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
    const parsed = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.role !== 'admin' && parsed.role !== 'vendor') return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  }
  return out;
}

function setSessionCookie(res: Response, token: string) {
  const maxAge = 60 * 60 * 24 * 7;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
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

function extractSession(req: Request): SessionPayload | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) {
    return verifySessionToken(cookies[COOKIE_NAME]);
  }
  return null;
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

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = extractSession(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = extractSession(req);
  if (!session || session.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  req.session = session;
  next();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toPakistanTime(date: Date): Date {
  // Pakistan Standard Time (PKT) is UTC+5 year-round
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

function getVendorAccounting(vendorUid: string) {
  const issuedRows = db
    .prepare('SELECT amount, COUNT(*) AS cnt FROM stamps WHERE vendor_uid = ? GROUP BY amount')
    .all(vendorUid) as { amount: number; cnt: number }[];

  let issued100 = 0;
  let issued200 = 0;
  let issued300 = 0;
  for (const r of issuedRows) {
    const cnt = Number(r.cnt) || 0;
    if (r.amount === 100) issued100 += cnt;
    else if (r.amount === 200) issued200 += cnt;
    else if (r.amount === 300) issued300 += cnt;
  }

  const challanRow = db
    .prepare(
      `SELECT COALESCE(SUM(qty_100), 0) AS p100, COALESCE(SUM(qty_200), 0) AS p200, COALESCE(SUM(qty_300), 0) AS p300
       FROM challans WHERE vendor_uid = ? AND status = 'approved'`,
    )
    .get(vendorUid) as { p100: number; p200: number; p300: number } | undefined;

  return {
    issued100,
    issued200,
    issued300,
    totalIssued: issued100 + issued200 + issued300,
    purchased100: Number(challanRow?.p100) || 0,
    purchased200: Number(challanRow?.p200) || 0,
    purchased300: Number(challanRow?.p300) || 0,
  };
}

function mapVendorRow(row: Record<string, unknown>, includeDocs = false) {
  const uid = String(row.uid);
  const s100 = Number(row.stock_100) || 0;
  const s200 = Number(row.stock_200) || 0;
  const s300 = Number(row.stock_300) || 0;
  const acct = getVendorAccounting(uid);
  return {
    uid,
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
    totalAmount: Number(row.total_amount) || 0,
    paymentMethod: String(row.payment_method),
    transactionId: String(row.transaction_id),
    senderAccount: String(row.sender_account),
    slipImage: String(row.slip_image || ''),
    note: String(row.note || ''),
    status: String(row.status) as 'pending' | 'approved' | 'rejected',
    adminNote: String(row.admin_note || ''),
    createdDisplay: Number.isNaN(parsedDate.getTime()) ? createdAt : formatIssueDate(parsedDate),
    createdAt,
    updatedAt: String(row.updated_at),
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
    relationType: String(row.relation_type) as 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian',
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '3mb' }));
  app.use('/api', verifyMutationHeader);

  // Public portal config + bootstrap status
  app.get('/api/config', (_req, res) => {
    const cfg = getPortalConfig();
    res.json({
      config: cfg,
      adminSetupRequired: !isAdminConfigured(),
      emailOtpRequired: Boolean(cfg.requireStampEmailOtp) && hasAnyConfiguredEmailSender(db),
    });
  });

  // One-time first-run Admin Access ID claim (disappears once claimed or env var set)
  app.post('/api/auth/bootstrap-admin', (req, res) => {
    if (isAdminConfigured()) {
      res.status(403).json({ error: 'Admin access has already been configured.' });
      return;
    }
    const rawId = String(req.body?.adminCnic || '');
    const normalized = normalizeId(rawId);
    if (normalized.length < 5 || normalized.length > 32) {
      res.status(400).json({ error: 'Secret Admin ID must be 5 to 32 characters.' });
      return;
    }

    const existingVendor = db
      .prepare('SELECT uid FROM vendors WHERE cnic = ?')
      .get(normalized);
    if (existingVendor) {
      res.status(409).json({ error: 'This ID is already registered as a vendor.' });
      return;
    }

    const hash = hashSecret(normalized);
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'admin_cnic_hash',
      hash,
    );

    const token = signSession({
      uid: 'admin',
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(res, token);
    res.json({ token, role: 'admin', vendor: null });
  });

  // CAPTCHA challenge for registration
  app.get('/api/auth/captcha', (_req, res) => {
    res.json(createCaptchaChallenge());
  });

  // Current Session
  app.get('/api/auth/me', (req, res) => {
    const session = extractSession(req);
    if (!session) {
      res.json({ role: null, vendor: null });
      return;
    }
    if (session.role === 'admin') {
      res.json({ role: 'admin', vendor: null });
      return;
    }
    const row = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(session.uid) as Record<string, unknown> | undefined;
    if (!row || row.status !== 'active') {
      clearSessionCookie(res);
      res.json({ role: null, vendor: null });
      return;
    }
    res.json({ role: 'vendor', vendor: mapVendorRow(row) });
  });

  // Login (CNIC + Password for Vendors, or Hidden Secret Admin ID without password!)
  app.post('/api/auth/login', (req, res) => {
    const cnicRaw = String(req.body?.cnic || '');
    const password = String(req.body?.password || '');
    const normalized = normalizeId(cnicRaw);

    if (normalized.length < 4) {
      res.status(400).json({ error: 'Please enter a valid CNIC / ID number.' });
      return;
    }

    // Hidden passwordless Admin check
    if (matchesAdminSecret(normalized)) {
      const token = signSession({
        uid: 'admin',
        role: 'admin',
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      });
      setSessionCookie(res, token);
      res.json({ token, role: 'admin', vendor: null });
      return;
    }

    if (!password) {
      res.status(401).json({ error: 'Invalid CNIC number or password.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM vendors WHERE cnic = ?')
      .get(normalized) as Record<string, unknown> | undefined;

    if (!row || !verifySecret(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid CNIC number or password.' });
      return;
    }

    const status = String(row.status);
    if (status === 'pending') {
      res.status(403).json({
        error:
          'Your Private Vendor ID application is pending Admin approval. You can sign in once the Administrator approves your application.',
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
      res.status(403).json({
        error: 'Your Private Vendor ID has been suspended by Administrator.',
        accountStatus: 'suspended',
      });
      return;
    }

    const vendor = mapVendorRow(row);
    const token = signSession({
      uid: vendor.uid,
      role: 'vendor',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(res, token);
    res.json({ token, role: 'vendor', vendor });
  });

  // Vendor Application / Registration (Name, CNIC, Gmail, Phone, 3 Photos, Password + Confirm, CAPTCHA -> Pending Admin Approval)
  app.post('/api/auth/register', (req, res) => {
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

    if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
      res.status(400).json({ error: 'Incorrect or expired CAPTCHA code. Please try again.' });
      return;
    }

    const normalized = normalizeId(cnicRaw);
    if (normalized.length !== 13 && (normalized.length < 7 || normalized.length > 20)) {
      res.status(400).json({ error: 'Enter a valid 13-digit CNIC number.' });
      return;
    }
    if (matchesAdminSecret(normalized)) {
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

    // Check uniqueness across active, pending, and suspended accounts (CNIC, Gmail/Email, Phone)
    const activeCnic = db
      .prepare("SELECT uid FROM vendors WHERE cnic = ? AND status != 'rejected'")
      .get(normalized);
    if (activeCnic) {
      res.status(409).json({
        error: 'This CNIC number is already added on an existing or pending ID.',
      });
      return;
    }

    const activeEmail = db
      .prepare("SELECT uid FROM vendors WHERE LOWER(email) = ? AND status != 'rejected'")
      .get(email);
    if (activeEmail) {
      res.status(409).json({
        error: 'This Gmail / Email address is already added on an existing or pending ID.',
      });
      return;
    }

    const activePhone = db
      .prepare("SELECT uid FROM vendors WHERE phone_norm = ? AND status != 'rejected'")
      .get(phoneNorm);
    if (activePhone) {
      res.status(409).json({
        error: 'This phone number is already added on an existing or pending ID.',
      });
      return;
    }

    const cfg = getPortalConfig();
    const cnicDisplay = formatCnicDisplay(cnicRaw);
    const now = new Date().toISOString();
    const pwHash = hashSecret(password);

    // If a previously rejected application exists with same CNIC, Email, or Phone, allow re-applying by updating it
    const rejectedMatch = db
      .prepare(
        "SELECT uid, vendor_code FROM vendors WHERE status = 'rejected' AND (cnic = ? OR LOWER(email) = ? OR phone_norm = ?) LIMIT 1",
      )
      .get(normalized, email, phoneNorm) as { uid: string; vendor_code: string } | undefined;

    if (rejectedMatch) {
      const nextCode = rejectedMatch.vendor_code || generateVendorCode(cfg.provincePrefix, cityCode);
      db.prepare(
        `UPDATE vendors SET
          cnic = ?, cnic_display = ?, password_hash = ?, name = ?, email = ?, phone = ?, phone_norm = ?,
          vendor_code = ?, city_code = ?, office_location = ?,
          photo_image = ?, cnic_front_image = ?, cnic_back_image = ?,
          status = 'pending', admin_note = '', updated_at = ?
         WHERE uid = ?`,
      ).run(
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
      );

      void notifyApplicationSubmitted(db, cfg, {
        name,
        email,
        cnic: cnicDisplay,
        vendorCode: nextCode,
        officeLocation,
      });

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

    db.prepare(
      `INSERT INTO vendors (
        uid, cnic, cnic_display, password_hash, name, email, phone, phone_norm, vendor_code, city_code,
        office_location, photo_image, cnic_front_image, cnic_back_image,
        stock_100, stock_200, stock_300, total_issued, status, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 'pending', '', ?, ?)`,
    ).run(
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
    );

    void notifyApplicationSubmitted(db, cfg, {
      name,
      email,
      cnic: cnicDisplay,
      vendorCode,
      officeLocation,
    });

    res.status(201).json({
      pending: true,
      vendorCode,
      name,
      email,
      status: 'pending',
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Vendor Profile & Password Update
  app.put('/api/vendor/profile', requireAuth, (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const cityCode = String(req.body?.cityCode || 'MLT').trim().toUpperCase();
    const officeLocation = String(req.body?.officeLocation || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (name.length < 2 || phone.length < 7 || officeLocation.length < 2) {
      res.status(400).json({ error: 'Name, phone, and office location are required.' });
      return;
    }
    const phoneNorm = normalizePhoneDigits(phone);
    if (phoneNorm.length < 10) {
      res.status(400).json({ error: 'Enter a valid mobile phone number.' });
      return;
    }
    const dupPhone = db
      .prepare("SELECT uid FROM vendors WHERE phone_norm = ? AND uid != ? AND status != 'rejected'")
      .get(phoneNorm, req.session.uid);
    if (dupPhone) {
      res.status(409).json({ error: 'This phone number is already used on another Vendor ID.' });
      return;
    }

    if (email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
        res.status(400).json({ error: 'Enter a valid Gmail / Email address.' });
        return;
      }
      const dupEmail = db
        .prepare("SELECT uid FROM vendors WHERE LOWER(email) = ? AND uid != ? AND status != 'rejected'")
        .get(email, req.session.uid);
      if (dupEmail) {
        res.status(409).json({ error: 'This Gmail / Email address is already used on another Vendor ID.' });
        return;
      }
    }

    const now = new Date().toISOString();
    if (newPassword) {
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      const pwHash = hashSecret(newPassword);
      db.prepare(
        `UPDATE vendors SET name = ?, phone = ?, phone_norm = ?, email = COALESCE(NULLIF(?, ''), email), city_code = ?, office_location = ?, password_hash = ?, updated_at = ? WHERE uid = ?`,
      ).run(name, phone, phoneNorm, email, cityCode, officeLocation, pwHash, now, req.session.uid);
    } else {
      db.prepare(
        `UPDATE vendors SET name = ?, phone = ?, phone_norm = ?, email = COALESCE(NULLIF(?, ''), email), city_code = ?, office_location = ?, updated_at = ? WHERE uid = ?`,
      ).run(name, phone, phoneNorm, email, cityCode, officeLocation, now, req.session.uid);
    }

    const row = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(req.session.uid) as Record<string, unknown>;
    res.json({ vendor: mapVendorRow(row) });
  });

  // Vendor Challan 32-A Routes
  app.get('/api/vendor/challans', requireAuth, (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM challans WHERE vendor_uid = ? ORDER BY created_at DESC LIMIT 100')
      .all(req.session.uid) as Record<string, unknown>[];
    res.json({ challans: rows.map(mapChallanRow) });
  });

  app.post('/api/vendor/challans', requireAuth, (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const vendorRow = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(req.session.uid) as Record<string, unknown> | undefined;
    if (!vendorRow) {
      res.status(404).json({ error: 'Vendor account not found.' });
      return;
    }

    const qty100 = Math.max(0, Math.min(500, Math.floor(Number(req.body?.qty100) || 0)));
    const qty200 = Math.max(0, Math.min(500, Math.floor(Number(req.body?.qty200) || 0)));
    const qty300 = Math.max(0, Math.min(500, Math.floor(Number(req.body?.qty300) || 0)));
    // Private ID Half-Rate Schedule: Rs 50 for 100, Rs 100 for 200, Rs 150 for 300
    const totalAmount = qty100 * 50 + qty200 * 100 + qty300 * 150;

    if (totalAmount <= 0) {
      res.status(400).json({ error: 'Select at least 1 stamp (Rs 100, 200, or 300).' });
      return;
    }

    const paymentMethod = String(req.body?.paymentMethod || 'JazzCash').trim().slice(0, 50);
    const transactionId = String(req.body?.transactionId || '').trim().slice(0, 80);
    const senderAccount = String(req.body?.senderAccount || '').trim().slice(0, 50);
    const note = String(req.body?.note || '').trim().slice(0, 300);

    let slipImage = '';
    try {
      slipImage = validateSlipImage(req.body?.slipImage);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid slip image.' });
      return;
    }

    if (!transactionId && !slipImage) {
      res.status(400).json({
        error: 'Please enter your Transaction ID (TID) or upload a payment slip image.',
      });
      return;
    }
    if (senderAccount.length < 4) {
      res.status(400).json({ error: 'Please enter your sender mobile or account number.' });
      return;
    }

    const id = generateChallanId();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO challans (
        id, vendor_uid, vendor_name, vendor_code, vendor_phone, vendor_cnic,
        qty_100, qty_200, qty_300, total_amount, payment_method, transaction_id,
        sender_account, slip_image, note, status, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)`,
    ).run(
      id,
      String(vendorRow.uid),
      String(vendorRow.name),
      String(vendorRow.vendor_code),
      String(vendorRow.phone),
      String(vendorRow.cnic_display),
      qty100,
      qty200,
      qty300,
      totalAmount,
      paymentMethod,
      transactionId || 'SLIP-UPLOADED',
      senderAccount,
      slipImage,
      note,
      now,
      now,
    );

    const inserted = db
      .prepare('SELECT * FROM challans WHERE id = ?')
      .get(id) as Record<string, unknown>;
    res.status(201).json({ challan: mapChallanRow(inserted) });
  });

  // Vendor Stamps & Issuance Routes
  app.get('/api/vendor/stamps', requireAuth, (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const vendorRow = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(req.session.uid) as Record<string, unknown> | undefined;
    const rows = db
      .prepare('SELECT * FROM stamps WHERE vendor_uid = ? ORDER BY created_at DESC LIMIT 1000')
      .all(req.session.uid) as Record<string, unknown>[];
    res.json({
      stamps: rows.map(mapStampRow),
      vendor: vendorRow ? mapVendorRow(vendorRow) : null,
    });
  });

  app.post('/api/vendor/stamps/allocate-serial', requireAuth, (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (amount !== 100 && amount !== 200 && amount !== 300) {
      res.status(400).json({ error: 'Only Rs 100, Rs 200, or Rs 300 stamps are allowed.' });
      return;
    }
    const vendorRow = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(req.session.uid) as Record<string, unknown> | undefined;
    if (!vendorRow) {
      res.status(404).json({ error: 'Vendor account not found.' });
      return;
    }
    if (vendorRow.status !== 'active') {
      res.status(403).json({ error: 'Your vendor account is suspended.' });
      return;
    }
    const stockCol =
      amount === 100 ? 'stock_100' : amount === 200 ? 'stock_200' : 'stock_300';
    const currentStock = Number(vendorRow[stockCol]) || 0;
    if (currentStock < 1) {
      res.status(400).json({
        error: `No Rs ${amount}/- stamps left in your stock. Create a Challan 32-A first.`,
      });
      return;
    }
    const cfg = getPortalConfig();
    let serialId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
    for (let i = 0; i < 5; i++) {
      const exists = db.prepare('SELECT id FROM stamps WHERE id = ?').get(serialId);
      if (!exists) break;
      serialId = generateStampId(cfg.provincePrefix, String(vendorRow.city_code || 'MLT'));
    }
    const seqRow = db
      .prepare(
        'SELECT COALESCE(MAX(vendor_seq), 0) AS current_max, COUNT(*) AS total_cnt FROM stamps WHERE vendor_uid = ?',
      )
      .get(req.session.uid) as { current_max: number; total_cnt: number };
    const nextVendorSeq = Math.max(Number(seqRow?.current_max) || 0, Number(seqRow?.total_cnt) || 0) + 1;
    res.json({
      serialId,
      nextVendorSeq,
      totalIssued: Number(seqRow?.total_cnt) || 0,
    });
  });

  app.post('/api/vendor/stamps/send-otp', requireAuth, async (req: AuthedRequest, res) => {
    if (req.session?.role !== 'vendor') {
      res.status(403).json({ error: 'Vendor access required.' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (amount !== 100 && amount !== 200 && amount !== 300) {
      res.status(400).json({ error: 'Select Rs 100, Rs 200, or Rs 300.' });
      return;
    }
    const vendorRow = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(req.session.uid) as Record<string, unknown> | undefined;
    if (!vendorRow || vendorRow.status !== 'active') {
      res.status(403).json({ error: 'Active vendor account required.' });
      return;
    }
    const cfg = getPortalConfig();
    if (!hasAnyConfiguredEmailSender(db)) {
      res.status(400).json({ error: 'No Gmail sender is configured in Admin Email Settings yet.' });
      return;
    }
    const result = await createAndSendStampOtp(db, cfg, {
      vendorUid: String(vendorRow.uid),
      vendorName: String(vendorRow.name),
      vendorCode: String(vendorRow.vendor_code),
      vendorEmail: String(vendorRow.email || ''),
      amount,
      applicantName: String(req.body?.applicantName || '').trim().toUpperCase(),
      applicantCnic: formatCnicDisplay(String(req.body?.applicantCnic || '')),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Failed to send OTP email.' });
      return;
    }
    res.json({
      ok: true,
      sentTo: String(vendorRow.email || ''),
      fromEmail: result.fromEmail || '',
    });
  });

  app.post('/api/vendor/stamps', requireAuth, (req: AuthedRequest, res) => {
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

    const allowedRelations = ['S/O', 'D/O', 'W/O', 'F/O', 'Guardian'];
    const safeRelation = allowedRelations.includes(relationType) ? relationType : 'S/O';
    const stockCol =
      amount === 100 ? 'stock_100' : amount === 200 ? 'stock_200' : 'stock_300';

    const cfg = getPortalConfig();
    const requestedSerial = String(req.body?.reservedSerial || '').trim().toUpperCase();

    try {
      db.exec('BEGIN IMMEDIATE;');
      const vendorRow = db
        .prepare('SELECT * FROM vendors WHERE uid = ?')
        .get(req.session.uid) as Record<string, unknown> | undefined;

      if (!vendorRow) {
        db.exec('ROLLBACK;');
        res.status(404).json({ error: 'Vendor account not found.' });
        return;
      }
      if (vendorRow.status !== 'active') {
        db.exec('ROLLBACK;');
        res.status(403).json({ error: 'Your vendor account is suspended.' });
        return;
      }

      const currentStock = Number(vendorRow[stockCol]) || 0;
      if (currentStock < 1) {
        db.exec('ROLLBACK;');
        res.status(400).json({
          error: `No Rs ${amount}/- stamps left in your stock. Create a Challan 32-A to purchase Rs ${amount}/- stamps.`,
        });
        return;
      }

      if (Boolean(cfg.requireStampEmailOtp) && hasAnyConfiguredEmailSender(db)) {
        const otpCheck = verifyAndConsumeStampOtp(
          db,
          req.session.uid,
          String(req.body?.emailOtp || ''),
        );
        if (!otpCheck.ok) {
          db.exec('ROLLBACK;');
          res.status(400).json({ error: otpCheck.error || 'Invalid Gmail OTP verification code.' });
          return;
        }
      }

      const cleanPrefix = (cfg.provincePrefix || 'PB').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'PB';
      const cleanCity = String(vendorRow.city_code || 'MLT').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MLT';
      let stampId: string;
      if (requestedSerial) {
        const expectedPrefix = `${cleanPrefix}-${cleanCity}-`;
        if (
          !requestedSerial.startsWith(expectedPrefix) ||
          !/^[A-Z0-9]+-[A-Z0-9]+-[A-F0-9]{16}$/.test(requestedSerial)
        ) {
          db.exec('ROLLBACK;');
          res.status(400).json({ error: 'Invalid Stamp Serial Number provided.' });
          return;
        }
        const alreadyExists = db
          .prepare('SELECT id FROM stamps WHERE id = ?')
          .get(requestedSerial);
        if (alreadyExists) {
          db.exec('ROLLBACK;');
          res.status(409).json({
            error: 'This Stamp Serial Number has already been issued. Please generate a new serial.',
          });
          return;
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

      const seqRow = db
        .prepare(
          'SELECT COALESCE(MAX(vendor_seq), 0) + 1 AS next_seq FROM stamps WHERE vendor_uid = ?',
        )
        .get(req.session.uid) as { next_seq: number };
      const vendorSeq = Number(seqRow?.next_seq) || 1;

      db.prepare(
        `UPDATE vendors SET ${stockCol} = ${stockCol} - 1, total_issued = total_issued + 1, updated_at = ? WHERE uid = ?`,
      ).run(nowIso, req.session.uid);

      db.prepare(
        `INSERT INTO stamps (
          id, vendor_uid, vendor_information, type, amount, amount_in_words,
          description, applicant_name, applicant_cnic, relation_type, relation_name,
          applicant_contact, applicant_email, agent, address, reason,
          issue_date_display, validity_date_display, status, vendor_seq, created_at
        ) VALUES (?, ?, ?, 'Low Denomination', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?)`,
      ).run(
        stampId,
        req.session.uid,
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
      );

      const updatedVendor = db
        .prepare('SELECT * FROM vendors WHERE uid = ?')
        .get(req.session.uid) as Record<string, unknown>;
      const createdStamp = db
        .prepare('SELECT * FROM stamps WHERE id = ?')
        .get(stampId) as Record<string, unknown>;

      db.exec('COMMIT;');

      const stampOut = mapStampRow(createdStamp);
      const vendorOut = mapVendorRow(updatedVendor);
      const baseOrigin =
        (process.env.APP_URL || '').replace(/\/+$/, '') ||
        `${req.protocol}://${req.get('host')}`;
      const verifyUrl = `${baseOrigin}/zameen.gov/${encodeURIComponent(stampId)}`;

      if (vendorOut.email) {
        void notifyStampIssued(db, cfg, {
          toEmail: vendorOut.email,
          vendorCode: vendorOut.vendorCode,
          stampId,
          serialNo: vendorSeq,
          amount,
          applicantName,
          applicantCnic,
          issueDateDisplay,
          validityDateDisplay,
          reason,
          verifyUrl,
        });
      }
      if (
        applicantEmail &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail) &&
        applicantEmail.toLowerCase() !== vendorOut.email.toLowerCase()
      ) {
        void notifyStampIssued(db, cfg, {
          toEmail: applicantEmail,
          vendorCode: vendorOut.vendorCode,
          stampId,
          serialNo: vendorSeq,
          amount,
          applicantName,
          applicantCnic,
          issueDateDisplay,
          validityDateDisplay,
          reason,
          verifyUrl,
        });
      }

      res.status(201).json({
        stamp: stampOut,
        vendor: vendorOut,
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      console.error('Issue stamp error:', err);
      res.status(500).json({ error: 'Failed to issue stamp.' });
    }
  });

  // Public QR Verification (no login required)
  app.get('/api/stamps/verify/:id', (req, res) => {
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,64}$/.test(cleanId)) {
      res.status(400).json({ error: 'Invalid Stamp ID format.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM stamps WHERE id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'No E-Stamp record found.' });
      return;
    }
    res.json({ stamp: mapStampRow(row) });
  });

  // Admin Routes
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const challans = (
      db.prepare('SELECT * FROM challans ORDER BY created_at DESC LIMIT 1000').all() as Record<
        string,
        unknown
      >[]
    ).map(mapChallanRow);
    const vendors = (
      db.prepare('SELECT * FROM vendors ORDER BY created_at DESC LIMIT 1000').all() as Record<
        string,
        unknown
      >[]
    ).map((r) => mapVendorRow(r, true));
    const stamps = (
      db.prepare('SELECT * FROM stamps ORDER BY created_at DESC LIMIT 1000').all() as Record<
        string,
        unknown
      >[]
    ).map(mapStampRow);

    res.json({ challans, vendors, stamps });
  });

  app.post('/api/admin/challans/:id/approve', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const adminNote = String(req.body?.adminNote || 'Payment verified & stamp stock credited').trim().slice(0, 300);

    try {
      db.exec('BEGIN IMMEDIATE;');
      const challan = db
        .prepare('SELECT * FROM challans WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!challan) {
        db.exec('ROLLBACK;');
        res.status(404).json({ error: 'Challan not found.' });
        return;
      }
      if (challan.status !== 'pending') {
        db.exec('ROLLBACK;');
        res.status(400).json({ error: 'Challan has already been processed.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE challans SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?`,
      ).run(adminNote, now, id);

      db.prepare(
        `UPDATE vendors SET stock_100 = stock_100 + ?, stock_200 = stock_200 + ?, stock_300 = stock_300 + ?, updated_at = ? WHERE uid = ?`,
      ).run(
        Number(challan.qty_100) || 0,
        Number(challan.qty_200) || 0,
        Number(challan.qty_300) || 0,
        now,
        String(challan.vendor_uid),
      );

      db.exec('COMMIT;');

      const vRow = db
        .prepare('SELECT name, email, vendor_code, stock_100, stock_200, stock_300 FROM vendors WHERE uid = ?')
        .get(String(challan.vendor_uid)) as Record<string, unknown> | undefined;
      if (vRow && String(vRow.email || '').trim()) {
        void notifyChallanApproved(db, getPortalConfig(), {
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
      }

      res.json({ ok: true });
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      console.error('Approve challan error:', err);
      res.status(500).json({ error: 'Failed to approve challan.' });
    }
  });

  app.post('/api/admin/challans/:id/reject', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const adminNote = String(req.body?.adminNote || 'Payment not verified / invalid slip').trim().slice(0, 300);
    const challan = db
      .prepare('SELECT status, vendor_uid, vendor_name, total_amount FROM challans WHERE id = ?')
      .get(id) as
      | { status: string; vendor_uid: string; vendor_name: string; total_amount: number }
      | undefined;
    if (!challan) {
      res.status(404).json({ error: 'Challan not found.' });
      return;
    }
    if (challan.status !== 'pending') {
      res.status(400).json({ error: 'Challan already processed.' });
      return;
    }

    db.prepare(
      `UPDATE challans SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?`,
    ).run(adminNote, new Date().toISOString(), id);

    const vRow = db
      .prepare('SELECT email FROM vendors WHERE uid = ?')
      .get(challan.vendor_uid) as { email?: string } | undefined;
    if (vRow?.email) {
      void notifyChallanRejected(db, getPortalConfig(), {
        vendorName: challan.vendor_name,
        vendorEmail: vRow.email,
        challanId: id,
        totalAmount: Number(challan.total_amount) || 0,
        reason: adminNote,
      });
    }

    res.json({ ok: true });
  });

  app.post('/api/admin/vendors/:uid/approve', requireAdmin, (req, res) => {
    const uid = String(req.params.uid || '').trim();
    const existing = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor application not found.' });
      return;
    }
    const adminNote = String(req.body?.adminNote || 'Private Vendor ID approved by Admin')
      .trim()
      .slice(0, 250);
    db.prepare(
      `UPDATE vendors SET status = 'active', admin_note = ?, updated_at = ? WHERE uid = ?`,
    ).run(adminNote, new Date().toISOString(), uid);
    const updated = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown>;
    const mapped = mapVendorRow(updated, true);

    if (mapped.email) {
      void notifyVendorApproved(db, getPortalConfig(), {
        name: mapped.name,
        email: mapped.email,
        cnic: mapped.cnic,
        vendorCode: mapped.vendorCode,
        officeLocation: mapped.officeLocation,
        adminNote,
      });
    }

    res.json({ vendor: mapped });
  });

  app.post('/api/admin/vendors/:uid/reject', requireAdmin, (req, res) => {
    const uid = String(req.params.uid || '').trim();
    const existing = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor application not found.' });
      return;
    }
    const adminNote = String(req.body?.adminNote || 'Application rejected by Administrator')
      .trim()
      .slice(0, 250);
    db.prepare(
      `UPDATE vendors SET status = 'rejected', admin_note = ?, updated_at = ? WHERE uid = ?`,
    ).run(adminNote, new Date().toISOString(), uid);
    const updated = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown>;
    const mapped = mapVendorRow(updated, true);

    if (mapped.email) {
      void notifyVendorRejected(db, getPortalConfig(), {
        name: mapped.name,
        email: mapped.email,
        cnic: mapped.cnic,
        reason: adminNote,
      });
    }

    res.json({ vendor: mapped });
  });

  app.put('/api/admin/vendors/:uid', requireAdmin, (req, res) => {
    const uid = String(req.params.uid || '').trim();
    const existing = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const add100 = Math.floor(Number(req.body?.add100) || 0);
    const add200 = Math.floor(Number(req.body?.add200) || 0);
    const add300 = Math.floor(Number(req.body?.add300) || 0);
    const vendorCode = String(req.body?.vendorCode || existing.vendor_code).trim().slice(0, 40);
    const requestedStatus = String(req.body?.status || existing.status);
    const status = ['pending', 'active', 'rejected', 'suspended'].includes(requestedStatus)
      ? requestedStatus
      : 'active';

    const next100 = Math.max(0, (Number(existing.stock_100) || 0) + add100);
    const next200 = Math.max(0, (Number(existing.stock_200) || 0) + add200);
    const next300 = Math.max(0, (Number(existing.stock_300) || 0) + add300);

    db.prepare(
      `UPDATE vendors SET stock_100 = ?, stock_200 = ?, stock_300 = ?, vendor_code = ?, status = ?, updated_at = ? WHERE uid = ?`,
    ).run(next100, next200, next300, vendorCode, status, new Date().toISOString(), uid);

    const updated = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown>;
    res.json({ vendor: mapVendorRow(updated, true) });
  });

  app.post('/api/admin/vendors/:uid/warn', requireAdmin, async (req, res) => {
    const uid = String(req.params.uid || '').trim();
    const existing = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (req.body?.clear === true) {
      db.prepare(
        `UPDATE vendors SET warning_message = '', warning_at = '', updated_at = ? WHERE uid = ?`,
      ).run(nowIso, uid);
      const cleared = db
        .prepare('SELECT * FROM vendors WHERE uid = ?')
        .get(uid) as Record<string, unknown>;
      res.json({ vendor: mapVendorRow(cleared, true), emailSent: false, cleared: true });
      return;
    }

    const title = String(req.body?.title || 'Official Warning Notice').trim().slice(0, 120);
    const rawMessage = String(req.body?.message || '').replace(/\r\n/g, '\n');
    if (rawMessage.trim().length < 2 || rawMessage.length > 2000) {
      res.status(400).json({ error: 'Please enter a warning message (2 to 2000 characters).' });
      return;
    }

    db.prepare(
      `UPDATE vendors SET warning_message = ?, warning_at = ?, updated_at = ? WHERE uid = ?`,
    ).run(rawMessage, nowIso, nowIso, uid);

    const updated = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown>;
    const mapped = mapVendorRow(updated, true);

    let emailSent = false;
    let fromEmail = '';
    let emailError = '';
    if (mapped.email) {
      const mailRes = await notifyVendorWarning(db, getPortalConfig(), {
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
  });

  app.delete('/api/admin/vendors/:uid', requireAdmin, async (req, res) => {
    const uid = String(req.params.uid || '').trim();
    const existing = db
      .prepare('SELECT * FROM vendors WHERE uid = ?')
      .get(uid) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const reason = String(req.body?.reason || '').trim().slice(0, 1000);
    const vendorEmail = String(existing.email || '').trim();
    const vendorName = String(existing.name || '');
    const vendorCnic = String(existing.cnic_display || existing.cnic || '');
    const vendorCode = String(existing.vendor_code || '');

    try {
      db.exec('BEGIN IMMEDIATE;');
      db.prepare('DELETE FROM email_otps WHERE vendor_uid = ?').run(uid);
      db.prepare('DELETE FROM challans WHERE vendor_uid = ?').run(uid);
      db.prepare('DELETE FROM vendors WHERE uid = ?').run(uid);
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      console.error('Delete vendor error:', err);
      res.status(500).json({ error: 'Failed to delete Vendor ID.' });
      return;
    }

    let emailSent = false;
    let fromEmail = '';
    let emailError = '';
    if (vendorEmail) {
      const mailRes = await notifyVendorDeleted(db, getPortalConfig(), {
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
  });

  app.post('/api/admin/stamps/:id/toggle', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const row = db
      .prepare('SELECT status FROM stamps WHERE id = ?')
      .get(id) as { status: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Stamp not found.' });
      return;
    }
    const nextStatus = row.status === 'valid' ? 'cancelled' : 'valid';
    db.prepare('UPDATE stamps SET status = ? WHERE id = ?').run(nextStatus, id);
    res.json({ status: nextStatus });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const current = getPortalConfig();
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
      bankName: String(req.body?.bankName || current.bankName).trim().slice(0, 80),
      accountTitle: String(req.body?.accountTitle || current.accountTitle).trim().slice(0, 100),
      accountNumber: String(req.body?.accountNumber || current.accountNumber).trim().slice(0, 50),
      iban: String(req.body?.iban ?? current.iban).trim().slice(0, 50),
      approvalNotice: String(req.body?.approvalNotice || current.approvalNotice).trim().slice(0, 400),
      instructions: String(req.body?.instructions || current.instructions).trim().slice(0, 500),
      contactEmail: String(req.body?.contactEmail || current.contactEmail).trim().slice(0, 100),
    };

    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'portal_config',
      JSON.stringify(nextConfig),
    );

    const newAdminIdRaw = String(req.body?.newAdminCnic || '');
    if (newAdminIdRaw.trim()) {
      const normalized = normalizeId(newAdminIdRaw);
      if (normalized.length < 5 || normalized.length > 32) {
        res.status(400).json({ error: 'Secret Admin ID must be 5 to 32 characters.' });
        return;
      }
      const collision = db
        .prepare('SELECT uid FROM vendors WHERE cnic = ?')
        .get(normalized);
      if (collision) {
        res.status(409).json({ error: 'This ID is already used by a vendor.' });
        return;
      }
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
        'admin_cnic_hash',
        hashSecret(normalized),
      );
    }

    res.json({ config: nextConfig });
  });

  // Admin Multi-Gmail Senders & Rotation Pool Routes
  app.get('/api/admin/email-senders', requireAdmin, (_req, res) => {
    const cfg = getPortalConfig();
    res.json({
      senders: listSafeSenders(db),
      logs: listEmailLogs(db, 60),
      requireStampEmailOtp: Boolean(cfg.requireStampEmailOtp),
      activeCount: countActiveEmailSenders(db),
    });
  });

  app.post('/api/admin/email-senders', requireAdmin, (req, res) => {
    try {
      const sender = upsertEmailSender(db, {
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
        senders: listSafeSenders(db),
        activeCount: countActiveEmailSenders(db),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save Gmail sender.' });
    }
  });

  app.post('/api/admin/email-senders/:id/toggle', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const row = db
      .prepare('SELECT enabled FROM email_senders WHERE id = ?')
      .get(id) as { enabled: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Sender not found.' });
      return;
    }
    const nextEnabled = Number(row.enabled) === 1 ? 0 : 1;
    db.prepare('UPDATE email_senders SET enabled = ? WHERE id = ?').run(nextEnabled, id);
    res.json({
      senders: listSafeSenders(db),
      activeCount: countActiveEmailSenders(db),
    });
  });

  app.delete('/api/admin/email-senders/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    db.prepare('DELETE FROM email_senders WHERE id = ?').run(id);
    res.json({
      senders: listSafeSenders(db),
      activeCount: countActiveEmailSenders(db),
    });
  });

  app.post('/api/admin/email-senders/:id/test', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const toEmail = String(req.body?.toEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ error: 'Enter a valid destination Gmail address for the test email.' });
      return;
    }
    const senderRow = db
      .prepare('SELECT * FROM email_senders WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!senderRow) {
      res.status(404).json({ error: 'Sender account not found.' });
      return;
    }
    const cfg = getPortalConfig();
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
      senders: listSafeSenders(db),
      logs: listEmailLogs(db, 60),
      activeCount: countActiveEmailSenders(db),
    });
  });

  app.put('/api/admin/email-settings', requireAdmin, (req, res) => {
    const current = getPortalConfig();
    const nextConfig = {
      ...current,
      requireStampEmailOtp: Boolean(req.body?.requireStampEmailOtp),
    };
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'portal_config',
      JSON.stringify(nextConfig),
    );
    res.json({
      config: nextConfig,
      emailOtpRequired: Boolean(nextConfig.requireStampEmailOtp) && hasAnyConfiguredEmailSender(db),
    });
  });

  // Mount Vite middleware in development or serve built dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
