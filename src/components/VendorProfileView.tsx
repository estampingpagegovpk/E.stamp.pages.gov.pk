import React, { useState } from 'react';
import { Lock, Mail, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import { CITY_CODES, Language, VendorProfile } from '../types';

interface VendorProfileViewProps {
  vendor: VendorProfile;
  lang: Language;
  onUpdated: (v: VendorProfile) => void;
}

export function VendorProfileView({
  vendor,
  lang,
  onUpdated,
}: VendorProfileViewProps) {
  const [email, setEmail] = useState(vendor.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [profileOtp, setProfileOtp] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentInfo, setOtpSentInfo] = useState('');
  const [otpErr, setOtpErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const cityLabel =
    CITY_CODES.find((c) => c.code === vendor.cityCode)?.label || vendor.cityCode;

  const handleSendProfileOtp = async () => {
    setOtpErr('');
    setOtpSentInfo('');
    setErr('');
    setMsg('');
    setOtpSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sentTo: string }>(
        '/api/vendor/profile/send-otp',
        {
          method: 'POST',
          body: JSON.stringify({ hasPasswordChange: Boolean(newPassword) }),
        },
      );
      setOtpSentInfo(
        `6-digit OTP has been sent to ${res.sentTo}. Valid for 10 minutes.`,
      );
    } catch (error) {
      setOtpErr(error instanceof Error ? error.message : 'Failed to send verification OTP.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');

    const trimmedEmail = email.trim().toLowerCase();
    const hasEmailChange = Boolean(
      trimmedEmail && trimmedEmail !== (vendor.email || '').trim().toLowerCase(),
    );
    const hasPasswordChange = Boolean(newPassword);

    if (!hasEmailChange && !hasPasswordChange) {
      setErr('Enter a new email address or a new password to update.');
      return;
    }

    const otpDigits = profileOtp.replace(/\D/g, '');
    if (otpDigits.length !== 6) {
      setErr('Please send and enter the 6-digit OTP code sent to your current email.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ vendor: VendorProfile }>('/api/vendor/profile', {
        method: 'PUT',
        body: JSON.stringify({
          email: trimmedEmail,
          newPassword: newPassword || undefined,
          profileOtp: otpDigits,
        }),
      });
      onUpdated(res.vendor);
      setEmail(res.vendor.email || '');
      setNewPassword('');
      setProfileOtp('');
      setOtpSentInfo('');
      setMsg(
        lang === 'ur'
          ? 'ای میل / پاس ورڈ محفوظ ہوگیا۔'
          : hasPasswordChange && hasEmailChange
          ? 'Registered email and password updated successfully.'
          : hasPasswordChange
          ? 'Password updated successfully. Use your new password next time you sign in.'
          : 'Registered email updated successfully.',
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white border border-[#ddd] rounded p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#222]">
              Private Vendor ID — {vendor.vendorCode}
            </h2>
            <p className="text-xs text-neutral-600 font-mono mt-0.5">
              CNIC: {vendor.cnic}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#ddd] rounded p-6 space-y-4">
        <div className="border-b border-neutral-200 pb-3">
          <h2 className="text-base font-bold text-[#222]">
            Email &amp; Password Security
          </h2>
          <p className="text-xs text-neutral-600 mt-0.5">
            Personal identity details are permanently locked. You may update only your registered
            email or password using a single OTP sent to your current email.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="bg-neutral-50 border border-neutral-200 rounded p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-700">
              <Lock className="w-3.5 h-3.5 text-neutral-500" />
              Locked Vendor Identity Details (Read-Only)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Vendor Full Name
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={vendor.name}
                  className="w-full px-3 py-2 text-sm font-semibold text-neutral-800 bg-neutral-100 border border-neutral-300 rounded cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Mobile Phone Number
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={vendor.phone}
                  className="w-full px-3 py-2 text-sm font-mono text-neutral-800 bg-neutral-100 border border-neutral-300 rounded cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  City Code
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={cityLabel}
                  className="w-full px-3 py-2 text-sm text-neutral-800 bg-neutral-100 border border-neutral-300 rounded cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Office / Tehsil Location
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={vendor.officeLocation}
                  className="w-full px-3 py-2 text-sm text-neutral-800 bg-neutral-100 border border-neutral-300 rounded cursor-not-allowed"
                />
              </div>
            </div>

            <p className="text-[11px] font-semibold text-amber-800">
              {lang === 'ur'
                ? 'وینڈر کا نام، موبائل نمبر، سٹی کوڈ اور آفس لوکیشن رجسٹریشن کے بعد تبدیل نہیں کیے جا سکتے۔'
                : 'Name, phone number, city code, and office location are permanent and cannot be changed after registration.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Registered Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                New Password (Optional)
              </label>
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep current"
                className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>
          </div>

          {/* Mandatory Single OTP Verification (sent to old registered email) */}
          <div className="bg-emerald-50 border border-emerald-300 rounded p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-[#14532d]">
                    Email OTP Verification *
                  </h3>
                  <p className="text-[11px] text-neutral-700 mt-0.5">
                    One-time code will be sent to your current registered email:{' '}
                    <strong className="font-mono">{vendor.email || 'Not set'}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={otpSending || saving}
                onClick={() => void handleSendProfileOtp()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                {otpSending ? 'Sending OTP...' : 'Send OTP to Gmail'}
              </button>
            </div>

            {otpSentInfo && (
              <p className="text-xs font-semibold text-[#1a7a3a]">{otpSentInfo}</p>
            )}
            {otpErr && <p className="text-xs font-semibold text-red-700">{otpErr}</p>}

            <div>
              <label className="block text-xs font-bold text-neutral-800 mb-1">
                Enter 6-Digit Gmail OTP *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={profileOtp}
                onChange={(e) => setProfileOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-48 px-3 py-2 text-sm font-mono tracking-[0.25em] text-center bg-white border border-emerald-400 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>
          </div>

          {msg && <p className="text-xs font-semibold text-[#1a7a3a]">{msg}</p>}
          {err && <p className="text-xs font-semibold text-red-700">{err}</p>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Verifying OTP & Saving...' : 'Verify OTP & Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
