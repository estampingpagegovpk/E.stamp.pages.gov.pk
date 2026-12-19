import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { StampRecord } from '../types';

interface StampDocumentProps {
  stamp: StampRecord;
}

export function StampDocument({ stamp }: StampDocumentProps) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const verificationUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/zameen.gov/${encodeURIComponent(stamp.id)}`
      : `/zameen.gov/${encodeURIComponent(stamp.id)}`;

  useEffect(() => {
    if (barcodeRef.current && stamp.id) {
      try {
        JsBarcode(barcodeRef.current, stamp.id, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.25,
          height: 24,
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
      width: 180,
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
    <div className="print-only-sheet stamp-print-sheet relative bg-white text-black w-full max-w-[660px] mx-auto border border-neutral-300 shadow-xs px-4 sm:px-6 py-3.5 sm:py-4">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-2xl sm:text-3xl tracking-widest px-5 py-1.5 -rotate-12 uppercase bg-white/85">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div className="print:max-w-[194mm]">
        <h1 className="text-center text-[15px] print:text-[13px] font-bold tracking-[0.08em] text-black leading-none mb-2 print:mb-1.5">
          E-STAMP
        </h1>

        <div className="flex flex-row items-start justify-between gap-3 pb-2 print:pb-1.5 border-b border-neutral-300">
          <div className="flex-1 min-w-0">
            <div className="mb-1 overflow-hidden">
              <svg ref={barcodeRef} className="max-w-[205px] h-[24px] print:h-[22px]" />
            </div>

            <div className="grid grid-cols-[54px_1fr] gap-x-1.5 gap-y-[1px] text-[10.5px] print:text-[9.5px] leading-[1.28] text-black">
              <span className="text-neutral-700 font-medium">ID :</span>
              <span className="font-bold font-mono tracking-tight break-all">{stamp.id}</span>

              <span className="text-neutral-700 font-medium">Type :</span>
              <span className="font-bold">{stamp.type}</span>

              <span className="text-neutral-700 font-medium">Amount :</span>
              <span className="font-bold tabular-nums">Rs {stamp.amount}/-</span>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${stamp.id}`}
                className="w-[74px] h-[74px] print:w-[68px] print:h-[68px] object-contain border border-neutral-300"
              />
            ) : (
              <div className="w-[74px] h-[74px] bg-neutral-100 flex items-center justify-center text-[10px] text-neutral-500">
                QR
              </div>
            )}
            <span className="text-[8.5px] print:text-[7.5px] text-neutral-700 mt-0.5 text-center leading-tight">
              Scan for online verification
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[110px_1fr] gap-x-1.5 gap-y-[1.5px] text-[10px] print:text-[9px] leading-[1.26] text-black mt-2 print:mt-1.5 mb-2 print:mb-1.5">
          <span className="text-neutral-700 font-medium">Description :</span>
          <span className="text-neutral-900 font-medium">{stamp.description}</span>

          <span className="text-neutral-700 font-medium">Applicant :</span>
          <span className="text-neutral-900 font-semibold">
            {stamp.applicantName} [{stamp.applicantCnic}]
          </span>

          <span className="text-neutral-700 font-medium">{stamp.relationType} :</span>
          <span className="text-neutral-900">{stamp.relationName}</span>

          <span className="text-neutral-700 font-medium">Agent :</span>
          <span className="text-neutral-900">{stamp.agent}</span>

          <span className="text-neutral-700 font-medium">Address :</span>
          <span className="text-neutral-900">{stamp.address}</span>

          <span className="text-neutral-700 font-medium">Issue Date :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.issueDateDisplay}</span>

          <span className="text-neutral-700 font-medium">Delisted On/Validity :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.validityDateDisplay}</span>

          <span className="text-neutral-700 font-medium">Amount in Words :</span>
          <span className="text-neutral-900">{stamp.amountInWords}</span>

          <span className="text-neutral-700 font-medium">Reason :</span>
          <span className="text-neutral-900">{stamp.reason}</span>

          <span className="text-neutral-700 font-medium">Vendor Information :</span>
          <span className="text-neutral-900">{stamp.vendorInformation}</span>
        </div>

        <div className="border border-black px-2.5 py-1 print:py-0.5 text-center">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[10.5px] print:text-[9.5px] leading-[1.7] print:leading-[1.55] text-black"
          >
            نوٹ : یہ ٹرانزیکشن تاریخ اجرا سے سات دنوں تک کے لیے قابل استعمال ہے۔ ای اسٹامپ کی تصدیق بذریعہ ویب سائٹ، کیو آر کوڈ سے کی جا سکتی ہے۔
          </p>
        </div>
      </div>

      <div className="no-print pt-3 mt-3 text-center text-[11px] text-neutral-400 border-t border-dashed border-neutral-200">
        A4 Print Placement: Prints tightly at the top corner — lower ~75% of the page stays blank for writing
      </div>
    </div>
  );
}
