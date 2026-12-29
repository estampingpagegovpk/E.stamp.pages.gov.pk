import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Bell,
  BellOff,
  BellRing,
  Bot,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  MailWarning,
  RefreshCw,
  Send,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { PWAInstallButton } from './PWAInstallButton';

export type AdminAlertTarget =
  | 'admin-challans'
  | 'admin-hv-challans'
  | 'admin-vendors'
  | 'admin-stamps'
  | 'admin-email'
  | 'admin-settings';

interface AdminAlertItem {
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
  target: AdminAlertTarget;
  createdAt: string;
  isPending: boolean;
}

interface AdminAlertsResponse {
  counts: {
    pendingChallans: number;
    pendingHvChallans: number;
    pendingVendors: number;
    recentStamps24h: number;
    failedEmails24h: number;
    totalPendingAction: number;
  };
  alerts: AdminAlertItem[];
}

interface PushStatusResponse {
  publicKey: string;
  subscriptionCount: number;
}

interface AdminNotificationBarProps {
  onNavigate: (target: AdminAlertTarget) => void;
}

const DISMISS_KEY = 'estamp_admin_alerts_dismissed_sig';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function getAlertIcon(type: AdminAlertItem['type']) {
  switch (type) {
    case 'challan_paid':
      return <Wallet className="w-4 h-4 text-amber-700 shrink-0" />;
    case 'challan_created':
      return <Wallet className="w-4 h-4 text-[#1a7a3a] shrink-0" />;
    case 'hv_challan_paid':
    case 'hv_challan_created':
      return <Banknote className="w-4 h-4 text-[#145c2c] shrink-0" />;
    case 'vendor_application':
      return <UserPlus className="w-4 h-4 text-blue-700 shrink-0" />;
    case 'email_failed':
      return <MailWarning className="w-4 h-4 text-red-700 shrink-0" />;
    case 'stamp_issued':
    default:
      return <FileCheck2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />;
  }
}

