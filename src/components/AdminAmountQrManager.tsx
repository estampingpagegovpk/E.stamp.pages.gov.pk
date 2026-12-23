import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../api';
import { decodeQrFromImageFile } from '../utils/decodeQrImage';
import { validateEmvQrPayload } from '../utils/emvQr';

interface BaseQrStatus {
  configured: boolean;
  qrFormat?: 'p2m' | 'p2p';
  merchantName?: string;
  merchantCity?: string;
  currency?: string;
  initiationMethod?: string;
  payloadLength?: number;
  baseQrDynamic: boolean;
  baseQrDecimals: 0 | 2;
  receiverName?: string;
}

interface BaseQrPreviewResponse {
  amount: number;
  amountFormatted: string;
  initiationMethod: string;
  crc: string;
  qrFormat?: 'p2m' | 'p2p';
  amountTag?: '54' | '05';
  qrImage: string;
}

export function AdminAmountQrManager() {
  const [baseQr, setBaseQr] = useState<BaseQrStatus | null>(null);
  const [baseLoading, setBaseLoading] = useState(true);
  const [baseBusy, setBaseBusy] = useState(false);
  const [baseMsg, setBaseMsg] = useState('');
  const [baseErr, setBaseErr] = useState('');
  const [baseNote, setBaseNote] = useState('');
  const [testAmount, setTestAmount] = useState('50');
  const [testLoading, setTestLoading] = useState(false);
  const [testPreview, setTestPreview] = useState<BaseQrPreviewResponse | null>(null);
  const [receiverNameInput, setReceiverNameInput] = useState('');
  const [savingReceiver, setSavingReceiver] = useState(false);

  const loadBaseQr = async () => {
    setBaseLoading(true);
    try {
      const res = await apiFetch<BaseQrStatus>('/api/admin/base-qr');
      setBaseQr(res);
      setReceiverNameInput(res.receiverName || '');
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to load base QR status.');
    } finally {
      setBaseLoading(false);
    }
  };

  useEffect(() => {
    void loadBaseQr();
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
        'Base merchant QR detected and saved. Every Challan 32-A amount will now generate a matching QR automatically from this account.',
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
        await runTestPreview(
          Number(testAmount) || testPreview.amount,
          res.baseQrDynamic,
          res.baseQrDecimals,
        );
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
        receiverName: '',
      }));
      setReceiverNameInput('');
      setTestPreview(null);
      setBaseMsg('Base QR removed. Upload a new merchant QR code to resume auto-amount generation.');
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to remove base QR.');
    } finally {
      setBaseBusy(false);
    }
  };

  const handleSaveReceiverName = async () => {
    if (!baseQr?.configured) return;
    setBaseMsg('');
    setBaseErr('');
    setSavingReceiver(true);
    try {
      const res = await apiFetch<BaseQrStatus & { ok: boolean }>('/api/admin/base-qr', {
        method: 'PUT',
        body: JSON.stringify({
          receiverName: receiverNameInput.trim(),
        }),
      });
      setBaseQr(res);
      setReceiverNameInput(res.receiverName || '');
      setBaseMsg(
        res.receiverName
          ? `Expected receiver name saved ("${res.receiverName}") for automatic slip verification.`
          : 'Expected receiver name cleared.',
      );
    } catch (error) {
      setBaseErr(error instanceof Error ? error.message : 'Failed to save receiver name.');
    } finally {
      setSavingReceiver(false);
    }
  };

  return (
    <div className="border border-[#1a7a3a]/40 rounded p-4 bg-[#f7faf7] space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-neutral-900">
                Base Payment QR Code (Auto-Amount Generator)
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
              Upload any Pakistani payment QR code — <strong>Easypaisa, JazzCash (Personal or
              Business), SadaPay, NayaPay, or any Bank Raast QR</strong>. The portal detects
              both Personal (P2P <code>000202</code>) and Merchant (P2M <code>000201</code>) QRs
              automatically and builds a fresh valid QR with the exact Challan 32-A amount and
              recalculated CRC-16 checksum for every order.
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
                <span className="text-neutral-500">Account: </span>
                <span className="font-bold text-neutral-900">
                  {baseQr.merchantName || 'Verified Raast Account'}
                </span>
                {baseQr.merchantCity && (
                  <span className="text-neutral-600 font-mono text-[10px]">
                    {' '}· {baseQr.merchantCity}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#eef7f0] text-[#145c2c] border border-[#b7d9bf]">
                  {baseQr.qrFormat === 'p2p' ? 'Raast P2P' : 'Merchant P2M'}
                </span>
                <span className="font-mono text-[10px] text-neutral-600">
                  {baseQr.currency === '586' || !baseQr.currency ? 'PKR' : baseQr.currency}
                </span>
              </div>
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
                Amount Format (Tag {baseQr.qrFormat === 'p2p' ? '05' : '54'})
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

            <div className="pt-2 border-t border-neutral-100 space-y-1.5">
              <label className="block text-[11px] font-semibold text-neutral-700">
                Expected Receiver Name (Optional — for Slip Check)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={receiverNameInput}
                  onChange={(e) => setReceiverNameInput(e.target.value)}
                  maxLength={100}
                  placeholder="Exact account holder / business name"
                  className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveReceiverName()}
                  disabled={savingReceiver || baseBusy}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1a7a3a] border border-[#145c2c] rounded hover:bg-[#14612e] cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {savingReceiver ? 'Saving...' : 'Save'}
                </button>
              </div>
              <p className="text-[10px] text-neutral-500 leading-snug">
                Personal Raast QR codes (like Easypaisa) only carry the IBAN. Adding your exact
                account title here lets the portal verify payment slips even when the screenshot
                masks the IBAN.
              </p>
            </div>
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
                    Tag {testPreview.amountTag || (testPreview.qrFormat === 'p2p' ? '05' : '54')}:{' '}
                    <strong>{testPreview.amountFormatted}</strong>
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
  );
}
