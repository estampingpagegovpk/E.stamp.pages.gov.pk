import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { HIGH_VALUE_SERVICE_FEE, HighValueChallan, StampTemplateConfig } from '../types';
import { downloadHighValueStampPdf } from '../utils/highValueStampPdf';
import { HighValueStampDocument } from './HighValueStampDocument';
import { LoadMoreBar } from './LoadMoreBar';

interface AdminHighValueChallansTabProps {
  stampTemplate?: StampTemplateConfig;
}

export function AdminHighValueChallansTab({ stampTemplate }: AdminHighValueChallansTabProps) {
  const [challans, setChallans] = useState<HighValueChallan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'unpaid' | 'approved' | 'issued' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [busyId, setBusyId] = useState('');
  const [slipModal, setSlipModal] = useState('');
  const [rejectId, setRejectId] = useState('');
  const [rejectNote, setRejectNote] = useState('');
  const [previewStamp, setPreviewStamp] = useState<HighValueChallan | null>(null);
  const [stampPageCount, setStampPageCount] = useState<number>(1);

  const load = async (opts?: { append?: boolean; offsetOverride?: number; filterOverride?: string; qOverride?: string }) => {
    const append = Boolean(opts?.append);
    const offset = append ? (opts?.offsetOverride ?? nextOffset) : 0;
    const activeFilter = opts?.filterOverride ?? filter;
    const activeQ = (opts?.qOverride ?? searchQuery).trim();
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (activeFilter !== 'all') qs.set('status', activeFilter);
      if (activeQ) qs.set('q', activeQ);
      const res = await apiFetch<{
        challans: HighValueChallan[];
        total?: number;
        hasMore?: boolean;
        nextOffset?: number;
      }>(`/api/admin/high-value-challans?${qs.toString()}`);
      setChallans((prev) => (append ? [...prev, ...res.challans] : res.challans));
      setTotal(res.total ?? (append ? challans.length + res.challans.length : res.challans.length));
      setHasMore(Boolean(res.hasMore));
      setNextOffset(res.nextOffset ?? offset + res.challans.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load high-value challans.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load({ append: false, filterOverride: filter, qOverride: searchQuery });
    }, searchQuery.trim() ? 250 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, searchQuery]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    setError('');
    try {
      const res = await apiFetch<{ challan: HighValueChallan }>(
        `/api/admin/high-value-challans/${encodeURIComponent(id)}/approve`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      setChallans((prev) => prev.map((c) => (c.id === id ? res.challan : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve challan.');
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    setError('');
    try {
      const res = await apiFetch<{ challan: HighValueChallan }>(
        `/api/admin/high-value-challans/${encodeURIComponent(id)}/reject`,
        { method: 'POST', body: JSON.stringify({ adminNote: rejectNote.trim() }) },
      );
      setChallans((prev) => prev.map((c) => (c.id === id ? res.challan : c)));
      setRejectId('');
      setRejectNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject challan.');
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteSlip = async (id: string) => {
    setBusyId(id);
    setError('');
    try {
      await apiFetch(`/api/admin/high-value-challans/${encodeURIComponent(id)}/slip`, {
        method: 'DELETE',
      });
      setChallans((prev) => prev.map((c) => (c.id === id ? { ...c, slipImage: '' } : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete slip image.');
    } finally {
      setBusyId('');
    }
  };

  const filtered = challans;

  if (previewStamp) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPreviewStamp(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to High-Value Challans
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 bg-neutral-50 border border-neutral-300 rounded px-2.5 py-1.5">
              <span>Pages:</span>
              <input
                type="number"
                min={1}
                max={20}
                value={stampPageCount}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(20, Math.floor(Number(e.target.value) || 1)));
                  setStampPageCount(val);
                }}
                className="w-12 text-center font-mono font-bold text-neutral-900 bg-white border border-neutral-300 rounded px-1 py-0.5 focus:outline-none focus:border-[#1a7a3a]"
              />
            </label>
            <button
              type="button"
              onClick={() => void downloadHighValueStampPdf(previewStamp, stampPageCount, stampTemplate)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#1a7a3a] rounded cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF ({stampPageCount} {stampPageCount === 1 ? 'Page' : 'Pages'})
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4 E-Stamp
            </button>
          </div>
        </div>
        <HighValueStampDocument
          challan={previewStamp}
          pageCount={stampPageCount}
          template={stampTemplate}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {slipModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setSlipModal('')}
        >
          <div
            className="bg-white rounded max-w-lg w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-neutral-900">Payment Slip Proof</h4>
              <button
                type="button"
                onClick={() => setSlipModal('')}
                className="text-xs font-bold text-neutral-700 px-2 py-1 border rounded cursor-pointer"
              >
                Close
              </button>
            </div>
            <img src={slipModal} alt="Slip proof" className="max-h-[75vh] w-auto mx-auto rounded" />
          </div>
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-neutral-900">
            High-Value Stamp Challans (Rs 500, 1000, 1200, 3000+)
          </h2>
          <p className="text-xs text-neutral-600">
            Approve payment proofs for unlocked vendors so they can search the Challan ID and issue
            the stamp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'pending', 'unpaid', 'approved', 'issued', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded border capitalize cursor-pointer ${
                filter === st
                  ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                  : 'bg-white text-neutral-700 border-neutral-300'
              }`}
            >
              {st}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load({ append: false })}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-neutral-100 border border-neutral-300 rounded cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>
        <div className="w-full pt-2 border-t border-neutral-100 relative">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-[calc(50%+4px)] -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Challan ID, PSID, Stamp ID, Vendor, or Party Name / CNIC..."
            className="w-full sm:max-w-md pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
          />
        </div>
      </div>

      {error && <p className="text-xs font-bold text-red-700">{error}</p>}

      {loading ? (
        <div className="bg-white border border-neutral-200 rounded p-8 text-center text-xs text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
          Loading high-value challans...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded p-8 text-center text-xs text-neutral-500">
          No high-value challans found in this view.
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-700">
                <th className="py-2 px-3 font-bold">Challan / PSID</th>
                <th className="py-2 px-3 font-bold">Vendor</th>
                <th className="py-2 px-3 font-bold">Details</th>
                <th className="py-2 px-3 font-bold">Parties</th>
                <th className="py-2 px-3 font-bold">Payment Proof</th>
                <th className="py-2 px-3 font-bold">Status / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filtered.map((c) => (
                <tr key={c.id} className="align-top">
                  <td className="py-2.5 px-3 font-mono">
                    <p className="font-bold text-neutral-900">{c.id}</p>
                    <p className="text-[10.5px] text-neutral-500">PSID: {c.psid}</p>
                    <p className="text-[10px] text-neutral-500">{c.printedOnDisplay}</p>
                    {c.stampId && (
                      <p className="text-[10px] font-bold text-[#1a7a3a] mt-0.5">
                        Stamp: {c.stampId}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold">{c.vendorName}</p>
                    <p className="font-mono text-[10.5px] text-neutral-500">{c.vendorCode}</p>
                  </td>
                  <td className="py-2.5 px-3 space-y-0.5">
                    <p className="font-bold text-[#1a7a3a] font-mono">
                      Rs {c.denomination.toLocaleString()}/- ({c.stampType})
                    </p>
                    <p className="text-[10.5px] font-mono text-neutral-700 tabular-nums">
                      + Rs {c.serviceFee ?? HIGH_VALUE_SERVICE_FEE} fee ={' '}
                      <strong>
                        Rs{' '}
                        {(
                          c.totalPayable ??
                          c.denomination + (c.serviceFee ?? HIGH_VALUE_SERVICE_FEE)
                        ).toLocaleString()}
                        /-
                      </strong>
                    </p>
                    <p className="text-[11px]">
                      {c.tehsil}, {c.district} · {c.headOfAccount}
                    </p>
                    <p className="text-[10.5px] text-neutral-600">{c.purpose}</p>
                  </td>
                  <td className="py-2.5 px-3 text-[10.5px] space-y-1">
                    <div>
                      <strong>1st:</strong> {c.firstParty.name} ({c.firstParty.cnic})
                      <br />
                      <span className="text-neutral-500">{c.firstParty.email}</span>
                    </div>
                    <div>
                      <strong>2nd:</strong> {c.secondParty.name} ({c.secondParty.cnic})
                      <br />
                      <span className="text-neutral-500">{c.secondParty.email}</span>
                    </div>
                    {c.tenderedBy === 'Agent' && c.agent && (
                      <p className="text-neutral-600">
                        <strong>Agent:</strong> {c.agent.name} ({c.agent.cnic})
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] space-y-1">
                    {c.paymentMethod || c.transactionId || c.senderAccount ? (
                      <>
                        <p className="font-semibold">
                          {c.paymentMethod || '—'}{' '}
                          {c.transactionId && (
                            <span className="font-mono">· {c.transactionId}</span>
                          )}
                        </p>
                        {c.senderAccount && <p>Sender: {c.senderAccount}</p>}
                      </>
                    ) : (
                      <span className="text-neutral-400">No proof yet</span>
                    )}
                    {c.slipDetails?.recipientCheck && (
                      <span
                        className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          c.slipDetails.recipientCheck === 'matched'
                            ? 'text-[#1a7a3a] bg-[#eef7f0] border-[#b7d9bf]'
                            : c.slipDetails.recipientCheck === 'mismatch'
                            ? 'text-red-800 bg-red-50 border-red-300'
                            : 'text-amber-800 bg-amber-50 border-amber-300'
                        }`}
                      >
                        {c.slipDetails.recipientCheck === 'matched'
                          ? 'Verified Receiver ✓'
                          : c.slipDetails.recipientCheck === 'mismatch'
                          ? 'Receiver Mismatch!'
                          : 'Unverified Receiver'}
                      </span>
                    )}
                    {c.slipImage && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setSlipModal(c.slipImage)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold bg-neutral-100 border border-neutral-300 rounded cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          View Slip
                        </button>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleDeleteSlip(c.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold text-red-700 border border-red-200 rounded cursor-pointer"
                          title="Delete image only (keep text record)"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 space-y-1.5">
                    <span
                      className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                        c.status === 'approved' || c.status === 'issued'
                          ? 'bg-[#eef7f0] text-[#1a7a3a] border-[#b7d9bf]'
                          : c.status === 'pending'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : c.status === 'rejected'
                          ? 'bg-red-50 text-red-800 border-red-300'
                          : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                      }`}
                    >
                      {c.status}
                    </span>

                    {c.status === 'issued' && c.stampId && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setPreviewStamp(c)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#1a7a3a] rounded cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          View Stamp
                        </button>
                      </div>
                    )}

                    {(c.status === 'pending' || c.status === 'unpaid') && (
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleApprove(c.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-bold text-white bg-[#1a7a3a] rounded cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => {
                            setRejectId(rejectId === c.id ? '' : c.id);
                            setRejectNote('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-bold text-red-700 bg-red-50 border border-red-200 rounded cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          Reject
                        </button>
                      </div>
                    )}

                    {rejectId === c.id && (
                      <div className="space-y-1 pt-1">
                        <input
                          type="text"
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          placeholder="Reason (optional)"
                          className="w-full px-2 py-1 text-[10.5px] border rounded"
                        />
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleReject(c.id)}
                          className="px-2 py-1 text-[10.5px] font-bold text-white bg-red-700 rounded cursor-pointer"
                        >
                          Confirm Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <LoadMoreBar
            shown={filtered.length}
            total={total}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={() => void load({ append: true })}
            label="high-value challans"
          />
        </div>
      )}
    </div>
  );
}
