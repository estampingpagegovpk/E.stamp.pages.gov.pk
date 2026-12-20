import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, QrCode, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch } from '../api';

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
    void loadCatalog();
  }, []);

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
    <div className="border border-[#b7d9bf] rounded p-4 bg-white space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <QrCode className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-neutral-900">
              Amount-Wise Scan to Pay QR Codes (Packs: 1, 5, 7, 15, 20, 50)
            </p>
            <p className="text-[11px] text-neutral-600 mt-0.5">
              Upload a separate payment QR code for each Challan 32-A total amount. If a specific
              amount has no uploaded QR yet, the Default QR above is used automatically.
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
                          <span className="text-[11px] text-neutral-500">Default Fallback</span>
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
  );
}
