import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../api';
import { PortalConfig } from '../types';
import {
  getDefaultMedallionSrc,
  PORTAL_ICON_CATALOG,
  type MedallionVariant,
} from './PortalMedallions';

const DEFAULT_HEADER_BANNER = '/assets/aistudio/IMG-20261230-WA0005_99c30395.jpg';

interface AdminCustomIconsViewProps {
  config: PortalConfig;
  onConfigUpdated: (cfg: PortalConfig) => void;
}

function readAndCompressImage(
  file: File,
  opts: { maxWidth: number; maxHeight: number; squareCrop?: boolean },
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      reject(new Error('Please select a PNG, JPG, or WebP image file.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Image file is too large (max 8 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser image processing is unavailable.'));
          return;
        }

        if (opts.squareCrop) {
          const size = Math.min(opts.maxWidth, opts.maxHeight, Math.max(img.width, img.height, 256));
          canvas.width = size;
          canvas.height = size;
          ctx.clearRect(0, 0, size, size);
          const scale = Math.max(size / img.width, size / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const offsetX = (size - drawW) / 2;
          const offsetY = (size - drawH) / 2;
          ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        } else {
          const ratio = Math.min(1, opts.maxWidth / img.width, opts.maxHeight / img.height);
          canvas.width = Math.max(1, Math.round(img.width * ratio));
          canvas.height = Math.max(1, Math.round(img.height * ratio));
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }

        const preferPng = file.type === 'image/png';
        let out = canvas.toDataURL(preferPng ? 'image/png' : 'image/webp', 0.88);
        const maxChars = opts.squareCrop ? 440_000 : 700_000;
        if (out.length > maxChars) {
          out = canvas.toDataURL('image/webp', 0.78);
        }
        if (out.length > maxChars) {
          out = canvas.toDataURL('image/jpeg', 0.75);
        }
        if (out.length > maxChars) {
          reject(new Error('Compressed image is still too large. Please pick a simpler image.'));
          return;
        }
        resolve(out);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function AdminCustomIconsView({ config, onConfigUpdated }: AdminCustomIconsViewProps) {
  const savedIcons = config.customIcons || {};
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState('');
  const [savedNoticeKey, setSavedNoticeKey] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const getEffectiveValue = (key: string): string => {
    if (Object.prototype.hasOwnProperty.call(drafts, key)) {
      return drafts[key];
    }
    return savedIcons[key] || '';
  };

  const isDirty = (key: string): boolean => {
    if (!Object.prototype.hasOwnProperty.call(drafts, key)) return false;
    return (drafts[key] || '') !== (savedIcons[key] || '');
  };

  const dirtyKeys = Object.keys(drafts).filter((k) => isDirty(k));
  const totalCustomCount = Object.keys(savedIcons).filter((k) => Boolean(savedIcons[k])).length;

  const handleFilePicked = async (
    key: string,
    file: File | undefined,
    opts: { maxWidth: number; maxHeight: number; squareCrop?: boolean },
  ) => {
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const compressed = await readAndCompressImage(file, opts);
      setDrafts((prev) => ({ ...prev, [key]: compressed }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      const input = fileInputRefs.current[key];
      if (input) input.value = '';
    }
  };

  const persistIcons = async (
    payloadIcons: Record<string, string>,
    mode: 'merge' | 'replace',
    singleKey?: string,
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    if (singleKey) setSavingKey(singleKey);
    else setBulkSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; config: PortalConfig }>('/api/admin/custom-icons', {
        method: 'PUT',
        body: JSON.stringify({ icons: payloadIcons, mode }),
      });
      onConfigUpdated(res.config);
      if (mode === 'replace') {
        setDrafts({});
        setConfirmResetAll(false);
        setStatusMsg('All icons and banner have been reset to default.');
      } else if (singleKey) {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[singleKey];
          return next;
        });
        setSavedNoticeKey(singleKey);
        setStatusMsg('Icon saved and updated across the portal.');
        window.setTimeout(() => {
          setSavedNoticeKey((cur) => (cur === singleKey ? '' : cur));
        }, 2500);
      } else {
        setDrafts({});
        setStatusMsg('All custom icon changes have been saved.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save icon changes.');
    } finally {
      if (singleKey) setSavingKey('');
      else setBulkSaving(false);
    }
  };

  const handleSaveSingle = (key: string) => {
    const val = getEffectiveValue(key);
    void persistIcons({ [key]: val }, 'merge', key);
  };

  const handleResetSingle = (key: string) => {
    if (savedIcons[key]) {
      void persistIcons({ [key]: '' }, 'merge', key);
    } else {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSaveAll = () => {
    if (dirtyKeys.length === 0) return;
    const payload: Record<string, string> = {};
    for (const key of dirtyKeys) {
      payload[key] = drafts[key] || '';
    }
    void persistIcons(payload, 'merge');
  };

  const bannerVal = getEffectiveValue('header-banner');
  const bannerDirty = isDirty('header-banner');
  const bannerIsCustom = Boolean(bannerVal);

  const vendorIcons = PORTAL_ICON_CATALOG.filter((item) => item.group === 'vendor');
  const adminIcons = PORTAL_ICON_CATALOG.filter((item) => item.group === 'admin');

  const renderIconCard = (item: {
    key: MedallionVariant;
    label: string;
    description: string;
  }) => {
    const val = getEffectiveValue(item.key);
    const defaultSrc = getDefaultMedallionSrc(item.key);
    const previewSrc = val || defaultSrc;
    const dirty = isDirty(item.key);
    const isCustom = Boolean(val);
    const isSaving = savingKey === item.key || bulkSaving;
    const justSaved = savedNoticeKey === item.key && !dirty;

    return (
      <div
        key={item.key}
        className={`bg-white border rounded-[6px] p-4 flex flex-col justify-between gap-4 transition-colors ${
          dirty ? 'border-amber-400 bg-amber-50/20' : 'border-[#d8e1db]'
        }`}
      >
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-[116px] h-[116px] rounded-full overflow-hidden bg-white border-2 border-white shadow-[0_3px_10px_rgba(15,35,24,0.16)] ring-1 ring-[#d8e1db]">
            <img
              src={previewSrc}
              alt={item.label}
              className="w-full h-full object-cover object-center select-none"
            />
          </div>

          <div className="space-y-1">
            <h3 className="font-sans text-[14px] font-bold text-[#141b17] leading-snug">
              {item.label}
            </h3>
            <p className="text-[11.5px] text-[#55615b] leading-relaxed">{item.description}</p>
            <div className="text-[11px] font-medium pt-0.5 flex items-center justify-center gap-1.5">
              <span className={isCustom ? 'text-[#24854f]' : 'text-[#66736d]'}>
                {isCustom ? 'Custom Image' : 'Default Icon'}
              </span>
              {dirty && (
                <>
                  <span aria-hidden="true" className="text-neutral-300">
                    ·
                  </span>
                  <span className="text-amber-700">Unsaved</span>
                </>
              )}
              {justSaved && (
                <>
                  <span aria-hidden="true" className="text-neutral-300">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#24854f]">
                    <CheckCircle2 className="w-3 h-3" />
                    Saved
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#e8ece9]">
          <input
            ref={(el) => {
              fileInputRefs.current[item.key] = el;
            }}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) =>
              void handleFilePicked(item.key, e.target.files?.[0], {
                maxWidth: 360,
                maxHeight: 360,
                squareCrop: true,
              })
            }
          />
          <button
            type="button"
            disabled={isSaving}
            onClick={() => fileInputRefs.current[item.key]?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-[#186138] bg-[#eef5f0] border border-[#bfd5c6] rounded hover:bg-[#e1eee5] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Icon
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!dirty || isSaving}
              onClick={() => handleSaveSingle(item.key)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#24854f] rounded hover:bg-[#186138] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {savingKey === item.key ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save
            </button>
            <button
              type="button"
              disabled={(!isCustom && !dirty) || isSaving}
              onClick={() => handleResetSingle(item.key)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#4c5852] bg-white border border-[#cfd6d2] rounded hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="Reset to default icon"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="bg-white border border-[#d8e1db] rounded-[6px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-[#24854f]" />
            <h2 className="text-base sm:text-lg font-bold text-[#141b17]">
              Custom Portal Icons &amp; Top Banner
            </h2>
          </div>
          <p className="text-xs text-[#55615b] leading-relaxed">
            Upload your own PNG, JPG, or WebP image for any icon or top banner, then click{' '}
            <strong className="text-[#141b17]">Save</strong>.{' '}
            <span className="tabular-nums">{totalCustomCount}</span> custom asset
            {totalCustomCount === 1 ? '' : 's'} currently active.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {dirtyKeys.length > 0 && (
            <button
              type="button"
              disabled={bulkSaving || Boolean(savingKey)}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#24854f] rounded hover:bg-[#186138] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {bulkSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save All ({dirtyKeys.length})
            </button>
          )}

          {!confirmResetAll ? (
            <button
              type="button"
              disabled={bulkSaving || (totalCustomCount === 0 && dirtyKeys.length === 0)}
              onClick={() => setConfirmResetAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded px-2 py-1">
              <span className="text-[11px] font-semibold text-red-800 whitespace-nowrap">
                Reset all?
              </span>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={() => void persistIcons({}, 'replace')}
                className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-700 rounded hover:bg-red-800 cursor-pointer"
              >
                Yes
              </button>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={() => setConfirmResetAll(false)}
                className="px-2 py-1 text-[11px] font-semibold text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer"
              >
                No
              </button>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-[6px] px-4 py-3 text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="bg-[#eef5f0] border border-[#b7d6c1] rounded-[6px] px-4 py-3 text-xs font-medium text-[#186138] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Top Header Banner / Logo */}
      <section className="bg-white border border-[#d8e1db] rounded-[6px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#e5ebe7] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#141b17]">Top Header Banner / Logo</h3>
            <p className="text-[11.5px] text-[#55615b]">
              Displayed at the top of every page inside the green portal header bar.
            </p>
          </div>
          <div className="text-[11px] font-medium flex items-center gap-1.5">
            <span className={bannerIsCustom ? 'text-[#24854f]' : 'text-[#66736d]'}>
              {bannerIsCustom ? 'Custom Banner' : 'Default Banner'}
            </span>
            {bannerDirty && (
              <>
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
                <span className="text-amber-700">Unsaved</span>
              </>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#24854f] border-b-2 border-[#186138] rounded-[4px] px-5 py-3 flex items-center justify-between gap-4">
            <img
              src={bannerVal || DEFAULT_HEADER_BANNER}
              alt="Header banner preview"
              className="h-[38px] sm:h-[46px] w-auto max-w-full object-contain rounded-[2px]"
            />
            <span className="hidden sm:inline text-xs text-white/85 whitespace-nowrap">
              Private Vendor ID Portal
            </span>
          </div>

          <input
            ref={(el) => {
              fileInputRefs.current['header-banner'] = el;
            }}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) =>
              void handleFilePicked('header-banner', e.target.files?.[0], {
                maxWidth: 960,
                maxHeight: 200,
              })
            }
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={savingKey === 'header-banner' || bulkSaving}
              onClick={() => fileInputRefs.current['header-banner']?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#186138] bg-[#eef5f0] border border-[#bfd5c6] rounded hover:bg-[#e1eee5] disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Banner
            </button>
            <button
              type="button"
              disabled={!bannerDirty || savingKey === 'header-banner' || bulkSaving}
              onClick={() => handleSaveSingle('header-banner')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#24854f] rounded hover:bg-[#186138] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {savingKey === 'header-banner' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Banner
            </button>
            <button
              type="button"
              disabled={(!bannerIsCustom && !bannerDirty) || savingKey === 'header-banner' || bulkSaving}
              onClick={() => handleResetSingle('header-banner')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4c5852] bg-white border border-[#cfd6d2] rounded hover:bg-neutral-50 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          </div>
        </div>
      </section>

      {/* Vendor Portal Icons */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-[#141b17]">Vendor Portal Icons (7)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {vendorIcons.map((item) => renderIconCard(item))}
        </div>
      </section>

      {/* Admin Console Icons */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-[#141b17]">Admin Console Icons (8)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {adminIcons.map((item) => renderIconCard(item))}
        </div>
      </section>
    </div>
  );
}
