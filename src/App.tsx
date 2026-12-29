import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  BellRing,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  Mail,
  Palette,
  Phone,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken, setOnUnauthorized } from './api';
import { PortalConfig, VendorNotification, VendorProfile } from './types';
import { AdminDashboardView, AdminSection } from './components/AdminDashboardView';
import { AdminNotificationBar } from './components/AdminNotificationBar';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IssueStampView } from './components/IssueStampView';
import { PublicQrVerifyPage } from './components/PublicQrVerifyPage';
import { VendorChallanView } from './components/VendorChallanView';
import { VendorHighValueView } from './components/VendorHighValueView';
import { VendorHistoryView } from './components/VendorHistoryView';
import { VendorProfileView } from './components/VendorProfileView';
import { VerifyStampView } from './components/VerifyStampView';

type PageId =
  | 'home'
  | 'challan-create'
  | 'challan-track'
  | 'big-stamps'
  | 'issue'
  | 'reports'
  | 'verify'
  | 'profile'
  | 'admin-challans'
  | 'admin-hv-challans'
  | 'admin-vendors'
  | 'admin-stamps'
  | 'admin-email'
  | 'admin-settings'
  | 'admin-rates'
  | 'admin-templates';

const INITIAL_CONFIG: PortalConfig = {
  portalName: 'e-Stamping',
  subTitle: 'PRIVATE ID — STAMP VENDOR PORTAL',
  helpline: '(042) 111-22-22-77 (Monday to Saturday 9:00 AM - 5:00 PM)',
  provincePrefix: 'PB',
  paymentMode: 'normal',
  bankName: 'JazzCash / Easypaisa / Meezan Bank',
  accountTitle: 'e-Stamping Treasury Account',
  accountNumber: '0300-0000000',
  iban: 'PK00MEZN0000000000000000',
  cardPaymentTitle: 'Online Debit / Credit Card Checkout',
  cardCheckoutUrl: '',
  howToPaySteps:
    '1. Select the number of Rs 100, Rs 200, and Rs 300 stamps you need to calculate your Total Payable amount.\n2. Click "Pay with Debit / Credit Card" (or use the merchant card checkout link provided) and complete payment for the exact Total Payable amount.\n3. Note down the Payment Reference / Auth ID from your card payment receipt.\n4. Enter your Cardholder Name / Last 4 Digits and Reference ID (or upload your receipt screenshot), then submit Challan 32-A for verification.',
  approvalNotice:
    'Uploading a slip is for proof only — transactions are manually verified (up to 2 days / 48 hours). Your requested stamp stock (Rs 100 / 200 / 300) will be credited once verification is complete.',
  instructions:
    'Scan the QR code printed above to pay the exact Total Payable amount, then upload your payment slip for proof only (verification takes up to 2 days / 48 hours).',
  contactEmail: 'estamp-support@vendor-portal.pk',
  rate100: 50,
  rate200: 100,
  rate300: 150,
  ratesUpdatedAt: '',
};

function getZameenVerifyIdFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const pathMatch = window.location.pathname.match(/^\/zameen\.gov\/([^/]+)\/?$/i);
  if (pathMatch && pathMatch[1]) {
    return decodeURIComponent(pathMatch[1]).trim();
  }
  const params = new URLSearchParams(window.location.search);
  return (params.get('verify') || '').trim();
}

function getSetupFlagFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('setup') === '1';
}

const ADMIN_DEEP_LINK_PAGES: ReadonlySet<PageId> = new Set([
  'admin-challans',
  'admin-hv-challans',
  'admin-vendors',
  'admin-stamps',
  'admin-email',
]);

function getAdminDeepLinkFromUrl(): PageId | null {
  if (typeof window === 'undefined') return null;
  const raw = (new URLSearchParams(window.location.search).get('page') || '').trim() as PageId;
  return ADMIN_DEEP_LINK_PAGES.has(raw) ? raw : null;
}

interface PortalTileProps {
  colorClass: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}

