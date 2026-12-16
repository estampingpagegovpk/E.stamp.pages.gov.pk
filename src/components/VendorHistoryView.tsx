import { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, Download, ExternalLink, Printer, Search } from 'lucide-react';
import { apiFetch } from '../api';
import { COPY } from '../i18n';
import { formatCnicInput, Language, StampRecord, VendorProfile } from '../types';
import { StampDocument } from './StampDocument';

interface VendorHistoryViewProps {
  vendor: VendorProfile;
  lang: Language;
  initialTab?: 'stock' | 'issuance';
  initialQuery?: string;
  onVendorUpdated?: (v: VendorProfile) => void;
}

function getPktDateIso(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function VendorHistoryView({
  vendor,
  lang,
  initialTab = 'issuance',
  initialQuery = '',
  onVendorUpdated,
}: VendorHistoryViewProps) {
  const t = COPY[lang];
  const [reportType, setReportType] = useState<'stock' | 'issuance'>(initialTab);
  const [denomFilter, setDenomFilter] = useState<'all' | '100' | '200' | '300'>('all');

  const [serialQuery, setSerialQuery] = useState(initialQuery);
  const [cnicQuery, setCnicQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [stamps, setStamps] = useState<StampRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStamp, setSelectedStamp] = useState<StampRecord | null>(null);

  useEffect(() => {
    setReportType(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialQuery) {
      const cleanedDigits = initialQuery.replace(/\D/g, '');
      if (cleanedDigits.length >= 10 && !/[a-zA-Z]/.test(initialQuery)) {
        setCnicQuery(formatCnicInput(initialQuery));
        setSerialQuery('');
      } else {
        setSerialQuery(initialQuery);
      }
      setReportType('issuance');
    }
  }, [initialQuery]);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ stamps: StampRecord[]; vendor: VendorProfile | null }>('/api/vendor/stamps')
      .then((res) => {
        setStamps(res.stamps);
        if (res.vendor && onVendorUpdated) {
          onVendorUpdated(res.vendor);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (selectedStamp) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedStamp(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-800 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Register
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printPdfBtn}
          </button>
        </div>
        <StampDocument stamp={selectedStamp} />
      </div>
    );
  }

  const todayPkt = getPktDateIso(new Date());
  const applyDatePreset = (preset: 'all' | 'today' | '7days' | 'month') => {
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    if (preset === 'today') {
      setFromDate(todayPkt);
      setToDate(todayPkt);
      return;
    }
    if (preset === '7days') {
      const start = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
      setFromDate(getPktDateIso(start));
      setToDate(todayPkt);
      return;
    }
    if (preset === 'month') {
      setFromDate(`${todayPkt.slice(0, 7)}-01`);
      setToDate(todayPkt);
    }
  };

  const stockRows = [
    {
      denom: 100 as const,
      purchased: vendor.purchased100 || 0,
      issued: vendor.issued100 || 0,
      available: vendor.stock100,
    },
    {
      denom: 200 as const,
      purchased: vendor.purchased200 || 0,
      issued: vendor.issued200 || 0,
      available: vendor.stock200,
    },
    {
      denom: 300 as const,
      purchased: vendor.purchased300 || 0,
      issued: vendor.issued300 || 0,
      available: vendor.stock300,
    },
  ].filter((r) => denomFilter === 'all' || String(r.denom) === denomFilter);

  const totalPurchased =
    (vendor.purchased100 || 0) + (vendor.purchased200 || 0) + (vendor.purchased300 || 0);
  const totalIssuedCount =
    (vendor.issued100 || 0) + (vendor.issued200 || 0) + (vendor.issued300 || 0);
  const totalIssuedValue =
    (vendor.issued100 || 0) * 100 +
    (vendor.issued200 || 0) * 200 +
    (vendor.issued300 || 0) * 300;
  const totalAvailableCount = vendor.stock100 + vendor.stock200 + vendor.stock300;

  const filteredStamps = stamps.filter((s) => {
    if (denomFilter !== 'all' && String(s.amount) !== denomFilter) return false;

    const pktDay = getPktDateIso(s.createdAt);
    if (fromDate && pktDay < fromDate) return false;
    if (toDate && pktDay > toDate) return false;

    if (cnicQuery.trim()) {
      const cleanQ = cnicQuery.replace(/\D/g, '');
      const cleanCnic = s.applicantCnic.replace(/\D/g, '');
      if (
        cleanQ &&
        !cleanCnic.includes(cleanQ) &&
        !s.applicantCnic.toLowerCase().includes(cnicQuery.trim().toLowerCase())
      ) {
        return false;
      }
    }

    if (serialQuery.trim()) {
      const q = serialQuery.trim().toLowerCase();
      const serialPadded = String(s.serialNo || 0).padStart(4, '0');
      const serialNumeric = String(s.serialNo || 0);
      const matchesSerial =
        q === `#${serialPadded}` ||
        q === `#${serialNumeric}` ||
        q === serialPadded ||
        q === serialNumeric;
      const matchesText =
        s.id.toLowerCase().includes(q) ||
        s.applicantName.toLowerCase().includes(q) ||
        s.applicantContact.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.reason.toLowerCase().includes(q);

      if (!matchesSerial && !matchesText) return false;
    }

    return true;
  });

  // Live filtered summary counts
  const matched100 = filteredStamps.filter((s) => s.amount === 100).length;
  const matched200 = filteredStamps.filter((s) => s.amount === 200).length;
  const matched300 = filteredStamps.filter((s) => s.amount === 300).length;
  const matchedFaceTotal = filteredStamps.reduce((sum, s) => sum + s.amount, 0);

  const handleExportCsv = () => {
    const header = [
      'Vendor Serial',
      'Stamp PID',
      'Issue Date & Time',
      'Valid Until',
      'Denomination (PKR)',
      'Applicant Name',
      'Applicant CNIC',
      'Relation',
      'Contact Phone',
      'Agent',
      'Purpose',
      'Reason',
      'Status',
    ];
    const escapeCsv = (val: string | number) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;

    const rows = filteredStamps.map((s) => [
      `#${String(s.serialNo || 0).padStart(4, '0')}`,
      s.id,
      s.issueDateDisplay,
      s.validityDateDisplay,
      s.amount,
      s.applicantName,
      s.applicantCnic,
      `${s.relationType} ${s.relationName}`,
      s.applicantContact,
      s.agent,
      s.description,
      s.reason,
      s.status.toUpperCase(),
    ]);

    const csv = [header.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join(
      '\n',
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${vendor.vendorCode}-stamp-register.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-neutral-200 rounded-md p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 pb-4">
        <div>
          <h2 className="text-base font-bold text-neutral-900">
            Vendor Stock Accounting &amp; Issuance Register
          </h2>
          <p className="text-xs text-neutral-600 mt-0.5 font-mono">
            Private Vendor ID: <strong className="text-neutral-900">{vendor.vendorCode}</strong> ·{' '}
            {vendor.name} · Total Issued: <strong>{totalIssuedCount}</strong> · Available:{' '}
            <strong>{totalAvailableCount}</strong>
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-100 border border-neutral-200 rounded w-fit">
          <button
            type="button"
            onClick={() => setReportType('issuance')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              reportType === 'issuance'
                ? 'bg-[#1a7a3a] text-white'
                : 'text-neutral-700 hover:bg-white'
            }`}
          >
            Issued Stamps Register ({stamps.length})
          </button>
          <button
            type="button"
            onClick={() => setReportType('stock')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              reportType === 'stock'
                ? 'bg-[#1a7a3a] text-white'
                : 'text-neutral-700 hover:bg-white'
            }`}
          >
            Stock Summary
          </button>
        </div>
      </div>

      {reportType === 'stock' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Denomination-Wise Stock &amp; Issuance Ledger
              </h3>
              <p className="text-xs text-neutral-600 mt-0.5">
                Complete breakdown of Challan purchases, issued stamps, and remaining stock.
              </p>
            </div>
            <div className="w-full sm:w-52">
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Filter Denomination
              </label>
              <select
                value={denomFilter}
                onChange={(e) =>
                  setDenomFilter(e.target.value as 'all' | '100' | '200' | '300')
                }
                className="w-full px-3 py-1.5 text-xs border border-neutral-300 rounded bg-white"
              >
                <option value="all">All (Rs 100, 200, 300)</option>
                <option value="100">Rs 100/-</option>
                <option value="200">Rs 200/-</option>
                <option value="300">Rs 300/-</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border border-neutral-200 rounded">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#1a7a3a] text-white">
                  <th className="py-2.5 px-3 text-left">Denomination</th>
                  <th className="py-2.5 px-3 text-right">Private ID Rate</th>
                  <th className="py-2.5 px-3 text-right">Purchased (Challan 32-A)</th>
                  <th className="py-2.5 px-3 text-right">Issued Count</th>
                  <th className="py-2.5 px-3 text-right">Issued Face Value</th>
                  <th className="py-2.5 px-3 text-right">Remaining Stock</th>
                  <th className="py-2.5 px-3 text-right">Remaining Face Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {stockRows.map((row) => (
                  <tr key={row.denom} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-3 font-bold text-neutral-900">Rs {row.denom}/-</td>
                    <td className="py-2.5 px-3 text-right font-mono text-neutral-600 tabular-nums">
                      Rs {row.denom / 2}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {row.purchased}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-neutral-900">
                      {row.issued}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-700">
                      Rs {(row.issued * row.denom).toLocaleString()}/-
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                        row.available > 0 ? 'text-[#1a7a3a]' : 'text-red-700'
                      }`}
                    >
                      {row.available}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                      Rs {(row.available * row.denom).toLocaleString()}/-
                    </td>
                  </tr>
                ))}
                <tr className="bg-neutral-50 font-bold">
                  <td className="py-2.5 px-3 text-neutral-900" colSpan={2}>Grand Total</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {totalPurchased}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {totalIssuedCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    Rs {totalIssuedValue.toLocaleString()}/-
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1a7a3a]">
                    {totalAvailableCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1a7a3a]">
                    Rs {vendor.balance.toLocaleString()}/-
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 mr-1">
                <Calendar className="w-3.5 h-3.5 text-[#1a7a3a]" />
                Date Range:
              </span>
              <button
                type="button"
                onClick={() => applyDatePreset('today')}
                className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                  fromDate === todayPkt && toDate === todayPkt
                    ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                }`}
              >
                Today ({todayPkt})
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('7days')}
                className="px-2.5 py-1 text-xs font-semibold rounded border bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50 cursor-pointer"
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('month')}
                className="px-2.5 py-1 text-xs font-semibold rounded border bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50 cursor-pointer"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                  !fromDate && !toDate
                    ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                }`}
              >
                All Time
              </button>
            </div>

            {filteredStamps.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1a7a3a] bg-neutral-50 border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer shrink-0 w-fit"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>

          {/* Search Controls: CNIC, Serial/PID, Denomination, Custom Date Range */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-neutral-50 border border-neutral-200 rounded p-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Search by CNIC Number
              </label>
              <input
                type="text"
                value={cnicQuery}
                onChange={(e) => setCnicQuery(formatCnicInput(e.target.value))}
                placeholder="00000-*******-0"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Search by Serial (#0001), Stamp PID, or Name
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={serialQuery}
                  onChange={(e) => setSerialQuery(e.target.value)}
                  placeholder="Enter #0001, Stamp PID, or applicant name"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Denomination
              </label>
              <select
                value={denomFilter}
                onChange={(e) =>
                  setDenomFilter(e.target.value as 'all' | '100' | '200' | '300')
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              >
                <option value="all">All Denominations</option>
                <option value="100">Rs 100/-</option>
                <option value="200">Rs 200/-</option>
                <option value="300">Rs 300/-</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  From Date
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  To Date
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-neutral-300 rounded"
                />
              </div>
            </div>
          </div>

          {/* Live Filtered Totals Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-50/60 border border-emerald-200 rounded text-xs">
            <div className="font-mono tabular-nums text-neutral-900">
              Matched Stamps: <strong>{filteredStamps.length}</strong>{' '}
              <span className="text-neutral-600">
                (Rs 100×{matched100} · Rs 200×{matched200} · Rs 300×{matched300})
              </span>
            </div>
            <div className="font-mono tabular-nums font-bold text-[#1a7a3a]">
              Matched Total Face Value: Rs {matchedFaceTotal.toLocaleString()}/-
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-neutral-500 py-8 text-center">{t.loading}</p>
          ) : filteredStamps.length === 0 ? (
            <div className="text-xs text-neutral-500 py-8 text-center space-y-2">
              <p>{t.noData}</p>
              {(serialQuery || cnicQuery || fromDate || toDate || denomFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSerialQuery('');
                    setCnicQuery('');
                    setFromDate('');
                    setToDate('');
                    setDenomFilter('all');
                  }}
                  className="text-xs font-semibold text-[#1a7a3a] hover:underline cursor-pointer"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#1a7a3a] text-white">
                    <th className="py-2.5 px-3 text-left">Sr. #</th>
                    <th className="py-2.5 px-3 text-left">Stamp PID</th>
                    <th className="py-2.5 px-3 text-left">Date, Time &amp; Validity</th>
                    <th className="py-2.5 px-3 text-left">Amount</th>
                    <th className="py-2.5 px-3 text-left">Applicant &amp; CNIC</th>
                    <th className="py-2.5 px-3 text-left">Purpose &amp; Reason</th>
                    <th className="py-2.5 px-3 text-left">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {filteredStamps.map((s) => (
                    <tr key={s.id} className="hover:bg-neutral-50 align-top">
                      <td className="py-2.5 px-3 font-mono font-bold text-neutral-900 tabular-nums whitespace-nowrap">
                        #{String(s.serialNo || 0).padStart(4, '0')}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-neutral-900 whitespace-nowrap">
                        {s.id}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        <p className="text-neutral-900">{s.issueDateDisplay}</p>
                        <p className="text-[11px] text-neutral-500">
                          Valid: {s.validityDateDisplay}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold tabular-nums whitespace-nowrap">
                        Rs {s.amount}/-
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-neutral-900">{s.applicantName}</p>
                        <p className="font-mono text-neutral-700">{s.applicantCnic}</p>
                        {s.applicantContact && (
                          <p className="font-mono text-[11px] text-neutral-500">
                            {s.applicantContact}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <p className="font-semibold text-neutral-900 truncate" title={s.description}>
                          {s.description}
                        </p>
                        <p className="text-[11px] text-neutral-600 line-clamp-2" title={s.reason}>
                          {s.reason}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        <span
                          className={s.status === 'valid' ? 'text-[#1a7a3a]' : 'text-red-700'}
                        >
                          {s.status === 'valid' ? 'Valid' : 'Cancelled'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedStamp(s)}
                          className="px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                        >
                          View / Print
                        </button>
                        <a
                          href={`/zameen.gov/${encodeURIComponent(s.id)}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200"
                          title="Open zameen.gov verification page"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
