import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { DbExecutor } from './db.ts';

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

function getTodayPktDate(): string {
  return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function getMailerKey(db: DbExecutor): Promise<Buffer> {
  const envRaw = process.env.EMAIL_ENCRYPTION_KEY || process.env.SESSION_SECRET || '';
  if (envRaw.trim().length >= 8) {
    return crypto.createHash('sha256').update(envRaw.trim()).digest();
  }
  const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
    'mailer_wrap_key',
  ]);
  if (row?.value) {
    return crypto.createHash('sha256').update(row.value).digest();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await db.execute(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING',
    ['mailer_wrap_key', generated],
  );
  const reread = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
    'mailer_wrap_key',
  ]);
  return crypto.createHash('sha256').update(reread?.value || generated).digest();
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

export async function syncDailyCounters(db: DbExecutor): Promise<void> {
  const today = getTodayPktDate();
  await db.execute(
    `UPDATE email_senders SET sent_today = 0, last_sent_date = ? WHERE last_sent_date != ?`,
    [today, today],
  );
}

export async function listSafeSenders(db: DbExecutor): Promise<SafeEmailSender[]> {
  await syncDailyCounters(db);
  const rows = await db.queryAll<Record<string, unknown>>(
    'SELECT * FROM email_senders ORDER BY created_at ASC',
  );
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

export async function listEmailLogs(db: DbExecutor, limit = 25, offset = 0): Promise<SafeEmailLog[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 25));
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  const rows = await db.queryAll<Record<string, unknown>>(
    'SELECT * FROM email_logs ORDER BY created_at DESC LIMIT ? OFFSET ?',
    [safeLimit, safeOffset],
  );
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

export async function listEmailLogsPaged(
  db: DbExecutor,
  opts: { limit?: number; offset?: number; q?: string; status?: string } = {},
): Promise<{ logs: SafeEmailLog[]; total: number; hasMore: boolean; nextOffset: number }> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(opts.limit ?? 25) || 25));
  const safeOffset = Math.max(0, Math.floor(opts.offset ?? 0) || 0);
  const where: string[] = [];
  const params: unknown[] = [];

  const status = String(opts.status || '').trim().toLowerCase();
  if (status === 'sent' || status === 'failed') {
    where.push('status = ?');
    params.push(status);
  }
  const q = String(opts.q || '').trim().toLowerCase();
  if (q) {
    const like = `%${q}%`;
    where.push(
      '(LOWER(to_email) LIKE ? OR LOWER(from_email) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(template_type) LIKE ?)',
    );
    params.push(like, like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const countRow = await db.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) AS cnt FROM email_logs ${whereSql}`,
    params,
  );
  const total = Number(countRow?.cnt) || 0;
  const rows = await db.queryAll<Record<string, unknown>>(
    `SELECT * FROM email_logs ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, safeOffset],
  );
  const logs: SafeEmailLog[] = rows.map((r) => ({
    id: String(r.id),
    templateType: String(r.template_type),
    toEmail: String(r.to_email),
    fromEmail: String(r.from_email),
    subject: String(r.subject),
    status: String(r.status) === 'sent' ? 'sent' : 'failed',
    errorMessage: String(r.error_message || ''),
    createdAt: String(r.created_at),
  }));
  const nextOffset = safeOffset + logs.length;
  return { logs, total, hasMore: nextOffset < total, nextOffset };
}

export async function countActiveEmailSenders(db: DbExecutor): Promise<number> {
  await syncDailyCounters(db);
  const row = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM email_senders WHERE enabled = 1 AND sent_today < daily_limit',
  );
  return Number(row?.cnt) || 0;
}

export async function hasAnyConfiguredEmailSender(db: DbExecutor): Promise<boolean> {
  const row = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM email_senders WHERE enabled = 1',
  );
  return (Number(row?.cnt) || 0) > 0;
}

