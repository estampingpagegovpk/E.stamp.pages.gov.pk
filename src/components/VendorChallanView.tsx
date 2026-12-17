import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  Landmark,
  Menu,
  Printer,
  Search,
  Send,
  ShieldCheck,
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

  // Per-denomination quantities (100, 200, 300 ONLY — billed at 50 / 100 / 150 Private ID rates)
  const [qty100, setQty100] = useState<number>(1);
  const [qty200, setQty200] = useState<number>(0);
  const [qty300, setQty300] = useState<number>(0);

  const isCardMode = config.paymentMode === 'card';
  const [paymentMethod, setPaymentMethod] = useState(
    isCardMode ? 'Card Payment (Online Checkout)' : 'JazzCash',
  );
  const [transactionId, setTransactionId] = useState('');
  const [senderAccount, setSenderAccount] = useState(isCardMode ? '' : vendor.phone || '');
  const [slipImage, setSlipImage] = useState('');
  const [slipName, setSlipName] = useState('');
  const [note, setNote] = useState('');
  const [howToPayOpen, setHowToPayOpen] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [createdChallan, setCreatedChallan] = useState<ChallanRequest | null>(null);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState('');

  const [challans, setChallans] = useState<ChallanRequest[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [printChallan, setPrintChallan] = useState<ChallanRequest | null>(null);

  // Track tab search & filters
  const [trackQuery, setTrackQuery] = useState('');
  const [trackStatus, setTrackStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [trackFrom, setTrackFrom] = useState('');
  const [trackTo, setTrackTo] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (isCardMode) {
      setPaymentMethod('Card Payment (Online Checkout)');
      setSenderAccount((prev) => (prev === (vendor.phone || '') ? '' : prev));
    } else {
      setPaymentMethod((prev) =>
        prev === 'Card Payment (Online Checkout)' ? 'JazzCash' : prev,
      );
      setSenderAccount((prev) => prev || vendor.phone || '');
    }
  }, [isCardMode, vendor.phone]);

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

  const sub100 = Math.max(0, qty100) * CHALLAN_RATES[100];
  const sub200 = Math.max(0, qty200) * CHALLAN_RATES[200];
  const sub300 = Math.max(0, qty300) * CHALLAN_RATES[300];
  const totalPayable = sub100 + sub200 + sub300;
  const totalFaceValue =
    Math.max(0, qty100) * 100 + Math.max(0, qty200) * 200 + Math.max(0, qty300) * 300;
  const totalStamps = Math.max(0, qty100) + Math.max(0, qty200) + Math.max(0, qty300);

  const handleCopy = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressSlipImage(file);
      setSlipImage(compressed);
      setSlipName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read slip image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreatedChallan(null);

    if (totalPayable <= 0) {
      setError('Select at least 1 stamp (Rs 100, 200, or 300).');
      return;
    }
    if (!transactionId.trim() && !slipImage) {
      setError(
        isCardMode
          ? 'Please enter your Card Payment Reference / Auth ID or upload your payment receipt.'
          : 'Please enter a Transaction ID (TID) or upload your payment slip image.',
      );
      return;
    }
    if (senderAccount.trim().length < 3) {
      setError(
        isCardMode
          ? 'Please enter Cardholder Name or Last 4 Digits.'
          : 'Please enter your sender mobile or account number.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ challan: ChallanRequest }>('/api/vendor/challans', {
        method: 'POST',
        body: JSON.stringify({
          qty100: Math.max(0, Math.floor(qty100)),
          qty200: Math.max(0, Math.floor(qty200)),
          qty300: Math.max(0, Math.floor(qty300)),
          paymentMethod: isCardMode ? 'Card Payment (Online Checkout)' : paymentMethod,
          transactionId: transactionId.trim(),
          senderAccount: senderAccount.trim(),
          slipImage,
          note: note.trim(),
        }),
      });
      setChallans((prev) => [res.challan, ...prev]);
      setTransactionId('');
      setSlipImage('');
      setSlipName('');
      setNote('');
      setCreatedChallan(res.challan);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Challan submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (printChallan) {
    return (
      <div className="space-y-4">
        <div className="no-print flex items-center justify-between bg-white border border-neutral-200 rounded-md p-4">
          <button
            type="button"
            onClick={() => setPrintChallan(null)}
            className="px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            ← Back to Challans
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save Challan 32-A Slip
          </button>
        </div>
        <ChallanSlipDocument challan={printChallan} config={config} />
      </div>
    );
  }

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
      <div className="flex items-center gap-1 bg-white border border-neutral-200 rounded-md p-1 w-fit">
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
          {`Track & Re-print (${challans.length})`}
        </button>
      </div>

      {mode === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Official Account or Card Payment Mode + Visible "How to Pay" Dropdown */}
          <div className="lg:col-span-5 space-y-4">
            {isCardMode ? (
              <div className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                  <div className="flex items-center gap-2 text-[#1a7a3a]">
                    <CreditCard className="w-4 h-4 shrink-0" />
                    <h3 className="text-sm font-bold">
                      {config.cardPaymentTitle || 'Online Debit / Credit Card Checkout'}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1a7a3a]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Card Mode
                  </span>
                </div>

                <div className="bg-[#f4fbf6] border border-[#b7d9bf] rounded p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600">
                      Amount to Pay
                    </span>
                    <span className="font-mono text-lg font-bold text-[#1a7a3a] tabular-nums">
                      Rs {totalPayable.toLocaleString()}/-
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600 leading-relaxed">
                    Settlement is routed directly to the portal&apos;s protected merchant card
                    channel. Personal banking and account details stay hidden for privacy.
                  </p>
                  {config.cardCheckoutUrl && /^https:\/\//i.test(config.cardCheckoutUrl) ? (
                    <a
                      href={config.cardCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      Pay Rs {totalPayable.toLocaleString()}/- via Debit / Credit Card
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded p-2.5 leading-relaxed">
                      Card checkout mode is active. Follow the <strong>How to Pay</strong> steps
                      below and enter your payment reference or upload your receipt to submit your
                      Challan.
                    </div>
                  )}
                </div>

                <div className="bg-emerald-50/70 border border-emerald-200 rounded p-3 text-xs text-neutral-800 space-y-1">
                  <p className="font-bold text-[#1a7a3a]">Private ID — Half-Rate Pricing</p>
                  <p className="leading-relaxed">
                    <strong>Rs 50</strong> (for Rs 100 stamp) · <strong>Rs 100</strong> (for Rs 200
                    stamp) · <strong>Rs 150</strong> (for Rs 300 stamp).
                  </p>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    Approval Time: Up to 2 Days
                  </p>
                  <p className="leading-relaxed">{config.approvalNotice}</p>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                  <div className="flex items-center gap-2 text-[#1a7a3a]">
                    <Landmark className="w-4 h-4 shrink-0" />
                    <h3 className="text-sm font-bold">Payment Account Details</h3>
                  </div>
                  <span className="text-[11px] font-semibold text-neutral-600">
                    Private Vendor ID
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-neutral-500">Bank / Wallet Service</p>
                    <p className="font-bold text-neutral-900 text-sm">{config.bankName}</p>
                  </div>
                  <div>
                    <p className="text-neutral-500">Account Title</p>
                    <p className="font-bold text-neutral-900 text-sm">{config.accountTitle}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-neutral-500">Account / Mobile Number</p>
                      <p className="font-mono font-bold text-neutral-900 text-sm tabular-nums">
                        {config.accountNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy('acct', config.accountNumber)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                    >
                      {copiedField === 'acct' ? (
                        <Check className="w-3.5 h-3.5 text-[#1a7a3a]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedField === 'acct' ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  {config.iban && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-neutral-500">IBAN / Raast</p>
                        <p className="font-mono font-semibold text-neutral-800 break-all">
                          {config.iban}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy('iban', config.iban)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 shrink-0 cursor-pointer"
                      >
                        {copiedField === 'iban' ? (
                          <Check className="w-3.5 h-3.5 text-[#1a7a3a]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedField === 'iban' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-emerald-50/70 border border-emerald-200 rounded p-3 text-xs text-neutral-800 space-y-1">
                  <p className="font-bold text-[#1a7a3a]">Private ID — Half-Rate Pricing</p>
                  <p className="leading-relaxed">
                    Because this portal operates under a <strong>Private Vendor ID</strong>, Challan
                    rates are 50% of stamp face value: <strong>Rs 50</strong> (for Rs 100 stamp),{' '}
                    <strong>Rs 100</strong> (for Rs 200 stamp), and <strong>Rs 150</strong> (for Rs
                    300 stamp).
                  </p>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    Approval Time: Up to 2 Days
                  </p>
                  <p className="leading-relaxed">{config.approvalNotice}</p>
                </div>

                <p className="text-xs text-neutral-600 leading-relaxed">{config.instructions}</p>
              </div>
            )}

            {/* Separate Visible "How to Pay" Menu / Dropdown Section */}
            <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setHowToPayOpen((o) => !o)}
                aria-expanded={howToPayOpen}
                className="w-full px-4 py-3 bg-[#f7f9f7] hover:bg-[#eef5ef] flex items-center justify-between gap-2 text-left border-b border-neutral-200 cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1a7a3a]">
                  <Menu className="w-4 h-4 shrink-0" />
                  How to Pay — Step-by-Step Guide
                </span>
                {howToPayOpen ? (
                  <ChevronUp className="w-4 h-4 text-neutral-600 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-neutral-600 shrink-0" />
                )}
              </button>
              {howToPayOpen && (
                <div className="p-4 text-xs text-neutral-700 space-y-2 leading-relaxed">
                  {(isCardMode
                    ? (
                        config.howToPaySteps ||
                        '1. Select stamp quantities (Rs 100 / 200 / 300) to calculate Total Payable.\n2. Complete Card Payment via the checkout link without needing Admin bank details.\n3. Enter your Cardholder Name / Last 4 Digits and Reference ID (or upload receipt).\n4. Submit Challan 32-A — stock is credited after Admin verification.'
                      )
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                    : [
                        '1. Select stamp quantities (Rs 100 / 200 / 300) to calculate your exact Total Payable.',
                        '2. Send the exact Total Payable amount to the official JazzCash / Easypaisa / Bank account shown above.',
                        '3. Enter your Transaction ID (TID) and/or upload a clear screenshot of the payment slip.',
                        '4. Submit Challan 32-A — your stamp stock will be credited once verified by Admin.',
                      ]
                  ).map((step, idx) => (
                    <div
                      key={idx}
                      className="bg-neutral-50 border border-neutral-200 rounded px-3 py-2 text-neutral-800 whitespace-pre-wrap"
                    >
                      {step}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Multi-Denomination Challan Builder & Slip Upload */}
          <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-md p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h2 className="text-base font-bold text-neutral-900">
                Select Stamp Quantities (Rs 100, 200 &amp; 300)
              </h2>
              <span className="text-[11px] font-semibold text-neutral-500">
                Private ID Half-Rate Applied
              </span>
            </div>
            <p className="text-xs text-neutral-600 mb-4">
              Enter how many stamps of each denomination you need. Total payable at Private ID
              rates calculates automatically.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="overflow-x-auto border border-neutral-200 rounded">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#1a7a3a] text-white text-xs">
                      <th className="py-2.5 px-3 text-left">Stamp Denomination</th>
                      <th className="py-2.5 px-3 text-right">Private ID Rate</th>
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
                        Rs 50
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
                        Rs 100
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
                        Rs 150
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
                        Total Payable ({totalStamps} Stamps · Face Value Rs{' '}
                        {totalFaceValue.toLocaleString()}/-)
                      </td>
                      <td />
                      <td className="py-3 px-3 text-right font-mono text-base font-bold text-[#1a7a3a] tabular-nums">
                        Rs {totalPayable.toLocaleString()}/-
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Payment Method
                  </label>
                  {isCardMode ? (
                    <div className="w-full px-3 py-2 text-sm font-semibold text-[#1a7a3a] bg-[#f4fbf6] border border-[#b7d9bf] rounded flex items-center gap-2">
                      <CreditCard className="w-4 h-4 shrink-0" />
                      Card Payment (Online Checkout)
                    </div>
                  ) : (
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded"
                    >
                      <option value="JazzCash">JazzCash</option>
                      <option value="Easypaisa">Easypaisa</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Raast">Raast</option>
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    {isCardMode
                      ? 'Cardholder Name / Last 4 Digits'
                      : 'Sender Mobile / Account No'}
                  </label>
                  <input
                    type="text"
                    required
                    value={senderAccount}
                    onChange={(e) => setSenderAccount(e.target.value)}
                    placeholder={isCardMode ? 'Name — **** 1234' : '03**-*******'}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    {isCardMode
                      ? 'Card Payment Reference / Auth ID — Optional if Receipt Uploaded'
                      : 'Transaction ID (TID) — Optional if Slip Uploaded'}
                  </label>
                  <input
                    type="text"
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder={
                      isCardMode ? 'Enter Payment Reference / Auth ID' : 'Enter Transaction ID (TID)'
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    {isCardMode
                      ? 'Upload Card Payment Receipt (Image)'
                      : 'Upload Payment Slip (Image)'}
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-neutral-700 bg-neutral-50 border border-dashed border-neutral-400 rounded cursor-pointer hover:bg-neutral-100">
                    <Upload className="w-4 h-4 text-[#1a7a3a]" />
                    <span className="truncate">{slipName || 'Choose Screenshot / Slip'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {slipImage && (
                <div className="flex items-center gap-3 p-2.5 bg-neutral-50 border border-neutral-200 rounded">
                  <ImageIcon className="w-4 h-4 text-[#1a7a3a] shrink-0" />
                  <img
                    src={slipImage}
                    alt="Uploaded slip preview"
                    className="h-14 w-auto rounded border border-neutral-300 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSlipImage('');
                      setSlipName('');
                    }}
                    className="text-xs text-red-700 underline ml-auto cursor-pointer"
                  >
                    Remove Slip
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Any additional remarks for Admin"
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded"
                />
              </div>

              {error && <p className="text-xs text-red-700 font-semibold">{error}</p>}

              {createdChallan && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      Challan {createdChallan.id} Submitted Successfully
                    </p>
                    <p className="mt-0.5 text-neutral-700">
                      Approval takes up to 2 working days; stock will be credited once confirmed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrintChallan(createdChallan)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    View / Print Challan Slip
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || totalPayable <= 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting
                  ? t.loading
                  : `Submit Challan (Rs ${totalPayable.toLocaleString()}/-)`}
              </button>
            </form>
          </div>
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
                Search by Challan ID, Transaction ID, Status, or Date and print your official
                slip.
              </p>
            </div>
            <span className="text-xs text-neutral-500">Approval SLA: 2 Working Days</span>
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
                setTrackStatus(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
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
                    <th className="py-2.5 px-3 text-right">Payable (Half Rate)</th>
                    <th className="py-2.5 px-3">Payment / TID</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Slip</th>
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
                        <span className="font-semibold">{c.paymentMethod}</span> ·{' '}
                        <span className="font-mono">{c.transactionId}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            c.status === 'approved'
                              ? 'text-[#1a7a3a]'
                              : c.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {c.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {c.status === 'rejected' && <XCircle className="w-3.5 h-3.5" />}
                          {c.status === 'pending' && <Clock className="w-3.5 h-3.5" />}
                          {c.status === 'pending'
                            ? 'Pending (2-Day Review)'
                            : c.status === 'approved'
                            ? 'Approved'
                            : 'Rejected'}
                        </span>
                        {c.adminNote && (
                          <p className="text-[11px] text-neutral-500 mt-0.5">{c.adminNote}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPrintChallan(c)}
                          className="px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          Print Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
