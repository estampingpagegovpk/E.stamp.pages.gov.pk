import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Phone,
  PowerOff,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken, setOnUnauthorized } from './api';
import { PortalConfig, VendorNotification, VendorProfile } from './types';
import { AdminDashboardView, AdminSection } from './components/AdminDashboardView';
import { AdminNotificationBar } from './components/AdminNotificationBar';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IssueStampView } from './components/IssueStampView';
import { PortalHeroSlider, type HeroSlide } from './components/PortalHeroSlider';
import { PortalMedallion, type MedallionVariant } from './components/PortalMedallions';
import { PublicQrVerifyPage } from './components/PublicQrVerifyPage';
import { SiteStatusControl } from './components/SiteStatusControl';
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
  | 'admin-templates'
  | 'admin-icons';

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
  variant: MedallionVariant;
  customSrc?: string;
  title: string;
  description: string;
  delayMs?: number;
  onClick: () => void;
}

function PortalTile({
  variant,
  customSrc,
  title,
  description,
  delayMs = 0,
  onClick,
}: PortalTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ ['--tile-delay' as string]: `${delayMs}ms` }}
      className="portal-tile-enter group flex flex-col items-center text-center px-2 py-2 cursor-pointer focus:outline-none w-full"
    >
      <PortalMedallion variant={variant} customSrc={customSrc} size="lg" showCursor />
      <h3 className="font-sans text-[14px] sm:text-[15.5px] font-bold text-[#141b17] leading-snug mt-3.5 transition-colors duration-200 group-hover:text-[#24854f] max-w-[230px]">
        {title}
      </h3>
      <p className="font-sans text-[11.5px] sm:text-[12.5px] font-normal text-[#525e57] mt-1 leading-relaxed max-w-[235px]">
        {description}
      </p>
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
  const [showOfflineAdminLogin, setShowOfflineAdminLogin] = useState(false);
  const [justLoggedOut, setJustLoggedOut] = useState(false);

  const [page, setPage] = useState<PageId>('home');
  const [showPublicVerify, setShowPublicVerify] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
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
    'admin-icons': 'Custom Portal Icons & Banner',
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
      : page === 'admin-icons'
      ? 'icons'
      : 'challans';

  const vendorSlides: HeroSlide[] =
    role === 'vendor' && vendor
      ? [
          {
            id: 'challan-create',
            eyebrow: 'Stamp Stock',
            title: 'Generate Challan 32-A',
            subtitle: 'Generate Challan Form 32-A to pay Rs 100, 200 & 300 stamp stock fees.',
            ctaLabel: 'Create Challan',
            medallion: 'challan-create',
            accentBg: '#24854f',
            onAction: () => navigate('challan-create'),
          },
          {
            id: 'issue-stamp',
            eyebrow: 'Instant Issuance',
            title: 'Generate E-Stamp',
            subtitle: 'Issue Rs 100, 200 & 300 e-Stamps with QR verification and A4 PDF.',
            ctaLabel: 'Issue E-Stamp',
            medallion: 'issue-stamp',
            accentBg: '#186138',
            onAction: () => navigate('issue'),
          },
          ...(vendor.highValueEnabled
            ? [
                {
                  id: 'high-value',
                  eyebrow: 'High-Value 500+',
                  title: 'High-Value Stamp Challans',
                  subtitle: 'Create Rs 500, 1000, 1200 & 3000+ Challan 32-A and issue e-Stamps.',
                  ctaLabel: 'Open High-Value',
                  medallion: 'high-value' as MedallionVariant,
                  accentBg: '#9a6324',
                  onAction: () => navigate('big-stamps'),
                },
              ]
            : []),
          {
            id: 'verify',
            eyebrow: 'Online Check',
            title: 'Verification Through Web',
            subtitle: 'Verify authenticity or re-print any issued e-Stamp certificate.',
            ctaLabel: 'Verify E-Stamp',
            medallion: 'verify',
            accentBg: '#0f4c5c',
            onAction: () => navigate('verify'),
          },
        ]
      : [];

  const adminSlides: HeroSlide[] =
    role === 'admin'
      ? [
          {
            id: 'admin-challans',
            eyebrow: 'Approvals',
            title: 'Challan Approvals & Slips',
            subtitle: 'Verify vendor TIDs & payment slips and credit 100/200/300 stamp stock.',
            ctaLabel: 'Open Approvals',
            medallion: 'admin-challans',
            accentBg: '#24854f',
            onAction: () => navigate('admin-challans'),
          },
          {
            id: 'admin-stamps',
            eyebrow: 'Reports & Hisaab',
            title: 'All Stamps & Daily Report',
            subtitle: 'Daily denomination totals, exact-time log, and vendor payment hisaab.',
            ctaLabel: 'View Daily Report',
            medallion: 'admin-stamps',
            accentBg: '#186138',
            onAction: () => navigate('admin-stamps'),
          },
          {
            id: 'admin-hv',
            eyebrow: 'High-Value 500+',
            title: 'High-Value Challans',
            subtitle: 'Review Rs 500, 1000, 1200 & 3000+ payment proofs and mark paid.',
            ctaLabel: 'Review Challans',
            medallion: 'admin-hv',
            accentBg: '#9a6324',
            onAction: () => navigate('admin-hv-challans'),
          },
          {
            id: 'admin-vendors',
            eyebrow: 'Vendors',
            title: 'Manage Vendor IDs',
            subtitle: 'Edit vendor IDs, grant free HV access, adjust stock, and review KYC.',
            ctaLabel: 'Manage Vendors',
            medallion: 'admin-vendors',
            accentBg: '#0f4c5c',
            onAction: () => navigate('admin-vendors'),
          },
        ]
      : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f5] text-[#1c221e]">
      {/* Helpline Utility Strip */}
      <div className="no-print bg-[#eef2ef] text-[11.5px] px-4 sm:px-6 py-1.5 border-b border-[#d5dfd8]">
        <div className="max-w-[1120px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 text-[#24302a] truncate">
            <Phone className="w-3.5 h-3.5 shrink-0 text-[#24854f]" />
            <span>
              Helpline: <span className="font-normal tabular-nums">{config.helpline}</span>
            </span>
          </div>
          <span className="hidden sm:inline font-normal text-[#3b4a43] whitespace-nowrap shrink-0">
            Official Stamp Vendor Portal
          </span>
        </div>
      </div>

      {/* Institutional e-Stamping Header with Attached Banner Logo */}
      <header className="no-print bg-[#24854f] text-white px-4 sm:px-6 py-2.5 sm:py-3 border-b-2 border-[#186138]">
        <div className="max-w-[1120px] mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="flex items-center gap-2.5 text-left cursor-pointer focus:outline-none shrink-0"
            aria-label={`${config.portalName} Home`}
          >
            {!logoImgFailed ? (
              <img
                src={
                  config.customIcons?.['header-banner'] ||
                  '/assets/aistudio/IMG-20261230-WA0005_99c30395.jpg'
                }
                alt="e-Stamping — Automation of Stamp Paper"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgFailed(true)}
                className="h-[34px] sm:h-[44px] w-auto object-contain select-none rounded-[2px]"
              />
            ) : (
              <span className="font-display text-[22px] sm:text-[26px] font-bold leading-none tracking-[-0.01em] text-white">
                {config.portalName}
              </span>
            )}
            <span className="hidden md:inline font-sans text-white/90 text-[11.5px] font-normal pl-2.5 border-l border-white/30 whitespace-nowrap">
              Private Vendor ID Portal
            </span>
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

      {/* Breadcrumb Strip */}
      <div className="no-print max-w-[1120px] w-full mx-auto px-4 sm:px-6 pt-4 pb-1 text-[12.5px] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[#55615b]">
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="text-[#24854f] font-medium hover:underline cursor-pointer"
          >
            Home
          </button>
          {page !== 'home' && breadcrumbLabel[page] && (
            <>
              <span aria-hidden="true">/</span>
              <span className="text-[#1f2924] font-medium">{breadcrumbLabel[page]}</span>
            </>
          )}
        </div>

        {page !== 'home' && (role || showPublicVerify) && (
          <button
            type="button"
            onClick={() => navigate('home', false)}
            className="text-[12.5px] text-[#24854f] font-medium hover:underline cursor-pointer"
          >
            ← Back to Home
          </button>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-4 pb-10">
        {booting ? (
          <div className="space-y-6 py-2" aria-busy="true" aria-label="Loading portal">
            <div className="portal-skeleton h-[178px] w-full rounded-[6px]" />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9 pt-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex flex-col items-center gap-3">
                  <div className="portal-skeleton w-full max-w-[164px] sm:max-w-[192px] lg:max-w-[216px] aspect-square rounded-full" />
                  <div className="portal-skeleton h-4 w-28 sm:w-36 rounded" />
                  <div className="portal-skeleton h-3 w-36 sm:w-44 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : config.siteOffline && role !== 'admin' ? (
          <div className="max-w-lg mx-auto py-8 space-y-5">
            <div className="portal-card p-7 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-md bg-red-50 border border-red-200 text-red-700 flex items-center justify-center">
                <PowerOff className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-semibold text-[#1f2924]">
                Portal Temporarily Unavailable
              </h1>
              <p className="text-sm text-[#4c5852] leading-relaxed">
                {config.siteOfflineMessage ||
                  'The e-Stamping Portal is temporarily offline for scheduled maintenance. Please check back shortly.'}
              </p>
              <p className="text-xs text-[#66736d] pt-2 border-t border-[#e8ece9]">
                For assistance, contact helpline{' '}
                <span className="font-mono font-medium tabular-nums text-[#1f2924]">
                  {config.helpline}
                </span>
              </p>
            </div>

            {showOfflineAdminLogin ? (
              <AuthView
                showBootstrap={false}
                skipAutoLogin={justLoggedOut}
                onAuthenticated={(nextRole, nextVendor, nextNotifications) => {
                  setJustLoggedOut(false);
                  setRole(nextRole);
                  setVendor(nextVendor);
                  setNotifications(nextNotifications || []);
                  setShowOfflineAdminLogin(false);
                  setPage('home');
                }}
                onAdminClaimed={() => {}}
                onCloseBootstrap={() => {}}
              />
            ) : (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowOfflineAdminLogin(true)}
                  className="text-xs font-medium text-[#55615b] hover:text-[#24854f] hover:underline cursor-pointer"
                >
                  Administrator Access
                </button>
              </div>
            )}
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
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#24854f] hover:underline cursor-pointer"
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
                    className="bg-white border border-[#24854f] rounded-md p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <BellRing className="w-5 h-5 text-[#24854f] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-[#186138]">{notif.title}</h2>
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
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#24854f] rounded hover:bg-[#186138] disabled:opacity-50 cursor-pointer whitespace-nowrap"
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
              <div className="space-y-5">
                {vendor.warningMessage && (
                  <div className="bg-red-50 border border-red-300 rounded-md p-4 flex items-start gap-3 text-red-950">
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

                <PortalHeroSlider
                  portalName={config.portalName}
                  slides={vendorSlides}
                  customIcons={config.customIcons}
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7 sm:gap-x-6 sm:gap-y-9 pt-1">
                  <PortalTile
                    variant="challan-create"
                    customSrc={config.customIcons?.['challan-create']}
                    title="Generate Challan 32-A"
                    description="Generate Challan Form 32-A to pay stamp stock fee (Rs 100, 200 & 300)."
                    delayMs={0}
                    onClick={() => navigate('challan-create')}
                  />
                  <PortalTile
                    variant="challan-track"
                    customSrc={config.customIcons?.['challan-track']}
                    title="Track & Re-print Challan 32-A"
                    description="Track review status or re-print your existing Challan Form 32-A."
                    delayMs={35}
                    onClick={() => navigate('challan-track')}
                  />
                  <PortalTile
                    variant="issue-stamp"
                    customSrc={config.customIcons?.['issue-stamp']}
                    title="Generate E-Stamp"
                    description="Issue Rs 100, 200 & 300 e-Stamps with QR verification and A4 PDF."
                    delayMs={70}
                    onClick={() => navigate('issue')}
                  />
                  <PortalTile
                    variant="reports"
                    customSrc={config.customIcons?.reports}
                    title="Reports & Issued Register"
                    description="Search and download issued e-Stamps by CNIC, Serial #, or Date."
                    delayMs={105}
                    onClick={() => {
                      setReportTab('issuance');
                      navigate('reports');
                    }}
                  />
                  {Boolean(vendor.highValueEnabled) && (
                    <PortalTile
                      variant="high-value"
                      customSrc={config.customIcons?.['high-value']}
                      title="High-Value Stamps (500+)"
                      description="Create Rs 500, 1000, 1200 & 3000+ Challan 32-A and issue stamps."
                      delayMs={140}
                      onClick={() => navigate('big-stamps')}
                    />
                  )}
                  <PortalTile
                    variant="verify"
                    customSrc={config.customIcons?.verify}
                    title="Verify / Re-print E-Stamp"
                    description="Verify authenticity or re-print an existing issued e-Stamp."
                    delayMs={175}
                    onClick={() => navigate('verify')}
                  />
                  <PortalTile
                    variant="profile"
                    customSrc={config.customIcons?.profile}
                    title="Vendor Profile & Password"
                    description="View Private Vendor ID details, update email, or change password."
                    delayMs={210}
                    onClick={() => navigate('profile')}
                  />
                </div>
              </div>
          ) : (
            <div key={page} className="portal-page-enter">
            {page === 'challan-create' ? (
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
          )}
          </div>
        ) : role === 'admin' ? (
          <div>
            <AdminNotificationBar onNavigate={(target) => navigate(target)} />
            {page === 'home' ? (
            <div className="space-y-5">
              <PortalHeroSlider
                portalName={config.portalName}
                slides={adminSlides}
                customIcons={config.customIcons}
              />

              <SiteStatusControl config={config} onConfigUpdated={setConfig} />

              <div className="bg-white border border-[#d8e1db] rounded-[6px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-[13px]">
                  <Tag className="w-4 h-4 text-[#24854f] shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-bold text-[#141b17]">Current Stamp Rates:</span>{' '}
                    <span className="font-sans font-normal tabular-nums text-[#3b4a43]">
                      Rs 100 → <strong className="font-bold text-[#141b17]">Rs {config.rate100 ?? 50}</strong> · Rs 200 →{' '}
                      <strong className="font-bold text-[#141b17]">Rs {config.rate200 ?? 100}</strong> · Rs 300 →{' '}
                      <strong className="font-bold text-[#141b17]">Rs {config.rate300 ?? 150}</strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('admin-rates')}
                  className="portal-btn-bronze inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Tag className="w-3.5 h-3.5" />
                  Update Rates
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-7 sm:gap-x-6 sm:gap-y-9 pt-2">
                <PortalTile
                  variant="admin-challans"
                  customSrc={config.customIcons?.['admin-challans']}
                  title="Challan Approvals & Slips"
                  description="Verify vendor TIDs & payment slips and credit 100/200/300 stamp stock."
                  delayMs={0}
                  onClick={() => navigate('admin-challans')}
                />
                <PortalTile
                  variant="admin-vendors"
                  customSrc={config.customIcons?.['admin-vendors']}
                  title="Vendors, Edit & Ban"
                  description="Edit vendor IDs, ban or unban accounts, adjust stock, and review KYC."
                  delayMs={35}
                  onClick={() => navigate('admin-vendors')}
                />
                <PortalTile
                  variant="admin-stamps"
                  customSrc={config.customIcons?.['admin-stamps']}
                  title="All Stamps & Daily Report"
                  description="Daily denomination totals, exact-time log, vendor payment hisaab, and e-Stamps."
                  delayMs={70}
                  onClick={() => navigate('admin-stamps')}
                />
                <PortalTile
                  variant="admin-hv"
                  customSrc={config.customIcons?.['admin-hv']}
                  title="High-Value Challans (500+)"
                  description="Review Rs 500, 1000, 1200 & 3000+ payment proofs and mark paid."
                  delayMs={105}
                  onClick={() => navigate('admin-hv-challans')}
                />
                <PortalTile
                  variant="admin-settings"
                  customSrc={config.customIcons?.['admin-settings']}
                  title="Settings & Telegram Bot"
                  description="Configure payments, Till ID, site ON/OFF status, and Telegram alerts."
                  delayMs={140}
                  onClick={() => navigate('admin-settings')}
                />
                <PortalTile
                  variant="admin-email"
                  customSrc={config.customIcons?.['admin-email']}
                  title="Gmail Rotation & Logs"
                  description="Manage Gmail App Passwords for OTP codes, approvals, and delivery logs."
                  delayMs={175}
                  onClick={() => navigate('admin-email')}
                />
                <PortalTile
                  variant="verify"
                  customSrc={config.customIcons?.verify}
                  title="Verify / Re-print E-Stamp"
                  description="Verify authenticity or re-print any issued e-Stamp certificate."
                  delayMs={210}
                  onClick={() => navigate('verify')}
                />
                <PortalTile
                  variant="admin-templates"
                  customSrc={config.customIcons?.['admin-templates']}
                  title="Template Layout Editor"
                  description="Customize logo, watermark, QR placement, headings, and Urdu notes."
                  delayMs={245}
                  onClick={() => navigate('admin-templates')}
                />
                <PortalTile
                  variant="admin-icons"
                  customSrc={config.customIcons?.['admin-icons']}
                  title="Custom Icons & Banner"
                  description="Upload custom images for every portal icon and top banner, and save."
                  delayMs={280}
                  onClick={() => navigate('admin-icons')}
                />
              </div>
            </div>
          ) : (
            <div key={page} className="portal-page-enter">
            {page === 'verify' ? (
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
              onNavigateSection={(next) => {
                const map: Record<AdminSection, PageId> = {
                  challans: 'admin-challans',
                  'hv-challans': 'admin-hv-challans',
                  vendors: 'admin-vendors',
                  stamps: 'admin-stamps',
                  email: 'admin-email',
                  settings: 'admin-settings',
                  rates: 'admin-rates',
                  templates: 'admin-templates',
                  icons: 'admin-icons',
                };
                navigate(map[next]);
              }}
            />
          )}
            </div>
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
          <div className="portal-modal-enter bg-white border-2 border-[#24854f] rounded-md max-w-md w-full p-5 shadow-xl space-y-4">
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
                className="px-4 py-2 text-xs font-bold text-white bg-[#24854f] rounded hover:bg-[#186138] cursor-pointer"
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

      {/* Institutional Footer */}
      <footer className="no-print bg-[#25312b] text-[#e6ece8] py-8 px-4 sm:px-6 mt-auto border-t border-[#1c2621]">
        <div className="max-w-[1120px] mx-auto grid grid-cols-1 sm:grid-cols-3 gap-8 text-xs">
          <div className="space-y-2">
            <p className="font-display text-sm font-semibold text-white">{config.portalName}</p>
            <p className="text-[#b5c2ba] leading-relaxed">
              Private Vendor ID issuance, challan tracking, and online QR verification portal.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-display text-sm font-semibold text-white">Portal Access</p>
            <button
              type="button"
              onClick={() => {
                setShowPublicVerify(true);
                navigate('verify');
              }}
              className="block text-[#d2dcd6] hover:text-white hover:underline cursor-pointer"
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
                className="block text-[#b5c2ba] hover:text-white hover:underline cursor-pointer"
              >
                Initial System Setup
              </button>
            )}
          </div>
          <div className="space-y-2">
            <p className="font-display text-sm font-semibold text-white">Contact</p>
            <p className="text-[#d2dcd6]">{config.contactEmail}</p>
            <p className="text-[#b5c2ba] tabular-nums">{config.helpline}</p>
          </div>
        </div>
        <div className="max-w-[1120px] mx-auto border-t border-white/10 mt-6 pt-4 text-center text-[11px] text-[#9eaea4]">
          © {new Date().getFullYear()} {config.portalName} · Private Vendor ID Portal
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
