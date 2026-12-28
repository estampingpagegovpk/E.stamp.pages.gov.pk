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
  const sub100 = challan.qty100 * rate100;
  const sub200 = challan.qty200 * rate200;
  const sub300 = challan.qty300 * rate300;
  const totalQty = challan.qty100 + challan.qty200 + challan.qty300;
  const isCardMode = config.paymentMode === 'card';
  const effectiveQr = (challan.paymentQrForAmount || config.paymentQrImage || '').trim();
  const hasQr = Boolean(effectiveQr);
  const visibleTillId = config.showPaymentTillId ? (config.paymentTillId || '').trim() : '';
  const hasOptionalBankFields = Boolean(
    config.showAccountDetails &&
      !isCardMode &&
      (config.bankName?.trim() ||
        config.accountTitle?.trim() ||
        config.accountNumber?.trim() ||
        config.iban?.trim()),
  );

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
    <div className="print-only-sheet bg-white border-2 border-neutral-800 p-5 sm:p-7 max-w-[780px] mx-auto text-black shadow-xs text-[11px] leading-snug outline outline-1 outline-neutral-400 outline-offset-[-6px]">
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
              <th className="py-2 px-3 text-center">Quantity</th>
              <th className="py-2 px-3 text-right">Payable Amount (PKR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 100/- E-Stamp Paper</td>
              <td className="py-2 px-3 text-center font-bold">{challan.qty100}</td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub100.toLocaleString()}/-
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 200/- E-Stamp Paper</td>
              <td className="py-2 px-3 text-center font-bold">{challan.qty200}</td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub200.toLocaleString()}/-
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-sans font-semibold">Rs 300/- E-Stamp Paper</td>
              <td className="py-2 px-3 text-center font-bold">{challan.qty300}</td>
              <td className="py-2 px-3 text-right font-bold">
                Rs {sub300.toLocaleString()}/-
              </td>
            </tr>
            <tr className="bg-neutral-100 font-bold border-t border-neutral-400">
              <td className="py-2 px-3 font-sans">Grand Total</td>
              <td className="py-2 px-3 text-center">{totalQty}</td>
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

      {/* Section 3: Scan to Pay (QR Code) + Optional Account Details */}
      <div className="mt-4 border border-neutral-700 break-inside-avoid">
        <div className="bg-[#1a7a3a] text-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider flex items-center justify-between gap-2">
          <span>3. {isCardMode ? 'Payment Details' : 'Scan to Pay — Official Challan Deposit'}</span>
          <span className="font-mono text-[11px]">
            Payable: Rs {challan.totalAmount.toLocaleString()}/-
          </span>
        </div>

        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          {!isCardMode ? (
            <div className="shrink-0 flex flex-col items-center justify-center border-2 border-[#1a7a3a] bg-white px-4 py-3 text-center w-full sm:w-auto sm:min-w-[180px]">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#1a7a3a] mb-2">
                Scan to Pay
              </p>
              {hasQr ? (
                <img
                  src={effectiveQr}
                  alt="Scan to Pay QR Code"
                  className="w-32 h-32 object-contain mx-auto border border-neutral-200 p-1 bg-white"
                />
              ) : (
                <div className="w-32 h-32 border border-dashed border-neutral-400 bg-neutral-50 flex items-center justify-center text-[10px] font-semibold text-neutral-500 px-3 text-center leading-tight">
                  Scan to Pay QR Code
                </div>
              )}
              <p className="font-mono text-xs font-extrabold text-black mt-2 tabular-nums">
                Rs {challan.totalAmount.toLocaleString()}/-
              </p>
              <p className="font-mono text-[9px] text-neutral-600">Challan: {challan.id}</p>
              {visibleTillId && (
                <div className="mt-1.5 pt-1.5 border-t border-neutral-300 text-[8.5px] leading-snug text-neutral-800">
                  <p className="font-bold">If QR won&apos;t work, use Till ID:</p>
                  <p className="font-mono font-extrabold text-[9.5px] text-black">
                    {visibleTillId}
                  </p>
                  <p className="text-[7.5px] text-neutral-600">
                    Send exact amount: Rs {challan.totalAmount.toLocaleString()}/-
                  </p>
                </div>
              )}
            </div>
          ) : (
            hasQr && (
              <div className="shrink-0 flex flex-col items-center justify-center border-2 border-[#1a7a3a] bg-white px-3 py-2.5 text-center w-fit self-center max-w-[170px]">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#1a7a3a] mb-1.5">
                  Scan to Pay
                </p>
                <img
                  src={effectiveQr}
                  alt="Scan to Pay QR Code"
                  className="w-28 h-28 object-contain mx-auto"
                />
                {visibleTillId && (
                  <div className="mt-1.5 pt-1 border-t border-neutral-300 text-[8px] leading-snug text-neutral-800">
                    <p className="font-bold">If QR won&apos;t work, use Till ID:</p>
                    <p className="font-mono font-extrabold text-[9px] text-black break-all">
                      {visibleTillId}
                    </p>
                    <p className="text-[7.5px] text-neutral-600">
                      Send exact amount (Rs {challan.totalAmount.toLocaleString()}/-)
                    </p>
                  </div>
                )}
              </div>
            )
          )}

          <div className="flex-1 space-y-2.5">
            {isCardMode ? (
              <div className="grid grid-cols-[125px_1fr] gap-y-1.5">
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
              <div className="space-y-2">
                <div className="bg-neutral-50 border border-neutral-300 px-3 py-2 space-y-1">
                  <p className="text-[11px] font-bold text-neutral-900 uppercase tracking-wide">
                    Official Payment Procedure
                  </p>
                  <p className="text-[10.5px] text-neutral-700 leading-relaxed">
                    1. Scan the <strong>Scan to Pay</strong> QR code using any banking or mobile wallet app.
                    <br />
                    2. Pay the exact amount of{' '}
                    <strong className="font-mono text-[#1a7a3a]">
                      Rs {challan.totalAmount.toLocaleString()}/-
                    </strong>
                    .
                    <br />
                    3. Save the payment screenshot/receipt and use{' '}
                    <strong>Upload Your Payment Slip for Proof</strong> on the portal (for proof
                    only — verification takes up to 2 days).
                  </p>
                </div>

                {hasOptionalBankFields && (
                  <div className="border border-neutral-300 px-3 py-2 grid grid-cols-[122px_1fr] gap-y-1 text-[10.5px]">
                    {config.bankName?.trim() && (
                      <>
                        <span className="text-neutral-600 font-semibold">Bank / Service :</span>
                        <span className="font-bold text-black">{config.bankName}</span>
                      </>
                    )}
                    {config.accountTitle?.trim() && (
                      <>
                        <span className="text-neutral-600 font-semibold">Account Title :</span>
                        <span className="font-bold text-black">{config.accountTitle}</span>
                      </>
                    )}
                    {config.accountNumber?.trim() && (
                      <>
                        <span className="text-neutral-600 font-semibold">Account / Number :</span>
                        <span className="font-mono font-bold text-black tabular-nums">
                          {config.accountNumber}
                        </span>
                      </>
                    )}
                    {config.iban?.trim() && (
                      <>
                        <span className="text-neutral-600 font-semibold">IBAN / Raast :</span>
                        <span className="font-mono font-semibold text-black break-all">
                          {config.iban}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {config.instructions && (
              <p className="text-[10px] text-neutral-700 pt-1.5 border-t border-neutral-200 leading-relaxed">
                {config.instructions}
              </p>
            )}

            {challan.status !== 'unpaid' &&
              challan.status !== 'cancelled' &&
              (challan.paymentMethod || challan.transactionId) && (
                <div className="mt-2 pt-2 border-t border-neutral-300 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] bg-neutral-50 p-2 border">
                  <div>
                    <span className="text-neutral-500 block">Payment Channel</span>
                    <strong className="text-black">
                      {challan.paymentMethod || 'Scan to Pay (QR Code)'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Reference / TID</span>
                    <strong className="font-mono text-black">{challan.transactionId || '—'}</strong>
                  </div>
                </div>
              )}
          </div>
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
      <div className="mt-4 pt-3 border-t-2 border-neutral-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[10px] text-neutral-700">
        <div className="max-w-md space-y-1 leading-relaxed">
          <p>
            <strong>Official Verification Notice:</strong> Scan the QR code printed above to pay
            the exact Total Payable amount, then upload your payment slip for proof in the portal
            (the slip is for proof only and does not automatically confirm the transaction;
            verification takes up to 2 days / 48 hours). {config.approvalNotice}
          </p>
          <p className="font-mono text-[9px] text-neutral-500">
            Generated under {config.portalName} · Helpline: {config.helpline}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="w-44 border-b border-neutral-700 h-7 ml-auto mb-1" />
          <span className="font-bold text-black uppercase text-[10px]">
            Depositor / Vendor Signature
          </span>
        </div>
      </div>
    </div>
  );
}
