import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BellRing,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  Mail,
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
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IssueStampView } from './components/IssueStampView';
import {
  HomeQuickInfoStrip,
  PrivacyPolicyView,
  PublicCheckoutView,
  PublicContactView,
  PublicRoutePath,
  RefundPolicyView,
  ServicesCatalogSection,
  TermsPolicyView,
  WorkflowStepsSection,
} from './components/PublicPortalPages';
import { PublicQrVerifyPage } from './components/PublicQrVerifyPage';
import { VendorChallanView } from './components/VendorChallanView';
import { VendorHistoryView } from './components/VendorHistoryView';
import { VendorProfileView } from './components/VendorProfileView';
import { VerifyStampView } from './components/VerifyStampView';

type PageId =
  | 'home'
  | 'challan-create'
  | 'challan-track'
  | 'issue'
  | 'reports'
  | 'verify'
  | 'profile'
  | 'admin-challans'
  | 'admin-vendors'
  | 'admin-stamps'
  | 'admin-email'
  | 'admin-settings'
  | 'admin-rates';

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
    '1. Deposit the exact Total Payable PKR amount printed on this Challan 32-A using the bank/account details or QR code shown above.\n2. Return to the Track Challan 32-A page and click "Pay Challan 32-A" to complete online card checkout or record your payment reference / receipt.\n3. Verified online card payments credit your stamp stock automatically. Manual deposit proofs enter review (up to 48 hours).',
  approvalNotice:
    'Your payment submission goes under review (up to 2 working days / 48 hours). Your requested stamp stock (Rs 100 / 200 / 300) will be credited once review is complete.',
  instructions:
    'Private ID Rate Schedule: Check current rates shown on the Challan 32-A table. Send the exact Total Payable amount to the account above, then enter your Transaction ID (TID) and/or upload your payment slip.',
  contactEmail: 'estamp-support@vendor-portal.pk',
  businessAddress: 'Service Facilitation Desk, Multan, Punjab, Pakistan',
  businessHours: 'Monday to Saturday, 9:00 AM – 5:00 PM (PKT)',
  rate100: 50,
  rate200: 100,
  rate300: 150,
  ratesUpdatedAt: '',
};

const PUBLIC_PATHS: PublicRoutePath[] = [
  '/',
  '/login',
  '/services',
  '/checkout',
  '/verify',
  '/contact',
  '/privacy-policy',
  '/refund-policy',
  '/terms',
];

