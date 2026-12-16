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
          width: 1.45,
          height: 36,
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
    <div className="print-only-sheet relative bg-white text-black w-full max-w-[794px] mx-auto border border-neutral-300 shadow-sm px-8 sm:px-14 py-10 sm:py-12 min-h-[1040px] flex flex-col justify-between">
      {stamp.status === 'cancelled' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="border-4 border-red-600/80 text-red-600/80 font-bold text-4xl sm:text-5xl tracking-widest px-8 py-3 -rotate-12 uppercase bg-white/80">
            CANCELLED / VOID
          </div>
        </div>
      )}

      <div>
        <h1 className="text-center text-[22px] font-bold tracking-[0.06em] text-black mb-7">
          E-STAMP
        </h1>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 mb-6">
          <div className="flex-1 min-w-0">
            <div className="mb-3 overflow-hidden">
              <svg ref={barcodeRef} className="max-w-[260px] h-[38px]" />
            </div>

            <div className="grid grid-cols-[120px_1fr] gap-y-1 text-[13px] leading-[1.45] text-black">
              <span className="text-neutral-700">ID :</span>
              <span className="font-bold font-mono tracking-tight break-all">{stamp.id}</span>

              <span className="text-neutral-700">Type :</span>
              <span className="font-bold">{stamp.type}</span>

              <span className="text-neutral-700">Amount :</span>
              <span className="font-bold tabular-nums">Rs {stamp.amount}/-</span>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${stamp.id}`}
                className="w-[116px] h-[116px] object-contain border border-neutral-100"
              />
            ) : (
              <div className="w-[116px] h-[116px] bg-neutral-100 flex items-center justify-center text-xs text-neutral-500">
                QR
              </div>
            )}
            <span className="text-[11px] text-neutral-700 mt-1 text-center">
              Scan for online verification
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[180px_1fr] gap-y-[7px] text-[13px] leading-[1.48] text-black mt-4 mb-8">
          <span className="text-neutral-700">Description :</span>
          <span className="text-neutral-900">{stamp.description}</span>

          <span className="text-neutral-700">Applicant :</span>
          <span className="text-neutral-900">
            {stamp.applicantName} [{stamp.applicantCnic}]
          </span>

          <span className="text-neutral-700">{stamp.relationType} :</span>
          <span className="text-neutral-900">{stamp.relationName}</span>

          <span className="text-neutral-700">Agent :</span>
          <span className="text-neutral-900">{stamp.agent}</span>

          <span className="text-neutral-700">Address :</span>
          <span className="text-neutral-900">{stamp.address}</span>

          <span className="text-neutral-700">Issue Date :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.issueDateDisplay}</span>

          <span className="text-neutral-700">Delisted On/Validity :</span>
          <span className="text-neutral-900 tabular-nums">{stamp.validityDateDisplay}</span>

          <span className="text-neutral-700">Amount in Words :</span>
          <span className="text-neutral-900">{stamp.amountInWords}</span>

          <span className="text-neutral-700">Reason :</span>
          <span className="text-neutral-900">{stamp.reason}</span>

          <span className="text-neutral-700">Vendor Information :</span>
          <span className="text-neutral-900">{stamp.vendorInformation}</span>
        </div>

        <div className="border-[1.5px] border-black px-5 py-4 text-center">
          <p
            dir="rtl"
            lang="ur"
            className="font-urdu text-[13px] sm:text-[14px] leading-[2.2] text-black"
          >
            نوٹ : یہ ٹرانزیکشن تاریخ اجرا سے سات دنوں تک کے لیے قابل استعمال ہے۔ ای اسٹامپ کی تصدیق بذریعہ ویب سائٹ، کیو آر کوڈ سے کی جا سکتی ہے۔
          </p>
        </div>
      </div>

      <div className="no-print pt-16 text-center text-xs text-neutral-400 border-t border-dashed border-neutral-200 mt-12">
        A4 Printable Stamp Paper Area — Lower section remains blank for document printing
      </div>
    </div>
  );
}
