import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  QrCode,
  Search,
  Send,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { COPY } from '../i18n';
import {
  CHALLAN_RATES,
  ChallanRequest,
  Language,
  PortalConfig,
  SlipExtractedDetails,
  VendorProfile,
} from '../types';
import {
  downloadChallanSlipPdf,
  downloadChallanStatementPdf,
  formatChallanStampSummary,
} from '../utils/statementPdf';
import { extractSlipDetailsWithOcr } from '../utils/parseSlipOcr';
import { ChallanSlipDocument } from './ChallanSlipDocument';
import { LoadMoreBar } from './LoadMoreBar';

interface VendorChallanViewProps {
  vendor: VendorProfile;
  config: PortalConfig;
  lang: Language;
  initialMode?: 'create' | 'track';
}

function compressSlipImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 850;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function VendorChallanView({
  vendor,
  config,
  lang,
  initialMode = 'create',
}: VendorChallanViewProps) {
  const t = COPY[lang];
  const [mode, setMode] = useState<'create' | 'track'>(initialMode);

  // Per-denomination quantities (100, 200, 300 ONLY)
  const [qty100, setQty100] = useState<number>(1);
  const [qty200, setQty200] = useState<number>(0);
  const [qty300, setQty300] = useState<number>(0);
  const [note, setNote] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Active generated or opened challan (with Slip + Pay form if unpaid)
  const [activeChallan, setActiveChallan] = useState<ChallanRequest | null>(null);

  // Payment submission state (used ONLY after Challan 32-A is generated)
  const isCardMode = config.paymentMode === 'card';
  const effectiveQr = (activeChallan?.paymentQrForAmount || config.paymentQrImage || '').trim();
  const hasQr = Boolean(effectiveQr);
  const paymentTillId = config.showPaymentTillId ? (config.paymentTillId || '').trim() : '';
  const [tillCopied, setTillCopied] = useState(false);
  const hasOptionalBankFields = Boolean(
    config.showAccountDetails &&
      !isCardMode &&
      (config.bankName?.trim() ||
        config.accountTitle?.trim() ||
        config.accountNumber?.trim() ||
        config.iban?.trim()),
  );
  const [transactionId, setTransactionId] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [paymentMethodInput, setPaymentMethodInput] = useState('');
  const [detectedAmountInput, setDetectedAmountInput] = useState('');
  const [slipImage, setSlipImage] = useState('');
  const [slipName, setSlipName] = useState('');
  const [slipDetails, setSlipDetails] = useState<SlipExtractedDetails | null>(null);
  const [parsingSlip, setParsingSlip] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [parseSlipError, setParseSlipError] = useState('');
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);
  const [paidSuccessMsg, setPaidSuccessMsg] = useState('');

  // Confirmed Cancel Modal state
  const [cancelTarget, setCancelTarget] = useState<ChallanRequest | null>(null);
  const [cancelConfirmedTick, setCancelConfirmedTick] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const [challans, setChallans] = useState<ChallanRequest[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Track tab search & filters
  const [trackQuery, setTrackQuery] = useState('');
  const [trackStatus, setTrackStatus] = useState<
    'all' | 'unpaid' | 'pending' | 'approved' | 'rejected' | 'cancelled'
  >('all');
  const [trackFrom, setTrackFrom] = useState('');
  const [trackTo, setTrackTo] = useState('');

  const [loadingMore, setLoadingMore] = useState(false);
  const [totalChallans, setTotalChallans] = useState(0);
  const [hasMoreChallans, setHasMoreChallans] = useState(false);
  const [nextOffsetChallans, setNextOffsetChallans] = useState(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const loadChallans = async (append = false) => {
    const offset = append ? nextOffsetChallans : 0;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoadingList(true);
    }
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (trackStatus !== 'all') qs.set('status', trackStatus);
      if (trackQuery.trim()) qs.set('q', trackQuery.trim());
      if (trackFrom) qs.set('from', trackFrom);
      if (trackTo) qs.set('to', trackTo);
      const res = await apiFetch<{
        challans: ChallanRequest[];
        total?: number;
        hasMore?: boolean;
        nextOffset?: number;
      }>(`/api/vendor/challans?${qs.toString()}`);
      setChallans((prev) => (append ? [...prev, ...res.challans] : res.challans));
      setTotalChallans(res.total ?? (append ? challans.length + res.challans.length : res.challans.length));
      setHasMoreChallans(Boolean(res.hasMore));
      setNextOffsetChallans(res.nextOffset ?? offset + res.challans.length);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingList(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const delay = trackQuery.trim() ? 250 : 0;
    const id = window.setTimeout(() => {
      void loadChallans(false);
    }, delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackStatus, trackQuery, trackFrom, trackTo]);

  const rate100 = config.rate100 && config.rate100 > 0 ? config.rate100 : CHALLAN_RATES[100];
  const rate200 = config.rate200 && config.rate200 > 0 ? config.rate200 : CHALLAN_RATES[200];
  const rate300 = config.rate300 && config.rate300 > 0 ? config.rate300 : CHALLAN_RATES[300];

  const sub100 = Math.max(0, qty100) * rate100;
  const sub200 = Math.max(0, qty200) * rate200;
  const sub300 = Math.max(0, qty300) * rate300;
  const totalPayable = sub100 + sub200 + sub300;
  const totalStamps = Math.max(0, qty100) + Math.max(0, qty200) + Math.max(0, qty300);

  const openChallanSlip = (ch: ChallanRequest) => {
    setActiveChallan(ch);
    setPayError('');
    setPaidSuccessMsg('');
    setTransactionId('');
    setSenderAccount('');
    setPaymentMethodInput('');
    setDetectedAmountInput('');
    setSlipImage('');
    setSlipName('');
    setSlipDetails(null);
    setOcrProgress(0);
    setParseSlipError('');
    setShowManualFallback(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGenerateChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (totalPayable <= 0) {
      setError('Select at least 1 stamp (Rs 100, 200, or 300).');
      return;
    }

    setGenerating(true);
    try {
      const res = await apiFetch<{ challan: ChallanRequest }>('/api/vendor/challans', {
        method: 'POST',
        body: JSON.stringify({
          qty100: Math.max(0, Math.floor(qty100)),
          qty200: Math.max(0, Math.floor(qty200)),
          qty300: Math.max(0, Math.floor(qty300)),
          note: note.trim(),
        }),
      });
      setChallans((prev) => [res.challan, ...prev]);
      setNote('');
      openChallanSlip(res.challan);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate Challan 32-A.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPayError('');
    setParseSlipError('');
    setSlipDetails(null);
    setShowManualFallback(false);
    setTransactionId('');
    setSenderAccount('');
    setPaymentMethodInput('');
    setDetectedAmountInput('');
    setOcrProgress(0);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressSlipImage(file);
      setSlipImage(compressed);
      setSlipName(file.name);
      if (activeChallan && activeChallan.status === 'unpaid') {
        setParsingSlip(true);
        try {
          // Local browser OCR — NO API key required
          const extracted = await extractSlipDetailsWithOcr(file, (pct) => setOcrProgress(pct));

          // Immediately autofill amount, sender name, and payment method
          if (extracted.bankOrApp) {
            setPaymentMethodInput(extracted.bankOrApp);
          }
          if (extracted.amount !== null && extracted.amount !== undefined) {
            setDetectedAmountInput(String(extracted.amount));
          }
          if (extracted.senderName) {
            setSenderAccount(extracted.senderName);
          } else if (extracted.senderNumber) {
            setSenderAccount(extracted.senderNumber);
          }
          if (extracted.transactionId) {
            setTransactionId(extracted.transactionId);
          }

          let finalDetails: SlipExtractedDetails = extracted;
          const hasAnyField =
            Boolean(extracted.bankOrApp) ||
            extracted.amount !== null ||
            Boolean(extracted.senderName) ||
            Boolean(extracted.senderNumber) ||
            Boolean(extracted.transactionId) ||
            Boolean(extracted.recipientName) ||
            Boolean(extracted.recipientAccount);

          if (hasAnyField) {
            // Optional keyless server check against active Base QR recipient
            try {
              const res = await apiFetch<{ ok: boolean; details: SlipExtractedDetails | null }>(
                `/api/vendor/challans/${encodeURIComponent(activeChallan.id)}/parse-slip`,
                {
                  method: 'POST',
                  body: JSON.stringify({ slipDetails: extracted }),
                },
              );
              if (res.details) {
                finalDetails = res.details;
              }
            } catch {
              // Keep local OCR autofill even if server check fails
            }
            setSlipDetails(finalDetails);
            if (finalDetails.recipientCheck === 'mismatch') {
              setShowManualFallback(true);
            }
          } else {
            setSlipDetails(extracted);
            setParseSlipError(
              'Slip text was unclear. Please check or fill Amount, Sender Name, Bank / Payment Method, and Transaction ID above.',
            );
            setShowManualFallback(true);
          }
        } catch (parseErr) {
          setParseSlipError(
            parseErr instanceof Error
              ? parseErr.message
              : 'Could not read slip details automatically. Please enter them manually below.',
          );
          setShowManualFallback(true);
        } finally {
          setParsingSlip(false);
          setOcrProgress(0);
        }
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Could not read slip image.');
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallan || activeChallan.status !== 'unpaid') return;

    setPayError('');
    setPaidSuccessMsg('');

    if (!slipImage && !transactionId.trim()) {
      setPayError(
        isCardMode
          ? 'Please upload your payment receipt for proof.'
          : 'Please upload your payment slip for proof.',
      );
      return;
    }

    if (slipDetails?.recipientCheck === 'mismatch' && !transactionId.trim()) {
      setPayError(
        'Payment slip is not valid. Please upload the correct slip or enter the Transaction ID manually.',
      );
      setShowManualFallback(true);
      return;
    }

    const parsedManualAmount = Number(String(detectedAmountInput).replace(/[, ]+/g, ''));
    const effectiveAmount =
      Number.isFinite(parsedManualAmount) && parsedManualAmount > 0
        ? parsedManualAmount
        : slipDetails?.amount ?? null;
    const effectiveMethod = isCardMode
      ? 'Card Payment (Online Checkout)'
      : paymentMethodInput.trim() || slipDetails?.bankOrApp || 'Scan to Pay (QR Code)';
    const effectiveSender = senderAccount.trim() || slipDetails?.senderName || '';

    const mergedSlipDetails: SlipExtractedDetails | null =
      slipDetails || effectiveAmount !== null || effectiveSender || paymentMethodInput.trim()
        ? {
            bankOrApp: paymentMethodInput.trim() || slipDetails?.bankOrApp || '',
            amount: effectiveAmount,
            transactionId: transactionId.trim() || slipDetails?.transactionId || '',
            senderName: effectiveSender,
            senderNumber: slipDetails?.senderNumber || '',
            recipientName: slipDetails?.recipientName || '',
            recipientAccount: slipDetails?.recipientAccount || '',
            recipientBank: slipDetails?.recipientBank || '',
            paymentDateTime: slipDetails?.paymentDateTime || '',
            statusText: slipDetails?.statusText || '',
            notes: slipDetails?.notes || '',
            extractedAt: slipDetails?.extractedAt || new Date().toISOString(),
          }
        : null;

    setPaying(true);
    try {
      const res = await apiFetch<{ challan: ChallanRequest }>(
        `/api/vendor/challans/${encodeURIComponent(activeChallan.id)}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({
            paymentMethod: effectiveMethod,
            transactionId: transactionId.trim(),
            senderAccount: effectiveSender,
            slipImage,
            slipDetails: mergedSlipDetails,
          }),
        },
      );
      setChallans((prev) => prev.map((c) => (c.id === res.challan.id ? res.challan : c)));
      setActiveChallan(res.challan);
      setTransactionId('');
      setSenderAccount('');
      setPaymentMethodInput('');
      setDetectedAmountInput('');
      setSlipImage('');
      setSlipName('');
      setSlipDetails(null);
      setOcrProgress(0);
      setParseSlipError('');
      setShowManualFallback(false);
      setPaidSuccessMsg(
        `Proof submitted for Challan ${res.challan.id}. Verification takes up to 2 days (48 hours).`,
      );
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Payment submission failed.');
    } finally {
      setPaying(false);
    }
  };

  const openCancelDialog = (ch: ChallanRequest) => {
    setCancelTarget(ch);
    setCancelConfirmedTick(false);
    setCancelError('');
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelConfirmedTick) return;
    setCancelError('');
    setCancelling(true);
    try {
      const minDelay = new Promise((r) => setTimeout(r, 750));
      const [res] = await Promise.all([
        apiFetch<{ ok: boolean; challan: ChallanRequest }>(
          `/api/vendor/challans/${encodeURIComponent(cancelTarget.id)}/cancel`,
          {
            method: 'POST',
            body: JSON.stringify({ confirmed: true }),
          },
        ),
        minDelay,
      ]);
      setChallans((prev) => prev.map((c) => (c.id === res.challan.id ? res.challan : c)));
      if (activeChallan?.id === res.challan.id) {
        setActiveChallan(null);
      }
      setCancelTarget(null);
      setCancelConfirmedTick(false);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Could not cancel challan.');
    } finally {
      setCancelling(false);
    }
  };

  const handlePrintPdf = (challanId: string) => {
    const prevTitle = document.title;
    document.title = `Challan_32A_${challanId}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const unpaidChallans = challans.filter((c) => c.status === 'unpaid');

  const filteredChallans = challans.filter((c) => {
    if (trackStatus !== 'all' && c.status !== trackStatus) return false;
    const isoDay = c.createdAt.slice(0, 10);
    if (trackFrom && isoDay < trackFrom) return false;
    if (trackTo && isoDay > trackTo) return false;
    if (trackQuery.trim()) {
      const q = trackQuery.trim().toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.transactionId.toLowerCase().includes(q) ||
        c.paymentMethod.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Confirmed Cancellation Modal */}
      {cancelTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => !cancelling && setCancelTarget(null)}
        >
          <form
            onSubmit={handleConfirmCancel}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-300 rounded-md shadow-lg max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start gap-2.5 border-b border-neutral-200 pb-3">
              <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Cancel Saved Challan 32-A
                </h3>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Confirm below to cancel and discard this challan.
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded p-3 text-xs space-y-1 font-mono tabular-nums">
              <p>
                <span className="font-sans text-neutral-500">Challan ID:</span>{' '}
                <strong className="text-neutral-900">{cancelTarget.id}</strong>
              </p>
              <p>
                <span className="font-sans text-neutral-500">Stamps:</span>{' '}
                {formatChallanStampSummary(cancelTarget)}
              </p>
              <p>
                <span className="font-sans text-neutral-500">Payable:</span>{' '}
                <strong>Rs {cancelTarget.totalAmount.toLocaleString()}/-</strong>
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-red-50/70 border border-red-200 rounded text-xs text-neutral-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cancelConfirmedTick}
                disabled={cancelling}
                onChange={(e) => setCancelConfirmedTick(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that I want to cancel this Challan 32-A permanently.
              </span>
            </label>

            {cancelError && <p className="text-xs font-bold text-red-700">{cancelError}</p>}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer disabled:opacity-50"
              >
                Keep Challan
              </button>
              <button
                type="submit"
                disabled={!cancelConfirmedTick || cancelling}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-700 rounded hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {cancelling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Cancelling Challan...
                  </>
                ) : (
                  'Confirm Cancel Challan'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Active Generated / Selected Challan 32-A Slip View (Payment Details Shown ONLY Here) */}
      {activeChallan ? (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-neutral-200 rounded-md p-4">
            <button
              type="button"
              onClick={() => setActiveChallan(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Challans
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {activeChallan.status === 'unpaid' && (
                <button
                  type="button"
                  onClick={() => openCancelDialog(activeChallan)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancel Challan
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadChallanSlipPdf(activeChallan, config, vendor.officeLocation)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => handlePrintPdf(activeChallan.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print A4
              </button>
            </div>
          </div>

          {paidSuccessMsg && (
            <div className="no-print p-3.5 bg-emerald-50 border border-emerald-300 rounded text-xs text-emerald-950 font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />
              <span>{paidSuccessMsg}</span>
            </div>
          )}

          {/* Scan to Pay & Upload the Slip (shown only for unpaid challans after generation) */}
          {activeChallan.status === 'unpaid' && (
            <div className="no-print bg-white border-2 border-neutral-300 rounded-md overflow-hidden max-w-[780px] mx-auto shadow-xs">
              <div className="bg-[#1a7a3a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold uppercase tracking-wide">
                    {isCardMode ? 'Online Payment & Receipt Submission' : 'Scan to Pay'}
                  </h3>
                  <p className="text-[11px] text-white/90 font-mono">
                    Challan No: {activeChallan.id}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <span className="block text-[10px] uppercase tracking-wider text-white/80">
                    Total Payable
                  </span>
                  <strong className="text-base font-extrabold">
                    Rs {activeChallan.totalAmount.toLocaleString()}/-
                  </strong>
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {!isCardMode ? (
                  <div className="flex flex-col items-center text-center bg-[#f8fbf9] border border-[#b7d9bf] rounded-md px-5 py-5 space-y-3">
                    <span className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#1a7a3a]">
                      Scan to Pay
                    </span>

                    {hasQr ? (
                      <div className="p-2.5 bg-white border-2 border-[#1a7a3a] rounded shadow-xs">
                        <img
                          src={effectiveQr}
                          alt="Scan to Pay QR Code"
                          className="w-44 h-44 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-44 h-44 border-2 border-dashed border-neutral-300 bg-white rounded flex flex-col items-center justify-center gap-2 text-neutral-500 px-4">
                        <QrCode className="w-10 h-10 text-neutral-400" />
                        <span className="text-[11px] font-medium leading-snug">
                          QR Code is printed on the Challan once uploaded
                        </span>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-neutral-700">
                        Pay exact amount using any banking or wallet app
                      </p>
                      <p className="font-mono text-base font-extrabold text-[#1a7a3a] tabular-nums">
                        Rs {activeChallan.totalAmount.toLocaleString()}/-
                      </p>
                    </div>

                    {paymentTillId && (
                      <div className="w-full max-w-md bg-amber-50 border border-amber-300 rounded-md px-3.5 py-2.5 text-center space-y-1.5">
                        <p className="text-[11px] font-bold text-amber-900">
                          If QR won&apos;t work, use this Till ID:
                        </p>
                        <div className="flex items-center justify-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-extrabold text-neutral-900 bg-white border border-amber-300 rounded px-2.5 py-1 select-all">
                            {paymentTillId}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(paymentTillId).catch(() => {});
                              setTillCopied(true);
                              setTimeout(() => setTillCopied(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-amber-900 bg-white border border-amber-400 rounded hover:bg-amber-100 cursor-pointer"
                          >
                            {tillCopied ? (
                              <>
                                <Check className="w-3 h-3 text-[#1a7a3a]" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] font-semibold text-amber-800">
                          If using Till ID, send the exact amount:{' '}
                          <span className="font-mono font-bold">
                            Rs {activeChallan.totalAmount.toLocaleString()}/-
                          </span>
                        </p>
                      </div>
                    )}

                    {hasOptionalBankFields && (
                      <div className="w-full max-w-md text-left bg-white border border-neutral-300 rounded p-3 text-xs grid grid-cols-[118px_1fr] gap-y-1">
                        {config.bankName?.trim() && (
                          <>
                            <span className="text-neutral-500 font-semibold">Bank / Service :</span>
                            <span className="font-bold text-neutral-900">{config.bankName}</span>
                          </>
                        )}
                        {config.accountTitle?.trim() && (
                          <>
                            <span className="text-neutral-500 font-semibold">Account Title :</span>
                            <span className="font-bold text-neutral-900">
                              {config.accountTitle}
                            </span>
                          </>
                        )}
                        {config.accountNumber?.trim() && (
                          <>
                            <span className="text-neutral-500 font-semibold">Account No. :</span>
                            <span className="font-mono font-bold text-neutral-900 tabular-nums">
                              {config.accountNumber}
                            </span>
                          </>
                        )}
                        {config.iban?.trim() && (
                          <>
                            <span className="text-neutral-500 font-semibold">IBAN / Raast :</span>
                            <span className="font-mono font-semibold text-neutral-900 break-all">
                              {config.iban}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f8fbf9] border border-[#b7d9bf] rounded-md p-4">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-neutral-900">
                        {config.cardPaymentTitle || 'Online Debit / Credit Card Checkout'}
                      </p>
                      <p className="text-[11px] text-neutral-600">
                        Complete payment of{' '}
                        <strong className="font-mono text-[#1a7a3a]">
                          Rs {activeChallan.totalAmount.toLocaleString()}/-
                        </strong>{' '}
                        and upload your payment slip for proof below.
                      </p>
                    </div>
                    {config.cardCheckoutUrl && /^https:\/\//i.test(config.cardCheckoutUrl) && (
                      <a
                        href={config.cardCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] shrink-0"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Pay Rs {activeChallan.totalAmount.toLocaleString()}/-
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {/* Upload Your Payment Slip for Proof directly underneath Scan to Pay */}
                <form
                  onSubmit={handleSubmitPayment}
                  className="border-t border-neutral-200 pt-5 space-y-4"
                >
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-neutral-900">
                      Upload Your Payment Slip for Proof
                    </h4>
                    <p className="text-xs text-neutral-600">
                      This slip is collected for proof only — uploading a slip does not
                      automatically confirm the transaction. Manual verification takes up to{' '}
                      <strong>2 days (48 hours)</strong>.
                    </p>
                    {paymentTillId && (
                      <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                        If you paid using Till ID ({paymentTillId}), please send the exact amount (
                        <strong className="font-mono">
                          Rs {activeChallan.totalAmount.toLocaleString()}/-
                        </strong>
                        ).
                      </p>
                    )}
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 px-4 py-6 text-center bg-neutral-50 border-2 border-dashed border-[#1a7a3a]/60 rounded-md cursor-pointer hover:bg-[#f4fbf6] transition-colors">
                    <Upload className="w-6 h-6 text-[#1a7a3a]" />
                    <span className="text-xs font-bold text-neutral-900">
                      {slipName || 'Upload Your Payment Slip for Proof (JPG / PNG)'}
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Attach your payment screenshot as proof only (review takes up to 2 days)
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSlipFileChange}
                      className="hidden"
                    />
                  </label>

                  {slipImage && (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-3 p-2.5 bg-neutral-50 border border-neutral-300 rounded">
                        <ImageIcon className="w-4 h-4 text-[#1a7a3a] shrink-0" />
                        <img
                          src={slipImage}
                          alt="Uploaded slip preview"
                          className="h-16 w-auto rounded border border-neutral-300 object-contain bg-white"
                        />
                        <div className="min-w-0">
                          <span className="block text-xs font-medium text-neutral-700 truncate">
                            {slipName}
                          </span>
                          {parsingSlip && (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1a7a3a] mt-0.5">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Reading slip locally{ocrProgress > 0 ? `... ${ocrProgress}%` : '...'}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSlipImage('');
                            setSlipName('');
                            setSlipDetails(null);
                            setOcrProgress(0);
                            setParseSlipError('');
                            setShowManualFallback(false);
                            setTransactionId('');
                            setSenderAccount('');
                            setPaymentMethodInput('');
                            setDetectedAmountInput('');
                          }}
                          className="text-xs font-semibold text-red-700 underline ml-auto cursor-pointer shrink-0"
                        >
                          Remove Slip
                        </button>
                      </div>

                      {slipDetails && slipDetails.recipientCheck === 'mismatch' && (
                        <div className="p-3 bg-red-50 border-2 border-red-400 rounded text-xs text-red-900 flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-extrabold text-red-800">
                              Payment slip is not valid
                            </p>
                            <p className="text-[11px] text-red-900 font-semibold pt-0.5">
                              Please upload the correct payment slip, or enter the transaction details manually below.
                            </p>
                          </div>
                        </div>
                      )}

                      {(slipDetails || (!parsingSlip && slipImage)) && (
                        <div
                          className={`rounded p-3.5 text-xs space-y-3 border ${
                            slipDetails?.recipientCheck === 'mismatch'
                              ? 'bg-red-50/40 border-red-200'
                              : 'bg-[#f4fbf6] border-[#b7d9bf]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-black/10">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-bold ${
                                  slipDetails?.recipientCheck === 'mismatch'
                                    ? 'text-red-800'
                                    : 'text-[#145c2c]'
                                }`}
                              >
                                Auto-Filled Slip Details
                              </span>
                              {slipDetails?.recipientCheck === 'mismatch' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-800 bg-red-100 border border-red-300 px-1.5 py-0.5 rounded">
                                  <XCircle className="w-3 h-3" />
                                  Not Valid
                                </span>
                              )}
                            </div>
                            {(() => {
                              const amt = Number(String(detectedAmountInput).replace(/[, ]+/g, ''));
                              if (!Number.isFinite(amt) || amt <= 0) return null;
                              const matches = Math.abs(amt - activeChallan.totalAmount) < 1;
                              return (
                                <span
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                                    matches
                                      ? 'text-[#1a7a3a] bg-white border-[#b7d9bf]'
                                      : 'text-amber-800 bg-amber-50 border-amber-300'
                                  }`}
                                >
                                  {matches
                                    ? `Amount matches Rs ${activeChallan.totalAmount.toLocaleString()}/-`
                                    : `Detected Rs ${amt.toLocaleString()}/- (Challan Rs ${activeChallan.totalAmount.toLocaleString()}/-)`}
                                </span>
                              );
                            })()}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                                Amount (PKR)
                              </label>
                              <input
                                type="number"
                                min={1}
                                step="any"
                                value={detectedAmountInput}
                                onChange={(e) => setDetectedAmountInput(e.target.value)}
                                placeholder={String(activeChallan.totalAmount)}
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                                Sender Name
                              </label>
                              <input
                                type="text"
                                value={senderAccount}
                                onChange={(e) => setSenderAccount(e.target.value)}
                                placeholder="e.g. Muhammad Ali"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                                Bank / Payment Method
                              </label>
                              <input
                                type="text"
                                value={paymentMethodInput}
                                onChange={(e) => setPaymentMethodInput(e.target.value)}
                                placeholder="e.g. Easypaisa / JazzCash"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                                Transaction ID / Ref
                              </label>
                              <input
                                type="text"
                                value={transactionId}
                                onChange={(e) => setTransactionId(e.target.value)}
                                placeholder="Auto-detected TID / Ref"
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                              />
                            </div>
                          </div>

                          {slipDetails?.senderNumber && (
                            <p className="text-[10.5px] pt-1 border-t border-black/10">
                              <span className="text-neutral-500">Sender No.: </span>
                              <strong className="font-mono text-neutral-900">
                                {slipDetails.senderNumber}
                              </strong>
                            </p>
                          )}
                        </div>
                      )}

                      {parseSlipError && (
                        <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-300 rounded px-3 py-2 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>{parseSlipError}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {showManualFallback && !slipImage && (
                    <div className="p-3.5 bg-neutral-50 border border-neutral-300 rounded space-y-2.5">
                      <p className="text-[11px] font-bold text-neutral-800">
                        Transaction Reference (Manual Entry)
                      </p>
                      <input
                        type="text"
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder="Enter TID / Reference number"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                      />
                    </div>
                  )}

                  {payError && <p className="text-xs font-bold text-red-700">{payError}</p>}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={paying || parsingSlip}
                      className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {paying
                        ? 'Submitting Proof...'
                        : `Submit Proof for Verification (Rs ${activeChallan.totalAmount.toLocaleString()}/-)`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Official Government-style A4 Challan 32-A Slip (Includes Payment Details + Optional QR) */}
          <ChallanSlipDocument
            challan={activeChallan}
            config={config}
            officeLocation={vendor.officeLocation}
          />
        </div>
      ) : (
        <>
          <div className="no-print flex items-center gap-1 bg-white border border-neutral-200 rounded-md p-1 w-fit">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                mode === 'create'
                  ? 'bg-[#1a7a3a] text-white'
                  : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              Generate Challan 32-A
            </button>
            <button
              type="button"
              onClick={() => setMode('track')}
              className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                mode === 'track'
                  ? 'bg-[#1a7a3a] text-white'
                  : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              Track &amp; Re-print Challans
            </button>
          </div>

          {mode === 'create' && (
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Pre-Generation Quantity Builder — ZERO Payment Destination Details Shown Before Generation */}
              <div className="bg-white border-2 border-[#1a7a3a]/25 rounded-md overflow-hidden shadow-xs">
                <div className="bg-gradient-to-r from-[#145c2c] via-[#1a7a3a] to-[#1f8a42] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-100">
                      E-Stamp Requisition · Form 32-A
                    </p>
                    <h2 className="text-base sm:text-lg font-extrabold tracking-tight mt-0.5">
                      Select Stamp Quantity (Rs 100, 200 &amp; 300)
                    </h2>
                  </div>
                </div>

                <div className="p-5 sm:p-6">
                  <p className="text-xs text-neutral-600 mb-3">
                    Enter how many stamps you need for Rs 100, Rs 200, or Rs 300 to calculate your
                    total and generate Challan Form 32-A. Payment QR code is displayed only on the
                    generated Challan slip.
                  </p>

                  <div className="mb-5 px-3.5 py-2.5 bg-[#f7faf7] border border-[#cde3cd] rounded flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                    <span className="font-bold text-neutral-800">Current Balance in Private ID:</span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                      <span>
                        Rs 100:{' '}
                        <strong className={vendor.stock100 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
                          {vendor.stock100}
                        </strong>
                      </span>
                      <span className="text-neutral-300">|</span>
                      <span>
                        Rs 200:{' '}
                        <strong className={vendor.stock200 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
                          {vendor.stock200}
                        </strong>
                      </span>
                      <span className="text-neutral-300">|</span>
                      <span>
                        Rs 300:{' '}
                        <strong className={vendor.stock300 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
                          {vendor.stock300}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <form onSubmit={handleGenerateChallan} className="space-y-4">
                    {(
                      [
                        {
                          denom: 100,
                          label: 'Rs 100/- E-Stamp Paper',
                          rate: rate100,
                          qty: qty100,
                          setQty: setQty100,
                          sub: sub100,
                        },
                        {
                          denom: 200,
                          label: 'Rs 200/- E-Stamp Paper',
                          rate: rate200,
                          qty: qty200,
                          setQty: setQty200,
                          sub: sub200,
                        },
                        {
                          denom: 300,
                          label: 'Rs 300/- E-Stamp Paper',
                          rate: rate300,
                          qty: qty300,
                          setQty: setQty300,
                          sub: sub300,
                        },
                      ] as const
                    ).map((item) => {
                      const active = item.qty > 0;
                      return (
                        <div
                          key={item.denom}
                          className={`rounded-md border p-4 transition-colors ${
                            active
                              ? 'border-[#1a7a3a] bg-[#f4fbf6]'
                              : 'border-neutral-200 bg-white hover:border-neutral-300'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-extrabold text-neutral-900">
                                {item.label}
                              </h3>
                              <p className="text-[11px] text-neutral-500">
                                Enter quantity (0 to 5,000)
                              </p>
                            </div>
                            <div className="flex items-center gap-4">
                              <div className="inline-flex items-center border border-neutral-300 rounded overflow-hidden bg-white">
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.label} quantity`}
                                  onClick={() => item.setQty(Math.max(0, item.qty - 1))}
                                  className="w-9 h-9 flex items-center justify-center text-base font-bold text-neutral-700 hover:bg-neutral-100 cursor-pointer border-r border-neutral-300"
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  max={5000}
                                  step={1}
                                  aria-label={`${item.label} quantity`}
                                  value={item.qty}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === '') {
                                      item.setQty(0);
                                      return;
                                    }
                                    const parsed = Math.floor(Number(raw));
                                    if (Number.isFinite(parsed)) {
                                      item.setQty(Math.max(0, Math.min(5000, parsed)));
                                    }
                                  }}
                                  className="w-20 h-9 text-center font-mono text-sm font-extrabold text-neutral-900 focus:outline-none tabular-nums"
                                />
                                <button
                                  type="button"
                                  aria-label={`Increase ${item.label} quantity`}
                                  onClick={() => item.setQty(Math.min(5000, item.qty + 1))}
                                  className="w-9 h-9 flex items-center justify-center text-base font-bold text-neutral-700 hover:bg-neutral-100 cursor-pointer border-l border-neutral-300"
                                >
                                  +
                                </button>
                              </div>
                              <div className="text-right font-mono tabular-nums min-w-[96px]">
                                <span className="block text-[10px] uppercase tracking-wider text-neutral-500">
                                  Payable Total
                                </span>
                                <strong
                                  className={`text-sm sm:text-base font-extrabold ${
                                    active ? 'text-[#1a7a3a]' : 'text-neutral-400'
                                  }`}
                                >
                                  Rs {item.sub.toLocaleString()}/-
                                </strong>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <div className="bg-[#f7faf7] border-2 border-[#1a7a3a]/30 rounded-md px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                          Requisition Summary
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-neutral-900">
                          {totalStamps} Total Stamp{totalStamps === 1 ? '' : 's'}
                          {totalStamps > 0 && (
                            <span className="font-normal text-neutral-600 ml-1.5">
                              ({formatChallanStampSummary({ qty100, qty200, qty300 })})
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="block text-[10px] uppercase tracking-wider text-neutral-500">
                          Total Challan Payable
                        </span>
                        <strong className="text-lg font-extrabold text-[#1a7a3a]">
                          Rs {totalPayable.toLocaleString()}/-
                        </strong>
                      </div>
                    </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Optional note for this Challan 32-A"
                      className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded"
                    />
                  </div>

                  {error && <p className="text-xs text-red-700 font-bold">{error}</p>}

                  <button
                    type="submit"
                    disabled={generating || totalPayable <= 0}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {generating
                      ? 'Generating Challan 32-A...'
                      : `Generate Challan 32-A (Rs ${totalPayable.toLocaleString()}/-)`}
                  </button>
                  </form>
                </div>
              </div>

              {/* Unpaid / Saved Pending Challans List (without disclosing any policy limits) */}
              {unpaidChallans.length > 0 && (
                <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-neutral-900">
                      Pending Payment Challans
                    </h3>
                  </div>

                  <div className="divide-y divide-neutral-200">
                    {unpaidChallans.map((c) => (
                      <div
                        key={c.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50"
                      >
                        <div className="space-y-0.5 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-neutral-900">{c.id}</span>
                            <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                              · {c.createdDisplay || c.createdAt.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-neutral-700 tabular-nums">
                            {formatChallanStampSummary(c)} —{' '}
                            <strong className="font-mono text-[#1a7a3a]">
                              Rs {c.totalAmount.toLocaleString()}/-
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openChallanSlip(c)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Pay / Print Challan
                          </button>
                          <button
                            type="button"
                            onClick={() => openCancelDialog(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'track' && (
            <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Challan 32-A Record &amp; Search
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    View, pay pending challans, or print / save your official Challan 32-A PDF.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {filteredChallans.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const parts: string[] = [];
                        if (trackStatus !== 'all') parts.push(`Status: ${trackStatus.toUpperCase()}`);
                        if (trackFrom || trackTo) {
                          parts.push(`Date: ${trackFrom || 'Start'} to ${trackTo || 'Latest'}`);
                        }
                        if (trackQuery.trim()) parts.push(`Search: ${trackQuery.trim()}`);
                        downloadChallanStatementPdf(
                          vendor,
                          filteredChallans,
                          parts.length > 0 ? parts.join(' | ') : 'All Challans',
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF Statement
                    </button>
                  )}
                  <span className="text-xs text-neutral-500">Review Time: Up to 2 Days (48 Hours)</span>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="p-4 border-b border-neutral-200 bg-neutral-50 grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={trackQuery}
                    onChange={(e) => setTrackQuery(e.target.value)}
                    placeholder="Search Challan ID (CH-...) or TID"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                  />
                </div>

                <select
                  value={trackStatus}
                  onChange={(e) =>
                    setTrackStatus(
                      e.target.value as
                        | 'all'
                        | 'unpaid'
                        | 'pending'
                        | 'approved'
                        | 'rejected'
                        | 'cancelled',
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                >
                  <option value="all">All Statuses</option>
                  <option value="unpaid">Unpaid (Saved)</option>
                  <option value="pending">Submitted (Under Review)</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={trackFrom}
                    onChange={(e) => setTrackFrom(e.target.value)}
                    title="From Date"
                    className="px-2 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                  />
                  <input
                    type="date"
                    value={trackTo}
                    onChange={(e) => setTrackTo(e.target.value)}
                    title="To Date"
                    className="px-2 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                  />
                </div>
              </div>

              {loadingList ? (
                <div className="p-8 text-center text-sm text-neutral-500">{t.loading}</div>
              ) : filteredChallans.length === 0 ? (
                <div className="p-8 text-center text-sm text-neutral-500">{t.noData}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#1a7a3a] text-white">
                        <th className="py-2.5 px-3">Challan ID &amp; Date</th>
                        <th className="py-2.5 px-3">Stamps Breakdown</th>
                        <th className="py-2.5 px-3 text-right">Payable</th>
                        <th className="py-2.5 px-3">Payment / TID</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {filteredChallans.map((c) => (
                        <tr key={c.id} className="hover:bg-neutral-50">
                          <td className="py-2.5 px-3">
                            <p className="font-mono font-bold text-neutral-900">{c.id}</p>
                            <p className="font-mono text-[11px] text-neutral-500 tabular-nums">
                              {c.createdDisplay || c.createdAt.slice(0, 10)}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {formatChallanStampSummary(c)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                            Rs {c.totalAmount.toLocaleString()}/-
                          </td>
                          <td className="py-2.5 px-3">
                            {c.status === 'unpaid' ? (
                              <span className="text-neutral-500">Awaiting Payment</span>
                            ) : c.status === 'cancelled' ? (
                              <span className="text-neutral-500">—</span>
                            ) : (
                              <>
                                <span className="font-semibold">{c.paymentMethod}</span> ·{' '}
                                <span className="font-mono">{c.transactionId}</span>
                              </>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                c.status === 'approved'
                                  ? 'text-[#1a7a3a]'
                                  : c.status === 'rejected' || c.status === 'cancelled'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {c.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                              {(c.status === 'rejected' || c.status === 'cancelled') && (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              {(c.status === 'pending' || c.status === 'unpaid') && (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              {c.status === 'unpaid'
                                ? 'Unpaid (Pending Payment)'
                                : c.status === 'pending'
                                ? 'Submitted (2-Day Review)'
                                : c.status === 'approved'
                                ? 'Approved'
                                : c.status === 'cancelled'
                                ? 'Cancelled'
                                : 'Rejected'}
                            </span>
                            {c.adminNote && (
                              <p className="text-[11px] text-neutral-500 mt-0.5">{c.adminNote}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                            {c.status === 'unpaid' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openChallanSlip(c)}
                                  className="px-2.5 py-1 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                                >
                                  Pay / Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCancelDialog(c)}
                                  className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openChallanSlip(c)}
                                className="px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                              >
                                Print / Save PDF
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <LoadMoreBar
                    shown={filteredChallans.length}
                    total={totalChallans}
                    hasMore={hasMoreChallans}
                    loadingMore={loadingMore}
                    onLoadMore={() => void loadChallans(true)}
                    label="challans"
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
