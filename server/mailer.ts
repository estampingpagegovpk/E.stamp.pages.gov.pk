import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';

export interface SafeEmailSender {
  id: string;
  label: string;
  email: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  dailyLimit: number;
  sentToday: number;
  totalSent: number;
  lastSentDate: string;
  lastError: string;
  lastUsedAt: string;
  enabled: boolean;
  createdAt: string;
}

export interface SafeEmailLog {
  id: string;
  templateType: string;
  toEmail: string;
  fromEmail: string;
  subject: string;
  status: 'sent' | 'failed';
  errorMessage: string;
  createdAt: string;
}

export interface PortalMailConfig {
  portalName: string;
  helpline: string;
  contactEmail: string;
  requireStampEmailOtp?: boolean;
}

export function initMailerTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_senders (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      email TEXT UNIQUE NOT NULL,
      smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
      smtp_port INTEGER NOT NULL DEFAULT 465,
      smtp_user TEXT NOT NULL,
      app_password_enc TEXT NOT NULL,
      daily_limit INTEGER NOT NULL DEFAULT 450,
      sent_today INTEGER NOT NULL DEFAULT 0,
      total_sent INTEGER NOT NULL DEFAULT 0,
      last_sent_date TEXT NOT NULL DEFAULT '',
      last_error TEXT NOT NULL DEFAULT '',
      last_used_at TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      template_type TEXT NOT NULL,
      to_email TEXT NOT NULL,
      from_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      status TEXT NOT NULL,
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_otps (
      id TEXT PRIMARY KEY,
      vendor_uid TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

function getTodayPktDate(): string {
  return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getMailerKey(db: DatabaseSync): Buffer {
  const envRaw = process.env.EMAIL_ENCRYPTION_KEY || process.env.SESSION_SECRET || '';
  if (envRaw.trim().length >= 8) {
    return crypto.createHash('sha256').update(envRaw.trim()).digest();
  }
  const row = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get('mailer_wrap_key') as { value: string } | undefined;
  if (row?.value) {
    return crypto.createHash('sha256').update(row.value).digest();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
    'mailer_wrap_key',
    generated,
  );
  return crypto.createHash('sha256').update(generated).digest();
}

function encryptSecret(plain: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSecret(encoded: string, key: Buffer): string {
  const parts = encoded.split('.');
  if (parts.length !== 3) {
    throw new Error('Stored sender credential is invalid.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function validateSmtpHost(rawHost: string): string {
  const host = String(rawHost || 'smtp.gmail.com').trim().toLowerCase();
  if (!host || host.length > 120) {
    throw new Error('Invalid SMTP host.');
  }
  // Block loopback, private, and link-local addresses
  if (
    host === 'localhost' ||
    host === '::1' ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)
  ) {
    throw new Error('SMTP host must be a valid public mail server domain (e.g. smtp.gmail.com).');
  }
  return host;
}

export function syncDailyCounters(db: DatabaseSync) {
  const today = getTodayPktDate();
  db.prepare(
    `UPDATE email_senders SET sent_today = 0, last_sent_date = ? WHERE last_sent_date != ?`,
  ).run(today, today);
}

export function listSafeSenders(db: DatabaseSync): SafeEmailSender[] {
  syncDailyCounters(db);
  const rows = db
    .prepare('SELECT * FROM email_senders ORDER BY created_at ASC')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    label: String(r.label || ''),
    email: String(r.email),
    smtpHost: String(r.smtp_host || 'smtp.gmail.com'),
    smtpPort: Number(r.smtp_port) || 465,
    smtpUser: String(r.smtp_user || r.email),
    dailyLimit: Number(r.daily_limit) || 450,
    sentToday: Number(r.sent_today) || 0,
    totalSent: Number(r.total_sent) || 0,
    lastSentDate: String(r.last_sent_date || ''),
    lastError: String(r.last_error || ''),
    lastUsedAt: String(r.last_used_at || ''),
    enabled: Number(r.enabled) === 1,
    createdAt: String(r.created_at),
  }));
}

export function listEmailLogs(db: DatabaseSync, limit = 60): SafeEmailLog[] {
  const rows = db
    .prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    templateType: String(r.template_type),
    toEmail: String(r.to_email),
    fromEmail: String(r.from_email),
    subject: String(r.subject),
    status: String(r.status) === 'sent' ? 'sent' : 'failed',
    errorMessage: String(r.error_message || ''),
    createdAt: String(r.created_at),
  }));
}

