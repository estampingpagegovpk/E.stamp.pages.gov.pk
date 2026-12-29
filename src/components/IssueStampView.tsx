import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  ALLOWED_DENOMINATIONS,
  formatCnicInput,
  PURPOSE_OPTIONS,
  StampRecord,
  StampTemplateConfig,
  VendorProfile,
} from '../types';
import { downloadStampPdf } from '../utils/stampPdf';
import { StampDocument } from './StampDocument';
import { StampIssuedSummaryView } from './StampIssuedSummaryView';

interface IssueStampViewProps {
  vendor: VendorProfile;
  emailOtpRequired?: boolean;
  stampTemplate?: StampTemplateConfig;
  onDirtyChange?: (dirty: boolean) => void;
  onVendorUpdated: (v: VendorProfile) => void;
  onGoToChallan: () => void;
}

type IssueStep = 1 | 2 | 3;
type Denom = 100 | 200 | 300;

interface QueuedStampItem {
  serialId: string;
  amount: Denom;
  description: string;
  reason: string;
}

type SerialPools = Record<Denom, string[]>;

const EMPTY_POOLS: SerialPools = { 100: [], 200: [], 300: [] };
const MAX_BATCH_SIZE = 4;

export function IssueStampView({
  vendor,
  emailOtpRequired = false,
  stampTemplate,
  onDirtyChange,
  onVendorUpdated,
}: IssueStampViewProps) {
  const [step, setStep] = useState<IssueStep>(1);

  const [applicantThrough, setApplicantThrough] = useState<'Self' | 'Agent'>('Self');
  const [agentName, setAgentName] = useState('');
  const [agentCnic, setAgentCnic] = useState('');
  const [agentPhone, setAgentPhone] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [applicantCnic, setApplicantCnic] = useState('');
  const [relationType, setRelationType] = useState<
    'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian' | 'Representative From'
  >('S/O');
  const [relationName, setRelationName] = useState('');
  const [applicantContact, setApplicantContact] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [address, setAddress] = useState('');

  const [purposeChoice, setPurposeChoice] = useState<string>(PURPOSE_OPTIONS[0].label);
  const [customPurpose, setCustomPurpose] = useState('');
  const [allowOtherDenom, setAllowOtherDenom] = useState(false);
  const [denomination, setDenomination] = useState<Denom>(PURPOSE_OPTIONS[0].defaultDenom);
  const [reason, setReason] = useState('');

  // Per-denomination 4-serial dropdown pools & batch queue
  const [serialPools, setSerialPools] = useState<SerialPools>(EMPTY_POOLS);
  const [loadingPools, setLoadingPools] = useState(false);
  const [selectedSerial, setSelectedSerial] = useState('');
  const [queuedItems, setQueuedItems] = useState<QueuedStampItem[]>([]);
  const [nextVendorSeq, setNextVendorSeq] = useState((vendor.totalIssued || 0) + 1);

  // Step 2 & 3 serial verification states
  const [copiedId, setCopiedId] = useState('');
  const [allCopied, setAllCopied] = useState(false);
  const [verifiedDetails, setVerifiedDetails] = useState(false);
  const [pastedSerials, setPastedSerials] = useState<Record<string, string>>({});
  const [emailOtp, setEmailOtp] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentMsg, setOtpSentMsg] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);

  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState('');
  const [issuedStamps, setIssuedStamps] = useState<StampRecord[]>([]);
  const [activeStamp, setActiveStamp] = useState<StampRecord | null>(null);
  const [showStampPaper, setShowStampPaper] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const fetchAvailableSerials = async (excludeList: string[] = []) => {
    setLoadingPools(true);
    try {
      const qs = excludeList.length
        ? `?exclude=${encodeURIComponent(excludeList.join(','))}`
        : '';
      const res = await apiFetch<{
        serials: SerialPools;
        nextVendorSeq: number;
      }>(`/api/vendor/stamps/available-serials${qs}`);
      const counts: Record<Denom, number> = { 100: 0, 200: 0, 300: 0 };
      for (const item of queuedItems) {
        if (excludeList.includes(item.serialId)) counts[item.amount] += 1;
      }
      setSerialPools({
        100: (Array.isArray(res.serials?.[100]) ? res.serials[100] : []).slice(
          0,
          Math.max(0, 4 - counts[100]),
        ),
        200: (Array.isArray(res.serials?.[200]) ? res.serials[200] : []).slice(
          0,
          Math.max(0, 2 - counts[200]),
        ),
        300: (Array.isArray(res.serials?.[300]) ? res.serials[300] : []).slice(
          0,
          Math.max(0, 1 - counts[300]),
        ),
      });
      if (res.nextVendorSeq) setNextVendorSeq(res.nextVendorSeq);
    } catch (err) {
      console.error('Could not load available serials:', err);
    } finally {
      setLoadingPools(false);
    }
  };

  useEffect(() => {
    void fetchAvailableSerials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [otpCooldown]);

  const queuedCounts = useMemo(() => {
    const counts: Record<Denom, number> = { 100: 0, 200: 0, 300: 0 };
    for (const item of queuedItems) counts[item.amount] += 1;
    return counts;
  }, [queuedItems]);

  const availableForDenom = serialPools[denomination] || [];

  useEffect(() => {
    if (availableForDenom.length === 0) {
      setSelectedSerial('');
      return;
    }
    if (!selectedSerial || !availableForDenom.includes(selectedSerial)) {
      setSelectedSerial(availableForDenom[0]);
    }
  }, [denomination, availableForDenom, selectedSerial]);

  const isFormDirty =
    issuedStamps.length === 0 &&
    (step > 1 ||
      queuedItems.length > 0 ||
      Boolean(
        applicantName.trim() ||
          applicantCnic.trim() ||
          relationName.trim() ||
          applicantContact.trim() ||
          applicantEmail.trim() ||
          address.trim() ||
          reason.trim() ||
          customPurpose.trim() ||
          agentName.trim() ||
          agentCnic.trim() ||
          agentPhone.trim(),
      ));

  useEffect(() => {
    onDirtyChange?.(isFormDirty);
    return () => onDirtyChange?.(false);
  }, [isFormDirty, onDirtyChange]);

  useEffect(() => {
    if (!isFormDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isFormDirty]);

  const handlePurposeChange = (val: string) => {
    setPurposeChoice(val);
    const found = PURPOSE_OPTIONS.find((p) => p.label === val);
    if (found && !allowOtherDenom) {
      setDenomination(found.defaultDenom);
    }
  };

  const handleOthersToggle = (checked: boolean) => {
    setAllowOtherDenom(checked);
    if (!checked) {
      const found = PURPOSE_OPTIONS.find((p) => p.label === purposeChoice);
      if (found) setDenomination(found.defaultDenom);
    }
  };

  const stockForDenom =
    denomination === 100
      ? vendor.stock100
      : denomination === 200
      ? vendor.stock200
      : vendor.stock300;
  const remainingStockForDenom = Math.max(0, stockForDenom - queuedCounts[denomination]);

  const description =
    purposeChoice === '__CUSTOM__' ? customPurpose.trim().toUpperCase() : purposeChoice;

  const validateApplicantDetails = (): string => {
    if (applicantThrough === 'Agent') {
      if (agentName.trim().length < 2) return 'Please enter the Agent full name.';
      if (agentCnic.replace(/\D/g, '').length !== 13) {
        return 'Please enter a valid 13-digit Agent CNIC number.';
      }
      if (agentPhone.replace(/\D/g, '').length < 10) {
        return 'Please enter a valid Agent phone number.';
      }
    }
    if (applicantName.trim().length < 2) return 'Please enter the applicant full name.';
    if (applicantCnic.replace(/\D/g, '').length < 5) return 'Please enter a valid applicant CNIC.';
    if (relationName.trim().length < 2) return 'Please enter the relation name.';
    if (applicantContact.replace(/\D/g, '').length < 10) {
      return 'Please enter a valid mobile phone number registered in the applicant name.';
    }
    const cleanEmail = applicantEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return 'Please enter a valid Email for OTP Verification.';
    }
    if (address.trim().length < 2) return 'Please enter the complete residential address.';
    return '';
  };

  const denomLimit = denomination === 100 ? 4 : denomination === 200 ? 2 : 1;

  const validateCurrentStampItem = (): string => {
    if (queuedItems.length >= MAX_BATCH_SIZE) {
      return `Maximum ${MAX_BATCH_SIZE} stamps can be added in one batch.`;
    }
    if (queuedCounts[denomination] >= denomLimit) {
      return `Maximum ${denomLimit} Rs ${denomination}/- stamp(s) can be added in one batch.`;
    }
    if (remainingStockForDenom < 1) {
      return `Insufficient remaining stock for Rs ${denomination}/- stamp paper.`;
    }
    if (description.length < 3) return 'Please enter a valid stamp purpose.';
    if (reason.trim().length < 2) return 'Please write the reason for issuing this stamp.';
    if (!selectedSerial) {
      return `Please select a serial number from the Rs ${denomination}/- dropdown.`;
    }
    return '';
  };

  // Add selected serial + reason to batch, remove serial from dropdown, and clear Reason
  const handleAddStampToBatch = () => {
    setError('');
    const appErr = validateApplicantDetails();
    if (appErr) {
      setError(appErr);
      return;
    }
    const itemErr = validateCurrentStampItem();
    if (itemErr) {
      setError(itemErr);
      return;
    }
    const newItem: QueuedStampItem = {
      serialId: selectedSerial,
      amount: denomination,
      description,
      reason: reason.trim(),
    };
    const remainingPool = availableForDenom.filter((s) => s !== selectedSerial);
    setQueuedItems((prev) => [...prev, newItem]);
    setSerialPools((prev) => ({
      ...prev,
      [denomination]: remainingPool,
    }));
    setSelectedSerial(remainingPool[0] || '');
    // Clear Reason so vendor can immediately type the next stamp's reason
    setReason('');
  };

  // Remove queued stamp and put its serial back into that denomination's dropdown
  const handleRemoveQueuedItem = (serialId: string) => {
    const found = queuedItems.find((item) => item.serialId === serialId);
    if (!found) return;
    setQueuedItems((prev) => prev.filter((item) => item.serialId !== serialId));
    const limitForAmount = found.amount === 100 ? 4 : found.amount === 200 ? 2 : 1;
    setSerialPools((prev) => ({
      ...prev,
      [found.amount]: [found.serialId, ...(prev[found.amount] || [])].slice(0, limitForAmount),
    }));
    setPastedSerials((prev) => {
      const next = { ...prev };
      delete next[serialId];
      return next;
    });
  };

  // Step 1 -> Step 2: Validate applicant + batch (auto-adds current entry if queue is empty)
  const handleProceedToVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const appErr = validateApplicantDetails();
    if (appErr) {
      setError(appErr);
      return;
    }

    if (queuedItems.length === 0) {
      const itemErr = validateCurrentStampItem();
      if (itemErr) {
        setError(itemErr);
        return;
      }
      const newItem: QueuedStampItem = {
        serialId: selectedSerial,
        amount: denomination,
        description,
        reason: reason.trim(),
      };
      const remainingPool = availableForDenom.filter((s) => s !== selectedSerial);
      setQueuedItems([newItem]);
      setSerialPools((prev) => ({ ...prev, [denomination]: remainingPool }));
      setSelectedSerial(remainingPool[0] || '');
      setReason('');
    }

    setCopiedId('');
    setAllCopied(false);
    setVerifiedDetails(false);
    setPastedSerials({});
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyOneSerial = async (serialId: string) => {
    await navigator.clipboard.writeText(serialId);
    setCopiedId(serialId);
    setTimeout(() => setCopiedId((cur) => (cur === serialId ? '' : cur)), 1800);
  };

  const handleCopyAllSerials = async () => {
    if (queuedItems.length === 0) return;
    await navigator.clipboard.writeText(queuedItems.map((i) => i.serialId).join('\n'));
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 2000);
  };

  // Step 2 -> Step 3
  const handleProceedToPaste = () => {
    setError('');
    if (!verifiedDetails) {
      setError('Please check the verification confirmation box before proceeding.');
      return;
    }
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSendEmailOtp = async () => {
    setError('');
    setOtpSentMsg('');
    const cleanEmail = applicantEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid Email for OTP Verification in Step 1 first.');
      return;
    }
    setOtpSending(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/vendor/stamps/send-otp', {
        method: 'POST',
        body: JSON.stringify({
          amount: queuedItems[0]?.amount || denomination,
          applicantEmail: cleanEmail,
          applicantName,
          applicantCnic,
        }),
      });
      setOtpSentMsg(
        `One 6-digit OTP has been sent to ${cleanEmail} — it will issue all ${queuedItems.length} stamp(s) together.`,
      );
      setOtpCooldown(25);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP to the entered email.');
    } finally {
      setOtpSending(false);
    }
  };

  const allSerialsMatched =
    queuedItems.length > 0 &&
    queuedItems.every(
      (item) => (pastedSerials[item.serialId] || '').trim().toUpperCase() === item.serialId,
    );

  // Step 3 -> Batch Issue ALL queued stamps with ONE Email OTP
  const handleConfirmIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    for (let idx = 0; idx < queuedItems.length; idx++) {
      const item = queuedItems[idx];
      const pasted = (pastedSerials[item.serialId] || '').trim().toUpperCase();
      if (!pasted) {
        setError(`Please paste Serial Number #${idx + 1} to confirm issuance.`);
        return;
      }
      if (pasted !== item.serialId) {
        setError(
          `Serial Number #${idx + 1} does not match ${item.serialId}. Please copy and paste the exact serial.`,
        );
        return;
      }
    }

    if (emailOtpRequired && emailOtp.replace(/\D/g, '').length !== 6) {
      setError('Please click "Send OTP to Email" and enter the 6-digit verification code.');
      return;
    }

    setIssuing(true);
    try {
      const res = await apiFetch<{
        stamps: StampRecord[];
        stamp: StampRecord;
        vendor: VendorProfile;
      }>('/api/vendor/stamps/batch', {
        method: 'POST',
        body: JSON.stringify({
          items: queuedItems.map((item) => ({
            reservedSerial: item.serialId,
            amount: item.amount,
            description: item.description,
            reason: item.reason,
          })),
          emailOtp: emailOtp.trim(),
          applicantThrough,
          agentName: applicantThrough === 'Agent' ? agentName.trim() : '',
          agentCnic: applicantThrough === 'Agent' ? agentCnic.trim() : '',
          agentPhone: applicantThrough === 'Agent' ? agentPhone.trim() : '',
          applicantName,
          applicantCnic,
          relationType,
          relationName,
          applicantContact: applicantContact.trim(),
          applicantEmail: applicantEmail.trim(),
          address,
        }),
      });
      const list = Array.isArray(res.stamps) && res.stamps.length > 0 ? res.stamps : [res.stamp];
      onVendorUpdated(res.vendor);
      setIssuedStamps(list);
      setActiveStamp(list[0]);
      setShowStampPaper(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue stamps.');
    } finally {
      setIssuing(false);
    }
  };

  const handlePrintStamp = () => {
    if (!activeStamp) return;
    const prevTitle = document.title;
    document.title = `e-Stamping_${activeStamp.id}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleDownloadPdf = async (target?: StampRecord) => {
    const chosen = target || activeStamp;
    if (!chosen || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadStampPdf(chosen, stampTemplate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const resetForNext = () => {
    setIssuedStamps([]);
    setActiveStamp(null);
    setShowStampPaper(false);
    setStep(1);
    setQueuedItems([]);
    setPastedSerials({});
    setEmailOtp('');
    setOtpSentMsg('');
    setCopiedId('');
    setAllCopied(false);
    setVerifiedDetails(false);
    setError('');
    setApplicantThrough('Self');
    setAgentName('');
    setAgentCnic('');
    setAgentPhone('');
    setApplicantName('');
    setApplicantCnic('');
    setRelationName('');
    setApplicantContact('');
    setApplicantEmail('');
    setAddress('');
    setReason('');
    void fetchAvailableSerials();
  };

  const totalBatchAmount = queuedItems.reduce((sum, item) => sum + item.amount, 0);

  if (issuedStamps.length > 0 && activeStamp && !showStampPaper) {
    return (
      <StampIssuedSummaryView
        stamp={activeStamp}
        stamps={issuedStamps}
        onPrintApplication={(selected) => {
          setActiveStamp(selected);
          setShowStampPaper(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onDownloadPdf={(selected) => void handleDownloadPdf(selected)}
        onGenerateAnother={resetForNext}
      />
    );
  }

  if (issuedStamps.length > 0 && activeStamp && showStampPaper) {
    return (
      <div className="max-w-[700px] mx-auto space-y-3">
        <div className="no-print bg-white border border-[#ddd] rounded p-3.5 flex flex-col gap-2.5">
          <div>
            <p className="text-sm font-bold text-[#1a7a3a]">
              {issuedStamps.length > 1
                ? `${issuedStamps.length} E-Stamps Generated Successfully`
                : 'E-Stamp Generated Successfully'}
            </p>
            <p className="text-xs text-neutral-700 font-mono tabular-nums mt-0.5">
              ID: {activeStamp.id} · Rs {activeStamp.amount}/- · Issued:{' '}
              {activeStamp.issueDateDisplay}
            </p>
          </div>
          {issuedStamps.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-neutral-200">
              {issuedStamps.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStamp(st)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-bold rounded border cursor-pointer ${
                    activeStamp.id === st.id
                      ? 'bg-[#1a7a3a] text-white border-[#145c2c]'
                      : 'bg-neutral-50 text-neutral-700 border-neutral-300 hover:bg-neutral-100'
                  }`}
                >
                  #{idx + 1} · Rs {st.amount}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowStampPaper(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-800 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Summary
            </button>
            <button
              type="button"
              onClick={resetForNext}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-800 bg-white border border-[#ccc] rounded hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              Generate Another
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf(activeStamp)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={handlePrintStamp}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </button>
          </div>
        </div>
        <StampDocument stamp={activeStamp} template={stampTemplate} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-center text-[21px] sm:text-[23px] font-bold text-[#1a1f1c]">
        Challan &amp; E-Stamp Issuance
      </h1>

      {/* Authentic Government Form Stepper Ribbon */}
      <div className="space-y-2 pt-1 pb-1">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { num: 1, label: 'Basic Details' },
            { num: 2, label: 'Verify Serials' },
            { num: 3, label: 'OTP & Issue' },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <div key={item.num} className="flex flex-col items-center">
                <span
                  className={`font-sans text-[11px] sm:text-[12px] px-2.5 py-1 rounded-[3px] border mb-1.5 ${
                    active
                      ? 'bg-white border-[#cfd6d1] font-bold text-[#141b17] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                      : done
                      ? 'bg-[#f4f8f5] border-[#d3e2d7] font-normal text-[#15803d]'
                      : 'bg-transparent border-transparent font-normal text-[#6b756f]'
                  }`}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="relative flex items-center h-3 bg-[#d9e7dc] rounded-[2px]">
          <div
            className="absolute left-0 top-0 bottom-0 bg-[#15803d]/35 transition-all duration-300"
            style={{ width: step === 1 ? '16.6%' : step === 2 ? '50%' : '100%' }}
          />
          <div className="relative z-10 w-full grid grid-cols-3">
            {[1, 2, 3].map((num) => {
              const active = step === num;
              const done = step > num;
              return (
                <div key={num} className="flex justify-center">
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] font-bold ${
                      done
                        ? 'bg-[#15803d] border-[#15803d] text-white'
                        : active
                        ? 'bg-white border-[#15803d] text-[#15803d]'
                        : 'bg-white border-[#b7c7bc] text-[#7a877e]'
                    }`}
                  >
                    {done ? '✓' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Issuance Card */}
      <div className="portal-form-section p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e5e8e5] text-xs">
          <span className="font-sans font-normal text-[#4b5650]">
            {step === 1 && 'Step 1 of 3 — Enter details, select serials & add stamps (up to 4).'}
            {step === 2 && `Step 2 of 3 — Verify & copy ${queuedItems.length} stamp serial(s).`}
            {step === 3 &&
              `Step 3 of 3 — Paste serials, enter Email OTP & issue all (${queuedItems.length}).`}
          </span>
          <span className="font-sans font-normal text-[#5b655f]">
            Private Vendor ID: <strong className="font-bold text-[#141b17]">{vendor.vendorCode}</strong>
          </span>
        </div>

        {step === 1 && (
          <form onSubmit={handleProceedToVerify} className="space-y-5">
            {/* Applicant Through */}
            <div className="space-y-3">
              <p className="text-xs font-bold text-neutral-800">Applicant Through</p>
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="thru"
                    checked={applicantThrough === 'Self'}
                    onChange={() => setApplicantThrough('Self')}
                  />
                  <span>Self</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="thru"
                    checked={applicantThrough === 'Agent'}
                    onChange={() => setApplicantThrough('Agent')}
                  />
                  <span>Agent</span>
                </label>
              </div>

              {applicantThrough === 'Agent' && (
                <div className="bg-[#f7faf7] border border-[#d4e2d4] rounded p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1">
                      Agent Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      placeholder="Enter agent full name"
                      className="w-full px-3 py-2 text-sm uppercase bg-white border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1">
                      Agent CNIC *
                    </label>
                    <input
                      type="text"
                      required
                      value={agentCnic}
                      onChange={(e) => setAgentCnic(formatCnicInput(e.target.value))}
                      placeholder="00000-*******-0"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1">
                      Agent Phone Number *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={11}
                      required
                      value={agentPhone}
                      onChange={(e) =>
                        setAgentPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                      }
                      placeholder="03001234567"
                      className="w-full px-3 py-2 text-sm font-sans tabular-nums bg-white border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Applicant Information */}
            <div className="space-y-3 pt-2 border-t border-neutral-200">
              <p className="text-xs font-bold text-neutral-800">Applicant Information</p>

              <div className="bg-[#f7faf7] border border-[#d4e2d4] rounded px-3.5 py-2.5 text-xs text-neutral-800 leading-relaxed">
                <strong>Important Notice:</strong> The mobile phone number entered below{' '}
                <strong>must be registered in the applicant&apos;s own name</strong> and linked to
                their CNIC. An E-Stamp cannot be issued without a valid contact number.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Applicant Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="Enter applicant full name"
                    className="w-full px-3 py-2 text-sm uppercase border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Applicant CNIC *
                  </label>
                  <input
                    type="text"
                    required
                    value={applicantCnic}
                    onChange={(e) => setApplicantCnic(formatCnicInput(e.target.value))}
                    placeholder="00000-*******-0"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Select Relation *
                  </label>
                  <select
                    value={relationType}
                    onChange={(e) =>
                      setRelationType(
                        e.target.value as
                          | 'S/O'
                          | 'D/O'
                          | 'W/O'
                          | 'F/O'
                          | 'Guardian'
                          | 'Representative From',
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
                  >
                    <option value="S/O">S/O</option>
                    <option value="D/O">D/O</option>
                    <option value="W/O">W/O</option>
                    <option value="F/O">F/O</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Representative From">Representative From (Company / Org)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    {relationType === 'Representative From'
                      ? 'Company / Organization Name *'
                      : 'Relation Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={relationName}
                    onChange={(e) => setRelationName(e.target.value)}
                    placeholder={
                      relationType === 'Representative From'
                        ? 'Enter company / organization name'
                        : 'Enter father / guardian name'
                    }
                    className="w-full px-3 py-2 text-sm uppercase border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Contact Number (Registered in Applicant&apos;s Name) *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    required
                    value={applicantContact}
                    onChange={(e) =>
                      setApplicantContact(e.target.value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="03001234567"
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Email for OTP Verification *
                  </label>
                  <input
                    type="email"
                    required
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="applicant@email.com"
                    className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1">
                    One 6-digit OTP code verifies all added stamps in this batch.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Address *
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Enter complete residential address"
                  className="w-full px-3 py-2 text-sm uppercase border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
            </div>

            {/* Stamp Details */}
            <div className="space-y-3 pt-3 border-t border-neutral-200">
              <p className="text-xs font-bold text-neutral-800">Stamp Details</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Purpose — Select Purpose *
                  </label>
                  <select
                    value={purposeChoice}
                    onChange={(e) => handlePurposeChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
                  >
                    {PURPOSE_OPTIONS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label} (Rs {p.defaultDenom})
                      </option>
                    ))}
                    <option value="__CUSTOM__">Custom Purpose...</option>
                  </select>

                  {purposeChoice === '__CUSTOM__' && (
                    <input
                      type="text"
                      required={queuedItems.length === 0}
                      value={customPurpose}
                      onChange={(e) => setCustomPurpose(e.target.value)}
                      placeholder="Enter custom stamp purpose / description"
                      className="mt-2 w-full px-3 py-2 text-sm uppercase border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  )}

                  <label className="inline-flex items-center gap-2 mt-2 text-xs font-semibold text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowOtherDenom}
                      onChange={(e) => handleOthersToggle(e.target.checked)}
                    />
                    <span>Others (Manually select Rs 100 / 200 / 300 denomination)</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Denomination (PKR)
                  </label>
                  <select
                    disabled={!allowOtherDenom && purposeChoice !== '__CUSTOM__'}
                    value={denomination}
                    onChange={(e) => setDenomination(Number(e.target.value) as Denom)}
                    className={`w-full px-3 py-2 text-sm font-mono font-bold border border-[#ccc] rounded ${
                      !allowOtherDenom && purposeChoice !== '__CUSTOM__'
                        ? 'bg-neutral-100 text-neutral-800'
                        : 'bg-white text-neutral-900'
                    }`}
                  >
                    {ALLOWED_DENOMINATIONS.map((d) => {
                      const rem =
                        (d === 100
                          ? vendor.stock100
                          : d === 200
                          ? vendor.stock200
                          : vendor.stock300) - queuedCounts[d];
                      return (
                        <option key={d} value={d}>
                          Rs {d}/- ({Math.max(0, rem)} remaining)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Reason {queuedItems.length === 0 ? '*' : '(Enter for next stamp)'}
                  </label>
                  <textarea
                    required={queuedItems.length === 0}
                    rows={3}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Write the reason (e.g. in favour of...) — clears automatically after clicking Add"
                    className="w-full px-3 py-2.5 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a] resize-y min-h-[82px]"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1 text-right tabular-nums">
                    {reason.length}/500 characters
                  </p>
                </div>

                {/* Denomination-Specific 4-Serial Dropdown + Add Stamp Button */}
                <div className="bg-[#f4fbf6] border-2 border-[#1a7a3a]/40 rounded-md p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#145c2c]">
                        Select Stamp Serial Number — Rs {denomination}/- (
                        {availableForDenom.length} left in dropdown)
                      </p>
                      <p className="text-[11px] text-neutral-600 mt-0.5">
                        Available serials per denomination: <strong>Rs 100 (4)</strong>,{' '}
                        <strong>Rs 200 (2)</strong>, <strong>Rs 300 (1)</strong>. Add up to{' '}
                        {MAX_BATCH_SIZE} stamps together with <strong>1 OTP</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loadingPools}
                      onClick={() =>
                        void fetchAvailableSerials(queuedItems.map((q) => q.serialId))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${loadingPools ? 'animate-spin' : ''}`}
                      />
                      Refresh
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <select
                      value={selectedSerial}
                      disabled={loadingPools || availableForDenom.length === 0}
                      onChange={(e) => setSelectedSerial(e.target.value)}
                      className="flex-1 px-3 py-2.5 text-sm font-mono font-bold bg-white border border-[#1a7a3a] rounded focus:outline-none disabled:bg-neutral-100 disabled:border-neutral-300"
                    >
                      {availableForDenom.length === 0 ? (
                        <option value="">
                          {remainingStockForDenom < 1
                            ? `No Rs ${denomination}/- stamps left in stock`
                            : `All ${denomLimit} Rs ${denomination}/- serial(s) already added`}
                        </option>
                      ) : (
                        availableForDenom.map((serial, idx) => (
                          <option key={serial} value={serial}>
                            #{idx + 1} — {serial} (Rs {denomination}/-)
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={
                        queuedItems.length >= MAX_BATCH_SIZE ||
                        availableForDenom.length === 0 ||
                        !selectedSerial
                      }
                      onClick={handleAddStampToBatch}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Add Stamp ({queuedItems.length}/{MAX_BATCH_SIZE})
                    </button>
                  </div>

                  {queuedItems.length > 0 && (
                    <div className="bg-white border border-[#cde3cd] rounded overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#eef7f0] border-b border-[#cde3cd] text-[#145c2c]">
                            <th className="py-2 px-3 font-bold w-10">#</th>
                            <th className="py-2 px-3 font-bold">Serial Number</th>
                            <th className="py-2 px-3 font-bold">Rs</th>
                            <th className="py-2 px-3 font-bold">Reason</th>
                            <th className="py-2 px-3 font-bold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200">
                          {queuedItems.map((item, idx) => (
                            <tr key={item.serialId} className="align-top">
                              <td className="py-2 px-3 font-mono font-bold">{idx + 1}</td>
                              <td className="py-2 px-3 font-mono font-bold text-[#1a7a3a] whitespace-nowrap">
                                {item.serialId}
                              </td>
                              <td className="py-2 px-3 font-mono font-bold tabular-nums">
                                {item.amount}
                              </td>
                              <td className="py-2 px-3 text-neutral-800 max-w-[220px] break-words">
                                {item.reason}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyOneSerial(item.serialId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                                >
                                  {copiedId === item.serialId ? (
                                    <Check className="w-3 h-3 text-[#1a7a3a]" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  {copiedId === item.serialId ? 'Copied' : 'Copy'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveQueuedItem(item.serialId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-[#f7faf7] border border-[#d4e2d4] rounded p-3 text-xs text-neutral-800 flex flex-col justify-center">
                  <p className="font-bold text-neutral-900">
                    Vendor Information Printed on Stamp:{' '}
                    <span className="font-normal text-[11px] text-neutral-600">
                      (You should not use this stamp paper in legal issues; it is for personal
                      agreements.)
                    </span>
                  </p>
                  <p className="mt-0.5">
                    {vendor.name} | {vendor.vendorCode} | {vendor.officeLocation}
                  </p>
                </div>
              </div>
            </div>

            {error && <p className="text-xs text-red-700 font-bold">{error}</p>}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] transition-colors cursor-pointer"
              >
                {queuedItems.length > 0
                  ? `NEXT: Verify & Copy ${queuedItems.length} Serial(s) (Rs ${totalBatchAmount}/-)`
                  : 'NEXT: Verify & Copy Serial'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="bg-[#f7faf7] border border-[#b7d9bf] rounded p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-bold text-[#222]">
                      Step 2: Verification &amp; Selected Stamp Serial Numbers (
                      {queuedItems.length})
                    </h2>
                    <p className="text-xs text-neutral-700 mt-0.5">
                      Copy your selected serial number(s) below, check the confirmation box, and
                      click <strong>NEXT</strong> to paste them with <strong>1 Email OTP</strong>.
                    </p>
                  </div>
                </div>
                {queuedItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleCopyAllSerials()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                  >
                    {allCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {allCopied ? 'All Serials Copied!' : 'Copy All Serials'}
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {queuedItems.map((item, idx) => (
                  <div
                    key={item.serialId}
                    className="bg-white border-2 border-[#1a7a3a] rounded p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[10.5px] font-bold uppercase tracking-wider text-neutral-500">
                        Stamp #{idx + 1} · Rs {item.amount}/- · Register Serial #
                        {String(nextVendorSeq + idx).padStart(4, '0')}
                      </p>
                      <p className="text-base sm:text-lg font-mono font-black text-[#1a7a3a] tracking-wide select-all mt-0.5">
                        {item.serialId}
                      </p>
                      <p className="text-[11px] text-neutral-600 mt-0.5">
                        <strong>Reason:</strong> {item.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyOneSerial(item.serialId)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer shrink-0"
                    >
                      {copiedId === item.serialId ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      {copiedId === item.serialId ? 'Copied!' : 'Copy Serial'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Verification Summary Table */}
            <div className="border border-[#ddd] rounded overflow-hidden">
              <div className="bg-[#1a7a3a] text-white px-4 py-2 text-xs font-bold">
                Applicant Summary (Shared Across {queuedItems.length} Stamp
                {queuedItems.length === 1 ? '' : 's'})
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-neutral-200">
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600 w-48">Total Amount</td>
                    <td className="py-2 px-4 font-bold text-neutral-900">
                      Rs {totalBatchAmount.toLocaleString()}/- ({queuedItems.length} stamp
                      {queuedItems.length === 1 ? '' : 's'})
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Applicant Name</td>
                    <td className="py-2 px-4 uppercase font-bold">
                      {applicantName} [{applicantCnic}]
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">{relationType}</td>
                    <td className="py-2 px-4 uppercase">{relationName}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Mobile Number</td>
                    <td className="py-2 px-4 font-mono">{applicantContact}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">OTP Email</td>
                    <td className="py-2 px-4 font-mono">{applicantEmail}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Applicant Through</td>
                    <td className="py-2 px-4">
                      {applicantThrough === 'Self'
                        ? 'Self'
                        : `Agent: ${agentName.toUpperCase()} [${agentCnic}] (${agentPhone})`}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Address</td>
                    <td className="py-2 px-4 uppercase">{address}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-neutral-50 border border-[#ccc] rounded text-xs text-neutral-900 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedDetails}
                onChange={(e) => setVerifiedDetails(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Verification Confirmed:</strong> I have checked the applicant&apos;s CNIC,
                registered mobile number, reasons, denominations, and copied all{' '}
                {queuedItems.length} Stamp Serial Number(s).
              </span>
            </label>

            {error && <p className="text-xs text-red-700 font-bold">{error}</p>}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back &amp; Edit / Add More
              </button>
              <button
                type="button"
                onClick={handleProceedToPaste}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                NEXT: Paste Serials &amp; Verify OTP
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <form onSubmit={handleConfirmIssue} className="space-y-5">
            <div className="bg-[#f7faf7] border border-[#b7d9bf] rounded p-5 space-y-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#222]">
                    Step 3: Paste Serial Number(s) &amp; Issue Together
                  </h2>
                  <p className="text-xs text-neutral-700 mt-0.5">
                    Paste each copied Stamp Serial Number below. Only{' '}
                    <strong>one 6-digit Email OTP</strong> is required to issue all{' '}
                    <strong>{queuedItems.length}</strong> stamp(s) together.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {queuedItems.map((item, idx) => {
                  const val = pastedSerials[item.serialId] || '';
                  const matched = val.trim().toUpperCase() === item.serialId;
                  return (
                    <div key={item.serialId}>
                      <label className="block text-xs font-bold text-neutral-800 mb-1">
                        Stamp #{idx + 1} (Rs {item.amount}/- — {item.reason.slice(0, 40)}
                        {item.reason.length > 40 ? '...' : ''}) *
                      </label>
                      <input
                        type="text"
                        required
                        autoFocus={idx === 0}
                        value={val}
                        onChange={(e) =>
                          setPastedSerials((prev) => ({
                            ...prev,
                            [item.serialId]: e.target.value,
                          }))
                        }
                        placeholder={`Paste serial #${idx + 1} here (PB-...)`}
                        className={`w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-white border-2 rounded focus:outline-none ${
                          matched ? 'border-[#1a7a3a]' : 'border-neutral-300 focus:border-[#1a7a3a]'
                        }`}
                      />
                    </div>
                  );
                })}
                <p className="text-[11px] text-neutral-600">
                  Need to copy a serial again? Click <strong>← Back to Serials</strong> below.
                </p>
              </div>

              {emailOtpRequired && (
                <div className="mt-4 pt-4 border-t border-[#cde3cd] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Mail className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-neutral-900">
                          Single Email OTP Verification * (Covers all {queuedItems.length} stamp
                          {queuedItems.length === 1 ? '' : 's'})
                        </p>
                        <p className="text-[11px] text-neutral-600">
                          6-digit verification code will be sent to:{' '}
                          <strong className="font-mono">
                            {applicantEmail.trim() || 'Not entered'}
                          </strong>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={otpSending || otpCooldown > 0}
                      onClick={() => void handleSendEmailOtp()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {otpSending
                        ? 'Sending OTP...'
                        : otpCooldown > 0
                        ? `Resend in ${otpCooldown}s`
                        : 'Send 6-Digit OTP to Email'}
                    </button>
                  </div>

                  {otpSentMsg && (
                    <p className="text-xs font-semibold text-[#1a7a3a] bg-white border border-[#b7d9bf] rounded px-3 py-2">
                      {otpSentMsg}
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">
                      Enter 6-Digit Email OTP Code *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      inputMode="numeric"
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP code"
                      className="w-full sm:w-72 px-3.5 py-2.5 text-base font-mono tracking-[0.35em] bg-white border border-[#1a7a3a] rounded focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {error && <p className="text-xs text-red-700 font-bold">{error}</p>}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(2);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Serials
              </button>

              <button
                type="submit"
                disabled={
                  issuing ||
                  !allSerialsMatched ||
                  (emailOtpRequired && emailOtp.replace(/\D/g, '').length !== 6)
                }
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                {issuing
                  ? 'Issuing Stamps...'
                  : `Confirm & Issue ${queuedItems.length} E-Stamp${
                      queuedItems.length === 1 ? '' : 's'
                    } (Rs ${totalBatchAmount}/-)`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
