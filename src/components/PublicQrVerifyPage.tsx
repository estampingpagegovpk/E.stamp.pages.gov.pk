import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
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
    document.title = `zameen.gov — e-Stamp Verification (${stampId})`;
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

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-neutral-900 flex flex-col">
      {/* Standalone zameen.gov Header */}
      <header className="bg-[#1a7a3a] text-white px-5 py-4 border-b border-[#14612e]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <div className="text-xl font-bold tracking-tight">zameen.gov</div>
            <div className="text-[11px] opacity-90">
              Online e-Stamp Verification Record
            </div>
          </div>
          <div className="text-[11px] font-mono opacity-90 hidden sm:block">
            {stampId.toUpperCase()}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8">
        {loading ? (
          <div className="bg-white border border-neutral-200 rounded p-10 text-center text-sm text-neutral-600 shadow-xs">
            Verifying e-Stamp record...
          </div>
        ) : notFound || !stamp ? (
          <div className="bg-white border border-red-200 rounded p-6 shadow-xs flex items-start gap-3.5">
            <XCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-bold text-red-800">
                e-Stamp Record Not Found
              </h1>
              <p className="text-sm text-neutral-600 mt-1">
                No online e-Stamp record exists for serial{' '}
                <span className="font-mono font-semibold text-neutral-900">
                  {stampId.toUpperCase()}
                </span>
                .
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-neutral-200 rounded shadow-xs overflow-hidden">
            {/* Verification Status Strip */}
            <div
              className={`px-6 py-4 border-b flex items-center gap-3 ${
                stamp.status === 'valid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {stamp.status === 'valid' ? (
                <CheckCircle2 className="w-6 h-6 text-[#1a7a3a] shrink-0" />
              ) : (
                <ShieldAlert className="w-6 h-6 text-red-600 shrink-0" />
              )}
              <div>
                <h1 className="text-base font-bold">
                  {stamp.status === 'valid'
                    ? 'Verified Online e-Stamp'
                    : 'Cancelled / Void e-Stamp'}
                </h1>
                <p className="text-xs opacity-85 mt-0.5">
                  {stamp.status === 'valid'
                    ? 'This e-Stamp record is genuine and active in the online registry.'
                    : 'This e-Stamp has been marked as cancelled/void.'}
                </p>
              </div>
            </div>

            {/* View-Only Details Table */}
            <div className="divide-y divide-neutral-200 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                <span className="text-xs font-semibold text-neutral-500">e-Stamp ID</span>
                <span className="font-mono font-bold text-neutral-900">{stamp.id}</span>
              </div>
              {stamp.psid && (
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                  <span className="text-xs font-semibold text-neutral-500">PSID</span>
                  <span className="font-mono text-neutral-900">PSID-{stamp.psid}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                <span className="text-xs font-semibold text-neutral-500">Denomination Type</span>
                <span className="font-medium text-neutral-900">{stamp.type}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                <span className="text-xs font-semibold text-neutral-500">Amount</span>
                <span className="font-bold text-neutral-900 tabular-nums">
                  Rs {stamp.amount.toLocaleString()}/- ({stamp.amountInWords})
                </span>
              </div>
              {stamp.isHighValue && stamp.highValueChallan ? (
                getHighValueStampRows(stamp.highValueChallan, stamp.issueDateDisplay).map(
                  ([label, value]) => (
                    <div
                      key={label}
                      className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3"
                    >
                      <span className="text-xs font-semibold text-neutral-500">{label}</span>
                      <span
                        className={`text-neutral-900 break-words ${
                          label === 'Paid Through Challan' || label === 'PSID'
                            ? 'font-mono tabular-nums'
                            : label === 'First Party' || label === 'Second Party'
                            ? 'font-medium'
                            : ''
                        }`}
                      >
                        {value || '—'}
                      </span>
                    </div>
                  ),
                )
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Description</span>
                    <span className="text-neutral-900">{stamp.description}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Applicant</span>
                    <span className="font-medium text-neutral-900">
                      {stamp.applicantName} [{stamp.applicantCnic}]
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">
                      {stamp.relationType}
                    </span>
                    <span className="text-neutral-900">{stamp.relationName}</span>
                  </div>
                  {stamp.applicantContact && (
                    <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                      <span className="text-xs font-semibold text-neutral-500">
                        Contact Number
                      </span>
                      <span className="font-mono text-neutral-900">{stamp.applicantContact}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Agent</span>
                    <span className="text-neutral-900">{stamp.agent}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Address</span>
                    <span className="text-neutral-900">{stamp.address}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Issue Date</span>
                    <span className="text-neutral-900 tabular-nums">{stamp.issueDateDisplay}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">
                      Delisted On / Validity
                    </span>
                    <span className="text-neutral-900 tabular-nums">
                      {stamp.validityDateDisplay}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">Reason</span>
                    <span className="text-neutral-900">{stamp.reason}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] px-6 py-3">
                    <span className="text-xs font-semibold text-neutral-500">
                      Vendor Information
                    </span>
                    <span className="text-neutral-900">{stamp.vendorInformation}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="py-5 text-center text-xs text-neutral-500">
        zameen.gov — Read-Only Online Verification Record
      </footer>
    </div>
  );
}
