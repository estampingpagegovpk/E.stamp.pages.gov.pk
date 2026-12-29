import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mail,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  formatCnicInput,
  HIGH_VALUE_DENOMINATIONS,
  HIGH_VALUE_SERVICE_FEE,
  HIGH_VALUE_SINGLE_PARTY_DENOMINATIONS,
  HighValueAgent,
  HighValueChallan,
  HighValueParty,
  PURPOSE_OPTIONS,
  SlipExtractedDetails,
  StampTemplateConfig,
  VendorProfile,
} from '../types';
import { extractSlipDetailsWithOcr } from '../utils/parseSlipOcr';
import { downloadHighValueStampPdf } from '../utils/highValueStampPdf';
import { HighValueChallanDocument } from './HighValueChallanDocument';
import { HighValueStampDocument } from './HighValueStampDocument';
import { LoadMoreBar } from './LoadMoreBar';

interface VendorHighValueViewProps {
  vendor: VendorProfile;
  stampTemplate?: StampTemplateConfig;
  paymentTillId?: string;
  onDirtyChange?: (dirty: boolean) => void;
}

type HvSubTab = 'create' | 'list' | 'search';

const RELATION_TYPES: HighValueParty['relationType'][] = [
  'S/O',
  'D/O',
  'W/O',
  'F/O',
  'Guardian',
  'Representative From',
];

const EMPTY_PARTY: HighValueParty = {
  name: '',
  relationType: 'S/O',
  relationName: '',
  cnic: '',
  phone: '',
  email: '',
  address: '',
};

const EMPTY_AGENT: HighValueAgent = {
  name: '',
  fatherName: '',
  cnic: '',
  phone: '',
  email: '',
};

function compressSlipImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 850;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function StatusBadge({ status }: { status: HighValueChallan['status'] }) {
  const styles: Record<HighValueChallan['status'], string> = {
    unpaid: 'bg-neutral-100 text-neutral-700 border-neutral-300',
    pending: 'bg-amber-50 text-amber-800 border-amber-300',
    approved: 'bg-[#eef7f0] text-[#1a7a3a] border-[#b7d9bf]',
    issued: 'bg-[#e3f4e8] text-[#145c2c] border-[#1a7a3a]',
    rejected: 'bg-red-50 text-red-800 border-red-300',
    cancelled: 'bg-neutral-100 text-neutral-500 border-neutral-300',
  };
  const labels: Record<HighValueChallan['status'], string> = {
    unpaid: 'Unpaid',
    pending: 'Pending (Up to 2 Days)',
    approved: 'Paid / Ready to Issue',
    issued: 'Stamp Issued',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
  };
  return (
    <span
      className={`inline-block text-[10.5px] font-bold uppercase px-2 py-0.5 rounded border ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

interface PartyFormCardProps {
  role: 'first' | 'second';
  title: string;
  party: HighValueParty;
  onChange: (next: HighValueParty) => void;
  locked: boolean;
  lockedHint?: string;
  verifiedToken: string;
  onVerified: (token: string) => void;
  onClearVerification: () => void;
  denomination: number;
}

function PartyFormCard({
  role,
  title,
  party,
  onChange,
  locked,
  lockedHint,
  verifiedToken,
  onVerified,
  onClearVerification,
  denomination,
}: PartyFormCardProps) {
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (!verifiedToken) {
      setOtpSent(false);
      setOtpCode('');
    }
  }, [verifiedToken]);

  const isVerified = Boolean(verifiedToken);

  const validatePartyFields = (): string | null => {
    if (party.name.trim().length < 2) return 'Enter full name.';
    if (party.relationName.trim().length < 2) return 'Enter relation / company name.';
    if (party.cnic.replace(/\D/g, '').length !== 13) return 'Enter a valid 13-digit CNIC.';
    if (party.phone.replace(/\D/g, '').length < 10) return 'Enter a valid phone number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(party.email.trim())) {
      return 'Enter a valid email address for OTP verification.';
    }
    if (party.address.trim().length < 3) return 'Enter complete address.';
    return null;
  };

  const handleSendOtp = async () => {
    setErr('');
    setMsg('');
    const validationError = validatePartyFields();
    if (validationError) {
      setErr(validationError);
      return;
    }
    setSendingOtp(true);
    try {
      await apiFetch('/api/vendor/high-value/party/send-otp', {
        method: 'POST',
        body: JSON.stringify({
          partyRole: role,
          email: party.email.trim().toLowerCase(),
          name: party.name.trim(),
          cnic: party.cnic.trim(),
          denomination,
        }),
      });
      setOtpSent(true);
      setCooldown(25);
      setMsg(`6-digit OTP sent to ${party.email.trim()}. Check Inbox / Spam.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErr('');
    setMsg('');
    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErr('Enter the 6-digit OTP code.');
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await apiFetch<{ ok: boolean; partyToken: string }>(
        '/api/vendor/high-value/party/verify-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            partyRole: role,
            email: party.email.trim().toLowerCase(),
            otp: cleanOtp,
          }),
        },
      );
      onVerified(res.partyToken);
      setMsg(`${title} verified & added successfully.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Invalid or expired OTP.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div
      className={`border-2 rounded-md overflow-hidden transition-opacity ${
        locked
          ? 'border-neutral-200 bg-neutral-50 opacity-75'
          : isVerified
          ? 'border-[#1a7a3a] bg-[#f4fbf6]'
          : 'border-neutral-300 bg-white'
      }`}
    >
      <div
        className={`px-4 py-2.5 flex items-center justify-between gap-2 border-b ${
          isVerified
            ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
            : locked
            ? 'bg-neutral-200 text-neutral-600 border-neutral-300'
            : 'bg-neutral-100 text-neutral-900 border-neutral-200'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
          {locked ? (
            <Lock className="w-4 h-4 shrink-0" />
          ) : isVerified ? (
            <UserCheck className="w-4 h-4 shrink-0" />
          ) : (
            <Users className="w-4 h-4 shrink-0 text-[#1a7a3a]" />
          )}
          <span>{title}</span>
        </div>
        {isVerified ? (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded">
              Verified &amp; Added ✓
            </span>
            <button
              type="button"
              onClick={() => {
                onClearVerification();
                setMsg('');
                setErr('');
                setOtpSent(false);
                setOtpCode('');
              }}
              className="text-[11px] font-bold underline cursor-pointer hover:opacity-85"
            >
              Edit
            </button>
          </div>
        ) : locked ? (
          <span className="text-[11px] font-semibold">Locked</span>
        ) : (
          <span className="text-[11px] font-semibold text-amber-800">
            Email OTP Required
          </span>
        )}
      </div>

      <div className="p-4 space-y-3">
        {locked ? (
          <p className="text-xs text-neutral-600 flex items-center gap-2 py-2">
            <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
            <span>{lockedHint || 'Verify and add the First Party first to unlock this section.'}</span>
          </p>
        ) : isVerified ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
            <p>
              <span className="text-neutral-500">Name:</span> <strong>{party.name}</strong>
            </p>
            <p>
              <span className="text-neutral-500">{party.relationType}:</span>{' '}
              <strong>{party.relationName}</strong>
            </p>
            <p>
              <span className="text-neutral-500">CNIC:</span>{' '}
              <strong className="font-mono">{party.cnic}</strong>
            </p>
            <p>
              <span className="text-neutral-500">Phone:</span>{' '}
              <strong className="font-mono">{party.phone}</strong>
            </p>
            <p>
              <span className="text-neutral-500">Verified Email:</span>{' '}
              <strong className="font-mono text-[#1a7a3a]">{party.email}</strong>
            </p>
            <p>
              <span className="text-neutral-500">Address:</span> {party.address}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  value={party.name}
                  onChange={(e) => onChange({ ...party, name: e.target.value })}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div className="grid grid-cols-[120px_1fr] gap-2">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Relation *</label>
                  <select
                    value={party.relationType}
                    onChange={(e) =>
                      onChange({
                        ...party,
                        relationType: e.target.value as HighValueParty['relationType'],
                      })
                    }
                    className="w-full px-2 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
                  >
                    {RELATION_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Father / Company Name *
                  </label>
                  <input
                    type="text"
                    value={party.relationName}
                    onChange={(e) => onChange({ ...party, relationName: e.target.value })}
                    placeholder="Relation name"
                    className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">CNIC (13 digits) *</label>
                <input
                  type="text"
                  value={party.cnic}
                  onChange={(e) => onChange({ ...party, cnic: formatCnicInput(e.target.value) })}
                  placeholder="36302-1234567-1"
                  className="w-full px-3 py-2 font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Mobile Phone *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  value={party.phone}
                  onChange={(e) =>
                    onChange({
                      ...party,
                      phone: e.target.value.replace(/\D/g, '').slice(0, 11),
                    })
                  }
                  placeholder="03001234567"
                  className="w-full px-3 py-2 font-sans tabular-nums border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-neutral-700 mb-1">
                  Email Address (6-Digit OTP Verification) *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={party.email}
                    onChange={(e) => {
                      onChange({ ...party, email: e.target.value });
                      if (otpSent) {
                        setOtpSent(false);
                        setOtpCode('');
                      }
                    }}
                    placeholder="party@gmail.com"
                    className="flex-1 px-3 py-2 font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                  <button
                    type="button"
                    disabled={sendingOtp || cooldown > 0}
                    onClick={() => void handleSendOtp()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {sendingOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" />
                    )}
                    {sendingOtp
                      ? 'Sending OTP...'
                      : cooldown > 0
                      ? `Resend in ${cooldown}s`
                      : otpSent
                      ? 'Resend 6-Digit OTP'
                      : 'Send 6-Digit OTP'}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-neutral-700 mb-1">Complete Address *</label>
                <input
                  type="text"
                  value={party.address}
                  onChange={(e) => onChange({ ...party, address: e.target.value })}
                  placeholder="House / Office / Street / City"
                  className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
            </div>

            {otpSent && (
              <div className="p-3 bg-[#eef7f0] border border-[#b7d9bf] rounded space-y-2">
                <p className="text-[11px] font-bold text-[#145c2c]">
                  Enter the 6-digit OTP sent to {party.email} to add {title}:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-36 px-3 py-2 text-center font-mono text-sm tracking-[0.25em] font-bold bg-white border border-[#1a7a3a] rounded focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={verifyingOtp || otpCode.length !== 6}
                    onClick={() => void handleVerifyOtp()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                  >
                    {verifyingOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    {verifyingOtp ? 'Verifying...' : `Verify & Add ${role === 'first' ? 'First' : 'Second'} Party`}
                  </button>
                </div>
              </div>
            )}

            {msg && <p className="text-xs font-semibold text-[#1a7a3a]">{msg}</p>}
            {err && <p className="text-xs font-bold text-red-700">{err}</p>}
          </>
        )}
      </div>
    </div>
  );
}

export function VendorHighValueView({
  vendor,
  stampTemplate,
  paymentTillId,
  onDirtyChange,
}: VendorHighValueViewProps) {
  const [subTab, setSubTab] = useState<HvSubTab>('create');
  const [tillCopied, setTillCopied] = useState(false);
  const cleanTillId = (paymentTillId || '').trim();

  // Create form state
  const [stampType, setStampType] = useState<'Non-Judicial' | 'Judicial'>('Non-Judicial');
  const [district, setDistrict] = useState('');
  const [tehsil, setTehsil] = useState('');
  const [denomination, setDenomination] = useState<number>(1000);
  const [purposeChoice, setPurposeChoice] = useState(PURPOSE_OPTIONS[0].label);
  const [customPurpose, setCustomPurpose] = useState('');
  const [contractAmount, setContractAmount] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [tenderedBy, setTenderedBy] = useState<'Self' | 'Agent'>('Self');
  const [partyMode, setPartyMode] = useState<'two-party' | 'single-party'>('two-party');
  const [reason, setReason] = useState('');
  const [dutyPaidBy, setDutyPaidBy] = useState<'First Party' | 'Second Party'>('First Party');
  const [agent, setAgent] = useState<HighValueAgent>(EMPTY_AGENT);
  const [agentToken, setAgentToken] = useState('');
  const [agentOtpSent, setAgentOtpSent] = useState(false);
  const [agentOtpCode, setAgentOtpCode] = useState('');
  const [agentOtpBusy, setAgentOtpBusy] = useState(false);
  const [agentOtpErr, setAgentOtpErr] = useState('');
  const [agentOtpMsg, setAgentOtpMsg] = useState('');

  const [firstParty, setFirstParty] = useState<HighValueParty>(EMPTY_PARTY);
  const [firstPartyToken, setFirstPartyToken] = useState('');
  const [secondParty, setSecondParty] = useState<HighValueParty>(EMPTY_PARTY);
  const [secondPartyToken, setSecondPartyToken] = useState('');

  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

  // List & active challan state
  const [challans, setChallans] = useState<HighValueChallan[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeChallan, setActiveChallan] = useState<HighValueChallan | null>(null);
  const [stampPreview, setStampPreview] = useState<HighValueChallan | null>(null);
  const [stampPageCount, setStampPageCount] = useState<number>(1);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Payment slip upload state (local OCR — zero API keys, hides all receiver details)
  const [slipImage, setSlipImage] = useState('');
  const [slipName, setSlipName] = useState('');
  const [parsingSlip, setParsingSlip] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [slipDetails, setSlipDetails] = useState<SlipExtractedDetails | null>(null);
  const [detectedAmountInput, setDetectedAmountInput] = useState('');
  const [senderNameInput, setSenderNameInput] = useState('');
  const [paymentMethodInput, setPaymentMethodInput] = useState('');
  const [transactionIdInput, setTransactionIdInput] = useState('');
  const [parseError, setParseError] = useState('');
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [paySuccessMsg, setPaySuccessMsg] = useState('');

  // Search Challan ID & Issue Stamp tab state
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupErr, setLookupErr] = useState('');
  const [lookupResult, setLookupResult] = useState<HighValueChallan | null>(null);
  const [issuingBusy, setIssuingBusy] = useState(false);

  const [loadingMore, setLoadingMore] = useState(false);
  const [totalChallans, setTotalChallans] = useState(0);
  const [hasMoreChallans, setHasMoreChallans] = useState(false);
  const [nextOffsetChallans, setNextOffsetChallans] = useState(0);
  const [listFilterStatus, setListFilterStatus] = useState<string>('all');
  const [listSearch, setListSearch] = useState('');

  const isCreateDirty =
    subTab === 'create' &&
    !activeChallan &&
    !stampPreview &&
    Boolean(
      district.trim() ||
        tehsil.trim() ||
        customPurpose.trim() ||
        contractAmount.trim() ||
        propertyAddress.trim() ||
        firstParty.name.trim() ||
        firstParty.cnic.trim() ||
        firstParty.email.trim() ||
        secondParty.name.trim() ||
        secondParty.cnic.trim() ||
        secondParty.email.trim() ||
        agent.name.trim(),
    );

  useEffect(() => {
    onDirtyChange?.(isCreateDirty);
    return () => onDirtyChange?.(false);
  }, [isCreateDirty, onDirtyChange]);

  const loadChallans = async (append = false) => {
    const offset = append ? nextOffsetChallans : 0;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoadingList(true);
    }
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (listFilterStatus !== 'all') qs.set('status', listFilterStatus);
      if (listSearch.trim()) qs.set('q', listSearch.trim());
      const res = await apiFetch<{
        challans: HighValueChallan[];
        total?: number;
        hasMore?: boolean;
        nextOffset?: number;
      }>(`/api/vendor/high-value/challans?${qs.toString()}`);
      setChallans((prev) => (append ? [...prev, ...res.challans] : res.challans));
      setTotalChallans(res.total ?? (append ? challans.length + res.challans.length : res.challans.length));
      setHasMoreChallans(Boolean(res.hasMore));
      setNextOffsetChallans(res.nextOffset ?? offset + res.challans.length);
    } catch {
      // handled gracefully
    } finally {
      setLoadingList(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const delay = listSearch.trim() ? 250 : 0;
    const id = window.setTimeout(() => {
      void loadChallans(false);
    }, delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listFilterStatus, listSearch]);

  const resetSlipState = () => {
    setSlipImage('');
    setSlipName('');
    setParsingSlip(false);
    setOcrProgress(0);
    setSlipDetails(null);
    setDetectedAmountInput('');
    setSenderNameInput('');
    setPaymentMethodInput('');
    setTransactionIdInput('');
    setParseError('');
    setShowManualFallback(false);
    setPayError('');
    setPaySuccessMsg('');
  };

  const openChallan = (ch: HighValueChallan) => {
    resetSlipState();
    setActiveChallan(ch);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateErr('');

    const effectivePurpose =
      purposeChoice === '__CUSTOM__' ? customPurpose.trim() : purposeChoice;

    if (district.trim().length < 2 || tehsil.trim().length < 2) {
      setCreateErr('Enter both District and Tehsil.');
      return;
    }
    if (partyMode === 'single-party') {
      if (
        !(HIGH_VALUE_SINGLE_PARTY_DENOMINATIONS as readonly number[]).includes(
          Math.floor(denomination),
        )
      ) {
        setCreateErr(
          'Select one of the allowed denominations (Rs 100, 200, 300, 500, 1000, 1200, 2000, or 3000).',
        );
        return;
      }
    } else if (!Number.isFinite(denomination) || denomination < 500) {
      setCreateErr('Denomination must be Rs 500 or higher.');
      return;
    }
    if (effectivePurpose.length < 3) {
      setCreateErr('Select or enter the Purpose / Deed description.');
      return;
    }
    if (tenderedBy === 'Agent') {
      const aEmail = (agent.email || '').trim().toLowerCase();
      if (
        agent.name.trim().length < 2 ||
        agent.fatherName.trim().length < 2 ||
        agent.cnic.replace(/\D/g, '').length !== 13 ||
        agent.phone.replace(/\D/g, '').length < 10
      ) {
        setCreateErr('Complete all Agent details (Name, Father Name, 13-digit CNIC, Phone).');
        return;
      }
      if (!aEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(aEmail)) {
        setCreateErr('Enter a valid Gmail / Email address for the Agent.');
        return;
      }
      if (!agentToken) {
        setCreateErr('Please verify the Agent via 6-digit Email OTP code first.');
        return;
      }
    }
    if (partyMode === 'single-party' && reason.trim().length < 2) {
      setCreateErr('Write the Reason (e.g. in the favour of...) for this single-party stamp.');
      return;
    }
    if (!firstPartyToken) {
      setCreateErr(
        partyMode === 'single-party'
          ? 'Please verify the Applicant via 6-digit Email OTP first.'
          : 'Please verify and add the First Party via 6-digit Email OTP first.',
      );
      return;
    }
    if (partyMode === 'two-party' && !secondPartyToken) {
      setCreateErr('Please verify and add the Second Party via 6-digit Email OTP before generating.');
      return;
    }

    setCreating(true);
    try {
      const res = await apiFetch<{ challan: HighValueChallan; directIssued?: boolean }>(
        '/api/vendor/high-value/challans',
        {
          method: 'POST',
          body: JSON.stringify({
            stampType,
            district: district.trim(),
            tehsil: tehsil.trim(),
            denomination: Math.floor(denomination),
            purpose: effectivePurpose,
            partyMode,
            reason: partyMode === 'single-party' ? reason.trim() : '',
            contractAmount: contractAmount ? Math.floor(Number(contractAmount) || 0) : 0,
            propertyAddress: propertyAddress.trim(),
            tenderedBy,
            dutyPaidBy: partyMode === 'single-party' ? 'First Party' : dutyPaidBy,
            agent: tenderedBy === 'Agent' ? agent : null,
            agentToken: tenderedBy === 'Agent' ? agentToken : '',
            firstParty,
            firstPartyToken,
            secondParty: partyMode === 'two-party' ? secondParty : EMPTY_PARTY,
            secondPartyToken: partyMode === 'two-party' ? secondPartyToken : '',
          }),
        },
      );
      setChallans((prev) => [res.challan, ...prev]);
      // Reset party tokens so next challan requires fresh OTPs
      setFirstParty(EMPTY_PARTY);
      setFirstPartyToken('');
      setSecondParty(EMPTY_PARTY);
      setSecondPartyToken('');
      setAgent(EMPTY_AGENT);
      setAgentToken('');
      setAgentOtpSent(false);
      setAgentOtpCode('');
      setAgentOtpErr('');
      setAgentOtpMsg('');
      setReason('');
      setDutyPaidBy('First Party');
      setContractAmount('');
      setPropertyAddress('');
      if (res.directIssued || res.challan.status === 'issued') {
        setStampPreview(res.challan);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        openChallan(res.challan);
      }
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Failed to generate high-value challan.');
    } finally {
      setCreating(false);
    }
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPayError('');
    setParseError('');
    setSlipDetails(null);
    setShowManualFallback(false);
    setDetectedAmountInput('');
    setSenderNameInput('');
    setPaymentMethodInput('');
    setTransactionIdInput('');
    setOcrProgress(0);

    const file = e.target.files?.[0];
    if (!file || !activeChallan) return;

    try {
      const compressed = await compressSlipImage(file);
      setSlipImage(compressed);
      setSlipName(file.name);
      setParsingSlip(true);

      try {
        // Local browser OCR — zero API keys
        const extracted = await extractSlipDetailsWithOcr(file, (pct) => setOcrProgress(pct));

        if (extracted.amount !== null && extracted.amount !== undefined) {
          setDetectedAmountInput(String(extracted.amount));
        }
        if (extracted.senderName) {
          setSenderNameInput(extracted.senderName);
        } else if (extracted.senderNumber) {
          setSenderNameInput(extracted.senderNumber);
        }
        if (extracted.bankOrApp) {
          setPaymentMethodInput(extracted.bankOrApp);
        }
        if (extracted.transactionId) {
          setTransactionIdInput(extracted.transactionId);
        }

        let finalDetails: SlipExtractedDetails = extracted;
        const hasAnyField =
          Boolean(extracted.bankOrApp) ||
          extracted.amount !== null ||
          Boolean(extracted.senderName) ||
          Boolean(extracted.senderNumber) ||
          Boolean(extracted.transactionId) ||
          Boolean(extracted.recipientName) ||
          Boolean(extracted.recipientAccount);

        if (hasAnyField) {
          try {
            const checkRes = await apiFetch<{ ok: boolean; details: SlipExtractedDetails | null }>(
              `/api/vendor/high-value/challans/${encodeURIComponent(activeChallan.id)}/parse-slip`,
              {
                method: 'POST',
                body: JSON.stringify({ slipDetails: extracted }),
              },
            );
            if (checkRes.details) {
              finalDetails = checkRes.details;
            }
          } catch {
            // Keep local OCR autofill even if server check fails
          }
          setSlipDetails(finalDetails);
          if (finalDetails.recipientCheck === 'mismatch') {
            setShowManualFallback(true);
          }
        } else {
          setSlipDetails(extracted);
          setParseError(
            'Slip text was unclear. Please check or fill Amount, Sender Name, Bank / Payment Method, and Transaction ID.',
          );
          setShowManualFallback(true);
        }
      } catch (ocrErr) {
        setParseError(
          ocrErr instanceof Error
            ? ocrErr.message
            : 'Could not read slip details automatically. Please enter them manually below.',
        );
        setShowManualFallback(true);
      } finally {
        setParsingSlip(false);
        setOcrProgress(0);
      }
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Could not read slip image.');
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallan) return;
    setPayError('');
    setPaySuccessMsg('');

    if (!slipImage && !transactionIdInput.trim()) {
      setPayError('Please upload your payment slip for proof.');
      return;
    }

    if (slipDetails?.recipientCheck === 'mismatch' && !transactionIdInput.trim()) {
      setPayError(
        'Payment slip is not valid. Please upload the correct slip or enter the Transaction ID manually.',
      );
      setShowManualFallback(true);
      return;
    }

    const parsedAmt = Number(String(detectedAmountInput).replace(/[, ]+/g, ''));
    const effectiveAmt =
      Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : slipDetails?.amount ?? null;
    const effectiveMethod =
      paymentMethodInput.trim() || slipDetails?.bankOrApp || 'Scan to Pay (QR Code)';
    const effectiveSender = senderNameInput.trim() || slipDetails?.senderName || '';

    const mergedDetails: SlipExtractedDetails = {
      bankOrApp: effectiveMethod,
      amount: effectiveAmt,
      transactionId: transactionIdInput.trim() || slipDetails?.transactionId || '',
      senderName: effectiveSender,
      senderNumber: slipDetails?.senderNumber || '',
      recipientName: slipDetails?.recipientName || '',
      recipientAccount: slipDetails?.recipientAccount || '',
      recipientBank: slipDetails?.recipientBank || '',
      paymentDateTime: slipDetails?.paymentDateTime || '',
      statusText: slipDetails?.statusText || '',
      notes: slipDetails?.notes || '',
      extractedAt: slipDetails?.extractedAt || new Date().toISOString(),
    };

    setPaying(true);
    try {
      const res = await apiFetch<{ ok: boolean; challan: HighValueChallan }>(
        `/api/vendor/high-value/challans/${encodeURIComponent(activeChallan.id)}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({
            paymentMethod: effectiveMethod,
            transactionId: transactionIdInput.trim(),
            senderAccount: effectiveSender,
            slipImage,
            slipDetails: mergedDetails,
          }),
        },
      );
      setChallans((prev) => prev.map((c) => (c.id === res.challan.id ? res.challan : c)));
      setActiveChallan(res.challan);
      resetSlipState();
      setPaySuccessMsg(
        `Proof submitted for Challan ${res.challan.id}. Verification takes up to 2 days (48 hours). Once marked Paid, search your Challan ID to issue the stamp.`,
      );
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to submit payment proof.');
    } finally {
      setPaying(false);
    }
  };

  const handleLookupChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupErr('');
    setLookupResult(null);
    const q = lookupQuery.trim();
    if (q.length < 4) {
      setLookupErr('Enter a valid Challan ID or PSID.');
      return;
    }
    setLookupBusy(true);
    try {
      const res = await apiFetch<{ challan: HighValueChallan }>(
        `/api/vendor/high-value/challans/lookup/${encodeURIComponent(q)}`,
      );
      setLookupResult(res.challan);
    } catch (err) {
      setLookupErr(err instanceof Error ? err.message : 'No matching high-value challan found.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleIssueStamp = async (challanId: string) => {
    setIssuingBusy(true);
    setLookupErr('');
    try {
      const res = await apiFetch<{ ok: boolean; challan: HighValueChallan }>(
        `/api/vendor/high-value/challans/${encodeURIComponent(challanId)}/issue`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      setLookupResult(res.challan);
      setChallans((prev) => prev.map((c) => (c.id === res.challan.id ? res.challan : c)));
      if (activeChallan?.id === res.challan.id) {
        setActiveChallan(res.challan);
      }
      setStampPreview(res.challan);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setLookupErr(err instanceof Error ? err.message : 'Could not issue high-value stamp.');
    } finally {
      setIssuingBusy(false);
    }
  };

  const handlePrintA4 = (docPrefix: string, id: string) => {
    const prevTitle = document.title;
    document.title = `${docPrefix}_${id}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleDownloadStampPdf = async (ch: HighValueChallan) => {
    setDownloadingPdf(true);
    try {
      await downloadHighValueStampPdf(ch, stampPageCount, stampTemplate);
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (stampPreview) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStampPreview(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#1a7a3a] mr-1">
              {stampPreview.stampId}
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 bg-neutral-50 border border-neutral-300 rounded px-2.5 py-1.5">
              <span>Pages:</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                value={stampPageCount === 0 ? '' : stampPageCount}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                  const val = Math.max(1, Math.min(20, Number(cleaned) || 1));
                  setStampPageCount(val);
                }}
                className="w-12 text-center font-sans tabular-nums font-bold text-neutral-900 bg-white border border-neutral-300 rounded px-1 py-0.5 focus:outline-none focus:border-[#1a7a3a]"
              />
            </label>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadStampPdf(stampPreview)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#1a7a3a] rounded hover:bg-[#dff0e3] disabled:opacity-50 cursor-pointer"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {downloadingPdf
                ? 'Generating PDF...'
                : `Download PDF (${stampPageCount} ${stampPageCount === 1 ? 'Page' : 'Pages'})`}
            </button>
            <button
              type="button"
              onClick={() => handlePrintA4('EStamp_HV', stampPreview.stampId || stampPreview.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4 E-Stamp
            </button>
          </div>
        </div>

        <HighValueStampDocument
          challan={stampPreview}
          pageCount={stampPageCount}
          template={stampTemplate}
        />
      </div>
    );
  }

  if (activeChallan) {
    const canUploadProof =
      activeChallan.status === 'unpaid' || activeChallan.status === 'rejected';
    const activeFee = activeChallan.serviceFee ?? HIGH_VALUE_SERVICE_FEE;
    const activeTotalPayable =
      activeChallan.totalPayable ?? activeChallan.denomination + activeFee;
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveChallan(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to High-Value Stamps
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={activeChallan.status} />
            {activeChallan.status === 'issued' && activeChallan.stampId && (
              <button
                type="button"
                onClick={() => {
                  setStampPreview(activeChallan);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#1a7a3a] rounded hover:bg-[#dff0e3] cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                View / Print E-Stamp
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePrintA4('HV_Challan_32A', activeChallan.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4 Challan 32-A
            </button>
          </div>
        </div>

        {paySuccessMsg && (
          <div className="no-print p-3.5 bg-emerald-50 border border-emerald-300 rounded text-xs text-emerald-950 font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />
            <span>{paySuccessMsg}</span>
          </div>
        )}

        {activeChallan.status === 'pending' && (
          <div className="no-print max-w-[820px] mx-auto bg-amber-50 border border-amber-300 rounded-md p-4 text-xs text-amber-950 flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">Payment Proof Under Review (Up to 2 Days / 48 Hours)</p>
              <p>
                Once confirmed as Paid by Admin, go to <strong>Search Challan ID &amp; Issue Stamp</strong>{' '}
                and enter <strong className="font-mono">{activeChallan.id}</strong> to issue this stamp.
              </p>
            </div>
          </div>
        )}

        {activeChallan.status === 'rejected' && activeChallan.adminNote && (
          <div className="no-print max-w-[820px] mx-auto bg-red-50 border border-red-300 rounded-md p-4 text-xs text-red-900">
            <strong>Previous Proof Rejected:</strong> {activeChallan.adminNote}. Please upload valid
            payment proof below.
          </div>
        )}

        {canUploadProof && (
          <div className="no-print bg-white border-2 border-neutral-300 rounded-md overflow-hidden max-w-[820px] mx-auto shadow-xs">
            <div className="bg-[#1a7a3a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wide">
                  Scan to Pay &amp; Upload Proof
                </h3>
                <p className="text-[11px] text-white/90 font-mono">
                  Challan ID: {activeChallan.id} · PSID: {activeChallan.psid}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="block text-[10px] uppercase tracking-wider text-white/80">
                  Total Payable (Incl. Rs {activeFee} Fee)
                </span>
                <strong className="text-base font-extrabold">
                  Rs {activeTotalPayable.toLocaleString()}/-
                </strong>
                <span className="block text-[10px] text-white/85">
                  Stamp Rs {activeChallan.denomination.toLocaleString()} + Fee Rs {activeFee}
                </span>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <div className="flex flex-col items-center text-center bg-[#f8fbf9] border border-[#b7d9bf] rounded-md px-5 py-4 space-y-2.5">
                <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#1a7a3a]">
                  Scan to Pay
                </span>
                {activeChallan.paymentQrForAmount ? (
                  <div className="p-2 bg-white border-2 border-[#1a7a3a] rounded shadow-xs">
                    <img
                      src={activeChallan.paymentQrForAmount}
                      alt="Scan to Pay QR Code"
                      className="w-40 h-40 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-40 h-40 border-2 border-dashed border-neutral-300 bg-white rounded flex flex-col items-center justify-center gap-1.5 text-neutral-500 px-3">
                    <QrCode className="w-9 h-9 text-neutral-400" />
                    <span className="text-[11px]">Base QR not set yet</span>
                  </div>
                )}
                <p className="font-mono text-base font-extrabold text-[#1a7a3a] tabular-nums">
                  Rs {activeTotalPayable.toLocaleString()}/-
                </p>
                <p className="text-[11px] font-semibold text-neutral-600 font-mono tabular-nums">
                  Stamp Rs {activeChallan.denomination.toLocaleString()}/- + Rs {activeFee}/- processing fee
                </p>

                {cleanTillId && (
                  <div className="w-full max-w-md bg-amber-50 border border-amber-300 rounded-md px-3.5 py-2.5 text-center space-y-1.5 mt-1">
                    <p className="text-[11px] font-bold text-amber-900">
                      If QR won&apos;t work, use this Till ID:
                    </p>
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-extrabold text-neutral-900 bg-white border border-amber-300 rounded px-2.5 py-1 select-all">
                        {cleanTillId}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cleanTillId).catch(() => {});
                          setTillCopied(true);
                          setTimeout(() => setTillCopied(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-amber-900 bg-white border border-amber-400 rounded hover:bg-amber-100 cursor-pointer"
                      >
                        {tillCopied ? (
                          <>
                            <Check className="w-3 h-3 text-[#1a7a3a]" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] font-semibold text-amber-800">
                      If using Till ID, send the exact amount:{' '}
                      <span className="font-mono font-bold">
                        Rs {activeTotalPayable.toLocaleString()}/-
                      </span>
                    </p>
                  </div>
                )}
              </div>

              <form onSubmit={handleSubmitProof} className="border-t border-neutral-200 pt-4 space-y-4">
                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold text-neutral-900">
                    Upload Your Payment Slip for Proof
                  </h4>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Slip upload is for proof only — manual verification takes up to{' '}
                    <strong>2 days (48 hours)</strong>.
                  </p>
                  {cleanTillId && (
                    <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                      If you paid using Till ID ({cleanTillId}), please send the exact amount (
                      <strong className="font-mono">
                        Rs {activeTotalPayable.toLocaleString()}/-
                      </strong>
                      ).
                    </p>
                  )}
                </div>

                <label className="flex flex-col items-center justify-center gap-2 px-4 py-6 text-center bg-neutral-50 border-2 border-dashed border-[#1a7a3a]/60 rounded-md cursor-pointer hover:bg-[#f4fbf6]">
                  <Upload className="w-6 h-6 text-[#1a7a3a]" />
                  <span className="text-xs font-bold text-neutral-900">
                    {slipName || 'Upload Your Payment Slip for Proof (JPG / PNG)'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSlipFileChange}
                    className="hidden"
                  />
                </label>

                {slipImage && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3 p-2.5 bg-neutral-50 border border-neutral-300 rounded">
                      <ImageIcon className="w-4 h-4 text-[#1a7a3a] shrink-0" />
                      <img
                        src={slipImage}
                        alt="Uploaded slip preview"
                        className="h-16 w-auto rounded border border-neutral-300 object-contain bg-white"
                      />
                      <div className="min-w-0">
                        <span className="block text-xs font-medium text-neutral-700 truncate">
                          {slipName}
                        </span>
                        {parsingSlip && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1a7a3a] mt-0.5">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Reading slip locally{ocrProgress > 0 ? `... ${ocrProgress}%` : '...'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={resetSlipState}
                        className="text-xs font-semibold text-red-700 underline ml-auto cursor-pointer shrink-0"
                      >
                        Remove Slip
                      </button>
                    </div>

                    {slipDetails && slipDetails.recipientCheck === 'mismatch' && (
                      <div className="p-3 bg-red-50 border-2 border-red-400 rounded text-xs text-red-900 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-extrabold text-red-800">Payment slip is not valid</p>
                          <p className="text-[11px] font-semibold pt-0.5">
                            Please upload the correct payment slip, or enter the transaction details
                            manually below.
                          </p>
                        </div>
                      </div>
                    )}

                    {(slipDetails || (!parsingSlip && slipImage)) && (
                      <div
                        className={`rounded p-3.5 text-xs space-y-3 border ${
                          slipDetails?.recipientCheck === 'mismatch'
                            ? 'bg-red-50/40 border-red-200'
                            : 'bg-[#f4fbf6] border-[#b7d9bf]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-black/10">
                          <span
                            className={`font-bold ${
                              slipDetails?.recipientCheck === 'mismatch'
                                ? 'text-red-800'
                                : 'text-[#145c2c]'
                            }`}
                          >
                            Auto-Filled Slip Details
                          </span>
                          {slipDetails?.recipientCheck === 'mismatch' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-800 bg-red-100 border border-red-300 px-1.5 py-0.5 rounded">
                              <XCircle className="w-3 h-3" />
                              Not Valid
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                              Amount (PKR)
                            </label>
                            <input
                              type="number"
                              min={1}
                              step="any"
                              value={detectedAmountInput}
                              onChange={(e) => setDetectedAmountInput(e.target.value)}
                              placeholder={String(activeTotalPayable)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                              Sender Name
                            </label>
                            <input
                              type="text"
                              value={senderNameInput}
                              onChange={(e) => setSenderNameInput(e.target.value)}
                              placeholder="e.g. Muhammad Ali"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                              Bank / Payment Method
                            </label>
                            <input
                              type="text"
                              value={paymentMethodInput}
                              onChange={(e) => setPaymentMethodInput(e.target.value)}
                              placeholder="e.g. Easypaisa / JazzCash"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                              Transaction ID / Ref
                            </label>
                            <input
                              type="text"
                              value={transactionIdInput}
                              onChange={(e) => setTransactionIdInput(e.target.value)}
                              placeholder="Auto-detected TID / Ref"
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                            />
                          </div>
                        </div>

                        {slipDetails?.senderNumber && (
                          <p className="text-[10.5px] pt-1 border-t border-black/10">
                            <span className="text-neutral-500">Sender No.: </span>
                            <strong className="font-mono text-neutral-900">
                              {slipDetails.senderNumber}
                            </strong>
                          </p>
                        )}
                      </div>
                    )}

                    {parseError && (
                      <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-300 rounded px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>{parseError}</span>
                      </div>
                    )}
                  </div>
                )}

                {showManualFallback && !slipImage && (
                  <div className="p-3 bg-neutral-50 border border-neutral-300 rounded space-y-2">
                    <p className="text-[11px] font-bold text-neutral-800">
                      Transaction Reference (Manual Entry)
                    </p>
                    <input
                      type="text"
                      value={transactionIdInput}
                      onChange={(e) => setTransactionIdInput(e.target.value)}
                      placeholder="Enter TID / Reference number"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-neutral-300 rounded"
                    />
                  </div>
                )}

                {payError && <p className="text-xs font-bold text-red-700">{payError}</p>}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={paying || parsingSlip}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {paying
                      ? 'Submitting Proof...'
                      : `Submit Proof (Rs ${activeTotalPayable.toLocaleString()}/-)`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <HighValueChallanDocument challan={activeChallan} paymentTillId={cleanTillId} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-extrabold text-neutral-900">
            High-Value Stamp Challans (Rs 500, 1000, 1200, 3000+)
          </h1>
          <p className="text-xs text-neutral-600 mt-0.5">
            Unlocked Private ID: <strong className="font-mono">{vendor.vendorCode}</strong> · Both
            First &amp; Second Party require 6-digit Email OTP verification before generating Challan
            32-A.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-neutral-100 p-1 rounded border border-neutral-200">
          {(
            [
              { id: 'create', label: 'New High-Value Challan' },
              { id: 'list', label: `My Challans (${challans.length})` },
              { id: 'search', label: 'Search Challan ID & Issue' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-bold rounded cursor-pointer whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#1a7a3a] text-white'
                  : 'text-neutral-700 hover:bg-neutral-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUB-TAB 1: Create High-Value Challan */}
      {subTab === 'create' && (
        <form onSubmit={handleCreateChallan} className="max-w-4xl mx-auto space-y-5">
          {/* Stamp & Remittance Details */}
          <div className="bg-white border-2 border-[#1a7a3a]/25 rounded-md overflow-hidden shadow-xs">
            <div className="bg-gradient-to-r from-[#145c2c] via-[#1a7a3a] to-[#1f8a42] text-white px-5 py-3.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-100">
                Step 1 · High-Value Form 32-A
              </p>
              <h2 className="text-sm sm:text-base font-extrabold">
                Stamp Denomination, Location &amp; Deed Details
              </h2>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {Boolean(vendor.highValueFreeAccess) && (
                <div className="bg-[#eef7f0] border border-[#1a7a3a] rounded-[4px] p-3 text-[#14532d] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1a7a3a]" />
                  <div className="space-y-0.5">
                    <p className="font-bold text-xs">
                      Direct Free High-Value Access Active
                    </p>
                    <p className="text-[11px] leading-relaxed">
                      You can issue High-Value stamps directly without payment or admin approval.
                      Every issued stamp is recorded in the daily issuance log. Low-value stamps
                      (Rs 100 – 300) still require admin-added stock.
                    </p>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-neutral-800 mb-1.5">Stamp Type *</label>
                  <div className="flex gap-2">
                    {(['Non-Judicial', 'Judicial'] as const).map((st) => (
                      <label
                        key={st}
                        className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 border rounded cursor-pointer font-bold ${
                          stampType === st
                            ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                            : 'bg-white border-neutral-300 text-neutral-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="hvStampType"
                          checked={stampType === st}
                          onChange={() => setStampType(st)}
                          className="accent-[#1a7a3a]"
                        />
                        <span>{st}</span>
                        <span className="text-[10px] font-mono opacity-75">
                          {st === 'Judicial' ? 'B02702' : 'B02701'}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-neutral-800 mb-1.5">
                    By Whom Tendered *
                  </label>
                  <div className="flex gap-2">
                    {(['Self', 'Agent'] as const).map((tb) => (
                      <label
                        key={tb}
                        className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 border rounded cursor-pointer font-bold ${
                          tenderedBy === tb
                            ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                            : 'bg-white border-neutral-300 text-neutral-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="hvTenderedBy"
                          checked={tenderedBy === tb}
                          onChange={() => setTenderedBy(tb)}
                          className="accent-[#1a7a3a]"
                        />
                        {tb}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-neutral-800 mb-1.5">
                    Stamp Format / Parties Mode *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPartyMode('two-party');
                        if (denomination < 500) setDenomination(1000);
                      }}
                      className={`text-left px-3 py-2.5 border rounded cursor-pointer transition-colors ${
                        partyMode === 'two-party'
                          ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                          : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <span className="block font-bold text-xs">
                        Two-Party (Deed / Agreement)
                      </span>
                      <span className="block text-[10.5px] opacity-80 mt-0.5">
                        First Party + Second Party, Deed Name, Recipient &amp; Stamp Duty Paid By
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPartyMode('single-party');
                        if (
                          !(HIGH_VALUE_SINGLE_PARTY_DENOMINATIONS as readonly number[]).includes(
                            denomination,
                          )
                        ) {
                          setDenomination(500);
                        }
                      }}
                      className={`text-left px-3 py-2.5 border rounded cursor-pointer transition-colors ${
                        partyMode === 'single-party'
                          ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                          : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <span className="block font-bold text-xs">
                        Single-Party (Applicant + Reason)
                      </span>
                      <span className="block text-[10.5px] opacity-80 mt-0.5">
                        Same High-Value stamp design with Low-Value-style details (Purpose,
                        Applicant, Relation, Address, Validity &amp; Reason)
                      </span>
                    </button>
                  </div>
                </div>

                {partyMode === 'two-party' && (
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-neutral-800 mb-1.5">
                      Stamp Duty Paid By *
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {(['First Party', 'Second Party'] as const).map((payer) => {
                        const partyName =
                          payer === 'First Party'
                            ? firstParty.name.trim()
                            : secondParty.name.trim();
                        return (
                          <label
                            key={payer}
                            className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 px-3 py-2 border rounded cursor-pointer font-bold ${
                              dutyPaidBy === payer
                                ? 'bg-[#eef7f0] border-[#1a7a3a] text-[#145c2c]'
                                : 'bg-white border-neutral-300 text-neutral-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="hvDutyPaidBy"
                              checked={dutyPaidBy === payer}
                              onChange={() => setDutyPaidBy(payer)}
                              className="accent-[#1a7a3a]"
                            />
                            <span>{payer}</span>
                            {partyName && (
                              <span className="text-[10.5px] font-normal opacity-80 truncate max-w-[140px]">
                                ({partyName})
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">District *</label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g. Bahawalpur / Multan / Lahore"
                    className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Tehsil *</label>
                  <input
                    type="text"
                    value={tehsil}
                    onChange={(e) => setTehsil(e.target.value)}
                    placeholder="e.g. Bahawalpur City"
                    className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-neutral-800 mb-1.5">
                  {partyMode === 'single-party'
                    ? 'Select Denomination *'
                    : 'Select Denomination (Rs 500 or higher) *'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {(partyMode === 'single-party'
                    ? HIGH_VALUE_SINGLE_PARTY_DENOMINATIONS
                    : HIGH_VALUE_DENOMINATIONS
                  ).map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDenomination(amt)}
                      className={`px-4 py-2 text-xs font-extrabold font-mono rounded border cursor-pointer tabular-nums ${
                        denomination === amt
                          ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                          : 'bg-neutral-50 text-neutral-800 border-neutral-300 hover:bg-neutral-100'
                      }`}
                    >
                      Rs {amt.toLocaleString()}/-
                    </button>
                  ))}
                  {partyMode === 'two-party' && (
                    <div className="flex items-center gap-1.5 ml-auto">
                      <span className="text-[11px] font-semibold text-neutral-600">Custom Rs:</span>
                      <input
                        type="number"
                        min={500}
                        max={5000000}
                        value={denomination}
                        onChange={(e) => setDenomination(Math.floor(Number(e.target.value) || 0))}
                        className="w-28 px-2.5 py-2 font-mono font-bold text-right border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Purpose / Deed Description *
                  </label>
                  <select
                    value={purposeChoice}
                    onChange={(e) => setPurposeChoice(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
                  >
                    {PURPOSE_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Other / Custom Purpose...</option>
                  </select>
                  {purposeChoice === '__CUSTOM__' && (
                    <input
                      type="text"
                      value={customPurpose}
                      onChange={(e) => setCustomPurpose(e.target.value)}
                      placeholder="Write exact deed / purpose description"
                      className="mt-2 w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  )}
                </div>

                {partyMode === 'single-party' && (
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Reason (e.g. in the favour of...) *
                    </label>
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Write the reason (printed on the stamp just like low-value stamps, e.g. in the favour of...)"
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-[#1a7a3a] resize-y"
                    />
                    <p className="text-[10.5px] text-neutral-500 text-right tabular-nums mt-0.5">
                      {reason.length}/500 characters
                    </p>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Amount of Contract (Rs.) — Optional
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={contractAmount}
                    onChange={(e) => setContractAmount(e.target.value)}
                    placeholder="e.g. 240000"
                    className="w-full px-3 py-2 font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Property Address — Optional
                  </label>
                  <input
                    type="text"
                    value={propertyAddress}
                    onChange={(e) => setPropertyAddress(e.target.value)}
                    placeholder="City / Location if applicable"
                    className="w-full px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              {tenderedBy === 'Agent' && (
                <div className="p-4 bg-neutral-50 border border-neutral-300 rounded space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-neutral-900">
                      Agent Details &amp; Gmail OTP Verification (Required)
                    </p>
                    {agentToken && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-[#eef7f0] text-[#145c2c] border border-[#1a7a3a] rounded">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Agent Email Verified
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={agent.name}
                      onChange={(e) => setAgent({ ...agent, name: e.target.value })}
                      placeholder="Agent Full Name *"
                      className="px-3 py-2 bg-white border border-neutral-300 rounded"
                    />
                    <input
                      type="text"
                      value={agent.fatherName}
                      onChange={(e) => setAgent({ ...agent, fatherName: e.target.value })}
                      placeholder="Agent Father Name *"
                      className="px-3 py-2 bg-white border border-neutral-300 rounded"
                    />
                    <input
                      type="text"
                      value={agent.cnic}
                      onChange={(e) =>
                        setAgent({ ...agent, cnic: formatCnicInput(e.target.value) })
                      }
                      placeholder="Agent CNIC (13 digits) *"
                      className="px-3 py-2 font-mono bg-white border border-neutral-300 rounded"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={11}
                      value={agent.phone}
                      onChange={(e) =>
                        setAgent({
                          ...agent,
                          phone: e.target.value.replace(/\D/g, '').slice(0, 11),
                        })
                      }
                      placeholder="03001234567 *"
                      className="px-3 py-2 font-sans tabular-nums bg-white border border-neutral-300 rounded"
                    />
                    <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={agent.email || ''}
                        onChange={(e) => {
                          setAgent({ ...agent, email: e.target.value });
                          if (agentToken) setAgentToken('');
                          setAgentOtpSent(false);
                          setAgentOtpCode('');
                          setAgentOtpMsg('');
                          setAgentOtpErr('');
                        }}
                        placeholder="Agent Gmail / Email Address (for 6-digit OTP) *"
                        className="flex-1 px-3 py-2 bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                      />
                      <button
                        type="button"
                        disabled={agentOtpBusy}
                        onClick={async () => {
                          setAgentOtpErr('');
                          setAgentOtpMsg('');
                          const email = (agent.email || '').trim().toLowerCase();
                          if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                            setAgentOtpErr('Enter a valid Agent Gmail / Email address first.');
                            return;
                          }
                          setAgentOtpBusy(true);
                          try {
                            await apiFetch('/api/vendor/high-value/party/send-otp', {
                              method: 'POST',
                              body: JSON.stringify({
                                partyRole: 'agent',
                                email,
                                name: agent.name.trim() || 'Agent',
                                cnic: agent.cnic,
                                denomination: Math.floor(denomination) || 500,
                              }),
                            });
                            setAgentOtpSent(true);
                            setAgentToken('');
                            setAgentOtpMsg(`6-digit code sent to ${email}`);
                          } catch (err) {
                            setAgentOtpErr(
                              err instanceof Error ? err.message : 'Failed to send OTP code.',
                            );
                          } finally {
                            setAgentOtpBusy(false);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {agentOtpBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mail className="w-3.5 h-3.5" />
                        )}
                        {agentOtpSent ? 'Resend Code' : 'Send Code'}
                      </button>
                    </div>
                  </div>

                  {agentOtpSent && !agentToken && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={agentOtpCode}
                        onChange={(e) =>
                          setAgentOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="Enter 6-digit OTP code from Agent Gmail"
                        className="flex-1 px-3 py-2 font-mono tracking-[0.25em] text-center bg-white border border-[#1a7a3a] rounded focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={agentOtpBusy || agentOtpCode.length !== 6}
                        onClick={async () => {
                          setAgentOtpErr('');
                          setAgentOtpMsg('');
                          setAgentOtpBusy(true);
                          try {
                            const res = await apiFetch<{ ok: boolean; partyToken: string }>(
                              '/api/vendor/high-value/party/verify-otp',
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  partyRole: 'agent',
                                  email: (agent.email || '').trim().toLowerCase(),
                                  otp: agentOtpCode,
                                }),
                              },
                            );
                            setAgentToken(res.partyToken);
                            setAgentOtpMsg('Agent Gmail verified successfully.');
                          } catch (err) {
                            setAgentOtpErr(
                              err instanceof Error ? err.message : 'Invalid or expired OTP code.',
                            );
                          } finally {
                            setAgentOtpBusy(false);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#145e2d] rounded hover:bg-[#0f4a23] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {agentOtpBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        Verify Agent OTP
                      </button>
                    </div>
                  )}

                  {agentOtpErr && (
                    <p className="text-[11px] font-bold text-red-700">{agentOtpErr}</p>
                  )}
                  {agentOtpMsg && (
                    <p className="text-[11px] font-bold text-[#145c2c]">{agentOtpMsg}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: First Party / Single Applicant */}
          <PartyFormCard
            role="first"
            title={
              partyMode === 'single-party'
                ? 'Step 2 · Applicant Details (Verify via Email OTP)'
                : 'Step 2 · First Party Details (Add & Verify First)'
            }
            party={firstParty}
            onChange={setFirstParty}
            locked={false}
            verifiedToken={firstPartyToken}
            onVerified={setFirstPartyToken}
            onClearVerification={() => {
              setFirstPartyToken('');
              setSecondPartyToken('');
            }}
            denomination={denomination}
          />

          {/* Step 3: Second Party (Only for Two-Party mode) */}
          {partyMode === 'two-party' && (
            <PartyFormCard
              role="second"
              title="Step 3 · Second Party Details (Unlocks After First Party OTP)"
              party={secondParty}
              onChange={setSecondParty}
              locked={!firstPartyToken}
              lockedHint="Complete and verify First Party Email OTP above to unlock Second Party."
              verifiedToken={secondPartyToken}
              onVerified={setSecondPartyToken}
              onClearVerification={() => setSecondPartyToken('')}
              denomination={denomination}
            />
          )}

          {createErr && (
            <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded p-3">
              {createErr}
            </p>
          )}

          <div className="bg-white border border-neutral-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
            {Boolean(vendor.highValueFreeAccess) ? (
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-[#145c2c] text-sm">
                  Direct Issuance — No Payment Required
                </div>
                <p className="text-[11px] text-neutral-600">
                  Stamp Rs {Math.max(0, Math.floor(denomination)).toLocaleString()}/- will be issued
                  immediately and added to today&apos;s daily report log.
                </p>
              </div>
            ) : (
              <div className="text-xs space-y-0.5">
                <div>
                  <span className="text-neutral-600">Payable Challan Amount:</span>{' '}
                  <strong className="font-mono text-base text-[#1a7a3a] tabular-nums">
                    Rs {(Math.max(0, Math.floor(denomination)) + HIGH_VALUE_SERVICE_FEE).toLocaleString()}/-
                  </strong>
                </div>
                <p className="text-[11px] text-neutral-500 font-mono tabular-nums">
                  Stamp Rs {Math.max(0, Math.floor(denomination)).toLocaleString()}/- + Rs {HIGH_VALUE_SERVICE_FEE}/- processing fee
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={
                creating ||
                !firstPartyToken ||
                (partyMode === 'two-party' && !secondPartyToken) ||
                (tenderedBy === 'Agent' && !agentToken)
              }
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : vendor.highValueFreeAccess ? (
                <ShieldCheck className="w-4 h-4" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              {creating
                ? vendor.highValueFreeAccess
                  ? 'Issuing E-Stamp Directly...'
                  : 'Generating Challan 32-A...'
                : vendor.highValueFreeAccess
                ? 'Issue High-Value E-Stamp Directly'
                : 'Generate High-Value Challan 32-A'}
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 2: My High-Value Challans */}
      {subTab === 'list' && (
        <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
          <div className="p-3.5 border-b border-neutral-200 bg-neutral-50 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Search Challan ID, PSID, Stamp ID, or Party..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>
            <select
              value={listFilterStatus}
              onChange={(e) => setListFilterStatus(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            >
              <option value="all">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="pending">Pending Review</option>
              <option value="approved">Approved</option>
              <option value="issued">Issued</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          {loadingList ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
              Loading your high-value challans...
            </div>
          ) : challans.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No high-value challans generated yet. Use &ldquo;New High-Value Challan&rdquo; to
              create one.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-700">
                    <th className="py-2.5 px-3 font-bold">Challan ID / PSID</th>
                    <th className="py-2.5 px-3 font-bold">Stamp &amp; Location</th>
                    <th className="py-2.5 px-3 font-bold">Parties</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 text-right font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {challans.map((ch) => (
                    <tr key={ch.id} className="hover:bg-neutral-50">
                      <td className="py-2.5 px-3 font-mono">
                        <p className="font-bold text-neutral-900">{ch.id}</p>
                        <p className="text-[10.5px] text-neutral-500">PSID: {ch.psid}</p>
                        <p className="text-[10px] text-neutral-400">{ch.printedOnDisplay}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-[#1a7a3a]">
                          Rs {ch.denomination.toLocaleString()}/- ({ch.stampType})
                        </p>
                        <p className="text-[10.5px] font-mono text-neutral-600 tabular-nums">
                          Total Payable: Rs {(ch.totalPayable ?? ch.denomination + (ch.serviceFee ?? HIGH_VALUE_SERVICE_FEE)).toLocaleString()}/- (incl. Rs {ch.serviceFee ?? HIGH_VALUE_SERVICE_FEE} fee)
                        </p>
                        <p className="text-[11px] text-neutral-600">
                          {ch.tehsil}, {ch.district}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        {ch.partyMode === 'single-party' ? (
                          <>
                            <p>
                              <strong>Applicant:</strong> {ch.firstParty.name}
                            </p>
                            <p className="text-neutral-600 truncate max-w-[180px]">
                              <strong>Reason:</strong> {ch.reason || '—'}
                            </p>
                          </>
                        ) : (
                          <>
                            <p>
                              <strong>1st:</strong> {ch.firstParty.name}
                            </p>
                            <p>
                              <strong>2nd:</strong> {ch.secondParty.name}
                            </p>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <StatusBadge status={ch.status} />
                        {ch.stampId && (
                          <p className="font-mono text-[10.5px] font-bold text-[#1a7a3a]">
                            {ch.stampId}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {ch.status === 'issued' && ch.stampId && (
                          <button
                            type="button"
                            onClick={() => {
                              setStampPreview(ch);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="px-3 py-1.5 text-[11px] font-bold bg-[#eef7f0] text-[#1a7a3a] border border-[#1a7a3a] rounded hover:bg-[#dff0e3] cursor-pointer"
                          >
                            Print E-Stamp
                          </button>
                        )}
                        {Boolean(vendor.highValueFreeAccess) &&
                          (ch.status === 'unpaid' || ch.status === 'pending') && (
                            <button
                              type="button"
                              disabled={issuingBusy}
                              onClick={() => void handleIssueStamp(ch.id)}
                              className="px-3 py-1.5 text-[11px] font-bold bg-[#145e2d] text-white rounded hover:bg-[#0f4a23] disabled:opacity-50 cursor-pointer"
                            >
                              Issue Directly
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => openChallan(ch)}
                          className="px-3 py-1.5 text-[11px] font-bold bg-[#1a7a3a] text-white rounded hover:bg-[#14612e] cursor-pointer"
                        >
                          {ch.status === 'unpaid' || ch.status === 'rejected'
                            ? 'Pay / Upload Proof'
                            : 'Challan 32-A'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <LoadMoreBar
                shown={challans.length}
                total={totalChallans}
                hasMore={hasMoreChallans}
                loadingMore={loadingMore}
                onLoadMore={() => void loadChallans(true)}
                label="high-value challans"
              />
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: Search Challan ID / PSID & Issue Stamp */}
      {subTab === 'search' && (
        <div className="max-w-2xl mx-auto space-y-4">
          <form
            onSubmit={handleLookupChallan}
            className="bg-white border border-neutral-200 rounded-md p-5 space-y-3"
          >
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Search Paid Challan ID / PSID to Issue Stamp
              </h2>
              <p className="text-xs text-neutral-600 mt-0.5">
                After Admin confirms your payment (up to 2 days), enter your Challan ID or PSID
                below to issue the High-Value Stamp.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Enter Challan ID (e.g. 2026ABCDEF...) or PSID"
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
              <button
                type="submit"
                disabled={lookupBusy}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
              >
                {lookupBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                Search
              </button>
            </div>
            {lookupErr && <p className="text-xs font-bold text-red-700">{lookupErr}</p>}
          </form>

          {lookupResult && (
            <div className="bg-white border-2 border-[#1a7a3a]/30 rounded-md p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-200 pb-3">
                <div>
                  <p className="font-mono font-bold text-sm text-neutral-900">{lookupResult.id}</p>
                  <p className="font-mono text-[11px] text-neutral-500">
                    PSID: {lookupResult.psid}
                  </p>
                </div>
                <StatusBadge status={lookupResult.status} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <p>
                  <span className="text-neutral-500">Stamp:</span>{' '}
                  <strong className="font-mono text-[#1a7a3a]">
                    Rs {lookupResult.denomination.toLocaleString()}/- ({lookupResult.stampType})
                  </strong>
                  <span className="block text-[10.5px] font-mono text-neutral-600 tabular-nums">
                    Total Payable: Rs {(lookupResult.totalPayable ?? lookupResult.denomination + (lookupResult.serviceFee ?? HIGH_VALUE_SERVICE_FEE)).toLocaleString()}/- (incl. Rs {lookupResult.serviceFee ?? HIGH_VALUE_SERVICE_FEE} fee)
                  </span>
                </p>
                <p>
                  <span className="text-neutral-500">Location:</span> {lookupResult.tehsil},{' '}
                  {lookupResult.district}
                </p>
                <p className="sm:col-span-2">
                  <span className="text-neutral-500">Purpose:</span> {lookupResult.purpose}
                </p>
                {lookupResult.partyMode === 'single-party' ? (
                  <>
                    <p>
                      <span className="text-neutral-500">Applicant:</span>{' '}
                      <strong>{lookupResult.firstParty.name}</strong> ({lookupResult.firstParty.cnic})
                    </p>
                    <p>
                      <span className="text-neutral-500">Reason:</span>{' '}
                      {lookupResult.reason || '—'}
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <span className="text-neutral-500">First Party:</span>{' '}
                      <strong>{lookupResult.firstParty.name}</strong> ({lookupResult.firstParty.cnic})
                    </p>
                    <p>
                      <span className="text-neutral-500">Second Party:</span>{' '}
                      <strong>{lookupResult.secondParty.name}</strong> ({lookupResult.secondParty.cnic})
                    </p>
                  </>
                )}
              </div>

              {lookupResult.status === 'unpaid' && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-50 border border-neutral-200 rounded p-3">
                  <span className="text-neutral-700 font-semibold">
                    Payment proof not uploaded yet.
                  </span>
                  <button
                    type="button"
                    onClick={() => openChallan(lookupResult)}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded cursor-pointer"
                  >
                    Scan to Pay &amp; Upload Proof
                  </button>
                </div>
              )}

              {lookupResult.status === 'pending' && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded text-amber-900 font-semibold flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    Payment proof is under review (up to 2 days / 48 hours). You can issue the stamp
                    once Admin marks it Paid.
                  </span>
                </div>
              )}

              {lookupResult.status === 'rejected' && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-red-50 border border-red-300 rounded p-3 text-red-900">
                  <span>
                    <strong>Rejected:</strong>{' '}
                    {lookupResult.adminNote || 'Please re-upload valid payment proof.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openChallan(lookupResult)}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-red-700 rounded cursor-pointer"
                  >
                    Re-upload Proof
                  </button>
                </div>
              )}

              {(lookupResult.status === 'approved' ||
                (Boolean(vendor.highValueFreeAccess) &&
                  (lookupResult.status === 'unpaid' || lookupResult.status === 'pending'))) && (
                <div className="p-4 bg-[#eef7f0] border border-[#1a7a3a] rounded flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#145c2c]">
                      {lookupResult.status === 'approved'
                        ? 'Payment Confirmed (Paid) ✓'
                        : 'Direct Free High-Value Access Active'}
                    </p>
                    <p className="text-[11px] text-neutral-700">
                      Click below to issue your unique High-Value Stamp ID.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={issuingBusy}
                    onClick={() => void handleIssueStamp(lookupResult.id)}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                  >
                    {issuingBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    {issuingBusy ? 'Issuing Stamp...' : 'Issue High-Value Stamp'}
                  </button>
                </div>
              )}

              {lookupResult.status === 'issued' && (
                <div className="p-4 bg-[#e3f4e8] border-2 border-[#1a7a3a] rounded space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-extrabold text-sm text-[#145c2c] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      High-Value Stamp Issued Successfully
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setStampPreview(lookupResult);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-bold bg-[#1a7a3a] text-white rounded hover:bg-[#14612e] cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        View / Print E-Stamp
                      </button>
                      <button
                        type="button"
                        onClick={() => openChallan(lookupResult)}
                        className="px-3 py-1 text-[11px] font-bold bg-white text-[#1a7a3a] border border-[#1a7a3a] rounded cursor-pointer"
                      >
                        View Challan 32-A
                      </button>
                    </div>
                  </div>
                  <p className="font-mono text-base font-extrabold text-neutral-900">
                    Stamp ID: {lookupResult.stampId}
                  </p>
                  <p className="text-[11px] text-neutral-700 leading-relaxed">
                    Issued for <strong>{lookupResult.firstParty.name}</strong> &amp;{' '}
                    <strong>{lookupResult.secondParty.name}</strong> —{' '}
                    <strong>Rs {lookupResult.denomination.toLocaleString()}/-</strong> ({lookupResult.stampType}).
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
