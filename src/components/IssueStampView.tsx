import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Mail,
  Printer,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  ALLOWED_DENOMINATIONS,
  formatCnicInput,
  PURPOSE_OPTIONS,
  StampRecord,
  VendorProfile,
} from '../types';
import { StampDocument } from './StampDocument';

interface IssueStampViewProps {
  vendor: VendorProfile;
  emailOtpRequired?: boolean;
  onVendorUpdated: (v: VendorProfile) => void;
  onGoToChallan: () => void;
}

type IssueStep = 1 | 2 | 3;

function buildNumberedStampHtml(stamp: StampRecord, totalIssuedToDate: number): string {
  const sr = String(stamp.serialNo || 0).padStart(4, '0');
  const verifyUrl = `${window.location.origin}/zameen.gov/${encodeURIComponent(stamp.id)}`;
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>E-Stamp_Sr-${sr}_${esc(stamp.id)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 32px; line-height: 1.5; }
  .sheet { max-width: 760px; margin: 0 auto; border: 1px solid #333; padding: 28px; }
  .title { text-align: center; font-size: 24px; font-weight: 800; letter-spacing: 0.5px; margin-bottom: 18px; }
  .meta-top { display: flex; justify-content: space-between; border-bottom: 1px solid #ccc; padding-bottom: 10px; margin-bottom: 16px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { padding: 6px 4px; vertical-align: top; }
  td.label { width: 190px; font-weight: 700; color: #333; }
  .foot { margin-top: 20px; border-top: 1px solid #ccc; padding-top: 10px; font-size: 12px; color: #444; }
  @media print { body { margin: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="title">E-STAMP</div>
    <div class="meta-top">
      <div><strong>Register Serial:</strong> #${sr} (Total Issued: ${totalIssuedToDate})</div>
      <div><strong>ID:</strong> ${esc(stamp.id)}</div>
    </div>
    <table>
      <tr><td class="label">Type :</td><td>${esc(stamp.type)}</td></tr>
      <tr><td class="label">Amount :</td><td><strong>Rs ${stamp.amount}/-</strong> (${esc(stamp.amountInWords)})</td></tr>
      <tr><td class="label">Description :</td><td>${esc(stamp.description)}</td></tr>
      <tr><td class="label">Applicant :</td><td>${esc(stamp.applicantName)} [${esc(stamp.applicantCnic)}]</td></tr>
      <tr><td class="label">${esc(stamp.relationType)} :</td><td>${esc(stamp.relationName)}</td></tr>
      <tr><td class="label">Contact Number :</td><td>${esc(stamp.applicantContact)}</td></tr>
      <tr><td class="label">Agent :</td><td>${esc(stamp.agent)}</td></tr>
      <tr><td class="label">Address :</td><td>${esc(stamp.address)}</td></tr>
      <tr><td class="label">Issue Date :</td><td>${esc(stamp.issueDateDisplay)}</td></tr>
      <tr><td class="label">Delisted On/Validity :</td><td>${esc(stamp.validityDateDisplay)}</td></tr>
      <tr><td class="label">Reason :</td><td>${esc(stamp.reason)}</td></tr>
      <tr><td class="label">Vendor Information :</td><td>${esc(stamp.vendorInformation)}</td></tr>
    </table>
    <div class="foot">
      Online Verification Link: <a href="${esc(verifyUrl)}">${esc(verifyUrl)}</a>
    </div>
  </div>
</body>
</html>`;
}

export function IssueStampView({
  vendor,
  emailOtpRequired = false,
  onVendorUpdated,
  onGoToChallan,
}: IssueStampViewProps) {
  const [step, setStep] = useState<IssueStep>(1);

  const [applicantThrough, setApplicantThrough] = useState<'Self' | 'Agent'>('Self');
  const [agentName, setAgentName] = useState('');
  const [agentCnic, setAgentCnic] = useState('');
  const [agentPhone, setAgentPhone] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [applicantCnic, setApplicantCnic] = useState('');
  const [relationType, setRelationType] = useState<'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian'>('S/O');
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
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [otpCooldown]);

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
        `No Rs ${denomination}/- stamps available in your stock. Please create a Challan 32-A first.`,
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
    setOtpSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sentTo: string; fromEmail: string }>(
        '/api/vendor/stamps/send-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            amount: denomination,
            applicantName,
            applicantCnic,
          }),
        },
      );
      setOtpSentMsg(
        `6-digit OTP code sent to ${res.sentTo}${res.fromEmail ? ` (via ${res.fromEmail})` : ''}.`,
      );
      setOtpCooldown(25);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP to your Gmail.');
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
      setError('Please click "Send OTP Code to Gmail" and enter the 6-digit verification code.');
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue stamp.');
    } finally {
      setIssuing(false);
    }
  };

  const handleCopyLink = async () => {
    if (!issuedStamp) return;
    const url = `${window.location.origin}/zameen.gov/${encodeURIComponent(issuedStamp.id)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleAutoNumberedPrint = () => {
    if (!issuedStamp) return;
    const prevTitle = document.title;
    const padded = String(issuedStamp.serialNo || 0).padStart(4, '0');
    document.title = `E-Stamp_Sr-${padded}_${issuedStamp.id}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleDownloadNumberedFile = () => {
    if (!issuedStamp) return;
    const padded = String(issuedStamp.serialNo || 0).padStart(4, '0');
    const html = buildNumberedStampHtml(issuedStamp, vendor.totalIssued);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `E-Stamp_Sr-${padded}_${issuedStamp.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetForNext = () => {
    setIssuedStamp(null);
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

  if (issuedStamp) {
    const verifyPath = `/zameen.gov/${encodeURIComponent(issuedStamp.id)}`;
    const paddedSerial = String(issuedStamp.serialNo || 0).padStart(4, '0');
    return (
      <div className="space-y-5">
        <div className="no-print bg-white border border-[#ddd] rounded p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#1a7a3a]">
              E-Stamp Issued Successfully — Register Serial #{paddedSerial}
            </p>
            <p className="text-xs text-neutral-700 font-mono tabular-nums mt-0.5">
              Total Stamps Issued to Date: <strong>{vendor.totalIssued}</strong> · PID:{' '}
              {issuedStamp.id} · Rs {issuedStamp.amount}/- · Issued: {issuedStamp.issueDateDisplay}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetForNext}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-800 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Issue Another
            </button>
            <a
              href={verifyPath}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-800 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              zameen.gov Page
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-800 bg-neutral-100 border border-[#ccc] rounded hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-[#1a7a3a]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedLink ? 'Link Copied' : 'Copy QR Link'}
            </button>
            <button
              type="button"
              onClick={handleDownloadNumberedFile}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save File (#{paddedSerial})
            </button>
            <button
              type="button"
              onClick={handleAutoNumberedPrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF (#{paddedSerial})
            </button>
          </div>
        </div>
        <StampDocument stamp={issuedStamp} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-center text-[22px] font-bold text-[#222]">Issue Stamps to Citizen</h1>

      {/* Compact Stock Bar */}
      <div className="bg-white border border-[#ddd] rounded p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-bold text-neutral-900">Available Stock:</span>
          <span className="font-mono tabular-nums">
            Rs 100:{' '}
            <strong className={vendor.stock100 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
              {vendor.stock100}
            </strong>
          </span>
          <span className="text-neutral-300">|</span>
          <span className="font-mono tabular-nums">
            Rs 200:{' '}
            <strong className={vendor.stock200 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
              {vendor.stock200}
            </strong>
          </span>
          <span className="text-neutral-300">|</span>
          <span className="font-mono tabular-nums">
            Rs 300:{' '}
            <strong className={vendor.stock300 > 0 ? 'text-[#1a7a3a]' : 'text-red-700'}>
              {vendor.stock300}
            </strong>
          </span>
          <span className="text-neutral-300">|</span>
          <span className="font-mono tabular-nums text-neutral-700">
            Issued to Date: <strong>{vendor.totalIssued}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={onGoToChallan}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] transition-colors cursor-pointer shrink-0"
        >
          <Wallet className="w-3.5 h-3.5" />
          Buy Stamps (Challan 32-A)
        </button>
      </div>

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
                        e.target.value as 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian',
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
                  >
                    <option value="S/O">S/O</option>
                    <option value="D/O">D/O</option>
                    <option value="W/O">W/O</option>
                    <option value="F/O">F/O</option>
                    <option value="Guardian">Guardian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Relation Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={relationName}
                    onChange={(e) => setRelationName(e.target.value)}
                    placeholder="Enter father / guardian name"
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
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={applicantEmail}
                    onChange={(e) => setApplicantEmail(e.target.value)}
                    placeholder="Enter email address (optional)"
                    className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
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
                  <p className="text-xs mt-1.5 text-neutral-600 tabular-nums">
                    In stock for Rs {denomination}/-: <strong>{stockForDenom} stamps</strong>
                  </p>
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

            {stockForDenom < 1 && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded flex items-center justify-between gap-3 text-xs text-amber-950">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  You have 0 stamps of Rs {denomination}/- left in stock.
                </span>
                <button
                  type="button"
                  onClick={onGoToChallan}
                  className="px-3 py-1.5 font-bold text-white bg-amber-800 rounded hover:bg-amber-900 cursor-pointer shrink-0"
                >
                  Buy via Challan 32-A
                </button>
              </div>
            )}

            {error && <p className="text-xs text-red-700 font-bold">{error}</p>}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={allocating || stockForDenom < 1}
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
                    Register Serial: #{String(nextVendorSeq).padStart(4, '0')} · Stamps Issued to
                    Date: {vendor.totalIssued}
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
                    <td className="py-2 px-4 font-bold text-neutral-900">Rs {denomination}/- (Low Denomination)</td>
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
                          Gmail OTP Security Code *
                        </p>
                        <p className="text-[11px] text-neutral-600">
                          Code will be emailed to your registered Gmail:{' '}
                          <strong className="font-mono">{vendor.email || 'Not set'}</strong>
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
                        : 'Send 6-Digit Code to Gmail'}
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
                      placeholder="Enter 6-digit code from Gmail"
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
