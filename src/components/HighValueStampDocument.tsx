import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_HIGH_STAMP_TEMPLATE,
  HighValueChallan,
  StampTemplateConfig,
} from '../types';
import { getStampVerificationUrl } from '../utils/stampPdf';

interface HighValueStampDocumentProps {
  challan: HighValueChallan;
  pageCount?: number;
  template?: StampTemplateConfig;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatHvIssueDate(isoOrDisplay?: string): string {
  const d = isoOrDisplay ? new Date(isoOrDisplay) : new Date();
  if (Number.isNaN(d.getTime())) return isoOrDisplay || '';
  const pkt = new Date(d.getTime() + 5 * 60 * 60 * 1000);
  const dd = String(pkt.getUTCDate()).padStart(2, '0');
  const mon = MONTHS[pkt.getUTCMonth()];
  const yyyy = pkt.getUTCFullYear();
  let hours = pkt.getUTCHours();
  const minutes = String(pkt.getUTCMinutes()).padStart(2, '0');
  const seconds = String(pkt.getUTCSeconds()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours %= 12;
  if (hours === 0) hours = 12;
  return `${dd}-${mon}-${yyyy}, ${String(hours).padStart(2, '0')}:${minutes}:${seconds} ${ampm}`;
}

export function formatHvValidityDate(isoOrDisplay?: string, addDays = 7): string {
  const d = isoOrDisplay ? new Date(isoOrDisplay) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pkt = new Date(d.getTime() + 5 * 60 * 60 * 1000 + addDays * 24 * 60 * 60 * 1000);
  const dd = String(pkt.getUTCDate()).padStart(2, '0');
  const mon = MONTHS[pkt.getUTCMonth()];
  const yyyy = pkt.getUTCFullYear();
  return `${dd}-${mon}-${yyyy}`;
}

function PrivateIdSeal({ className = '', muted = false }: { className?: string; muted?: boolean }) {
  const stroke = muted ? '#9e9e9e' : '#111111';
  const accent = muted ? '#b8b8b8' : '#2a2a2a';
  return (
    <svg
      viewBox="0 0 180 180"
      className={className}
      aria-label={muted ? undefined : 'Private Vendor ID Seal'}
      aria-hidden={muted ? true : undefined}
    >
      <circle cx="90" cy="90" r="82" fill="none" stroke={stroke} strokeWidth="2.4" />
      <circle cx="90" cy="90" r="74" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="3 3" />
      <circle cx="90" cy="90" r="64" fill="none" stroke={stroke} strokeWidth="1.8" />
      <path d="M36 96 Q62 84 90 96 T144 96" fill="none" stroke={stroke} strokeWidth="2.2" />
      <path d="M40 107 Q65 95 90 107 T140 107" fill="none" stroke={accent} strokeWidth="1.6" />
      <path d="M48 118 Q69 109 90 118 T132 118" fill="none" stroke={accent} strokeWidth="1.2" />
      <polygon
        points="90,34 94,45 106,45 96,52 100,63 90,56 80,63 84,52 74,45 86,45"
        fill={stroke}
      />
      <text
        x="90"
        y="83"
        textAnchor="middle"
        fontSize="16"
        fontWeight="800"
        letterSpacing="2.5"
        fill={stroke}
        fontFamily="Arial, sans-serif"
      >
        E-STAMP
      </text>
      <text
        x="90"
        y="138"
        textAnchor="middle"
        fontSize="10.5"
        fontWeight="700"
        letterSpacing="1.6"
        fill={accent}
        fontFamily="Arial, sans-serif"
      >
        PRIVATE ID
      </text>
      <path d="M58 152 L90 162 L122 152" fill="none" stroke={stroke} strokeWidth="1.6" />
    </svg>
  );
}

export function HighValueStampDocument({
  challan,
  pageCount = 1,
  template,
}: HighValueStampDocumentProps) {
  const tpl: StampTemplateConfig = {
    ...DEFAULT_HIGH_STAMP_TEMPLATE,
    ...(template || {}),
  };
  const [qrDataUrl, setQrDataUrl] = useState('');
  const stampId = challan.stampId || challan.id;
  const verificationUrl = getStampVerificationUrl(stampId);
  const totalPages = Math.max(1, Math.min(20, Math.floor(pageCount || 1)));

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verificationUrl, {
      width: 240,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [verificationUrl]);

  const issueDisplay = formatHvIssueDate(challan.issuedAt || challan.createdAt);
  const validityDisplay = formatHvValidityDate(challan.issuedAt || challan.createdAt, 7);

  const detailRows: Array<[string, string]> = [
    ['Purpose', challan.purpose],
    ['Applicant', `${challan.firstParty.name} [${challan.firstParty.cnic}]`],
    [challan.firstParty.relationType, challan.firstParty.relationName],
    ['Address', challan.firstParty.address],
    ['Issue Date', issueDisplay],
    ['Delisted On/Validity', validityDisplay],
    ['Paid Through Challan', challan.id],
    ['Reason', `in the favour of ${challan.secondParty.name} [${challan.secondParty.cnic}]`],
  ];

  const qrPos = tpl.qrPosition || 'bottom-right';
  const qrIsTop = qrPos === 'top-right' || qrPos === 'top-left';
  const qrIsLeft = qrPos === 'top-left' || qrPos === 'bottom-left';
  const wmImage = tpl.watermarkImage || tpl.logoImage;
  const wmOpacity = Math.max(0, Math.min(1, (tpl.watermarkOpacity ?? 18) / 100));
  const wmBoxP1 = computeWatermarkRectMm(tpl, 108, 178);
  const wmBoxPn = computeWatermarkRectMm(tpl, 128, 148.5);
  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 32) || 32));
  const logoPos = tpl.logoPosition || 'left';
  const logoOffX = Math.max(-40, Math.min(40, Number(tpl.logoOffsetX ?? 0) || 0));
  const logoOffY = Math.max(-20, Math.min(40, Number(tpl.logoOffsetY ?? 0) || 0));
  const logoPx = Math.round(logoSizeMm * 3.6);

  const qrWidget = (
    <div className="flex flex-col items-center shrink-0">
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt={`Verification QR for ${stampId}`}
          className="w-[82px] h-[82px] print:w-[22mm] print:h-[22mm] object-contain"
        />
      ) : (
        <div className="w-[82px] h-[82px] border border-neutral-300 flex items-center justify-center text-[9px] text-neutral-400">
          QR
        </div>
      )}
      {tpl.qrCaption && (
        <span className="text-[9px] print:text-[7pt] text-neutral-700 mt-1 text-center whitespace-nowrap">
          {tpl.qrCaption}
        </span>
      )}
    </div>
  );

  const pageIndices = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="space-y-6 print:space-y-0">
      {pageIndices.map((pageNum) => {
        const isFirstPage = pageNum === 1;
        return (
          <div
            key={pageNum}
            className={`print-only-sheet relative bg-white text-black w-full max-w-[760px] mx-auto border border-neutral-300 shadow-xs px-8 sm:px-11 py-8 min-h-[1040px] flex flex-col justify-between overflow-hidden print:border-none print:shadow-none print:max-w-none print:w-[210mm] print:min-h-[296mm] print:px-[14mm] print:py-[12mm] ${
              pageNum < totalPages ? 'print:break-after-page' : ''
            }`}
          >
            {/* Full-Page Customizable Watermark Layer (matches PDF coordinates) */}
            {tpl.showWatermark && (() => {
              const box = isFirstPage ? wmBoxP1 : wmBoxPn;
              return (
                <div
                  className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
                  style={{ opacity: wmOpacity }}
                >
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{
                      left: `${box.centerXPercent}%`,
                      top: `${box.centerYPercent}%`,
                      width: `${box.widthPercent}%`,
                    }}
                  >
                    {wmImage ? (
                      <img
                        src={wmImage}
                        alt=""
                        aria-hidden="true"
                        className="w-full h-auto object-contain"
                      />
                    ) : (
                      <PrivateIdSeal muted className="w-full h-auto" />
                    )}
                  </div>
                </div>
              );
            })()}

            {isFirstPage ? (
              <div className="relative z-10">
                {/* Centered Header */}
                <div className="relative text-center mb-5 min-h-[38px]">
                  <h1 className="text-[22px] print:text-[18pt] font-extrabold tracking-[0.03em] leading-[1.18] text-black">
                    {tpl.heading || 'E-STAMP'}
                  </h1>
                  {tpl.subHeading && (
                    <p className="text-[16px] print:text-[13pt] font-extrabold tracking-[0.02em] leading-[1.2] text-black mt-0.5">
                      {tpl.subHeading}
                    </p>
                  )}
                  {qrIsTop && (
                    <div
                      className={`absolute top-0 ${qrIsLeft ? 'left-0' : 'right-0'}`}
                    >
                      {qrWidget}
                    </div>
                  )}
                </div>

                {/* Logo / Seal (Left / Center / Right) + Stacked Stamp Summary */}
                <div
                  className={`flex gap-6 sm:gap-10 mb-5 ${
                    logoPos === 'right'
                      ? 'flex-row-reverse items-start justify-between'
                      : logoPos === 'center'
                      ? 'flex-col items-center text-center'
                      : 'flex-row items-start'
                  }`}
                >
                  <div
                    className="shrink-0 flex items-center justify-center"
                    style={{
                      width: `${logoPx}px`,
                      height: `${logoPx}px`,
                      transform: `translate(${Math.round(logoOffX * 3.6)}px, ${Math.round(logoOffY * 3.6)}px)`,
                    }}
                  >
                    {tpl.logoImage ? (
                      <img
                        src={tpl.logoImage}
                        alt="Custom Stamp Logo"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <PrivateIdSeal className="w-full h-full" />
                    )}
                  </div>

                  <div className="pt-2 space-y-2 text-[12px] print:text-[9.8pt] leading-[1.35] text-black font-normal">
                    <p className="font-semibold tracking-tight tabular-nums">{stampId}</p>
                    <p className="tabular-nums">PSID-{challan.psid}</p>
                    <p className="tabular-nums">Rs {challan.denomination.toLocaleString()}/-</p>
                    <p>{challan.amountInWords}</p>
                  </div>
                </div>

                {/* Colon-Aligned Details Table (No Divider Lines) */}
                <div className="space-y-[4px] text-[11.5px] print:text-[9.3pt] leading-[1.42] text-black mt-3">
                  {detailRows.map(([label, value]) => (
                    <div
                      key={label}
                      className="grid grid-cols-[155px_12px_1fr] print:grid-cols-[44mm_4mm_1fr] items-start"
                    >
                      <span className="text-black font-normal">{label}</span>
                      <span className="text-black text-center">:</span>
                      <span className="text-black break-words">{value || '—'}</span>
                    </div>
                  ))}
                </div>

                {/* Bordered White Urdu Note Box */}
                <div className="mt-5 border-[1.4px] border-black bg-white/95 px-4 py-3 text-right">
                  <p
                    dir="rtl"
                    lang="ur"
                    className="font-urdu text-[11.5px] print:text-[9.5pt] leading-[1.9] text-black"
                  >
                    {tpl.urduNote || DEFAULT_HIGH_STAMP_TEMPLATE.urduNote}
                  </p>
                </div>

                {/* Divider Line with Centered Label */}
                {tpl.dividerText !== '' && (
                  <div className="mt-6 flex items-center gap-3">
                    <div className="flex-1 h-[1px] bg-neutral-400" />
                    <span className="text-[8.5px] print:text-[7pt] font-semibold text-neutral-700 whitespace-nowrap tracking-wide">
                      {tpl.dividerText}
                    </span>
                    <div className="flex-1 h-[1px] bg-neutral-400" />
                  </div>
                )}
              </div>
            ) : (
              <div className="relative z-10 h-4">
                {qrIsTop && (
                  <div
                    className={`absolute top-0 ${qrIsLeft ? 'left-0' : 'right-0'}`}
                  >
                    {qrWidget}
                  </div>
                )}
              </div>
            )}

            {/* Lower Blank Writing Area with Page Number + QR */}
            <div
              className={`relative z-10 flex-1 ${
                isFirstPage ? 'min-h-[400px] print:min-h-[115mm]' : 'min-h-[880px] print:min-h-[250mm]'
              }`}
            >
              {/* Bottom-Center Page Number */}
              {tpl.showPageNumbers && (
                <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-center">
                  <span className="text-[10.5px] print:text-[8.5pt] font-semibold text-neutral-700 tabular-nums whitespace-nowrap">
                    Page {pageNum} of {totalPages}
                  </span>
                </div>
              )}

              {/* Bottom QR Code */}
              {!qrIsTop && (
                <div className={`absolute bottom-0 ${qrIsLeft ? 'left-0' : 'right-0'}`}>
                  {qrWidget}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