export function countActiveEmailSenders(db: DatabaseSync): number {
  syncDailyCounters(db);
  const row = db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM email_senders WHERE enabled = 1 AND sent_today < daily_limit',
    )
    .get() as { cnt: number } | undefined;
  return Number(row?.cnt) || 0;
}

export function hasAnyConfiguredEmailSender(db: DatabaseSync): boolean {
  const row = db
    .prepare('SELECT COUNT(*) AS cnt FROM email_senders WHERE enabled = 1')
    .get() as { cnt: number } | undefined;
  return (Number(row?.cnt) || 0) > 0;
}

export function upsertEmailSender(
  db: DatabaseSync,
  input: {
    label: string;
    email: string;
    appPassword: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpUser?: string;
    dailyLimit?: number;
  },
): SafeEmailSender {
  const email = String(input.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    throw new Error('Enter a valid Gmail / Email address.');
  }

  const smtpHost = validateSmtpHost(input.smtpHost || 'smtp.gmail.com');
  const rawPort = Number(input.smtpPort) || 465;
  const smtpPort = [465, 587, 2525].includes(rawPort) ? rawPort : 465;
  const smtpUser = String(input.smtpUser || email).trim().slice(0, 120) || email;

  // Google App Passwords often come formatted as "abcd efgh ijkl mnop" — strip spaces when smtp.gmail.com
  const rawPass = String(input.appPassword || '').trim();
  const cleanPass =
    smtpHost === 'smtp.gmail.com' ? rawPass.replace(/\s+/g, '') : rawPass;
  if (cleanPass.length < 8 || cleanPass.length > 200) {
    throw new Error(
      'Enter a valid 16-character Google App Password (or SMTP password).',
    );
  }

  const dailyLimit = Math.max(10, Math.min(5000, Math.floor(Number(input.dailyLimit) || 450)));
  const existingCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM email_senders')
    .get() as { cnt: number };
  const label =
    String(input.label || '').trim().slice(0, 50) ||
    `Gmail #${(Number(existingCountRow?.cnt) || 0) + 1}`;

  const key = getMailerKey(db);
  const encrypted = encryptSecret(cleanPass, key);
  const now = new Date().toISOString();
  const today = getTodayPktDate();

  const existing = db
    .prepare('SELECT id FROM email_senders WHERE LOWER(email) = ?')
    .get(email) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE email_senders
       SET label = ?, smtp_host = ?, smtp_port = ?, smtp_user = ?, app_password_enc = ?,
           daily_limit = ?, last_error = '', enabled = 1
       WHERE id = ?`,
    ).run(label, smtpHost, smtpPort, smtpUser, encrypted, dailyLimit, existing.id);
    return listSafeSenders(db).find((s) => s.id === existing.id)!;
  }

  const id = `snd_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO email_senders (
      id, label, email, smtp_host, smtp_port, smtp_user, app_password_enc,
      daily_limit, sent_today, total_sent, last_sent_date, last_error, last_used_at, enabled, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, '', '', 1, ?)`,
  ).run(
    id,
    label,
    email,
    smtpHost,
    smtpPort,
    smtpUser,
    encrypted,
    dailyLimit,
    today,
    now,
  );
  return listSafeSenders(db).find((s) => s.id === id)!;
}

function escHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapEmailHtml(
  cfg: PortalMailConfig,
  heading: string,
  badgeText: string,
  badgeColor: string,
  bodyHtml: string,
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f5f0e6;font-family:Arial,Helvetica,sans-serif;color:#222;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #d8d8d8;border-radius:6px;overflow:hidden;">
    <div style="background:#1a7a3a;color:#ffffff;padding:18px 24px;">
      <div style="font-size:22px;font-weight:800;letter-spacing:-0.3px;">${escHtml(cfg.portalName)}</div>
      <div style="font-size:11px;opacity:0.9;text-transform:uppercase;margin-top:3px;">Private Vendor ID Portal — Automated Notification</div>
    </div>
    <div style="padding:22px 24px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:4px;background:${escHtml(badgeColor)};color:#ffffff;font-size:11px;font-weight:700;text-transform:uppercase;margin-bottom:10px;">
        ${escHtml(badgeText)}
      </div>
      <h2 style="margin:4px 0 14px;font-size:18px;color:#111;">${escHtml(heading)}</h2>
      ${bodyHtml}
    </div>
    <div style="background:#f3f3f3;border-top:1px solid #e2e2e2;padding:14px 24px;font-size:11px;color:#666;line-height:1.5;">
      <div><strong>Helpline:</strong> ${escHtml(cfg.helpline)}</div>
      <div><strong>Support Email:</strong> ${escHtml(cfg.contactEmail)}</div>
    </div>
  </div>
</body>
</html>`;
}

