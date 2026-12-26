import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  Move,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  DEFAULT_HIGH_STAMP_TEMPLATE,
  DEFAULT_LOW_STAMP_TEMPLATE,
  getElementOffsetMm,
  getElementScalePct,
  HighValueChallan,
  LogoPosition,
  PortalConfig,
  QrPosition,
  StampElementId,
  StampRecord,
  StampTemplateConfig,
  WatermarkPosition,
} from '../types';
import { downloadHighValueStampPdf } from '../utils/highValueStampPdf';
import { downloadStampPdf } from '../utils/stampPdf';
import { HighValueStampDocument } from './HighValueStampDocument';
import { StampDocument } from './StampDocument';

interface AdminTemplateEditorViewProps {
  config: PortalConfig;
  onConfigUpdated: (cfg: PortalConfig) => void;
}

function compressTemplateImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 560;
        const scale =
          Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // Preserve PNG transparency if uploaded as PNG/WebP
        const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const dataUrl = mime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.84);
        if (dataUrl.length > 680_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

const SAMPLE_LOW_STAMP: StampRecord = {
  id: 'PB-MLT-SAMPLE12345678',
  serialNo: 1,
  vendorUid: 'sample-vendor',
  vendorInformation: 'Sample Vendor | PB-MLT-01 | Tehsil Office',
  type: 'Low Denomination',
  amount: 100,
  amountInWords: 'One Hundred Rupees Only',
  description: 'AGREEMENT OR MEMORANDUM OF AN AGREEMENT - 5(ccc)',
  applicantName: 'MUHAMMAD ALI',
  applicantCnic: '36302-1234567-1',
  relationType: 'S/O',
  relationName: 'MUHAMMAD ASLAM',
  applicantContact: '0300-1234567',
  applicantEmail: 'applicant@example.com',
  agent: 'Self',
  address: 'MULTAN',
  reason: 'FOR AGREEMENT',
  issueDateDisplay: '25-Dec-2026 02:15:30 PM',
  validityDateDisplay: '01-Jan-2027',
  status: 'valid',
  createdAt: new Date().toISOString(),
};

const SAMPLE_HIGH_CHALLAN: HighValueChallan = {
  id: '2026SAMPLE001A2B',
  psid: '40172612250001234',
  vendorUid: 'sample-vendor',
  vendorName: 'Sample Vendor',
  vendorCode: 'PB-MLT-01',
  vendorPhone: '0300-1234567',
  vendorCnic: '36302-1234567-1',
  stampType: 'Non-Judicial',
  headOfAccount: 'B02701 (N.J.)',
  district: 'Multan',
  tehsil: 'Multan City',
  denomination: 1200,
  serviceFee: 15,
  totalPayable: 1215,
  amountInWords: 'One Thousand Two Hundred Rupees Only',
  purpose: 'AGREEMENT OR MEMORANDUM OF AN AGREEMENT - 5(ccc)',
  contractAmount: 240000,
  propertyAddress: 'Sample Property, Multan',
  tenderedBy: 'Self',
  dutyPaidBy: 'First Party',
  agent: null,
  firstParty: {
    name: 'MUHAMMAD ALI',
    relationType: 'S/O',
    relationName: 'MUHAMMAD ASLAM',
    cnic: '36302-1234567-1',
    phone: '0300-1234567',
    email: 'first@example.com',
    address: 'Model Town, Multan',
  },
  secondParty: {
    name: 'AHMAD RAZA',
    relationType: 'S/O',
    relationName: 'TARIQ MAHMOOD',
    cnic: '36302-7654321-3',
    phone: '0301-7654321',
    email: 'second@example.com',
    address: 'Gulgasht Colony, Multan',
  },
  paymentMethod: 'Easypaisa',
  transactionId: 'TID-SAMPLE-123',
  senderAccount: 'MUHAMMAD ALI',
  slipImage: '',
  status: 'issued',
  stampId: 'HV-PB-MLT-SAMPLE9988',
  issuedAt: new Date().toISOString(),
  adminNote: '',
  printedOnDisplay: '25/12/2026 02:15:30 PM',
  validTillDisplay: '04/01/2027',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const QR_POSITIONS: Array<{ id: QrPosition; label: string }> = [
  { id: 'top-right', label: 'Top Right' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
];

const LOGO_POSITIONS: Array<{ id: LogoPosition; label: string }> = [
  { id: 'left', label: 'Left' },
  { id: 'center', label: 'Center' },
  { id: 'right', label: 'Right' },
];

const WM_POSITIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'top-left', label: '↖ Top L' },
  { id: 'top-center', label: '↑ Top' },
  { id: 'top-right', label: '↗ Top R' },
  { id: 'center-left', label: '← Left' },
  { id: 'center', label: '• Center' },
  { id: 'center-right', label: '→ Right' },
  { id: 'bottom-left', label: '↙ Bot L' },
  { id: 'bottom-center', label: '↓ Bot' },
  { id: 'bottom-right', label: '↘ Bot R' },
];

export function AdminTemplateEditorView({
  config,
  onConfigUpdated,
}: AdminTemplateEditorViewProps) {
  const [activeTab, setActiveTab] = useState<'low' | 'high'>('high');
  const mergeTemplate = (
    base: StampTemplateConfig,
    incoming?: StampTemplateConfig,
  ): StampTemplateConfig => ({
    ...base,
    ...(incoming || {}),
    layoutOffsets: { ...(incoming?.layoutOffsets || {}) },
    layoutScales: { ...(incoming?.layoutScales || {}) },
  });

  const [lowDraft, setLowDraft] = useState<StampTemplateConfig>(() =>
    mergeTemplate(DEFAULT_LOW_STAMP_TEMPLATE, config.lowStampTemplate),
  );
  const [highDraft, setHighDraft] = useState<StampTemplateConfig>(() =>
    mergeTemplate(DEFAULT_HIGH_STAMP_TEMPLATE, config.highStampTemplate),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingTest, setDownloadingTest] = useState(false);
  const [dragMode, setDragMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState<StampElementId | null>('logo');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Keep drafts synced when config arrives/refreshes from server (unless admin has unsaved edits)
  useEffect(() => {
    if (isDirty) return;
    setLowDraft(mergeTemplate(DEFAULT_LOW_STAMP_TEMPLATE, config.lowStampTemplate));
    setHighDraft(mergeTemplate(DEFAULT_HIGH_STAMP_TEMPLATE, config.highStampTemplate));
  }, [config.lowStampTemplate, config.highStampTemplate, isDirty]);

  const draft = activeTab === 'low' ? lowDraft : highDraft;
  const setDraft = (updater: (prev: StampTemplateConfig) => StampTemplateConfig) => {
    setMsg('');
    setErr('');
    setIsDirty(true);
    if (activeTab === 'low') {
      setLowDraft(updater);
    } else {
      setHighDraft(updater);
    }
  };

  const handleMoveElement = (id: StampElementId, xMm: number, yMm: number) => {
    setDraft((prev) => {
      if (id === 'logo') {
        return {
          ...prev,
          logoOffsetX: Math.max(-160, Math.min(160, xMm)),
          logoOffsetY: Math.max(-100, Math.min(220, yMm)),
        };
      }
      if (id === 'watermark') {
        return {
          ...prev,
          watermarkOffsetX: Math.max(-120, Math.min(120, xMm)),
          watermarkOffsetY: Math.max(-160, Math.min(160, yMm)),
        };
      }
      return {
        ...prev,
        layoutOffsets: {
          ...(prev.layoutOffsets || {}),
          [id]: {
            x: Math.max(-160, Math.min(160, xMm)),
            y: Math.max(-220, Math.min(220, yMm)),
          },
        },
      };
    });
  };

  const handleResizeElement = (id: StampElementId, value: number) => {
    setDraft((prev) => {
      if (id === 'logo') {
        return { ...prev, logoSize: Math.max(10, Math.min(65, Math.round(value))) };
      }
      if (id === 'watermark') {
        return { ...prev, watermarkSize: Math.max(30, Math.min(190, Math.round(value))) };
      }
      const max = id === 'qr' ? 220 : 200;
      const pct = Math.max(50, Math.min(max, Math.round(value)));
      return {
        ...prev,
        layoutScales: {
          ...(prev.layoutScales || {}),
          [id]: pct,
        },
      };
    });
  };

  const handleResetElementPos = (id: StampElementId) => {
    handleMoveElement(id, 0, 0);
    if (id === 'logo') {
      handleResizeElement(id, activeTab === 'low' ? 14 : 32);
    } else if (id === 'watermark') {
      handleResizeElement(id, activeTab === 'low' ? 88 : 108);
    } else {
      handleResizeElement(id, 100);
    }
  };

  const handleResetAllPositions = () => {
    setDraft((prev) => ({
      ...prev,
      logoSize: activeTab === 'low' ? 14 : 32,
      logoOffsetX: 0,
      logoOffsetY: 0,
      watermarkSize: activeTab === 'low' ? 88 : 108,
      watermarkOffsetX: 0,
      watermarkOffsetY: activeTab === 'high' ? 18 : 0,
      layoutOffsets: {},
      layoutScales: {},
    }));
  };

  const getSizeMeta = (id: StampElementId): { min: number; max: number; value: number; unit: string } => {
    if (id === 'logo') {
      return { min: 10, max: 65, value: draft.logoSize ?? (activeTab === 'low' ? 14 : 32), unit: 'mm' };
    }
    if (id === 'watermark') {
      return { min: 30, max: 190, value: draft.watermarkSize ?? (activeTab === 'low' ? 88 : 108), unit: 'mm' };
    }
    return { min: 50, max: id === 'qr' ? 220 : 200, value: getElementScalePct(draft, id), unit: '%' };
  };

  const draggableItems: Array<{ id: StampElementId; label: string }> =
    activeTab === 'low'
      ? [
          { id: 'logo', label: 'Logo' },
          { id: 'watermark', label: 'Watermark' },
          { id: 'heading', label: 'Heading' },
          { id: 'summary', label: 'Barcode & ID' },
          { id: 'details', label: 'Details' },
          { id: 'note', label: 'Urdu Note' },
          { id: 'qr', label: 'QR' },
        ]
      : [
          { id: 'logo', label: 'Logo' },
          { id: 'watermark', label: 'Watermark' },
          { id: 'heading', label: 'Heading' },
          { id: 'summary', label: 'ID & Amount' },
          { id: 'details', label: 'Details' },
          { id: 'divider', label: 'Divider Line' },
          { id: 'qr', label: 'QR' },
          { id: 'pageNumber', label: 'Page #' },
        ];

  const selectedOff = selectedElement ? getElementOffsetMm(draft, selectedElement) : { x: 0, y: 0 };

  const handleImageUpload = async (
    field: 'logoImage' | 'watermarkImage',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    try {
      const dataUrl = await compressTemplateImage(file);
      setDraft((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (uploadErr) {
      setErr(uploadErr instanceof Error ? uploadErr.message : 'Failed to load image.');
    }
  };

  const handleResetCurrent = () => {
    setMsg('');
    setErr('');
    setIsDirty(true);
    if (activeTab === 'low') {
      setLowDraft({ ...DEFAULT_LOW_STAMP_TEMPLATE, layoutOffsets: {} });
    } else {
      setHighDraft({ ...DEFAULT_HIGH_STAMP_TEMPLATE, layoutOffsets: {} });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ ok: boolean; config: PortalConfig }>('/api/admin/templates', {
        method: 'PUT',
        body: JSON.stringify({
          lowStampTemplate: lowDraft,
          highStampTemplate: highDraft,
        }),
      });
      const savedLow = mergeTemplate(DEFAULT_LOW_STAMP_TEMPLATE, res.config.lowStampTemplate);
      const savedHigh = mergeTemplate(DEFAULT_HIGH_STAMP_TEMPLATE, res.config.highStampTemplate);
      setLowDraft(savedLow);
      setHighDraft(savedHigh);
      setIsDirty(false);
      onConfigUpdated(res.config);
      setMsg('Both E-Stamp templates saved! All stamps & PDF downloads now use these exact positions.');
    } catch (saveErr) {
      setErr(saveErr instanceof Error ? saveErr.message : 'Failed to save templates.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestDownload = async () => {
    setDownloadingTest(true);
    setErr('');
    try {
      if (activeTab === 'low') {
        await downloadStampPdf(SAMPLE_LOW_STAMP, lowDraft);
      } else {
        await downloadHighValueStampPdf(SAMPLE_HIGH_CHALLAN, 1, highDraft);
      }
    } catch (dlErr) {
      setErr(dlErr instanceof Error ? dlErr.message : 'Failed to generate test PDF.');
    } finally {
      setDownloadingTest(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">
            E-Stamp Template Editor (Low &amp; High Value)
          </h2>
          <p className="text-xs text-neutral-600 mt-0.5">
            Upload your custom logo &amp; watermark, adjust opacity, change QR position, and edit
            texts. Saved templates apply automatically to all stamps &amp; PDF downloads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded border border-neutral-200">
            <button
              type="button"
              onClick={() => setActiveTab('low')}
              className={`px-3 py-1.5 text-xs font-bold rounded cursor-pointer ${
                activeTab === 'low'
                  ? 'bg-[#1a7a3a] text-white'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              Low Value (100/200/300)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('high')}
              className={`px-3 py-1.5 text-xs font-bold rounded cursor-pointer ${
                activeTab === 'high'
                  ? 'bg-[#1a7a3a] text-white'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              High Value (500+)
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetCurrent}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {saving ? 'Saving...' : 'Save Templates'}
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded text-xs font-semibold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 bg-red-50 border border-red-300 rounded text-xs font-bold text-red-800">
          {err}
        </div>
      )}

      {/* Split Controls + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
        {/* Controls Panel */}
        <div className="bg-white border border-neutral-200 rounded-md p-4 space-y-4 text-xs">
          <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2">
            {activeTab === 'low' ? 'Low-Denomination Stamp Controls' : 'High-Value Stamp Controls'}
          </h3>

          {/* Custom Logo Upload, Size & Position */}
          <div className="space-y-2.5">
            <label className="block font-bold text-neutral-800">Custom Logo (Corner / Seal)</label>
            <div className="flex items-center gap-2">
              {draft.logoImage ? (
                <img
                  src={draft.logoImage}
                  alt="Logo preview"
                  className="w-12 h-12 object-contain border border-neutral-300 rounded bg-white p-1"
                />
              ) : (
                <div className="w-12 h-12 border border-dashed border-neutral-300 rounded flex items-center justify-center text-neutral-400">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold bg-neutral-50 border border-neutral-300 rounded cursor-pointer hover:bg-neutral-100">
                <Upload className="w-3.5 h-3.5 text-[#1a7a3a]" />
                <span>{draft.logoImage ? 'Change Logo' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleImageUpload('logoImage', e)}
                  className="hidden"
                />
              </label>
              {draft.logoImage && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, logoImage: '' }))}
                  className="p-2 text-red-700 bg-red-50 border border-red-200 rounded cursor-pointer"
                  title="Remove custom logo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-neutral-700">Logo Size</span>
                <span className="font-mono font-bold text-[#1a7a3a] tabular-nums">
                  {draft.logoSize ?? (activeTab === 'low' ? 14 : 32)} mm
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={65}
                value={draft.logoSize ?? (activeTab === 'low' ? 14 : 32)}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, logoSize: Number(e.target.value) }))
                }
                className="w-full accent-[#1a7a3a] cursor-pointer"
              />
            </div>

            <div>
              <span className="block font-semibold text-neutral-700 mb-1">Logo Position</span>
              <div className="grid grid-cols-3 gap-1.5">
                {LOGO_POSITIONS.map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, logoPosition: pos.id }))}
                    className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                      (draft.logoPosition || 'left') === pos.id
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-[10.5px] font-semibold text-neutral-600">Move X</span>
                  <span className="font-mono text-[10px] text-neutral-700 tabular-nums">
                    {draft.logoOffsetX ?? 0} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={-120}
                  max={120}
                  value={draft.logoOffsetX ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, logoOffsetX: Number(e.target.value) }))
                  }
                  className="w-full accent-[#1a7a3a] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-[10.5px] font-semibold text-neutral-600">Move Y</span>
                  <span className="font-mono text-[10px] text-neutral-700 tabular-nums">
                    {draft.logoOffsetY ?? 0} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={-60}
                  max={180}
                  value={draft.logoOffsetY ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, logoOffsetY: Number(e.target.value) }))
                  }
                  className="w-full accent-[#1a7a3a] cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Watermark Upload, Size, Position & Opacity */}
          <div className="space-y-2.5 pt-2 border-t border-neutral-200">
            <div className="flex items-center justify-between">
              <label className="font-bold text-neutral-800">Watermark (Background Logo)</label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.showWatermark}
                  onChange={(e) => setDraft((p) => ({ ...p, showWatermark: e.target.checked }))}
                  className="accent-[#1a7a3a]"
                />
                <span>Show</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              {draft.watermarkImage ? (
                <img
                  src={draft.watermarkImage}
                  alt="Watermark preview"
                  className="w-12 h-12 object-contain border border-neutral-300 rounded bg-white p-1"
                />
              ) : (
                <div className="w-12 h-12 border border-dashed border-neutral-300 rounded flex items-center justify-center text-[9px] text-neutral-400 text-center px-1">
                  Auto
                </div>
              )}
              <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold bg-neutral-50 border border-neutral-300 rounded cursor-pointer hover:bg-neutral-100">
                <Upload className="w-3.5 h-3.5 text-[#1a7a3a]" />
                <span>{draft.watermarkImage ? 'Change Watermark' : 'Upload Watermark'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleImageUpload('watermarkImage', e)}
                  className="hidden"
                />
              </label>
              {draft.watermarkImage && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, watermarkImage: '' }))}
                  className="p-2 text-red-700 bg-red-50 border border-red-200 rounded cursor-pointer"
                  title="Remove custom watermark"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[10.5px] text-neutral-500">
              If empty, uses your uploaded logo (or the default Private ID seal).
            </p>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-neutral-700">Watermark Size</span>
                <span className="font-mono font-bold text-[#1a7a3a] tabular-nums">
                  {draft.watermarkSize ?? (activeTab === 'low' ? 88 : 108)} mm
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={190}
                value={draft.watermarkSize ?? (activeTab === 'low' ? 88 : 108)}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, watermarkSize: Number(e.target.value) }))
                }
                className="w-full accent-[#1a7a3a] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-neutral-700">Watermark Opacity</span>
                <span className="font-mono font-bold text-[#1a7a3a] tabular-nums">
                  {draft.watermarkOpacity}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={draft.watermarkOpacity}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, watermarkOpacity: Number(e.target.value) }))
                }
                className="w-full accent-[#1a7a3a] cursor-pointer"
              />
            </div>

            <div>
              <span className="block font-semibold text-neutral-700 mb-1">Watermark Position</span>
              <div className="grid grid-cols-3 gap-1">
                {WM_POSITIONS.map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        watermarkPosition: pos.id,
                        watermarkOffsetX: 0,
                        watermarkOffsetY: 0,
                      }))
                    }
                    className={`px-1.5 py-1 text-[10.5px] font-semibold rounded border cursor-pointer ${
                      (draft.watermarkPosition || 'center') === pos.id
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-[10.5px] font-semibold text-neutral-600">Move X (L/R)</span>
                  <span className="font-mono text-[10px] text-neutral-700 tabular-nums">
                    {draft.watermarkOffsetX ?? 0} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={-120}
                  max={120}
                  value={draft.watermarkOffsetX ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, watermarkOffsetX: Number(e.target.value) }))
                  }
                  className="w-full accent-[#1a7a3a] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-[10.5px] font-semibold text-neutral-600">Move Y (U/D)</span>
                  <span className="font-mono text-[10px] text-neutral-700 tabular-nums">
                    {draft.watermarkOffsetY ?? 0} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={-160}
                  max={160}
                  value={draft.watermarkOffsetY ?? 0}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, watermarkOffsetY: Number(e.target.value) }))
                  }
                  className="w-full accent-[#1a7a3a] cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* QR Code Position & Caption */}
          <div className="space-y-2 pt-2 border-t border-neutral-200">
            <label className="block font-bold text-neutral-800">QR Code Position</label>
            <div className="grid grid-cols-2 gap-1.5">
              {QR_POSITIONS.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, qrPosition: pos.id }))}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded border cursor-pointer ${
                    draft.qrPosition === pos.id
                      ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                      : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                QR Caption (Optional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={draft.qrCaption}
                onChange={(e) => setDraft((p) => ({ ...p, qrCaption: e.target.value }))}
                placeholder="e.g. Scan for online verification"
                className="w-full px-2.5 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>
          </div>

          {/* Editable Text Fields */}
          <div className="space-y-2.5 pt-2 border-t border-neutral-200">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Main Heading</label>
              <input
                type="text"
                maxLength={80}
                value={draft.heading}
                onChange={(e) => setDraft((p) => ({ ...p, heading: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Sub-Heading (Optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={draft.subHeading}
                onChange={(e) => setDraft((p) => ({ ...p, subHeading: e.target.value }))}
                placeholder="e.g. (PRIVATE VENDOR ID)"
                className="w-full px-2.5 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            {activeTab === 'low' && (
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Urdu Note (Inside Box)
                </label>
                <textarea
                  dir="rtl"
                  lang="ur"
                  rows={3}
                  maxLength={400}
                  value={draft.urduNote}
                  onChange={(e) => setDraft((p) => ({ ...p, urduNote: e.target.value }))}
                  className="w-full px-2.5 py-1.5 font-urdu text-xs leading-relaxed border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
            )}

            {activeTab === 'high' && (
              <>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Divider Line Text
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.dividerText}
                    onChange={(e) => setDraft((p) => ({ ...p, dividerText: e.target.value }))}
                    placeholder="Please Write Below This Line"
                    className="w-full px-2.5 py-1.5 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <label className="flex items-center gap-2 font-semibold text-neutral-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={draft.showPageNumbers}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, showPageNumbers: e.target.checked }))
                    }
                    className="accent-[#1a7a3a]"
                  />
                  <span>Show Bottom-Center Page Number (Page 1 of N)</span>
                </label>
              </>
            )}
          </div>

          {/* Element Sizes (Resize Everything!) */}
          <div className="space-y-2.5 pt-2 border-t border-neutral-200">
            <div className="flex items-center justify-between">
              <label className="font-bold text-neutral-800">All Element Sizes</label>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    logoSize: activeTab === 'low' ? 14 : 32,
                    watermarkSize: activeTab === 'low' ? 88 : 108,
                    layoutScales: {},
                  }))
                }
                className="text-[10.5px] font-semibold text-[#1a7a3a] hover:underline cursor-pointer"
              >
                Reset Sizes
              </button>
            </div>
            {draggableItems
              .filter((item) => item.id !== 'logo' && item.id !== 'watermark')
              .map((item) => {
                const meta = getSizeMeta(item.id);
                return (
                  <div key={item.id}>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[11px] font-semibold text-neutral-700">
                        {item.label} Size
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-[#1a7a3a] tabular-nums">
                        {meta.value}
                        {meta.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={meta.min}
                      max={meta.max}
                      value={meta.value}
                      onChange={(e) => handleResizeElement(item.id, Number(e.target.value))}
                      className="w-full accent-[#1a7a3a] cursor-pointer"
                    />
                  </div>
                );
              })}
          </div>
        </div>

        {/* Live Preview Pane */}
        <div className="bg-neutral-100 border border-neutral-300 rounded-md p-3 sm:p-5 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
              Live Preview —{' '}
              {activeTab === 'low' ? 'Low Denomination E-Stamp' : 'High-Value E-Stamp (Page 1)'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {isDirty && (
                <span className="text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-1 rounded">
                  Unsaved changes
                </span>
              )}
              <button
                type="button"
                disabled={downloadingTest}
                onClick={() => void handleTestDownload()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
              >
                {downloadingTest ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#1a7a3a]" />
                )}
                Test PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setDragMode((v) => !v);
                  if (!dragMode) setSelectedElement('logo');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded border cursor-pointer transition-colors ${
                  dragMode
                    ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                    : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-50'
                }`}
              >
                <Move className="w-3.5 h-3.5" />
                {dragMode ? 'Drag & Drop: ON' : 'Enable Drag & Drop Edit'}
              </button>
            </div>
          </div>

          {dragMode && (
            <div className="mb-3 bg-white border border-emerald-300 rounded-md p-2.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-950">
                  Drag any logo, watermark, or text block freely — other text stays fixed in place.
                </span>
                <div className="flex items-center gap-2">
                  {selectedElement && (
                    <span className="font-mono text-[11px] font-bold text-[#1a7a3a] tabular-nums">
                      X: {selectedOff.x}mm · Y: {selectedOff.y}mm
                    </span>
                  )}
                  {selectedElement && (
                    <button
                      type="button"
                      onClick={() => handleResetElementPos(selectedElement)}
                      className="px-2 py-1 text-[11px] font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                    >
                      Reset Selected
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetAllPositions}
                    className="px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                  >
                    Reset All
                  </button>
                </div>
              </div>
              {selectedElement && (() => {
                const meta = getSizeMeta(selectedElement);
                const selLabel =
                  draggableItems.find((d) => d.id === selectedElement)?.label || selectedElement;
                return (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-emerald-200">
                    <span className="font-bold text-neutral-800 whitespace-nowrap">
                      {selLabel} Size:
                    </span>
                    <input
                      type="range"
                      min={meta.min}
                      max={meta.max}
                      value={meta.value}
                      onChange={(e) =>
                        handleResizeElement(selectedElement, Number(e.target.value))
                      }
                      className="flex-1 min-w-[140px] accent-[#1a7a3a] cursor-pointer"
                    />
                    <span className="font-mono font-bold text-[#1a7a3a] tabular-nums w-14 text-right">
                      {meta.value}
                      {meta.unit}
                    </span>
                  </div>
                );
              })()}
              <div className="flex flex-wrap items-center gap-1.5">
                {draggableItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedElement(item.id)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                      selectedElement === item.id
                        ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'low' ? (
            <StampDocument
              stamp={SAMPLE_LOW_STAMP}
              template={lowDraft}
              editMode={dragMode}
              selectedElement={selectedElement}
              onSelectElement={setSelectedElement}
              onMoveElement={handleMoveElement}
            />
          ) : (
            <HighValueStampDocument
              challan={SAMPLE_HIGH_CHALLAN}
              pageCount={1}
              template={highDraft}
              editMode={dragMode}
              selectedElement={selectedElement}
              onSelectElement={setSelectedElement}
              onMoveElement={handleMoveElement}
            />
          )}
        </div>
      </div>
    </div>
  );
}