export async function upsertEmailSender(
  db: DbExecutor,
  input: {
    label: string;
    email: string;
    appPassword: string;
    smtpHost?: string;
    smtpPort?: number;
    smtpUser?: string;
    dailyLimit?: number;
  },
): Promise<SafeEmailSender> {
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
  const cleanPass = smtpHost === 'smtp.gmail.com' ? rawPass.replace(/\s+/g, '') : rawPass;
  if (cleanPass.length < 8 || cleanPass.length > 200) {
    throw new Error('Enter a valid 16-character Google App Password (or SMTP password).');
  }

  const dailyLimit = Math.max(10, Math.min(5000, Math.floor(Number(input.dailyLimit) || 450)));
  const existingCountRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM email_senders',
  );
  const label =
    String(input.label || '').trim().slice(0, 50) ||
    `Gmail #${(Number(existingCountRow?.cnt) || 0) + 1}`;

  const key = await getMailerKey(db);
  const encrypted = encryptSecret(cleanPass, key);
  const now = new Date().toISOString();
  const today = getTodayPktDate();

  const existing = await db.queryOne<{ id: string }>(
    'SELECT id FROM email_senders WHERE LOWER(email) = ?',
    [email],
  );

  if (existing) {
    await db.execute(
      `UPDATE email_senders
       SET label = ?, smtp_host = ?, smtp_port = ?, smtp_user = ?, app_password_enc = ?,
           daily_limit = ?, last_error = '', enabled = 1
       WHERE id = ?`,
      [label, smtpHost, smtpPort, smtpUser, encrypted, dailyLimit, existing.id],
    );
    const list = await listSafeSenders(db);
    return list.find((s) => s.id === existing.id)!;
  }

  const id = `snd_${crypto.randomBytes(6).toString('hex')}`;
  await db.execute(
    `INSERT INTO email_senders (
      id, label, email, smtp_host, smtp_port, smtp_user, app_password_enc,
      daily_limit, sent_today, total_sent, last_sent_date, last_error, last_used_at, enabled, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, '', '', 1, ?)`,
    [id, label, email, smtpHost, smtpPort, smtpUser, encrypted, dailyLimit, today, now],
  );
  const list = await listSafeSenders(db);
  return list.find((s) => s.id === id)!;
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
<body style="margin:0;padding:24px 12px;background:#f4f3ef;font-family:Arial,Helvetica,sans-serif;color:#1c221e;">
  <table role="presentation" style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #cfd4d0;border-collapse:collapse;">
    <tr>
      <td style="background:#166534;height:5px;padding:0;font-size:0;line-height:0;">&nbsp;</td>
    </tr>
    <tr>
      <td style="padding:18px 26px;border-bottom:1px solid #d9ddda;background:#ffffff;">
        <div style="font-family:Georgia,'Times New Roman',serif;font-size:21px;font-weight:700;color:#14532d;line-height:1.2;">${escHtml(cfg.portalName)}</div>
        <div style="font-size:11px;color:#525e57;margin-top:4px;">Official Stamp Vendor Portal — Automated Notice</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 26px;">
        <div style="font-size:10.5px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${escHtml(badgeColor)};margin-bottom:6px;">
          ${escHtml(badgeText)}
        </div>
        <h2 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:18px;font-weight:700;color:#141b17;line-height:1.35;">${escHtml(heading)}</h2>
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="background:#f7f7f6;border-top:1px solid #dfe2df;padding:14px 26px;font-size:11px;color:#525e57;line-height:1.6;">
        <div><strong style="color:#222;">Helpline:</strong> ${escHtml(cfg.helpline)}</div>
        <div><strong style="color:#222;">Support Email:</strong> ${escHtml(cfg.contactEmail)}</div>
        <div style="margin-top:6px;color:#737b76;font-size:10.5px;">This is a system-generated email from ${escHtml(cfg.portalName)}. Please do not reply directly to this message.</div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildRowsTable(rows: Array<[string, string]>): string {
  const trs = rows
    .map(
      ([k, v]) =>
        `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e8e5;border-right:1px solid #e5e8e5;background:#f7f7f6;font-weight:700;color:#3d4741;width:165px;font-size:12px;">${escHtml(k)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e8e5;color:#141b17;font-size:12px;">${escHtml(v)}</td>
        </tr>`,
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse;border:1px solid #cfd4d0;margin:16px 0;">${trs}</table>`;
}

export interface SendMailResult {
  sent: boolean;
  skipped?: boolean;
  fromEmail?: string;
  senderLabel?: string;
  error?: string;
}

export async function sendRotatedEmail(
  db: DbExecutor,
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

  await syncDailyCounters(db);
  const today = getTodayPktDate();
  const key = await getMailerKey(db);

  const senders = params.specificSenderId
    ? await db.queryAll<Record<string, unknown>>(
        'SELECT * FROM email_senders WHERE id = ?',
        [params.specificSenderId],
      )
    : await db.queryAll<Record<string, unknown>>(
        `SELECT * FROM email_senders
         WHERE enabled = 1 AND sent_today < daily_limit
         ORDER BY last_used_at ASC, created_at ASC`,
      );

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

      await db.execute(
        `UPDATE email_senders
         SET sent_today = sent_today + 1, total_sent = total_sent + 1,
             last_sent_date = ?, last_used_at = ?, last_error = ''
         WHERE id = ?`,
        [today, nowIso, senderId],
      );

      await db.execute(
        `INSERT INTO email_logs (id, template_type, to_email, from_email, subject, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, 'sent', '', ?)`,
        [
          `log_${crypto.randomBytes(6).toString('hex')}`,
          params.templateType,
          toEmail,
          senderEmail,
          params.subject.slice(0, 160),
          nowIso,
        ],
      );

      return { sent: true, fromEmail: senderEmail, senderLabel };
    } catch (err) {
      lastErrMsg = err instanceof Error ? err.message : 'SMTP delivery error';
      await db.execute(`UPDATE email_senders SET last_error = ?, last_used_at = ? WHERE id = ?`, [
        lastErrMsg.slice(0, 240),
        nowIso,
        senderId,
      ]);

      await db.execute(
        `INSERT INTO email_logs (id, template_type, to_email, from_email, subject, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, 'failed', ?, ?)`,
        [
          `log_${crypto.randomBytes(6).toString('hex')}`,
          params.templateType,
          toEmail,
          senderEmail,
          params.subject.slice(0, 160),
          lastErrMsg.slice(0, 240),
          nowIso,
        ],
      );
    }
  }

  return { sent: false, error: lastErrMsg };
}

