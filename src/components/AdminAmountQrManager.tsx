import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { decodeQrFromImageFile } from '../utils/decodeQrImage';
import { validateEmvQrPayload } from '../utils/emvQr';

interface AmountQrItem {
  amount: number;
  isSinglePack: boolean;
  samplePacks: string[];
  hasQr: boolean;
  updatedAt: string;
}

interface AmountQrCatalogResponse {
  rates: { rate100: number; rate200: number; rate300: number };
  packOptions: number[];
  totalAmounts: number;
  singlePackCount: number;
  uploadedCount: number;
  items: AmountQrItem[];
}

interface BaseQrStatus {
  configured: boolean;
  merchantName?: string;
  merchantCity?: string;
  currency?: string;
  initiationMethod?: string;
  payloadLength?: number;
  baseQrDynamic: boolean;
  baseQrDecimals: 0 | 2;
}

interface BaseQrPreviewResponse {
  amount: number;
  amountFormatted: string;
  initiationMethod: string;
  crc: string;
  qrImage: string;
}

type FilterMode = 'single' | 'all' | 'uploaded' | 'missing';

function compressAmountQrImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 480;
        const scale =
          Math.max(img.width, img.height) > maxDim
            ? maxDim / Math.max(img.width, img.height)
            : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process QR image.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 420_000) {
          resolve(pngUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        }
      };
      img.onerror = () => reject(new Error('Invalid QR code image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read QR code image file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminAmountQrManager() {
  const [data, setData] = useState<AmountQrCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterMode>('single');
  const [search, setSearch] = useState('');
  const [busyAmount, setBusyAmount] = useState<number | null>(null);
  const [previewAmount, setPreviewAmount] = useState<number | null>(null);
  const [previewImage, setPreviewImage] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [baseQr, setBaseQr] = useState<BaseQrStatus | null>(null);
  const [baseLoading, setBaseLoading] = useState(true);
  const [baseBusy, setBaseBusy] = useState(false);
  const [baseMsg, setBaseMsg] = useState('');
  const [baseErr, setBaseErr] = useState('');
  const [baseNote, setBaseNote] = useState('');
  const [testAmount, setTestAmount] = useState('50');
  const [testLoading, setTestLoading] = useState(false);
  const [testPreview, setTestPreview] = useState<BaseQrPreviewResponse | null>(null);

  const loadBaseQr = async () => {
    setBaseLoading(true);
    try {
      const res = await apiFetch<BaseQrStatus>('/api/admin/base-qr');
      setBaseQr(res);
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to load base QR status.');
    } finally {
      setBaseLoading(false);
    }
  };

  const loadCatalog = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await apiFetch<AmountQrCatalogResponse>('/api/admin/amount-qrs');
      setData(res);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to load amount-wise QR list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.all([loadBaseQr(), loadCatalog()]);
  }, []);

  const runTestPreview = async (
    overrideAmount?: number,
    overrideDynamic?: boolean,
    overrideDecimals?: 0 | 2,
  ) => {
    const amt = overrideAmount ?? Number(testAmount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000) {
      setBaseErr('Enter a valid positive test amount (e.g., 10, 50, 250).');
      return;
    }
    setBaseErr('');
    setTestLoading(true);
    try {
      const res = await apiFetch<BaseQrPreviewResponse>('/api/admin/base-qr/preview', {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          setDynamic: overrideDynamic ?? baseQr?.baseQrDynamic ?? true,
          decimalPlaces: overrideDecimals ?? baseQr?.baseQrDecimals ?? 0,
        }),
      });
      setTestPreview(res);
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Could not generate test QR.');
    } finally {
      setTestLoading(false);
    }
  };

  const handleUploadBaseQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBaseMsg('');
    setBaseErr('');
    setBaseNote('');
    setBaseBusy(true);
    try {
      const decoded = await decodeQrFromImageFile(file);
      const check = validateEmvQrPayload(decoded);
      if (!check.valid) {
        setBaseErr(check.error || 'This image is not a valid EMVCo / Raast merchant QR code.');
        return;
      }
      const nextDynamic = baseQr?.baseQrDynamic ?? true;
      const nextDecimals: 0 | 2 = baseQr?.baseQrDecimals ?? 0;
      const res = await apiFetch<BaseQrStatus & { ok: boolean }>('/api/admin/base-qr', {
        method: 'PUT',
        body: JSON.stringify({
          baseQrPayload: decoded,
          baseQrDynamic: nextDynamic,
          baseQrDecimals: nextDecimals,
        }),
      });
      setBaseQr(res);
      setBaseNote(
        check.hasExistingAmount
          ? `Original QR contained a fixed amount (${check.existingAmount}); it will be replaced with each Challan 32-A total automatically.`
          : '',
      );
      setBaseMsg(
        'Base merchant QR saved. Every Challan 32-A amount will now generate a matching QR automatically.',
      );
      const parsedTest = Number(testAmount);
      if (Number.isFinite(parsedTest) && parsedTest > 0) {
        await runTestPreview(parsedTest, res.baseQrDynamic, res.baseQrDecimals);
      }
    } catch (error) {
      setBaseErr(
        error instanceof Error
          ? error.message
          : 'Could not read or save the uploaded QR image.',
      );
    } finally {
      setBaseBusy(false);
    }
  };

  const handleUpdateBaseOptions = async (next: {
    baseQrDynamic?: boolean;
    baseQrDecimals?: 0 | 2;
  }) => {
    if (!baseQr?.configured) return;
    setBaseMsg('');
    setBaseErr('');
    setBaseBusy(true);
    try {
      const res = await apiFetch<BaseQrStatus & { ok: boolean }>('/api/admin/base-qr', {
        method: 'PUT',
        body: JSON.stringify({
          baseQrDynamic: next.baseQrDynamic ?? baseQr.baseQrDynamic,
          baseQrDecimals: next.baseQrDecimals ?? baseQr.baseQrDecimals,
        }),
      });
      setBaseQr(res);
      setBaseMsg('Auto-amount QR formatting updated.');
      if (testPreview) {
        await runTestPreview(Number(testAmount) || testPreview.amount, res.baseQrDynamic, res.baseQrDecimals);
      }
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to update QR options.');
    } finally {
      setBaseBusy(false);
    }
  };

  const handleDeleteBaseQr = async () => {
    setBaseMsg('');
    setBaseErr('');
    setBaseNote('');
    setBaseBusy(true);
    try {
      await apiFetch('/api/admin/base-qr', { method: 'DELETE' });
      setBaseQr((prev) => ({
        configured: false,
        baseQrDynamic: prev?.baseQrDynamic ?? true,
        baseQrDecimals: prev?.baseQrDecimals ?? 0,
      }));
      setTestPreview(null);
      setBaseMsg(
        'Base QR removed. Challans will use custom overrides (if any) or the Default QR fallback.',
      );
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to remove base QR.');
    } finally {
      setBaseBusy(false);
    }
  };

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = search.trim().replace(/[^0-9]/g, '');
    return data.items.filter((item) => {
      if (filter === 'single' && !item.isSinglePack) return false;
      if (filter === 'uploaded' && !item.hasQr) return false;
      if (filter === 'missing' && item.hasQr) return false;
      if (q && !String(item.amount).includes(q)) return false;
      return true;
    });
  }, [data, filter, search]);

  const handleUploadForAmount = async (amount: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg('');
    setErr('');
    setBusyAmount(amount);
    try {
      const compressed = await compressAmountQrImage(file);
      const res = await apiFetch<{ ok: boolean; amount: number; updatedAt: string }>(
        `/api/admin/amount-qrs/${amount}`,
        {
          method: 'PUT',
          body: JSON.stringify({ qrImage: compressed }),
        },
      );
      setData((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((item) =>
          item.amount === amount ? { ...item, hasQr: true, updatedAt: res.updatedAt } : item,
        );
        return {
          ...prev,
          items: nextItems,
          uploadedCount: nextItems.filter((i) => i.hasQr).length,
        };
      });
      if (previewAmount === amount) {
        setPreviewImage(compressed);
      }
      setMsg(`QR code saved for Rs ${amount.toLocaleString()}/-.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : `Failed to upload QR for Rs ${amount}.`);
    } finally {
      setBusyAmount(null);
    }
  };

  const handlePreview = async (amount: number) => {
    setErr('');
    setPreviewAmount(amount);
    setPreviewImage('');
    setPreviewLoading(true);
    try {
      const res = await apiFetch<{ amount: number; qrImage: string }>(
        `/api/admin/amount-qrs/${amount}`,
      );
      setPreviewImage(res.qrImage);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not load QR preview.');
      setPreviewAmount(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDelete = async (amount: number) => {
    setMsg('');
    setErr('');
    setBusyAmount(amount);
    try {
      await apiFetch(`/api/admin/amount-qrs/${amount}`, { method: 'DELETE' });
      setData((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((item) =>
          item.amount === amount ? { ...item, hasQr: false, updatedAt: '' } : item,
        );
        return {
          ...prev,
          items: nextItems,
          uploadedCount: nextItems.filter((i) => i.hasQr).length,
        };
      });
      if (previewAmount === amount) {
        setPreviewAmount(null);
        setPreviewImage('');
      }
      setMsg(`Removed custom QR for Rs ${amount.toLocaleString()}/- (now uses Default QR fallback).`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to remove QR code.');
    } finally {
      setBusyAmount(null);
    }
  };

  const missingCount = data ? data.totalAmounts - data.uploadedCount : 0;

  return (
    <div className="space-y-4">
      {/* Single Base EMVCo / Raast QR Auto-Amount Generator */}
      <div className="border border-[#1a7a3a]/40 rounded p-4 bg-[#f7faf7] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-neutral-900">
                  Auto-Amount Base QR Generator (Upload Once)
                </p>
                {baseLoading ? (
                  <span className="text-[10px] font-semibold text-neutral-500">Checking...</span>
                ) : baseQr?.configured ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#1a7a3a] bg-[#e6f5ea] border border-[#b7d9bf] px-1.5 py-0.5 rounded">
                    <CheckCircle2 className="w-3 h-3" />
                    Active
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase text-neutral-600 bg-white border border-neutral-300 px-1.5 py-0.5 rounded">
                    Not Set
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-600 mt-0.5">
                Upload your Raast / JazzCash / business merchant QR once. The portal reads it
                securely, saves only the verified payload on the server, and automatically builds a
                fresh QR with the exact Challan 32-A amount (Tag 54) and recalculated CRC-16
                checksum for every order — including future rate changes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <label
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border rounded cursor-pointer ${
                baseQr?.configured
                  ? 'text-[#1a7a3a] bg-white border-[#1a7a3a] hover:bg-[#eef7f0]'
                  : 'text-white bg-[#1a7a3a] border-[#145c2c] hover:bg-[#14612e]'
              } ${baseBusy ? 'opacity-50 pointer-events-none' : ''}`}
            >
              {baseBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {baseQr?.configured ? 'Replace Base QR' : 'Upload Base QR'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleUploadBaseQr(e)}
              />
            </label>

            {baseQr?.configured && (
              <button
                type="button"
                onClick={() => void handleDeleteBaseQr()}
                disabled={baseBusy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer disabled:opacity-50"
                title="Remove base QR"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

        {baseQr?.configured && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
            {/* Merchant info & EMVCo toggles */}
            <div className="bg-white border border-[#cde3cd] rounded p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div>
                  <span className="text-neutral-500">Merchant: </span>
                  <span className="font-bold text-neutral-900">
                    {baseQr.merchantName || 'Verified Raast Merchant'}
                  </span>
                  {baseQr.merchantCity && (
                    <span className="text-neutral-600"> · {baseQr.merchantCity}</span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-neutral-600">
                  Currency: {baseQr.currency === '586' || !baseQr.currency ? 'PKR (586)' : baseQr.currency}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100">
                <span className="text-[11px] font-semibold text-neutral-700">QR Type (Tag 01)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={baseBusy}
                    onClick={() => void handleUpdateBaseOptions({ baseQrDynamic: true })}
                    className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                      baseQr.baseQrDynamic
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-[#1a7a3a]'
                    }`}
                  >
                    Dynamic (12)
                  </button>
                  <button
                    type="button"
                    disabled={baseBusy}
                    onClick={() => void handleUpdateBaseOptions({ baseQrDynamic: false })}
                    className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                      !baseQr.baseQrDynamic
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-[#1a7a3a]'
                    }`}
                  >
                    Static (11)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100">
                <span className="text-[11px] font-semibold text-neutral-700">
                  Amount Format (Tag 54)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={baseBusy}
                    onClick={() => void handleUpdateBaseOptions({ baseQrDecimals: 0 })}
                    className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                      baseQr.baseQrDecimals === 0
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-[#1a7a3a]'
                    }`}
                  >
                    Whole PKR
                  </button>
                  <button
                    type="button"
                    disabled={baseBusy}
                    onClick={() => void handleUpdateBaseOptions({ baseQrDecimals: 2 })}
                    className={`px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                      baseQr.baseQrDecimals === 2
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-[#1a7a3a]'
                    }`}
                  >
                    2 Decimals (.00)
                  </button>
                </div>
              </div>
              <p className="text-[10px] text-neutral-500 leading-snug">
                If your bank/JazzCash app does not auto-fill the amount in Dynamic (12) mode, try
                switching to Static (11) or 2 Decimals (.00) and scan-test again.
              </p>
            </div>

            {/* Live Test QR Generator */}
            <div className="bg-white border border-[#cde3cd] rounded p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-neutral-900">
                  Live Test QR Generator
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={10000000}
                    step="1"
                    value={testAmount}
                    onChange={(e) => setTestAmount(e.target.value)}
                    placeholder="50"
                    aria-label="Test amount in PKR"
                    className="w-24 px-2 py-1 text-xs font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                  <button
                    type="button"
                    onClick={() => void runTestPreview()}
                    disabled={testLoading}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1a7a3a] border border-[#145c2c] rounded hover:bg-[#14612e] cursor-pointer disabled:opacity-50"
                  >
                    {testLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <QrCode className="w-3 h-3" />
                    )}
                    Generate Test QR
                  </button>
                </div>
              </div>

              {testPreview ? (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={testPreview.qrImage}
                    alt={`Test QR for Rs ${testPreview.amountFormatted}`}
                    className="w-24 h-24 object-contain bg-white border border-neutral-300 rounded p-1 shrink-0"
                  />
                  <div className="text-[11px] space-y-0.5 text-neutral-700 min-w-0">
                    <p className="font-bold text-neutral-900">
                      Test Rs {Number(testPreview.amount).toLocaleString()}/-
                    </p>
                    <p className="font-mono text-[10px]">
                      Tag 54: <strong>{testPreview.amountFormatted}</strong>
                    </p>
                    <p className="font-mono text-[10px]">
                      Tag 01: <strong>{testPreview.initiationMethod}</strong> (
                      {testPreview.initiationMethod === '12' ? 'Dynamic' : 'Static'})
                    </p>
                    <p className="font-mono text-[10px]">
                      CRC-16: <strong>{testPreview.crc}</strong>
                    </p>
                    <p className="text-[10px] text-neutral-500">
                      Scan with JazzCash / Easypaisa / bank app to verify amount auto-fill.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-neutral-500">
                  Enter any test amount (e.g. 10, 50, 250) and click Generate Test QR to scan-test
                  before collecting payments.
                </p>
              )}
            </div>
          </div>
        )}

        {baseNote && <p className="text-[11px] font-medium text-amber-800">{baseNote}</p>}
        {baseMsg && <p className="text-xs font-semibold text-[#1a7a3a]">{baseMsg}</p>}
        {baseErr && <p className="text-xs font-semibold text-red-700">{baseErr}</p>}
      </div>

      {/* Optional Per-Amount Custom Overrides */}
      <div className="border border-[#b7d9bf] rounded p-4 bg-white space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <QrCode className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-neutral-900">
                Optional Per-Amount Custom QR Overrides (Packs: 1, 5, 7, 15, 20, 50)
              </p>
              <p className="text-[11px] text-neutral-600 mt-0.5">
                {baseQr?.configured
                  ? 'Your single Base QR above already handles every amount automatically. Only upload here if you want to override a specific amount with a separate QR image.'
                  : 'Optionally upload a separate payment QR image for specific Challan 32-A amounts. Amounts without a custom QR use the Base QR (if set) or Default QR fallback.'}
              </p>
            </div>
          </div>

        <button
          type="button"
          onClick={() => void loadCatalog()}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 bg-neutral-50 border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {(
              [
                { id: 'single', label: `Single-Pack (${data.singlePackCount})` },
                { id: 'all', label: `All Amounts (${data.totalAmounts})` },
                { id: 'uploaded', label: `Uploaded (${data.uploadedCount})` },
                { id: 'missing', label: `Missing (${missingCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:border-[#1a7a3a]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-44">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="numeric"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search amount..."
              className="w-full pl-8 pr-2.5 py-1 text-xs font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
            />
          </div>
        </div>
      )}

      {msg && <p className="text-xs font-semibold text-[#1a7a3a]">{msg}</p>}
      {err && <p className="text-xs font-semibold text-red-700">{err}</p>}

      {previewAmount !== null && (
        <div className="p-3 bg-[#f7faf7] border border-[#b7d9bf] rounded flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {previewLoading ? (
              <div className="w-24 h-24 bg-white border border-neutral-200 rounded flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-[#1a7a3a] animate-spin" />
              </div>
            ) : previewImage ? (
              <img
                src={previewImage}
                alt={`QR for Rs ${previewAmount}`}
                className="w-24 h-24 object-contain bg-white border border-neutral-300 rounded p-1"
              />
            ) : null}
            <div>
              <p className="text-xs font-bold text-neutral-900">
                Preview: Rs {previewAmount.toLocaleString()}/- QR Code
              </p>
              <p className="text-[11px] text-neutral-600 mt-0.5">
                Shown only when a generated Challan 32-A totals exactly Rs{' '}
                {previewAmount.toLocaleString()}/-.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPreviewAmount(null);
              setPreviewImage('');
            }}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded hover:bg-neutral-200/70 cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading amount-wise QR codes...
        </div>
      ) : (
        <div className="border border-neutral-200 rounded max-h-[380px] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-neutral-100 border-b border-neutral-200 text-neutral-700 z-10">
              <tr>
                <th className="py-2 px-3 text-left">Challan Amount</th>
                <th className="py-2 px-3 text-left hidden sm:table-cell">Pack Example(s)</th>
                <th className="py-2 px-3 text-left">Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-neutral-500">
                    No matching amounts found.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isBusy = busyAmount === item.amount;
                  return (
                    <tr key={item.amount} className="hover:bg-neutral-50/80">
                      <td className="py-2 px-3 font-mono font-bold text-neutral-900 whitespace-nowrap tabular-nums">
                        Rs {item.amount.toLocaleString()}/-
                        {item.isSinglePack && (
                          <span className="ml-1.5 text-[9px] font-sans font-bold uppercase text-[#1a7a3a] bg-[#eef7f0] border border-[#cde3cd] px-1.5 py-0.5 rounded">
                            Single
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-neutral-600 hidden sm:table-cell">
                        {item.samplePacks.join(' · ')}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {item.hasQr ? (
                          <span className="text-[11px] font-bold text-[#1a7a3a]">
                            Custom QR Saved
                          </span>
                        ) : (
                          <span className="text-[11px] text-neutral-500">
                            {baseQr?.configured ? 'Auto (Base QR)' : 'Default Fallback'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <label
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border rounded cursor-pointer ${
                              item.hasQr
                                ? 'text-[#1a7a3a] bg-white border-[#1a7a3a] hover:bg-[#f4fbf6]'
                                : 'text-white bg-[#1a7a3a] border-[#145c2c] hover:bg-[#14612e]'
                            } ${isBusy ? 'opacity-50 pointer-events-none' : ''}`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            {item.hasQr ? 'Replace' : 'Upload QR'}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => void handleUploadForAmount(item.amount, e)}
                            />
                          </label>

                          {item.hasQr && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handlePreview(item.amount)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
                                title="Preview QR code"
                              >
                                <Eye className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(item.amount)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer disabled:opacity-50"
                                title="Remove custom QR code"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </div>
  );
}