function buildRowsTable(rows: Array<[string, string]>): string {
  const trs = rows
    .map(
      ([k, v]) =>
        `<tr>
          <td style="padding:7px 10px;border-bottom:1px solid #eee;font-weight:700;color:#555;width:165px;font-size:12px;">${escHtml(k)}</td>
          <td style="padding:7px 10px;border-bottom:1px solid #eee;color:#111;font-size:12px;">${escHtml(v)}</td>
        </tr>`,
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse;border:1px solid #e5e5e5;margin:14px 0;">${trs}</table>`;
}

export interface SendMailResult {
  sent: boolean;
  skipped?: boolean;
  fromEmail?: string;
  senderLabel?: string;
  error?: string;
}

export async function sendRotatedEmail(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  params: {
    templateType: string;
    toEmail: string;
    subject: string;
    html: string;
    text: string;
    specificSenderId?: string;
  },
): Promise<SendMailResult> {
  const toEmail = String(params.toEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    return { sent: false, skipped: true, error: 'Recipient email is missing or invalid.' };
  }

  syncDailyCounters(db);
  const today = getTodayPktDate();
  const key = getMailerKey(db);

  const senders = params.specificSenderId
    ? (db
        .prepare('SELECT * FROM email_senders WHERE id = ?')
        .all(params.specificSenderId) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT * FROM email_senders
           WHERE enabled = 1 AND sent_today < daily_limit
           ORDER BY last_used_at ASC, created_at ASC`,
        )
        .all() as Record<string, unknown>[]);

  if (senders.length === 0) {
    return {
      sent: false,
      skipped: true,
      error: 'No active Gmail / SMTP senders with remaining daily quota.',
    };
  }

  let lastErrMsg = 'Failed to send email.';

  for (const s of senders) {
    const senderId = String(s.id);
    const senderEmail = String(s.email);
    const senderLabel = String(s.label || senderEmail);
    const smtpHost = String(s.smtp_host || 'smtp.gmail.com');
    const smtpPort = Number(s.smtp_port) || 465;
    const smtpUser = String(s.smtp_user || senderEmail);
    const nowIso = new Date().toISOString();

    try {
      const password = decryptSecret(String(s.app_password_enc), key);
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: password,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      await transporter.sendMail({
        from: `"${cfg.portalName}" <${senderEmail}>`,
        to: toEmail,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      db.prepare(
        `UPDATE email_senders
         SET sent_today = sent_today + 1, total_sent = total_sent + 1,
             last_sent_date = ?, last_used_at = ?, last_error = ''
         WHERE id = ?`,
      ).run(today, nowIso, senderId);

      db.prepare(
        `INSERT INTO email_logs (id, template_type, to_email, from_email, subject, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, 'sent', '', ?)`,
      ).run(
        `log_${crypto.randomBytes(6).toString('hex')}`,
        params.templateType,
        toEmail,
        senderEmail,
        params.subject.slice(0, 160),
        nowIso,
      );

      return { sent: true, fromEmail: senderEmail, senderLabel };
    } catch (err) {
      lastErrMsg = err instanceof Error ? err.message : 'SMTP delivery error';
      db.prepare(
        `UPDATE email_senders SET last_error = ?, last_used_at = ? WHERE id = ?`,
      ).run(lastErrMsg.slice(0, 240), nowIso, senderId);

      db.prepare(
        `INSERT INTO email_logs (id, template_type, to_email, from_email, subject, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, 'failed', ?, ?)`,
      ).run(
        `log_${crypto.randomBytes(6).toString('hex')}`,
        params.templateType,
        toEmail,
        senderEmail,
        params.subject.slice(0, 160),
        lastErrMsg.slice(0, 240),
        nowIso,
      );
    }
  }

  return { sent: false, error: lastErrMsg };
}

/* -------------------- Built-in Email Templates -------------------- */

export async function notifyApplicationSubmitted(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: { name: string; email: string; cnic: string; vendorCode: string; officeLocation: string },
) {
  const table = buildRowsTable([
    ['Applicant Name', data.name],
    ['CNIC Number', data.cnic],
    ['Provisional Vendor ID', data.vendorCode],
    ['Office Location', data.officeLocation],
    ['Current Status', 'Pending Admin Verification'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Private Vendor ID Application Received',
    'Application Submitted',
    '#b45309',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, your Private Vendor ID application and verification photos have been received. You will receive an email once the Administrator reviews and approves your ID.</p>${table}`,
  );
  const text = `${cfg.portalName} - Application Received\nName: ${data.name}\nCNIC: ${data.cnic}\nProvisional ID: ${data.vendorCode}\nStatus: Pending Admin Approval`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'application_submitted',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Private ID Application Received (${data.vendorCode})`,
    html,
    text,
  });
}

export async function notifyVendorApproved(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: { name: string; email: string; cnic: string; vendorCode: string; officeLocation: string; adminNote?: string },
) {
  const table = buildRowsTable([
    ['Vendor Name', data.name],
    ['CNIC Number', data.cnic],
    ['Assigned Vendor Code', data.vendorCode],
    ['Office Location', data.officeLocation],
    ['Account Status', 'ACTIVE — Ready for Sign In'],
    ...(data.adminNote ? [['Admin Note', data.adminNote] as [string, string]] : []),
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Your Private Vendor ID Is Approved!',
    'ID Approved',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Congratulations <strong>${escHtml(data.name)}</strong>, your Private Vendor ID has been verified and approved by the Administrator. You can now sign in with your CNIC and password to generate Challan 32-A and issue e-Stamps.</p>${table}`,
  );
  const text = `${cfg.portalName} - Private Vendor ID Approved\nName: ${data.name}\nVendor Code: ${data.vendorCode}\nStatus: ACTIVE`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'vendor_approved',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Private Vendor ID Approved (${data.vendorCode})`,
    html,
    text,
  });
}

export async function notifyVendorRejected(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: { name: string; email: string; cnic: string; reason: string },
) {
  const table = buildRowsTable([
    ['Applicant Name', data.name],
    ['CNIC Number', data.cnic],
    ['Application Status', 'Not Approved'],
    ['Reason / Note', data.reason || 'Documents did not meet verification requirements'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Private Vendor ID Application Update',
    'Not Approved',
    '#b91c1c',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, your Private Vendor ID application was not approved at this time. You may correct your details/photos and re-apply from the portal.</p>${table}`,
  );
  const text = `${cfg.portalName} - Application Not Approved\nReason: ${data.reason}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'vendor_rejected',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Private ID Application Not Approved`,
    html,
    text,
  });
}

