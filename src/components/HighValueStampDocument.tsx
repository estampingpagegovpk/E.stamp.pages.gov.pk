import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_HIGH_STAMP_TEMPLATE,
  getElementOffsetMm,
  HighValueChallan,
  StampTemplateConfig,
} from '../types';
import { getStampVerificationUrl } from '../utils/stampPdf';
import { StampDragProps, useStampDrag } from '../utils/useStampDrag';

interface HighValueStampDocumentProps extends StampDragProps {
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
  editMode = false,
  selectedElement = null,
  onSelectElement,
  onMoveElement,
}: HighValueStampDocumentProps) {
  const tpl: StampTemplateConfig = {
    ...DEFAULT_HIGH_STAMP_TEMPLATE,
    ...(template || {}),
  };
  const { sheetRef, sheetStyle, translateStyle, getDragProps, clearSelection } = useStampDrag(
    tpl,
    { editMode, selectedElement, onSelectElement, onMoveElement },
    3.619,
  );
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
  const logoOff = getElementOffsetMm(tpl, 'logo');

  // Anchor Logo independently in A4 mm so moving/resizing it NEVER reflows any text!
  const logoBaseXmm =
    logoPos === 'right'
      ? 210 - 16 - logoSizeMm
      : logoPos === 'center'
      ? 105 - logoSizeMm / 2
      : 18;
  const logoBaseYmm = 31;

  const wmDrag = getDragProps('watermark', 'Watermark');
  const logoDrag = getDragProps('logo', 'Logo');
  const headingDrag = getDragProps('heading', 'Heading');
  const summaryDrag = getDragProps('summary', 'ID & Amount');
  const detailsDrag = getDragProps('details', 'Details Block');
  const dividerDrag = getDragProps('divider', 'Divider Line');
  const qrDrag = getDragProps('qr', 'QR Code');
  const pageNumDrag = getDragProps('pageNumber', 'Page Number');

  const qrWidget = (
    <div
      onPointerDown={qrDrag.onPointerDown}
      style={translateStyle('qr')}
      className={`relative flex flex-col items-center shrink-0 ${qrDrag.className}`}
    >
      {qrDrag.badge}
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt={`Verification QR for ${stampId}`}
          draggable={false}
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
  const dividerLabel = tpl.dividerText ?? DEFAULT_HIGH_STAMP_TEMPLATE.dividerText;

  return (
    <div className="space-y-6 print:space-y-0">
      {pageIndices.map((pageNum) => {
        const isFirstPage = pageNum === 1;
        return (
          <div
            key={pageNum}
            ref={isFirstPage ? sheetRef : undefined}
            style={sheetStyle}
            onPointerDown={isFirstPage ? clearSelection : undefined}
            className={`print-only-sheet relative bg-white text-black w-full max-w-[760px] mx-auto border border-neutral-300 shadow-xs px-8 sm:px-11 py-8 min-h-[1040px] flex flex-col justify-between overflow-hidden print:border-none print:shadow-none print:max-w-none print:w-[210mm] print:min-h-[296mm] print:px-[14mm] print:py-[12mm] print:[--mm:1mm] ${
              pageNum < totalPages ? 'print:break-after-page' : ''
            }`}
          >
            {/* Full-Page Customizable Watermark Layer */}
            {tpl.showWatermark && (() => {
              const box = isFirstPage ? wmBoxP1 : wmBoxPn;
              return (
                <div
                  className={`absolute inset-0 overflow-hidden ${
                    editMode && isFirstPage && selectedElement === 'watermark' ? 'z-10' : 'z-0'
                  } ${editMode && isFirstPage ? '' : 'pointer-events-none select-none'}`}
                >
                  <div
                    onPointerDown={isFirstPage ? wmDrag.onPointerDown : undefined}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 aspect-square flex items-center justify-center ${
                      isFirstPage ? wmDrag.className : ''
                    }`}
                    style={{
                      left: `${box.centerXPercent}%`,
                      top: `${box.centerYPercent}%`,
                      width: `${box.widthPercent}%`,
                    }}
                  >
                    {isFirstPage && wmDrag.badge}
                    {wmImage ? (
                      <img
                        src={wmImage}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        style={{ opacity: wmOpacity }}
                        className="max-w-full max-h-full w-auto h-auto object-contain"
                      />
                    ) : (
                      <div style={{ opacity: wmOpacity }} className="w-full h-full">
                        <PrivateIdSeal muted className="w-full h-full" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Independent Floating Logo Layer (NEVER pushes or reflows any text!) */}
            {isFirstPage && (
              <div
                onPointerDown={logoDrag.onPointerDown}
                className={`absolute flex items-center justify-center ${
                  editMode ? 'z-30' : 'z-10 pointer-events-none'
                } ${logoDrag.className}`}
                style={{
                  left: `calc(var(--mm, 3.619px) * ${logoBaseXmm + logoOff.x})`,
                  top: `calc(var(--mm, 3.619px) * ${logoBaseYmm + logoOff.y})`,
                  width: `calc(var(--mm, 3.619px) * ${logoSizeMm})`,
                  height: `calc(var(--mm, 3.619px) * ${logoSizeMm})`,
                }}
              >
                {logoDrag.badge}
                {tpl.logoImage ? (
                  <img
                    src={tpl.logoImage}
                    alt="Custom Stamp Logo"
                    draggable={false}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <PrivateIdSeal className="w-full h-full" />
                )}
              </div>
            )}

            {isFirstPage ? (
              <div className="relative z-20 pointer-events-none">
                {/* Centered Header */}
                <div className="relative text-center mb-5 min-h-[38px]">
                  <div
                    onPointerDown={headingDrag.onPointerDown}
                    style={translateStyle('heading')}
                    className={`relative inline-block ${editMode ? 'pointer-events-auto' : ''} ${headingDrag.className}`}
                  >
                    {headingDrag.badge}
                    <h1 className="text-[22px] print:text-[18pt] font-extrabold tracking-[0.03em] leading-[1.18] text-black">
                      {tpl.heading || 'E-STAMP'}
                    </h1>
                    {tpl.subHeading && (
                      <p className="text-[16px] print:text-[13pt] font-extrabold tracking-[0.02em] leading-[1.2] text-black mt-0.5">
                        {tpl.subHeading}
                      </p>
                    )}
                  </div>
                  {qrIsTop && (
                    <div
                      className={`absolute top-0 ${qrIsLeft ? 'left-0' : 'right-0'} ${
                        editMode ? 'pointer-events-auto' : ''
                      }`}
                    >
                      {qrWidget}
                    </div>
                  )}
                </div>

                {/* Stacked Stamp Summary (Fixed Anchor — stays still when Logo moves!) */}
                <div
                  className={`flex mb-5 ${
                    logoPos === 'right'
                      ? 'justify-start min-h-[118px] print:min-h-[34mm]'
                      : logoPos === 'center'
                      ? 'justify-center pt-[124px] print:pt-[36mm] text-center'
                      : 'justify-start pl-[162px] print:pl-[46mm] min-h-[118px] print:min-h-[34mm]'
                  }`}
                >
                  <div
                    onPointerDown={summaryDrag.onPointerDown}
                    style={translateStyle('summary')}
                    className={`relative pt-2 space-y-2 text-[12px] print:text-[9.8pt] leading-[1.35] text-black font-normal ${
                      editMode ? 'pointer-events-auto' : ''
                    } ${summaryDrag.className}`}
                  >
                    {summaryDrag.badge}
                    <p className="font-semibold tracking-tight tabular-nums">{stampId}</p>
                    <p className="tabular-nums">PSID-{challan.psid}</p>
                    <p className="tabular-nums">Rs {challan.denomination.toLocaleString()}/-</p>
                    <p>{challan.amountInWords}</p>
                  </div>
                </div>

                {/* Colon-Aligned Details Table (No Divider Lines) */}
                <div
                  onPointerDown={detailsDrag.onPointerDown}
                  style={translateStyle('details')}
                  className={`relative space-y-[4px] text-[11.5px] print:text-[9.3pt] leading-[1.42] text-black mt-3 ${
                    editMode ? 'pointer-events-auto' : ''
                  } ${detailsDrag.className}`}
                >
                  {detailsDrag.badge}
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

                {/* Divider Line with Centered Label */}
                {dividerLabel !== '' && (
                  <div
                    onPointerDown={dividerDrag.onPointerDown}
                    style={translateStyle('divider')}
                    className={`relative mt-6 flex items-center gap-3 ${
                      editMode ? 'pointer-events-auto' : ''
                    } ${dividerDrag.className}`}
                  >
                    {dividerDrag.badge}
                    <div className="flex-1 h-[1px] bg-neutral-400" />
                    <span className="text-[8.5px] print:text-[7pt] font-semibold text-neutral-700 whitespace-nowrap tracking-wide">
                      {dividerLabel}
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
              className={`relative z-20 flex-1 pointer-events-none ${
                isFirstPage ? 'min-h-[400px] print:min-h-[115mm]' : 'min-h-[880px] print:min-h-[250mm]'
              }`}
            >
              {/* Bottom-Center Page Number */}
              {tpl.showPageNumbers && (
                <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-center">
                  <div
                    onPointerDown={isFirstPage ? pageNumDrag.onPointerDown : undefined}
                    style={translateStyle('pageNumber')}
                    className={`relative inline-block ${
                      editMode && isFirstPage ? 'pointer-events-auto' : ''
                    } ${isFirstPage ? pageNumDrag.className : ''}`}
                  >
                    {isFirstPage && pageNumDrag.badge}
                    <span className="text-[10.5px] print:text-[8.5pt] font-semibold text-neutral-700 tabular-nums whitespace-nowrap">
                      Page {pageNum} of {totalPages}
                    </span>
                  </div>
                </div>
              )}

              {/* Bottom QR Code */}
              {!qrIsTop && (
                <div
                  className={`absolute bottom-0 ${qrIsLeft ? 'left-0' : 'right-0'} ${
                    editMode && isFirstPage ? 'pointer-events-auto' : ''
                  }`}
                >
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