/* -------------------- Built-in Email Templates -------------------- */

export async function notifyApplicationSubmitted(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: { name: string; email: string; cnic: string; vendorCode: string; officeLocation: string },
) {
  const table = buildRowsTable([
    ['Applicant Name', data.name],
    ['CNIC Number', data.cnic],
    ['Provisional Vendor ID', data.vendorCode],
    ['Office Location', data.officeLocation],
    ['Current Status', 'Under Review'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Private Vendor ID Application Received',
    'Application Submitted',
    '#b45309',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, your Private Vendor ID application and verification photos have been received and are currently under review. You will receive an email once your application review is complete.</p>${table}`,
  );
  const text = `${cfg.portalName} - Application Received\nName: ${data.name}\nCNIC: ${data.cnic}\nProvisional ID: ${data.vendorCode}\nStatus: Under Review`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'application_submitted',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Private ID Application Received (${data.vendorCode})`,
    html,
    text,
  });
}

export async function notifyVendorApproved(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    name: string;
    email: string;
    cnic: string;
    vendorCode: string;
    officeLocation: string;
    adminNote?: string;
  },
) {
  const table = buildRowsTable([
    ['Vendor Name', data.name],
    ['CNIC Number', data.cnic],
    ['Assigned Vendor Code', data.vendorCode],
    ['Office Location', data.officeLocation],
    ['Account Status', 'ACTIVE — Ready for Sign In'],
    ...(data.adminNote ? [['Review Note', data.adminNote] as [string, string]] : []),
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Your Private Vendor ID Is Approved!',
    'ID Approved',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Congratulations <strong>${escHtml(data.name)}</strong>, your Private Vendor ID has been verified and approved. You can now sign in with your CNIC and password to generate Challan 32-A and issue e-Stamps.</p>${table}`,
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
  db: DbExecutor,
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
  db: DbExecutor,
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
    `<p style="font-size:13px;line-height:1.6;">Your Challan 32-A payment has been verified and approved. Your requested stamp stock has been credited to your Private Vendor ID.</p>${table}`,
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
  db: DbExecutor,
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
  db: DbExecutor,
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

/* -------------------- Stamp & Profile 6-Digit Email OTP -------------------- */

async function hashOtpCode(
  db: DbExecutor,
  vendorUid: string,
  purpose: string,
  code: string,
): Promise<string> {
  const key = await getMailerKey(db);
  return crypto
    .createHmac('sha256', key)
    .update(`otp:${purpose}:${vendorUid}:${code}`)
    .digest('hex');
}

function stampOtpPurpose(targetEmail: string): string {
  const cleanEmail = String(targetEmail || '').trim().toLowerCase();
  const digest = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 16);
  return `stamp_issue:${digest}`;
}

export async function createAndSendStampOtp(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    vendorUid: string;
    vendorName: string;
    vendorCode: string;
    targetEmail: string;
    amount: number;
    applicantName: string;
    applicantCnic: string;
  },
): Promise<{ ok: boolean; error?: string }> {
  const cleanTargetEmail = String(data.targetEmail || '').trim().toLowerCase();
  if (!cleanTargetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTargetEmail)) {
    return {
      ok: false,
      error: 'Please enter a valid email address for OTP verification.',
    };
  }

  const purpose = stampOtpPurpose(cleanTargetEmail);

  // Cooldown: prevent accidental rapid re-sends within 25 seconds
  const recent = await db.queryOne<{ created_at: string }>(
    `SELECT created_at FROM email_otps WHERE vendor_uid = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1`,
    [data.vendorUid, purpose],
  );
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
  const codeHash = await hashOtpCode(db, data.vendorUid, purpose, code);

  // Mark older unused OTPs for this email as used
  await db.execute(
    `UPDATE email_otps SET used = 1 WHERE vendor_uid = ? AND purpose = ? AND used = 0`,
    [data.vendorUid, purpose],
  );

  await db.execute(
    `INSERT INTO email_otps (id, vendor_uid, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
    [id, data.vendorUid, purpose, codeHash, expiresAt, nowIso],
  );

  const table = buildRowsTable([
    ['Stamp Denomination', `Rs ${data.amount}/-`],
    ['Applicant Name', data.applicantName || 'Pending'],
    ['Applicant CNIC', data.applicantCnic || 'Pending'],
    ['Code Validity', '10 Minutes'],
  ]);

  const html = wrapEmailHtml(
    cfg,
    'E-Stamp Verification Code (OTP)',
    'One-Time Code',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Use this 6-digit one-time verification code to confirm issuance of the e-Stamp listed below:</p>
     <div style="margin:18px 0;padding:16px 20px;background:#f8faf8;border:1px solid #166534;border-top:3px solid #166534;text-align:center;">
       <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#4b5650;margin-bottom:6px;">One-Time Verification Code</div>
       <span style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:10px;color:#14532d;">${escHtml(code)}</span>
       <div style="font-size:11px;color:#66706a;margin-top:6px;">Valid for 10 minutes · Do not share</div>
     </div>
     ${table}
     <p style="font-size:11px;color:#777;">Do not share this code with anyone unless you are confirming this e-Stamp issuance. If you did not request this stamp, simply ignore this email.</p>`,
  );

  const text = `${cfg.portalName} E-Stamp Verification Code (OTP): ${code}\nValid for 10 minutes.\nDenomination: Rs ${data.amount}/-\nApplicant: ${data.applicantName} [${data.applicantCnic}]`;

  const result = await sendRotatedEmail(db, cfg, {
    templateType: 'stamp_otp',
    toEmail: cleanTargetEmail,
    subject: `[${cfg.portalName}] E-Stamp Verification OTP: ${code}`,
    html,
    text,
  });

  if (!result.sent) {
    await db.execute('DELETE FROM email_otps WHERE id = ?', [id]);
    return {
      ok: false,
      error: result.error || 'Could not deliver OTP email at the moment. Please try again later.',
    };
  }

  return { ok: true };
}

export async function createAndSendProfileOtp(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    vendorUid: string;
    vendorName: string;
    vendorCode: string;
    vendorEmail: string;
    hasPasswordChange: boolean;
  },
): Promise<{ ok: boolean; fromEmail?: string; error?: string }> {
  if (!data.vendorEmail) {
    return {
      ok: false,
      error: 'No registered Gmail address found on your Vendor ID.',
    };
  }

  const recent = await db.queryOne<{ created_at: string }>(
    `SELECT created_at FROM email_otps WHERE vendor_uid = ? AND purpose = 'profile_update' ORDER BY created_at DESC LIMIT 1`,
    [data.vendorUid],
  );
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
  const codeHash = await hashOtpCode(db, data.vendorUid, 'profile_update', code);

  await db.execute(
    `UPDATE email_otps SET used = 1 WHERE vendor_uid = ? AND purpose = 'profile_update' AND used = 0`,
    [data.vendorUid],
  );

  await db.execute(
    `INSERT INTO email_otps (id, vendor_uid, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, 'profile_update', ?, ?, 0, 0, ?)`,
    [id, data.vendorUid, codeHash, expiresAt, nowIso],
  );

  const actionLabel = data.hasPasswordChange
    ? 'Profile & Password Update'
    : 'Profile Details Update';

  const table = buildRowsTable([
    ['Vendor ID', `${data.vendorName} (${data.vendorCode})`],
    ['Requested Action', actionLabel],
    ['Registered Gmail', data.vendorEmail],
    ['Code Validity', '10 Minutes'],
  ]);

  const html = wrapEmailHtml(
    cfg,
    'Profile & Password Update Code (OTP)',
    'Security OTP',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Use this 6-digit verification code on the portal to confirm changes to your profile or password:</p>
     <div style="margin:18px 0;padding:16px 20px;background:#f8faf8;border:1px solid #166534;border-top:3px solid #166534;text-align:center;">
       <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#4b5650;margin-bottom:6px;">One-Time Security Code</div>
       <span style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:10px;color:#14532d;">${escHtml(code)}</span>
       <div style="font-size:11px;color:#66706a;margin-top:6px;">Valid for 10 minutes · Do not share</div>
     </div>
     ${table}
     <p style="font-size:11px;color:#777;">If you did not request a profile or password update, ignore this email and secure your account.</p>`,
  );

  const text = `${cfg.portalName} Profile / Password Update OTP: ${code}\nValid for 10 minutes.\nVendor: ${data.vendorCode}\nAction: ${actionLabel}`;

  const result = await sendRotatedEmail(db, cfg, {
    templateType: 'profile_otp',
    toEmail: data.vendorEmail,
    subject: `[${cfg.portalName}] Profile & Password Update OTP: ${code}`,
    html,
    text,
  });

  if (!result.sent) {
    await db.execute('DELETE FROM email_otps WHERE id = ?', [id]);
    return {
      ok: false,
      error: result.error || 'Could not deliver OTP email at the moment. Please try again later.',
    };
  }

  return { ok: true, fromEmail: result.fromEmail };
}

export async function createAndSendPasswordResetOtp(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    vendorUid: string;
    vendorName: string;
    vendorCode: string;
    vendorEmail: string;
  },
): Promise<{ ok: boolean; fromEmail?: string; error?: string }> {
  if (!data.vendorEmail) {
    return {
      ok: false,
      error: 'No registered Gmail address found on your Vendor ID.',
    };
  }

  const recent = await db.queryOne<{ created_at: string }>(
    `SELECT created_at FROM email_otps WHERE vendor_uid = ? AND purpose = 'password_reset' ORDER BY created_at DESC LIMIT 1`,
    [data.vendorUid],
  );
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
  const codeHash = await hashOtpCode(db, data.vendorUid, 'password_reset', code);

  await db.execute(
    `UPDATE email_otps SET used = 1 WHERE vendor_uid = ? AND purpose = 'password_reset' AND used = 0`,
    [data.vendorUid],
  );

  await db.execute(
    `INSERT INTO email_otps (id, vendor_uid, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, 'password_reset', ?, ?, 0, 0, ?)`,
    [id, data.vendorUid, codeHash, expiresAt, nowIso],
  );

  const table = buildRowsTable([
    ['Vendor ID', `${data.vendorName} (${data.vendorCode})`],
    ['Requested Action', 'Forgot Password Reset'],
    ['Registered Gmail', data.vendorEmail],
    ['Code Validity', '10 Minutes'],
  ]);

  const html = wrapEmailHtml(
    cfg,
    'Forgot Password Verification Code (OTP)',
    'Password Reset OTP',
    '#b45309',
    `<p style="font-size:13px;line-height:1.6;">Use this 6-digit verification code on the portal to reset your forgotten Private Vendor ID password:</p>
     <div style="margin:18px 0;padding:16px 20px;background:#fdfaf5;border:1px solid #b45309;border-top:3px solid #b45309;text-align:center;">
       <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#6b5b47;margin-bottom:6px;">Password Reset Code</div>
       <span style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:10px;color:#92400e;">${escHtml(code)}</span>
       <div style="font-size:11px;color:#786854;margin-top:6px;">Valid for 10 minutes · Do not share</div>
     </div>
     ${table}
     <p style="font-size:11px;color:#777;">Do not share this code with anyone. If you did not request a password reset, you can ignore this email.</p>`,
  );

  const text = `${cfg.portalName} Password Reset OTP: ${code}\nValid for 10 minutes.\nVendor: ${data.vendorCode}`;

  const result = await sendRotatedEmail(db, cfg, {
    templateType: 'password_reset_otp',
    toEmail: data.vendorEmail,
    subject: `[${cfg.portalName}] Password Reset OTP Code: ${code}`,
    html,
    text,
  });

  if (!result.sent) {
    await db.execute('DELETE FROM email_otps WHERE id = ?', [id]);
    return {
      ok: false,
      error: result.error || 'Could not deliver OTP email at the moment. Please try again later.',
    };
  }

  return { ok: true, fromEmail: result.fromEmail };
}

export async function createAndSendRegistrationOtp(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    name: string;
    email: string;
    cnic: string;
  },
): Promise<{ ok: boolean; fromEmail?: string; error?: string }> {
  const email = String(data.email || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, error: 'Enter a valid Gmail / Email address.' };
  }
  const subjectKey = `reg:${email}`;

  const recent = await db.queryOne<{ created_at: string }>(
    `SELECT created_at FROM email_otps WHERE vendor_uid = ? AND purpose = 'vendor_register' ORDER BY created_at DESC LIMIT 1`,
    [subjectKey],
  );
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
  const codeHash = await hashOtpCode(db, subjectKey, 'vendor_register', code);

  await db.execute(
    `UPDATE email_otps SET used = 1 WHERE vendor_uid = ? AND purpose = 'vendor_register' AND used = 0`,
    [subjectKey],
  );

  await db.execute(
    `INSERT INTO email_otps (id, vendor_uid, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, 'vendor_register', ?, ?, 0, 0, ?)`,
    [id, subjectKey, codeHash, expiresAt, nowIso],
  );

  const table = buildRowsTable([
    ['Applicant Name', data.name],
    ['CNIC Number', data.cnic],
    ['Gmail / Email', email],
    ['Code Validity', '10 Minutes'],
  ]);

  const html = wrapEmailHtml(
    cfg,
    'New Vendor Application Verification Code (OTP)',
    'Registration OTP',
    '#1a7a3a',
    `<p style="font-size:13px;line-height:1.6;">Enter this 6-digit verification code on the portal to verify your Gmail address and confirm your new Private Vendor ID application:</p>
     <div style="margin:18px 0;padding:16px 20px;background:#f8faf8;border:1px solid #166534;border-top:3px solid #166534;text-align:center;">
       <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#4b5650;margin-bottom:6px;">Registration Verification Code</div>
       <span style="font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:10px;color:#14532d;">${escHtml(code)}</span>
       <div style="font-size:11px;color:#66706a;margin-top:6px;">Valid for 10 minutes · Do not share</div>
     </div>
     ${table}
     <p style="font-size:11px;color:#777;">Do not share this code with anyone. If you did not apply for a Vendor ID, you can ignore this email.</p>`,
  );

  const text = `${cfg.portalName} New Vendor Registration OTP: ${code}\nValid for 10 minutes.\nApplicant: ${data.name} [${data.cnic}]`;

  const result = await sendRotatedEmail(db, cfg, {
    templateType: 'vendor_register_otp',
    toEmail: email,
    subject: `[${cfg.portalName}] Application Gmail OTP Code: ${code}`,
    html,
    text,
  });

  if (!result.sent) {
    await db.execute('DELETE FROM email_otps WHERE id = ?', [id]);
    return {
      ok: false,
      error: result.error || 'Could not deliver OTP email at the moment. Please try again later.',
    };
  }

  return { ok: true, fromEmail: result.fromEmail };
}

