import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import {
  CITY_CODES,
  formatCnicInput,
  formatLoginCnic,
  VendorNotification,
  VendorProfile,
} from '../types';

const SAVED_LOGIN_STORAGE_KEY = 'estamp_saved_login_v1';

interface SavedLoginInfo {
  cnicDisplay: string;
  displayName: string;
  rememberToken: string;
  autoLogin: boolean;
}

function readSavedLogin(): SavedLoginInfo | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SAVED_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLoginInfo>;
    if (typeof parsed?.cnicDisplay !== 'string' || !parsed.cnicDisplay.trim()) {
      return null;
    }
    return {
      cnicDisplay: parsed.cnicDisplay.trim(),
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      rememberToken: typeof parsed.rememberToken === 'string' ? parsed.rememberToken : '',
      autoLogin: Boolean(parsed.autoLogin),
    };
  } catch {
    return null;
  }
}

function writeSavedLogin(info: SavedLoginInfo | null) {
  try {
    if (typeof window === 'undefined') return;
    if (!info) {
      window.localStorage.removeItem(SAVED_LOGIN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SAVED_LOGIN_STORAGE_KEY, JSON.stringify(info));
    }
  } catch {
    // ignore storage errors
  }
}

async function storeBrowserPasswordCredential(id: string, password: string, name?: string) {
  try {
    const win = window as unknown as {
      PasswordCredential?: new (data: {
        id: string;
        password: string;
        name?: string;
      }) => Credential;
    };
    if (!password || !win.PasswordCredential || !navigator.credentials?.store) return;
    const cred = new win.PasswordCredential({
      id,
      password,
      name: name || id,
    });
    await navigator.credentials.store(cred);
  } catch {
    // ignore unsupported or blocked credential manager
  }
}

interface AuthViewProps {
  showBootstrap: boolean;
  skipAutoLogin?: boolean;
  onAuthenticated: (
    role: 'admin' | 'vendor',
    vendor: VendorProfile | null,
    notifications?: VendorNotification[],
  ) => void;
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
  skipAutoLogin = false,
  onAuthenticated,
  onAdminClaimed,
  onCloseBootstrap,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'forgot' | 'register'>('login');