function getInitialPublicPath(): PublicRoutePath {
  if (typeof window === 'undefined') return '/';
  const clean = window.location.pathname.replace(/\/+$/, '') || '/';
  return (PUBLIC_PATHS as string[]).includes(clean) ? (clean as PublicRoutePath) : '/';
}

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
  const [publicPath, setPublicPath] = useState<PublicRoutePath>(getInitialPublicPath);
  const [activeInfoPath, setActiveInfoPath] = useState<
    '/privacy-policy' | '/refund-policy' | '/terms' | '/contact' | null
  >(() => {
    const p = getInitialPublicPath();
    return p === '/privacy-policy' || p === '/refund-policy' || p === '/terms' || p === '/contact'
      ? p
      : null;
  });
  const [showPublicVerify, setShowPublicVerify] = useState(getInitialPublicPath() === '/verify');
  const [reportTab, setReportTab] = useState<'stock' | 'issuance'>('stock');
  const [notifications, setNotifications] = useState<VendorNotification[]>([]);
  const [dismissingNotifId, setDismissingNotifId] = useState('');

  useEffect(() => {
    const handlePop = () => {
      const next = getInitialPublicPath();
      setPublicPath(next);
      setShowPublicVerify(next === '/verify');
      if (
        next === '/privacy-policy' ||
        next === '/refund-policy' ||
        next === '/terms' ||
        next === '/contact'
      ) {
        setActiveInfoPath(next);
      } else {
        setActiveInfoPath(null);
      }
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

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
    if (role !== 'vendor' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('challan_paid') || params.get('challan_cancel')) {
      setActiveInfoPath(null);
      setPage('challan-track');
    }
  }, [role]);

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

  const navigate = (next: PageId) => {
    setPage(next);
    setActiveInfoPath(null);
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

  const navigatePublic = (next: PublicRoutePath) => {
    setPublicPath(next);
    setShowPublicVerify(next === '/verify');
    if (
      next === '/privacy-policy' ||
      next === '/refund-policy' ||
      next === '/terms' ||
      next === '/contact'
    ) {
      setActiveInfoPath(next);
    } else {
      setActiveInfoPath(null);
      if (next === '/verify') {
        setPage('verify');
      } else {
        setPage('home');
      }
    }
    if (typeof window !== 'undefined' && window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
    setActiveInfoPath(null);
    setPublicPath('/');
    setShowPublicVerify(false);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  const breadcrumbLabel: Record<PageId, string> = {
    home: '',
    'challan-create': 'Generate Challan 32-A (Private ID)',
    'challan-track': 'Track & Re-print Challan 32-A',
    issue: 'Low Denomination Stamp Issuance',
    reports: 'Private ID Stock & Reports',
    verify: 'Verify / Re-print Issued Stamp',
    profile: 'Private ID Profile & Password',
    'admin-challans': 'Challan Approvals & Slips',
    'admin-vendors': 'Vendor Management & Stock',
    'admin-stamps': 'All Issued E-Stamps',
    'admin-email': 'Gmail Rotation & Email Alerts',
    'admin-settings': 'Payment & Portal Settings',
    'admin-rates': 'Stamp Rates & Notifications',
  };

  const adminSection: AdminSection =
    page === 'admin-vendors'
      ? 'vendors'
      : page === 'admin-stamps'
      ? 'stamps'
      : page === 'admin-email'
      ? 'email'
      : page === 'admin-settings'
      ? 'settings'
      : page === 'admin-rates'
      ? 'rates'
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

      {/* Topbar (Hh.html green header) */}
      <header className="no-print bg-[#1a7a3a] text-white px-4 sm:px-6 py-3">
        <div className="max-w-[1060px] mx-auto flex items-start justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              if (role) {
                setActiveInfoPath(null);
                setShowPublicVerify(false);
                navigate('home');
              } else {
                navigatePublic('/');
              }
            }}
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
                      setReportTab('stock');
                      navigate('reports');
                    }}
                    className="hover:underline cursor-pointer opacity-95"
                  >
                    Private ID Stock &amp; Reports
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('profile')}
                    className="hover:underline cursor-pointer opacity-95"
                  >
                    Profile &amp; Password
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
            ) : role === 'admin' ? (
              <>
                <div>
                  Hello <b>Portal Administrator</b>
                </div>
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('home')}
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
              <nav
                aria-label="Primary Navigation"
                className="flex flex-wrap items-center justify-end gap-x-3.5 gap-y-1 pt-1"
              >
                <button
                  type="button"
                  onClick={() => navigatePublic('/services')}
                  className="hover:underline cursor-pointer font-semibold"
                >
                  Stamp Schedule
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('/verify')}
                  className="hover:underline cursor-pointer font-semibold"
                >
                  Verify e-Stamp
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('/contact')}
                  className="hover:underline cursor-pointer font-semibold"
                >
                  Contact
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('/')}
                  className="px-2.5 py-1 bg-white text-[#1a7a3a] rounded hover:bg-neutral-100 cursor-pointer font-bold"
                >
                  Sign In
                </button>
              </nav>
            )}
          </div>
        </div>
      </header>

      {/* Breadcrumb Strip (Hh.html style) */}
      <div className="no-print max-w-[1060px] w-full mx-auto px-4 sm:px-6 pt-3 pb-1 text-[13px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={() => {
              if (role) {
                setActiveInfoPath(null);
                setShowPublicVerify(false);
                navigate('home');
              } else {
                navigatePublic('/');
              }
            }}
            className="text-[#1a7a3a] font-semibold hover:underline cursor-pointer"
          >
            Home
          </button>
          {activeInfoPath ? (
            <span className="text-[#555]">
              {' '}
              &gt;{' '}
              {activeInfoPath === '/privacy-policy'
                ? 'Privacy Policy'
                : activeInfoPath === '/refund-policy'
                ? 'Refund, Return & Cancellation Policy'
                : activeInfoPath === '/terms'
                ? 'Terms & Conditions'
                : 'Contact Us'}
            </span>
          ) : !role && publicPath !== '/' ? (
            <span className="text-[#555]">
              {' '}
              &gt;{' '}
              {publicPath === '/services'
                ? 'Stamp Schedule & Rates'
                : publicPath === '/checkout'
                ? 'Fee Calculator & Preview'
                : publicPath === '/verify'
                ? 'Verify e-Stamp'
                : 'Private ID Sign In'}
            </span>
          ) : (
            page !== 'home' &&
            breadcrumbLabel[page] && (
              <span className="text-[#555]"> &gt; {breadcrumbLabel[page]}</span>
            )
          )}
        </div>

        {page !== 'home' && (role || showPublicVerify) && (
          <button
            type="button"
            onClick={() => {
              setShowPublicVerify(false);
              navigate('home');
            }}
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
        ) : activeInfoPath === '/privacy-policy' ? (
          <PrivacyPolicyView config={config} onNavigate={navigatePublic} />
        ) : activeInfoPath === '/refund-policy' ? (
          <RefundPolicyView config={config} onNavigate={navigatePublic} />
        ) : activeInfoPath === '/terms' ? (
          <TermsPolicyView config={config} onNavigate={navigatePublic} />
        ) : activeInfoPath === '/contact' ? (
          <PublicContactView config={config} />
        ) : !role ? (
          showPublicVerify || page === 'verify' || publicPath === '/verify' ? (
            <div className="space-y-4">
              <h1 className="no-print text-center text-[22px] sm:text-[24px] font-bold text-[#222]">
                Verify / Re-print Issued Low Denomination Stamp
              </h1>
              <VerifyStampView lang="en" />
            </div>
          ) : publicPath === '/services' ? (
            <div className="space-y-6 pt-1">
              <ServicesCatalogSection config={config} onNavigate={navigatePublic} />
              <WorkflowStepsSection />
            </div>
          ) : publicPath === '/checkout' ? (
            <div className="pt-1">
              <PublicCheckoutView config={config} onNavigate={navigatePublic} />
            </div>
          ) : (
            <div className="space-y-6 pt-2 pb-4">
              <div className="text-center max-w-2xl mx-auto">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-[#222]">
                  Private Vendor ID Sign In &amp; Registration
                </h1>
                <p className="text-xs text-[#555] mt-1">
                  Sign in with your registered CNIC and password, or register a new Private Vendor
                  ID to generate Challan 32-A and issue QR-verified e-Stamps.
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
                  setActiveInfoPath(null);
                  setPublicPath('/');
                  const hasSafepayReturn =
                    typeof window !== 'undefined' &&
                    (new URLSearchParams(window.location.search).has('challan_paid') ||
                      new URLSearchParams(window.location.search).has('challan_cancel'));
                  setPage(nextRole === 'vendor' && hasSafepayReturn ? 'challan-track' : 'home');
                  if (
                    typeof window !== 'undefined' &&
                    !hasSafepayReturn &&
                    window.location.pathname !== '/'
                  ) {
                    window.history.pushState({}, '', '/');
                  }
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

              {publicPath !== '/login' && (
                <HomeQuickInfoStrip config={config} onNavigate={navigatePublic} />
              )}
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
                          onClick={() => navigate('challan-create')}
                          className="px-3 py-1.5 text-xs font-semibold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer whitespace-nowrap"
                        >
                          View Challan Rates
                        </button>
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

                    {notif.meta?.newRates && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-neutral-200 text-xs font-mono tabular-nums">
                        {([100, 200, 300] as const).map((denom) => {
                          const oldRate = notif.meta?.oldRates?.[denom];
                          const newRate = notif.meta?.newRates?.[denom];
                          return (
                            <div
                              key={denom}
                              className="bg-[#f4fbf6] border border-[#d6ebd9] rounded px-3 py-2 flex items-center justify-between"
                            >
                              <span className="font-sans font-semibold text-neutral-800">
                                Rs {denom}/- Stamp
                              </span>
                              <span>
                                {oldRate !== undefined &&
                                newRate !== undefined &&
                                oldRate !== newRate ? (
                                  <>
                                    <span className="line-through text-neutral-400 mr-1.5">
                                      Rs {oldRate}
                                    </span>
                                    <strong className="text-[#1a7a3a]">Rs {newRate}/-</strong>
                                  </>
                                ) : (
                                  <strong className="text-[#1a7a3a]">Rs {newRate}/-</strong>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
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
                    title="Generate Challan 32-A (Private ID)"
                    description={`Generate Challan Form 32-A at current rates (Rs ${config.rate100 ?? 50} / ${config.rate200 ?? 100} / ${config.rate300 ?? 150}) to add Rs 100, 200 & 300 stock`}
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
                  title="Low Denomination Stamp Issuance"
                  description="Issue Rs 100, 200 & 300 Stamps with serial verification & sequential register"
                  onClick={() => navigate('issue')}
                />
                <PortalTile
                  colorClass="bg-[#e6c85a]"
                  icon={<BarChart3 className="w-9 h-9" />}
                  title="Private ID Stock & Reports"
                  description="View stamp stock summary and search issued stamp register by CNIC, Serial #, or Date"
                  onClick={() => {
                    setReportTab('stock');
                    navigate('reports');
                  }}
                />
                <PortalTile
                  colorClass="bg-[#2f9de0]"
                  icon={<Search className="w-9 h-9" />}
                  title="Verify/Re-print Issued Stamp"
                  description="Verify or Re-print existing Issued Low Denomination Stamp"
                  onClick={() => navigate('verify')}
                />
                <PortalTile
                  colorClass="bg-[#b01e5e]"
                  icon={<UserCog className="w-9 h-9" />}
                  title="Private ID Profile & Password"
                  description="View Private Vendor ID details, update mobile number, office location, or password"
                  onClick={() => navigate('profile')}
                />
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
          ) : page === 'issue' ? (
            <IssueStampView
              vendor={vendor}
              emailOtpRequired={emailOtpRequired}
              onVendorUpdated={setVendor}
              onGoToChallan={() => navigate('challan-create')}
            />
          ) : page === 'reports' ? (
            <VendorHistoryView
              vendor={vendor}
              lang="en"
              initialTab={reportTab}
              onVendorUpdated={setVendor}
            />
          ) : page === 'verify' ? (
            <VerifyStampView lang="en" />
          ) : page === 'profile' ? (
            <VendorProfileView
              vendor={vendor}
              lang="en"
              onUpdated={setVendor}
            />
          ) : null}
          </div>
        ) : role === 'admin' ? (
          page === 'home' ? (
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
                  title="Verify/Re-print Issued Stamp"
                  description="Verify or Re-print existing Issued Low Denomination Stamp"
                  onClick={() => navigate('verify')}
                />
              </div>
            </div>
          ) : page === 'verify' ? (
            <VerifyStampView lang="en" />
          ) : (
            <AdminDashboardView
              section={adminSection}
              config={config}
              lang="en"
              onConfigUpdated={setConfig}
              onEmailOtpRequiredChange={setEmailOtpRequired}
            />
          )
        ) : null}
      </main>

      {/* Footer matching Hh.html (#6e6e6e) with Full Compliance & Policy Links */}
      <footer className="no-print bg-[#6e6e6e] text-white py-7 px-4 sm:px-6 mt-auto">
        <div className="max-w-[1000px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
          <div>
            <b className="block text-sm mb-2">About {config.portalName}</b>
            <p className="opacity-90 leading-relaxed">
              Digital e-Stamp service portal for low denomination packages (Rs 100 / 200 / 300),
              Challan 32-A preparation, and online QR verification.
            </p>
          </div>

          <div>
            <b className="block text-sm mb-2">Portal Links</b>
            <button
              type="button"
              onClick={() => navigatePublic('/services')}
              className="block hover:underline cursor-pointer mb-1.5"
            >
              Stamp Schedule &amp; Rates
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('/checkout')}
              className="block hover:underline cursor-pointer mb-1.5"
            >
              Fee Calculator
            </button>
            <button
              type="button"
              onClick={() => {
                if (role) {
                  setActiveInfoPath(null);
                  navigate('verify');
                } else {
                  navigatePublic('/verify');
                }
              }}
              className="block hover:underline cursor-pointer mb-1.5"
            >
              Online Stamp Verification
            </button>
            {!role && (
              <button
                type="button"
                onClick={() => navigatePublic('/login')}
                className="block hover:underline cursor-pointer mb-1.5"
              >
                Private Vendor ID Sign In
              </button>
            )}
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
            <b className="block text-sm mb-2">Policies</b>
            <button
              type="button"
              onClick={() => navigatePublic('/terms')}
              className="block hover:underline cursor-pointer mb-1.5"
            >
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('/privacy-policy')}
              className="block hover:underline cursor-pointer mb-1.5"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('/refund-policy')}
              className="block hover:underline cursor-pointer mb-1.5 text-left"
            >
              Refund, Return &amp; Cancellation Policy
            </button>
          </div>

          <div>
            <b className="block text-sm mb-2">Contact Us</b>
            <a
              href={`mailto:${config.contactEmail}`}
              className="block hover:underline opacity-95 break-all"
            >
              {config.contactEmail}
            </a>
            <span className="block opacity-90 mt-1">{config.helpline}</span>
            <span className="block opacity-90 mt-1">
              {config.businessAddress || 'Service Facilitation Desk, Multan, Punjab, Pakistan'}
            </span>
            <button
              type="button"
              onClick={() => navigatePublic('/contact')}
              className="block font-bold underline cursor-pointer mt-2"
            >
              Open Contact Form →
            </button>
          </div>
        </div>
        <div className="max-w-[1000px] mx-auto border-t border-white/20 text-center text-[11px] opacity-85 mt-6 pt-4">
          © {new Date().getFullYear()} {config.portalName} — Private Vendor ID Portal. All rights
          reserved.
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