async function verifyAndConsumeOtpByPurpose(
  db: DbExecutor,
  vendorUid: string,
  purpose: string,
  rawCode: string,
): Promise<{ ok: boolean; error?: string }> {
  const cleanCode = String(rawCode || '').replace(/\D/g, '').trim();
  if (cleanCode.length !== 6) {
    return { ok: false, error: 'Enter the 6-digit OTP code sent to your Gmail.' };
  }

  const row = await db.queryOne<Record<string, unknown>>(
    `SELECT * FROM email_otps
     WHERE vendor_uid = ? AND purpose = ? AND used = 0
     ORDER BY created_at DESC LIMIT 1`,
    [vendorUid, purpose],
  );

  if (!row) {
    return { ok: false, error: 'No active OTP found. Please click "Send OTP to Gmail" first.' };
  }

  const otpId = String(row.id);
  const expiresAt = Number(row.expires_at) || 0;
  const attempts = Number(row.attempts) || 0;

  if (Date.now() > expiresAt) {
    await db.execute('UPDATE email_otps SET used = 1 WHERE id = ?', [otpId]);
    return { ok: false, error: 'Your OTP code has expired. Please request a new code.' };
  }
  if (attempts >= 5) {
    await db.execute('UPDATE email_otps SET used = 1 WHERE id = ?', [otpId]);
    return { ok: false, error: 'Too many invalid OTP attempts. Please request a new code.' };
  }

  const expectedHash = String(row.code_hash);
  const actualHash = await hashOtpCode(db, vendorUid, purpose, cleanCode);
  const a = Buffer.from(actualHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await db.execute('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?', [otpId]);
    return { ok: false, error: 'Incorrect OTP code. Please check your Gmail and try again.' };
  }

  await db.execute('UPDATE email_otps SET used = 1 WHERE id = ?', [otpId]);
  return { ok: true };
}

