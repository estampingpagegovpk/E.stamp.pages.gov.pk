import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mail,
  Printer,
  Send,
  ShieldCheck,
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
  const [denomination, setDenomination] = useState<100 | 200 | 300>(PURPOSE_OPTIONS[0].defaultDenom);
  const [reason, setReason] = useState('');

  // Step 2 & 3 serial verification states
  const [allocating, setAllocating] = useState(false);
  const [allocatedSerial, setAllocatedSerial] = useState('');
  const [nextVendorSeq, setNextVendorSeq] = useState((vendor.totalIssued || 0) + 1);
  const [serialCopied, setSerialCopied] = useState(false);
  const [verifiedDetails, setVerifiedDetails] = useState(false);
  const [pastedSerial, setPastedSerial] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentMsg, setOtpSentMsg] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);

  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState('');
  const [issuedStamp, setIssuedStamp] = useState<StampRecord | null>(null);
  const [showStampPaper, setShowStampPaper] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [otpCooldown]);

  const isFormDirty =
    !issuedStamp &&
    (step > 1 ||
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
          agentPhone.trim() ||
          allocatedSerial,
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

  const description =
    purposeChoice === '__CUSTOM__' ? customPurpose.trim().toUpperCase() : purposeChoice;

  // Step 1 -> Step 2: Validate details & request a unique serial from server
  const handleProceedToVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (stockForDenom < 1) {
      setError(
        `Insufficient stock for Rs ${denomination}/- stamp paper.`,
      );
      return;
    }

    if (applicantThrough === 'Agent') {
      if (agentName.trim().length < 2) {
        setError('Please enter the Agent full name.');
        return;
      }
      if (agentCnic.replace(/\D/g, '').length !== 13) {
        setError('Please enter a valid 13-digit Agent CNIC number.');
        return;
      }
      if (agentPhone.replace(/\D/g, '').length < 10) {
        setError('Please enter a valid Agent phone number.');
        return;
      }
    }

    if (applicantContact.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid mobile phone number registered in the applicant name.');
      return;
    }

    const cleanEmail = applicantEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid Email for OTP Verification.');
      return;
    }

    if (description.length < 3) {
      setError('Please enter a valid stamp purpose.');
      return;
    }

    if (reason.trim().length < 2) {
      setError('Please write the reason for issuing this stamp.');
      return;
    }

    setAllocating(true);
    try {
      const res = await apiFetch<{
        serialId: string;
        nextVendorSeq: number;
        totalIssued: number;
      }>('/api/vendor/stamps/allocate-serial', {
        method: 'POST',
        body: JSON.stringify({ amount: denomination }),
      });
      setAllocatedSerial(res.serialId);
      setNextVendorSeq(res.nextVendorSeq);
      setSerialCopied(false);
      setVerifiedDetails(false);
      setPastedSerial('');
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to allocate serial number.');
    } finally {
      setAllocating(false);
    }
  };

  // Manual user copy of Serial Number in Step 2 (never auto-copied)
  const handleManualCopySerial = async () => {
    if (!allocatedSerial) return;
    await navigator.clipboard.writeText(allocatedSerial);
    setSerialCopied(true);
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
          amount: denomination,
          applicantEmail: cleanEmail,
          applicantName,
          applicantCnic,
        }),
      });
      setOtpSentMsg('6-digit OTP has been sent to the entered email address.');
      setOtpCooldown(25);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP to the entered email.');
    } finally {
      setOtpSending(false);
    }
  };

  // Step 3 -> Issue Stamp after pasted serial matches allocatedSerial (+ Email OTP when enabled)
  const handleConfirmIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanPasted = pastedSerial.trim().toUpperCase();
    if (!cleanPasted) {
      setError('Please paste the copied Stamp Serial Number to confirm issuance.');
      return;
    }
    if (cleanPasted !== allocatedSerial) {
      setError(
        'The pasted Serial Number does not match the allocated serial from Step 2. Please go back, copy the exact serial, and paste it here.',
      );
      return;
    }

    if (emailOtpRequired && emailOtp.replace(/\D/g, '').length !== 6) {
      setError('Please click "Send OTP to Email" and enter the 6-digit verification code.');
      return;
    }

    setIssuing(true);
    try {
      const res = await apiFetch<{ stamp: StampRecord; vendor: VendorProfile }>(
        '/api/vendor/stamps',
        {
          method: 'POST',
          body: JSON.stringify({
            reservedSerial: allocatedSerial,
            emailOtp: emailOtp.trim(),
            amount: denomination,
            description,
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
            reason: reason.trim(),
          }),
        },
      );
      onVendorUpdated(res.vendor);
      setIssuedStamp(res.stamp);
      setShowStampPaper(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue stamp.');
    } finally {
      setIssuing(false);
    }
  };

  const handlePrintStamp = () => {
    if (!issuedStamp) return;
    const prevTitle = document.title;
    document.title = `e-Stamping_${issuedStamp.id}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleDownloadPdf = async () => {
    if (!issuedStamp || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadStampPdf(issuedStamp, stampTemplate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const resetForNext = () => {
    setIssuedStamp(null);
    setShowStampPaper(false);
    setStep(1);
    setAllocatedSerial('');
    setPastedSerial('');
    setEmailOtp('');
    setOtpSentMsg('');
    setSerialCopied(false);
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
  };

  if (issuedStamp && !showStampPaper) {
    return (
      <StampIssuedSummaryView
        stamp={issuedStamp}
        onPrintApplication={(selected) => {
          setIssuedStamp(selected);
          setShowStampPaper(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onGenerateAnother={resetForNext}
      />
    );
  }

  if (issuedStamp && showStampPaper) {
    return (
      <div className="max-w-[700px] mx-auto space-y-3">
        <div className="no-print bg-white border border-[#ddd] rounded p-3.5 flex flex-col gap-2.5">
          <div>
            <p className="text-sm font-bold text-[#1a7a3a]">
              E-Stamp Generated Successfully
            </p>
            <p className="text-xs text-neutral-700 font-mono tabular-nums mt-0.5">
              ID: {issuedStamp.id} · Rs {issuedStamp.amount}/- · Issued: {issuedStamp.issueDateDisplay}
            </p>
          </div>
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
              onClick={() => void handleDownloadPdf()}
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
        <StampDocument stamp={issuedStamp} template={stampTemplate} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-center text-[22px] font-bold text-[#222]">Generate E-Stamp</h1>

      {/* Main Issuance Card with Progress Bar */}
      <div className="bg-white border border-[#ddd] rounded p-5 sm:p-6 space-y-5">
        {/* Progress Indicator */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#222] mb-2">
            <span>
              {step === 1 && 'Step 1 of 3 — Basic & Applicant Details'}
              {step === 2 && 'Step 2 of 3 — Verification & Copy Stamp Serial'}
              {step === 3 && 'Step 3 of 3 — Paste Serial Number & Issue Stamp'}
            </span>
            <span className="font-mono text-neutral-600">
              Private Vendor ID: <strong className="text-neutral-900">{vendor.vendorCode}</strong>
            </span>
          </div>
          <div className="w-full h-4 bg-[#e5ece5] rounded-full overflow-hidden border border-[#d0dcd0]">
            <div
              className="h-full bg-[#1a7a3a] transition-all duration-300"
              style={{ width: step === 1 ? '33.3%' : step === 2 ? '66.6%' : '100%' }}
            />
          </div>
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
                      required
                      value={agentPhone}
                      onChange={(e) => setAgentPhone(e.target.value)}
                      placeholder="03**-*******"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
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
                    required
                    value={applicantContact}
                    onChange={(e) => setApplicantContact(e.target.value)}
                    placeholder="03**-*******"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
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
                    The 6-digit OTP verification code will be sent to this email address.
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
                      required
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
                    onChange={(e) => setDenomination(Number(e.target.value) as 100 | 200 | 300)}
                    className={`w-full px-3 py-2 text-sm font-mono font-bold border border-[#ccc] rounded ${
                      !allowOtherDenom && purposeChoice !== '__CUSTOM__'
                        ? 'bg-neutral-100 text-neutral-800'
                        : 'bg-white text-neutral-900'
                    }`}
                  >
                    {ALLOWED_DENOMINATIONS.map((d) => (
                      <option key={d} value={d}>
                        Rs {d}/-
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Reason *
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Write the complete reason for issuing this stamp paper..."
                    className="w-full px-3 py-2.5 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a] resize-y min-h-[100px]"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1 text-right tabular-nums">
                    {reason.length}/500 characters
                  </p>
                </div>

                <div className="bg-[#f7faf7] border border-[#d4e2d4] rounded p-3 text-xs text-neutral-800 flex flex-col justify-center">
                  <p className="font-bold text-neutral-900">
                    Vendor Information Printed on Stamp:{' '}
                    <span className="font-normal text-[11px] text-neutral-600">
                      (You should not use this stamp paper in legal issues; it is for personal agreements.)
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
                disabled={allocating}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {allocating ? 'Generating Serial...' : 'NEXT: Verify & Generate Serial'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="bg-[#f7faf7] border border-[#b7d9bf] rounded p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#222]">
                    Step 2: Verification &amp; Allocated Stamp Serial Number
                  </h2>
                  <p className="text-xs text-neutral-700 mt-0.5">
                    Review all citizen details below. Copy the generated Stamp Serial Number, check
                    the verification box, and click <strong>NEXT</strong> to paste and confirm.
                  </p>
                </div>
              </div>

              {/* Allocated Serial Box (Manual Copy Only) */}
              <div className="bg-white border-2 border-[#1a7a3a] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                    Allocated Stamp Serial Number (Copy This Serial)
                  </p>
                  <p className="text-lg sm:text-xl font-mono font-black text-[#1a7a3a] tracking-wide select-all mt-0.5">
                    {allocatedSerial}
                  </p>
                  <p className="text-[11px] text-neutral-600 font-mono mt-0.5 tabular-nums">
                    Register Serial: #{String(nextVendorSeq).padStart(4, '0')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualCopySerial}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer shrink-0"
                >
                  {serialCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {serialCopied ? 'Serial Copied!' : 'Copy Serial Number'}
                </button>
              </div>
            </div>

            {/* Verification Summary Table */}
            <div className="border border-[#ddd] rounded overflow-hidden">
              <div className="bg-[#1a7a3a] text-white px-4 py-2 text-xs font-bold">
                Pre-Issuance Verification Summary
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-neutral-200">
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600 w-48">Denomination</td>
                    <td className="py-2 px-4 font-bold text-neutral-900">Rs {denomination}/-</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Applicant Name</td>
                    <td className="py-2 px-4 uppercase font-bold">{applicantName} [{applicantCnic}]</td>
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
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Purpose</td>
                    <td className="py-2 px-4">{description}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-bold text-neutral-600">Reason</td>
                    <td className="py-2 px-4">{reason}</td>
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
                registered mobile number, denomination, and copied the Stamp Serial Number (
                <span className="font-mono font-bold">{allocatedSerial}</span>).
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
                Back &amp; Edit Details
              </button>
              <button
                type="button"
                onClick={handleProceedToPaste}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                NEXT: Paste Serial &amp; Unlock Stamp
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <form onSubmit={handleConfirmIssue} className="space-y-5">
            <div className="bg-[#f7faf7] border border-[#b7d9bf] rounded p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#222]">
                    Step 3: Paste Serial Number to Issue Stamp
                  </h2>
                  <p className="text-xs text-neutral-700 mt-0.5">
                    Paste the Stamp Serial Number you copied in the previous step into the box below.
                    Once verified, your E-Stamp will be issued and recorded as Register Serial{' '}
                    <strong className="font-mono">#{String(nextVendorSeq).padStart(4, '0')}</strong>.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1.5">
                  Paste Copied Stamp Serial Number *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={pastedSerial}
                  onChange={(e) => setPastedSerial(e.target.value)}
                  placeholder="Paste serial number here (e.g. PB-MLT-...)"
                  className="w-full px-3.5 py-3 text-base font-mono uppercase bg-white border-2 border-[#1a7a3a] rounded focus:outline-none"
                />
                <p className="text-[11px] text-neutral-600 mt-1.5">
                  Need to copy it again? Click <strong>← Back to Serial</strong> below.
                </p>
              </div>

              {emailOtpRequired && (
                <div className="mt-4 pt-4 border-t border-[#cde3cd] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Mail className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-neutral-900">
                          Email OTP Verification *
                        </p>
                        <p className="text-[11px] text-neutral-600">
                          6-digit verification code will be sent to the email entered in this form:{' '}
                          <strong className="font-mono">{applicantEmail.trim() || 'Not entered'}</strong>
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
                Back to Serial
              </button>

              <button
                type="submit"
                disabled={
                  issuing ||
                  !pastedSerial.trim() ||
                  (emailOtpRequired && emailOtp.replace(/\D/g, '').length !== 6)
                }
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                {issuing ? 'Issuing Stamp...' : `Confirm & Issue E-Stamp (Rs ${denomination}/-)`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
