import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Search, User, Users } from 'lucide-react';
import { apiFetch } from '../api';
import { StampRecord } from '../types';

interface StampIssuedSummaryViewProps {
  stamp: StampRecord;
  stamps?: StampRecord[];
  onPrintApplication: (stamp: StampRecord) => void;
  onDownloadPdf?: (stamp: StampRecord) => void;
  onGenerateAnother?: () => void;
}

export function StampIssuedSummaryView({
  stamp,
  stamps,
  onPrintApplication,
  onDownloadPdf,
  onGenerateAnother,
}: StampIssuedSummaryViewProps) {
  const batchList = stamps && stamps.length > 0 ? stamps : [stamp];
  const [activeStamp, setActiveStamp] = useState<StampRecord>(stamp);
  const [searchId, setSearchId] = useState(stamp.id);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [allCopied, setAllCopied] = useState(false);

  useEffect(() => {
    setActiveStamp(stamp);
    setSearchId(stamp.id);
    setSearchError('');
  }, [stamp]);

  const handleCopy = async (id: string) => {
    await navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? '' : c)), 1800);
  };

  const handleCopyAll = async () => {
    await navigator.clipboard.writeText(batchList.map((s) => s.id).join('\n'));
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 2000);
  };

  const totalAmount = batchList.reduce((sum, s) => sum + s.amount, 0);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchId.trim().toUpperCase();
    setSearchError('');
    if (!clean) return;
    if (!/^[A-Z0-9_-]{3,64}$/.test(clean)) {
      setSearchError('Invalid Stamp Serial Number format.');
      return;
    }
    if (clean === activeStamp.id) return;

    setSearching(true);
    try {
      const res = await apiFetch<{ stamp: StampRecord }>(
        `/api/stamps/verify/${encodeURIComponent(clean)}`,
      );
      setActiveStamp(res.stamp);
    } catch {
      setSearchError(`No stamp record found for serial number: ${clean}`);
    } finally {
      setSearching(false);
    }
  };

  const fullApplicantName = [
    activeStamp.applicantName,
    activeStamp.relationType,
    activeStamp.relationName,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="max-w-[980px] mx-auto bg-white border border-neutral-200 rounded shadow-xs overflow-hidden">
      <div className="p-5 sm:p-7 space-y-6">
        {/* Top Serial Search Bar */}
        <form
          onSubmit={handleSearch}
          className="flex flex-wrap items-end gap-4 sm:gap-6"
        >
          <div className="w-full sm:w-72">
            <label className="block text-[11px] font-medium text-neutral-500 mb-1">
              Enter Stamp Serial Number
            </label>
            <input
              type="text"
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="PB-..."
              className="w-full pb-1.5 text-sm font-mono uppercase text-neutral-800 bg-transparent border-b border-neutral-300 focus:outline-none focus:border-[#1a7a3a]"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchId.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold uppercase tracking-wide text-white bg-[#1a7a3a] rounded-xs hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {searching ? 'Searching...' : 'SEARCH'}
          </button>
        </form>

        {searchError && (
          <p className="text-xs font-semibold text-red-700">{searchError}</p>
        )}

        {/* Validity Notice Line */}
        <p className="text-sm sm:text-[15px] font-bold text-[#c62828]">
          {activeStamp.status === 'valid'
            ? `Transaction is valid for one week from its Date of Issuance. (${activeStamp.issueDateDisplay})`
            : `This E-Stamp has been cancelled / voided. (${activeStamp.issueDateDisplay})`}
        </p>

        {/* Section 1: Total Payable Amount */}
        <div className="space-y-4">
          <div className="bg-[#f0f0f0] border border-[#e3e3e3] px-4 py-2.5 flex items-center gap-2.5">
            <Users className="w-4 h-4 text-neutral-600 shrink-0" />
            <h2 className="text-base font-bold text-neutral-700">
              Total Payable Amount
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 px-2 sm:px-4 text-xs sm:text-[13px]">
            <div className="space-y-3">
              <div>
                <p className="font-bold text-neutral-700">Total Payable Amount (Rs.):</p>
                <p className="text-neutral-800 pl-1 tabular-nums">
                  {totalAmount} ({batchList.length} stamp{batchList.length === 1 ? '' : 's'})
                </p>
              </div>
              <div>
                <p className="font-bold text-neutral-700">Issue Date:</p>
                <p className="text-neutral-800 pl-1 tabular-nums">
                  {activeStamp.issueDateDisplay}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <p className="font-bold text-neutral-700">Stamp Status:</p>
                <p className="text-neutral-800 pl-1">
                  {activeStamp.status === 'valid' ? 'Stamp Issued' : 'Cancelled / Void'}
                </p>
              </div>
              <div>
                <p className="font-bold text-neutral-700">Stamp Delisted On / Validity:</p>
                <p className="text-neutral-800 pl-1 tabular-nums">
                  {activeStamp.validityDateDisplay}
                </p>
              </div>
            </div>
          </div>

          {batchList.length > 1 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleCopyAll()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer"
              >
                {allCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {allCopied ? 'All Serials Copied!' : `Copy All ${batchList.length} Serials`}
              </button>
            </div>
          )}

          {/* Stamp Serial Table */}
          <div className="overflow-x-auto border border-neutral-200 rounded-xs">
            <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#f7f7f7] border-b border-neutral-200 text-neutral-700">
                  <th className="py-2.5 px-3 font-bold w-12">Sr. #</th>
                  <th className="py-2.5 px-3 font-bold">Stamp Serial Number</th>
                  <th className="py-2.5 px-3 font-bold">Denomination</th>
                  <th className="py-2.5 px-3 font-bold">Purpose</th>
                  <th className="py-2.5 px-3 font-bold">Reason</th>
                  <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {batchList.map((st, idx) => (
                  <tr key={st.id} className="text-neutral-800 align-top">
                    <td className="py-3 px-3 tabular-nums">{idx + 1}</td>
                    <td className="py-3 px-3 font-mono font-medium break-all">{st.id}</td>
                    <td className="py-3 px-3 tabular-nums">{st.amount}</td>
                    <td className="py-3 px-3">{st.description}</td>
                    <td className="py-3 px-3">{st.reason}</td>
                    <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(st.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                      >
                        {copiedId === st.id ? (
                          <Check className="w-3 h-3 text-[#1a7a3a]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedId === st.id ? 'Copied' : 'Copy'}
                      </button>
                      {onDownloadPdf && (
                        <button
                          type="button"
                          onClick={() => onDownloadPdf(st)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintApplication(st)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2: Applicant Information */}
        <div className="space-y-3">
          <div className="bg-[#f0f0f0] border border-[#e3e3e3] px-4 py-2.5 flex items-center gap-2.5">
            <User className="w-4 h-4 text-neutral-600 shrink-0" />
            <h2 className="text-base font-bold text-neutral-700">
              Applicant Information
            </h2>
          </div>

          <div className="overflow-x-auto border border-neutral-200 rounded-xs">
            <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#f7f7f7] border-b border-neutral-200 text-neutral-700">
                  <th className="py-2.5 px-3 font-bold">Name</th>
                  <th className="py-2.5 px-3 font-bold">CNIC</th>
                  <th className="py-2.5 px-3 font-bold">Address</th>
                </tr>
              </thead>
              <tbody>
                <tr className="text-neutral-800 align-top">
                  <td className="py-3 px-3">{fullApplicantName || '—'}</td>
                  <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                    {activeStamp.applicantCnic || '—'}
                  </td>
                  <td className="py-3 px-3">{activeStamp.address || '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Actions: PRINT APPLICATION opens the actual E-Stamp document */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          {onGenerateAnother ? (
            <button
              type="button"
              onClick={onGenerateAnother}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded-xs hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Generate Another
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => onPrintApplication(activeStamp)}
            className="inline-flex items-center justify-center px-6 py-2.5 text-xs font-bold uppercase tracking-wide text-white bg-[#1a7a3a] rounded-xs hover:bg-[#14612e] transition-colors cursor-pointer"
          >
            PRINT APPLICATION
          </button>
        </div>
      </div>
    </div>
  );
}