  // Login state + Saved Last Login state
  const [savedLogin, setSavedLogin] = useState<SavedLoginInfo | null>(() => readSavedLogin());
  const [loginCnic, setLoginCnic] = useState(() => readSavedLogin()?.cnicDisplay || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [autoLoginChecked, setAutoLoginChecked] = useState(() =>
    Boolean(readSavedLogin()?.autoLogin),
  );
  const [loginBusy, setLoginBusy] = useState(false);
  const [autoLoggingIn, setAutoLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const autoLoginAttemptedRef = useRef(false);

  // Forgot Password via Registered Gmail OTP state
  const [forgotCnic, setForgotCnic] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotOtpSending, setForgotOtpSending] = useState(false);
  const [forgotOtpSentInfo, setForgotOtpSentInfo] = useState('');
  const [forgotResetBusy, setForgotResetBusy] = useState(false);
  const [forgotError, setForgotError] = useState('');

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
  const [regStep, setRegStep] = useState<'form' | 'otp' | 'confirm'>('form');
  const [regOtp, setRegOtp] = useState('');
  const [regOtpSending, setRegOtpSending] = useState(false);
  const [regOtpVerifying, setRegOtpVerifying] = useState(false);
  const [regOtpSentInfo, setRegOtpSentInfo] = useState('');
  const [regVerificationToken, setRegVerificationToken] = useState('');
  const [regConfirmAccepted, setRegConfirmAccepted] = useState(false);
  const [submittedApp, setSubmittedApp] = useState<{
    vendorCode: string;
    name: string;
    email: string;
  } | null>(null);

  // Hidden one-time initialization state
  const [claimAdminId, setClaimAdminId] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');

  const runRememberTokenLogin = useCallback(
    async (saved: SavedLoginInfo) => {
      if (!saved.rememberToken) return;
      setAutoLoggingIn(true);
      setLoginError('');
      try {
        const res = await apiFetch<{
          token: string;
          role: 'admin' | 'vendor';
          vendor: VendorProfile | null;
          notifications?: VendorNotification[];
        }>('/api/auth/remember-login', {
          method: 'POST',
          body: JSON.stringify({ rememberToken: saved.rememberToken }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.role, res.vendor, res.notifications);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Saved login failed.';
        setLoginError(msg);
        if (!msg.toLowerCase().includes('already logged in')) {
          const cleared: SavedLoginInfo = {
            ...saved,
            rememberToken: '',
            autoLogin: false,
          };
          setSavedLogin(cleared);
          setAutoLoginChecked(false);
          writeSavedLogin(cleared);
        }
      } finally {
        setAutoLoggingIn(false);
      }
    },
    [onAuthenticated],
  );

  // 1) Try browser password manager silent autofill & optional saved auto-login on mount
  useEffect(() => {
    if (showBootstrap) return;

    let cancelled = false;
    const tryBrowserCredential = async () => {
      try {
        if (!navigator.credentials?.get) return;
        const cred = (await navigator.credentials.get({
          password: true,
          mediation: 'silent',
        } as CredentialRequestOptions)) as { id?: string; password?: string } | null;
        if (!cancelled && cred) {
          if (cred.id && !loginCnic) {
            setLoginCnic(formatLoginCnic(cred.id));
          }
          if (cred.password && !loginPassword) {
            setLoginPassword(cred.password);
          }
        }
      } catch {
        // ignore unsupported browser credential API
      }
    };
    void tryBrowserCredential();

    if (
      savedLogin?.autoLogin &&
      savedLogin.rememberToken &&
      !skipAutoLogin &&
      !autoLoginAttemptedRef.current
    ) {
      autoLoginAttemptedRef.current = true;
      void runRememberTokenLogin(savedLogin);
    }

    return () => {
      cancelled = true;
    };
  }, [showBootstrap, skipAutoLogin, savedLogin, runRememberTokenLogin, loginCnic, loginPassword]);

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

  const handleForgetSavedLogin = async () => {
    if (savedLogin?.rememberToken) {
      void apiFetch('/api/auth/forget-remember', {
        method: 'POST',
        body: JSON.stringify({ rememberToken: savedLogin.rememberToken }),
      }).catch(() => {});
    }
    writeSavedLogin(null);
    setSavedLogin(null);
    setLoginCnic('');
    setLoginPassword('');
    setAutoLoginChecked(false);
    setLoginError('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginNotice('');
    setLoginBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        role: 'admin' | 'vendor';
        vendor: VendorProfile | null;
        rememberToken?: string;
        notifications?: VendorNotification[];
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          cnic: loginCnic.trim(),
          password: loginPassword,
          rememberMe,
        }),
      });

      if (rememberMe) {
        if (savedLogin?.rememberToken && savedLogin.rememberToken !== res.rememberToken) {
          void apiFetch('/api/auth/forget-remember', {
            method: 'POST',
            body: JSON.stringify({ rememberToken: savedLogin.rememberToken }),
          }).catch(() => {});
        }
        const nextSaved: SavedLoginInfo = {
          cnicDisplay: loginCnic.trim(),
          displayName:
            res.vendor?.name || (res.role === 'admin' ? 'Portal Administrator' : ''),
          rememberToken: res.rememberToken || '',
          autoLogin: autoLoginChecked,
        };
        writeSavedLogin(nextSaved);
        setSavedLogin(nextSaved);

        if (loginPassword) {
          await storeBrowserPasswordCredential(
            loginCnic.trim(),
            loginPassword,
            res.vendor?.name || loginCnic.trim(),
          );
        }
      } else {
        if (savedLogin?.rememberToken) {
          void apiFetch('/api/auth/forget-remember', {
            method: 'POST',
            body: JSON.stringify({ rememberToken: savedLogin.rememberToken }),
          }).catch(() => {});
        }
        writeSavedLogin(null);
        setSavedLogin(null);
      }

      setAuthToken(res.token);
      onAuthenticated(res.role, res.vendor, res.notifications);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoginBusy(false);
    }
  };

  const openForgotPassword = () => {
    setMode('forgot');
    setLoginError('');
    setLoginNotice('');
    setForgotError('');
    setForgotOtpSentInfo('');
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    if (!forgotCnic && loginCnic) {
      setForgotCnic(loginCnic);
    }
  };

  const handleSendForgotOtp = async () => {
    setForgotError('');
    setForgotOtpSentInfo('');
    if (!forgotCnic.trim() || !forgotEmail.trim()) {
      setForgotError('Please enter both your registered CNIC number and Gmail address.');
      return;
    }
    setForgotOtpSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sentTo: string; fromEmail?: string }>(
        '/api/auth/forgot-password/send-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            cnic: forgotCnic.trim(),
            email: forgotEmail.trim(),
          }),
        },
      );
      setForgotOtpSentInfo(
        `6-digit OTP sent to ${res.sentTo}${res.fromEmail ? ` (via ${res.fromEmail})` : ''}. Check your phone / Gmail (valid 10 minutes).`,
      );
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Failed to send Gmail OTP.');
    } finally {
      setForgotOtpSending(false);
    }
  };

  const handleForgotPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');

    const otpDigits = forgotOtp.replace(/\D/g, '');
    if (otpDigits.length !== 6) {
      setForgotError('Please send and enter the 6-digit OTP code from your Gmail.');
      return;
    }
    if (forgotNewPassword.length < 6) {
      setForgotError('New password must be at least 6 characters.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('New Password and Confirm Password do not match.');
      return;
    }

    setForgotResetBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; cnicDisplay: string }>(
        '/api/auth/forgot-password/reset',
        {
          method: 'POST',
          body: JSON.stringify({
            cnic: forgotCnic.trim(),
            email: forgotEmail.trim(),
            otp: otpDigits,
            newPassword: forgotNewPassword,
            confirmPassword: forgotConfirmPassword,
          }),
        },
      );

      const finalCnic = res.cnicDisplay || forgotCnic.trim();
      setLoginCnic(finalCnic);
      setLoginPassword('');
      if (savedLogin) {
        const updatedSaved: SavedLoginInfo = {
          ...savedLogin,
          cnicDisplay: finalCnic,
          rememberToken: '',
          autoLogin: false,
        };
        setSavedLogin(updatedSaved);
        setAutoLoginChecked(false);
        writeSavedLogin(updatedSaved);
      }

      setForgotOtp('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setForgotOtpSentInfo('');
      setMode('login');
      setLoginNotice(
        'Password reset successfully via Gmail OTP! Please sign in with your new password.',
      );
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setForgotResetBusy(false);
    }
  };

  const sendRegistrationOtpRequest = async () => {
    setRegError('');
    setRegOtpSentInfo('');
    if (!photoImage || !cnicFrontImage || !cnicBackImage) {
      setRegError(
        'Please upload all 3 required photos: Applicant Photo, CNIC Front Side, and CNIC Back Side.',
      );
      return false;
    }
    if (regPassword.length < 6) {
      setRegError('Password must be at least 6 characters.');
      return false;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError('Password and Confirm Password do not match.');
      return false;
    }
    if (!captcha?.token || !captchaAnswer.trim()) {
      setRegError('Please enter the CAPTCHA security code.');
      return false;
    }

    setRegOtpSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; sentTo: string; fromEmail?: string }>(
        '/api/auth/register/send-otp',
        {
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
        },
      );
      setRegOtpSentInfo(
        `6-digit OTP code sent to ${res.sentTo}${res.fromEmail ? ` (via ${res.fromEmail})` : ''}. Valid for 10 minutes.`,
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send Gmail OTP.';
      setRegError(msg);
      if (msg.toLowerCase().includes('captcha')) {
        void loadCaptcha();
      }
      return false;
    } finally {
      setRegOtpSending(false);
    }
  };

  const handleStartRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const sent = await sendRegistrationOtpRequest();
    if (sent) {
      setRegOtp('');
      setRegVerificationToken('');
      setRegConfirmAccepted(false);
      setRegStep('otp');
    }
  };

  const handleVerifyRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    const otpDigits = regOtp.replace(/\D/g, '');
    if (otpDigits.length !== 6) {
      setRegError('Please enter the 6-digit OTP code sent to your Gmail.');
      return;
    }

    setRegOtpVerifying(true);
    try {
      const res = await apiFetch<{ ok: boolean; emailVerificationToken: string }>(
        '/api/auth/register/verify-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            cnic: regCnic.trim(),
            email: regEmail.trim(),
            otp: otpDigits,
          }),
        },
      );
      setRegVerificationToken(res.emailVerificationToken);
      setRegConfirmAccepted(false);
      setRegStep('confirm');
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setRegOtpVerifying(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');

    if (!regVerificationToken) {
      setRegError('Please verify your Gmail OTP first.');
      setRegStep('otp');
      return;
    }
    if (!regConfirmAccepted) {
      setRegError('Please check the confirmation box before final submission.');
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
          captchaToken: captcha?.token || '',
          captchaAnswer: captchaAnswer.trim(),
          emailVerificationToken: regVerificationToken,
        }),
      });

      setSubmittedApp({
        vendorCode: res.vendorCode,
        name: res.name,
        email: res.email,
      });
      setRegStep('form');
      setRegOtp('');
      setRegOtpSentInfo('');
      setRegVerificationToken('');
      setRegConfirmAccepted(false);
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
    setRegStep('form');
    setRegError('');
    setRegOtp('');
    setRegOtpSentInfo('');
    setRegVerificationToken('');
    setRegConfirmAccepted(false);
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
                mode === 'login' || mode === 'forgot'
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
                setLoginNotice('');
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
            <form
              method="post"
              autoComplete="on"
              onSubmit={handleLogin}
              className="p-6 space-y-4"
            >
              {loginNotice && (
                <div className="bg-emerald-50 border border-emerald-300 rounded p-3 flex items-start gap-2 text-xs text-emerald-950 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                  <span>{loginNotice}</span>
                </div>
              )}

              {savedLogin && (
                <div className="bg-emerald-50 border border-emerald-200 rounded p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-[#1a7a3a] uppercase tracking-wide">
                          Last Saved Login
                        </p>
                        <p className="text-xs font-bold text-neutral-900 truncate">
                          {savedLogin.displayName || 'Saved Account'}
                        </p>
                        <p className="text-[11px] font-mono text-neutral-700">
                          {savedLogin.cnicDisplay}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleForgetSavedLogin()}
                      className="text-[11px] font-semibold text-red-700 hover:underline shrink-0 cursor-pointer"
                    >
                      Forget / Change
                    </button>
                  </div>

                  {savedLogin.rememberToken && (
                    <button
                      type="button"
                      disabled={autoLoggingIn || loginBusy}
                      onClick={() => void runRememberTokenLogin(savedLogin)}
                      className="w-full py-2 px-3 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {autoLoggingIn
                        ? 'Auto-Signing In...'
                        : 'Quick Sign In with Saved Account'}
                    </button>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="portal-login-cnic"
                  className="block text-xs font-semibold text-neutral-800 mb-1.5"
                >
                  CNIC Number
                </label>
                <input
                  id="portal-login-cnic"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={loginCnic}
                  onChange={(e) => setLoginCnic(formatLoginCnic(e.target.value))}
                  placeholder="00000-*******-0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a] transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="portal-login-password"
                    className="block text-xs font-semibold text-neutral-800"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="text-xs font-bold text-[#1a7a3a] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <input
                  id="portal-login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter account password"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a] transition-colors"
                />
              </div>

              <div className="bg-neutral-50 border border-neutral-200 rounded p-3 space-y-2 text-xs">
                <label className="flex items-start gap-2 cursor-pointer text-neutral-800">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRememberMe(checked);
                      if (!checked) {
                        setAutoLoginChecked(false);
                      }
                    }}
                    className="mt-0.5 accent-[#1a7a3a] cursor-pointer"
                  />
                  <span>
                    <strong>Save Last Login</strong> (keeps CNIC ready &amp; allows browser
                    password autofill; you can change or forget anytime)
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer text-neutral-800">
                  <input
                    type="checkbox"
                    checked={autoLoginChecked}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAutoLoginChecked(checked);
                      if (checked) {
                        setRememberMe(true);
                      }
                    }}
                    className="mt-0.5 accent-[#1a7a3a] cursor-pointer"
                  />
                  <span>
                    <strong>Auto-Login automatically</strong> when opening this portal (still
                    enforces 1 active user at a time)
                  </span>
                </label>
              </div>

              {loginError && isPendingLoginError && (
                <div className="bg-amber-50 border border-amber-300 rounded p-3 flex items-start gap-2.5 text-xs text-amber-950">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Application Under Review</p>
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
                disabled={loginBusy || autoLoggingIn}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {autoLoggingIn
                  ? 'Auto-Signing In...'
                  : loginBusy
                  ? 'Signing In...'
                  : 'Sign In to Portal'}
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={handleForgotPasswordReset} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-neutral-900">
                    Reset Forgotten Password via Gmail OTP
                  </h2>
                  <p className="text-[11px] text-neutral-600 mt-0.5">
                    Enter your registered CNIC and Gmail to get a 6-digit OTP code on your Gmail.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setForgotError('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                  CNIC Number *
                </label>
                <input
                  type="text"
                  required
                  value={forgotCnic}
                  onChange={(e) => setForgotCnic(formatLoginCnic(e.target.value))}
                  placeholder="00000-*******-0"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                  Registered Gmail Address *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                  <button
                    type="button"
                    disabled={forgotOtpSending || forgotResetBusy}
                    onClick={() => void handleSendForgotOtp()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {forgotOtpSending ? 'Sending OTP...' : 'Send OTP'}
                  </button>
                </div>
              </div>

              {forgotOtpSentInfo && (
                <div className="bg-emerald-50 border border-emerald-300 rounded p-2.5 text-xs font-semibold text-[#1a7a3a]">
                  {forgotOtpSentInfo}
                </div>
              )}

              <div className="border-t border-neutral-200 pt-3 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-800 mb-1">
                    Enter 6-Digit Gmail OTP *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-48 px-3 py-2 text-sm font-mono tracking-[0.25em] text-center bg-white border border-emerald-400 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1">
                      New Password (min 6 chars) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      placeholder="Create new password"
                      className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1">
                      Confirm New Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                    />
                  </div>
                </div>
              </div>

              {forgotError && (
                <p className="text-xs text-red-700 font-semibold">{forgotError}</p>
              )}

              <button
                type="submit"
                disabled={forgotResetBusy}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {forgotResetBusy ? 'Resetting Password...' : 'Verify OTP & Change Password'}
              </button>
            </form>
          ) : submittedApp ? (
            <div className="p-6 space-y-4">
              <div className="bg-emerald-50 border border-emerald-300 rounded p-5 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-[#1a7a3a] mx-auto" />
                <h3 className="text-base font-bold text-neutral-900">
                  Application Submitted — Under Review
                </h3>
                <p className="text-xs text-neutral-700 leading-relaxed max-w-md mx-auto">
                  Your Private Vendor ID application and verification photos have been submitted and
                  are currently under review. Once review is complete, you can sign in using your
                  CNIC and password.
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
                    <span className="font-bold text-amber-700">Under Review</span>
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
          ) : regStep === 'otp' ? (
            <form onSubmit={handleVerifyRegisterOtp} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-neutral-900">
                    Step 2 of 3 — Verify Gmail OTP Code
                  </h2>
                  <p className="text-[11px] text-neutral-600 mt-0.5">
                    Enter the 6-digit verification code sent to{' '}
                    <strong className="font-mono">{regEmail.trim().toLowerCase()}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegStep('form');
                    setRegError('');
                    setRegVerificationToken('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Edit Details
                </button>
              </div>

              {regOtpSentInfo && (
                <div className="bg-emerald-50 border border-emerald-300 rounded p-3 flex items-start gap-2 text-xs font-semibold text-[#1a7a3a]">
                  <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{regOtpSentInfo}</span>
                </div>
              )}

              <div className="bg-neutral-50 border border-neutral-200 rounded p-4 space-y-3">
                <label className="block text-xs font-bold text-neutral-900">
                  Enter 6-Digit Gmail OTP *
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={regOtp}
                    onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-48 px-3 py-2.5 text-base font-mono tracking-[0.28em] text-center bg-white border border-emerald-500 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                  <button
                    type="button"
                    disabled={regOtpSending || regOtpVerifying}
                    onClick={() => void sendRegistrationOtpRequest()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-[#1a7a3a] bg-white border border-[#1a7a3a] rounded hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regOtpSending ? 'animate-spin' : ''}`} />
                    {regOtpSending ? 'Resending...' : 'Resend OTP'}
                  </button>
                </div>
              </div>

              {regError && <p className="text-xs text-red-700 font-semibold">{regError}</p>}

              <button
                type="submit"
                disabled={regOtpVerifying}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {regOtpVerifying
                  ? 'Verifying Gmail OTP...'
                  : 'Verify OTP & Open Final Confirmation'}
              </button>
            </form>
          ) : regStep === 'confirm' ? (
            <form onSubmit={handleRegister} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-neutral-900">
                    Step 3 of 3 — Confirm &amp; Submit Application
                  </h2>
                  <p className="text-[11px] text-neutral-600 mt-0.5">
                    Your Gmail OTP is verified. Review all details below and confirm to submit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegStep('form');
                    setRegError('');
                    setRegOtp('');
                    setRegVerificationToken('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Edit Details
                </button>
              </div>

              <div className="bg-emerald-50 border border-emerald-300 rounded p-3 flex items-center gap-2 text-xs font-bold text-[#14532d]">
                <CheckCircle2 className="w-4 h-4 text-[#1a7a3a] shrink-0" />
                <span>Gmail Verified via OTP: {regEmail.trim().toLowerCase()}</span>
              </div>

              <div className="bg-neutral-50 border border-neutral-200 rounded p-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-neutral-500 block">Applicant Full Name</span>
                    <strong className="text-neutral-900 block">{regName.trim()}</strong>
                    <span className="text-[10px] font-semibold text-amber-800">
                      Cannot be changed later
                    </span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">CNIC Number</span>
                    <strong className="font-mono text-neutral-900">{regCnic.trim()}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Mobile Phone Number</span>
                    <strong className="font-mono text-neutral-900">{regPhone.trim()}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Verified Gmail</span>
                    <strong className="font-mono text-neutral-900">
                      {regEmail.trim().toLowerCase()}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">City / District</span>
                    <strong className="text-neutral-900">
                      {CITY_CODES.find((c) => c.code === regCity)?.label || regCity}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Office / Tehsil Location</span>
                    <strong className="text-neutral-900">{regOffice.trim()}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-200">
                  <div>
                    <span className="text-[10px] text-neutral-500 block mb-1">Applicant Photo</span>
                    <img
                      src={photoImage}
                      alt="Applicant"
                      className="w-full h-16 object-cover rounded border border-neutral-300 bg-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block mb-1">CNIC Front</span>
                    <img
                      src={cnicFrontImage}
                      alt="CNIC Front"
                      className="w-full h-16 object-cover rounded border border-neutral-300 bg-white"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block mb-1">CNIC Back</span>
                    <img
                      src={cnicBackImage}
                      alt="CNIC Back"
                      className="w-full h-16 object-cover rounded border border-neutral-300 bg-white"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 bg-amber-50 border border-amber-300 rounded p-3 text-xs text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regConfirmAccepted}
                  onChange={(e) => setRegConfirmAccepted(e.target.checked)}
                  className="mt-0.5 accent-[#1a7a3a] cursor-pointer"
                />
                <span>
                  <strong>Final Confirmation:</strong> I confirm that all application details and
                  uploaded photos are genuine and accurate, and I understand that my{' '}
                  <strong>Vendor Name cannot be changed later</strong>. Submit my Private Vendor ID
                  application for verification review.
                </span>
              </label>

              {regError && <p className="text-xs text-red-700 font-semibold">{regError}</p>}

              <button
                type="submit"
                disabled={regBusy || !regConfirmAccepted}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {regBusy
                  ? 'Submitting Application...'
                  : 'Confirm & Submit Private ID Application'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStartRegisterOtp} className="p-6 space-y-4">
              <div className="flex items-start gap-2.5 bg-emerald-50/70 border border-emerald-200 rounded p-3 text-xs text-neutral-800">
                <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                <span>
                  Complete this <strong>Private Vendor ID Application</strong>. When you continue,
                  a <strong>6-digit OTP code</strong> will be sent to your{' '}
                  <strong>Gmail address</strong>, followed by a confirmation screen before final
                  submission.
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
                  <p className="text-[11px] font-semibold text-amber-800 mt-1">
                    Important: Enter your exact name — it cannot be changed later.
                  </p>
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
                    inputMode="numeric"
                    maxLength={11}
                    required
                    value={regPhone}
                    onChange={(e) =>
                      setRegPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="03001234567"
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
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
                    Mandatory Identity Photos (All 3 Required for Verification)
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
                disabled={regOtpSending || passwordMismatch}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {regOtpSending
                  ? 'Sending Gmail OTP...'
                  : 'Continue & Send Gmail OTP'}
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
                <strong>Verification Review Required:</strong> Your Applicant Photo and CNIC Front
                &amp; Back photos will be reviewed before your ID is enabled.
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
