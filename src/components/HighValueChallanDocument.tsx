import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { HIGH_VALUE_SERVICE_FEE, HighValueChallan, HighValueParty } from '../types';

interface HighValueChallanDocumentProps {
  challan: HighValueChallan;
  paymentTillId?: string;
}

function renderPartyLines(party: HighValueParty, label: string) {
  return (
    <div className="space-y-[1.5px] leading-[1.3]">
      <p className="font-bold text-black">{label}</p>
      <p>Name: {party.name}</p>
      <p>
        {party.relationType} {party.relationName}
      </p>
      <p>CNIC: {party.cnic}</p>
      <p>Phone: {party.phone}</p>
      <p>Address: {party.address}</p>
    </div>
  );
}

export function HighValueChallanDocument({ challan, paymentTillId }: HighValueChallanDocumentProps) {
  const [idQrUrl, setIdQrUrl] = useState('');
  const serviceFee = challan.serviceFee ?? HIGH_VALUE_SERVICE_FEE;
  const totalPayable = challan.totalPayable ?? challan.denomination + serviceFee;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(challan.id, {
      width: 180,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setIdQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [challan.id]);

  const tenderedName = challan.tenderedBy === 'Agent' && challan.agent ? challan.agent.name : challan.secondParty.name;
  const tenderedCnic = challan.tenderedBy === 'Agent' && challan.agent ? challan.agent.cnic : challan.secondParty.cnic;
  const tenderedFather = challan.tenderedBy === 'Agent' && challan.agent ? challan.agent.fatherName : '';
  const tenderedPhone = challan.tenderedBy === 'Agent' && challan.agent ? challan.agent.phone : challan.secondParty.phone;

  const copies: Array<'Office Copy' | 'Customer Copy'> = ['Office Copy', 'Customer Copy'];

  return (
    <div className="print-only-sheet bg-white text-black max-w-[820px] mx-auto space-y-5 p-4 sm:p-6 border border-neutral-300 shadow-xs print:border-none print:shadow-none print:p-0">
      {copies.map((copyLabel, idx) => (
        <div
          key={copyLabel}
          className={`${idx === 1 ? 'pt-5 border-t border-dashed border-neutral-500' : ''} text-[10px] print:text-[7.5pt]`}
        >
          {/* Top Header */}
          <div className="grid grid-cols-[110px_1fr_110px] items-start gap-2 mb-2">
            <div className="flex flex-col items-start justify-center pt-1">
              <div className="border-[1.5px] border-black px-2 py-1 text-[9px] font-extrabold tracking-widest uppercase">
                PRIVATE ID
              </div>
              <span className="text-[7.5px] text-neutral-600 mt-0.5">
                {challan.vendorCode}
              </span>
            </div>

            <div className="text-center leading-tight">
              <h2 className="text-[14px] print:text-[11.5pt] font-extrabold tracking-wide text-black">
                CHALLAN FORM NO. 32-A
              </h2>
              <p className="text-[11px] print:text-[9pt] font-bold underline mt-0.5">
                {copyLabel}
              </p>
              <p className="text-[9.5px] print:text-[7.5pt] font-semibold uppercase tracking-tight mt-0.5">
                CHALLAN OF CASH / TRANSFER / CLEARING
              </p>
              <p className="text-[9px] print:text-[7pt] text-neutral-800">
                {challan.tehsil}, {challan.district}
              </p>
            </div>

            <div className="flex flex-col items-end">
              {idQrUrl ? (
                <img
                  src={idQrUrl}
                  alt={`Challan QR ${challan.id}`}
                  className="w-[54px] h-[54px] print:w-[15mm] print:h-[15mm] object-contain"
                />
              ) : (
                <div className="w-[54px] h-[54px] border border-neutral-400 flex items-center justify-center text-[8px]">
                  QR
                </div>
              )}
              <span className="font-mono text-[8px] print:text-[6.2pt] font-bold mt-0.5 tracking-tight">
                {challan.id}
              </span>
            </div>
          </div>

          {/* 6-Column Form 32-A Table */}
          <table className="w-full border-collapse border border-black table-fixed text-[9px] print:text-[6.8pt]">
            <thead>
              <tr className="font-bold text-center bg-neutral-50">
                <th colSpan={4} className="border border-black py-1 px-1">
                  To be filled by the Remitter
                </th>
                <th colSpan={2} className="border border-black py-1 px-1">
                  Payment &amp; Account Details
                </th>
              </tr>
              <tr className="font-bold text-center bg-neutral-50 align-middle leading-tight">
                <th className="border border-black py-1 px-1 w-[14%]">By Whom Tendered</th>
                <th className="border border-black py-1 px-1 w-[21%]">
                  Name, designation and address of the person on whose behalf money is paid
                </th>
                <th className="border border-black py-1 px-1 w-[29%]">
                  Full particulars of the remittance and the authority (if any)
                </th>
                <th className="border border-black py-1 px-1 w-[10%]">Amount (In Rupees)</th>
                <th className="border border-black py-1 px-1 w-[10%]">Head of Account</th>
                <th className="border border-black py-1 px-1 w-[16%]">Scan to Pay</th>
              </tr>
            </thead>
            <tbody>
              <tr className="align-top">
                {/* Col 1: By Whom Tendered */}
                <td className="border border-black p-1.5">
                  <div className="flex flex-col justify-between h-full min-h-[110px]">
                    <div className="space-y-0.5 leading-[1.3]">
                      <p>Name: {tenderedName}</p>
                      {tenderedFather && <p>S/O: {tenderedFather}</p>}
                      <p>CNIC: {tenderedCnic}</p>
                      {tenderedPhone && <p>Phone: {tenderedPhone}</p>}
                      <p className="text-[8px] text-neutral-600 pt-0.5">
                        ({challan.tenderedBy})
                      </p>
                    </div>
                    <div className="pt-8 text-[8.5px]">Signature: _______</div>
                  </div>
                </td>

                {/* Col 2: Second Party or Reason (Single-Party) */}
                <td className="border border-black p-1.5">
                  {challan.partyMode === 'single-party' ? (
                    <div className="space-y-1 leading-[1.3]">
                      <p className="font-bold text-black">Reason / In Favour Of</p>
                      <p className="break-words">{challan.reason || '—'}</p>
                    </div>
                  ) : (
                    renderPartyLines(challan.secondParty, 'Second Party')
                  )}
                </td>

                {/* Col 3: Particulars + First Party / Applicant */}
                <td className="border border-black p-1.5 space-y-1.5 leading-[1.3]">
                  <p className="font-semibold">{challan.purpose}</p>
                  {challan.contractAmount > 0 && (
                    <p>Amount of Contract (Rs.): {challan.contractAmount.toLocaleString()}</p>
                  )}
                  {challan.propertyAddress && <p>Property Address: {challan.propertyAddress}</p>}
                  <div className="pt-1 border-t border-neutral-300">
                    {renderPartyLines(
                      challan.firstParty,
                      challan.partyMode === 'single-party' ? 'Applicant' : 'First Party',
                    )}
                  </div>
                </td>

                {/* Col 4: Amount + Processing Fee */}
                <td className="border border-black p-1.5 text-right font-mono tabular-nums space-y-0.5">
                  <p className="font-bold">{challan.denomination.toLocaleString()}/-</p>
                  <p className="text-[7.5px] print:text-[5.8pt] text-neutral-600">
                    + {serviceFee}/- Fee
                  </p>
                </td>

                {/* Col 5: Head of Account */}
                <td className="border border-black p-1.5 text-center font-bold leading-snug">
                  {challan.headOfAccount}
                </td>

                {/* Col 6: Scan to Pay QR + PSID + Dates */}
                <td className="border border-black p-1.5 text-center space-y-1">
                  <p className="text-[9px] font-extrabold uppercase tracking-wide text-[#1a7a3a]">
                    Scan to Pay
                  </p>
                  {challan.paymentQrForAmount ? (
                    <img
                      src={challan.paymentQrForAmount}
                      alt={`Scan to Pay Rs ${totalPayable}`}
                      className="w-[74px] h-[74px] print:w-[20mm] print:h-[20mm] mx-auto object-contain border border-neutral-400 p-0.5 bg-white"
                    />
                  ) : (
                    <div className="w-[74px] h-[74px] mx-auto border border-dashed border-neutral-400 flex items-center justify-center text-[7.5px] text-neutral-500">
                      Set Base QR
                    </div>
                  )}
                  <p className="font-mono text-[8px] font-bold">
                    Total Payable: Rs {totalPayable.toLocaleString()}/-
                  </p>
                  <p className="text-[7px] print:text-[5.4pt] text-neutral-600">
                    (Incl. Rs {serviceFee} processing fee)
                  </p>
                  {paymentTillId?.trim() && (
                    <div className="text-[6.8px] print:text-[5.2pt] leading-tight pt-0.5 border-t border-neutral-300 text-center">
                      <p className="font-bold">If QR won&apos;t work, use Till ID:</p>
                      <p className="font-mono font-extrabold break-all">{paymentTillId.trim()}</p>
                      <p className="text-neutral-600">Send exact amount.</p>
                    </div>
                  )}
                  <div className="text-[7.5px] print:text-[5.8pt] leading-tight pt-0.5 border-t border-neutral-300 text-left space-y-0.5">
                    <p className="font-mono break-all">
                      <strong>PSID:</strong> {challan.psid}
                    </p>
                    <p>
                      <strong>Printed:</strong> {challan.printedOnDisplay}
                    </p>
                    <p>
                      <strong>Valid Till:</strong> {challan.validTillDisplay}
                    </p>
                  </div>
                </td>
              </tr>
              <tr>
                <td colSpan={3} className="border border-black py-0.5 px-1.5 text-right font-bold">
                  Total Payable (Incl. Rs {serviceFee} Fee)
                </td>
                <td className="border border-black py-0.5 px-1.5 text-right font-mono font-bold tabular-nums">
                  {totalPayable.toLocaleString()}/-
                </td>
                <td colSpan={2} className="border border-black py-0.5 px-1.5 text-center text-[8px]">
                  {challan.stampType}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mt-1.5 text-[9px] print:text-[6.8pt]">
            <strong>Stamp Amount in Words:</strong> {challan.amountInWords}{' '}
            <span className="text-neutral-700">
              (Processing Fee: Rs {serviceFee}/- · Total Payable: Rs{' '}
              {totalPayable.toLocaleString()}/-)
            </span>
          </p>
          <p className="mt-0.5 text-[8px] print:text-[6.2pt] text-neutral-700 leading-snug">
            <strong>Note:</strong> Private Vendor ID portal challan. Upload your payment slip for
            proof only — verification takes up to 2 days (48 hours). After confirmation, search your
            Challan ID ({challan.id}) to issue the stamp.
          </p>
        </div>
      ))}
    </div>
  );
}
