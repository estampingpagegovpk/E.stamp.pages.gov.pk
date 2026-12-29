import { useCallback, useEffect, useState } from 'react';
import { Calendar, Download, Loader2, Printer, RefreshCw, Search, X } from 'lucide-react';
import { apiFetch } from '../api';
import { DailyStampReportResponse, VendorProfile } from '../types';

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

  useEffect(() => {
    if (initialVendorUid) {
      setVendorUid(initialVendorUid);
      onClearInitialVendor?.();
    }
  }, [initialVendorUid, onClearInitialVendor]);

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
      ) : report ? (
        <>
          {/* Print Header */}
          <div className="hidden print:block text-center border-b-2 border-[#1a7a3a] pb-2 mb-3">
            <h2 className="font-display text-lg font-bold text-[#1a7a3a]">
              Daily Stamp Issuance Report &amp; Log
            </h2>
            <p className="text-xs text-neutral-700">
              Date Filter: {selectedDate ? formatDateLabel(selectedDate, todayPkt) : 'All Dates'} ·{' '}
              Category: {category.toUpperCase()}
              {vendorUid
                ? ` · Vendor: ${vendors.find((v) => v.uid === vendorUid)?.name || vendorUid}`
                : ' · All Vendors'}
            </p>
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
                <span>Vendor-Wise Totals</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#f5f6f5] border-b border-[#d6dbd7] text-left">
                      <th className="py-2 px-3 font-bold text-[#222] border-r border-[#e3e7e4]">
                        Vendor
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Total Stamps
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Low
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        High
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right border-r border-[#e3e7e4]">
                        Direct Free
                      </th>
                      <th className="py-2 px-3 font-bold text-[#222] text-right">
                        Total Value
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
                          {vb.lowCount}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums border-r border-[#edf0ee]">
                          {vb.highCount}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#155e2d] border-r border-[#edf0ee]">
                          {vb.directFreeCount || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-[#1a7a3a] tabular-nums">
                          Rs {vb.totalAmount.toLocaleString()}/-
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
                Complete Stamp-by-Stamp Log (Exact Time, Serial, Purpose &amp; Party)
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
                        Type / Mode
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
                          <div
                            className={`text-[10.5px] font-medium ${
                              entry.accessMode === 'direct_free'
                                ? 'text-[#155e2d] font-bold'
                                : 'text-neutral-500'
                            }`}
                          >
                            {entry.accessMode === 'direct_free'
                              ? 'Direct Free'
                              : entry.accessMode === 'paid_challan'
                              ? 'Paid Challan'
                              : 'Admin Stock'}
                          </div>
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
