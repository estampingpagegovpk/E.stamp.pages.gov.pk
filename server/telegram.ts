import crypto from 'node:crypto';
import type { DbClient } from './db.ts';

export interface TelegramSettings {
  enabled: boolean;
  botToken: string;
  botUsername: string;
  adminChatId: string;
  webhookSecret: string;
  updatedAt: string;
}

export interface TelegramStatusView {
  enabled: boolean;
  configured: boolean;
  hasToken: boolean;
  tokenMasked: string;
  botUsername: string;
  adminChatId: string;
  pollingActive: boolean;
  lastError: string;
  envManaged: boolean;
  updatedAt: string;
}

export interface TelegramActionResult {
  ok: boolean;
  message: string;
}

export interface TelegramActionHandlers {
  approveChallan: (id: string) => Promise<TelegramActionResult>;
  rejectChallan: (id: string) => Promise<TelegramActionResult>;
  approveHvChallan: (id: string) => Promise<TelegramActionResult>;
  rejectHvChallan: (id: string) => Promise<TelegramActionResult>;
  approveVendor: (uid: string) => Promise<TelegramActionResult>;
  rejectVendor: (uid: string) => Promise<TelegramActionResult>;
  getPendingSummary: () => Promise<string>;
}

export interface TelegramAlertOptions {
  title: string;
  lines: string[];
  slipImage?: string;
  action?:
    | { kind: 'challan'; id: string }
    | { kind: 'hv_challan'; id: string }
    | { kind: 'vendor'; id: string };
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number; type?: string; first_name?: string; last_name?: string; username?: string; title?: string };
    from?: { id: number; username?: string; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number; type?: string };
      text?: string;
      caption?: string;
    };
  };
}

const SETTINGS_KEY = 'telegram_config';
const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{20,100}$/;
const CHAT_ID_RE = /^-?\d{5,20}$/;

let activeHandlers: TelegramActionHandlers | null = null;
let pollingRunning = false;
let pollingAbort: AbortController | null = null;
let pollingGeneration = 0;
let pollingOffset = 0;
let lastPollError = '';
let activeDbRef: DbClient | null = null;

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function maskToken(token: string): string {
  if (!token) return '';
  const colon = token.indexOf(':');
  const prefix = colon > 0 ? token.slice(0, colon) : '';
  const tail = token.slice(-4);
  return prefix ? `${prefix}:••••••••${tail}` : `••••••••${tail}`;
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function tgApiUrl(token: string, method: string): string {
  return `https://api.telegram.org/bot${token}/${method}`;
}

async function callTelegramApi<T = unknown>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ ok: boolean; result?: T; description?: string; error_code?: number }> {
  const res = await fetch(tgApiUrl(token, method), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as {
    ok: boolean;
    result?: T;
    description?: string;
    error_code?: number;
  };
  return data;
}

function parseDataUrlImage(raw: string): { buffer: Buffer; mime: string; ext: string } | null {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length < 100 || buffer.length > 9 * 1024 * 1024) return null;
    return { buffer, mime, ext };
  } catch {
    return null;
  }
}

export async function getTelegramConfig(db: DbClient): Promise<TelegramSettings> {
  const envToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const envChatId = String(process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();

  let stored: Partial<TelegramSettings> = {};
  const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
    SETTINGS_KEY,
  ]);
  if (row?.value) {
    try {
      stored = JSON.parse(row.value) as Partial<TelegramSettings>;
    } catch {
      stored = {};
    }
  }

  const botToken = envToken || String(stored.botToken || '').trim();
  const adminChatId = envChatId || String(stored.adminChatId || '').trim();
  const webhookSecret =
    String(stored.webhookSecret || '').trim() || crypto.randomBytes(24).toString('hex');

  return {
    enabled: Boolean(envToken && envChatId ? stored.enabled !== false : stored.enabled),
    botToken,
    botUsername: String(stored.botUsername || '').trim(),
    adminChatId,
    webhookSecret,
    updatedAt: String(stored.updatedAt || ''),
  };
}

