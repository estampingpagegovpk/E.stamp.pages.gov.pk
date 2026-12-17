import React, { useState } from 'react';
import { Mail, Save, ShieldCheck } from 'lucide-react';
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
  const [name, setName] = useState(vendor.name);
  const [phone, setPhone] = useState(vendor.phone);
  const [email, setEmail] = useState(vendor.email || '');
  const [cityCode, setCityCode] = useState(vendor.cityCode);
  const [officeLocation, setOfficeLocation] = useState(vendor.officeLocation);
  const [newPassword, setNewPassword] = useState('');
  const [profileOtp, setProfileOtp] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentInfo, setOtpSentInfo] = useState('');
  const [otpErr, setOtpErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const handleSendProfileOtp = async () => {
    setOtpErr('');
    setOtpSentInfo('');
    setErr('');
    setMsg('');
    setOtpSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sentTo: string; fromEmail?: string }>(
        '/api/vendor/profile/send-otp',
        {
          method: 'POST',
          body: JSON.stringify({ hasPasswordChange: Boolean(newPassword) }),
        },
      );
      setOtpSentInfo(
        `6-digit OTP sent to ${res.sentTo}${res.fromEmail ? ` (via ${res.fromEmail})` : ''}. Valid for 10 minutes.`,
      );
    } catch (error) {
      setOtpErr(error instanceof Error ? error.message : 'Failed to send Gmail OTP.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const otpDigits = profileOtp.replace(/\D/g, '');
    if (otpDigits.length !== 6) {
      setErr('Please send and enter the 6-digit Gmail OTP before saving changes.');
      return;
    }

    setSaving(true);
    try {
      const passwordWasChanged = Boolean(newPassword);
      const res = await apiFetch<{ vendor: VendorProfile }>('/api/vendor/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          cityCode,
          officeLocation: officeLocation.trim(),
          newPassword: newPassword || undefined,
          profileOtp: otpDigits,
        }),
      });
      onUpdated(res.vendor);
      setNewPassword('');
      setProfileOtp('');
      setOtpSentInfo('');
      setMsg(
        lang === 'ur'
          ? 'پروفائل محفوظ ہوگیا۔'
          : passwordWasChanged
          ? 'Profile & password updated via Gmail OTP. Next time you sign in, enter your new password to update saved login.'
          : 'Profile settings updated & verified via Gmail OTP.',
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white border border-[#ddd] rounded p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5">
          <div>
            <h2 className="text-base font-bold text-[#222]">
              Private Vendor ID — {vendor.vendorCode}
            </h2>
            <p className="text-xs text-neutral-600 font-mono mt-0.5">
              CNIC: {vendor.cnic} · Total Issued to Date: <strong>{vendor.totalIssued}</strong>
            </p>
          </div>
          <div className="text-right font-mono text-xs tabular-nums">
            <span className="text-neutral-500 block">Available Balance</span>
            <strong className="text-sm text-[#1a7a3a]">
              Rs {vendor.balance.toLocaleString()}/-
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
          <div className="bg-neutral-50 border border-neutral-200 rounded p-2.5">
            <span className="text-neutral-500 block font-sans">Rs 100 Stock</span>
            <strong className="text-sm text-neutral-900">{vendor.stock100}</strong>
            <span className="block text-[11px] text-neutral-500">
              Issued: {vendor.issued100 || 0}
            </span>
          </div>
          <div className="bg-neutral-50 border border-neutral-200 rounded p-2.5">
            <span className="text-neutral-500 block font-sans">Rs 200 Stock</span>
            <strong className="text-sm text-neutral-900">{vendor.stock200}</strong>
            <span className="block text-[11px] text-neutral-500">
              Issued: {vendor.issued200 || 0}
            </span>
          </div>
          <div className="bg-neutral-50 border border-neutral-200 rounded p-2.5">
            <span className="text-neutral-500 block font-sans">Rs 300 Stock</span>
            <strong className="text-sm text-neutral-900">{vendor.stock300}</strong>
            <span className="block text-[11px] text-neutral-500">
              Issued: {vendor.issued300 || 0}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#ddd] rounded p-6 space-y-4">
        <div className="border-b border-neutral-200 pb-3">
          <h2 className="text-base font-bold text-[#222]">
            Update Profile &amp; Password
          </h2>
          <p className="text-xs text-neutral-600 mt-0.5">
            Gmail OTP verification is mandatory for any profile update or password change.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Vendor Full Name (Printed on Stamp)
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter vendor full name"
              className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Mobile Phone Number
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="03**-*******"
                className="w-full px-3 py-2 text-sm font-mono border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                City Code
              </label>
              <select
                value={cityCode}
                onChange={(e) => setCityCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#ccc] rounded bg-white focus:outline-none focus:border-[#1a7a3a]"
              >
                {CITY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Gmail / Email Address (For OTP &amp; Alerts)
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
                Office / Tehsil Location
              </label>
              <input
                type="text"
                required
                value={officeLocation}
                onChange={(e) => setOfficeLocation(e.target.value)}
                placeholder="Enter office / tehsil location"
                className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Change Password (Leave blank to keep current password)
            </label>
            <input
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password (min 6 characters)"
              className="w-full px-3 py-2 text-sm border border-[#ccc] rounded focus:outline-none focus:border-[#1a7a3a]"
            />
          </div>

          {/* Mandatory Gmail OTP Verification */}
          <div className="bg-emerald-50 border border-emerald-300 rounded p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-[#14532d]">
                    Mandatory Gmail OTP Verification *
                  </h3>
                  <p className="text-[11px] text-neutral-700 mt-0.5">
                    OTP will be sent to your registered Gmail:{' '}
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