export async function notifyChallanApproved(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    vendorName: string;
    vendorEmail: string;
    vendorCode: string;
    challanId: string;
    totalAmount: number;
    paymentMethod: string;
    transactionId: string;
    qty100: number;
    qty200: number;
    qty300: number;
    newStock100: number;
    newStock200: number;
    newStock300: number;
  },
) {
  const table = buildRowsTable([
    ['Challan ID', data.challanId],
    ['Vendor ID', `${data.vendorName} (${data.vendorCode})`],
    ['Payment & TID', `${data.paymentMethod} — ${data.transactionId}`],
    ['Approved Amount', `Rs ${data.totalAmount.toLocaleString()}/-`],
    ['Stock Added', `Rs 100 × ${data.qty100} | Rs 200 × ${data.qty200} | Rs 300 × ${data.qty300}`],
    [
      'Updated Balance',
      `Rs 100: ${data.newStock100} | Rs 200: ${data.newStock200} | Rs 300: ${data.newStock300}`,
    ],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Payment Verified & Challan 32-A Approved',
    'Challan Approved',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Your Challan 32-A payment has been verified and approved by the Administrator. Your requested stamp stock has been credited to your Private Vendor ID.</p>${table}`,
  );
  const text = `${cfg.portalName} - Challan Approved (${data.challanId})\nPaid: Rs ${data.totalAmount}/-\nAdded: 100x${data.qty100}, 200x${data.qty200}, 300x${data.qty300}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'challan_approved',
    toEmail: data.vendorEmail,
    subject: `[${cfg.portalName}] Challan Approved & Stock Added (${data.challanId})`,
    html,
    text,
  });
}

