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
    <div className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[700px] mx-auto border border-neutral-300 shadow-xs px-6 sm:px-9 py-5 sm:py-6">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div>
        {/* Distinct Top Header Bar */}
        <div className="flex items-center justify-between border-t-[2.5px] border-b border-black py-2 mb-3">
          <h1 className="text-[18px] print:text-[17pt] font-extrabold tracking-[0.04em] text-black leading-none">
            E-STAMP
          </h1>
          <span className="text-[9px] print:text-[7pt] font-bold tracking-[0.08em] uppercase text-neutral-800 bg-neutral-100 border border-neutral-400 px-2.5 py-0.5 leading-tight">
            PRIVATE ID
          </span>
        </div>

        {/* Distinct Flipped Identity Band: QR Left, Barcode + Summary Right */}
        <div className="flex flex-row items-stretch gap-4 pb-3.5">
          <div className="flex flex-col items-center justify-center shrink-0 pr-4 border-r border-neutral-300 w-[124px] print:w-[32mm]">
            <div className="border border-neutral-300 p-1 bg-white">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code for ${stamp.id}`}
                  className="w-[82px] h-[82px] print:w-[22mm] print:h-[22mm] object-contain"
                />
              ) : (
                <div className="w-[82px] h-[82px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
                  QR
                </div>
              )}
            </div>
            <span className="text-[8.5px] print:text-[6.8pt] text-neutral-700 mt-1 text-center leading-tight">
              Scan for online verification
            </span>
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
            <div className="overflow-hidden">
              <svg ref={barcodeRef} className="max-w-[235px] h-[28px]" />
            </div>

            <div className="bg-neutral-50 border border-neutral-300 px-3 py-1.5 grid grid-cols-[76px_1fr] gap-x-2 gap-y-[3px] text-[10.5px] print:text-[9pt] leading-[1.35] text-black">
              <span className="text-neutral-600 font-normal">ID :</span>
              <span className="font-bold font-mono tracking-tight break-all">{stamp.id}</span>

              <span className="text-neutral-600 font-normal">Type :</span>
              <span className="font-bold">{stamp.type}</span>

              <span className="text-neutral-600 font-normal">Amount :</span>
              <span className="font-bold tabular-nums">Rs {stamp.amount}/-</span>
            </div>
          </div>
        </div>

        {/* Compact Structured 2-Column Details Grid */}
        <div className="border border-neutral-300 text-[10px] print:text-[8.4pt] leading-[1.35] text-black mb-3">
          <div className="grid grid-cols-[120px_1fr] gap-x-2 px-2.5 py-1.5 border-b border-neutral-300">
            <span className="text-neutral-600">Description :</span>
            <span className="text-neutral-900">{stamp.description}</span>
          </div>

          <div className="grid grid-cols-2 border-b border-neutral-300">
            <div className="px-2.5 py-1.5 border-r border-neutral-300">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">Applicant :</div>
              <div className="text-neutral-900 break-words">
                {stamp.applicantName} [{stamp.applicantCnic}]
              </div>
            </div>
            <div className="px-2.5 py-1.5">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">
                {stamp.relationType} :
              </div>
              <div className="text-neutral-900 break-words">{stamp.relationName}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-neutral-300">
            <div className="px-2.5 py-1.5 border-r border-neutral-300">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">Agent :</div>
              <div className="text-neutral-900 break-words">{stamp.agent}</div>
            </div>
            <div className="px-2.5 py-1.5">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">Address :</div>
              <div className="text-neutral-900 break-words">{stamp.address}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-neutral-300">
            <div className="px-2.5 py-1.5 border-r border-neutral-300">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">Issue Date :</div>
              <div className="text-neutral-900 tabular-nums">{stamp.issueDateDisplay}</div>
            </div>
            <div className="px-2.5 py-1.5">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">
                Delisted On/Validity :
              </div>
              <div className="text-neutral-900 tabular-nums">{stamp.validityDateDisplay}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-neutral-300">
            <div className="px-2.5 py-1.5 border-r border-neutral-300">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">
                Amount in Words :
              </div>
              <div className="text-neutral-900 break-words">{stamp.amountInWords}</div>
            </div>
            <div className="px-2.5 py-1.5">
              <div className="text-[8.5px] print:text-[7pt] text-neutral-500">Reason :</div>
              <div className="text-neutral-900 break-words">{stamp.reason}</div>
            </div>
          </div>

          <div className="grid grid-cols-[120px_1fr] gap-x-2 px-2.5 py-1.5">
            <span className="text-neutral-600">Vendor Information :</span>
            <span className="text-neutral-900">{stamp.vendorInformation}</span>
          </div>
        </div>

        {/* Urdu Note Box: Clearly Private ID + QR verification */}
        <div className="border-[1.2px] border-black bg-neutral-50 px-3.5 py-2 pb-3 text-right">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[10.5px] print:text-[9.2pt] leading-[1.8] text-black"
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
