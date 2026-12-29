import * as webpush from 'web-push';
import type { DbClient } from './db.ts';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface AdminPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let cachedVapidKeys: VapidKeys | null = null;
let vapidConfigured = false;
let initPromise: Promise<VapidKeys> | null = null;

function isValidPushEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && parsed.hostname.length > 3 && raw.length <= 2000;
  } catch {
    return false;
  }
}

export async function ensureVapidKeys(db: DbClient): Promise<VapidKeys> {
  if (cachedVapidKeys && vapidConfigured) return cachedVapidKeys;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const contactEmail = String(process.env.VAPID_CONTACT_EMAIL || 'admin@estamp-portal.local').trim();
    const subject = contactEmail.startsWith('mailto:') || contactEmail.startsWith('https://')
      ? contactEmail
      : `mailto:${contactEmail}`;

    if (envPublic && envPrivate) {
      cachedVapidKeys = { publicKey: envPublic, privateKey: envPrivate };
    } else {
      const row = await db.queryOne<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?',
        ['vapid_keys'],
      );
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value) as Partial<VapidKeys>;
          if (parsed.publicKey && parsed.privateKey) {
            cachedVapidKeys = {
              publicKey: String(parsed.publicKey),
              privateKey: String(parsed.privateKey),
            };
          }
        } catch {
          // regenerate below if corrupted
        }
      }
      if (!cachedVapidKeys) {
        const generated = webpush.generateVAPIDKeys();
        cachedVapidKeys = {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
        };
        await db.execute(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
          ['vapid_keys', JSON.stringify(cachedVapidKeys)],
        );
      }
    }

    webpush.setVapidDetails(subject, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    vapidConfigured = true;
    return cachedVapidKeys;
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

export async function getAdminPushStatus(db: DbClient): Promise<{
  publicKey: string;
  subscriptionCount: number;
}> {
  const keys = await ensureVapidKeys(db);
  const cntRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) AS cnt FROM admin_push_subscriptions',
  );
  return {
    publicKey: keys.publicKey,
    subscriptionCount: Number(cntRow?.cnt) || 0,
  };
}

export async function saveAdminPushSubscription(
  db: DbClient,
  subscription: unknown,
  userAgent = '',
): Promise<void> {
  const sub = subscription as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();

  if (!isValidPushEndpoint(endpoint)) {
    throw new Error('Invalid push subscription endpoint (HTTPS required).');
  }
  if (p256dh.length < 20 || p256dh.length > 300 || auth.length < 10 || auth.length > 200) {
    throw new Error('Invalid push subscription encryption keys.');
  }

  const nowIso = new Date().toISOString();
  const ua = String(userAgent || '').slice(0, 240);

  await db.execute(
    `INSERT INTO admin_push_subscriptions (endpoint, p256dh, auth, user_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       user_agent = EXCLUDED.user_agent,
       updated_at = EXCLUDED.updated_at`,
    [endpoint, p256dh, auth, ua, nowIso, nowIso],
  );
}

export async function removeAdminPushSubscription(db: DbClient, endpointRaw: string): Promise<void> {
  const endpoint = String(endpointRaw || '').trim();
  if (!endpoint) return;
  await db.execute('DELETE FROM admin_push_subscriptions WHERE endpoint = ?', [endpoint]);
}

export async function sendAdminPushNotification(
  db: DbClient,
  payload: AdminPushPayload,
): Promise<{ sent: number; removed: number; failed: number }> {
  try {
    await ensureVapidKeys(db);
    const rows = await db.queryAll<{
      endpoint: string;
      p256dh: string;
      auth: string;
    }>('SELECT endpoint, p256dh, auth FROM admin_push_subscriptions');

    if (rows.length === 0) {
      return { sent: 0, removed: 0, failed: 0 };
    }

    const bodyJson = JSON.stringify({
      title: String(payload.title || 'E-Stamp Portal Alert').slice(0, 120),
      body: String(payload.body || 'New portal activity.').slice(0, 260),
      url: String(payload.url || '/?page=admin-challans').slice(0, 240),
      tag: String(payload.tag || 'estamp-admin-alert').slice(0, 80),
    });

    let sent = 0;
    let removed = 0;
    let failed = 0;

    await Promise.all(
      rows.map(async (row) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: row.endpoint,
              keys: { p256dh: row.p256dh, auth: row.auth },
            },
            bodyJson,
            { TTL: 60 * 60 * 24, urgency: 'high' },
          );
          sent += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await db.execute('DELETE FROM admin_push_subscriptions WHERE endpoint = ?', [
              row.endpoint,
            ]);
            removed += 1;
          } else {
            failed += 1;
          }
        }
      }),
    );

    return { sent, removed, failed };
  } catch (err) {
    console.warn('Admin push send skipped:', err instanceof Error ? err.message : err);
    return { sent: 0, removed: 0, failed: 0 };
  }
}
