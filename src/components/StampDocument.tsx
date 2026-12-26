import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_LOW_STAMP_TEMPLATE,
  getElementOffsetMm,
  StampRecord,
  StampTemplateConfig,
} from '../types';
import { getStampVerificationUrl } from '../utils/stampPdf';
import { StampDragProps, useStampDrag } from '../utils/useStampDrag';

interface StampDocumentProps extends StampDragProps {
  stamp: StampRecord;
  template?: StampTemplateConfig;
}

export function StampDocument({
  stamp,
  template,
  editMode = false,
  selectedElement = null,
  onSelectElement,
  onMoveElement,
}: StampDocumentProps) {
  const tpl: StampTemplateConfig = {
    ...DEFAULT_LOW_STAMP_TEMPLATE,
    ...(template || {}),
  };
  const { sheetRef, sheetStyle, translateStyle, getDragProps, clearSelection } = useStampDrag(
    tpl,
    { editMode, selectedElement, onSelectElement, onMoveElement },
    3.33,
  );
  const barcodeRef = useRef<SVGSVGElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const verificationUrl = getStampVerificationUrl(stamp.id);

  useEffect(() => {
    if (barcodeRef.current && stamp.id) {
      try {
        JsBarcode(barcodeRef.current, stamp.id, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.35,
          height: 28,
          displayValue: false,
          margin: 0,
        });
      } catch (err) {
        console.error('Barcode render error:', err);
      }
    }
  }, [stamp.id]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verificationUrl, {
      width: 260,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('QR render error:', err);
      });

    return () => {
      active = false;
    };
  }, [verificationUrl]);

  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];

  const detailRows: Array<[string, string]> = [
    ['Description :', stamp.description],
    ['Applicant :', `${stamp.applicantName} [${stamp.applicantCnic}]`],
    [`${stamp.relationType} :`, stamp.relationName],
    ['Agent :', stamp.agent],
    ['Address :', stamp.address],
    ['Issue Date :', stamp.issueDateDisplay],
    ['Delisted On/Validity :', stamp.validityDateDisplay],
    ['Amount in Words :', stamp.amountInWords],
    ['Reason :', stamp.reason],
    ['Vendor Information :', stamp.vendorInformation],
  ];

  const isTopQr = tpl.qrPosition === 'top-right' || tpl.qrPosition === 'top-left';
  const isLeftQr = tpl.qrPosition === 'top-left' || tpl.qrPosition === 'bottom-left';
  const wmImage = tpl.watermarkImage || tpl.logoImage;
  const wmOpacity = Math.max(0, Math.min(1, (tpl.watermarkOpacity ?? 15) / 100));
  const wmBox = computeWatermarkRectMm(tpl, 88, 128);
  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 14) || 14));
  const logoPos = tpl.logoPosition || 'left';
  const logoOff = getElementOffsetMm(tpl, 'logo');
  const logoBaseXmm =
    logoPos === 'right'
      ? 210 - 25 - logoSizeMm
      : logoPos === 'center'
      ? 105 - logoSizeMm / 2
      : 25;
  const logoBaseYmm = 13;

  const wmDrag = getDragProps('watermark', 'Watermark');
  const logoDrag = getDragProps('logo', 'Logo');
  const headingDrag = getDragProps('heading', 'Heading');
  const summaryDrag = getDragProps('summary', 'Barcode & ID');
  const detailsDrag = getDragProps('details', 'Details Block');
  const noteDrag = getDragProps('note', 'Urdu Note');
  const qrDrag = getDragProps('qr', 'QR Code');

  const qrBlock = (
    <div
      onPointerDown={qrDrag.onPointerDown}
      style={translateStyle('qr')}
      className={`relative flex flex-col items-center shrink-0 w-[132px] print:w-[36mm] ${
        editMode ? 'pointer-events-auto' : ''
      } ${qrDrag.className}`}
    >
      {qrDrag.badge}
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt={`QR Code for ${stamp.id}`}
          draggable={false}
          className="w-[78px] h-[78px] print:w-[21.5mm] print:h-[21.5mm] object-contain"
        />
      ) : (
        <div className="w-[78px] h-[78px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
          QR
        </div>
      )}
      {tpl.qrCaption && (
        <span className="text-[10px] print:text-[8.2pt] text-neutral-800 mt-1.5 text-center leading-tight whitespace-nowrap">
          {tpl.qrCaption}
        </span>
      )}
    </div>
  );

  return (
    <div
      ref={sheetRef}
      style={sheetStyle}
      onPointerDown={clearSelection}
      className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto border border-neutral-300 shadow-xs px-7 sm:px-10 py-6 sm:py-7 overflow-hidden print:[--mm:1mm]"
    >
      {/* Optional Custom Watermark */}
      {tpl.showWatermark && wmImage && (
        <div
          className={`absolute inset-0 overflow-hidden ${
            editMode && selectedElement === 'watermark' ? 'z-10' : 'z-0'
          } ${editMode ? '' : 'pointer-events-none select-none'}`}
        >
          <div
            onPointerDown={wmDrag.onPointerDown}
            className={`absolute -translate-x-1/2 -translate-y-1/2 aspect-square flex items-center justify-center ${wmDrag.className}`}
            style={{
              left: `${wmBox.centerXPercent}%`,
              top: `${wmBox.centerYPercent}%`,
              width: `${wmBox.widthPercent}%`,
            }}
          >
            {wmDrag.badge}
            <img
              src={wmImage}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ opacity: wmOpacity }}
              className="max-w-full max-h-full w-auto h-auto object-contain select-none"
            />
          </div>
        </div>
      )}

      {/* Independent Floating Custom Logo (NEVER pushes or reflows text!) */}
      {tpl.logoImage && (
        <div
          onPointerDown={logoDrag.onPointerDown}
          className={`absolute flex items-center justify-center ${
            editMode ? 'z-30' : 'z-10 pointer-events-none'
          } ${logoDrag.className}`}
          style={{
            left: `calc(var(--mm, 3.33px) * ${logoBaseXmm + logoOff.x})`,
            top: `calc(var(--mm, 3.33px) * ${logoBaseYmm + logoOff.y})`,
            width: `calc(var(--mm, 3.33px) * ${logoSizeMm})`,
            height: `calc(var(--mm, 3.33px) * ${logoSizeMm})`,
          }}
        >
          {logoDrag.badge}
          <img
            src={tpl.logoImage}
            alt="Custom logo"
            draggable={false}
            className="w-full h-full object-contain"
          />
        </div>
      )}

      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div className="relative z-20 pointer-events-none">
        {/* Centered Bold Underlined Heading */}
        <div
          className={`relative flex flex-col items-center justify-center mb-4 min-h-[42px] ${
            tpl.logoImage && logoPos === 'center' ? 'pt-[56px] print:pt-[18mm]' : ''
          }`}
        >
          <div
            onPointerDown={headingDrag.onPointerDown}
            style={translateStyle('heading')}
            className={`relative text-center inline-block ${
              editMode ? 'pointer-events-auto' : ''
            } ${headingDrag.className}`}
          >
            {headingDrag.badge}
            <h1 className="inline-block text-[20px] print:text-[18pt] font-extrabold tracking-[0.04em] text-black leading-tight border-b-[2px] border-black pb-[1px]">
              {tpl.heading || 'E-STAMP'}
            </h1>
            {tpl.subHeading && (
              <p className="text-[11px] print:text-[9.5pt] font-bold text-black mt-0.5">
                {tpl.subHeading}
              </p>
            )}
          </div>
        </div>

        {/* Identity Band: Barcode + Bold Summary, plus QR when positioned Top */}
        <div
          className={`flex items-start justify-between gap-4 ${
            isTopQr && isLeftQr ? 'flex-row-reverse' : 'flex-row'
          }`}
        >
          <div
            onPointerDown={summaryDrag.onPointerDown}
            style={translateStyle('summary')}
            className={`relative flex-1 min-w-0 ${
              editMode ? 'pointer-events-auto' : ''
            } ${summaryDrag.className}`}
          >
            {summaryDrag.badge}
            <div className="overflow-hidden mb-3">
              <svg ref={barcodeRef} className="max-w-[215px] h-[28px]" />
            </div>

            <div className="space-y-[3px] text-[11px] print:text-[9.2pt] leading-[1.35] text-black">
              {topRows.map(([label, value]) => (
                <div
                  key={label}
                  className="grid grid-cols-[126px_1fr] print:grid-cols-[36mm_1fr] gap-x-2 items-start"
                >
                  <span className="text-neutral-700 font-normal">{label}</span>
                  <span className="font-bold text-black break-words tabular-nums">
                    {value || '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {isTopQr && qrBlock}
        </div>

        {/* Aligned Details List (Same Column Grid, No Divider Lines) */}
        <div
          onPointerDown={detailsDrag.onPointerDown}
          style={translateStyle('details')}
          className={`relative mt-6 space-y-[4px] text-[10.5px] print:text-[8.8pt] leading-[1.38] text-black ${
            editMode ? 'pointer-events-auto' : ''
          } ${detailsDrag.className}`}
        >
          {detailsDrag.badge}
          {detailRows.map(([label, value]) => (
            <div
              key={label}
              className="grid grid-cols-[126px_1fr] print:grid-cols-[36mm_1fr] gap-x-2 items-start"
            >
              <span className="text-neutral-700">{label}</span>
              <span className="text-neutral-900 break-words tabular-nums">{value || '—'}</span>
            </div>
          ))}
        </div>

        {/* Bordered Rectangular Urdu Note Box */}
        <div
          onPointerDown={noteDrag.onPointerDown}
          style={translateStyle('note')}
          className={`relative mt-5 border-[1.5px] border-black bg-white/95 px-3 pt-1.5 pb-6 text-right ${
            editMode ? 'pointer-events-auto' : ''
          } ${noteDrag.className}`}
        >
          {noteDrag.badge}
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[10.5px] print:text-[9pt] leading-[1.8] text-black"
          >
            {tpl.urduNote || DEFAULT_LOW_STAMP_TEMPLATE.urduNote}
          </p>
        </div>

        {/* Bottom QR Code when positioned bottom-left or bottom-right */}
        {!isTopQr && (
          <div
            className={`mt-6 flex ${isLeftQr ? 'justify-start' : 'justify-end'}`}
          >
            {qrBlock}
          </div>
        )}
      </div>

      <div className="no-print relative z-10 pt-6 mt-6 text-center text-[11px] text-neutral-400 border-t border-dashed border-neutral-200">
        A4 Blank Area Below — Lower sheet prints &amp; downloads completely blank for writing
      </div>
    </div>
  );
}