function PortalTile({
  colorClass,
  icon,
  title,
  description,
  onClick,
}: PortalTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3.5 text-left group cursor-pointer focus:outline-none p-2 rounded transition-colors hover:bg-white/45"
    >
      <div
        className={`relative w-[88px] h-[88px] rounded-full shrink-0 flex items-center justify-center text-white border-4 border-white shadow-[0_3px_8px_rgba(0,0,0,0.15)] transition-transform duration-150 group-hover:scale-105 ${colorClass}`}
      >
        {icon}
        <span className="absolute -right-0.5 bottom-0.5 w-[22px] h-[22px] rounded-full bg-[#f9b233] text-black flex items-center justify-center shadow-xs">
          <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
      </div>
      <div className="pt-1">
        <h3 className="text-[13px] font-bold text-[#222] leading-snug group-hover:text-[#1a7a3a] transition-colors">
          {title}
        </h3>
        <p className="text-[11px] text-[#666] mt-1 leading-relaxed">{description}</p>
      </div>
    </button>
  );
}

function PortalApp() {
  const zameenVerifyId = getZameenVerifyIdFromUrl();

  // Standalone QR Verification page (view-only zameen.gov details page)
  if (zameenVerifyId) {
    return <PublicQrVerifyPage stampId={zameenVerifyId} />;
  }

  const [booting, setBooting] = useState(true);
  const [role, setRole] = useState<'admin' | 'vendor' | null>(null);
  const [vendor, setVendor] = useState<VendorProfile | null>(null);
  const [config, setConfig] = useState<PortalConfig>(INITIAL_CONFIG);
  const [emailOtpRequired, setEmailOtpRequired] = useState(false);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [showBootstrap, setShowBootstrap] = useState(getSetupFlagFromUrl());
  const [justLoggedOut, setJustLoggedOut] = useState(false);

  const [page, setPage] = useState<PageId>('home');
  const [showPublicVerify, setShowPublicVerify] = useState(false);
  const [reportTab, setReportTab] = useState<'stock' | 'issuance'>('issuance');
  const [notifications, setNotifications] = useState<VendorNotification[]>([]);
  const [dismissingNotifId, setDismissingNotifId] = useState('');
  const [formDirty, setFormDirty] = useState(false);
  const [leavePrompt, setLeavePrompt] = useState<{
    title: string;
    message: string;
    onConfirmLeave: () => void;
  } | null>(null);

  const pageRef = useRef<PageId>(page);
  const publicVerifyRef = useRef(showPublicVerify);
  const formDirtyRef = useRef(formDirty);
  const pendingAdminPageRef = useRef<PageId | null>(getAdminDeepLinkFromUrl());
  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  useEffect(() => {
    publicVerifyRef.current = showPublicVerify;
  }, [showPublicVerify]);
  useEffect(() => {
    formDirtyRef.current = formDirty;
    if (!formDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [formDirty]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{
        config: PortalConfig;
        adminSetupRequired: boolean;
        emailOtpRequired?: boolean;
      }>('/api/config'),
      apiFetch<{
        role: 'admin' | 'vendor' | null;
        vendor: VendorProfile | null;
        notifications?: VendorNotification[];
      }>('/api/auth/me'),
    ])
      .then(([cfgRes, meRes]) => {
        if (!active) return;
        setConfig(cfgRes.config);
        setEmailOtpRequired(Boolean(cfgRes.emailOtpRequired));
        setAdminSetupRequired(cfgRes.adminSetupRequired);
        if (!cfgRes.adminSetupRequired) {
          setShowBootstrap(false);
        }
        if (!meRes.role) {
          setAuthToken(null);
        }
        setRole(meRes.role);
        setVendor(meRes.vendor);
        setNotifications(meRes.notifications || []);
      })
      .catch((err) => {
        console.error('Startup load error:', err);
      })
      .finally(() => {
        if (active) setBooting(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (role !== 'admin') return;
    const target = pendingAdminPageRef.current;
    if (!target) return;
    pendingAdminPageRef.current = null;
    setShowPublicVerify(false);
    setPage(target);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ portalPage: target, showPublicVerify: false }, '', '/');
    }
  }, [role]);

  useEffect(() => {
    setOnUnauthorized(() => {
      setJustLoggedOut(true);
      setRole(null);
      setVendor(null);
      setNotifications([]);
      setPage('home');
      setShowPublicVerify(false);
    });
    return () => setOnUnauthorized(null);
  }, []);

  useEffect(() => {
    if (!role) return;

    let closeSignalSent = false;

    const pingHeartbeat = () => {
      if (!getAuthToken()) return;
      void apiFetch<{
        ok: boolean;
        notifications?: VendorNotification[];
        config?: PortalConfig;
      }>('/api/auth/heartbeat', {
        method: 'POST',
        body: JSON.stringify({}),
      })
        .then((res) => {
          if (Array.isArray(res.notifications)) {
            setNotifications(res.notifications);
          }
          if (res.config) {
            setConfig(res.config);
          }
        })
        .catch(() => {});
    };

    const sendTabClose = () => {
      if (closeSignalSent) return;
      const token = getAuthToken();
      if (!token) return;
      closeSignalSent = true;
      try {
        void fetch('/api/auth/tab-close', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ token }),
        });
      } catch {
        // ignore network errors during unload
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        closeSignalSent = false;
        pingHeartbeat();
      }
    };

    const handlePageShow = () => {
      closeSignalSent = false;
      pingHeartbeat();
    };

    const intervalId = window.setInterval(pingHeartbeat, 20_000);
    window.addEventListener('pagehide', sendTabClose);
    window.addEventListener('beforeunload', sendTabClose);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', sendTabClose);
      window.removeEventListener('beforeunload', sendTabClose);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [role]);

  const applyNavigation = (next: PageId, nextPublicVerify?: boolean, pushHistory = true) => {
    const resolvedPublic =
      typeof nextPublicVerify === 'boolean' ? nextPublicVerify : publicVerifyRef.current;
    if (pushHistory && typeof window !== 'undefined') {
      const currentState = window.history.state as { portalPage?: PageId } | null;
      if (currentState?.portalPage !== next) {
        window.history.pushState(
          { portalPage: next, showPublicVerify: resolvedPublic },
          '',
        );
      }
    }
    setShowPublicVerify(resolvedPublic);
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (next === 'challan-create' || next === 'challan-track' || next === 'admin-settings') {
      void apiFetch<{ config: PortalConfig; emailOtpRequired?: boolean }>('/api/config')
        .then((cfgRes) => {
          setConfig(cfgRes.config);
          if (typeof cfgRes.emailOtpRequired === 'boolean') {
            setEmailOtpRequired(cfgRes.emailOtpRequired);
          }
        })
        .catch(() => {});
    }
  };

  const guardUnsavedThen = (action: () => void) => {
    if (formDirtyRef.current && (pageRef.current === 'issue' || pageRef.current === 'big-stamps')) {
      setLeavePrompt({
        title: 'Leave Stamp Form?',
        message:
          'Aap stamp ki details fill kar rahe hain. Kya aap waqai is page se wapas jana chahte hain ya details fill karna continue karna chahte hain?',
        onConfirmLeave: () => {
          formDirtyRef.current = false;
          setFormDirty(false);
          setLeavePrompt(null);
          action();
        },
      });
      return;
    }
    action();
  };

  const navigate = (next: PageId, nextPublicVerify?: boolean) => {
    if (next === pageRef.current && (nextPublicVerify === undefined || nextPublicVerify === publicVerifyRef.current)) {
      return;
    }
    guardUnsavedThen(() => applyNavigation(next, nextPublicVerify, true));
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialDeepLink = pendingAdminPageRef.current;
    if (!initialDeepLink) {
      window.history.replaceState({ portalPage: 'home', showPublicVerify: false }, '');
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { portalPage?: PageId; showPublicVerify?: boolean } | null;
      const targetPage: PageId = state?.portalPage || 'home';
      const targetPublic = Boolean(state?.showPublicVerify);

      if (formDirtyRef.current && (pageRef.current === 'issue' || pageRef.current === 'big-stamps')) {
        // Re-push current form page so browser stays put until user chooses Leave or Continue
        window.history.pushState(
          { portalPage: pageRef.current, showPublicVerify: publicVerifyRef.current },
          '',
        );
        setLeavePrompt({
          title: 'Leave Stamp Form?',
          message:
            'Aap stamp ki details fill kar rahe hain. Kya aap waqai is page se wapas jana chahte hain ya details fill karna continue karna chahte hain?',
          onConfirmLeave: () => {
            formDirtyRef.current = false;
            setFormDirty(false);
            setLeavePrompt(null);
            applyNavigation(targetPage, targetPublic, false);
          },
        });
        return;
      }

      if (targetPage !== pageRef.current || targetPublic !== publicVerifyRef.current) {
        applyNavigation(targetPage, targetPublic, false);
      } else if (pageRef.current !== 'home') {
        applyNavigation('home', false, false);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDismissNotification = async (notifId: string) => {
    setDismissingNotifId(notifId);
    try {
      const res = await apiFetch<{ ok: boolean; notifications: VendorNotification[] }>(
        `/api/vendor/notifications/${encodeURIComponent(notifId)}/dismiss`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      setNotifications(res.notifications || []);
    } catch {
      // ignore transient error
    } finally {
      setDismissingNotifId('');
    }
  };

  const handleLogOff = async () => {
    setJustLoggedOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setRole(null);
    setVendor(null);
    setNotifications([]);
    setPage('home');
    setShowPublicVerify(false);
  };

  const breadcrumbLabel: Record<PageId, string> = {
    home: '',
    'challan-create': 'Generate Challan 32-A (Private ID)',
    'challan-track': 'Track & Re-print Challan 32-A',
    'big-stamps': 'High-Value Stamp Challans (500+)',
    issue: 'Generate E-Stamp',
    reports: 'Reports & Issued Register',
    verify: 'Verify / Re-print Issued E-Stamp',
    profile: 'Private ID Profile & Password',
    'admin-challans': 'Challan Approvals & Slips',
    'admin-hv-challans': 'High-Value Challans (500+)',
    'admin-vendors': 'Vendor Management & Stock',
    'admin-stamps': 'All Issued E-Stamps',
    'admin-email': 'Gmail Rotation & Email Alerts',
    'admin-settings': 'Payment & Portal Settings',
    'admin-rates': 'Stamp Rates & Notifications',
    'admin-templates': 'E-Stamp Template Editor',
  };

  const adminSection: AdminSection =
    page === 'admin-hv-challans'
      ? 'hv-challans'
      : page === 'admin-vendors'
      ? 'vendors'
      : page === 'admin-stamps'
      ? 'stamps'
      : page === 'admin-email'
      ? 'email'
      : page === 'admin-settings'
      ? 'settings'
      : page === 'admin-rates'
      ? 'rates'
      : page === 'admin-templates'
      ? 'templates'
      : 'challans';

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f5f6] text-[#333333]">
      {/* Helpline Utility Bar (Hh.html style) */}
      <div className="no-print bg-[#e8e8e8] text-[11px] px-4 sm:px-6 py-1.5 border-b border-[#d6d6d6]">
        <div className="max-w-[1060px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 text-[#111] truncate">
            <Phone className="w-3 h-3 shrink-0 text-[#1a7a3a]" />
            <span>
              <b>HELPLINE: {config.helpline}</b>
            </span>
          </div>
          <span className="hidden sm:inline font-bold text-[#1a7a3a] whitespace-nowrap shrink-0">
            PRIVATE VENDOR ID
          </span>
        </div>
      </div>

      {/* Header */}
      <header className="no-print bg-[#1a7a3a] text-white px-4 sm:px-6 py-3">
        <div className="max-w-[1060px] mx-auto flex items-start justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="text-left cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
          >
            <div className="text-[28px] sm:text-[32px] font-black leading-none tracking-tight">
              {config.portalName}
            </div>
            <small className="block text-[10px] font-normal tracking-wide uppercase opacity-95 mt-1">
              PRIVATE VENDOR ID PORTAL
            </small>
          </button>

          <div className="text-right text-[11px] leading-[1.65] shrink-0">
            {role === 'vendor' && vendor ? (
              <>
                <div>
                  Hello <b>{vendor.vendorCode}</b> · {vendor.name}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      guardUnsavedThen(() => {
                        setReportTab('issuance');
                        applyNavigation('reports', false, true);
                      });
                    }}
                    className="hover:underline cursor-pointer opacity-95"
                  >
                    Issued Reports
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('profile', false)}
                    className="hover:underline cursor-pointer opacity-95"
                  >
                    Profile &amp; Password
                  </button>
                  <button
                    type="button"
                    onClick={() => guardUnsavedThen(() => void handleLogOff())}
                    className="font-bold hover:underline cursor-pointer"
                  >
                    Log off
                  </button>
                </div>
              </>
            ) : role === 'admin' ? (
              <>
                <div>
                  Hello <b>Portal Administrator</b>
                </div>
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('home', false)}
                    className="hover:underline cursor-pointer opacity-95"
                  >
                    Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={handleLogOff}
                    className="font-bold hover:underline cursor-pointer"
                  >
                    Log off
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('home', false)}
                  className="hover:underline cursor-pointer font-semibold"
                >
                  Private ID Sign In
                </button>
                <span>|</span>
                <button
                  type="button"
                  onClick={() => navigate('verify', true)}
                  className="hover:underline cursor-pointer font-semibold"
                >
                  Verify E-Stamp
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Breadcrumb Strip (Hh.html style) */}
      <div className="no-print max-w-[1060px] w-full mx-auto px-4 sm:px-6 pt-3 pb-1 text-[13px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="text-[#1a7a3a] font-semibold hover:underline cursor-pointer"
          >
            Home
          </button>
          {page !== 'home' && breadcrumbLabel[page] && (
            <span className="text-[#555]"> &gt; {breadcrumbLabel[page]}</span>
          )}
        </div>

        {page !== 'home' && (role || showPublicVerify) && (
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="text-[13px] text-[#1a7a3a] font-semibold hover:underline cursor-pointer"
          >
            ← Back to Home
          </button>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1060px] w-full mx-auto px-3 sm:px-5 py-3 pb-6">
        {booting ? (
          <div className="bg-white border border-[#ddd] rounded p-10 text-center text-sm text-neutral-600">
            Loading portal...
          </div>
        ) : !role ? (
          showPublicVerify || page === 'verify' ? (
            <div className="space-y-4">
              <h1 className="no-print text-center text-[22px] sm:text-[24px] font-bold text-[#222]">
                Verify / Re-print Issued E-Stamp
              </h1>
              <VerifyStampView
                lang="en"
                stampTemplate={config.lowStampTemplate}
                highStampTemplate={config.highStampTemplate}
              />
            </div>
          ) : (
            <div className="space-y-5 pt-1">
              <div className="text-center max-w-2xl mx-auto">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-[#222]">
                  Stamp Vendor Management Portal
                </h1>
                <p className="text-xs text-[#555] mt-1">
                  Private Vendor ID Sign In — Enter your registered CNIC and password, or register a
                  new Private Vendor ID.
                </p>
              </div>

              <AuthView
                showBootstrap={showBootstrap && adminSetupRequired}
                skipAutoLogin={justLoggedOut}
                onAuthenticated={(nextRole, nextVendor, nextNotifications) => {
                  setJustLoggedOut(false);
                  setRole(nextRole);
                  setVendor(nextVendor);
                  setNotifications(nextNotifications || []);
                  setShowBootstrap(false);
                  setPage('home');
                  void apiFetch<{ config: PortalConfig; emailOtpRequired?: boolean }>('/api/config')
                    .then((cfgRes) => {
                      setConfig(cfgRes.config);
                      if (typeof cfgRes.emailOtpRequired === 'boolean') {
                        setEmailOtpRequired(cfgRes.emailOtpRequired);
                      }
                    })
                    .catch(() => {});
                }}
                onAdminClaimed={() => {
                  setJustLoggedOut(false);
                  setAdminSetupRequired(false);
                  setShowBootstrap(false);
                }}
                onCloseBootstrap={() => setShowBootstrap(false)}
              />

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowPublicVerify(true);
                    navigate('verify');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1a7a3a] hover:underline cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  Verify an Issued E-Stamp Online
                </button>
              </div>
            </div>
          )
        ) : role === 'vendor' && vendor ? (
          <div className="space-y-4">
            {notifications.length > 0 && (
              <div className="no-print max-w-[1000px] mx-auto space-y-3">
                {notifications.map((notif) => (
                  <div
                    key={notif.id}
                    role="status"
                    className="bg-white border border-[#1a7a3a] rounded-md p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <BellRing className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-[#1a7a3a]">{notif.title}</h2>
                            {notif.createdDisplay && (
                              <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
                                · {notif.createdDisplay}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-800 leading-relaxed">
                            {notif.message}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                        <button
                          type="button"
                          disabled={dismissingNotifId === notif.id}
                          onClick={() => void handleDismissNotification(notif.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          {dismissingNotifId === notif.id ? 'Dismissing...' : 'Dismiss'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {page === 'home' ? (
              <div className="pt-2 pb-6">
                <h1 className="text-center text-[22px] sm:text-[24px] font-bold text-[#222] mb-5">
                  Stamp Vendor Management Portal
                </h1>

                {vendor.warningMessage && (
                  <div className="max-w-[1000px] mx-auto mb-6 bg-red-50 border border-red-300 rounded p-4 flex items-start gap-3 text-red-950">
                    <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-sm text-red-800">
                        Official Portal Warning Notice
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-red-900">
                        {vendor.warningMessage}
                      </p>
                    </div>
                  </div>
                )}

                {/* Clean 3-Column Circular Grid matching Hh.html — NO front-page table */}
                <div className="max-w-[1000px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-7">
                  <PortalTile
                    colorClass="bg-[#1da851]"
                    icon={<FileSpreadsheet className="w-9 h-9" />}
                    title="Generate Challan 32-A"
                    description="Generate official Challan Form 32-A to add Rs 100, 200 & 300 e-Stamps"
                    onClick={() => navigate('challan-create')}
                  />
                <PortalTile
                  colorClass="bg-[#1aa3b8]"
                  icon={<Printer className="w-9 h-9" />}
                  title="Track & Re-print Challan 32-A"
                  description="Check review status, search by Challan ID/TID, or re-print Challan Form 32-A"
                  onClick={() => navigate('challan-track')}
                />
                <PortalTile
                  colorClass="bg-[#d9b77c]"
                  icon={<FilePlus2 className="w-9 h-9" />}
                  title="Generate E-Stamp"
                  description="Generate Rs 100, 200 & 300 E-Stamps with QR verification and A4 PDF download"
                  onClick={() => navigate('issue')}
                />
                <PortalTile
                  colorClass="bg-[#e6c85a]"
                  icon={<BarChart3 className="w-9 h-9" />}
                  title="Reports & Issued Register"
                  description="Search and download issued e-Stamps by CNIC, Stamp ID, or Date"
                  onClick={() => {
                    setReportTab('issuance');
                    navigate('reports');
                  }}
                />
                <PortalTile
                  colorClass="bg-[#2f9de0]"
                  icon={<Search className="w-9 h-9" />}
                  title="Verify/Re-print Issued E-Stamp"
                  description="Verify or Re-print existing Issued E-Stamp"
                  onClick={() => navigate('verify')}
                />
                <PortalTile
                  colorClass="bg-[#b01e5e]"
                  icon={<UserCog className="w-9 h-9" />}
                  title="Private ID Profile & Password"
                  description="View Private Vendor ID details, update mobile number, office location, or password"
                  onClick={() => navigate('profile')}
                />
                {Boolean(vendor.highValueEnabled) && (
                  <PortalTile
                    colorClass="bg-[#145c2c]"
                    icon={<Banknote className="w-9 h-9" />}
                    title="High-Value Stamps (500+)"
                    description="Generate Rs 500, 1000, 1200 & 3000+ Challan 32-A with Party OTP verification and issue stamps"
                    onClick={() => navigate('big-stamps')}
                  />
                )}
              </div>
            </div>
          ) : page === 'challan-create' ? (
            <VendorChallanView
              vendor={vendor}
              config={config}
              lang="en"
              initialMode="create"
            />
          ) : page === 'challan-track' ? (
            <VendorChallanView
              vendor={vendor}
              config={config}
              lang="en"
              initialMode="track"
            />
          ) : page === 'big-stamps' && vendor.highValueEnabled ? (
            <VendorHighValueView
              vendor={vendor}
              stampTemplate={config.highStampTemplate}
              paymentTillId={config.showPaymentTillId ? config.paymentTillId : ''}
              onDirtyChange={setFormDirty}
            />
          ) : page === 'issue' ? (
            <IssueStampView
              vendor={vendor}
              emailOtpRequired={emailOtpRequired}
              stampTemplate={config.lowStampTemplate}
              onDirtyChange={setFormDirty}
              onVendorUpdated={setVendor}
              onGoToChallan={() => navigate('challan-create')}
            />
          ) : page === 'reports' ? (
            <VendorHistoryView
              vendor={vendor}
              lang="en"
              initialTab={reportTab}
              stampTemplate={config.lowStampTemplate}
              onVendorUpdated={setVendor}
            />
          ) : page === 'verify' ? (
            <VerifyStampView
              lang="en"
              stampTemplate={config.lowStampTemplate}
              highStampTemplate={config.highStampTemplate}
            />
          ) : page === 'profile' ? (
            <VendorProfileView
              vendor={vendor}
              lang="en"
              onUpdated={setVendor}
            />
          ) : null}
          </div>
        ) : role === 'admin' ? (
          <div>
            <AdminNotificationBar onNavigate={(target) => navigate(target)} />
            {page === 'home' ? (
            <div className="pt-2 pb-6">
              <h1 className="text-center text-[22px] sm:text-[24px] font-bold text-[#222] mb-5">
                Stamp Vendor Management Portal — Administration
              </h1>

              <div className="max-w-[1000px] mx-auto mb-7 bg-white border border-neutral-200 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-xs">
                  <Tag className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-bold text-neutral-900">Current Stamp Challan Rates:</span>{' '}
                    <span className="font-mono tabular-nums text-neutral-700">
                      Rs 100 → <strong>Rs {config.rate100 ?? 50}</strong> · Rs 200 →{' '}
                      <strong>Rs {config.rate200 ?? 100}</strong> · Rs 300 →{' '}
                      <strong>Rs {config.rate300 ?? 150}</strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('admin-rates')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Tag className="w-3.5 h-3.5" />
                  Update Stamp Rates &amp; Notify Vendors
                </button>
              </div>

              <div className="max-w-[1000px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-7">
                <PortalTile
                  colorClass="bg-[#1da851]"
                  icon={<Wallet className="w-9 h-9" />}
                  title="Challan Approvals & Payment Slips"
                  description="Verify vendor TIDs & uploaded payment slips and credit 100/200/300 stamp stock"
                  onClick={() => navigate('admin-challans')}
                />
                <PortalTile
                  colorClass="bg-[#b01e5e]"
                  icon={<Users className="w-9 h-9" />}
                  title="Vendors & Stamp Stock"
                  description="Manage registered Private Vendor IDs and add stock directly"
                  onClick={() => navigate('admin-vendors')}
                />
                <PortalTile
                  colorClass="bg-[#2f9de0]"
                  icon={<ShieldCheck className="w-9 h-9" />}
                  title="All Issued E-Stamps"
                  description="Search by CNIC, Serial #, or Date across all vendors"
                  onClick={() => navigate('admin-stamps')}
                />
                <PortalTile
                  colorClass="bg-[#d9b77c]"
                  icon={<Settings className="w-9 h-9" />}
                  title="Payment & Portal Settings"
                  description="Switch Normal vs Card Payment mode, account details, 2-day notice & Admin ID"
                  onClick={() => navigate('admin-settings')}
                />
                <PortalTile
                  colorClass="bg-[#e6c85a]"
                  icon={<Mail className="w-9 h-9" />}
                  title="Gmail Rotation & Email Alerts"
                  description="Add 6-7 Gmail App Passwords for rotating OTP codes, approval notices, and receipts"
                  onClick={() => navigate('admin-email')}
                />
                <PortalTile
                  colorClass="bg-[#1aa3b8]"
                  icon={<FileCheck2 className="w-9 h-9" />}
                  title="Verify/Re-print Issued E-Stamp"
                  description="Verify or Re-print existing Issued E-Stamp"
                  onClick={() => navigate('verify')}
                />
                <PortalTile
                  colorClass="bg-[#145c2c]"
                  icon={<Banknote className="w-9 h-9" />}
                  title="High-Value Challans (500+)"
                  description="Review Rs 500, 1000, 1200 & 3000+ payment proofs and mark Paid for unlocked vendors"
                  onClick={() => navigate('admin-hv-challans')}
                />
                <PortalTile
                  colorClass="bg-[#5b4b8a]"
                  icon={<Palette className="w-9 h-9" />}
                  title="E-Stamp Template Editor"
                  description="Customize logo, watermark, opacity, QR position, headings & Urdu note for Low & High value stamps"
                  onClick={() => navigate('admin-templates')}
                />
              </div>
            </div>
          ) : page === 'verify' ? (
            <VerifyStampView
              lang="en"
              stampTemplate={config.lowStampTemplate}
              highStampTemplate={config.highStampTemplate}
            />
          ) : (
            <AdminDashboardView
              section={adminSection}
              config={config}
              lang="en"
              onConfigUpdated={setConfig}
              onEmailOtpRequiredChange={setEmailOtpRequired}
            />
          )}
          </div>
        ) : null}
      </main>

      {/* Leave / Continue Confirmation Modal for Unsaved Stamp Form */}
      {leavePrompt && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border-2 border-[#1a7a3a] rounded-md max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-neutral-900">
                  {leavePrompt.title}
                </h2>
                <p className="text-xs text-neutral-700 leading-relaxed">
                  {leavePrompt.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-200">
              <button
                type="button"
                onClick={() => setLeavePrompt(null)}
                className="px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                Continue Filling
              </button>
              <button
                type="button"
                onClick={() => leavePrompt.onConfirmLeave()}
                className="px-4 py-2 text-xs font-bold text-red-700 bg-red-50 border border-red-300 rounded hover:bg-red-100 cursor-pointer"
              >
                Leave Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer matching Hh.html (#6e6e6e) */}
      <footer className="no-print bg-[#6e6e6e] text-white py-6 px-4 sm:px-6 mt-auto">
        <div className="max-w-[1000px] mx-auto grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div>
            <b className="block text-sm mb-2">About Us</b>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="block hover:underline cursor-pointer mb-1"
            >
              {config.portalName}
            </button>
            <span className="block opacity-90">Private Vendor ID Portal</span>
          </div>
          <div>
            <b className="block text-sm mb-2">Help</b>
            <button
              type="button"
              onClick={() => {
                setShowPublicVerify(true);
                navigate('verify');
              }}
              className="block hover:underline cursor-pointer mb-1"
            >
              Online Stamp Verification
            </button>
            {adminSetupRequired && !role && (
              <button
                type="button"
                onClick={() => {
                  setShowPublicVerify(false);
                  setShowBootstrap(true);
                }}
                className="block hover:underline cursor-pointer opacity-85"
              >
                Initial System Setup
              </button>
            )}
          </div>
          <div>
            <b className="block text-sm mb-2">Contact Us</b>
            <span className="block opacity-90">{config.contactEmail}</span>
            <span className="block opacity-90 mt-1">{config.helpline}</span>
          </div>
        </div>
        <div className="text-center text-[11px] opacity-80 mt-5">
          © {config.portalName} — Private Vendor ID Portal
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalApp />
    </ErrorBoundary>
  );
}
