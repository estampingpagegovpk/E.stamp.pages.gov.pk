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

  return (
    <div className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto border border-neutral-300 shadow-xs px-7 sm:px-10 py-6 sm:py-7">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div>
        {/* Centered Bold Underlined Heading */}
        <div className="text-center mb-4">
          <h1 className="inline-block text-[20px] print:text-[18pt] font-extrabold tracking-[0.04em] text-black leading-tight border-b-[2px] border-black pb-[1px]">
            E-STAMP
          </h1>
        </div>

        {/* Identity Band: Barcode + Bold Summary Left, QR Right (No Divider Lines) */}
        <div className="flex flex-row items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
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

          <div className="flex flex-col items-center shrink-0 w-[132px] print:w-[36mm]">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${stamp.id}`}
                className="w-[78px] h-[78px] print:w-[21.5mm] print:h-[21.5mm] object-contain"
              />
            ) : (
              <div className="w-[78px] h-[78px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
                QR
              </div>
            )}
            <span className="text-[10px] print:text-[8.2pt] text-neutral-800 mt-1.5 text-center leading-tight whitespace-nowrap">
              Scan for online verification
            </span>
          </div>
        </div>

        {/* Aligned Details List (Same Column Grid, No Divider Lines) */}
        <div className="mt-6 space-y-[4px] text-[10.5px] print:text-[8.8pt] leading-[1.38] text-black">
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

        {/* Bordered Rectangular Urdu Note Box (Top-Right Single Line Inside White Box) */}
        <div className="mt-5 border-[1.5px] border-black bg-white px-3 pt-1.5 pb-6 text-right">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[10.5px] print:text-[9pt] leading-[1.8] text-black"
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