export async function notifyChallanRejected(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    vendorName: string;
    vendorEmail: string;
    challanId: string;
    totalAmount: number;
    reason: string;
  },
) {
  const table = buildRowsTable([
    ['Challan ID', data.challanId],
    ['Vendor Name', data.vendorName],
    ['Payable Amount', `Rs ${data.totalAmount.toLocaleString()}/-`],
    ['Status', 'Rejected'],
    ['Reason', data.reason],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Challan 32-A Payment Rejected',
    'Challan Rejected',
    '#b91c1c',
    `<p style="font-size:13px;line-height:1.6;">Your Challan 32-A request could not be approved. Please check the reason below and submit a new challan with a clear payment slip or valid Transaction ID.</p>${table}`,
  );
  const text = `${cfg.portalName} - Challan Rejected (${data.challanId})\nReason: ${data.reason}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'challan_rejected',
    toEmail: data.vendorEmail,
    subject: `[${cfg.portalName}] Challan Rejected (${data.challanId})`,
    html,
    text,
  });
}

export async function notifyStampIssued(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    toEmail: string;
    vendorCode: string;
    stampId: string;
    serialNo: number;
    amount: number;
    applicantName: string;
    applicantCnic: string;
    issueDateDisplay: string;
    validityDateDisplay: string;
    reason: string;
    verifyUrl: string;
  },
) {
  const padded = `#${String(data.serialNo).padStart(4, '0')}`;
  const table = buildRowsTable([
    ['Register Serial', padded],
    ['Stamp PID', data.stampId],
    ['Denomination', `Rs ${data.amount}/-`],
    ['Applicant', `${data.applicantName} [${data.applicantCnic}]`],
    ['Issue Date (PKT)', data.issueDateDisplay],
    ['Validity Date', data.validityDateDisplay],
    ['Reason', data.reason],
    ['Issued By', data.vendorCode],
  ]);
  const html = wrapEmailHtml(
    cfg,
    `E-Stamp Issued (${padded})`,
    'Stamp Issued',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">An E-Stamp has been successfully issued and logged on the portal register.</p>${table}<p style="font-size:12px;">Online Verification Link: <a href="${escHtml(data.verifyUrl)}" style="color:#1a7a3a;font-weight:700;">${escHtml(data.verifyUrl)}</a></p>`,
  );
  const text = `${cfg.portalName} - Stamp Issued ${padded}\nPID: ${data.stampId}\nAmount: Rs ${data.amount}/-\nApplicant: ${data.applicantName} [${data.applicantCnic}]\nVerify: ${data.verifyUrl}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'stamp_issued',
    toEmail: data.toEmail,
    subject: `[${cfg.portalName}] E-Stamp Issued ${padded} (${data.stampId})`,
    html,
    text,
  });
}

/* -------------------- Stamp Issuance 6-Digit Email OTP -------------------- */

function hashOtpCode(db: DatabaseSync, vendorUid: string, code: string): string {
  const key = getMailerKey(db);
  return crypto
    .createHmac('sha256', key)
    .update(`otp:${vendorUid}:${code}`)
    .digest('hex');
}

export async function createAndSendStampOtp(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    vendorUid: string;
    vendorName: string;
    vendorCode: string;
    vendorEmail: string;
    amount: number;
    applicantName: string;
    applicantCnic: string;
  },
): Promise<{ ok: boolean; fromEmail?: string; error?: string }> {
  if (!data.vendorEmail) {
    return {
      ok: false,
      error: 'No Gmail address is saved on your Vendor profile. Please add your Gmail in Profile & Password first.',
    };
  }

  // Cooldown: prevent accidental rapid re-sends within 25 seconds
  const recent = db
    .prepare(
      `SELECT created_at FROM email_otps WHERE vendor_uid = ? AND purpose = 'stamp_issue' ORDER BY created_at DESC LIMIT 1`,
    )
    .get(data.vendorUid) as { created_at: string } | undefined;
  if (recent?.created_at) {
    const elapsedMs = Date.now() - new Date(recent.created_at).getTime();
    if (!Number.isNaN(elapsedMs) && elapsedMs < 25_000) {
      const waitSec = Math.ceil((25_000 - elapsedMs) / 1000);
      return { ok: false, error: `Please wait ${waitSec} seconds before requesting a new OTP code.` };
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const id = `otp_${crypto.randomBytes(8).toString('hex')}`;
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const nowIso = new Date().toISOString();
  const codeHash = hashOtpCode(db, data.vendorUid, code);

  // Mark older unused OTPs as used
  db.prepare(
    `UPDATE email_otps SET used = 1 WHERE vendor_uid = ? AND purpose = 'stamp_issue' AND used = 0`,
  ).run(data.vendorUid);

  db.prepare(
    `INSERT INTO email_otps (id, vendor_uid, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, 'stamp_issue', ?, ?, 0, 0, ?)`,
  ).run(id, data.vendorUid, codeHash, expiresAt, nowIso);

  const table = buildRowsTable([
    ['Vendor ID', `${data.vendorName} (${data.vendorCode})`],
    ['Stamp Denomination', `Rs ${data.amount}/-`],
    ['Applicant Name', data.applicantName || 'Pending'],
    ['Applicant CNIC', data.applicantCnic || 'Pending'],
    ['Code Validity', '10 Minutes'],
  ]);

  const html = wrapEmailHtml(
    cfg,
    'Stamp Issuance Verification Code (OTP)',
    'One-Time Code',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Use this 6-digit verification code on the portal to unlock and issue your e-Stamp:</p>
     <div style="margin:16px 0;padding:14px;background:#eef7f0;border:2px dashed #1a7a3a;border-radius:6px;text-align:center;">
       <span style="font-family:monospace;font-size:32px;font-weight:900;letter-spacing:8px;color:#14612e;">${escHtml(code)}</span>
     </div>
     ${table}
     <p style="font-size:11px;color:#777;">Do not share this code with anyone. If you did not request this stamp, change your portal password immediately.</p>`,
  );

  const text = `${cfg.portalName} Verification Code (OTP): ${code}\nValid for 10 minutes.\nVendor: ${data.vendorCode}\nDenomination: Rs ${data.amount}/-\nApplicant: ${data.applicantName} [${data.applicantCnic}]`;

  const result = await sendRotatedEmail(db, cfg, {
    templateType: 'stamp_otp',
    toEmail: data.vendorEmail,
    subject: `[${cfg.portalName}] Your Stamp OTP Code: ${code}`,
    html,
    text,
  });

  if (!result.sent) {
    db.prepare('DELETE FROM email_otps WHERE id = ?').run(id);
    return {
      ok: false,
      error: result.error || 'Could not deliver OTP email. Check Admin Gmail Sender settings.',
    };
  }

  return { ok: true, fromEmail: result.fromEmail };
}

