import { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { StampRecord } from '../types';
import { getHighValueStampRows } from './HighValueStampDocument';

interface PublicQrVerifyPageProps {
  stampId: string;
}

export function PublicQrVerifyPage({ stampId }: PublicQrVerifyPageProps) {
  const [loading, setLoading] = useState(true);
  const [stamp, setStamp] = useState<StampRecord | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    document.title = `e-Stamp Verification — ${stampId.toUpperCase()}`;
  }, [stampId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setStamp(null);

    apiFetch<{ stamp: StampRecord }>(
      `/api/stamps/verify/${encodeURIComponent(stampId.trim().toUpperCase())}`,
    )
      .then((res) => {
        if (active) setStamp(res.stamp);
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [stampId]);

  const rows: Array<{ label: string; value: string; code?: boolean; bold?: boolean }> = stamp
    ? [
        { label: 'e-Stamp ID', value: stamp.id, code: true, bold: true },
        ...(stamp.psid ? [{ label: 'PSID', value: `PSID-${stamp.psid}`, code: true }] : []),
        { label: 'Stamp Paper Type', value: stamp.type },
        {
          label: 'Total Amount',
          value: `Rs ${stamp.amount.toLocaleString()}/- (${stamp.amountInWords})`,
          bold: true,
        },
        ...(stamp.isHighValue && stamp.highValueChallan
          ? getHighValueStampRows(stamp.highValueChallan, stamp.issueDateDisplay).map(
              ([label, value]) => ({
                label,
                value: value || '—',
                code: label === 'Paid Through Challan' || label === 'PSID',
                bold: label === 'First Party' || label === 'Second Party',
              }),
            )
          : [
              { label: 'Description', value: stamp.description || '—' },
              {
                label: 'Applicant',
                value: `${stamp.applicantName} [${stamp.applicantCnic}]`,
                bold: true,
              },
              { label: stamp.relationType || 'Relation', value: stamp.relationName || '—' },
              ...(stamp.applicantContact
                ? [{ label: 'Contact Number', value: stamp.applicantContact, code: true }]
                : []),
              { label: 'Agent', value: stamp.agent || '—' },
              { label: 'Address', value: stamp.address || '—' },
              { label: 'Issue Date', value: stamp.issueDateDisplay || '—' },
              { label: 'Delisted On / Validity', value: stamp.validityDateDisplay || '—' },
              { label: 'Reason', value: stamp.reason || '—' },
              { label: 'Vendor Information', value: stamp.vendorInformation || '—' },
            ]),
      ]
    : [];

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-[#1a1f1c] flex flex-col">
      {/* Classic Official Top Bar */}
      <div className="bg-[#eceee9] border-b border-[#d4d8d4] px-4 py-1.5 text-[11px] text-[#3d4741]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <span>Online e-Stamp Registry Verification</span>
          <span className="tabular-nums hidden sm:inline">Ref: {stampId.toUpperCase()}</span>
        </div>
      </div>

      <header className="bg-[#166534] text-white px-5 py-4 border-b-2 border-[#0f4724]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <div className="font-display text-[21px] sm:text-[23px] font-bold leading-tight">
              e-Stamping Verification
            </div>
            <div className="font-sans text-[12px] font-normal text-white/85 mt-0.5">
              zameen.gov — Official Online e-Stamp Verification Record
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-7">
        {loading ? (
          <div className="bg-white border border-[#d6dad6] rounded-[3px] p-10 text-center text-[13px] font-normal text-[#4b5650]">
            Checking official e-Stamp registry record...
          </div>
        ) : notFound || !stamp ? (
          <div className="bg-white border border-[#d8b4b4] rounded-[3px] overflow-hidden">
            <div className="bg-[#fdf2f2] border-b border-[#e5c7c7] px-5 py-3.5">
              <h1 className="font-display text-[16px] font-bold text-[#991b1b]">
                Record Not Found
              </h1>
            </div>
            <div className="px-5 py-4 text-[13px] font-normal text-[#333] leading-relaxed">
              No active e-Stamp record was found for serial number{' '}
              <strong className="font-mono text-[#111]">{stampId.toUpperCase()}</strong>. Please
              double-check the printed ID or scan the QR code again.
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[#cfd4d0] rounded-[3px] overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
            {/* Official Verification Header & Stamped Seal */}
            <div
              className={`px-5 sm:px-6 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                stamp.status === 'valid'
                  ? 'bg-[#f4f8f5] border-[#c8dacd]'
                  : 'bg-[#fdf2f2] border-[#e5c7c7]'
              }`}
            >
              <div>
                <h1 className="font-display text-[17px] font-bold text-[#141b17]">
                  e-Stamp Certificate Record
                </h1>
                <p className="font-sans text-[12.5px] font-normal text-[#4b5650] mt-0.5">
                  {stamp.status === 'valid'
                    ? 'Details below match the active record stored in the online registry.'
                    : 'This e-Stamp record has been cancelled / marked void.'}
                </p>
              </div>
              <div
                className={`shrink-0 px-3.5 py-1.5 border-2 rounded-[2px] font-sans text-[11px] font-bold uppercase tracking-wider text-center ${
                  stamp.status === 'valid'
                    ? 'border-[#15803d] text-[#15803d] bg-white'
                    : 'border-[#991b1b] text-[#991b1b] bg-white'
                }`}
              >
                {stamp.status === 'valid' ? 'VERIFIED · VALID' : 'VOID / CANCELLED'}
              </div>
            </div>

            {/* Official Registry Data Table */}
            <table className="w-full border-collapse text-[13px]">
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-b border-[#e5e8e5] last:border-b-0">
                    <th className="text-left align-top bg-[#f7f7f6] border-r border-[#e5e8e5] px-4 sm:px-5 py-2.5 w-[38%] sm:w-[210px] font-sans text-[12px] font-bold text-[#3f4a44]">
                      {row.label}
                    </th>
                    <td
                      className={`px-4 sm:px-5 py-2.5 text-[#141b17] break-words ${
                        row.code ? 'font-mono text-[12.5px]' : 'font-sans'
                      } ${row.bold ? 'font-bold' : 'font-normal'} tabular-nums`}
                    >
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="bg-[#f7f7f6] border-t border-[#e0e3e0] px-5 py-3 text-[11.5px] font-normal text-[#5b655f] flex flex-wrap items-center justify-between gap-2">
              <span>This is a computer-generated read-only verification page.</span>
              <button
                type="button"
                onClick={() => window.print()}
                className="font-sans font-bold text-[#15803d] hover:underline cursor-pointer print:hidden"
              >
                Print Record
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="py-5 text-center text-[11.5px] font-normal text-[#636d67] border-t border-[#e0e2df] bg-white">
        zameen.gov — Official Online e-Stamp Verification Registry
      </footer>
    </div>
  );
}
