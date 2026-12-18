import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { ChallanRequest, PortalConfig } from '../types';

interface ChallanSlipDocumentProps {
  challan: ChallanRequest;
  config: PortalConfig;
  officeLocation?: string;
}

function amountToWords(num: number): string {
  const n = Math.floor(Math.max(0, num));
  if (n === 0) return 'Zero Rupees Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (x: number): string => {
    if (x < 20) return ones[x];
    const t = Math.floor(x / 10);
    const o = x % 10;
    return o ? `${tens[t]} ${ones[o]}` : tens[t];
  };

  const threeDigits = (x: number): string => {
    const h = Math.floor(x / 100);
    const r = x % 100;
    if (!h) return twoDigits(r);
    if (!r) return `${ones[h]} Hundred`;
    return `${ones[h]} Hundred ${twoDigits(r)}`;
  };

  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `${parts.join(' ').trim()} Rupees Only`;
}

export function ChallanSlipDocument({
  challan,
  config,
  officeLocation,
}: ChallanSlipDocumentProps) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (barcodeRef.current && challan.id) {
      try {
        JsBarcode(barcodeRef.current, challan.id, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.35,
          height: 36,
          displayValue: false,
          margin: 0,
        });
      } catch (err) {
        console.error('Challan barcode error:', err);
      }
    }
  }, [challan.id]);

  const rate100 = challan.rate100 && challan.rate100 > 0 ? challan.rate100 : 50;
  const rate200 = challan.rate200 && challan.rate200 > 0 ? challan.rate200 : 100;
  const rate300 = challan.rate300 && challan.rate300 > 0 ? challan.rate300 : 150;
  const faceValue =
    challan.qty100 * 100 + challan.qty200 * 200 + challan.qty300 * 300;
  const sub100 = challan.qty100 * rate100;
  const sub200 = challan.qty200 * rate200;
  const sub300 = challan.qty300 * rate300;
  const totalQty = challan.qty100 + challan.qty200 + challan.qty300;
  const isCardMode = config.paymentMode === 'card';
  const hasQr = Boolean(config.paymentQrImage && config.paymentQrImage.trim());

  const statusLabel =
    challan.status === 'unpaid'
      ? 'UNPAID — PENDING PAYMENT'
      : challan.status === 'pending'
      ? 'PAID — PENDING VERIFICATION'
      : challan.status === 'approved'
      ? 'APPROVED & CREDITED'
      : challan.status === 'cancelled'
      ? 'CANCELLED'
      : 'REJECTED';

  const statusClass =
    challan.status === 'approved'
      ? 'border-[#1a7a3a] text-[#1a7a3a] bg-[#f3fbf5]'
      : challan.status === 'rejected' || challan.status === 'cancelled'
      ? 'border-red-700 text-red-800 bg-red-50'
      : 'border-neutral-800 text-neutral-900 bg-neutral-100';

  return (
    <div className="print-only-sheet bg-white border border-neutral-400 p-6 sm:p-8 max-w-[780px] mx-auto text-black shadow-xs text-[11px] leading-snug">
      {/* Official e-Stamping Government Challan Form 32-A Header */}
      <div className="border-b-2 border-black pb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#1a7a3a]">
            {config.portalName} · GOVERNMENT TREASURY E-STAMP DEPOSIT VOUCHER
          </p>
          <h2 className="text-lg font-extrabold tracking-wide uppercase text-black mt-0.5">
            CHALLAN FORM 32-A
          </h2>
          <p className="text-[11px] font-semibold text-neutral-700 mt-0.5">
            {config.subTitle || 'PRIVATE ID — STAMP VENDOR PORTAL'}
          </p>
        </div>

        <div className="flex flex-col sm:items-end shrink-0">
          <svg ref={barcodeRef} className="max-w-[210px] h-[36px]" />
          <div className="flex items-center gap-2 mt-1">
            <span className="font-mono text-xs font-bold">{challan.id}</span>
            <span
              className={`px-2 py-0.5 text-[10px] font-bold uppercase border rounded-xs ${statusClass}`}
            >
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Challan Metadata Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-2.5 border-b border-neutral-300 bg-neutral-50 px-3 mt-3 border text-[11px]">
        <div>
          <span className="text-neutral-500 block text-[10px] uppercase">Challan No.</span>
          <strong className="font-mono text-neutral-950">{challan.id}</strong>
        </div>
        <div>
          <span className="text-neutral-500 block text-[10px] uppercase">Generated Date</span>
          <strong className="font-mono tabular-nums text-neutral-950">
            {challan.createdDisplay || challan.createdAt.slice(0, 10)}
          </strong>
        </div>
        <div>
          <span className="text-neutral-500 block text-[10px] uppercase">Total Stamps</span>
          <strong className="font-mono tabular-nums text-neutral-950">{totalQty} Stamps</strong>
        </div>
        <div className="sm:text-right">
          <span className="text-neutral-500 block text-[10px] uppercase">Total Payable</span>
          <strong className="font-mono tabular-nums text-sm text-[#1a7a3a]">
            Rs {challan.totalAmount.toLocaleString()}/-
          </strong>
        </div>
      </div>

      {/* Section 1: Vendor Details */}
      <div className="mt-4 border border-neutral-400">
        <div className="bg-[#1a7a3a] text-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider">
          1. Vendor Details (Depositor Particulars)
        </div>
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5">
          <div className="grid grid-cols-[118px_1fr] gap-y-1.5">
            <span className="text-neutral-600 font-semibold">Vendor Name :</span>
            <span className="font-bold text-black uppercase">{challan.vendorName}</span>

            <span className="text-neutral-600 font-semibold">Private Vendor ID :</span>
            <span className="font-mono font-bold text-black">{challan.vendorCode}</span>

            <span className="text-neutral-600 font-semibold">Account Type :</span>
            <span className="font-semibold">Private Stamp Vendor</span>
          </div>

          <div className="grid grid-cols-[118px_1fr] gap-y-1.5">
            <span className="text-neutral-600 font-semibold">CNIC Number :</span>
            <span className="font-mono font-semibold text-black">{challan.vendorCnic}</span>

            <span className="text-neutral-600 font-semibold">Mobile Number :</span>
            <span className="font-mono text-black">{challan.vendorPhone}</span>

            {officeLocation && (
              <>
                <span className="text-neutral-600 font-semibold">Office / Tehsil :</span>
                <span className="font-semibold text-black">{officeLocation}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Stamp Quantities & Payable Amount Details */}
      <div className="mt-4 border border-neutral-400">
        <div className="bg-[#1a7a3a] text-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider">
          2. Stamp Details &amp; Payable Amount
        </div>
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-neutral-100 text-neutral-900 border-b border-neutral-300">
              <th className="py-2 px-3 text-left">Stamp Denomination</th>
              <th className="py-2 px-3 text-right">Unit Rate</th>
              <th className="py-2 px-3 text-right">Quantity</th>
              <th className="py-2 px-3 text-right">Face Value (PKR)</th>
              <th className="py-2 px-3 text-right">Payable Amount (PKR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 100/- E-Stamp</td>
              <td className="py-2 px-3 text-right">Rs {rate100}/-</td>
              <td className="py-2 px-3 text-right font-bold">{challan.qty100}</td>
              <td className="py-2 px-3 text-right">
                Rs {(challan.qty100 * 100).toLocaleString()}/-
              </td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub100.toLocaleString()}/-
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 200/- E-Stamp</td>
              <td className="py-2 px-3 text-right">Rs {rate200}/-</td>
              <td className="py-2 px-3 text-right font-bold">{challan.qty200}</td>
              <td className="py-2 px-3 text-right">
                Rs {(challan.qty200 * 200).toLocaleString()}/-
              </td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub200.toLocaleString()}/-
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 300/- E-Stamp</td>
              <td className="py-2 px-3 text-right">Rs {rate300}/-</td>
              <td className="py-2 px-3 text-right font-bold">{challan.qty300}</td>
              <td className="py-2 px-3 text-right">
                Rs {(challan.qty300 * 300).toLocaleString()}/-
              </td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub300.toLocaleString()}/-
              </td>
            </tr>
            <tr className="bg-neutral-100 font-bold border-t border-neutral-400">
              <td className="py-2 px-3 font-sans" colSpan={2}>
                Grand Total ({totalQty} Stamps)
              </td>
              <td className="py-2 px-3 text-right">{totalQty}</td>
              <td className="py-2 px-3 text-right">Rs {faceValue.toLocaleString()}/-</td>
              <td className="py-2 px-3 text-right text-sm text-[#1a7a3a]">
                Rs {challan.totalAmount.toLocaleString()}/-
              </td>
            </tr>
          </tbody>
        </table>
        <div className="px-3 py-2 border-t border-neutral-300 bg-neutral-50 text-[11px]">
          <span className="font-bold text-neutral-700">Amount in Words:</span>{' '}
          <span className="font-semibold text-black">{amountToWords(challan.totalAmount)}</span>
        </div>
      </div>

      {/* Section 3: Payment Destination Details + Optional QR Code */}
      <div className="mt-4 border border-neutral-400 break-inside-avoid">
        <div className="bg-[#1a7a3a] text-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider">
          3. Payment Details (Where to Send / Deposit Payment)
        </div>
        <div className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex-1 space-y-2">
            {isCardMode ? (
              <div className="grid grid-cols-[135px_1fr] gap-y-1.5">
                <span className="text-neutral-600 font-semibold">Payment Channel :</span>
                <span className="font-bold text-black">
                  {config.cardPaymentTitle || 'Online Debit / Credit Card Checkout'}
                </span>

                {config.cardCheckoutUrl && (
                  <>
                    <span className="text-neutral-600 font-semibold">Payment Link :</span>
                    <span className="font-mono font-bold text-[#1a7a3a] break-all">
                      {config.cardCheckoutUrl}
                    </span>
                  </>
                )}

                <span className="text-neutral-600 font-semibold">Exact Payable :</span>
                <span className="font-mono font-bold text-black tabular-nums">
                  Rs {challan.totalAmount.toLocaleString()}/-
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-[135px_1fr] gap-y-1.5">
                <span className="text-neutral-600 font-semibold">Bank / Wallet :</span>
                <span className="font-bold text-black">{config.bankName}</span>

                <span className="text-neutral-600 font-semibold">Account Title :</span>
                <span className="font-bold text-black">{config.accountTitle}</span>

                <span className="text-neutral-600 font-semibold">Account / Mobile :</span>
                <span className="font-mono font-bold text-black tabular-nums">
                  {config.accountNumber}
                </span>

                {config.iban && (
                  <>
                    <span className="text-neutral-600 font-semibold">IBAN / Raast :</span>
                    <span className="font-mono font-semibold text-black break-all">
                      {config.iban}
                    </span>
                  </>
                )}

                <span className="text-neutral-600 font-semibold">Exact Payable :</span>
                <span className="font-mono font-bold text-[#1a7a3a] tabular-nums">
                  Rs {challan.totalAmount.toLocaleString()}/-
                </span>
              </div>
            )}

            {config.instructions && (
              <p className="text-[10px] text-neutral-700 pt-1.5 border-t border-neutral-200 leading-relaxed">
                {config.instructions}
              </p>
            )}

            {config.howToPaySteps && (
              <div className="mt-2 pt-2 border-t border-neutral-200 text-[10px] text-neutral-800 space-y-1">
                <p className="font-bold uppercase tracking-wide text-[#1a7a3a]">
                  How to Pay This Challan 32-A:
                </p>
                <div className="whitespace-pre-line leading-relaxed text-neutral-700">
                  {config.howToPaySteps}
                </div>
              </div>
            )}

            {challan.status !== 'unpaid' &&
              challan.status !== 'cancelled' &&
              (challan.paymentMethod || challan.transactionId) && (
                <div className="mt-2 pt-2 border-t border-neutral-300 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px] bg-neutral-50 p-2 border">
                  <div>
                    <span className="text-neutral-500 block">Payment Channel</span>
                    <strong className="text-black">{challan.paymentMethod || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Sender Account</span>
                    <strong className="font-mono text-black">{challan.senderAccount || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Transaction ID / Ref</span>
                    <strong className="font-mono text-black">{challan.transactionId || '—'}</strong>
                  </div>
                </div>
              )}
          </div>

          {hasQr && (
            <div className="shrink-0 border border-neutral-400 bg-white p-2 text-center w-fit self-center sm:self-start">
              <img
                src={config.paymentQrImage}
                alt="Official Payment QR Code"
                className="w-28 h-28 object-contain mx-auto"
              />
              <p className="text-[9px] font-bold uppercase tracking-wide text-neutral-800 mt-1">
                Scan QR Code to Pay
              </p>
            </div>
          )}
        </div>
      </div>

      {(challan.note || challan.adminNote) && (
        <div className="mt-3 text-[11px] space-y-1 border border-neutral-300 bg-neutral-50 p-2.5">
          {challan.note && (
            <p>
              <strong>Vendor Note:</strong> {challan.note}
            </p>
          )}
          {challan.adminNote && (
            <p>
              <strong>Review Remarks:</strong> {challan.adminNote}
            </p>
          )}
        </div>
      )}

      {/* Official Treasury Footer */}
      <div className="mt-4 pt-3 border-t border-neutral-400 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[10px] text-neutral-700">
        <div className="max-w-md space-y-1 leading-relaxed">
          <p>
            <strong>Treasury &amp; Payment Notice:</strong> Pay the exact Total Payable amount only
            through the official instructions printed on this Challan 32-A.{' '}
            {isCardMode
              ? 'Online card payments are verified automatically and stamp credits are added immediately upon successful payment.'
              : config.approvalNotice}
          </p>
          <p className="font-mono text-[9px] text-neutral-500">
            Generated under {config.portalName} · Helpline: {config.helpline}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="w-44 border-b border-neutral-600 h-7 ml-auto mb-1" />
          <span className="font-bold text-black uppercase text-[10px]">
            Depositor / Vendor Signature
          </span>
        </div>
      </div>
    </div>
  );
}
