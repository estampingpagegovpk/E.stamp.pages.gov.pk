import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Save, Search, Send, Trash2, Bot } from 'lucide-react';
import { apiFetch } from '../api';

interface TelegramStatus {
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

interface DetectedChat {
  chatId: string;
  label: string;
  username: string;
  lastText: string;
}

export const AdminTelegramSettings: React.FC = () => {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [botToken, setBotToken] = useState('');
  const [adminChatId, setAdminChatId] = useState('');
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detectedChats, setDetectedChats] = useState<DetectedChat[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<TelegramStatus>('/api/admin/telegram/status');
      setStatus(res);
      setEnabled(res.enabled);
      setAdminChatId(res.adminChatId || '');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load Telegram settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ ok: boolean; status: TelegramStatus }>(
        '/api/admin/telegram/config',
        {
          method: 'POST',
          body: JSON.stringify({
            enabled,
            botToken: botToken.trim() || undefined,
            adminChatId: adminChatId.trim(),
          }),
        },
      );
      setStatus(res.status);
      setEnabled(res.status.enabled);
      setAdminChatId(res.status.adminChatId || '');
      setBotToken('');
      setDetectedChats([]);
      setMsg(
        res.status.enabled
          ? 'Telegram Bot saved and connected! Tap "Send Test Alert" to verify.'
          : 'Telegram Bot settings saved (currently paused).',
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save Telegram settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDetectChat = async () => {
    setDetecting(true);
    setMsg('');
    setErr('');
    setDetectedChats([]);
    try {
      const res = await apiFetch<{
        ok: boolean;
        botUsername: string;
        chats: DetectedChat[];
      }>('/api/admin/telegram/detect-chat', {
        method: 'POST',
        body: JSON.stringify({ botToken: botToken.trim() || undefined }),
      });
      if (res.chats.length === 0) {
        setErr(
          `No messages found yet. Open @${res.botUsername || 'your_bot'} in Telegram, press Start (send /start), then click Auto-Find Chat ID again.`,
        );
      } else {
        setDetectedChats(res.chats);
        if (res.chats.length === 1) {
          setAdminChatId(res.chats[0].chatId);
          setMsg(`Found your Chat ID: ${res.chats[0].chatId} (${res.chats[0].label}). Now check Enable & click Save.`);
        } else {
          setMsg('Select your Telegram chat below, then check Enable & click Save.');
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not detect Chat ID.');
    } finally {
      setDetecting(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/admin/telegram/test', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setMsg('Test message sent to your Telegram! Check your bot chat.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Test message failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleClearToken = async () => {
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ ok: boolean; status: TelegramStatus }>(
        '/api/admin/telegram/config',
        {
          method: 'POST',
          body: JSON.stringify({ enabled: false, clearToken: true }),
        },
      );
      setStatus(res.status);
      setEnabled(false);
      setBotToken('');
      setDetectedChats([]);
      setMsg('Saved Bot Token cleared and Telegram alerts turned off.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not clear token.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-neutral-200 rounded p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-200 pb-3">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-[#1a7a3a]" />
          <div>
            <h2 className="text-base font-bold text-[#222]">
              Telegram Bot Alerts &amp; One-Tap Approve / Reject
            </h2>
            <p className="text-xs text-neutral-600">
              Receive payment slips, challans &amp; vendor applications on Telegram and approve with one tap.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1 self-start sm:self-center px-2.5 py-1 text-[11px] font-semibold bg-white border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Current Connection Status */}
      {!loading && status && (
        <div
          className={`rounded border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
            status.pollingActive
              ? 'bg-[#f1faf3] border-[#1a7a3a]/40 text-[#145c2c]'
              : status.lastError
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-neutral-50 border-neutral-200 text-neutral-700'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {status.pollingActive && <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />}
            <span>
              Status:{' '}
              {status.pollingActive
                ? `Active & Listening${status.botUsername ? ` (@${status.botUsername})` : ''}`
                : status.configured
                ? 'Configured (Paused)'
                : 'Not configured yet'}
            </span>
          </div>
          {status.lastError && (
            <span className="text-[11px] font-normal text-red-700">{status.lastError}</span>
          )}
        </div>
      )}

      {/* Quick 3-step setup guide */}
      <div className="bg-[#f8faf8] border border-neutral-200 rounded p-3.5 text-xs text-neutral-700 space-y-1.5">
        <p className="font-bold text-neutral-900">Quick Setup (Free · 2 Minutes):</p>
        <ol className="list-decimal list-inside space-y-1 leading-relaxed">
          <li>
            Open <strong>@BotFather</strong> in Telegram, send <code>/newbot</code>, give a name &amp; username, then copy the <strong>Bot Token</strong>.
          </li>
          <li>
            Open your new bot in Telegram and tap <strong>Start</strong> (send <code>/start</code>).
          </li>
          <li>
            Paste the Bot Token below, click <strong>Auto-Find Chat ID</strong>, enable alerts, and click <strong>Save &amp; Connect</strong>.
          </li>
        </ol>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-bold">Bot Token (from @BotFather)</label>
            {status?.hasToken && !status.envManaged && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClearToken()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Remove Saved Token
              </button>
            )}
          </div>
          <input
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            disabled={Boolean(status?.envManaged)}
            autoComplete="off"
            placeholder={
              status?.hasToken
                ? `Saved: ${status.tokenMasked} (leave blank to keep)`
                : '123456789:ABCdefGHIjklMNOpqrsTUVwxyz...'
            }
            className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded disabled:bg-neutral-100"
          />
          {status?.envManaged && (
            <p className="text-[11px] text-neutral-500">
              Managed via server environment variables.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold">Admin Chat ID (Only this chat can Approve/Reject)</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={adminChatId}
              onChange={(e) => setAdminChatId(e.target.value)}
              disabled={Boolean(status?.envManaged)}
              placeholder="e.g. 123456789"
              className="flex-1 px-3 py-2 text-sm font-mono border border-neutral-300 rounded disabled:bg-neutral-100"
            />
            <button
              type="button"
              disabled={detecting || (!botToken.trim() && !status?.hasToken)}
              onClick={() => void handleDetectChat()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[#1a7a3a] text-[#1a7a3a] bg-[#eef7f0] rounded hover:bg-[#1a7a3a] hover:text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              {detecting ? 'Searching...' : 'Auto-Find Chat ID'}
            </button>
          </div>

          {detectedChats.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {detectedChats.map((c) => (
                <button
                  key={c.chatId}
                  type="button"
                  onClick={() => {
                    setAdminChatId(c.chatId);
                    setEnabled(true);
                  }}
                  className={`px-2.5 py-1.5 text-[11px] rounded border cursor-pointer text-left ${
                    adminChatId === c.chatId
                      ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                      : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-50'
                  }`}
                >
                  <strong>{c.label}</strong>
                  {c.username ? ` (@${c.username})` : ''} · <span className="font-mono">{c.chatId}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer text-xs text-neutral-800 bg-neutral-50 border border-neutral-200 rounded p-3">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="mt-0.5 accent-[#1a7a3a]"
          />
          <span>
            <strong>Enable Telegram Bot Alerts &amp; Inline Buttons</strong>
            <span className="block text-[11px] text-neutral-600 mt-0.5">
              Send real-time challan slips, vendor applications, and stamp alerts with Approve / Reject buttons. Send <code>/pending</code> in Telegram anytime to see pending items.
            </span>
          </span>
        </label>

        {msg && <p className="text-xs font-bold text-[#1a7a3a]">{msg}</p>}
        {err && <p className="text-xs font-bold text-red-600">{err}</p>}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Connecting...' : 'Save & Connect Bot'}
          </button>

          <button
            type="button"
            disabled={testing || !status?.configured}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border border-[#1a7a3a] text-[#1a7a3a] bg-white rounded hover:bg-[#eef7f0] disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {testing ? 'Sending...' : 'Send Test Alert'}
          </button>
        </div>
      </form>
    </div>
  );
};