export function verifyAndConsumeStampOtp(
  db: DatabaseSync,
  vendorUid: string,
  rawCode: string,
): { ok: boolean; error?: string } {
  const cleanCode = String(rawCode || '').replace(/\D/g, '').trim();
  if (cleanCode.length !== 6) {
    return { ok: false, error: 'Enter the 6-digit OTP code sent to your Gmail.' };
  }

  const row = db
    .prepare(
      `SELECT * FROM email_otps
       WHERE vendor_uid = ? AND purpose = 'stamp_issue' AND used = 0
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(vendorUid) as Record<string, unknown> | undefined;

  if (!row) {
    return { ok: false, error: 'No active OTP found. Please click "Send Code to Gmail" first.' };
  }

  const otpId = String(row.id);
  const expiresAt = Number(row.expires_at) || 0;
  const attempts = Number(row.attempts) || 0;

  if (Date.now() > expiresAt) {
    db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(otpId);
    return { ok: false, error: 'Your OTP code has expired. Please request a new code.' };
  }
  if (attempts >= 5) {
    db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(otpId);
    return { ok: false, error: 'Too many invalid OTP attempts. Please request a new code.' };
  }

  const expectedHash = String(row.code_hash);
  const actualHash = hashOtpCode(db, vendorUid, cleanCode);
  const a = Buffer.from(actualHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?').run(otpId);
    return { ok: false, error: 'Incorrect OTP code. Please check your Gmail and try again.' };
  }

  db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(otpId);
  return { ok: true };
}

export async function sendTestSenderEmail(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    senderId: string;
    senderLabel: string;
    senderEmail: string;
    toEmail: string;
    timeDisplay: string;
  },
) {
  const table = buildRowsTable([
    ['Sender Label', data.senderLabel],
    ['Sender Gmail / Email', data.senderEmail],
    ['Time (PKT)', data.timeDisplay],
    ['Status', 'Verified & Active in Rotation Pool'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Gmail Rotation Test Successful',
    'Test Verified',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">This test email confirms your Gmail sender account is connected properly and ready to send automated portal alerts and OTP codes.</p>${table}`,
  );
  const text = `${cfg.portalName} Test OK\nLabel: ${data.senderLabel}\nFrom: ${data.senderEmail}\nTime: ${data.timeDisplay}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'test_email',
    toEmail: data.toEmail,
    specificSenderId: data.senderId,
    subject: `[${cfg.portalName}] Gmail Rotation Test OK (${data.senderLabel})`,
    html,
    text,
  });
}

export async function notifyVendorWarning(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    name: string;
    email: string;
    cnic: string;
    vendorCode: string;
    title: string;
    message: string;
    timeDisplay: string;
  },
) {
  const safeTitle = data.title.trim() || 'Official Warning Notice';
  const verbatimHtml = escHtml(data.message).replace(/\r?\n/g, '<br>');
  const table = buildRowsTable([
    ['Vendor Name', data.name],
    ['Vendor Code', data.vendorCode],
    ['CNIC Number', data.cnic],
    ['Issued At (PKT)', data.timeDisplay],
  ]);
  const html = wrapEmailHtml(
    cfg,
    safeTitle,
    'Official Warning',
    '#b91c1c',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, please read the following official warning from the Portal Administrator:</p>
     <div style="margin:14px 0;padding:14px 16px;background:#fef2f2;border:1px solid #fca5a5;border-left:4px solid #b91c1c;border-radius:4px;font-size:14px;line-height:1.65;color:#7f1d1d;white-space:pre-wrap;word-break:break-word;">${verbatimHtml}</div>
     ${table}`,
  );
  const text = `${cfg.portalName} — ${safeTitle}\nVendor: ${data.name} (${data.vendorCode}) [${data.cnic}]\nIssued At: ${data.timeDisplay}\n\n${data.message}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'vendor_warning',
    toEmail: data.email,
    subject: `[${cfg.portalName}] ${safeTitle} (${data.vendorCode})`,
    html,
    text,
  });
}

export async function notifyVendorDeleted(
  db: DatabaseSync,
  cfg: PortalMailConfig,
  data: {
    name: string;
    email: string;
    cnic: string;
    vendorCode: string;
    reason: string;
    timeDisplay: string;
  },
) {
  const verbatimReason = data.reason.trim()
    ? `<div style="margin:14px 0;padding:12px 14px;background:#fef2f2;border:1px solid #fca5a5;border-radius:4px;font-size:13px;line-height:1.6;color:#7f1d1d;white-space:pre-wrap;">${escHtml(data.reason)}</div>`
    : '';
  const table = buildRowsTable([
    ['Vendor Name', data.name],
    ['Deleted Vendor Code', data.vendorCode],
    ['CNIC Number', data.cnic],
    ['Action Date (PKT)', data.timeDisplay],
    ['Account Status', 'Deleted / Removed by Administrator'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Private Vendor ID Deleted',
    'Account Removed',
    '#991b1b',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, your Private Vendor ID has been permanently deleted from the portal by the Administrator.</p>${verbatimReason}${table}`,
  );
  const text = `${cfg.portalName} — Private Vendor ID Deleted\nVendor: ${data.name} (${data.vendorCode}) [${data.cnic}]\nDate: ${data.timeDisplay}${data.reason.trim() ? `\n\n${data.reason.trim()}` : ''}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'vendor_deleted',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Private Vendor ID Deleted (${data.vendorCode})`,
    html,
    text,
  });
}


