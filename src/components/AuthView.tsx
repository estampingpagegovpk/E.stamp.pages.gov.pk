import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import {
  CITY_CODES,
  formatCnicInput,
  formatLoginCnic,
  VendorProfile,
} from '../types';

interface AuthViewProps {
  showBootstrap: boolean;
  onAuthenticated: (role: 'admin' | 'vendor', vendor: VendorProfile | null) => void;
  onAdminClaimed: () => void;
  onCloseBootstrap: () => void;
}

interface CaptchaData {
  token: string;
  svgDataUrl: string;
}

async function compressPhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the selected image.'));
      image.src = objectUrl;
    });

    const maxDim = 760;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.75);
    if (dataUrl.length > 520_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.52);
    }
    if (dataUrl.length > 580_000) {
      throw new Error('Selected photo is too large. Please pick a smaller image.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function AuthView({
  showBootstrap,
  onAuthenticated,
  onAdminClaimed,
  onCloseBootstrap,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login state
  const [loginCnic, setLoginCnic] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Application / Registration state
  const [regName, setRegName] = useState('');
  const [regCnic, setRegCnic] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regCity, setRegCity] = useState('MLT');
  const [regOffice, setRegOffice] = useState('');
  const [photoImage, setPhotoImage] = useState('');
  const [cnicFrontImage, setCnicFrontImage] = useState('');
  const [cnicBackImage, setCnicBackImage] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');
  const [submittedApp, setSubmittedApp] = useState<{
    vendorCode: string;
    name: string;
    email: string;
  } | null>(null);

  // Hidden one-time initialization state
  const [claimAdminId, setClaimAdminId] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    try {
      const data = await apiFetch<CaptchaData>('/api/auth/captcha');
      setCaptcha(data);
      setCaptchaAnswer('');
    } catch {
      // ignore; user can retry
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'register' && !captcha && !submittedApp) {
      void loadCaptcha();
    }
  }, [mode, captcha, submittedApp, loadCaptcha]);

  const handlePhotoUpload = async (
    file: File | undefined,
    setter: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    if (!file) return;
    setRegError('');
    try {
      const compressed = await compressPhotoFile(file);
      setter(compressed);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Failed to process photo.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        role: 'admin' | 'vendor';
        vendor: VendorProfile | null;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          cnic: loginCnic.trim(),
          password: loginPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.role, res.vendor);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');

    if (!photoImage || !cnicFrontImage || !cnicBackImage) {
      setRegError(
        'Please upload all 3 required photos: Applicant Photo, CNIC Front Side, and CNIC Back Side.',
      );
      return;
    }
    if (regPassword.length < 6) {
      setRegError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('Password and Confirm Password do not match.');
      return;
    }
    if (!captcha?.token || !captchaAnswer.trim()) {
      setRegError('Please enter the CAPTCHA security code.');
      return;
    }

    setRegBusy(true);
    try {
      const res = await apiFetch<{
        pending: boolean;
        vendorCode: string;
        name: string;
        email: string;
        status: 'pending';
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName.trim(),
          cnic: regCnic.trim(),
          phone: regPhone.trim(),
          email: regEmail.trim(),
          cityCode: regCity,
          officeLocation: regOffice.trim(),
          photoImage,
          cnicFrontImage,
          cnicBackImage,
          password: regPassword,
          confirmPassword: regConfirmPassword,
          captchaToken: captcha.token,
          captchaAnswer: captchaAnswer.trim(),
        }),
      });

      setSubmittedApp({
        vendorCode: res.vendorCode,
        name: res.name,
        email: res.email,
      });
      setRegPassword('');
      setRegConfirmPassword('');
      setCaptchaAnswer('');
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Application submission failed.');
      void loadCaptcha();
    } finally {
      setRegBusy(false);
    }
  };

  const resetApplicationForm = () => {
    setSubmittedApp(null);
    setRegError('');
    setPhotoImage('');
    setCnicFrontImage('');
    setCnicBackImage('');
    setRegPassword('');
    setRegConfirmPassword('');
    void loadCaptcha();
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError('');
    setClaimBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        role: 'admin';
        vendor: null;
      }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({ adminCnic: claimAdminId.trim() }),
      });
      setAuthToken(res.token);
      onAdminClaimed();
      onAuthenticated('admin', null);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setClaimBusy(false);
    }
  };

  if (showBootstrap) {
    return (
      <div className="max-w-md mx-auto bg-white border border-neutral-200 rounded shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
          <h2 className="text-sm font-bold text-neutral-900">Initial System Setup</h2>
          <button
            type="button"
            onClick={onCloseBootstrap}
            className="text-xs font-semibold text-neutral-600 hover:text-neutral-900 cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>
        <p className="text-xs text-neutral-600 leading-relaxed">
          Enter your secret CNIC / Access ID to initialize portal administration. Once saved,
          this setup screen will be disabled.
        </p>
        <form onSubmit={handleBootstrapAdmin} className="space-y-3">
          <input
            type="text"
            required
            minLength={5}
            maxLength={32}
            value={claimAdminId}
            onChange={(e) => setClaimAdminId(formatLoginCnic(e.target.value))}
            placeholder="00000-*******-0"
            className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
          />
          {claimError && <p className="text-xs text-red-700 font-medium">{claimError}</p>}
          <button
            type="submit"
            disabled={claimBusy}
            className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {claimBusy ? 'Saving...' : 'Save & Continue'}
          </button>
        </form>
      </div>
    );
  }

  const isPendingLoginError = loginError.toLowerCase().includes('pending admin approval');
  const isRejectedLoginError = loginError.toLowerCase().includes('not approved');
  const passwordMismatch =
    regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;

  return (
    <div className={mode === 'register' ? 'max-w-5xl mx-auto' : 'max-w-lg mx-auto'}>
      <div
        className={
          mode === 'register'
            ? 'grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start'
            : ''
        }
      >
        {/* Main Auth Panel */}
        <div className="bg-white border border-[#ddd] rounded shadow-xs overflow-hidden">
          <div className="flex border-b border-neutral-200 bg-neutral-50">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 py-3 px-4 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'border-[#1a7a3a] text-[#1a7a3a] bg-white'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Lock className="w-4 h-4" />
              Private ID Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLoginError('');
              }}
              className={`flex-1 py-3 px-4 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'border-[#1a7a3a] text-[#1a7a3a] bg-white'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              Apply for Private ID
            </button>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                  CNIC Number
                </label>
                <input
                  type="text"
                  required
                  value={loginCnic}
                  onChange={(e) => setLoginCnic(formatLoginCnic(e.target.value))}
                  placeholder="00000-*******-0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a] transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter account password"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a] transition-colors"
                />
              </div>

              {loginError && isPendingLoginError && (
                <div className="bg-amber-50 border border-amber-300 rounded p-3 flex items-start gap-2.5 text-xs text-amber-950">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Application Pending Admin Approval</p>
                    <p className="mt-0.5 leading-relaxed">{loginError}</p>
                  </div>
                </div>
              )}

              {loginError && isRejectedLoginError && (
                <div className="bg-red-50 border border-red-300 rounded p-3 space-y-2 text-xs text-red-900">
                  <div className="flex items-start gap-2">
                    <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Application Not Approved</p>
                      <p className="mt-0.5 leading-relaxed">{loginError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setSubmittedApp(null);
                    }}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                  >
                    Re-apply for Private ID
                  </button>
                </div>
              )}

              {loginError && !isPendingLoginError && !isRejectedLoginError && (
                <p className="text-xs text-red-700 font-semibold">{loginError}</p>
              )}

              <button
                type="submit"
                disabled={loginBusy}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loginBusy ? 'Signing In...' : 'Sign In to Portal'}
              </button>
            </form>
          ) : submittedApp ? (
            <div className="p-6 space-y-4">
              <div className="bg-emerald-50 border border-emerald-300 rounded p-5 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-[#1a7a3a] mx-auto" />
                <h3 className="text-base font-bold text-neutral-900">
                  Application Submitted — Pending Admin Approval
                </h3>
                <p className="text-xs text-neutral-700 leading-relaxed max-w-md mx-auto">
                  Your Private Vendor ID application and verification photos have been sent to the
                  Administrator. Once approved, you can sign in using your CNIC and password.
                </p>

                <div className="bg-white border border-emerald-200 rounded p-3 text-left text-xs space-y-1 max-w-sm mx-auto">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Applicant Name:</span>
                    <span className="font-bold text-neutral-900">{submittedApp.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Gmail / Email:</span>
                    <span className="font-mono text-neutral-800">{submittedApp.email}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Provisional Vendor ID:</span>
                    <span className="font-mono font-bold text-[#1a7a3a]">
                      {submittedApp.vendorCode}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Status:</span>
                    <span className="font-bold text-amber-700">Pending Admin Review</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 justify-center">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                >
                  Back to Sign In
                </button>
                <button
                  type="button"
                  onClick={resetApplicationForm}
                  className="px-4 py-2.5 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                >
                  New Application
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="p-6 space-y-4">
              <div className="flex items-start gap-2.5 bg-emerald-50/70 border border-emerald-200 rounded p-3 text-xs text-neutral-800">
                <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                <span>
                  Complete this <strong>Private Vendor ID Application</strong>. All fields,
                  including your <strong>Gmail address</strong>, <strong>3 verification photos</strong>,
                  and <strong>CAPTCHA</strong>, are submitted to the Administrator for approval before
                  your ID becomes active.
                </span>
              </div>

              {/* 1. Full Name + CNIC */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Vendor Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Write full name"
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    CNIC Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={regCnic}
                    onChange={(e) => setRegCnic(formatCnicInput(e.target.value))}
                    placeholder="00000-*******-0"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              {/* 2. Phone + Gmail */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Mobile Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="03**-*******"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Gmail / Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              {/* 3. City + Office Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    City / District *
                  </label>
                  <select
                    value={regCity}
                    onChange={(e) => setRegCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  >
                    {CITY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Office / Tehsil Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={regOffice}
                    onChange={(e) => setRegOffice(e.target.value)}
                    placeholder="Write office or tehsil address"
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              {/* 4. 3 Mandatory Photo Uploads */}
              <div className="border border-neutral-200 rounded p-3.5 bg-neutral-50 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#1a7a3a]" />
                  <span className="text-xs font-bold text-neutral-900">
                    Mandatory Identity Photos (All 3 Required for Admin Approval)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      label: '1. Applicant Photo *',
                      hint: 'Clear face photo',
                      value: photoImage,
                      setter: setPhotoImage,
                    },
                    {
                      label: '2. CNIC Front Side *',
                      hint: 'Front of ID card',
                      value: cnicFrontImage,
                      setter: setCnicFrontImage,
                    },
                    {
                      label: '3. CNIC Back Side *',
                      hint: 'Back of ID card',
                      value: cnicBackImage,
                      setter: setCnicBackImage,
                    },
                  ].map((slot) => (
                    <div
                      key={slot.label}
                      className="bg-white border border-neutral-300 rounded p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <p className="text-[11px] font-bold text-neutral-800">{slot.label}</p>
                        <p className="text-[10px] text-neutral-500">{slot.hint}</p>
                      </div>

                      {slot.value ? (
                        <div className="space-y-1.5">
                          <img
                            src={slot.value}
                            alt={slot.label}
                            className="w-full h-24 object-cover rounded border border-neutral-200"
                          />
                          <div className="flex items-center justify-between gap-1">
                            <label className="text-[11px] font-semibold text-[#1a7a3a] hover:underline cursor-pointer">
                              Change
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  void handlePhotoUpload(e.target.files?.[0], slot.setter)
                                }
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => slot.setter('')}
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="h-24 border border-dashed border-neutral-300 rounded bg-neutral-50 hover:bg-neutral-100 flex flex-col items-center justify-center gap-1 cursor-pointer text-center px-2">
                          <Upload className="w-4 h-4 text-[#1a7a3a]" />
                          <span className="text-[11px] font-semibold text-neutral-700">
                            Upload Photo
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              void handlePhotoUpload(e.target.files?.[0], slot.setter)
                            }
                          />
                        </label>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Password & Confirm Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Password (min 6 characters) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create account password"
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={`w-full px-3 py-2 text-sm bg-white border rounded focus:outline-none ${
                      passwordMismatch
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-neutral-300 focus:border-[#1a7a3a]'
                    }`}
                  />
                  {passwordMismatch && (
                    <p className="text-[11px] text-red-700 mt-1 font-medium">
                      Passwords do not match.
                    </p>
                  )}
                </div>
              </div>

              {/* 6. CAPTCHA Verification */}
              <div className="border border-neutral-200 rounded p-3.5 bg-neutral-50 space-y-2">
                <label className="block text-xs font-bold text-neutral-900">
                  Security Verification (CAPTCHA) *
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-2">
                    {captcha?.svgDataUrl ? (
                      <img
                        src={captcha.svgDataUrl}
                        alt="CAPTCHA Code"
                        className="h-12 w-44 border border-neutral-300 rounded bg-white object-contain"
                      />
                    ) : (
                      <div className="h-12 w-44 border border-neutral-300 rounded bg-white flex items-center justify-center text-xs text-neutral-500">
                        Loading CAPTCHA...
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadCaptcha()}
                      disabled={captchaLoading}
                      title="Refresh CAPTCHA"
                      className="p-2.5 border border-neutral-300 rounded bg-white hover:bg-neutral-100 text-neutral-700 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${captchaLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={captchaAnswer}
                    onChange={(e) => setCaptchaAnswer(e.target.value.toUpperCase())}
                    placeholder="Type the 5-character code"
                    className="flex-1 px-3 py-2 text-sm font-mono uppercase tracking-widest bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
              </div>

              {regError && <p className="text-xs text-red-700 font-semibold">{regError}</p>}

              <button
                type="submit"
                disabled={regBusy || passwordMismatch}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {regBusy
                  ? 'Submitting Application...'
                  : 'Submit Private ID Application for Approval'}
              </button>
            </form>
          )}
        </div>

        {/* Red Official Side Note during Registration */}
        {mode === 'register' && (
          <aside className="bg-red-50 border border-red-300 rounded shadow-xs p-5 space-y-3 text-xs text-red-950">
            <div className="flex items-start gap-2.5 border-b border-red-200 pb-3">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-red-800">
                  Mandatory Vendor Responsibility Notice
                </h3>
                <p className="text-[11px] font-semibold text-red-700 mt-0.5">
                  Read carefully before applying for your Vendor ID
                </p>
              </div>
            </div>

            <ul className="space-y-2.5 leading-relaxed list-disc pl-4">
              <li>
                <strong>One ID Per Identity:</strong> Each CNIC, Gmail address, and mobile number
                can only be linked to <strong>one</strong> Private Vendor ID.
              </li>
              <li>
                <strong>Admin Verification Required:</strong> Your Applicant Photo and CNIC Front
                &amp; Back photos will be reviewed by the Administrator before your ID is enabled.
              </li>
              <li>
                <strong>Official Vendor Stamp Seal:</strong> Once approved, it is your{' '}
                <strong>sole responsibility</strong> to have a physical official stamp (seal)
                prepared bearing your assigned{' '}
                <strong>Vendor ID Code, Full Name, and Office Location</strong> and keep it securely
                in your own custody.
              </li>
              <li>
                <strong>Serial-Wise Record Keeping:</strong> Every e-Stamp issued through your ID
                is assigned a sequential <strong>Serial Number</strong> and unique{' '}
                <strong>Stamp PID</strong>. You must maintain a strict serial-wise register and
                daily account of all Rs 100, Rs 200, and Rs 300 stamps issued.
              </li>
            </ul>
          </aside>
        )}
      </div>
    </div>
  );
}
