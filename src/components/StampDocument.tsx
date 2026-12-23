import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { StampRecord } from '../types';
import { getStampVerificationUrl, STAMP_URDU_NOTE } from '../utils/stampPdf';

interface StampDocumentProps {
  stamp: StampRecord;
}

export function StampDocument({ stamp }: StampDocumentProps) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const verificationUrl = getStampVerificationUrl(stamp.id);

  useEffect(() => {
    if (barcodeRef.current && stamp.id) {
      try {
        JsBarcode(barcodeRef.current, stamp.id, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.45,
          height: 30,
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
      width: 240,
      margin: 1,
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

  return (
    <div className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto border border-neutral-300 shadow-xs px-6 sm:px-9 py-5 sm:py-6">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div>
        {/* Classic Centered Heading */}
        <h1 className="text-[19px] print:text-[18pt] font-extrabold tracking-[0.04em] text-black text-center leading-tight mb-3">
          E-STAMP
        </h1>

        {/* Classic Identity Band: Barcode + Summary Left, QR Right */}
        <div className="flex flex-row items-start justify-between gap-4 pb-3 border-b border-neutral-300">
          <div className="flex-1 min-w-0">
            <div className="overflow-hidden mb-2">
              <svg ref={barcodeRef} className="max-w-[240px] h-[30px]" />
            </div>

            <div className="grid grid-cols-[78px_1fr] gap-x-2 gap-y-[3px] text-[10.5px] print:text-[9.2pt] leading-[1.35] text-black">
              <span className="text-neutral-700 font-normal">ID :</span>
              <span className="font-bold font-mono tracking-tight break-all">{stamp.id}</span>

              <span className="text-neutral-700 font-normal">Type :</span>
              <span className="font-bold">{stamp.type}</span>

              <span className="text-neutral-700 font-normal">Amount :</span>
              <span className="font-bold tabular-nums">Rs {stamp.amount}/-</span>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0 w-[108px] print:w-[27mm]">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${stamp.id}`}
                className="w-[88px] h-[88px] print:w-[23.5mm] print:h-[23.5mm] object-contain"
              />
            ) : (
              <div className="w-[88px] h-[88px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
                QR
              </div>
            )}
            <span className="text-[8.5px] print:text-[6.8pt] text-neutral-700 mt-1 text-center leading-tight">
              Scan for online verification
            </span>
          </div>
        </div>

        {/* Classic Stacked Label-Value Details List */}
        <div className="py-2.5 space-y-[4px] border-b border-neutral-300 text-[10px] print:text-[8.6pt] leading-[1.38] text-black">
          {detailRows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[128px_1fr] gap-x-2 items-start">
              <span className="text-neutral-700">{label}</span>
              <span className="text-neutral-900 break-words tabular-nums">{value || '—'}</span>
            </div>
          ))}
        </div>

        {/* Clean Single-Line Urdu Note */}
        <div className="pt-2 pb-2 text-right">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[10.5px] print:text-[9.2pt] leading-[1.85] text-black"
          >
            {STAMP_URDU_NOTE}
          </p>
        </div>
      </div>

      <div className="no-print pt-6 mt-6 text-center text-[11px] text-neutral-400 border-t border-dashed border-neutral-200">
        A4 Blank Area Below — Lower sheet prints &amp; downloads completely blank for writing
      </div>
    </div>
  );
}
