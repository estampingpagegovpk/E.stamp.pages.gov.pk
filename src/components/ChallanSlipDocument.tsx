import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { ChallanRequest, PortalConfig } from '../types';

interface ChallanSlipDocumentProps {
  challan: ChallanRequest;
  config: PortalConfig;
}

export function ChallanSlipDocument({ challan, config }: ChallanSlipDocumentProps) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (barcodeRef.current && challan.id) {
      try {
        JsBarcode(barcodeRef.current, challan.id, {
          format: 'CODE128',
          lineColor: '#000000',
          width: 1.4,
          height: 36,
          displayValue: false,
          margin: 0,
        });
      } catch (err) {
        console.error('Challan barcode error:', err);
      }
    }
  }, [challan.id]);

  const faceValue =
    challan.qty100 * 100 + challan.qty200 * 200 + challan.qty300 * 300;
  const sub100 = challan.qty100 * 50;
  const sub200 = challan.qty200 * 100;
  const sub300 = challan.qty300 * 150;
  const totalQty = challan.qty100 + challan.qty200 + challan.qty300;

  return (
    <div className="print-only-sheet bg-white border border-neutral-300 p-8 sm:p-10 max-w-[780px] mx-auto text-black shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-black pb-4">
        <div>
          <h2 className="text-lg font-bold tracking-wide uppercase">
            CHALLAN FORM 32-A — E-STAMP STOCK RECEIPT
          </h2>
          <p className="text-xs text-neutral-700 mt-0.5">
            {config.portalName} · Private Vendor ID (Half-Rate Schedule)
          </p>
        </div>

        <div className="flex flex-col sm:items-end">
          <svg ref={barcodeRef} className="max-w-[200px] h-[36px]" />
          <span className="font-mono text-xs font-bold mt-1">{challan.id}</span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs border-b border-neutral-300 pb-5">
        <div className="grid grid-cols-[135px_1fr] gap-y-2">
          <span className="text-neutral-600">Challan ID :</span>
          <span className="font-mono font-bold">{challan.id}</span>

          <span className="text-neutral-600">Account Type :</span>
          <span className="font-semibold">Private Vendor ID</span>

          <span className="text-neutral-600">Vendor Name :</span>
          <span className="font-bold">{challan.vendorName}</span>

          <span className="text-neutral-600">Vendor Code :</span>
          <span className="font-mono font-bold">{challan.vendorCode}</span>

          <span className="text-neutral-600">Vendor CNIC :</span>
          <span className="font-mono">{challan.vendorCnic}</span>
        </div>

        <div className="grid grid-cols-[135px_1fr] gap-y-2">
          <span className="text-neutral-600">Submission Date :</span>
          <span className="font-mono tabular-nums">
            {challan.createdDisplay || challan.createdAt.slice(0, 10)}
          </span>

          <span className="text-neutral-600">Payment Method :</span>
          <span className="font-semibold">{challan.paymentMethod}</span>

          <span className="text-neutral-600">Sender Account :</span>
          <span className="font-mono">{challan.senderAccount}</span>

          <span className="text-neutral-600">Transaction ID :</span>
          <span className="font-mono font-bold">{challan.transactionId}</span>

          <span className="text-neutral-600">Challan Status :</span>
          <span className="font-bold uppercase">{challan.status}</span>
        </div>
      </div>

      <table className="w-full text-xs border-collapse mt-5 border border-neutral-300">
        <thead>
          <tr className="bg-neutral-100 text-neutral-900 border-b border-neutral-300">
            <th className="py-2.5 px-3 text-left">Stamp Denomination</th>
            <th className="py-2.5 px-3 text-right">Private ID Rate</th>
            <th className="py-2.5 px-3 text-right">Quantity</th>
            <th className="py-2.5 px-3 text-right">Face Value (PKR)</th>
            <th className="py-2.5 px-3 text-right">Payable (PKR)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 font-mono tabular-nums">
          <tr>
            <td className="py-2 px-3 font-sans font-semibold">Rs 100/- Stamp</td>
            <td className="py-2 px-3 text-right">Rs 50/-</td>
            <td className="py-2 px-3 text-right">{challan.qty100}</td>
            <td className="py-2 px-3 text-right">
              Rs {(challan.qty100 * 100).toLocaleString()}/-
            </td>
            <td className="py-2 px-3 text-right font-bold">
              Rs {sub100.toLocaleString()}/-
            </td>
          </tr>
          <tr>
            <td className="py-2 px-3 font-sans font-semibold">Rs 200/- Stamp</td>
            <td className="py-2 px-3 text-right">Rs 100/-</td>
            <td className="py-2 px-3 text-right">{challan.qty200}</td>
            <td className="py-2 px-3 text-right">
              Rs {(challan.qty200 * 200).toLocaleString()}/-
            </td>
            <td className="py-2 px-3 text-right font-bold">
              Rs {sub200.toLocaleString()}/-
            </td>
          </tr>
          <tr>
            <td className="py-2 px-3 font-sans font-semibold">Rs 300/- Stamp</td>
            <td className="py-2 px-3 text-right">Rs 150/-</td>
            <td className="py-2 px-3 text-right">{challan.qty300}</td>
            <td className="py-2 px-3 text-right">
              Rs {(challan.qty300 * 300).toLocaleString()}/-
            </td>
            <td className="py-2 px-3 text-right font-bold">
              Rs {sub300.toLocaleString()}/-
            </td>
          </tr>
          <tr className="bg-neutral-50 font-bold border-t border-neutral-300">
            <td className="py-2.5 px-3 font-sans" colSpan={2}>
              Total ({totalQty} Stamps)
            </td>
            <td className="py-2.5 px-3 text-right">{totalQty}</td>
            <td className="py-2.5 px-3 text-right">Rs {faceValue.toLocaleString()}/-</td>
            <td className="py-2.5 px-3 text-right text-sm">
              Rs {challan.totalAmount.toLocaleString()}/-
            </td>
          </tr>
        </tbody>
      </table>

      {(challan.note || challan.adminNote) && (
        <div className="mt-4 text-xs space-y-1 border border-neutral-200 bg-neutral-50 p-3 rounded">
          {challan.note && (
            <p>
              <strong>Vendor Note:</strong> {challan.note}
            </p>
          )}
          {challan.adminNote && (
            <p>
              <strong>Admin Remarks:</strong> {challan.adminNote}
            </p>
          )}
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-neutral-300 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[11px] text-neutral-600">
        <p className="max-w-md leading-relaxed">
          <strong>Note:</strong> This Challan 32-A is issued under a Private Vendor ID with
          50% half-rate stock pricing. {config.approvalNotice}
        </p>
        <div className="text-right shrink-0">
          <div className="w-40 border-b border-neutral-400 h-7 ml-auto mb-1" />
          <span className="font-semibold text-neutral-800">Vendor Stamp &amp; Signature</span>
        </div>
      </div>
    </div>
  );
}