export function AdminNotificationBar({ onNavigate }: AdminNotificationBarProps) {
  const [data, setData] = useState<AdminAlertsResponse | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dismissedSig, setDismissedSig] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) || '';
    } catch {
      return '';
    }
  });

  // Web Push notification state
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadAlerts = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await apiFetch<AdminAlertsResponse>('/api/admin/activity-alerts');
      setData(res);
    } catch {
      // silent retry on next poll
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  const syncPushState = useCallback(async () => {
    const supported =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window;
    setPushSupported(supported);
    if (!supported) return;

    setPushPermission(Notification.permission);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        setPushSubscribed(false);
        return;
      }
      const existing = await reg.pushManager.getSubscription();
      setPushSubscribed(Boolean(existing));
    } catch {
      setPushSubscribed(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts(false);
    void syncPushState();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAlerts(false);
      }
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadAlerts(false);
        void syncPushState();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadAlerts, syncPushState]);

  useEffect(() => {
    if (!pushMessage) return;
    const timer = window.setTimeout(() => setPushMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [pushMessage]);

  const handleEnablePush = async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    setPushMessage(null);
    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== 'granted') {
        setPushMessage({
          kind: 'err',
          text: 'Notifications blocked. Allow Notifications in browser/app settings.',
        });
        return;
      }

      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      }
      await navigator.serviceWorker.ready;

      const status = await apiFetch<PushStatusResponse>('/api/admin/push/status');
      if (!status.publicKey) {
        throw new Error('Server push key is unavailable.');
      }

      const existing = await reg.pushManager.getSubscription();
      const subscription =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.publicKey),
        }));

      await apiFetch('/api/admin/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });

      setPushSubscribed(true);
      setPushMessage({
        kind: 'ok',
        text: 'Push alerts enabled on this device. Tap Test Push to verify.',
      });
    } catch (err) {
      setPushMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not enable push alerts.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setPushMessage(null);
    try {
      const res = await apiFetch<{ ok: boolean; sent: number; failed: number }>(
        '/api/admin/push/test',
        { method: 'POST', body: JSON.stringify({}) },
      );
      if (res.sent > 0) {
        setPushMessage({
          kind: 'ok',
          text: `Test notification sent (${res.sent} device${res.sent > 1 ? 's' : ''}).`,
        });
      } else {
        setPushMessage({
          kind: 'err',
          text: 'No active push devices found. Tap Enable Push Alerts first.',
        });
        setPushSubscribed(false);
      }
    } catch (err) {
      setPushMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to send test alert.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushMessage(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const existing = await reg?.pushManager.getSubscription();
      const endpoint = existing?.endpoint || '';
      if (existing) {
        await existing.unsubscribe();
      }
      if (endpoint) {
        await apiFetch('/api/admin/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint }),
        });
      }
      setPushSubscribed(false);
      setPushMessage({
        kind: 'ok',
        text: 'Push alerts turned off on this device.',
      });
    } catch (err) {
      setPushMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not disable push alerts.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const renderPushControls = () => (
    <div className="flex flex-wrap items-center gap-1.5">
      {pushSupported ? (
        pushSubscribed ? (
          <>
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleTestPush()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-[#1a7a3a] text-[#1a7a3a] rounded hover:bg-[#eef7f0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Send a test push notification to subscribed devices"
            >
              <Send className="w-3 h-3" />
              Test Push
            </button>
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleDisablePush()}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-neutral-300 text-neutral-600 rounded hover:bg-neutral-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Turn off push alerts on this device"
            >
              <BellOff className="w-3 h-3" />
              Turn Off
            </button>
          </>
        ) : pushPermission === 'denied' ? (
          <span
            className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded"
            title="Chrome: Tap lock/tune icon next to URL -> Permissions -> Notifications -> Allow"
          >
            Blocked — Chrome lock icon &gt; Permissions &gt; Notifications &gt; Allow
          </span>
        ) : (
          <button
            type="button"
            disabled={pushBusy}
            onClick={() => void handleEnablePush()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-[#1a7a3a] text-white rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Bell className="w-3 h-3" />
            {pushBusy ? 'Enabling...' : 'Enable Push Alerts'}
          </button>
        )
      ) : null}
      <button
        type="button"
        onClick={() => onNavigate('admin-settings')}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-neutral-300 text-neutral-800 rounded hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
        title="Open Telegram Bot settings"
      >
        <Bot className="w-3 h-3 text-[#1a7a3a]" />
        Telegram Bot
      </button>
      <PWAInstallButton compact />
    </div>
  );

  const renderPushFeedback = () => {
    if (!pushMessage) return null;
    return (
      <p
        className={`text-[11px] font-medium ${
          pushMessage.kind === 'ok' ? 'text-[#1a7a3a]' : 'text-red-700'
        }`}
      >
        {pushMessage.text}
      </p>
    );
  };

  if (!data || data.alerts.length === 0) {
    return (
      <div className="no-print max-w-[1120px] mx-auto mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-neutral-200 rounded-md px-3.5 py-2">
        <div className="flex items-center gap-2 text-[11px] text-neutral-600">
          <BellRing className="w-3.5 h-3.5 text-[#1a7a3a] shrink-0" />
          <span>Admin alerts &amp; app controls</span>
          {renderPushFeedback()}
        </div>
        {renderPushControls()}
      </div>
    );
  }

  const { counts, alerts } = data;
  const topAlert = alerts[0];
  const latestEventId = alerts
    .reduce((best, item) => (item.createdAt > best.createdAt ? item : best), topAlert)
    ?.id || '';
  const signature = `${counts.pendingChallans}|${counts.pendingHvChallans}|${counts.pendingVendors}|${counts.failedEmails24h}|${counts.recentStamps24h}|${topAlert?.id || ''}|${latestEventId}`;

  const hasPending = counts.totalPendingAction > 0 || counts.failedEmails24h > 0;

  // Hide alert summary only if dismissed AND no new event has arrived since dismissal
  if (dismissedSig === signature) {
    return (
      <div className="no-print max-w-[1120px] mx-auto mb-3 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {renderPushControls()}
          <button
            type="button"
            onClick={() => {
              setDismissedSig('');
              try {
                localStorage.removeItem(DISMISS_KEY);
              } catch {
                // ignore
              }
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 hover:text-[#1a7a3a] cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" />
            Show Notifications
            {counts.totalPendingAction > 0 ? ` (${counts.totalPendingAction} pending)` : ''}
          </button>
        </div>
        {renderPushFeedback()}
      </div>
    );
  }

  const handleDismiss = () => {
    setDismissedSig(signature);
    setExpanded(false);
    try {
      localStorage.setItem(DISMISS_KEY, signature);
    } catch {
      // ignore
    }
  };

  const summaryParts: string[] = [];
  if (counts.pendingChallans > 0) {
    summaryParts.push(
      `${counts.pendingChallans} Challan Payment${counts.pendingChallans > 1 ? 's' : ''}`,
    );
  }
  if (counts.pendingHvChallans > 0) {
    summaryParts.push(
      `${counts.pendingHvChallans} High-Value Payment${counts.pendingHvChallans > 1 ? 's' : ''}`,
    );
  }
  if (counts.pendingVendors > 0) {
    summaryParts.push(
      `${counts.pendingVendors} Vendor Application${counts.pendingVendors > 1 ? 's' : ''}`,
    );
  }
  if (counts.failedEmails24h > 0) {
    summaryParts.push(
      `${counts.failedEmails24h} Failed Email${counts.failedEmails24h > 1 ? 's' : ''}`,
    );
  }

  const barTheme = hasPending
    ? 'bg-amber-50 border-amber-400 text-amber-950'
    : 'bg-[#f1faf3] border-[#1a7a3a]/40 text-neutral-900';

  return (
    <div
      className={`no-print max-w-[1120px] mx-auto mb-5 border rounded-md shadow-xs overflow-hidden ${barTheme}`}
    >
      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          {hasPending ? (
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          ) : (
            <BellRing className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-extrabold">
              <span>{hasPending ? 'Action Needed:' : 'Recent Portal Activity:'}</span>
              <span className={hasPending ? 'text-amber-900' : 'text-[#1a7a3a]'}>
                {summaryParts.length > 0
                  ? summaryParts.join(' · ')
                  : `${counts.recentStamps24h} stamp(s) issued in last 24h`}
              </span>
            </div>
            <p className="text-xs text-neutral-800 truncate">
              <strong className="font-semibold">{topAlert.title}:</strong> {topAlert.message}{' '}
              <span className="text-[10.5px] text-neutral-500">
                ({formatRelativeTime(topAlert.createdAt)})
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-center">
          {counts.pendingChallans > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('admin-challans')}
              className="px-2.5 py-1 text-[11px] font-bold bg-[#1a7a3a] text-white rounded hover:bg-[#14612e] cursor-pointer whitespace-nowrap"
            >
              Challans ({counts.pendingChallans})
            </button>
          )}
          {counts.pendingHvChallans > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('admin-hv-challans')}
              className="px-2.5 py-1 text-[11px] font-bold bg-[#145c2c] text-white rounded hover:bg-[#0f4521] cursor-pointer whitespace-nowrap"
            >
              High-Value ({counts.pendingHvChallans})
            </button>
          )}
          {counts.pendingVendors > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('admin-vendors')}
              className="px-2.5 py-1 text-[11px] font-bold bg-blue-700 text-white rounded hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              Applications ({counts.pendingVendors})
            </button>
          )}
          {!hasPending && (
            <button
              type="button"
              onClick={() => onNavigate(topAlert.target)}
              className="px-2.5 py-1 text-[11px] font-bold bg-[#1a7a3a] text-white rounded hover:bg-[#14612e] cursor-pointer whitespace-nowrap"
            >
              Open
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-neutral-300 text-neutral-800 rounded hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
          >
            {expanded ? (
              <>
                Hide <ChevronUp className="w-3 h-3" />
              </>
            ) : (
              <>
                All ({alerts.length}) <ChevronDown className="w-3 h-3" />
              </>
            )}
          </button>

          <button
            type="button"
            title="Refresh alerts"
            onClick={() => void loadAlerts(true)}
            className="p-1 bg-white border border-neutral-300 text-neutral-700 rounded hover:bg-neutral-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            title="Dismiss until new activity"
            onClick={handleDismiss}
            className="p-1 bg-white border border-neutral-300 text-neutral-600 rounded hover:bg-neutral-50 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile Push Notification & Install Controls Row */}
      <div className="px-4 py-2 bg-white/75 border-t border-black/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-700">
          <span className="font-semibold text-neutral-800">
            Mobile Push Alerts:{' '}
            <span className={pushSubscribed ? 'text-[#1a7a3a]' : 'text-neutral-500'}>
              {pushSubscribed ? 'On' : 'Off'}
            </span>
          </span>
          {renderPushFeedback()}
        </div>
        {renderPushControls()}
      </div>

      {expanded && (
        <div className="bg-white border-t border-neutral-200 max-h-72 overflow-y-auto divide-y divide-neutral-100">
          {alerts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.target);
                setExpanded(false);
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-neutral-50 flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="mt-0.5">{getAlertIcon(item.type)}</div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-neutral-900">
                    {item.title}
                    {item.isPending && (
                      <span className="ml-2 text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        Pending
                      </span>
                    )}
                  </p>
                  <p className="text-[11.5px] text-neutral-700 break-words">{item.message}</p>
                </div>
              </div>
              <span className="text-[10.5px] font-mono text-neutral-400 shrink-0 whitespace-nowrap pt-0.5">
                {formatRelativeTime(item.createdAt)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
