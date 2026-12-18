import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Printer, Search, ShieldAlert, XCircle } from 'lucide-react';
import { apiFetch } from '../api';
import { COPY } from '../i18n';
import { Language, StampRecord } from '../types';
import { StampDocument } from './StampDocument';

interface VerifyStampViewProps {
  initialStampId?: string;
  lang: Language;
}

export function VerifyStampView({ initialStampId = '', lang }: VerifyStampViewProps) {
  const t = COPY[lang];
  const [queryId, setQueryId] = useState(initialStampId);
  const [loading, setLoading] = useState(false);
  const [searchedId, setSearchedId] = useState('');
  const [stamp, setStamp] = useState<StampRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [validationError, setValidationError] = useState('');

  const lookupStamp = async (rawId: string) => {
    const cleanId = rawId.trim().toUpperCase();
    setValidationError('');
    if (!cleanId) return;
    if (!/^[A-Z0-9_-]{3,64}$/.test(cleanId)) {
      setValidationError(
        lang === 'ur'
          ? 'اسٹامپ سیریل نمبر کا فارمیٹ درست نہیں ہے۔'
          : 'Invalid Stamp Serial format.',
      );
      return;
    }

    setLoading(true);
    setNotFound(false);
    setStamp(null);
    setSearchedId(cleanId);

    try {
      const res = await apiFetch<{ stamp: StampRecord }>(
        `/api/stamps/verify/${encodeURIComponent(cleanId)}`,
      );
      setStamp(res.stamp);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialStampId) {
      setQueryId(initialStampId);
      void lookupStamp(initialStampId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStampId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void lookupStamp(queryId);
  };

  const handleCopyLink = async () => {
    if (!stamp) return;
    const url = `${window.location.origin}/zameen.gov/${encodeURIComponent(stamp.id)}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-neutral-200 rounded p-5 sm:p-6">
        <h2 className="text-lg font-bold text-[#222] text-center mb-4">
          {t.verifyTileTitle}
        </h2>
        <form onSubmit={handleSubmit} className="max-w-2xl mx-auto">
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            {lang === 'ur' ? 'اسٹامپ سیریل نمبر درج کریں' : 'Search Stamp Serial'}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="Enter Stamp Serial (PID)"
              className="flex-1 px-3 py-2.5 text-sm font-mono uppercase bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
            />
            <button
              type="submit"
              disabled={loading || !queryId.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {loading ? t.loading : lang === 'ur' ? 'تلاش کریں' : 'SEARCH'}
            </button>
          </div>
          {validationError && (
            <p className="mt-2 text-xs text-red-600">{validationError}</p>
          )}
        </form>
      </div>

      {loading && (
        <div className="no-print bg-white border border-neutral-200 rounded p-8 text-center text-sm text-neutral-600">
          {t.loading}
        </div>
      )}

      {!loading && notFound && (
        <div className="no-print bg-white border border-red-300 rounded p-5 flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-red-800">{t.notFoundTitle}</h3>
            <p className="text-xs text-red-700 mt-1">
              {t.notFoundDesc}{' '}
              <span className="font-mono font-bold">{searchedId}</span>
            </p>
          </div>
        </div>
      )}

      {!loading && stamp && (
        <div className="max-w-[680px] mx-auto space-y-3">
          <div className="no-print bg-white border border-neutral-200 rounded p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              {stamp.status === 'valid' ? (
                <CheckCircle2 className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p
                  className={`text-sm font-bold ${
                    stamp.status === 'valid' ? 'text-[#1a7a3a]' : 'text-red-700'
                  }`}
                >
                  {stamp.status === 'valid' ? t.validBadge : t.cancelledBadge}
                </p>
                <p className="text-xs text-neutral-600 mt-0.5 font-mono tabular-nums">
                  {stamp.id} · Rs {stamp.amount}/- · {stamp.applicantName} · {stamp.issueDateDisplay}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#1a7a3a]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t.copied : t.copyLinkBtn}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.printPdfBtn}
              </button>
            </div>
          </div>

          <StampDocument stamp={stamp} />
        </div>
      )}
    </div>
  );
}
