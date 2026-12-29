import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Printer, Search, ShieldAlert, XCircle } from 'lucide-react';
import { apiFetch } from '../api';
import { COPY } from '../i18n';
import { Language, StampRecord, StampTemplateConfig } from '../types';
import { downloadHighValueStampPdf } from '../utils/highValueStampPdf';
import { downloadStampPdf } from '../utils/stampPdf';
import { HighValueStampDocument } from './HighValueStampDocument';
import { StampDocument } from './StampDocument';

interface VerifyStampViewProps {
  initialStampId?: string;
  lang: Language;
  stampTemplate?: StampTemplateConfig;
  highStampTemplate?: StampTemplateConfig;
}

export function VerifyStampView({
  initialStampId = '',
  lang,
  stampTemplate,
  highStampTemplate,
}: VerifyStampViewProps) {
  const t = COPY[lang];
  const [queryId, setQueryId] = useState(initialStampId);
  const [loading, setLoading] = useState(false);
  const [searchedId, setSearchedId] = useState('');
  const [stamp, setStamp] = useState<StampRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [hvPageCount, setHvPageCount] = useState(1);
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

  const handleDownloadPdf = async () => {
    if (!stamp || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      if (stamp.isHighValue && stamp.highValueChallan) {
        await downloadHighValueStampPdf(stamp.highValueChallan, hvPageCount, highStampTemplate);
      } else {
        await downloadStampPdf(stamp, stampTemplate);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!stamp) return;
    const prevTitle = document.title;
    document.title = `e-Stamping_${stamp.id}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <div className="space-y-6">
      <div className="no-print portal-form-section">
        <div className="portal-form-header text-center">
          {t.verifyTileTitle}
        </div>
        <form onSubmit={handleSubmit} className="max-w-2xl mx-auto p-5 sm:p-6">
          <label className="block font-sans text-xs font-bold text-[#2b342f] mb-1.5">
            {lang === 'ur' ? 'اسٹامپ سیریل نمبر درج کریں' : 'Enter Stamp Serial Number (PID)'}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="e.g. PB-LHR-..."
              className="flex-1 px-3 py-2.5 text-sm font-mono uppercase bg-white border border-[#c8ceca] rounded-[3px] focus:outline-none focus:border-[#15803d]"
            />
            <button
              type="submit"
              disabled={loading || !queryId.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#15803d] rounded-[3px] hover:bg-[#116430] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {loading ? t.loading : lang === 'ur' ? 'تلاش کریں' : 'VERIFY'}
            </button>
          </div>
          {validationError && (
            <p className="mt-2 text-xs text-red-700">{validationError}</p>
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
        <div
          className={`${
            stamp.isHighValue && stamp.highValueChallan ? 'max-w-[760px]' : 'max-w-[700px]'
          } mx-auto space-y-3`}
        >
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
                  {stamp.id} · Rs {stamp.amount.toLocaleString()}/- · {stamp.applicantName} ·{' '}
                  {stamp.issueDateDisplay}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {stamp.isHighValue && stamp.highValueChallan && (
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 bg-neutral-50 border border-neutral-300 rounded px-2 py-1">
                  <span>Pages:</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={String(hvPageCount)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setHvPageCount(Math.max(1, Math.min(20, Number(d) || 1)));
                    }}
                    className="w-11 text-center font-sans tabular-nums font-bold text-neutral-900 bg-white border border-neutral-300 rounded px-1 py-0.5 focus:outline-none focus:border-[#1a7a3a]"
                  />
                </label>
              )}
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print A4
              </button>
            </div>
          </div>

          {stamp.isHighValue && stamp.highValueChallan ? (
            <HighValueStampDocument
              challan={stamp.highValueChallan}
              pageCount={hvPageCount}
              template={highStampTemplate}
            />
          ) : (
            <StampDocument stamp={stamp} template={stampTemplate} />
          )}
        </div>
      )}
    </div>
  );
}
