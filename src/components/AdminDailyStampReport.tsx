import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { DailyStampReportResponse, StampIssuanceLogEntry, VendorProfile } from '../types';

interface AdminDailyStampReportProps {
  vendors: VendorProfile[];
  initialVendorUid?: string;
  onClearInitialVendor?: () => void;
}

function csvSafeCell(val: string | number): string {
  const s = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function formatDateLabel(yyyyMmDd: string, todayPkt: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd;
  const [y, m, d] = yyyyMmDd.split('-');
  const formatted = `${d}/${m}/${y}`;
  return yyyyMmDd === todayPkt ? `${formatted} (Today)` : formatted;
}

export function AdminDailyStampReport({
  vendors,
  initialVendorUid = '',
  onClearInitialVendor,
}: AdminDailyStampReportProps) {
  const [vendorUid, setVendorUid] = useState(initialVendorUid);
  const [selectedDate, setSelectedDate] = useState('');
  const [category, setCategory] = useState<'all' | 'low' | 'high'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState<DailyStampReportResponse | null>(null);

  // Payment Hisaab form state
  const [payVendorUid, setPayVendorUid] = useState(initialVendorUid);
  const [payAmount, setPayAmount] = useState('');
  const [payStampsCount, setPayStampsCount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payNote, setPayNote] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [settlingStampId, setSettlingStampId] = useState('');
  const [confirmDeletePayId, setConfirmDeletePayId] = useState('');
  const [deletingPayId, setDeletingPayId] = useState('');
  const [payNotice, setPayNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (initialVendorUid) {
      setVendorUid(initialVendorUid);
      setPayVendorUid(initialVendorUid);
      onClearInitialVendor?.();
    }
  }, [initialVendorUid, onClearInitialVendor]);

  useEffect(() => {
    if (vendorUid) {
      setPayVendorUid(vendorUid);
    } else if (!payVendorUid && vendors.length > 0) {
      const freeVendor = vendors.find((v) => v.highValueFreeAccess);
      setPayVendorUid((freeVendor || vendors[0]).uid);
    }
  }, [vendorUid, payVendorUid, vendors]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (vendorUid) qs.set('vendorUid', vendorUid);
      if (selectedDate) qs.set('date', selectedDate);
      if (category !== 'all') qs.set('category', category);
      if (searchQuery) qs.set('q', searchQuery);
      const data = await apiFetch<DailyStampReportResponse>(
        `/api/admin/daily-stamp-report?${qs.toString()}`,
      );
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load daily stamp report.');
    } finally {
      setLoading(false);
    }
  }, [vendorUid, selectedDate, category, searchQuery]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayNotice(null);
    const targetUid = vendorUid || payVendorUid;
    const amt = Math.floor(Number(payAmount) || 0);
    const covered = Math.max(0, Math.floor(Number(payStampsCount) || 0));
    if (!targetUid) {
      setPayNotice({ type: 'err', text: 'Please select a vendor first.' });
      return;
    }
    if (amt <= 0) {
      setPayNotice({ type: 'err', text: 'Enter a valid paid amount greater than Rs 0.' });
      return;
    }
    setPayBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        totals: { totalPayableDue: number; totalPaid: number; remainingBalance: number };
        emailSent: boolean;
      }>('/api/admin/vendor-ledger/payments', {
        method: 'POST',
        body: JSON.stringify({
          vendorUid: targetUid,
          amountPaid: amt,
          stampsCovered: covered,
          paymentMethod: payMethod,
          note: payNote.trim(),
        }),
      });
      setPayAmount('');
      setPayStampsCount('');
      setPayNote('');
      const rem = res.totals.remainingBalance;
      const remMsg =
        rem > 0
          ? `Remaining Balance: Rs ${rem.toLocaleString()}/-`
          : rem < 0
          ? `Advance Credit: Rs ${Math.abs(rem).toLocaleString()}/-`
          : 'Account Cleared (Rs 0/-)';
      setPayNotice({
        type: 'ok',
        text: `Rs ${amt.toLocaleString()}/- recorded · ${remMsg}. In-app notification sent to vendor${
          res.emailSent ? ' + email receipt delivered.' : '.'
        }`,
      });
      await loadReport();
    } catch (err) {
      setPayNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to record payment.',
      });
    } finally {
      setPayBusy(false);
    }
  };

  const handleMarkStampPaid = async (entry: StampIssuanceLogEntry) => {
    setPayNotice(null);
    setSettlingStampId(entry.stampId);
    try {
      const res = await apiFetch<{
        ok: boolean;
        totals: { remainingBalance: number };
        emailSent: boolean;
      }>('/api/admin/vendor-ledger/payments', {
        method: 'POST',
        body: JSON.stringify({
          vendorUid: entry.vendorUid,
          amountPaid: entry.amount,
          stampsCovered: 1,
          paymentMethod: 'Cash',
          note: `Marked paid for stamp ${entry.stampId}`,
          linkedStampId: entry.stampId,
        }),
      });
      const rem = res.totals.remainingBalance;
      setPayNotice({
        type: 'ok',
        text: `Stamp ${entry.stampId} (Rs ${entry.amount.toLocaleString()}/-) marked PAID · Remaining: Rs ${Math.max(0, rem).toLocaleString()}/-. Vendor notified${
          res.emailSent ? ' (in-app + email).' : ' (in-app).'
        }`,
      });
      await loadReport();
    } catch (err) {
      setPayNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not mark stamp as paid.',
      });
    } finally {
      setSettlingStampId('');
    }
  };

  const handleDeletePayment = async (payId: string) => {
    setDeletingPayId(payId);
    setPayNotice(null);
    try {
      await apiFetch(`/api/admin/vendor-ledger/payments/${encodeURIComponent(payId)}`, {
        method: 'DELETE',
      });
      setConfirmDeletePayId('');
      setPayNotice({ type: 'ok', text: 'Payment entry removed and balance updated.' });
      await loadReport();
    } catch (err) {
      setPayNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove payment entry.',
      });
    } finally {
      setDeletingPayId('');
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const headers = [
      'Date (PKT)',
      'Time (PKT)',
      'Vendor Name',
      'Vendor Code',
      'Stamp Serial',
      'Category',
      'Access Mode',
      'Payment Status',
      'Denomination (Rs)',
      'Party Mode',
      'Applicant / First Party',
      'CNIC',
      'Second Party',
      'Purpose',
      'Reason',
      'Challan ID',
      'PSID',
    ];
    const rows = report.entries.map((e) => [
      e.logDate,
      e.issuedTimeDisplay,
      e.vendorName,
      e.vendorCode,
      e.stampId,
      e.category === 'high' ? 'High Value (500+)' : 'Low Value (100-300)',
      e.accessMode === 'direct_free'
        ? 'Direct Free Access'
        : e.accessMode === 'paid_challan'
        ? 'Paid Challan'
        : 'Admin Stock',
      e.accessMode === 'direct_free'
        ? e.paymentSettled
          ? `PAID (${e.paymentSettledAt || ''})`
          : 'UNPAID / DUE'
        : 'PREPAID',
      e.amount,
      e.partyMode,
      e.applicantName,
      e.applicantCnic,
      e.secondPartyName,
      e.purpose,
      e.reason,
      e.challanId,
      e.psid,
    ]);
    const csvContent = [headers, ...rows]
      .map((line) => line.map(csvSafeCell).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const tag = selectedDate || 'all-dates';
    link.download = `daily-stamp-report-${tag}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const todayPkt = report?.todayPkt || '';
  const ledger = report?.paymentLedger;

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="no-print portal-form-section">
        <div className="portal-form-header flex items-center justify-between gap-2">
          <span>Daily Stamp Issuance Report &amp; Complete Log</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadReport()}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-white border border-[#c8cec9] rounded-[3px] text-[#222] hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report || report.entries.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-white border border-[#1a7a3a] rounded-[3px] text-[#1a7a3a] hover:bg-[#eef7f0] cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3 h-3" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!report}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-[#1a7a3a] rounded-[3px] text-white hover:bg-[#145e2d] cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-3 h-3" />
              Print
            </button>
          </div>
        </div>

        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white">
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-[#3b4a43]">Vendor</label>
            <select
              value={vendorUid}
              onChange={(e) => setVendorUid(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
            >
              <option value="">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.uid} value={v.uid}>
                  {v.name} ({v.vendorCode}){v.highValueFreeAccess ? ' ★ Free HV' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-[#3b4a43]">Date (PKT)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a] tabular-nums"
              />
              {todayPkt && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayPkt)}
                  className={`px-2 py-1.5 text-[11px] font-bold border rounded-[3px] cursor-pointer whitespace-nowrap ${
                    selectedDate === todayPkt
                      ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                      : 'bg-white text-[#1a7a3a] border-[#1a7a3a] hover:bg-[#eef7f0]'
                  }`}
                >
                  Today
                </button>
              )}
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  title="Show all dates"
                  className="p-1.5 border border-[#cfd5d1] rounded-[3px] text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-[#3b4a43]">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'all' | 'low' | 'high')}
              className="w-full px-2.5 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
            >
              <option value="all">All Stamps (Low + High)</option>
              <option value="low">Low Value (Rs 100 – 300)</option>
              <option value="high">High Value (Rs 500+)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-[#3b4a43]">Search</label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearchQuery(searchInput.trim());
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Serial, CNIC, Name, Purpose..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
              />
              <button
                type="submit"
                className="p-1.5 bg-[#1a7a3a] text-white rounded-[3px] hover:bg-[#145e2d] cursor-pointer"
                title="Search"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-[4px]">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="bg-white border border-[#dce0dc] rounded-[4px] p-10 flex items-center justify-center gap-2 text-xs text-neutral-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#1a7a3a]" />
          Loading daily stamp report...
        </div>
      ) : report && ledger ? (
        <>
          {/* Print Header */}
          <div className="hidden print:block text-center border-b-2 border-[#1a7a3a] pb-2 mb-3">
            <h2 className="font-display text-lg font-bold text-[#1a7a3a]">
              Daily Stamp Issuance Report &amp; Payment Ledger
            </h2>
            <p className="text-xs text-neutral-700">
              Date Filter: {selectedDate ? formatDateLabel(selectedDate, todayPkt) : 'All Dates'} ·{' '}
              Category: {category.toUpperCase()}
              {vendorUid
                ? ` · Vendor: ${vendors.find((v) => v.uid === vendorUid)?.name || vendorUid}`
                : ' · All Vendors'}
            </p>
          </div>

          {/* Vendor Payment Hisaab (Payable / Paid / Remaining) */}
          <div className="portal-form-section">
            <div className="portal-form-header flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#1a7a3a]" />
                Vendor Payment Hisaab — Payable, Paid &amp; Remaining Balance
              </span>
              <span className="text-[11px] font-normal text-[#525e57] tabular-nums">
                {vendorUid
                  ? vendors.find((v) => v.uid === vendorUid)?.name || 'Selected Vendor'
                  : 'All Vendors Combined'}
              </span>
            </div>

            <div className="p-3.5 space-y-3.5 bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="border border-[#d6dbd7] rounded-[4px] p-3 bg-[#fafbfa]">
                  <div className="text-[11px] font-medium text-[#525e57]">
                    Total Payable (Direct Free HV)
                  </div>
                  <div className="text-xl font-bold text-[#141b17] tabular-nums mt-0.5">
                    Rs {ledger.totalPayableDue.toLocaleString()}/-
                  </div>
                  <div className="text-[11px] text-[#525e57] tabular-nums">
                    {ledger.directFreeStampsCount} direct stamps · {ledger.settledStampsCount} marked paid · {ledger.unsettledStampsCount} unpaid
                  </div>
                </div>

                <div className="border border-[#c6decb] rounded-[4px] p-3 bg-[#f3faf4]">
                  <div className="text-[11px] font-medium text-[#155e2d]">
                    Total Paid (Received)
                  </div>
                  <div className="text-xl font-bold text-[#155e2d] tabular-nums mt-0.5">
                    Rs {ledger.totalPaid.toLocaleString()}/-
                  </div>
                  <div className="text-[11px] text-[#155e2d] tabular-nums">
                    {ledger.payments.length} recorded payment{ledger.payments.length === 1 ? '' : 's'}
                  </div>
                </div>

                <div
                  className={`border rounded-[4px] p-3 ${
                    ledger.remainingBalance > 0
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-[#c6decb] bg-[#eef7f0]'
                  }`}
                >
                  <div
                    className={`text-[11px] font-medium ${
                      ledger.remainingBalance > 0 ? 'text-amber-900' : 'text-[#155e2d]'
                    }`}
                  >
                    {ledger.remainingBalance < 0
                      ? 'Advance Credit'
                      : 'Remaining Balance (Baqi)'}
                  </div>
                  <div
                    className={`text-xl font-bold tabular-nums mt-0.5 ${
                      ledger.remainingBalance > 0 ? 'text-amber-900' : 'text-[#155e2d]'
                    }`}
                  >
                    Rs {Math.abs(ledger.remainingBalance).toLocaleString()}/-
                  </div>
                  <div
                    className={`text-[11px] font-medium ${
                      ledger.remainingBalance > 0 ? 'text-amber-800' : 'text-[#155e2d]'
                    }`}
                  >
                    {ledger.remainingBalance > 0
                      ? 'Pending from vendor'
                      : ledger.remainingBalance < 0
                      ? 'Overpaid advance'
                      : 'All clear — Rs 0 remaining'}
                  </div>
                </div>
              </div>

              {payNotice && (
                <div
                  role="status"
                  className={`p-2.5 text-xs font-semibold rounded-[3px] border flex items-center justify-between gap-2 ${
                    payNotice.type === 'ok'
                      ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  <span>{payNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setPayNotice(null)}
                    className="p-0.5 hover:opacity-70 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Record Payment Form */}
              <form
                onSubmit={handleRecordPayment}
                className="no-print border border-[#dce2de] bg-[#f8faf8] rounded-[4px] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
              >
                {!vendorUid && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-[#3b4a43]">Vendor *</label>
                    <select
                      value={payVendorUid}
                      onChange={(e) => setPayVendorUid(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white"
                    >
                      <option value="">Select vendor...</option>
                      {vendors.map((v) => (
                        <option key={v.uid} value={v.uid}>
                          {v.name} ({v.vendorCode})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[11px] font-bold text-[#3b4a43]">Paid Amount (Rs) *</label>
                    {vendorUid && ledger.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayAmount(String(ledger.remainingBalance))}
                        className="text-[10px] font-bold text-[#1a7a3a] hover:underline cursor-pointer"
                      >
                        Full
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={payAmount}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      setPayAmount(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))
                    }
                    placeholder="e.g. 3000"
                    className="w-full px-2.5 py-1.5 text-xs font-bold tabular-nums border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3b4a43]">Stamps Covered</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={payStampsCount}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      setPayStampsCount(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))
                    }
                    placeholder="Optional"
                    className="w-full px-2.5 py-1.5 text-xs tabular-nums border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3b4a43]">Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#3b4a43]">Note / Ref</label>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Optional note..."
                    className="w-full px-2.5 py-1.5 text-xs border border-[#cfd5d1] rounded-[3px] bg-white focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div className={vendorUid ? 'lg:col-span-2' : ''}>
                  <button
                    type="submit"
                    disabled={payBusy || !payAmount}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded-[3px] hover:bg-[#145e2d] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {payBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Record Payment &amp; Notify
                  </button>
                </div>
              </form>

              {/* Payment History Table */}
              {ledger.payments.length > 0 && (
                <div className="overflow-x-auto border border-[#e3e7e4] rounded-[3px]">
                  <table className="w-full text-[11.5px] border-collapse">
                    <thead>
                      <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                        <th className="py-1.5 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                          Paid Date &amp; Time (PKT)
                        </th>
                        <th className="py-1.5 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                          Vendor
                        </th>
                        <th className="py-1.5 px-2.5 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                          Paid Amount
                        </th>
                        <th className="py-1.5 px-2.5 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                          Stamps
                        </th>
                        <th className="py-1.5 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                          Method / Note
                        </th>
                        <th className="py-1.5 px-2.5 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                          Balance After
                        </th>
                        <th className="no-print py-1.5 px-2.5 font-bold text-[#222] text-right">
                          Undo
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.payments.map((p) => (
                        <tr key={p.id} className="border-b border-[#edf0ee] hover:bg-[#fafbfa]">
                          <td className="py-1.5 px-2.5 whitespace-nowrap tabular-nums border-r border-[#edf0ee]">
                            <span className="font-bold text-[#141b17]">{p.paidTimeDisplay}</span>{' '}
                            <span className="text-[10.5px] text-neutral-500">
                              {formatDateLabel(p.paidDate, todayPkt).replace(' (Today)', '')}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap border-r border-[#edf0ee]">
                            <span className="font-semibold">{p.vendorName}</span>{' '}
                            <span className="text-[10.5px] text-neutral-500">({p.vendorCode})</span>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold text-[#155e2d] tabular-nums whitespace-nowrap border-r border-[#edf0ee]">
                            Rs {p.amountPaid.toLocaleString()}/-
                          </td>
                          <td className="py-1.5 px-2.5 text-right tabular-nums border-r border-[#edf0ee]">
                            {p.stampsCovered > 0 ? p.stampsCovered : '—'}
                          </td>
                          <td className="py-1.5 px-2.5 border-r border-[#edf0ee]">
                            <span className="font-medium text-[#141b17]">{p.paymentMethod}</span>
                            {p.linkedStampId && (
                              <span className="ml-1.5 font-mono text-[10px] text-[#155e2d]">
                                [{p.linkedStampId}]
                              </span>
                            )}
                            {p.note && (
                              <div className="text-[10.5px] text-neutral-500 leading-tight">
                                {p.note}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold tabular-nums whitespace-nowrap border-r border-[#edf0ee]">
                            {p.balanceAfter > 0 ? (
                              <span className="text-amber-900">
                                Rs {p.balanceAfter.toLocaleString()}/-
                              </span>
                            ) : (
                              <span className="text-[#155e2d]">
                                {p.balanceAfter < 0
                                  ? `Adv Rs ${Math.abs(p.balanceAfter).toLocaleString()}`
                                  : 'Cleared'}
                              </span>
                            )}
                          </td>
                          <td className="no-print py-1.5 px-2.5 text-right whitespace-nowrap">
                            {confirmDeletePayId === p.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingPayId === p.id}
                                  onClick={() => void handleDeletePayment(p.id)}
                                  className="px-1.5 py-0.5 text-[10px] font-bold text-white bg-red-700 rounded cursor-pointer disabled:opacity-50"
                                >
                                  {deletingPayId === p.id ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePayId('')}
                                  className="px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 border border-neutral-300 rounded cursor-pointer"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePayId(p.id)}
                                title="Remove payment entry"
                                className="p-1 text-neutral-500 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#d6dbd7] rounded-[4px] p-3">
              <div className="text-[11px] text-[#525e57] font-medium">Total Stamps Issued</div>
              <div className="text-xl font-bold text-[#141b17] tabular-nums mt-0.5">
                {report.overallTotals.totalStamps.toLocaleString()}
              </div>
              <div className="text-[11.5px] font-bold text-[#1a7a3a] tabular-nums">
                Rs {report.overallTotals.totalAmount.toLocaleString()}/-
              </div>
            </div>

            <div className="bg-white border border-[#d6dbd7] rounded-[4px] p-3">
              <div className="text-[11px] text-[#525e57] font-medium">Low Value (100 – 300)</div>
              <div className="text-xl font-bold text-[#141b17] tabular-nums mt-0.5">
                {report.overallTotals.lowCount.toLocaleString()}
              </div>
              <div className="text-[11.5px] text-[#3b4a43] tabular-nums">
                Rs {report.overallTotals.lowAmount.toLocaleString()}/-
              </div>
            </div>

            <div className="bg-white border border-[#d6dbd7] rounded-[4px] p-3">
              <div className="text-[11px] text-[#525e57] font-medium">High Value (500+)</div>
              <div className="text-xl font-bold text-[#141b17] tabular-nums mt-0.5">
                {report.overallTotals.highCount.toLocaleString()}
              </div>
              <div className="text-[11.5px] text-[#3b4a43] tabular-nums">
                Rs {report.overallTotals.highAmount.toLocaleString()}/-
              </div>
            </div>

            <div className="bg-white border border-[#c6decb] rounded-[4px] p-3">
              <div className="text-[11px] text-[#155e2d] font-medium">
                Direct Free High-Value
              </div>
              <div className="text-xl font-bold text-[#155e2d] tabular-nums mt-0.5">
                {report.overallTotals.directFreeCount.toLocaleString()}
              </div>
              <div className="text-[11.5px] text-[#155e2d] tabular-nums">
                Rs {report.overallTotals.directFreeAmount.toLocaleString()}/-
              </div>
            </div>
          </div>

          {/* Denomination Breakdown (Exact count per Rs amount) */}
          <div className="portal-form-section">
            <div className="portal-form-header">
              <span>
                Denomination-Wise Hisaab{' '}
                {selectedDate ? `— ${formatDateLabel(selectedDate, todayPkt)}` : '— All Dates'}
              </span>
            </div>
            {report.denominationBreakdown.length === 0 ? (
              <div className="p-4 text-xs text-neutral-500 text-center">
                No stamps issued for the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                      <th className="py-2 px-3 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Denomination
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Total Count
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Low (Stock)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        High (Paid)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        High (Direct Free)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right">
                        Total Value (Rs)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.denominationBreakdown.map((d) => (
                      <tr key={d.amount} className="border-b border-[#e8ece9] hover:bg-[#fafbfa]">
                        <td className="py-2 px-3 font-bold text-[#141b17] border-r border-[#edf0ee] tabular-nums">
                          Rs {d.amount.toLocaleString()}/-
                        </td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums border-r border-[#edf0ee]">
                          {d.count.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-neutral-700 border-r border-[#edf0ee]">
                          {d.lowCount || '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-neutral-700 border-r border-[#edf0ee]">
                          {d.highCount - d.directFreeCount > 0 ? d.highCount - d.directFreeCount : '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#155e2d] border-r border-[#edf0ee]">
                          {d.directFreeCount || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-[#1a7a3a] tabular-nums">
                          Rs {d.totalAmount.toLocaleString()}/-
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#eef5f0] border-t-2 border-[#1a7a3a]">
                      <td className="py-2 px-3 font-bold text-[#141b17]">TOTAL</td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums text-[#141b17]">
                        {report.overallTotals.totalStamps.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums">
                        {report.overallTotals.lowCount.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums">
                        {(
                          report.overallTotals.highCount - report.overallTotals.directFreeCount
                        ).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums text-[#155e2d]">
                        {report.overallTotals.directFreeCount.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums text-[#1a7a3a]">
                        Rs {report.overallTotals.totalAmount.toLocaleString()}/-
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Day-by-Day Summary Table */}
          <div className="portal-form-section">
            <div className="portal-form-header flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-[#1a7a3a]" />
              <span>Daily Summary (Day-by-Day Report — Click any date to inspect)</span>
            </div>
            {report.dailySummaries.length === 0 ? (
              <div className="p-4 text-xs text-neutral-500 text-center">No daily entries yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                      <th className="py-2 px-3 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Date (PKT)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Total Stamps
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Low (100–300)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        High (500+)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Direct Free
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Denomination Breakdown
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right">
                        Total Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.dailySummaries.map((day) => {
                      const isActive = selectedDate === day.date;
                      const denomText = Object.entries(day.byDenomination)
                        .sort((a, b) => Number(a[0]) - Number(b[0]))
                        .map(([amt, cnt]) => `Rs ${Number(amt).toLocaleString()} × ${cnt}`)
                        .join(' · ');
                      return (
                        <tr
                          key={day.date}
                          onClick={() => setSelectedDate(isActive ? '' : day.date)}
                          className={`border-b border-[#e8ece9] cursor-pointer transition-colors ${
                            isActive ? 'bg-[#eef7f0]' : 'hover:bg-[#fafbfa]'
                          }`}
                        >
                          <td className="py-2 px-3 font-bold text-[#141b17] border-r border-[#edf0ee] whitespace-nowrap tabular-nums">
                            {formatDateLabel(day.date, todayPkt)}
                          </td>
                          <td className="py-2 px-3 text-right font-bold tabular-nums border-r border-[#edf0ee]">
                            {day.totalStamps}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums border-r border-[#edf0ee]">
                            {day.lowCount}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums border-r border-[#edf0ee]">
                            {day.highCount}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#155e2d] border-r border-[#edf0ee]">
                            {day.directFreeCount || '—'}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-[#3b4a43] border-r border-[#edf0ee] tabular-nums">
                            {denomText}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-[#1a7a3a] tabular-nums whitespace-nowrap">
                            Rs {day.totalAmount.toLocaleString()}/-
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Vendor Breakdown (when viewing all vendors) */}
          {!vendorUid && report.vendorBreakdown.length > 0 && (
            <div className="portal-form-section">
              <div className="portal-form-header">
                <span>Vendor-Wise Totals &amp; Remaining Dues (Click any vendor to manage payments)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                      <th className="py-2 px-3 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Vendor
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Stamps
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Low / High
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Free Due (Rs)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Paid (Rs)
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right">
                        Remaining (Rs)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.vendorBreakdown.map((vb) => (
                      <tr
                        key={vb.vendorUid}
                        onClick={() => setVendorUid(vb.vendorUid)}
                        className="border-b border-[#e8ece9] hover:bg-[#eef7f0] cursor-pointer"
                      >
                        <td className="py-2 px-3 border-r border-[#edf0ee]">
                          <span className="font-bold text-[#141b17]">{vb.vendorName}</span>{' '}
                          <span className="text-[11px] text-neutral-500">({vb.vendorCode})</span>
                        </td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums border-r border-[#edf0ee]">
                          {vb.totalStamps}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums border-r border-[#edf0ee]">
                          {vb.lowCount} / {vb.highCount}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums border-r border-[#edf0ee]">
                          Rs {(vb.payableDue || 0).toLocaleString()}/-
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#155e2d] border-r border-[#edf0ee]">
                          Rs {(vb.totalPaid || 0).toLocaleString()}/-
                        </td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                          {(vb.remainingBalance || 0) > 0 ? (
                            <span className="text-amber-900">
                              Rs {(vb.remainingBalance || 0).toLocaleString()}/-
                            </span>
                          ) : (vb.remainingBalance || 0) < 0 ? (
                            <span className="text-[#155e2d]">
                              Adv Rs {Math.abs(vb.remainingBalance || 0).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[#155e2d]">Rs 0/-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Complete Timestamped Issuance Log */}
          <div className="portal-form-section">
            <div className="portal-form-header flex items-center justify-between gap-2">
              <span>
                Complete Stamp-by-Stamp Log (Exact Time, Serial, Purpose &amp; Payment Status)
              </span>
              <span className="text-[11px] font-normal text-[#525e57] tabular-nums">
                Showing {report.entries.length} {report.entries.length === 500 ? '(latest 500)' : ''} entries
              </span>
            </div>
            {report.entries.length === 0 ? (
              <div className="p-6 text-xs text-neutral-500 text-center">
                No stamp log entries match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                      <th className="py-2 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4] whitespace-nowrap">
                        Date &amp; Time (PKT)
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Vendor
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Stamp Serial
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Amount
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Type / Status
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Applicant / Party
                      </th>
                      <th className="py-2 px-2.5 font-bold text-[#222]">
                        Purpose &amp; Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.entries.map((entry) => (
                      <tr key={entry.id} className="border-b border-[#e8ece9] hover:bg-[#fafbfa] align-top">
                        <td className="py-2 px-2.5 border-r border-[#edf0ee] whitespace-nowrap tabular-nums">
                          <div className="font-bold text-[#141b17]">{entry.issuedTimeDisplay}</div>
                          <div className="text-[10.5px] text-neutral-500">
                            {formatDateLabel(entry.logDate, todayPkt).replace(' (Today)', '')}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#edf0ee] whitespace-nowrap">
                          <div className="font-semibold text-[#141b17]">{entry.vendorName}</div>
                          <div className="text-[10.5px] text-neutral-500">{entry.vendorCode}</div>
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#edf0ee] whitespace-nowrap">
                          <div className="font-mono font-bold text-[#141b17]">{entry.stampId}</div>
                          {entry.challanId && (
                            <div className="text-[10px] text-neutral-500 font-mono">
                              CH: {entry.challanId}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#1a7a3a] border-r border-[#edf0ee] whitespace-nowrap tabular-nums">
                          Rs {entry.amount.toLocaleString()}/-
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#edf0ee] whitespace-nowrap">
                          <div className="font-semibold text-[#141b17]">
                            {entry.category === 'high' ? 'High Value' : 'Low Value'}
                          </div>
                          {entry.accessMode === 'direct_free' ? (
                            entry.paymentSettled ? (
                              <div className="mt-0.5 space-y-0.5">
                                <span className="inline-block px-1.5 py-0.5 text-[10px] font-bold bg-[#eef7f0] text-[#155e2d] border border-[#1a7a3a]/40 rounded-[2px]">
                                  PAID
                                </span>
                                {entry.paymentSettledAt && (
                                  <div className="text-[9.5px] text-neutral-500 tabular-nums">
                                    {entry.paymentSettledAt}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={settlingStampId === entry.stampId}
                                onClick={() => void handleMarkStampPaid(entry)}
                                className="no-print mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-amber-950 bg-amber-100 border border-amber-400 rounded-[2px] hover:bg-amber-200 disabled:opacity-50 cursor-pointer"
                              >
                                {settlingStampId === entry.stampId ? '...' : 'Mark Paid'}
                              </button>
                            )
                          ) : (
                            <div className="text-[10.5px] text-neutral-500">
                              {entry.accessMode === 'paid_challan' ? 'Paid Challan' : 'Admin Stock'}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#edf0ee]">
                          <div className="font-semibold text-[#141b17]">
                            {entry.applicantName || '—'}
                          </div>
                          {entry.applicantCnic && (
                            <div className="text-[10.5px] text-neutral-500 font-mono tabular-nums">
                              {entry.applicantCnic}
                            </div>
                          )}
                          {entry.secondPartyName && (
                            <div className="text-[10.5px] text-neutral-600">
                              2nd: {entry.secondPartyName}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 max-w-[260px]">
                          <div className="text-[#141b17] leading-snug">{entry.purpose || '—'}</div>
                          {entry.reason && (
                            <div className="text-[10.5px] text-neutral-500 mt-0.5 leading-snug">
                              {entry.reason}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
