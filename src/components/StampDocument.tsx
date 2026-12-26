import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_LOW_STAMP_TEMPLATE,
  getElementOffsetMm,
  getElementScale,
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

  const sHeading = getElementScale(tpl, 'heading');
  const sSummary = getElementScale(tpl, 'summary');
  const sDetails = getElementScale(tpl, 'details');
  const sNote = getElementScale(tpl, 'note');
  const sQr = getElementScale(tpl, 'qr');

  const isTopQr = tpl.qrPosition === 'top-right' || tpl.qrPosition === 'top-left';
  const isLeftQr = tpl.qrPosition === 'top-left' || tpl.qrPosition === 'bottom-left';
  const wmImage = tpl.watermarkImage || tpl.logoImage;
  const wmOpacity = Math.max(0, Math.min(1, (tpl.watermarkOpacity ?? 15) / 100));
  const wmBox = computeWatermarkRectMm(tpl, 88, 128);
  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 14) || 14));
  const logoPos = tpl.logoPosition || 'left';
  const logoOff = getElementOffsetMm(tpl, 'logo');

  // Exact A4 coordinates matching stampPdf.ts (marginX = 25mm, contentWidth = 160mm)
  const logoBaseXmm =
    logoPos === 'right'
      ? 210 - 25 - logoSizeMm
      : logoPos === 'center'
      ? 105 - logoSizeMm / 2
      : 25;
  const logoBaseYmm = 13;

  const headingTopMm = tpl.logoImage && logoPos === 'center' ? 32 : 14;
  const bandYmm = headingTopMm + 13 + (tpl.subHeading ? 4.5 : 0);
  const textStartXmm = isTopQr && isLeftQr ? 63 : 25;
  const qrSizeMm = 21.5 * sQr;
  const qrCenterXmm = isLeftQr ? 39 : 167;
  const qrXmm = qrCenterXmm - qrSizeMm / 2;
  const qrYmm = isTopQr ? bandYmm : 257;
  const detailsTopMm = bandYmm + 34.2;

  const wmDrag = getDragProps('watermark', 'Watermark');
  const logoDrag = getDragProps('logo', 'Logo');
  const headingDrag = getDragProps('heading', 'Heading');
  const summaryDrag = getDragProps('summary', 'Barcode & ID');
  const detailsDrag = getDragProps('details', 'Details Block');
  const noteDrag = getDragProps('note', 'Urdu Note');
  const qrDrag = getDragProps('qr', 'QR Code');

  const mm = (val: number) => `calc(var(--mm, 3.33px) * ${val})`;

  return (
    <div
      ref={sheetRef}
      style={sheetStyle}
      onPointerDown={clearSelection}
      className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto aspect-[210/297] border border-neutral-300 shadow-xs overflow-hidden print:border-none print:shadow-none print:max-w-none print:w-[210mm] print:h-[297mm] print:aspect-auto print:[--mm:1mm]"
    >
      {/* Optional Custom Watermark (exact 210x297mm A4 ratio!) */}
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
            left: mm(logoBaseXmm + logoOff.x),
            top: mm(logoBaseYmm + logoOff.y),
            width: mm(logoSizeMm),
            height: mm(logoSizeMm),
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
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-30">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      {/* Centered Bold Underlined Heading */}
      <div
        style={{ top: mm(headingTopMm), left: mm(25), right: mm(25) }}
        className="absolute text-center z-20 pointer-events-none"
      >
        <div
          onPointerDown={headingDrag.onPointerDown}
          style={translateStyle('heading')}
          className={`relative text-center inline-block ${
            editMode ? 'pointer-events-auto' : ''
          } ${headingDrag.className}`}
        >
          {headingDrag.badge}
          <h1
            style={{ fontSize: mm(6.35 * sHeading), paddingBottom: mm(0.4 * sHeading) }}
            className="inline-block font-extrabold tracking-[0.03em] text-black leading-none border-b-[2px] border-black"
          >
            {tpl.heading || 'E-STAMP'}
          </h1>
          {tpl.subHeading && (
            <p
              style={{ fontSize: mm(3.35 * sHeading), marginTop: mm(1 * sHeading) }}
              className="font-bold text-black leading-tight"
            >
              {tpl.subHeading}
            </p>
          )}
        </div>
      </div>

      {/* Barcode + Top Summary Block */}
      <div
        style={{
          left: mm(textStartXmm),
          top: mm(bandYmm),
          width: mm(120),
        }}
        className="absolute z-20 pointer-events-none"
      >
        <div
          onPointerDown={summaryDrag.onPointerDown}
          style={translateStyle('summary')}
          className={`relative ${editMode ? 'pointer-events-auto' : ''} ${summaryDrag.className}`}
        >
          {summaryDrag.badge}
          <div style={{ marginBottom: mm(2.6 * sSummary) }} className="overflow-hidden">
            <svg
              ref={barcodeRef}
              style={{ width: mm(54 * sSummary), height: mm(8.2 * sSummary) }}
              className="block"
            />
          </div>

          <div className="text-black">
            {topRows.map(([label, value]) => (
              <div
                key={label}
                style={{
                  gridTemplateColumns: `${mm(36 * sSummary)} 1fr`,
                  fontSize: mm(3.2 * sSummary),
                  lineHeight: mm(4.9 * sSummary),
                }}
                className="grid items-start"
              >
                <span className="text-neutral-700 font-normal">{label}</span>
                <span className="font-bold text-black break-words tabular-nums">
                  {value || '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* QR Code (exact mm position matching stampPdf.ts) */}
      <div
        style={{
          left: mm(qrXmm),
          top: mm(qrYmm),
          width: mm(qrSizeMm),
        }}
        className={`absolute ${editMode ? 'z-30' : 'z-20 pointer-events-none'}`}
      >
        <div
          onPointerDown={qrDrag.onPointerDown}
          style={translateStyle('qr')}
          className={`relative flex flex-col items-center ${qrDrag.className}`}
        >
          {qrDrag.badge}
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for ${stamp.id}`}
              draggable={false}
              style={{ width: mm(qrSizeMm), height: mm(qrSizeMm) }}
              className="object-contain block"
            />
          ) : (
            <div
              style={{ width: mm(qrSizeMm), height: mm(qrSizeMm) }}
              className="bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500"
            >
              QR
            </div>
          )}
          {tpl.qrCaption && (
            <span
              style={{ fontSize: mm(2.85 * sQr), marginTop: mm(1.4 * sQr) }}
              className="text-neutral-800 text-center leading-tight whitespace-nowrap"
            >
              {tpl.qrCaption}
            </span>
          )}
        </div>
      </div>

      {/* Aligned Details List + Urdu Note Box */}
      <div
        style={{ left: mm(25), right: mm(25), top: mm(detailsTopMm) }}
        className="absolute z-20 pointer-events-none"
      >
        <div
          onPointerDown={detailsDrag.onPointerDown}
          style={translateStyle('details')}
          className={`relative text-black ${editMode ? 'pointer-events-auto' : ''} ${detailsDrag.className}`}
        >
          {detailsDrag.badge}
          {detailRows.map(([label, value]) => (
            <div
              key={label}
              style={{
                gridTemplateColumns: `${mm(36 * sDetails)} 1fr`,
                fontSize: mm(3.1 * sDetails),
                lineHeight: mm(4.7 * sDetails),
              }}
              className="grid items-start"
            >
              <span className="text-neutral-700">{label}</span>
              <span className="text-neutral-900 break-words tabular-nums">{value || '—'}</span>
            </div>
          ))}
        </div>

        {/* Bordered Rectangular Urdu Note Box */}
        <div
          onPointerDown={noteDrag.onPointerDown}
          style={{
            marginTop: mm(4.5),
            minHeight: mm(14 * sNote),
            padding: `${mm(1.2 * sNote)} ${mm(3 * sNote)}`,
            ...translateStyle('note'),
          }}
          className={`relative border-[1.5px] border-black bg-white/95 text-right flex items-center justify-end ${
            editMode ? 'pointer-events-auto' : ''
          } ${noteDrag.className}`}
        >
          {noteDrag.badge}
          <p
            dir="rtl"
            lang="ur"
            style={{ fontSize: mm(2.85 * sNote) }}
            className="font-urdu leading-[1.8] text-black w-full"
          >
            {tpl.urduNote || DEFAULT_LOW_STAMP_TEMPLATE.urduNote}
          </p>
        </div>
      </div>
    </div>
  );
}