export async function verifyAndConsumeStampOtp(
  db: DbExecutor,
  vendorUid: string,
  targetEmail: string,
  rawCode: string,
): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = String(targetEmail || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address for OTP verification.' };
  }
  return verifyAndConsumeOtpByPurpose(db, vendorUid, stampOtpPurpose(cleanEmail), rawCode);
}

export async function verifyAndConsumeProfileOtp(
  db: DbExecutor,
  vendorUid: string,
  rawCode: string,
): Promise<{ ok: boolean; error?: string }> {
  return verifyAndConsumeOtpByPurpose(db, vendorUid, 'profile_update', rawCode);
}

export async function verifyAndConsumePasswordResetOtp(
  db: DbExecutor,
  vendorUid: string,
  rawCode: string,
): Promise<{ ok: boolean; error?: string }> {
  return verifyAndConsumeOtpByPurpose(db, vendorUid, 'password_reset', rawCode);
}

export async function verifyAndConsumeRegistrationOtp(
  db: DbExecutor,
  email: string,
  rawCode: string,
): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  return verifyAndConsumeOtpByPurpose(db, `reg:${cleanEmail}`, 'vendor_register', rawCode);
}

export async function sendTestSenderEmail(
  db: DbExecutor,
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
  db: DbExecutor,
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
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, please read the following official portal warning notice:</p>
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

export async function notifyVendorPaymentReceived(
  db: DbExecutor,
  cfg: PortalMailConfig,
  data: {
    name: string;
    email: string;
    vendorCode: string;
    amountPaid: number;
    stampsCovered: number;
    totalPayable: number;
    totalPaid: number;
    remainingBalance: number;
    paymentMethod: string;
    note: string;
    linkedStampId?: string;
    timeDisplay: string;
  },
) {
  const balanceText =
    data.remainingBalance > 0
      ? `Rs ${data.remainingBalance.toLocaleString()}/- Remaining`
      : data.remainingBalance < 0
      ? `Rs ${Math.abs(data.remainingBalance).toLocaleString()}/- Advance Credit`
      : 'Cleared (Rs 0/-)';
  const rows: Array<[string, string]> = [
    ['Vendor Name', data.name],
    ['Vendor Code', data.vendorCode],
    ['Amount Paid Now', `Rs ${data.amountPaid.toLocaleString()}/-`],
    ['Payment Method', data.paymentMethod || 'Cash'],
    ['Total Payable Due', `Rs ${data.totalPayable.toLocaleString()}/-`],
    ['Total Paid to Date', `Rs ${data.totalPaid.toLocaleString()}/-`],
    ['Remaining Balance', balanceText],
    ['Recorded At (PKT)', data.timeDisplay],
  ];
  if (data.stampsCovered > 0) {
    rows.splice(3, 0, ['Stamps Covered', String(data.stampsCovered)]);
  }
  if (data.linkedStampId) {
    rows.splice(3, 0, ['Stamp Serial', data.linkedStampId]);
  }
  if (data.note) {
    rows.push(['Note / Reference', data.note]);
  }
  const html = wrapEmailHtml(
    cfg,
    'Payment Receipt & Updated Balance',
    'Payment Recorded',
    '#166534',
    `<p style="font-size:13px;line-height:1.6;color:#222222;">Dear <strong>${escHtml(data.name)}</strong>, your payment of <strong>Rs ${data.amountPaid.toLocaleString()}/-</strong> has been recorded by the Portal Administrator. Your updated account balance is shown below:</p>
     ${buildRowsTable(rows)}`,
  );
  const text = `${cfg.portalName} — Payment Recorded\nVendor: ${data.name} (${data.vendorCode})\nAmount Paid: Rs ${data.amountPaid.toLocaleString()}/-\nTotal Paid: Rs ${data.totalPaid.toLocaleString()}/-\nRemaining Balance: ${balanceText}\nMethod: ${data.paymentMethod || 'Cash'}\nTime (PKT): ${data.timeDisplay}${data.note ? `\nNote: ${data.note}` : ''}`;
  return sendRotatedEmail(db, cfg, {
    templateType: 'payment_received',
    toEmail: data.email,
    subject: `[${cfg.portalName}] Payment Received: Rs ${data.amountPaid.toLocaleString()}/- (${data.vendorCode})`,
    html,
    text,
  });
}

export async function notifyVendorDeleted(
  db: DbExecutor,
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
    ['Account Status', 'Account Removed'],
  ]);
  const html = wrapEmailHtml(
    cfg,
    'Private Vendor ID Deleted',
    'Account Removed',
    '#991b1b',
    `<p style="font-size:13px;line-height:1.6;">Dear <strong>${escHtml(data.name)}</strong>, your Private Vendor ID has been permanently removed from the portal.</p>${verbatimReason}${table}`,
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
