import React, { useState } from 'react';
import { Loader2, Power, PowerOff } from 'lucide-react';
import { apiFetch } from '../api';
import { PortalConfig } from '../types';

interface SiteStatusControlProps {
  config: PortalConfig;
  onConfigUpdated: (next: PortalConfig) => void;
}

export const SiteStatusControl: React.FC<SiteStatusControlProps> = ({
  config,
  onConfigUpdated,
}) => {
  const isOffline = Boolean(config.siteOffline);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [targetOffline, setTargetOffline] = useState(false);
  const [message, setMessage] = useState(
    config.siteOfflineMessage ||
      'The e-Stamping Portal is temporarily offline for scheduled maintenance. Please check back shortly.',
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const openConfirm = (nextOffline: boolean) => {
    setTargetOffline(nextOffline);
    setMessage(
      config.siteOfflineMessage ||
        'The e-Stamping Portal is temporarily offline for scheduled maintenance. Please check back shortly.',
    );
    setFeedback(null);
    setConfirmOpen(true);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; config: PortalConfig }>(
        '/api/admin/site-status',
        {
          method: 'PUT',
          body: JSON.stringify({
            offline: targetOffline,
            message: message.trim(),
          }),
        },
      );
      onConfigUpdated(res.config);
      setConfirmOpen(false);
      setFeedback({
        kind: 'ok',
        text: targetOffline
          ? 'Website stopped immediately. All vendor and public access is paused until you turn it back ON.'
          : 'Website is now live again. Vendors and visitors can access the portal normally.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to update website status.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className={`portal-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isOffline ? 'border-red-300 bg-red-50/70' : 'border-[#dce2de] bg-white'
        }`}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-semibold text-[#1f2924]">Portal Availability:</span>
            <span className={`font-semibold ${isOffline ? 'text-red-700' : 'text-[#1a7a3a]'}`}>
              {isOffline ? 'Offline (Stopped)' : 'Online (Live)'}
            </span>
            {isOffline && config.siteOfflineAt && (
              <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                · since {new Date(config.siteOfflineAt).toLocaleString()}
              </span>
            )}
          </div>
          <p className="text-[11.5px] text-neutral-600">
            {isOffline
              ? 'Vendors and public visitors currently see the maintenance notice. Only Admin can sign in.'
              : 'Stop the website instantly anytime for maintenance, then bring it back online with one click.'}
          </p>
          {feedback && (
            <p
              className={`text-[11.5px] font-medium pt-0.5 ${
                feedback.kind === 'ok' ? 'text-[#1a7a3a]' : 'text-red-700'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => openConfirm(!isOffline)}
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded whitespace-nowrap shrink-0 cursor-pointer ${
            isOffline
              ? 'bg-[#1a7a3a] text-white hover:bg-[#145e2d]'
              : 'bg-white border border-red-300 text-red-700 hover:bg-red-50'
          }`}
        >
          {isOffline ? (
            <>
              <Power className="w-3.5 h-3.5" />
              Turn Website ON
            </>
          ) : (
            <>
              <PowerOff className="w-3.5 h-3.5" />
              Stop Website (OFF)
            </>
          )}
        </button>
      </div>

      {confirmOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleConfirm(e)}
            className="bg-white border border-[#dce2de] rounded-md max-w-md w-full p-5 shadow-lg space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#1f2924]">
                {targetOffline ? 'Stop Website Immediately?' : 'Bring Website Back Online?'}
              </h2>
              <p className="text-xs text-neutral-600 leading-relaxed">
                {targetOffline
                  ? 'All active vendor sessions will be paused immediately and visitors will see an offline notice. Your Admin access will remain open so you can turn the website back ON anytime.'
                  : 'The portal will reopen immediately for all active vendors and public QR verification visitors.'}
              </p>
            </div>

            {targetOffline && (
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#1f2924]">
                  Offline Message (shown to visitors)
                </label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={320}
                  disabled={busy}
                  className="w-full px-3 py-2 text-xs border border-[#dce2de] rounded bg-white text-[#1f2924]"
                />
              </div>
            )}

            {feedback?.kind === 'err' && (
              <p className="text-xs font-medium text-red-700">{feedback.text}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e8ece9]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-white border border-[#dce2de] rounded hover:bg-neutral-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded disabled:opacity-60 cursor-pointer ${
                  targetOffline
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#1a7a3a] hover:bg-[#145e2d]'
                }`}
              >
                {busy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {targetOffline ? 'Stopping...' : 'Starting...'}
                  </>
                ) : targetOffline ? (
                  'Confirm Stop Website'
                ) : (
                  'Confirm Turn ON'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
