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

  return (
    <div className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto border border-neutral-300 shadow-xs px-7 sm:px-11 py-6 sm:py-8">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div>
        <h1 className="text-center text-[18px] print:text-[17pt] font-extrabold tracking-[0.04em] text-black leading-none mb-4">
          E-STAMP
        </h1>

        <div className="flex flex-row items-start justify-between gap-4 pb-3">
          <div className="flex-1 min-w-0 pt-1">
            <div className="mb-2.5 overflow-hidden">
              <svg ref={barcodeRef} className="max-w-[215px] h-[28px]" />
            </div>

            <div className="grid grid-cols-[120px_1fr] gap-x-2 gap-y-[2.5px] text-[11px] print:text-[9.5pt] leading-[1.35] text-black">
              <span className="text-neutral-700 font-normal">ID :</span>
              <span className="font-bold font-mono tracking-tight break-all">{stamp.id}</span>

              <span className="text-neutral-700 font-normal">Type :</span>
              <span className="font-bold">{stamp.type}</span>

              <span className="text-neutral-700 font-normal">Amount :</span>
              <span className="font-bold tabular-nums">Rs {stamp.amount}/-</span>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${stamp.id}`}
                className="w-[88px] h-[88px] print:w-[24mm] print:h-[24mm] object-contain"
              />
            ) : (
              <div className="w-[88px] h-[88px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
                QR
              </div>
            )}
            <span className="text-[9.5px] print:text-[7.5pt] text-neutral-800 mt-1 text-center leading-tight">
              Scan for online verification
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[132px_1fr] gap-x-2 gap-y-[2.5px] text-[10.5px] print:text-[9.2pt] leading-[1.38] text-black mt-2 mb-5">
          <span className="text-neutral-700 font-normal">Description :</span>
          <span className="text-neutral-900">{stamp.description}</span>

          <span className="text-neutral-700 font-normal">Applicant :</span>
          <span className="text-neutral-900">
            {stamp.applicantName} [{stamp.applicantCnic}]
          </span>

          <span className="text-neutral-700 font-normal">{stamp.relationType} :</span>
          <span className="text-neutral-900">{stamp.relationName}</span>

          <span className="text-neutral-700 font-normal">Agent :</span>
          <span className="text-neutral-900">{stamp.agent}</span>

          <span className="text-neutral-700 font-normal">Address :</span>
          <span className="text-neutral-900">{stamp.address}</span>

          <span className="text-neutral-700 font-normal">Issue Date :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.issueDateDisplay}</span>

          <span className="text-neutral-700 font-normal">Delisted On/Validity :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.validityDateDisplay}</span>

          <span className="text-neutral-700 font-normal">Amount in Words :</span>
          <span className="text-neutral-900">{stamp.amountInWords}</span>

          <span className="text-neutral-700 font-normal">Reason :</span>
          <span className="text-neutral-900">{stamp.reason}</span>

          <span className="text-neutral-700 font-normal">Vendor Information :</span>
          <span className="text-neutral-900">{stamp.vendorInformation}</span>
        </div>

        <div className="border-[1.2px] border-black px-3.5 py-2 pb-4 text-right">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[11px] print:text-[9.5pt] leading-[1.8] text-black"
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