export async function getTelegramStatusForAdmin(db: DbClient): Promise<TelegramStatusView> {
  const cfg = await getTelegramConfig(db);
  const envManaged = Boolean(
    String(process.env.TELEGRAM_BOT_TOKEN || '').trim() &&
      String(process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim(),
  );
  return {
    enabled: cfg.enabled,
    configured: Boolean(cfg.botToken && cfg.adminChatId),
    hasToken: Boolean(cfg.botToken),
    tokenMasked: maskToken(cfg.botToken),
    botUsername: cfg.botUsername,
    adminChatId: cfg.adminChatId,
    pollingActive: pollingRunning && cfg.enabled && Boolean(cfg.botToken && cfg.adminChatId),
    lastError: lastPollError,
    envManaged,
    updatedAt: cfg.updatedAt,
  };
}

export async function saveTelegramConfig(
  db: DbClient,
  input: {
    enabled?: boolean;
    botToken?: string;
    adminChatId?: string;
    clearToken?: boolean;
  },
): Promise<TelegramStatusView> {
  const current = await getTelegramConfig(db);
  const envToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const envChatId = String(process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();

  let nextToken = current.botToken;
  let nextUsername = current.botUsername;

  if (input.clearToken && !envToken) {
    nextToken = '';
    nextUsername = '';
  } else if (typeof input.botToken === 'string' && input.botToken.trim() && !envToken) {
    const candidate = input.botToken.trim();
    if (!BOT_TOKEN_RE.test(candidate)) {
      throw new Error('Invalid Telegram Bot Token format. Copy the exact token from @BotFather.');
    }
    const me = await callTelegramApi<{ username?: string }>(candidate, 'getMe');
    if (!me.ok || !me.result) {
      throw new Error(me.description || 'Could not verify Bot Token with Telegram.');
    }
    nextToken = candidate;
    nextUsername = String(me.result.username || '').trim();
  }

  let nextChatId = current.adminChatId;
  if (typeof input.adminChatId === 'string' && !envChatId) {
    const candidate = input.adminChatId.trim();
    if (candidate && !CHAT_ID_RE.test(candidate)) {
      throw new Error('Invalid Chat ID. Use digits only (e.g. 123456789).');
    }
    nextChatId = candidate;
  }

  const nextEnabled =
    typeof input.enabled === 'boolean' ? input.enabled : current.enabled;

  if (nextEnabled && (!nextToken || !nextChatId)) {
    throw new Error('Enter both Bot Token and Admin Chat ID before enabling Telegram Bot.');
  }

  const next: TelegramSettings = {
    enabled: nextEnabled,
    botToken: nextToken,
    botUsername: nextUsername,
    adminChatId: nextChatId,
    webhookSecret: current.webhookSecret || crypto.randomBytes(24).toString('hex'),
    updatedAt: new Date().toISOString(),
  };

  await db.execute(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [SETTINGS_KEY, JSON.stringify(next)],
  );

  lastPollError = '';
  if (activeHandlers) {
    if (next.enabled && next.botToken && next.adminChatId) {
      restartTelegramPolling(db, activeHandlers);
    } else {
      stopTelegramPolling();
    }
  }

  return getTelegramStatusForAdmin(db);
}

export async function detectTelegramChatIds(
  db: DbClient,
  tokenOverride?: string,
): Promise<{
  botUsername: string;
  chats: Array<{ chatId: string; label: string; username: string; lastText: string }>;
}> {
  const cfg = await getTelegramConfig(db);
  const candidate = String(tokenOverride || '').trim() || cfg.botToken;
  if (!candidate || !BOT_TOKEN_RE.test(candidate)) {
    throw new Error('Paste a valid Bot Token from @BotFather first.');
  }

  const me = await callTelegramApi<{ username?: string }>(candidate, 'getMe');
  if (!me.ok || !me.result) {
    throw new Error(me.description || 'Could not connect to Telegram with this token.');
  }

  // Temporarily remove webhook if one exists so getUpdates works
  const wh = await callTelegramApi<{ url?: string }>(candidate, 'getWebhookInfo');
  if (wh.ok && wh.result?.url) {
    await callTelegramApi(candidate, 'deleteWebhook', { drop_pending_updates: false });
  }

  const updates = await callTelegramApi<TelegramUpdate[]>(candidate, 'getUpdates', {
    limit: 20,
    timeout: 0,
    allowed_updates: ['message'],
  });
  if (!updates.ok) {
    throw new Error(updates.description || 'Could not fetch recent bot messages.');
  }

  const seen = new Map<string, { chatId: string; label: string; username: string; lastText: string }>();
  for (const upd of updates.result || []) {
    const msg = upd.message;
    if (!msg?.chat?.id) continue;
    const chatId = String(msg.chat.id);
    const label =
      msg.chat.title ||
      [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') ||
      msg.from?.first_name ||
      `Chat ${chatId}`;
    seen.set(chatId, {
      chatId,
      label,
      username: msg.chat.username || msg.from?.username || '',
      lastText: String(msg.text || '').slice(0, 60),
    });
  }

  return {
    botUsername: String(me.result.username || ''),
    chats: Array.from(seen.values()).reverse(),
  };
}

export async function verifyTelegramWebhookSecret(
  db: DbClient,
  headerValue: string,
): Promise<boolean> {
  const cfg = await getTelegramConfig(db);
  return safeEqual(String(headerValue || ''), cfg.webhookSecret);
}

function buildInlineKeyboard(action?: TelegramAlertOptions['action']) {
  if (!action) return undefined;
  const prefix =
    action.kind === 'challan' ? 'cl' : action.kind === 'hv_challan' ? 'hv' : 'vn';
  const approveData = `${prefix}_ok:${action.id}`;
  const rejectData = `${prefix}_no:${action.id}`;
  if (Buffer.byteLength(approveData, 'utf8') > 64 || Buffer.byteLength(rejectData, 'utf8') > 64) {
    return undefined;
  }
  return {
    inline_keyboard: [
      [
        { text: '✅ Approve', callback_data: approveData },
        { text: '❌ Reject', callback_data: rejectData },
      ],
    ],
  };
}

function formatAlertHtml(title: string, lines: string[]): string {
  const header = `<b>${escapeHtml(title)}</b>`;
  const body = lines.filter(Boolean).map((l) => escapeHtml(l)).join('\n');
  return body ? `${header}\n\n${body}` : header;
}

export async function sendTelegramAdminAlert(
  db: DbClient,
  alert: TelegramAlertOptions,
): Promise<{ sent: boolean; error?: string }> {
  try {
    const cfg = await getTelegramConfig(db);
    if (!cfg.enabled || !cfg.botToken || !cfg.adminChatId) {
      return { sent: false };
    }

    const htmlText = formatAlertHtml(alert.title, alert.lines);
    const replyMarkup = buildInlineKeyboard(alert.action);

    // If a base64 receipt/slip image is provided, send it directly as a photo with inline buttons
    if (alert.slipImage && htmlText.length <= 1020) {
      const parsed = parseDataUrlImage(alert.slipImage);
      if (parsed) {
        const form = new FormData();
        form.append('chat_id', cfg.adminChatId);
        form.append('caption', htmlText);
        form.append('parse_mode', 'HTML');
        if (replyMarkup) {
          form.append('reply_markup', JSON.stringify(replyMarkup));
        }
        const blob = new Blob([new Uint8Array(parsed.buffer)], { type: parsed.mime });
        form.append('photo', blob, `payment-slip.${parsed.ext}`);

        const photoRes = await fetch(tgApiUrl(cfg.botToken, 'sendPhoto'), {
          method: 'POST',
          body: form,
        });
        const photoJson = (await photoRes.json().catch(() => ({ ok: false }))) as {
          ok: boolean;
          description?: string;
        };
        if (photoJson.ok) {
          return { sent: true };
        }
      }
    }

    const msgRes = await callTelegramApi(cfg.botToken, 'sendMessage', {
      chat_id: cfg.adminChatId,
      text: htmlText.slice(0, 4000),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });

    if (!msgRes.ok) {
      return { sent: false, error: msgRes.description || 'Telegram sendMessage failed.' };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : 'Telegram send failed.' };
  }
}

export async function sendTelegramTestMessage(db: DbClient): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getTelegramConfig(db);
  if (!cfg.botToken || !cfg.adminChatId) {
    return { ok: false, error: 'Save Bot Token and Admin Chat ID first.' };
  }
  const msgRes = await callTelegramApi(cfg.botToken, 'sendMessage', {
    chat_id: cfg.adminChatId,
    text: formatAlertHtml('E-Stamp Telegram Bot Connected!', [
      'Your Admin Telegram alerts are now active.',
      'You will receive challan slips, payments, vendor applications, and stamp alerts here with Approve / Reject buttons.',
      'Send /pending anytime to check pending actions.',
    ]),
    parse_mode: 'HTML',
  });
  if (!msgRes.ok) {
    return { ok: false, error: msgRes.description || 'Failed to send test message.' };
  }
  return { ok: true };
}

function parseCallbackAction(
  data: string,
): { kind: 'challan' | 'hv_challan' | 'vendor'; verb: 'approve' | 'reject'; id: string } | null {
  const match = String(data || '').match(/^(cl|hv|vn)_(ok|no):([A-Za-z0-9_-]{3,48})$/);
  if (!match) return null;
  const kind = match[1] === 'cl' ? 'challan' : match[1] === 'hv' ? 'hv_challan' : 'vendor';
  const verb = match[2] === 'ok' ? 'approve' : 'reject';
  return { kind, verb, id: match[3] };
}

export async function handleTelegramUpdate(
  db: DbClient,
  update: TelegramUpdate,
  handlers: TelegramActionHandlers,
): Promise<void> {
  const cfg = await getTelegramConfig(db);
  if (!cfg.botToken) return;

  // Handle text commands
  if (update.message?.text) {
    const chatId = String(update.message.chat.id);
    const text = update.message.text.trim().toLowerCase();

    if (text.startsWith('/start') || text.startsWith('/id')) {
      if (cfg.adminChatId && chatId !== cfg.adminChatId) {
        await callTelegramApi(cfg.botToken, 'sendMessage', {
          chat_id: chatId,
          text: `Your Chat ID is: ${chatId}\n\n(This bot is linked to another Admin Chat ID.)`,
        });
        return;
      }
      const summary = cfg.adminChatId === chatId ? `\n\n${await handlers.getPendingSummary()}` : '';
      await callTelegramApi(cfg.botToken, 'sendMessage', {
        chat_id: chatId,
        text: `✅ E-Stamp Admin Bot Ready!\nYour Chat ID: ${chatId}${summary}`,
      });
      return;
    }

    if (text.startsWith('/pending') || text.startsWith('/status')) {
      if (!cfg.adminChatId || chatId !== cfg.adminChatId) {
        await callTelegramApi(cfg.botToken, 'sendMessage', {
          chat_id: chatId,
          text: '⛔ Unauthorized chat.',
        });
        return;
      }
      const summary = await handlers.getPendingSummary();
      await callTelegramApi(cfg.botToken, 'sendMessage', {
        chat_id: chatId,
        text: summary,
      });
    }
    return;
  }

  // Handle inline Approve / Reject buttons
  const query = update.callback_query;
  if (!query?.id || !query.data) return;

  const chatId = String(query.message?.chat?.id || '');
  if (!cfg.adminChatId || chatId !== cfg.adminChatId) {
    await callTelegramApi(cfg.botToken, 'answerCallbackQuery', {
      callback_query_id: query.id,
      text: '⛔ Unauthorized chat. Only the Admin can approve.',
      show_alert: true,
    });
    return;
  }

  const parsed = parseCallbackAction(query.data);
  if (!parsed) {
    await callTelegramApi(cfg.botToken, 'answerCallbackQuery', {
      callback_query_id: query.id,
      text: 'Invalid action.',
      show_alert: true,
    });
    return;
  }

  let result: TelegramActionResult;
  try {
    if (parsed.kind === 'challan') {
      result =
        parsed.verb === 'approve'
          ? await handlers.approveChallan(parsed.id)
          : await handlers.rejectChallan(parsed.id);
    } else if (parsed.kind === 'hv_challan') {
      result =
        parsed.verb === 'approve'
          ? await handlers.approveHvChallan(parsed.id)
          : await handlers.rejectHvChallan(parsed.id);
    } else {
      result =
        parsed.verb === 'approve'
          ? await handlers.approveVendor(parsed.id)
          : await handlers.rejectVendor(parsed.id);
    }
  } catch (err) {
    result = { ok: false, message: err instanceof Error ? err.message : 'Action failed.' };
  }

  await callTelegramApi(cfg.botToken, 'answerCallbackQuery', {
    callback_query_id: query.id,
    text: result.message.slice(0, 190),
    show_alert: !result.ok,
  });

  // Update the original message to reflect the final decision and remove buttons
  if (query.message?.message_id && result.ok) {
    const statusLine = `\n\n${parsed.verb === 'approve' ? '✅ APPROVED' : '❌ REJECTED'} via Telegram · ${result.message}`;
    if (typeof query.message.caption === 'string') {
      await callTelegramApi(cfg.botToken, 'editMessageCaption', {
        chat_id: chatId,
        message_id: query.message.message_id,
        caption: `${query.message.caption}${statusLine}`.slice(0, 1020),
        reply_markup: { inline_keyboard: [] },
      });
    } else if (typeof query.message.text === 'string') {
      await callTelegramApi(cfg.botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: query.message.message_id,
        text: `${query.message.text}${statusLine}`.slice(0, 4000),
        reply_markup: { inline_keyboard: [] },
      });
    }
  }
}

export function stopTelegramPolling(): void {
  pollingGeneration += 1;
  pollingRunning = false;
  if (pollingAbort) {
    pollingAbort.abort();
    pollingAbort = null;
  }
}

export function restartTelegramPolling(db: DbClient, handlers: TelegramActionHandlers): void {
  activeDbRef = db;
  activeHandlers = handlers;
  stopTelegramPolling();
  const gen = pollingGeneration;
  pollingRunning = true;

  void (async () => {
    try {
      const initCfg = await getTelegramConfig(db);
      if (!initCfg.enabled || !initCfg.botToken || !initCfg.adminChatId) {
        pollingRunning = false;
        return;
      }
      // Clear any stale webhook so getUpdates long-polling works through NAT/auth proxies
      await callTelegramApi(initCfg.botToken, 'deleteWebhook', { drop_pending_updates: false });
    } catch {
      // will retry in loop
    }

    while (gen === pollingGeneration) {
      const controller = new AbortController();
      pollingAbort = controller;
      try {
        const cfg = await getTelegramConfig(db);
        if (!cfg.enabled || !cfg.botToken || !cfg.adminChatId) {
          break;
        }
        const res = await callTelegramApi<TelegramUpdate[]>(
          cfg.botToken,
          'getUpdates',
          {
            offset: pollingOffset,
            timeout: 20,
            allowed_updates: ['message', 'callback_query'],
          },
          controller.signal,
        );
        if (gen !== pollingGeneration) break;

        if (!res.ok) {
          lastPollError = res.description || `Telegram error ${res.error_code || ''}`;
          await new Promise((r) => setTimeout(r, 8000));
          continue;
        }
        lastPollError = '';
        for (const upd of res.result || []) {
          pollingOffset = Math.max(pollingOffset, upd.update_id + 1);
          await handleTelegramUpdate(activeDbRef || db, upd, handlers);
        }
      } catch (err) {
        if (gen !== pollingGeneration) break;
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.toLowerCase().includes('abort')) {
          lastPollError = msg.slice(0, 160);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    }
    if (gen === pollingGeneration) {
      pollingRunning = false;
    }
  })();
}

export function startTelegramPollingIfEnabled(
  db: DbClient,
  handlers: TelegramActionHandlers,
): void {
  activeDbRef = db;
  activeHandlers = handlers;
  void getTelegramConfig(db)
    .then((cfg) => {
      if (cfg.enabled && cfg.botToken && cfg.adminChatId) {
        restartTelegramPolling(db, handlers);
      }
    })
    .catch(() => {});
}
