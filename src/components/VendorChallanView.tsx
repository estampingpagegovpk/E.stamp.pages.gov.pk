import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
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
  VendorProfile,
} from '../types';
import { ChallanSlipDocument } from './ChallanSlipDocument';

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
  const hasQr = Boolean(config.paymentQrImage && config.paymentQrImage.trim());
  const hasOptionalBankFields = Boolean(
    config.showAccountDetails &&
      !isCardMode &&
      (config.bankName?.trim() ||
        config.accountTitle?.trim() ||
        config.accountNumber?.trim() ||
        config.iban?.trim()),
  );
  const [transactionId, setTransactionId] = useState('');
  const [slipImage, setSlipImage] = useState('');
  const [slipName, setSlipName] = useState('');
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

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const loadChallans = async () => {
    setLoadingList(true);
    try {
      const res = await apiFetch<{ challans: ChallanRequest[] }>('/api/vendor/challans');
      setChallans(res.challans);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadChallans();
  }, []);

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
    setSlipImage('');
    setSlipName('');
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
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressSlipImage(file);
      setSlipImage(compressed);
      setSlipName(file.name);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Could not read slip image.');
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallan || activeChallan.status !== 'unpaid') return;

    setPayError('');
    setPaidSuccessMsg('');

    if (!transactionId.trim() && !slipImage) {
      setPayError(
        isCardMode
          ? 'Please upload your payment receipt or enter your Reference / Auth ID.'
          : 'Please upload the slip or enter your Transaction ID / Reference No.',
      );
      return;
    }

    setPaying(true);
    try {
      const res = await apiFetch<{ challan: ChallanRequest }>(
        `/api/vendor/challans/${encodeURIComponent(activeChallan.id)}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({
            paymentMethod: isCardMode
              ? 'Card Payment (Online Checkout)'
              : 'Scan to Pay (QR Code)',
            transactionId: transactionId.trim(),
            slipImage,
          }),
        },
      );
      setChallans((prev) => prev.map((c) => (c.id === res.challan.id ? res.challan : c)));
      setActiveChallan(res.challan);
      setTransactionId('');
      setSlipImage('');
      setSlipName('');
      setPaidSuccessMsg(
        `Slip submitted for Challan ${res.challan.id}. Your submission is now under review.`,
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
                <span className="font-sans text-neutral-500">Stamps:</span> Rs 100×
                {cancelTarget.qty100} · Rs 200×{cancelTarget.qty200} · Rs 300×
                {cancelTarget.qty300}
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
                onClick={() => handlePrintPdf(activeChallan.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF (A4)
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
                          src={config.paymentQrImage}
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
                        and upload the payment slip below.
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

                {/* Upload the Slip directly underneath Scan to Pay */}
                <form
                  onSubmit={handleSubmitPayment}
                  className="border-t border-neutral-200 pt-5 space-y-4"
                >
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-neutral-900">Upload the Slip</h4>
                    <p className="text-xs text-neutral-600">
                      After completing payment, attach the payment screenshot or receipt slip below.
                    </p>
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 px-4 py-6 text-center bg-neutral-50 border-2 border-dashed border-[#1a7a3a]/60 rounded-md cursor-pointer hover:bg-[#f4fbf6] transition-colors">
                    <Upload className="w-6 h-6 text-[#1a7a3a]" />
                    <span className="text-xs font-bold text-neutral-900">
                      {slipName || 'Upload the Slip (JPG / PNG Screenshot)'}
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Click to choose your payment confirmation image
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSlipFileChange}
                      className="hidden"
                    />
                  </label>

                  {slipImage && (
                    <div className="flex items-center gap-3 p-2.5 bg-neutral-50 border border-neutral-300 rounded">
                      <ImageIcon className="w-4 h-4 text-[#1a7a3a] shrink-0" />
                      <img
                        src={slipImage}
                        alt="Uploaded slip preview"
                        className="h-16 w-auto rounded border border-neutral-300 object-contain bg-white"
                      />
                      <span className="text-xs font-medium text-neutral-700 truncate">
                        {slipName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSlipImage('');
                          setSlipName('');
                        }}
                        className="text-xs font-semibold text-red-700 underline ml-auto cursor-pointer shrink-0"
                      >
                        Remove Slip
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Transaction ID / Reference No. (Optional)
                    </label>
                    <input
                      type="text"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="Optional reference or transaction number"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>

                  {payError && <p className="text-xs font-bold text-red-700">{payError}</p>}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={paying}
                      className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {paying
                        ? 'Submitting Slip...'
                        : `Confirm & Submit Slip (Rs ${activeChallan.totalAmount.toLocaleString()}/-)`}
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
              {/* Pre-Generation Builder — ZERO Payment Destination Details Shown Before Generation */}
              <div className="bg-white border border-neutral-200 rounded-md p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <h2 className="text-base font-bold text-neutral-900">
                    Select Stamp Quantities (Rs 100, 200 &amp; 300)
                  </h2>
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Current Private ID Rates Applied
                  </span>
                </div>
                <p className="text-xs text-neutral-600 mb-3">
                  Select the stamps you need and generate Challan Form 32-A. Payment details and
                  printable slip will be provided on your generated Challan 32-A.
                </p>

                <div className="mb-4 px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                  <span className="font-bold text-neutral-800">Current Balance in Private ID:</span>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                    <span>
                      Rs 100: <strong className={vendor.stock100 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>{vendor.stock100}</strong>
                    </span>
                    <span className="text-neutral-300">|</span>
                    <span>
                      Rs 200: <strong className={vendor.stock200 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>{vendor.stock200}</strong>
                    </span>
                    <span className="text-neutral-300">|</span>
                    <span>
                      Rs 300: <strong className={vendor.stock300 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>{vendor.stock300}</strong>
                    </span>
                  </div>
                </div>

                <form onSubmit={handleGenerateChallan} className="space-y-4">
                  <div className="overflow-x-auto border border-neutral-200 rounded">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-[#1a7a3a] text-white text-xs">
                          <th className="py-2.5 px-3 text-left">Stamp Denomination</th>
                          <th className="py-2.5 px-3 text-right">Rate</th>
                          <th className="py-2.5 px-3 text-center">Quantity Needed</th>
                          <th className="py-2.5 px-3 text-right">Payable (PKR)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200">
                        <tr>
                          <td className="py-2.5 px-3 font-semibold text-neutral-900">
                            Rs 100/- Stamp
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs text-neutral-600 tabular-nums">
                            Rs {rate100}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setQty100((q) => Math.max(0, q - 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                value={qty100}
                                onChange={(e) =>
                                  setQty100(Math.max(0, Math.min(500, Number(e.target.value) || 0)))
                                }
                                className="w-16 text-center py-1 text-sm font-mono font-bold border border-neutral-300 rounded tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => setQty100((q) => Math.min(500, q + 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                            Rs {sub100.toLocaleString()}/-
                          </td>
                        </tr>

                        <tr>
                          <td className="py-2.5 px-3 font-semibold text-neutral-900">
                            Rs 200/- Stamp
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs text-neutral-600 tabular-nums">
                            Rs {rate200}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setQty200((q) => Math.max(0, q - 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                value={qty200}
                                onChange={(e) =>
                                  setQty200(Math.max(0, Math.min(500, Number(e.target.value) || 0)))
                                }
                                className="w-16 text-center py-1 text-sm font-mono font-bold border border-neutral-300 rounded tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => setQty200((q) => Math.min(500, q + 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                            Rs {sub200.toLocaleString()}/-
                          </td>
                        </tr>

                        <tr>
                          <td className="py-2.5 px-3 font-semibold text-neutral-900">
                            Rs 300/- Stamp
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs text-neutral-600 tabular-nums">
                            Rs {rate300}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setQty300((q) => Math.max(0, q - 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                value={qty300}
                                onChange={(e) =>
                                  setQty300(Math.max(0, Math.min(500, Number(e.target.value) || 0)))
                                }
                                className="w-16 text-center py-1 text-sm font-mono font-bold border border-neutral-300 rounded tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => setQty300((q) => Math.min(500, q + 1))}
                                className="w-7 h-7 bg-neutral-100 border border-neutral-300 rounded font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                            Rs {sub300.toLocaleString()}/-
                          </td>
                        </tr>

                        <tr className="bg-neutral-50">
                          <td className="py-3 px-3 font-bold text-neutral-900" colSpan={2}>
                            Total Payable ({totalStamps} Stamps)
                          </td>
                          <td />
                          <td className="py-3 px-3 text-right font-mono text-base font-bold text-[#1a7a3a] tabular-nums">
                            Rs {totalPayable.toLocaleString()}/-
                          </td>
                        </tr>
                      </tbody>
                    </table>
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
                          <p className="text-neutral-700 font-mono tabular-nums">
                            Rs 100×{c.qty100} · Rs 200×{c.qty200} · Rs 300×{c.qty300} —{' '}
                            <strong className="text-[#1a7a3a]">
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
                <span className="text-xs text-neutral-500">Review Time: Up to 2 Working Days</span>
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
                            100×{c.qty100} · 200×{c.qty200} · 300×{c.qty300}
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
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
