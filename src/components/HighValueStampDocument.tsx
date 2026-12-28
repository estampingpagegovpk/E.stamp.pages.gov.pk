import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_HIGH_STAMP_TEMPLATE,
  getElementOffsetMm,
  getElementScale,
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

export function getHighValueStampRows(
  challan: HighValueChallan,
  issueDisplay: string,
): Array<[string, string]> {
  const firstPartyText = challan.firstParty.cnic
    ? `${challan.firstParty.name} [${challan.firstParty.cnic}]`
    : challan.firstParty.name;

  if (challan.partyMode === 'single-party') {
    const validityDisplay = formatHvValidityDate(challan.issuedAt || challan.createdAt, 7);
    return [
      ['Purpose', challan.purpose],
      ['Applicant', firstPartyText],
      [challan.firstParty.relationType || 'S/O', challan.firstParty.relationName || '—'],
      ['Address', challan.firstParty.address || '—'],
      ['Issue Date', issueDisplay],
      ['Delisted On/Validity', validityDisplay],
      ['Paid Through Challan', challan.id],
      ['Reason', challan.reason || '—'],
    ];
  }

  const secondPartyText = challan.secondParty.cnic
    ? `${challan.secondParty.name} [${challan.secondParty.cnic}]`
    : challan.secondParty.name;
  const recipientText =
    challan.tenderedBy === 'Agent' && challan.agent?.name
      ? challan.agent.cnic
        ? `${challan.agent.name} [${challan.agent.cnic}]`
        : challan.agent.name
      : secondPartyText;
  const dutyPaidByText =
    challan.dutyPaidBy === 'Second Party' ? secondPartyText : firstPartyText;

  return [
    ['Deed Name', challan.purpose],
    ['First Party', firstPartyText],
    ['Second Party', secondPartyText],
    ['Recipient', recipientText],
    ['Issue Date', issueDisplay],
    ['Stamp Duty Paid By', dutyPaidByText],
    ['Paid Through Challan', challan.id],
    ['PSID', challan.psid],
  ];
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
  const detailRows = getHighValueStampRows(challan, issueDisplay);

  const sHeading = getElementScale(tpl, 'heading');
  const sSummary = getElementScale(tpl, 'summary');
  const sDetails = getElementScale(tpl, 'details');
  const sDivider = getElementScale(tpl, 'divider');
  const sQr = getElementScale(tpl, 'qr');
  const sPageNum = getElementScale(tpl, 'pageNumber');

  const qrSizeMm = 23 * sQr;
  const qrPos = tpl.qrPosition || 'bottom-right';
  const qrIsTop = qrPos === 'top-right' || qrPos === 'top-left';
  const qrIsLeft = qrPos === 'top-left' || qrPos === 'bottom-left';
  const qrXmm = qrIsLeft ? 16 : 210 - 16 - qrSizeMm;
  const qrYmm = qrIsTop ? 12 : 297 - 16 - qrSizeMm;

  const wmImage = tpl.watermarkImage || tpl.logoImage;
  const wmOpacity = Math.max(0, Math.min(1, (tpl.watermarkOpacity ?? 18) / 100));
  const wmBoxP1 = computeWatermarkRectMm(tpl, 108, 178);
  const wmBoxPn = computeWatermarkRectMm(tpl, 128, 148.5);
  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 32) || 32));
  const logoPos = tpl.logoPosition || 'left';
  const logoOff = getElementOffsetMm(tpl, 'logo');

  // Anchor Logo independently in A4 mm (exact match with highValueStampPdf.ts!)
  const logoBaseXmm =
    logoPos === 'right'
      ? 210 - 16 - logoSizeMm
      : logoPos === 'center'
      ? 105 - logoSizeMm / 2
      : 18;
  const logoBaseYmm = 31;

  // Fixed Summary & Details anchors in A4 mm (matching highValueStampPdf.ts!)
  const sumLeftMm = logoPos === 'right' ? 18 : logoPos === 'center' ? 16 : 64;
  const sumTopMm = logoPos === 'center' ? 67 : 35;
  const sumWidthMm = logoPos === 'center' ? 178 : 130;
  const detailsTopMm = logoPos === 'center' ? 97 : 68;

  const wmDrag = getDragProps('watermark', 'Watermark');
  const logoDrag = getDragProps('logo', 'Logo');
  const headingDrag = getDragProps('heading', 'Heading');
  const summaryDrag = getDragProps('summary', 'ID & Amount');
  const detailsDrag = getDragProps('details', 'Details Block');
  const dividerDrag = getDragProps('divider', 'Divider Line');
  const qrDrag = getDragProps('qr', 'QR Code');
  const pageNumDrag = getDragProps('pageNumber', 'Page Number');

  const mm = (val: number) => `calc(var(--mm, 3.619px) * ${val})`;

  const renderQrWidget = (interactive: boolean) => (
    <div
      style={{
        left: mm(qrXmm),
        top: mm(qrYmm),
        width: mm(qrSizeMm),
      }}
      className={`absolute ${interactive ? 'z-30' : 'z-20 pointer-events-none'}`}
    >
      <div
        onPointerDown={interactive ? qrDrag.onPointerDown : undefined}
        style={interactive ? translateStyle('qr') : undefined}
        className={`relative flex flex-col items-center ${interactive ? qrDrag.className : ''}`}
      >
        {interactive && qrDrag.badge}
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`Verification QR for ${stampId}`}
            draggable={false}
            style={{ width: mm(qrSizeMm), height: mm(qrSizeMm) }}
            className="object-contain block"
          />
        ) : (
          <div
            style={{ width: mm(qrSizeMm), height: mm(qrSizeMm) }}
            className="border border-neutral-300 flex items-center justify-center text-[9px] text-neutral-400"
          >
            QR
          </div>
        )}
        {tpl.qrCaption && (
          <span
            style={{ fontSize: mm(2.5 * sQr), marginTop: mm(1 * sQr) }}
            className="text-neutral-700 text-center whitespace-nowrap leading-tight"
          >
            {tpl.qrCaption}
          </span>
        )}
      </div>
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
            className={`print-only-sheet relative bg-white text-black w-full max-w-[760px] mx-auto aspect-[210/297] border border-neutral-300 shadow-xs overflow-hidden print:border-none print:shadow-none print:max-w-none print:w-[210mm] print:h-[297mm] print:aspect-auto print:[--mm:1mm] ${
              pageNum < totalPages ? 'print:break-after-page' : ''
            }`}
          >
            {/* Full-Page Customizable Watermark Layer (exact 210x297mm A4 ratio!) */}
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
                  left: mm(logoBaseXmm + logoOff.x),
                  top: mm(logoBaseYmm + logoOff.y),
                  width: mm(logoSizeMm),
                  height: mm(logoSizeMm),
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

            {isFirstPage && (
              <>
                {/* Centered Heading (anchored at top: 12mm matching PDF baseline 18mm) */}
                <div
                  style={{ top: mm(12), left: mm(16), right: mm(16) }}
                  className="absolute text-center z-20 pointer-events-none"
                >
                  <div
                    onPointerDown={headingDrag.onPointerDown}
                    style={translateStyle('heading')}
                    className={`relative inline-block ${
                      editMode ? 'pointer-events-auto' : ''
                    } ${headingDrag.className}`}
                  >
                    {headingDrag.badge}
                    <h1
                      style={{ fontSize: mm(6.17 * sHeading) }}
                      className="font-extrabold tracking-[0.02em] leading-[1.12] text-black"
                    >
                      {tpl.heading || 'E-STAMP'}
                    </h1>
                    {tpl.subHeading && (
                      <p
                        style={{ fontSize: mm(4.58 * sHeading), marginTop: mm(0.8 * sHeading) }}
                        className="font-extrabold tracking-[0.01em] leading-[1.15] text-black"
                      >
                        {tpl.subHeading}
                      </p>
                    )}
                  </div>
                </div>

                {/* Stacked Stamp Summary (fixed mm anchor matching highValueStampPdf.ts) */}
                <div
                  style={{
                    left: mm(sumLeftMm),
                    top: mm(sumTopMm),
                    width: mm(sumWidthMm),
                  }}
                  className={`absolute z-20 pointer-events-none ${
                    logoPos === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  <div
                    onPointerDown={summaryDrag.onPointerDown}
                    style={translateStyle('summary')}
                    className={`relative inline-block w-full text-black font-bold ${
                      editMode ? 'pointer-events-auto' : ''
                    } ${summaryDrag.className}`}
                  >
                    {summaryDrag.badge}
                    <p
                      style={{ fontSize: mm(3.5 * sSummary), lineHeight: mm(7 * sSummary) }}
                      className="tracking-tight tabular-nums"
                    >
                      {stampId}
                    </p>
                    <p
                      style={{ fontSize: mm(3.5 * sSummary), lineHeight: mm(7 * sSummary) }}
                      className="tabular-nums"
                    >
                      PSID-{challan.psid}
                    </p>
                    <p
                      style={{ fontSize: mm(3.5 * sSummary), lineHeight: mm(7 * sSummary) }}
                      className="tabular-nums"
                    >
                      Rs {challan.denomination.toLocaleString()}/-
                    </p>
                    <p style={{ fontSize: mm(3.5 * sSummary), lineHeight: mm(5.2 * sSummary) }}>
                      {challan.amountInWords}
                    </p>
                  </div>
                </div>

                {/* Colon-Aligned Details Table + Divider (fixed mm anchor matching PDF) */}
                <div
                  style={{ left: mm(16), right: mm(16), top: mm(detailsTopMm) }}
                  className="absolute z-20 pointer-events-none"
                >
                  <div
                    onPointerDown={detailsDrag.onPointerDown}
                    style={translateStyle('details')}
                    className={`relative text-black ${
                      editMode ? 'pointer-events-auto' : ''
                    } ${detailsDrag.className}`}
                  >
                    {detailsDrag.badge}
                    {detailRows.map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          gridTemplateColumns: `${mm(45 * sDetails)} ${mm(4 * sDetails)} 1fr`,
                          fontSize: mm(3.35 * sDetails),
                          lineHeight: mm(4.9 * sDetails),
                        }}
                        className="grid items-start"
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
                      style={{
                        marginTop: mm(8),
                        ...translateStyle('divider'),
                      }}
                      className={`relative flex items-center ${
                        editMode ? 'pointer-events-auto' : ''
                      } ${dividerDrag.className}`}
                    >
                      {dividerDrag.badge}
                      <div className="flex-1 h-[1px] bg-neutral-400" />
                      <span
                        style={{ fontSize: mm(2.65 * sDivider), margin: `0 ${mm(3 * sDivider)}` }}
                        className="font-bold text-neutral-700 whitespace-nowrap tracking-wide"
                      >
                        {dividerLabel}
                      </span>
                      <div className="flex-1 h-[1px] bg-neutral-400" />
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Bottom-Center Page Number (exact 13mm baseline from bottom) */}
            {tpl.showPageNumbers && (
              <div
                style={{ bottom: mm(11.5), left: 0, right: 0 }}
                className="absolute text-center z-20 pointer-events-none"
              >
                <div
                  onPointerDown={isFirstPage ? pageNumDrag.onPointerDown : undefined}
                  style={isFirstPage ? translateStyle('pageNumber') : undefined}
                  className={`relative inline-block ${
                    editMode && isFirstPage ? 'pointer-events-auto' : ''
                  } ${isFirstPage ? pageNumDrag.className : ''}`}
                >
                  {isFirstPage && pageNumDrag.badge}
                  <span
                    style={{ fontSize: mm(3 * sPageNum) }}
                    className="font-bold text-neutral-700 tabular-nums whitespace-nowrap"
                  >
                    Page {pageNum} of {totalPages}
                  </span>
                </div>
              </div>
            )}

            {/* QR Code (exact mm position matching highValueStampPdf.ts) */}
            {renderQrWidget(isFirstPage)}
          </div>
        );
      })}
    </div>
  );
}

