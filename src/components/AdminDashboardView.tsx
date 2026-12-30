import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Landmark,
  Loader2,
  Lock,
  Mail,
  PlusCircle,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  Users,
  Wallet,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../api';
import { COPY } from '../i18n';
import {
  CHALLAN_RATES,
  ChallanRequest,
  EmailLogEntry,
  EmailSender,
  formatCnicInput,
  Language,
  PaymentMode,
  PortalConfig,
  StampRecord,
  VendorProfile,
} from '../types';
import { AdminAmountQrManager } from './AdminAmountQrManager';
import { AdminDailyStampReport } from './AdminDailyStampReport';
import { AdminTelegramSettings } from './AdminTelegramSettings';
import { SiteStatusControl } from './SiteStatusControl';
import { AdminHighValueChallansTab } from './AdminHighValueChallansTab';
import { AdminCustomIconsView } from './AdminCustomIconsView';
import { AdminTemplateEditorView } from './AdminTemplateEditorView';
import { ChallanSlipDocument } from './ChallanSlipDocument';
import { LoadMoreBar } from './LoadMoreBar';
import { StampDocument } from './StampDocument';

export type AdminSection =
  | 'challans'
  | 'hv-challans'
  | 'vendors'
  | 'stamps'
  | 'email'
  | 'settings'
  | 'rates'
  | 'templates'
  | 'icons';

interface AdminDashboardViewProps {
  section: AdminSection;
  config: PortalConfig;
  lang: Language;
  onConfigUpdated: (cfg: PortalConfig) => void;
  onEmailOtpRequiredChange?: (required: boolean) => void;
  onNavigateSection?: (section: AdminSection) => void;
}

function getPktDateIso(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function compressQrImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 520;
        const scale = Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process QR image.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length <= 420_000) {
          resolve(dataUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        }
      };
      img.onerror = () => reject(new Error('Invalid QR code image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read QR code file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminDashboardView({
  section,
  config,
  lang,
  onConfigUpdated,
  onEmailOtpRequiredChange,
  onNavigateSection,
}: AdminDashboardViewProps) {
  const t = COPY[lang];

  const [challans, setChallans] = useState<ChallanRequest[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [stamps, setStamps] = useState<StampRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [challanFilter, setChallanFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [challanSearch, setChallanSearch] = useState('');
  const [challanFrom, setChallanFrom] = useState('');
  const [challanTo, setChallanTo] = useState('');
  const [previewChallan, setPreviewChallan] = useState<ChallanRequest | null>(null);

  const [busyId, setBusyId] = useState('');
  const [slipModalUrl, setSlipModalUrl] = useState<string | null>(null);
  const [previewStamp, setPreviewStamp] = useState<StampRecord | null>(null);
  const [vendorSearch, setVendorSearch] = useState('');
  const [stampSearch, setStampSearch] = useState('');
  const [stampCnicSearch, setStampCnicSearch] = useState('');
  const [stampFrom, setStampFrom] = useState('');
  const [stampTo, setStampTo] = useState('');
  const [emailLogSearch, setEmailLogSearch] = useState('');
  const [emailLogStatus, setEmailLogStatus] = useState<'all' | 'sent' | 'failed'>('all');

  const [overviewCounts, setOverviewCounts] = useState<{
    pendingChallans: number;
    pendingVendors: number;
    activeVendors: number;
    totalStamps: number;
  } | null>(null);
  const [challanPage, setChallanPage] = useState({ total: 0, hasMore: false, nextOffset: 0, loadingMore: false });
  const [vendorPage, setVendorPage] = useState({ total: 0, hasMore: false, nextOffset: 0, loadingMore: false });
  const [stampPage, setStampPage] = useState({ total: 0, hasMore: false, nextOffset: 0, loadingMore: false });
  const [emailLogPage, setEmailLogPage] = useState({ total: 0, hasMore: false, nextOffset: 0, loadingMore: false });
  const [overviewReady, setOverviewReady] = useState(false);

  // Vendor full profile edit, stock adjustment & ban/unban state
  const [editingVendor, setEditingVendor] = useState<VendorProfile | null>(null);
  const [add100, setAdd100] = useState(0);
  const [add200, setAdd200] = useState(0);
  const [add300, setAdd300] = useState(0);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editCnic, setEditCnic] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCityCode, setEditCityCode] = useState('');
  const [editOfficeLocation, setEditOfficeLocation] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [editStatus, setEditStatus] = useState<VendorProfile['status']>('active');
  const [editVendorErr, setEditVendorErr] = useState('');
  const [savingVendor, setSavingVendor] = useState(false);

  const [banVendorModal, setBanVendorModal] = useState<{
    vendor: VendorProfile;
    ban: boolean;
  } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banBusy, setBanBusy] = useState(false);

  const [appTab, setAppTab] = useState<'pending' | 'rejected'>('pending');
  const [docLightbox, setDocLightbox] = useState<{ title: string; url: string } | null>(null);
  const [kycVendorModal, setKycVendorModal] = useState<VendorProfile | null>(null);
  const [vendorDecisionModal, setVendorDecisionModal] = useState<{
    vendor: VendorProfile;
    action: 'approve' | 'reject';
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);

  const [warnVendorModal, setWarnVendorModal] = useState<VendorProfile | null>(null);
  const [warnTitle, setWarnTitle] = useState('Official Warning Notice');
  const [warnMessage, setWarnMessage] = useState('');
  const [warnBusy, setWarnBusy] = useState(false);

  const [deleteVendorModal, setDeleteVendorModal] = useState<VendorProfile | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [vendorActionNotice, setVendorActionNotice] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [togglingHvUid, setTogglingHvUid] = useState('');
  const [togglingFreeHvUid, setTogglingFreeHvUid] = useState('');
  const [stampsSubTab, setStampsSubTab] = useState<'daily-report' | 'records'>('daily-report');
  const [reportInitialVendorUid, setReportInitialVendorUid] = useState('');

  // Settings form state
  const [portalName, setPortalName] = useState(config.portalName);
  const [subTitle, setSubTitle] = useState(config.subTitle);
  const [helpline, setHelpline] = useState(config.helpline);
  const [provincePrefix, setProvincePrefix] = useState(config.provincePrefix);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(config.paymentMode || 'normal');
  const [showAccountDetails, setShowAccountDetails] = useState(Boolean(config.showAccountDetails));
  const [bankName, setBankName] = useState(config.bankName);
  const [accountTitle, setAccountTitle] = useState(config.accountTitle);
  const [accountNumber, setAccountNumber] = useState(config.accountNumber);
  const [iban, setIban] = useState(config.iban);
  const [cardPaymentTitle, setCardPaymentTitle] = useState(
    config.cardPaymentTitle || 'Online Debit / Credit Card Checkout',
  );
  const [cardCheckoutUrl, setCardCheckoutUrl] = useState(config.cardCheckoutUrl || '');
  const [cardPrivateNote, setCardPrivateNote] = useState(config.cardPrivateNote || '');
  const [paymentQrImage, setPaymentQrImage] = useState(config.paymentQrImage || '');
  const [paymentTillId, setPaymentTillId] = useState(config.paymentTillId || '');
  const [showPaymentTillId, setShowPaymentTillId] = useState(Boolean(config.showPaymentTillId));
  const [howToPaySteps, setHowToPaySteps] = useState(config.howToPaySteps || '');
  const [approvalNotice, setApprovalNotice] = useState(config.approvalNotice);
  const [instructions, setInstructions] = useState(config.instructions);
  const [contactEmail, setContactEmail] = useState(config.contactEmail);
  const [newAdminCnic, setNewAdminCnic] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState('');
  const [configErr, setConfigErr] = useState('');

  // Multi-Gmail Rotation Pool state
  const [emailSenders, setEmailSenders] = useState<EmailSender[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogEntry[]>([]);
  const [requireStampOtp, setRequireStampOtp] = useState(Boolean(config.requireStampEmailOtp ?? true));
  const [senderLabel, setSenderLabel] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [senderAppPass, setSenderAppPass] = useState('');
  const [senderDailyLimit, setSenderDailyLimit] = useState(450);
  const [showCustomSmtp, setShowCustomSmtp] = useState(false);
  const [senderSmtpHost, setSenderSmtpHost] = useState('smtp.gmail.com');
  const [senderSmtpPort, setSenderSmtpPort] = useState(465);
  const [senderSmtpUser, setSenderSmtpUser] = useState('');
  const [savingSender, setSavingSender] = useState(false);
  const [senderMsg, setSenderMsg] = useState('');
  const [senderErr, setSenderErr] = useState('');
  const [testTargetEmail, setTestTargetEmail] = useState('');
  const [testingSenderId, setTestingSenderId] = useState('');

  // Slip Image & KYC Photo Cleanup state (keeps ALL text records & auto-read details intact)
  const [cleanOlderDays, setCleanOlderDays] = useState<number>(0);
  const [confirmCleanSlips, setConfirmCleanSlips] = useState(false);
  const [cleaningSlips, setCleaningSlips] = useState(false);
  const [cleanSlipsMsg, setCleanSlipsMsg] = useState('');
  const [confirmDeleteSlipId, setConfirmDeleteSlipId] = useState('');
  const [deletingSlipId, setDeletingSlipId] = useState('');
  const [confirmClearPhotosUid, setConfirmClearPhotosUid] = useState('');
  const [clearingPhotosUid, setClearingPhotosUid] = useState('');

  // Stamp Rates & Broadcast Notification state
  const [rate100, setRate100] = useState<number>(config.rate100 ?? CHALLAN_RATES[100]);
  const [rate200, setRate200] = useState<number>(config.rate200 ?? CHALLAN_RATES[200]);
  const [rate300, setRate300] = useState<number>(config.rate300 ?? CHALLAN_RATES[300]);
  const [rateNote, setRateNote] = useState('');
  const [savingRates, setSavingRates] = useState(false);
  const [rateMsg, setRateMsg] = useState('');
  const [rateErr, setRateErr] = useState('');
  const [rateBroadcast, setRateBroadcast] = useState<{
    createdAt: string;
    createdDisplay: string;
    title: string;
    message: string;
    totalSent: number;
    dismissedCount: number;
    pendingCount: number;
  } | null>(null);

  useEffect(() => {
    setPortalName(config.portalName);
    setSubTitle(config.subTitle);
    setHelpline(config.helpline);
    setProvincePrefix(config.provincePrefix);
    setPaymentMode(config.paymentMode || 'normal');
    setShowAccountDetails(Boolean(config.showAccountDetails));
    setBankName(config.bankName);
    setAccountTitle(config.accountTitle);
    setAccountNumber(config.accountNumber);
    setIban(config.iban);
    setCardPaymentTitle(config.cardPaymentTitle || 'Online Debit / Credit Card Checkout');
    setCardCheckoutUrl(config.cardCheckoutUrl || '');
    setCardPrivateNote(config.cardPrivateNote || '');
    setPaymentQrImage(config.paymentQrImage || '');
    setPaymentTillId(config.paymentTillId || '');
    setShowPaymentTillId(Boolean(config.showPaymentTillId));
    setHowToPaySteps(config.howToPaySteps || '');
    setApprovalNotice(config.approvalNotice);
    setInstructions(config.instructions);
    setContactEmail(config.contactEmail);
    setRequireStampOtp(Boolean(config.requireStampEmailOtp ?? true));
    setRate100(config.rate100 ?? CHALLAN_RATES[100]);
    setRate200(config.rate200 ?? CHALLAN_RATES[200]);
    setRate300(config.rate300 ?? CHALLAN_RATES[300]);
  }, [config]);

  const loadRateStatus = async () => {
    try {
      const res = await apiFetch<{
        rates: { rate100: number; rate200: number; rate300: number; ratesUpdatedAt: string };
        latestBroadcast: {
          createdAt: string;
          createdDisplay: string;
          title: string;
          message: string;
          totalSent: number;
          dismissedCount: number;
          pendingCount: number;
        } | null;
      }>('/api/admin/rates/status');
      setRate100(res.rates.rate100);
      setRate200(res.rates.rate200);
      setRate300(res.rates.rate300);
      setRateBroadcast(res.latestBroadcast);
    } catch (err) {
      console.error(err);
    }
  };

  const loadEmailPool = async () => {
    try {
      const res = await apiFetch<{
        senders: EmailSender[];
        logs: EmailLogEntry[];
        logsTotal?: number;
        logsHasMore?: boolean;
        logsNextOffset?: number;
        requireStampEmailOtp: boolean;
      }>('/api/admin/email-senders');
      setEmailSenders(res.senders);
      setEmailLogs(res.logs);
      setEmailLogPage({
        total: res.logsTotal ?? res.logs.length,
        hasMore: Boolean(res.logsHasMore),
        nextOffset: res.logsNextOffset ?? res.logs.length,
        loadingMore: false,
      });
      setRequireStampOtp(res.requireStampEmailOtp);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchChallansPage = async (append = false) => {
    const offset = append ? challanPage.nextOffset : 0;
    if (append) setChallanPage((p) => ({ ...p, loadingMore: true }));
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (challanFilter !== 'all') qs.set('status', challanFilter);
      if (challanSearch.trim()) qs.set('q', challanSearch.trim());
      if (challanFrom) qs.set('from', challanFrom);
      if (challanTo) qs.set('to', challanTo);
      const res = await apiFetch<{
        challans: ChallanRequest[];
        total: number;
        hasMore: boolean;
        nextOffset: number;
      }>(`/api/admin/challans?${qs.toString()}`);
      setChallans((prev) => (append ? [...prev, ...res.challans] : res.challans));
      setChallanPage({
        total: res.total,
        hasMore: res.hasMore,
        nextOffset: res.nextOffset,
        loadingMore: false,
      });
    } catch (err) {
      console.error(err);
      setChallanPage((p) => ({ ...p, loadingMore: false }));
    }
  };

  const fetchVendorsPage = async (append = false) => {
    const offset = append ? vendorPage.nextOffset : 0;
    if (append) setVendorPage((p) => ({ ...p, loadingMore: true }));
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (vendorSearch.trim()) qs.set('q', vendorSearch.trim());
      const res = await apiFetch<{
        vendors: VendorProfile[];
        total: number;
        hasMore: boolean;
        nextOffset: number;
      }>(`/api/admin/vendors?${qs.toString()}`);
      setVendors((prev) => (append ? [...prev, ...res.vendors] : res.vendors));
      setVendorPage({
        total: res.total,
        hasMore: res.hasMore,
        nextOffset: res.nextOffset,
        loadingMore: false,
      });
    } catch (err) {
      console.error(err);
      setVendorPage((p) => ({ ...p, loadingMore: false }));
    }
  };

  const fetchStampsPage = async (append = false) => {
    const offset = append ? stampPage.nextOffset : 0;
    if (append) setStampPage((p) => ({ ...p, loadingMore: true }));
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (stampCnicSearch.trim()) qs.set('cnic', stampCnicSearch.trim());
      if (stampSearch.trim()) qs.set('q', stampSearch.trim());
      if (stampFrom) qs.set('from', stampFrom);
      if (stampTo) qs.set('to', stampTo);
      const res = await apiFetch<{
        stamps: StampRecord[];
        total: number;
        hasMore: boolean;
        nextOffset: number;
      }>(`/api/admin/stamps?${qs.toString()}`);
      setStamps((prev) => (append ? [...prev, ...res.stamps] : res.stamps));
      setStampPage({
        total: res.total,
        hasMore: res.hasMore,
        nextOffset: res.nextOffset,
        loadingMore: false,
      });
    } catch (err) {
      console.error(err);
      setStampPage((p) => ({ ...p, loadingMore: false }));
    }
  };

  const fetchEmailLogsPage = async (append = false) => {
    const offset = append ? emailLogPage.nextOffset : 0;
    if (append) setEmailLogPage((p) => ({ ...p, loadingMore: true }));
    try {
      const qs = new URLSearchParams({ limit: '25', offset: String(offset) });
      if (emailLogStatus !== 'all') qs.set('status', emailLogStatus);
      if (emailLogSearch.trim()) qs.set('q', emailLogSearch.trim());
      const res = await apiFetch<{
        logs: EmailLogEntry[];
        total: number;
        hasMore: boolean;
        nextOffset: number;
      }>(`/api/admin/email-logs?${qs.toString()}`);
      setEmailLogs((prev) => (append ? [...prev, ...res.logs] : res.logs));
      setEmailLogPage({
        total: res.total,
        hasMore: res.hasMore,
        nextOffset: res.nextOffset,
        loadingMore: false,
      });
    } catch (err) {
      console.error(err);
      setEmailLogPage((p) => ({ ...p, loadingMore: false }));
    }
  };

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        challans: ChallanRequest[];
        vendors: VendorProfile[];
        stamps: StampRecord[];
        config?: PortalConfig;
        counts?: {
          pendingChallans: number;
          pendingVendors: number;
          activeVendors: number;
          totalStamps: number;
          totalChallans: number;
          totalVendors: number;
        };
        pagination?: {
          challans: { total: number; hasMore: boolean; nextOffset: number };
          vendors: { total: number; hasMore: boolean; nextOffset: number };
          stamps: { total: number; hasMore: boolean; nextOffset: number };
        };
      }>('/api/admin/overview');
      setChallans(res.challans);
      setVendors(res.vendors);
      setStamps(res.stamps);
      if (res.counts) {
        setOverviewCounts({
          pendingChallans: res.counts.pendingChallans,
          pendingVendors: res.counts.pendingVendors,
          activeVendors: res.counts.activeVendors,
          totalStamps: res.counts.totalStamps,
        });
      }
      if (res.pagination) {
        setChallanPage({ ...res.pagination.challans, loadingMore: false });
        setVendorPage({ ...res.pagination.vendors, loadingMore: false });
        setStampPage({ ...res.pagination.stamps, loadingMore: false });
      }
      if (res.config) {
        onConfigUpdated(res.config);
      }
      setOverviewReady(true);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
    void loadEmailPool();
    void loadRateStatus();
  }, []);

  useEffect(() => {
    if (!overviewReady) return;
    const id = window.setTimeout(() => {
      void fetchChallansPage(false);
    }, challanSearch.trim() ? 250 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challanFilter, challanSearch, challanFrom, challanTo]);

  useEffect(() => {
    if (!overviewReady) return;
    const id = window.setTimeout(() => {
      void fetchVendorsPage(false);
    }, vendorSearch.trim() ? 250 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorSearch]);

  useEffect(() => {
    if (!overviewReady) return;
    const id = window.setTimeout(() => {
      void fetchStampsPage(false);
    }, stampSearch.trim() || stampCnicSearch.trim() ? 250 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stampSearch, stampCnicSearch, stampFrom, stampTo]);

  useEffect(() => {
    if (!overviewReady) return;
    const id = window.setTimeout(() => {
      void fetchEmailLogsPage(false);
    }, emailLogSearch.trim() ? 250 : 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailLogSearch, emailLogStatus]);

  const handleAddEmailSender = async (e: React.FormEvent) => {
    e.preventDefault();
    setSenderMsg('');
    setSenderErr('');
    setSavingSender(true);
    try {
      const res = await apiFetch<{ senders: EmailSender[] }>('/api/admin/email-senders', {
        method: 'POST',
        body: JSON.stringify({
          label: senderLabel.trim(),
          email: senderEmail.trim(),
          appPassword: senderAppPass.trim(),
          dailyLimit: senderDailyLimit,
          smtpHost: showCustomSmtp ? senderSmtpHost.trim() : 'smtp.gmail.com',
          smtpPort: showCustomSmtp ? senderSmtpPort : 465,
          smtpUser: showCustomSmtp && senderSmtpUser.trim() ? senderSmtpUser.trim() : senderEmail.trim(),
        }),
      });
      setEmailSenders(res.senders);
      setSenderLabel('');
      setSenderEmail('');
      setSenderAppPass('');
      setSenderSmtpUser('');
      setSenderMsg('Gmail sender saved encrypted and added to rotation pool.');
      const activeExists = res.senders.some((s) => s.enabled);
      onEmailOtpRequiredChange?.(requireStampOtp && activeExists);
    } catch (err) {
      setSenderErr(err instanceof Error ? err.message : 'Failed to add Gmail sender.');
    } finally {
      setSavingSender(false);
    }
  };

  const handleToggleSender = async (id: string) => {
    const res = await apiFetch<{ senders: EmailSender[] }>(
      `/api/admin/email-senders/${encodeURIComponent(id)}/toggle`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    setEmailSenders(res.senders);
    const activeExists = res.senders.some((s) => s.enabled);
    onEmailOtpRequiredChange?.(requireStampOtp && activeExists);
  };

  const handleDeleteSender = async (id: string) => {
    const res = await apiFetch<{ senders: EmailSender[] }>(
      `/api/admin/email-senders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    setEmailSenders(res.senders);
    const activeExists = res.senders.some((s) => s.enabled);
    onEmailOtpRequiredChange?.(requireStampOtp && activeExists);
  };

  const handleTestSender = async (id: string) => {
    setSenderMsg('');
    setSenderErr('');
    if (!testTargetEmail.trim()) {
      setSenderErr('Enter a test destination Gmail address above before clicking Test.');
      return;
    }
    setTestingSenderId(id);
    try {
      const res = await apiFetch<{
        sent: boolean;
        fromEmail?: string;
        error?: string;
        senders: EmailSender[];
        logs: EmailLogEntry[];
      }>(`/api/admin/email-senders/${encodeURIComponent(id)}/test`, {
        method: 'POST',
        body: JSON.stringify({ toEmail: testTargetEmail.trim() }),
      });
      setEmailSenders(res.senders);
      setEmailLogs(res.logs);
      setSenderMsg(`Test email sent successfully from ${res.fromEmail} to ${testTargetEmail.trim()}!`);
    } catch (err) {
      setSenderErr(err instanceof Error ? err.message : 'Test email failed.');
      void loadEmailPool();
    } finally {
      setTestingSenderId('');
    }
  };

  const handleToggleOtpRequirement = async (nextVal: boolean) => {
    setRequireStampOtp(nextVal);
    try {
      const res = await apiFetch<{ config: PortalConfig; emailOtpRequired: boolean }>(
        '/api/admin/email-settings',
        {
          method: 'PUT',
          body: JSON.stringify({ requireStampEmailOtp: nextVal }),
        },
      );
      onConfigUpdated(res.config);
      onEmailOtpRequiredChange?.(res.emailOtpRequired);
    } catch {
      // ignore
    }
  };

  const handleApproveChallan = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/challans/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadOverview();
    } finally {
      setBusyId('');
    }
  };

  const handleRejectChallan = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/challans/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadOverview();
    } finally {
      setBusyId('');
    }
  };

  const openVendorEdit = (v: VendorProfile) => {
    setEditingVendor(v);
    setAdd100(0);
    setAdd200(0);
    setAdd300(0);
    setEditCode(v.vendorCode);
    setEditName(v.name || '');
    setEditCnic(v.cnic || '');
    setEditEmail(v.email || '');
    setEditPhone(v.phone || '');
    setEditCityCode(v.cityCode || '');
    setEditOfficeLocation(v.officeLocation || '');
    setEditNewPassword('');
    setEditStatus(v.status);
    setEditVendorErr('');
  };

  const openBanModal = (vendor: VendorProfile, ban: boolean) => {
    setBanVendorModal({ vendor, ban });
    setBanReason('');
  };

  const handleConfirmBanVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banVendorModal) return;
    setBanBusy(true);
    setVendorActionNotice(null);
    const { vendor, ban } = banVendorModal;
    try {
      const res = await apiFetch<{ ok: boolean; banned: boolean; vendor: VendorProfile }>(
        `/api/admin/vendors/${encodeURIComponent(vendor.uid)}/ban`,
        {
          method: 'POST',
          body: JSON.stringify({
            banned: ban,
            reason: banReason.trim(),
          }),
        },
      );
      setVendors((prev) => prev.map((item) => (item.uid === vendor.uid ? res.vendor : item)));
      setVendorActionNotice({
        type: 'ok',
        text: ban
          ? `Vendor ID (${vendor.name} · ${vendor.vendorCode}) has been banned and signed out immediately.`
          : `Vendor ID (${vendor.name} · ${vendor.vendorCode}) has been unbanned and restored to Active.`,
      });
      setBanVendorModal(null);
      setBanReason('');
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to update vendor status.',
      });
    } finally {
      setBanBusy(false);
    }
  };

  const openVendorDecision = (vendor: VendorProfile, action: 'approve' | 'reject') => {
    setVendorDecisionModal({ vendor, action });
    setDecisionNote(
      action === 'approve' ? 'Documents verified & Private Vendor ID approved' : '',
    );
  };

  const handleConfirmVendorDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorDecisionModal) return;
    const { vendor, action } = vendorDecisionModal;
    setDecisionBusy(true);
    try {
      await apiFetch(`/api/admin/vendors/${encodeURIComponent(vendor.uid)}/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          adminNote: decisionNote.trim() || undefined,
        }),
      });
      setVendorDecisionModal(null);
      setDecisionNote('');
      await loadOverview();
      await loadEmailPool();
    } finally {
      setDecisionBusy(false);
    }
  };

  const openWarnModal = (v: VendorProfile) => {
    setWarnVendorModal(v);
    setWarnTitle('Official Warning Notice');
    setWarnMessage(v.warningMessage || '');
  };

  const handleSendWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warnVendorModal) return;
    setWarnBusy(true);
    setVendorActionNotice(null);
    try {
      const res = await apiFetch<{
        vendor: VendorProfile;
        emailSent: boolean;
        fromEmail?: string;
        emailError?: string;
      }>(`/api/admin/vendors/${encodeURIComponent(warnVendorModal.uid)}/warn`, {
        method: 'POST',
        body: JSON.stringify({
          title: warnTitle.trim() || 'Official Warning Notice',
          message: warnMessage,
        }),
      });
      setVendorActionNotice(
        res.emailSent
          ? {
              type: 'ok',
              text: `Warning saved & sent verbatim to ${res.vendor.email} (via ${res.fromEmail || 'Gmail'}).`,
            }
          : {
              type: 'warn',
              text: `Warning saved on ${res.vendor.name}'s ID, but Gmail delivery skipped/failed (${res.emailError || 'configure a Gmail sender first'}).`,
            },
      );
      setWarnVendorModal(null);
      setWarnMessage('');
      await loadOverview();
      await loadEmailPool();
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to send warning.',
      });
    } finally {
      setWarnBusy(false);
    }
  };

  const handleClearWarning = async (uid: string) => {
    await apiFetch(`/api/admin/vendors/${encodeURIComponent(uid)}/warn`, {
      method: 'POST',
      body: JSON.stringify({ clear: true }),
    });
    setVendorActionNotice({ type: 'ok', text: 'Warning cleared from Vendor ID.' });
    await loadOverview();
  };

  const handleToggleHighValue = async (v: VendorProfile) => {
    const nextEnabled = !v.highValueEnabled;
    setTogglingHvUid(v.uid);
    setVendorActionNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; vendor: VendorProfile }>(
        `/api/admin/vendors/${encodeURIComponent(v.uid)}/high-value`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: nextEnabled }),
        },
      );
      setVendors((prev) => prev.map((item) => (item.uid === v.uid ? res.vendor : item)));
      setVendorActionNotice({
        type: 'ok',
        text: nextEnabled
          ? `High-Value Stamps (500+) unlocked for ${v.name} (${v.vendorCode}).`
          : `High-Value Stamps (500+) locked for ${v.name} (${v.vendorCode}).`,
      });
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to update High-Value access.',
      });
    } finally {
      setTogglingHvUid('');
    }
  };

  const handleToggleHighValueFree = async (v: VendorProfile) => {
    const nextEnabled = !v.highValueFreeAccess;
    setTogglingFreeHvUid(v.uid);
    setVendorActionNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; vendor: VendorProfile }>(
        `/api/admin/vendors/${encodeURIComponent(v.uid)}/high-value-free`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: nextEnabled }),
        },
      );
      setVendors((prev) => prev.map((item) => (item.uid === v.uid ? res.vendor : item)));
      setVendorActionNotice({
        type: 'ok',
        text: nextEnabled
          ? `Direct Free High-Value Access enabled for ${v.name} (${v.vendorCode}). They can issue unlimited 500+ stamps without payment/approval. Every stamp is logged daily. Low-value (100–300) still requires admin stock.`
          : `Direct Free High-Value Access turned OFF for ${v.name} (${v.vendorCode}). High-value stamps now require challan payment & approval again.`,
      });
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to update free High-Value access.',
      });
    } finally {
      setTogglingFreeHvUid('');
    }
  };

  const handleConfirmDeleteVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteVendorModal) return;
    setDeleteBusy(true);
    setVendorActionNotice(null);
    const targetName = deleteVendorModal.name;
    const targetEmail = deleteVendorModal.email;
    try {
      const res = await apiFetch<{
        ok: boolean;
        emailSent: boolean;
        fromEmail?: string;
      }>(`/api/admin/vendors/${encodeURIComponent(deleteVendorModal.uid)}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      setVendorActionNotice({
        type: 'ok',
        text: res.emailSent
          ? `Vendor ID (${targetName}) deleted and notification sent to ${targetEmail}.`
          : `Vendor ID (${targetName}) has been deleted.`,
      });
      setDeleteVendorModal(null);
      setDeleteReason('');
      await loadOverview();
      await loadEmailPool();
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to delete Vendor ID.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDeleteSingleSlipImage = async (challanId: string) => {
    setDeletingSlipId(challanId);
    setCleanSlipsMsg('');
    try {
      await apiFetch(`/api/admin/challans/${encodeURIComponent(challanId)}/slip`, {
        method: 'DELETE',
      });
      setChallans((prev) =>
        prev.map((c) => (c.id === challanId ? { ...c, slipImage: '' } : c)),
      );
      setConfirmDeleteSlipId('');
      setCleanSlipsMsg(
        `Deleted slip image for ${challanId}. All payment text & extracted details remain saved.`,
      );
    } catch (err) {
      setCleanSlipsMsg(err instanceof Error ? err.message : 'Failed to delete slip image.');
    } finally {
      setDeletingSlipId('');
    }
  };

  const handleBulkCleanSlips = async () => {
    setCleaningSlips(true);
    setCleanSlipsMsg('');
    try {
      const res = await apiFetch<{ ok: boolean; clearedCount: number; remainingCount: number }>(
        '/api/admin/challans/clean-slips',
        {
          method: 'POST',
          body: JSON.stringify({ olderThanDays: cleanOlderDays }),
        },
      );
      setConfirmCleanSlips(false);
      await loadOverview();
      setCleanSlipsMsg(
        res.clearedCount > 0
          ? `Removed ${res.clearedCount} processed slip image${res.clearedCount === 1 ? '' : 's'} (${res.remainingCount} still stored). All text records & extracted details are safe.`
          : 'No matching approved/rejected slip images found to remove.',
      );
    } catch (err) {
      setCleanSlipsMsg(err instanceof Error ? err.message : 'Failed to clean old slip images.');
    } finally {
      setCleaningSlips(false);
    }
  };

  const handleClearVendorPhotos = async (uid: string, name: string) => {
    setClearingPhotosUid(uid);
    setVendorActionNotice(null);
    try {
      await apiFetch(`/api/admin/vendors/${encodeURIComponent(uid)}/photos`, {
        method: 'DELETE',
      });
      setVendors((prev) =>
        prev.map((v) =>
          v.uid === uid
            ? { ...v, photoImage: '', cnicFrontImage: '', cnicBackImage: '' }
            : v,
        ),
      );
      setConfirmClearPhotosUid('');
      setVendorActionNotice({
        type: 'ok',
        text: `Cleared stored KYC photos for ${name}. Account text, CNIC number, stock & history remain saved.`,
      });
    } catch (err) {
      setVendorActionNotice({
        type: 'warn',
        text: err instanceof Error ? err.message : 'Failed to clear KYC photos.',
      });
    } finally {
      setClearingPhotosUid('');
    }
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVendor) return;
    setSavingVendor(true);
    setEditVendorErr('');
    try {
      const res = await apiFetch<{ vendor: VendorProfile }>(
        `/api/admin/vendors/${encodeURIComponent(editingVendor.uid)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            add100,
            add200,
            add300,
            vendorCode: editCode.trim(),
            name: editName.trim(),
            cnic: editCnic.trim(),
            email: editEmail.trim(),
            phone: editPhone.trim(),
            cityCode: editCityCode.trim(),
            officeLocation: editOfficeLocation.trim(),
            newPassword: editNewPassword || undefined,
            status: editStatus,
          }),
        },
      );
      setVendors((prev) => prev.map((v) => (v.uid === res.vendor.uid ? res.vendor : v)));
      setVendorActionNotice({
        type: 'ok',
        text: `Vendor ID (${res.vendor.name} · ${res.vendor.vendorCode}) updated successfully.`,
      });
      setEditingVendor(null);
      setEditNewPassword('');
      await loadOverview();
    } catch (err) {
      setEditVendorErr(err instanceof Error ? err.message : 'Failed to update vendor ID.');
    } finally {
      setSavingVendor(false);
    }
  };

  const handleToggleStamp = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/stamps/${encodeURIComponent(id)}/toggle`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadOverview();
    } finally {
      setBusyId('');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigMsg('');
    setConfigErr('');
    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: PortalConfig }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          portalName,
          subTitle,
          helpline,
          provincePrefix,
          paymentMode,
          showAccountDetails,
          bankName,
          accountTitle,
          accountNumber,
          iban,
          cardPaymentTitle,
          cardCheckoutUrl,
          cardPrivateNote,
          paymentQrImage,
          paymentTillId: paymentTillId.trim(),
          showPaymentTillId,
          howToPaySteps,
          approvalNotice,
          instructions,
          contactEmail,
          newAdminCnic: newAdminCnic.trim() || undefined,
        }),
      });
      onConfigUpdated(res.config);
      setNewAdminCnic('');
      setConfigMsg('Payment, Portal & Admin settings saved.');
    } catch (err) {
      setConfigErr(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePaymentQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setConfigErr('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressQrImage(file);
      setPaymentQrImage(compressed);
    } catch (err) {
      setConfigErr(err instanceof Error ? err.message : 'Could not load QR code image.');
    }
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setRateMsg('');
    setRateErr('');
    setSavingRates(true);
    try {
      const res = await apiFetch<{
        config: PortalConfig;
        notifiedCount: number;
        broadcast: {
          createdAt: string;
          createdDisplay: string;
          title: string;
          message: string;
          totalSent: number;
          dismissedCount: number;
          pendingCount: number;
        };
      }>('/api/admin/rates', {
        method: 'PUT',
        body: JSON.stringify({
          rate100,
          rate200,
          rate300,
          note: rateNote.trim(),
        }),
      });
      onConfigUpdated(res.config);
      setRateBroadcast(res.broadcast);
      setRateNote('');
      setRateMsg(
        `Stamp rates updated (Rs ${rate100} / Rs ${rate200} / Rs ${rate300}) and "Now Stamp Rate is Updated" notification sent to ${res.notifiedCount} Vendor ID(s).`,
      );
    } catch (err) {
      setRateErr(err instanceof Error ? err.message : 'Failed to update stamp rates.');
    } finally {
      setSavingRates(false);
    }
  };

  if (previewChallan) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPreviewChallan(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Challans
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Challan 32-A Slip
          </button>
        </div>
        <ChallanSlipDocument challan={previewChallan} config={config} />
      </div>
    );
  }

  if (previewStamp) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-neutral-200 rounded-md p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPreviewStamp(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printPdfBtn}
          </button>
        </div>
        <StampDocument stamp={previewStamp} template={config.lowStampTemplate} />
      </div>
    );
  }

  const todayPkt = getPktDateIso(new Date());
  const filteredChallans = challans;
  const filteredAdminStamps = stamps;

  const pendingCount = overviewCounts?.pendingChallans ?? challans.filter((c) => c.status === 'pending').length;
  const pendingVendorApps = vendors.filter((v) => v.status === 'pending');
  const rejectedVendorApps = vendors.filter((v) => v.status === 'rejected');
  const activeVendorsCount = overviewCounts?.activeVendors ?? vendors.filter((v) => v.status === 'active').length;
  const totalStampsCount = overviewCounts?.totalStamps ?? stamps.length;
  const pendingVendorsCount = overviewCounts?.pendingVendors ?? pendingVendorApps.length;

  return (
    <div className="space-y-6">
      {/* Slip / KYC Document Image Lightbox */}
      {(slipModalUrl || docLightbox) && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => {
            setSlipModalUrl(null);
            setDocLightbox(null);
          }}
        >
          <div
            className="bg-white rounded p-4 max-w-xl w-full space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-neutral-900">
                {docLightbox ? docLightbox.title : 'Uploaded Payment Slip'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSlipModalUrl(null);
                  setDocLightbox(null);
                }}
                className="px-3 py-1 text-xs font-bold bg-neutral-100 rounded cursor-pointer"
              >
                Close
              </button>
            </div>
            <img
              src={docLightbox ? docLightbox.url : slipModalUrl || ''}
              alt={docLightbox ? docLightbox.title : 'Payment Slip'}
              className="w-full max-h-[75vh] object-contain border border-neutral-200 rounded"
            />
          </div>
        </div>
      )}

      {/* Vendor KYC Gallery Modal */}
      {kycVendorModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setKycVendorModal(null)}
        >
          <div
            className="bg-white rounded p-5 max-w-3xl w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-neutral-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  KYC Verification Photos — {kycVendorModal.name} ({kycVendorModal.vendorCode})
                </h3>
                <p className="text-xs text-neutral-600 font-mono mt-0.5">
                  CNIC: {kycVendorModal.cnic} · Gmail: {kycVendorModal.email || '—'} · Phone:{' '}
                  {kycVendorModal.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKycVendorModal(null)}
                className="px-3 py-1 text-xs font-bold bg-neutral-100 rounded cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: 'Applicant Photo', url: kycVendorModal.photoImage },
                { label: 'CNIC Front Side', url: kycVendorModal.cnicFrontImage },
                { label: 'CNIC Back Side', url: kycVendorModal.cnicBackImage },
              ].map((doc) => (
                <div
                  key={doc.label}
                  className="border border-neutral-200 rounded p-2.5 bg-neutral-50 space-y-2"
                >
                  <p className="text-xs font-bold text-neutral-800">{doc.label}</p>
                  {doc.url ? (
                    <button
                      type="button"
                      onClick={() =>
                        setDocLightbox({
                          title: `${kycVendorModal.name} — ${doc.label}`,
                          url: doc.url || '',
                        })
                      }
                      className="block w-full cursor-pointer"
                    >
                      <img
                        src={doc.url}
                        alt={doc.label}
                        className="w-full h-40 object-cover rounded border border-neutral-300 hover:opacity-90"
                      />
                    </button>
                  ) : (
                    <div className="h-40 rounded border border-dashed border-neutral-300 flex items-center justify-center text-[11px] text-neutral-400">
                      Not uploaded
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Dialog for Approving / Rejecting Private Vendor ID */}
      {vendorDecisionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => !decisionBusy && setVendorDecisionModal(null)}
        >
          <form
            onSubmit={handleConfirmVendorDecision}
            className="bg-white rounded border border-neutral-300 shadow-lg max-w-lg w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5 border-b border-neutral-200 pb-3">
              {vendorDecisionModal.action === 'approve' ? (
                <CheckCircle2 className="w-5 h-5 text-[#1a7a3a] shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              )}
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  {vendorDecisionModal.action === 'approve'
                    ? 'Confirm Private Vendor ID Approval'
                    : 'Confirm Reject Vendor Application'}
                </h3>
                <p className="text-xs text-neutral-600 mt-0.5">
                  {vendorDecisionModal.action === 'approve'
                    ? 'Are you sure you want to approve and activate this Private Vendor ID?'
                    : 'Are you sure you want to reject this Private Vendor ID application?'}
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded p-3 text-xs space-y-1">
              <p>
                <span className="text-neutral-500">Applicant:</span>{' '}
                <strong className="text-neutral-900">{vendorDecisionModal.vendor.name}</strong> (
                <span className="font-mono">{vendorDecisionModal.vendor.vendorCode}</span>)
              </p>
              <p>
                <span className="text-neutral-500">CNIC:</span>{' '}
                <span className="font-mono">{vendorDecisionModal.vendor.cnic}</span> ·{' '}
                <span className="text-neutral-500">Phone:</span>{' '}
                <span className="font-mono">{vendorDecisionModal.vendor.phone}</span>
              </p>
              <p>
                <span className="text-neutral-500">Gmail / Email:</span>{' '}
                <span className="font-mono">{vendorDecisionModal.vendor.email || '—'}</span>
              </p>
              <p>
                <span className="text-neutral-500">Office:</span>{' '}
                {vendorDecisionModal.vendor.officeLocation} ({vendorDecisionModal.vendor.cityCode})
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Photo', url: vendorDecisionModal.vendor.photoImage },
                { label: 'CNIC Front', url: vendorDecisionModal.vendor.cnicFrontImage },
                { label: 'CNIC Back', url: vendorDecisionModal.vendor.cnicBackImage },
              ].map((img) => (
                <div key={img.label} className="text-center">
                  {img.url ? (
                    <img
                      src={img.url}
                      alt={img.label}
                      className="w-full h-16 object-cover rounded border border-neutral-300"
                    />
                  ) : (
                    <div className="w-full h-16 rounded border border-dashed border-neutral-300 flex items-center justify-center text-[10px] text-neutral-400">
                      Missing
                    </div>
                  )}
                  <span className="text-[10px] text-neutral-600">{img.label}</span>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-800 mb-1">
                {vendorDecisionModal.action === 'approve'
                  ? 'Approval Note (Optional)'
                  : 'Rejection Reason (Shown to Applicant)'}
              </label>
              <input
                type="text"
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={
                  vendorDecisionModal.action === 'approve'
                    ? 'Documents verified'
                    : 'e.g. Blurry CNIC back photo — please re-apply'
                }
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => setVendorDecisionModal(null)}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={decisionBusy}
                className={`px-4 py-2 text-xs font-bold text-white rounded cursor-pointer disabled:opacity-50 ${
                  vendorDecisionModal.action === 'approve'
                    ? 'bg-[#1a7a3a] hover:bg-[#14612e]'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {decisionBusy
                  ? 'Processing...'
                  : vendorDecisionModal.action === 'approve'
                  ? 'Confirm Approve ID'
                  : 'Confirm Reject Application'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send Verbatim Warning Modal */}
      {warnVendorModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => !warnBusy && setWarnVendorModal(null)}
        >
          <form
            onSubmit={handleSendWarning}
            className="bg-white rounded border border-neutral-300 shadow-lg max-w-lg w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5 border-b border-neutral-200 pb-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Send Official Warning to Vendor
                </h3>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Whatever you write below will be sent <strong>verbatim</strong> to{' '}
                  <strong className="font-mono">{warnVendorModal.email || 'no Gmail on file'}</strong>{' '}
                  and shown on their portal.
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded p-3 text-xs space-y-0.5">
              <p>
                <strong>{warnVendorModal.name}</strong> (
                <span className="font-mono">{warnVendorModal.vendorCode}</span>)
              </p>
              <p className="font-mono text-neutral-600">
                CNIC: {warnVendorModal.cnic} · Phone: {warnVendorModal.phone}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-800 mb-1">
                Warning Title / Email Subject
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={warnTitle}
                onChange={(e) => setWarnTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-800 mb-1">
                Exact Warning Message (Sent Verbatim to Gmail) *
              </label>
              <textarea
                required
                rows={5}
                maxLength={2000}
                value={warnMessage}
                onChange={(e) => setWarnMessage(e.target.value)}
                placeholder="Write the exact warning message here (Urdu or English) — it will be sent word-for-word to the vendor's Gmail..."
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a] resize-y"
              />
              <p className="text-[11px] text-neutral-500 text-right mt-1 tabular-nums">
                {warnMessage.length}/2000
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
              <button
                type="button"
                disabled={warnBusy}
                onClick={() => setWarnVendorModal(null)}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={warnBusy || warnMessage.trim().length < 2}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-700 rounded hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {warnBusy ? 'Sending...' : 'Send Warning to Gmail'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mandatory Confirmation Modal for Deleting Vendor ID */}
      {deleteVendorModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => !deleteBusy && setDeleteVendorModal(null)}
        >
          <form
            onSubmit={handleConfirmDeleteVendor}
            className="bg-white rounded border border-red-300 shadow-lg max-w-lg w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5 border-b border-neutral-200 pb-3">
              <Trash2 className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-red-800">
                  Confirm Delete Private Vendor ID
                </h3>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Are you sure you want to permanently delete this Vendor ID? Their login account and
                  pending requests will be removed, freeing their CNIC, Gmail, and phone number.
                  Already issued e-Stamp QR verification records stay archived.
                </p>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded p-3 text-xs space-y-1">
              <p>
                <strong>{deleteVendorModal.name}</strong> (
                <span className="font-mono">{deleteVendorModal.vendorCode}</span>)
              </p>
              <p className="font-mono text-neutral-700">
                CNIC: {deleteVendorModal.cnic} · Gmail: {deleteVendorModal.email || '—'}
              </p>
              <p className="font-mono text-neutral-700">
                Remaining Stock: Rs {deleteVendorModal.balance.toLocaleString()}/- · Issued:{' '}
                {deleteVendorModal.totalIssued}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-800 mb-1">
                Notice / Reason to Send to Vendor&apos;s Gmail (Optional)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Optional: write why this ID is being deleted (sent to their Gmail)..."
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded focus:outline-none focus:border-red-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteVendorModal(null)}
                className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleteBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-700 rounded hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleteBusy ? 'Deleting...' : 'Confirm Delete ID'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#ddd] rounded p-4">
          <p className="text-xs text-neutral-500">Pending Challans</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {pendingCount}
          </p>
        </div>
        <div className="bg-white border border-[#ddd] rounded p-4">
          <p className="text-xs text-neutral-500">Pending ID Applications</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {pendingVendorsCount}
          </p>
        </div>
        <div className="bg-white border border-neutral-200 rounded p-4">
          <p className="text-xs text-neutral-500">Active Vendors</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-neutral-900 mt-1">
            {activeVendorsCount}
          </p>
        </div>
        <div className="bg-white border border-neutral-200 rounded p-4">
          <p className="text-xs text-neutral-500">Total E-Stamps Issued</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1a7a3a] mt-1">
            {totalStampsCount}
          </p>
        </div>
      </div>

      {/* Section 1b: High-Value Stamp Challans (500+) */}
      {section === 'hv-challans' && (
        <AdminHighValueChallansTab stampTemplate={config.highStampTemplate} />
      )}

      {/* Section 1c: E-Stamp Template Editor (Low & High Value) */}
      {section === 'templates' && (
        <AdminTemplateEditorView config={config} onConfigUpdated={onConfigUpdated} />
      )}

      {/* Section 1d: Custom Portal Icons & Top Banner */}
      {section === 'icons' && (
        <AdminCustomIconsView config={config} onConfigUpdated={onConfigUpdated} />
      )}

      {/* Section 1: Challan Approvals */}
      {section === 'challans' && (
        <div className="bg-white border border-neutral-200 rounded overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#1a7a3a]" />
              <h2 className="text-base font-bold text-neutral-900">Challan Approvals &amp; Payment Slips</h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setChallanFilter(status)}
                  className={`px-3 py-1 text-xs font-bold rounded capitalize cursor-pointer ${
                    challanFilter === status
                      ? 'bg-[#1a7a3a] text-white'
                      : 'text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 border-b border-neutral-200 bg-neutral-50 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={challanSearch}
                onChange={(e) => setChallanSearch(e.target.value)}
                placeholder="Search Challan ID, Vendor Code, CNIC, or TID"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded"
              />
            </div>
            <input
              type="date"
              value={challanFrom}
              onChange={(e) => setChallanFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            />
            <input
              type="date"
              value={challanTo}
              onChange={(e) => setChallanTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            />
          </div>

          {/* Slip Image Storage & Cleanup Bar (keeps ALL text records & auto-read details permanently) */}
          {(() => {
            const withImages = challans.filter((ch) => Boolean(ch.slipImage));
            const totalChars = withImages.reduce((sum, ch) => sum + (ch.slipImage?.length || 0), 0);
            const approxBytes = Math.round(totalChars * 0.75);
            const sizeLabel =
              approxBytes >= 1_048_576
                ? `${(approxBytes / 1_048_576).toFixed(2)} MB`
                : `${Math.max(0, Math.round(approxBytes / 1024))} KB`;
            return (
              <div className="px-4 py-2.5 border-b border-neutral-200 bg-[#f7faf7] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-neutral-700">
                  <strong className="text-neutral-900">{withImages.length}</strong> slip image
                  {withImages.length === 1 ? '' : 's'} stored (
                  <span className="font-mono font-semibold">{sizeLabel}</span>) · Deleting images
                  keeps all payment text &amp; auto-detected details safe.
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={cleanOlderDays}
                    onChange={(e) => {
                      setCleanOlderDays(Number(e.target.value) || 0);
                      setConfirmCleanSlips(false);
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-neutral-300 rounded"
                  >
                    <option value={0}>All Approved / Rejected</option>
                    <option value={30}>Processed &gt; 30 days old</option>
                    <option value={90}>Processed &gt; 90 days old</option>
                  </select>

                  {!confirmCleanSlips ? (
                    <button
                      type="button"
                      disabled={withImages.length === 0 || cleaningSlips}
                      onClick={() => setConfirmCleanSlips(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer disabled:opacity-45"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete Old Slips
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={cleaningSlips}
                        onClick={() => void handleBulkCleanSlips()}
                        className="px-2.5 py-1 text-[11px] font-bold text-white bg-red-700 rounded hover:bg-red-800 cursor-pointer disabled:opacity-50"
                      >
                        {cleaningSlips ? 'Cleaning...' : 'Confirm Delete Images'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCleanSlips(false)}
                        className="px-2 py-1 text-[11px] font-semibold text-neutral-700 bg-white border border-neutral-300 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {cleanSlipsMsg && (
                  <p className="w-full text-[11px] font-semibold text-[#1a7a3a]">{cleanSlipsMsg}</p>
                )}
              </div>
            );
          })()}

          {loading ? (
            <div className="p-8 text-center text-sm text-neutral-500">{t.loading}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#1a7a3a] text-white">
                    <th className="py-2.5 px-3">Challan / Vendor</th>
                    <th className="py-2.5 px-3">Stamps Requested</th>
                    <th className="py-2.5 px-3">TID &amp; Slip</th>
                    <th className="py-2.5 px-3 text-right">Payable</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {filteredChallans.map((c) => (
                    <tr key={c.id} className="hover:bg-neutral-50">
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-neutral-900">{c.id}</p>
                        <p className="font-mono text-[11px] text-neutral-500 tabular-nums">
                          {c.createdDisplay || c.createdAt.slice(0, 10)}
                        </p>
                        <p className="font-semibold text-neutral-800 mt-0.5">
                          {c.vendorName} ({c.vendorCode})
                        </p>
                        <p className="font-mono text-neutral-500">
                          {c.vendorCnic} · {c.vendorPhone}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        <p>Rs 100 × {c.qty100}</p>
                        <p>Rs 200 × {c.qty200}</p>
                        <p>Rs 300 × {c.qty300}</p>
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <p className="font-semibold">
                          {c.paymentMethod} · <span className="font-mono">{c.transactionId}</span>
                        </p>
                        <p className="text-neutral-600">From: {c.senderAccount}</p>

                        {c.slipDetails && (
                          <div
                            className={`mt-1 p-2 border rounded text-[10.5px] space-y-0.5 text-neutral-700 ${
                              c.slipDetails.recipientCheck === 'mismatch'
                                ? 'bg-red-50 border-red-300'
                                : 'bg-[#f7faf7] border-[#cde3cd]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-[#145c2c]">
                              <span
                                className={
                                  c.slipDetails.recipientCheck === 'mismatch' ? 'text-red-800' : ''
                                }
                              >
                                Auto-Read: {c.slipDetails.bankOrApp || 'Receipt'}
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                {c.slipDetails.recipientCheck === 'matched' && (
                                  <span className="text-[9.5px] font-bold text-[#1a7a3a] bg-white border border-[#b7d9bf] px-1 py-0.5 rounded">
                                    Verified Receiver ✓
                                  </span>
                                )}
                                {c.slipDetails.recipientCheck === 'mismatch' && (
                                  <span className="text-[9.5px] font-bold text-red-800 bg-red-100 border border-red-300 px-1 py-0.5 rounded">
                                    Receiver Mismatch!
                                  </span>
                                )}
                                {c.slipDetails.recipientCheck === 'unverified' && (
                                  <span className="text-[9.5px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-1 py-0.5 rounded">
                                    Unverified
                                  </span>
                                )}
                                {c.slipDetails.amount !== null &&
                                  c.slipDetails.amount !== undefined && (
                                    <span
                                      className={
                                        Math.abs(c.slipDetails.amount - c.totalAmount) < 1
                                          ? 'text-[#1a7a3a]'
                                          : 'text-amber-800'
                                      }
                                    >
                                      Rs {c.slipDetails.amount.toLocaleString()}/-
                                      {Math.abs(c.slipDetails.amount - c.totalAmount) < 1
                                        ? ' ✓'
                                        : ' (Mismatch!)'}
                                    </span>
                                  )}
                              </div>
                            </div>
                            {(c.slipDetails.senderName || c.slipDetails.senderNumber) && (
                              <p>
                                Sender:{' '}
                                <strong>
                                  {[c.slipDetails.senderName, c.slipDetails.senderNumber]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </strong>
                              </p>
                            )}
                            {(c.slipDetails.recipientName ||
                              c.slipDetails.recipientAccount ||
                              c.slipDetails.recipientBank) && (
                              <p>
                                To:{' '}
                                {[
                                  c.slipDetails.recipientName,
                                  c.slipDetails.recipientAccount,
                                  c.slipDetails.recipientBank,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                            {c.slipDetails.paymentDateTime && (
                              <p className="font-mono text-[10px]">
                                {c.slipDetails.paymentDateTime}
                                {c.slipDetails.statusText ? ` · ${c.slipDetails.statusText}` : ''}
                              </p>
                            )}
                          </div>
                        )}

                        {c.slipImage ? (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setSlipModalUrl(c.slipImage)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              View Slip
                            </button>

                            {confirmDeleteSlipId === c.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingSlipId === c.id}
                                  onClick={() => void handleDeleteSingleSlipImage(c.id)}
                                  className="px-2 py-1 text-[10.5px] font-bold text-white bg-red-700 rounded cursor-pointer disabled:opacity-50"
                                >
                                  {deletingSlipId === c.id ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSlipId('')}
                                  className="px-1.5 py-1 text-[10.5px] font-semibold text-neutral-600 bg-white border border-neutral-300 rounded cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlipId(c.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                                title="Delete stored image only (keeps text record)"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete Image
                              </button>
                            )}
                          </div>
                        ) : (
                          c.status !== 'unpaid' && (
                            <p className="text-[10px] text-neutral-400 italic">
                              No image stored (text record kept)
                            </p>
                          )
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-neutral-900">
                        Rs {c.totalAmount.toLocaleString()}/-
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold capitalize ${
                            c.status === 'approved'
                              ? 'text-[#1a7a3a]'
                              : c.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {c.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {c.status === 'rejected' && <XCircle className="w-3.5 h-3.5" />}
                          {c.status === 'pending' && <Clock className="w-3.5 h-3.5" />}
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewChallan(c)}
                          className="px-2.5 py-1.5 font-semibold text-neutral-800 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                        >
                          Print Slip
                        </button>
                        {c.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleApproveChallan(c.id)}
                              className="px-3 py-1.5 font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                            >
                              {busyId === c.id ? '...' : 'Approve & Credit'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleRejectChallan(c.id)}
                              className="px-2.5 py-1.5 font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredChallans.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-neutral-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <LoadMoreBar
                shown={filteredChallans.length}
                total={challanPage.total}
                hasMore={challanPage.hasMore}
                loadingMore={challanPage.loadingMore}
                onLoadMore={() => void fetchChallansPage(true)}
                label="challans"
              />
            </div>
          )}
        </div>
      )}

      {/* Section 2: Vendor ID Applications, KYC Photos & Stock Management */}
      {section === 'vendors' && (
        <div className="space-y-6">
          {vendorActionNotice && (
            <div
              className={`rounded border p-3.5 text-xs font-semibold flex items-center justify-between gap-3 ${
                vendorActionNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-300 text-[#14612e]'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <span>{vendorActionNotice.text}</span>
              <button
                type="button"
                onClick={() => setVendorActionNotice(null)}
                className="text-xs font-bold underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Pending / Rejected ID Applications Queue */}
          <div className="bg-white border border-neutral-200 rounded overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#222]">
                  Private Vendor ID Applications
                </h2>
                <p className="text-xs text-neutral-500">
                  Review Applicant Photo, CNIC Front/Back, and details before confirming approval or rejection.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded">
                <button
                  type="button"
                  onClick={() => setAppTab('pending')}
                  className={`px-3 py-1 text-xs font-bold rounded cursor-pointer ${
                    appTab === 'pending'
                      ? 'bg-[#1a7a3a] text-white'
                      : 'text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  Pending ({pendingVendorApps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAppTab('rejected')}
                  className={`px-3 py-1 text-xs font-bold rounded cursor-pointer ${
                    appTab === 'rejected'
                      ? 'bg-red-700 text-white'
                      : 'text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  Rejected ({rejectedVendorApps.length})
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {(appTab === 'pending' ? pendingVendorApps : rejectedVendorApps).length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center">
                  {appTab === 'pending'
                    ? 'No pending Private Vendor ID applications.'
                    : 'No rejected applications.'}
                </p>
              ) : (
                (appTab === 'pending' ? pendingVendorApps : rejectedVendorApps).map((app) => (
                  <div
                    key={app.uid}
                    className="border border-neutral-200 rounded p-4 bg-neutral-50/70 space-y-3"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-neutral-900">{app.name}</span>
                          <span className="px-2 py-0.5 rounded bg-neutral-200 font-mono font-bold text-[11px] text-neutral-800">
                            {app.vendorCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                              app.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {app.status}
                          </span>
                        </div>
                        <p className="font-mono text-neutral-700">
                          CNIC: <strong>{app.cnic}</strong> · Phone: <strong>{app.phone}</strong>
                        </p>
                        <p className="text-neutral-700">
                          Gmail / Email: <strong className="font-mono">{app.email || '—'}</strong>
                        </p>
                        <p className="text-neutral-600">
                          Location: {app.officeLocation} ({app.cityCode}) · Applied:{' '}
                          <span className="font-mono">{app.createdAt.slice(0, 10)}</span>
                        </p>
                        {app.adminNote && (
                          <p className="text-red-700 font-semibold">Note: {app.adminNote}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openVendorDecision(app, 'approve')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve ID
                        </button>
                        {app.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => openVendorDecision(app, 'reject')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-red-700 bg-red-50 border border-red-300 rounded hover:bg-red-100 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject ID
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openWarnModal(app)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Warn
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteVendorModal(app)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    {/* 3 Uploaded Identity Photos */}
                    {(app.photoImage || app.cnicFrontImage || app.cnicBackImage) && (
                      <div className="flex items-center justify-end pt-2 border-t border-neutral-200">
                        {confirmClearPhotosUid === app.uid ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px]">
                            <span className="text-neutral-600">Delete images only?</span>
                            <button
                              type="button"
                              disabled={clearingPhotosUid === app.uid}
                              onClick={() => void handleClearVendorPhotos(app.uid, app.name)}
                              className="px-2 py-1 font-bold text-white bg-red-700 rounded cursor-pointer disabled:opacity-50"
                            >
                              {clearingPhotosUid === app.uid ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClearPhotosUid('')}
                              className="px-2 py-1 font-semibold text-neutral-700 bg-white border border-neutral-300 rounded cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmClearPhotosUid(app.uid)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Clear KYC Photos (Keep Account)
                          </button>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-neutral-200">
                      {[
                        { label: 'Applicant Photo', url: app.photoImage },
                        { label: 'CNIC Front Side', url: app.cnicFrontImage },
                        { label: 'CNIC Back Side', url: app.cnicBackImage },
                      ].map((doc) => (
                        <div
                          key={doc.label}
                          className="bg-white border border-neutral-200 rounded p-2 flex items-center gap-2.5"
                        >
                          {doc.url ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDocLightbox({
                                  title: `${app.name} — ${doc.label}`,
                                  url: doc.url || '',
                                })
                              }
                              className="shrink-0 cursor-pointer"
                            >
                              <img
                                src={doc.url}
                                alt={doc.label}
                                className="w-16 h-14 object-cover rounded border border-neutral-300 hover:opacity-90"
                              />
                            </button>
                          ) : (
                            <div className="w-16 h-14 rounded border border-dashed border-neutral-300 flex items-center justify-center text-[10px] text-neutral-400 shrink-0">
                              None
                            </div>
                          )}
                          <div className="text-[11px]">
                            <p className="font-bold text-neutral-800">{doc.label}</p>
                            {doc.url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDocLightbox({
                                    title: `${app.name} — ${doc.label}`,
                                    url: doc.url || '',
                                  })
                                }
                                className="text-[#1a7a3a] font-semibold hover:underline cursor-pointer mt-0.5"
                              >
                                View Large
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {editingVendor && (
            <form
              onSubmit={handleSaveVendor}
              className="portal-card border-[#1a7a3a] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#e4e8e5] pb-2.5">
                <div>
                  <h3 className="text-sm font-semibold text-[#1f2924]">
                    Edit Vendor ID &amp; Stock: {editingVendor.name}
                  </h3>
                  <p className="text-xs text-neutral-600 font-mono tabular-nums">
                    Current Stock: 100×{editingVendor.stock100} · 200×{editingVendor.stock200} · 300×
                    {editingVendor.stock300}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingVendor(null)}
                  className="text-xs font-semibold text-neutral-500 hover:text-neutral-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">CNIC</label>
                  <input
                    type="text"
                    required
                    value={editCnic}
                    onChange={(e) => setEditCnic(formatCnicInput(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone Number</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={editPhone}
                    onChange={(e) =>
                      setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="03001234567"
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Vendor Code</label>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">City Code</label>
                  <input
                    type="text"
                    value={editCityCode}
                    onChange={(e) => setEditCityCode(e.target.value.toUpperCase())}
                    maxLength={10}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Office Location</label>
                  <input
                    type="text"
                    value={editOfficeLocation}
                    onChange={(e) => setEditOfficeLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Reset Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm border border-[#dce2de] rounded bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#e8ece9]">
                <div>
                  <label className="block text-xs font-semibold mb-1">Add Rs 100 Qty</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={add100 === 0 ? '0' : String(add100)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setAdd100(d === '' ? 0 : Math.min(100000, Number(d)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Add Rs 200 Qty</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={add200 === 0 ? '0' : String(add200)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setAdd200(d === '' ? 0 : Math.min(100000, Number(d)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Add Rs 300 Qty</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={add300 === 0 ? '0' : String(add300)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setAdd300(d === '' ? 0 : Math.min(100000, Number(d)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans tabular-nums border border-[#dce2de] rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Account Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as VendorProfile['status'])
                    }
                    className="w-full px-3 py-2 text-sm border border-[#dce2de] rounded bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Banned / Suspended</option>
                    <option value="pending">Pending</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              {editVendorErr && (
                <p className="text-xs font-semibold text-red-700">{editVendorErr}</p>
              )}

              <button
                type="submit"
                disabled={savingVendor}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a7a3a] rounded hover:bg-[#145e2d] disabled:opacity-60 cursor-pointer"
              >
                {savingVendor ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving Changes...
                  </>
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4" />
                    Save Vendor Changes
                  </>
                )}
              </button>
            </form>
          )}

          <div className="bg-white border border-neutral-200 rounded overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#1a7a3a]" />
                <h2 className="text-base font-bold text-[#222]">Registered Vendors &amp; Stock</h2>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Search CNIC, name, Gmail, phone..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-neutral-300 rounded"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#1a7a3a] text-white">
                    <th className="py-2.5 px-3">Vendor &amp; CNIC</th>
                    <th className="py-2.5 px-3">Code, Gmail &amp; Phone</th>
                    <th className="py-2.5 px-3">Stock (100 / 200 / 300)</th>
                    <th className="py-2.5 px-3 text-right">Stock Value</th>
                    <th className="py-2.5 px-3 text-right">Issued</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {vendors
                    .filter((v) => {
                      const q = vendorSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        v.name.toLowerCase().includes(q) ||
                        v.cnic.toLowerCase().includes(q) ||
                        v.email.toLowerCase().includes(q) ||
                        v.phone.toLowerCase().includes(q) ||
                        v.vendorCode.toLowerCase().includes(q)
                      );
                    })
                    .map((v) => (
                      <tr key={v.uid} className="hover:bg-neutral-50">
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-neutral-900">{v.name}</p>
                          <p className="font-mono text-neutral-600">{v.cnic}</p>
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          <p className="font-bold">{v.vendorCode}</p>
                          <p className="text-neutral-600">{v.phone}</p>
                          {v.email && (
                            <p className="text-[11px] text-neutral-500">{v.email}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          <p>
                            Avail: 100×<strong>{v.stock100}</strong> · 200×<strong>{v.stock200}</strong> ·
                            300×<strong>{v.stock300}</strong>
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            Issued: 100×{v.issued100 || 0} · 200×{v.issued200 || 0} · 300×
                            {v.issued300 || 0}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                          Rs {v.balance.toLocaleString()}/-
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {v.totalIssued}
                        </td>
                        <td className="py-2.5 px-3 font-bold capitalize">
                          <span
                            className={
                              v.status === 'active'
                                ? 'text-[#1a7a3a]'
                                : v.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-red-700'
                            }
                          >
                            {v.status}
                          </span>
                          {v.warningMessage && (
                            <div className="mt-1 flex items-center gap-1.5 font-normal normal-case">
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Warned
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleClearWarning(v.uid)}
                                className="text-[10px] text-neutral-500 underline cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          {(v.photoImage || v.cnicFrontImage || v.cnicBackImage) && (
                            <button
                              type="button"
                              onClick={() => setKycVendorModal(v)}
                              className="px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                            >
                              KYC Photos
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={togglingHvUid === v.uid}
                            onClick={() => void handleToggleHighValue(v)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                              v.highValueEnabled
                                ? 'text-[#1a7a3a] bg-[#eef7f0] border-[#1a7a3a] hover:bg-[#dff0e3]'
                                : 'text-neutral-700 bg-white border-neutral-300 hover:bg-neutral-100'
                            }`}
                            title="Unlock or lock High-Value Stamps (Rs 500, 1000, 1200, 3000+) for this vendor"
                          >
                            {v.highValueEnabled ? (
                              <>
                                <Unlock className="w-3 h-3" />
                                Big Stamps: ON
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" />
                                Unlock Big Stamps
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={togglingFreeHvUid === v.uid}
                            onClick={() => void handleToggleHighValueFree(v)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer disabled:opacity-50 ${
                              v.highValueFreeAccess
                                ? 'text-white bg-[#1a7a3a] border-[#145e2d] hover:bg-[#145e2d]'
                                : 'text-[#155e2d] bg-[#f4faf5] border-[#a9cfb2] hover:bg-[#e5f3e8]'
                            }`}
                            title="Allow this vendor to issue unlimited High-Value stamps without payment or admin approval (all stamps logged daily; Rs 100–300 still need admin stock)"
                          >
                            <Zap className="w-3 h-3" />
                            {v.highValueFreeAccess ? 'Free HV: ON' : 'Allow Free HV'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReportInitialVendorUid(v.uid);
                              setStampsSubTab('daily-report');
                              onNavigateSection?.('stamps');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1f3f2d] bg-white border border-[#c8cec9] rounded hover:bg-neutral-100 cursor-pointer"
                            title="Open daily stamp issuance log & totals for this vendor"
                          >
                            <Calendar className="w-3 h-3" />
                            Daily Log
                          </button>
                          <button
                            type="button"
                            onClick={() => openVendorEdit(v)}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#dce2de] rounded hover:bg-neutral-50 cursor-pointer"
                          >
                            Edit / Stock
                          </button>
                          {v.status === 'suspended' ? (
                            <button
                              type="button"
                              onClick={() => openBanModal(v, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-[#eef5f0] border border-[#1a7a3a]/40 rounded hover:bg-[#dfeee4] cursor-pointer"
                            >
                              <UserCheck className="w-3 h-3" />
                              Unban
                            </button>
                          ) : v.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => openBanModal(v, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              Ban
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openWarnModal(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-white border border-amber-300 rounded hover:bg-amber-50 cursor-pointer"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            Warn
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteVendorModal(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  {vendors.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-neutral-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <LoadMoreBar
                shown={vendors.length}
                total={vendorPage.total}
                hasMore={vendorPage.hasMore}
                loadingMore={vendorPage.loadingMore}
                onLoadMore={() => void fetchVendorsPage(true)}
                label="vendors"
              />
            </div>
          </div>

          {banVendorModal && (
            <div
              className="no-print fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={(e) => void handleConfirmBanVendor(e)}
                className="bg-white border border-[#dce2de] rounded-md max-w-md w-full p-5 shadow-lg space-y-4"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-[#1f2924]">
                    {banVendorModal.ban ? 'Ban Vendor ID?' : 'Unban Vendor ID?'}
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {banVendorModal.ban
                      ? `${banVendorModal.vendor.name} (${banVendorModal.vendor.vendorCode}) will be signed out immediately and blocked from signing in until unbanned.`
                      : `${banVendorModal.vendor.name} (${banVendorModal.vendor.vendorCode}) will be restored to Active and can sign in again right away.`}
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#1f2924]">
                    {banVendorModal.ban ? 'Reason (optional)' : 'Note (optional)'}
                  </label>
                  <input
                    type="text"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    disabled={banBusy}
                    placeholder={
                      banVendorModal.ban
                        ? 'e.g. Policy violation / pending verification'
                        : 'e.g. Issue resolved'
                    }
                    className="w-full px-3 py-2 text-xs border border-[#dce2de] rounded bg-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#e8ece9]">
                  <button
                    type="button"
                    disabled={banBusy}
                    onClick={() => setBanVendorModal(null)}
                    className="px-4 py-2 text-xs font-semibold text-neutral-700 bg-white border border-[#dce2de] rounded hover:bg-neutral-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={banBusy}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded disabled:opacity-60 cursor-pointer ${
                      banVendorModal.ban
                        ? 'bg-red-700 hover:bg-red-800'
                        : 'bg-[#1a7a3a] hover:bg-[#145e2d]'
                    }`}
                  >
                    {banBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {banVendorModal.ban ? 'Banning...' : 'Unbanning...'}
                      </>
                    ) : banVendorModal.ban ? (
                      'Confirm Ban'
                    ) : (
                      'Confirm Unban'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Section 3: All Issued E-Stamps & Daily Report */}
      {section === 'stamps' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-[#d6dbd7] pb-2">
            <button
              type="button"
              onClick={() => setStampsSubTab('daily-report')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-[4px] border cursor-pointer ${
                stampsSubTab === 'daily-report'
                  ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                  : 'bg-white text-[#1f2924] border-[#cfd5d1] hover:bg-neutral-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Daily Stamp Report &amp; Log
            </button>
            <button
              type="button"
              onClick={() => setStampsSubTab('records')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-[4px] border cursor-pointer ${
                stampsSubTab === 'records'
                  ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                  : 'bg-white text-[#1f2924] border-[#cfd5d1] hover:bg-neutral-50'
              }`}
            >
              All Stamp Records ({stampPage.total || filteredAdminStamps.length})
            </button>
          </div>

          {stampsSubTab === 'daily-report' ? (
            <AdminDailyStampReport
              vendors={vendors}
              initialVendorUid={reportInitialVendorUid}
              onClearInitialVendor={() => setReportInitialVendorUid('')}
            />
          ) : (
        <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-neutral-900">
              All Issued E-Stamps ({stampPage.total || filteredAdminStamps.length})
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStampFrom(todayPkt);
                  setStampTo(todayPkt);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                  stampFrom === todayPkt && stampTo === todayPkt
                    ? 'bg-[#1a7a3a] text-white border-[#1a7a3a]'
                    : 'bg-white text-neutral-700 border-neutral-300'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setStampFrom('');
                  setStampTo('');
                  setStampSearch('');
                  setStampCnicSearch('');
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded border bg-white text-neutral-700 border-neutral-300 cursor-pointer"
              >
                All
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-neutral-200 bg-neutral-50 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={stampCnicSearch}
              onChange={(e) => setStampCnicSearch(formatCnicInput(e.target.value))}
              placeholder="Search CNIC (00000-*******-0)"
              className="px-3 py-1.5 text-xs font-mono bg-white border border-neutral-300 rounded"
            />
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stampSearch}
                onChange={(e) => setStampSearch(e.target.value)}
                placeholder="Search Serial, PID, Applicant..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded"
              />
            </div>
            <input
              type="date"
              value={stampFrom}
              onChange={(e) => setStampFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            />
            <input
              type="date"
              value={stampTo}
              onChange={(e) => setStampTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#1a7a3a] text-white">
                  <th className="py-2.5 px-3">Sr. / Stamp ID</th>
                  <th className="py-2.5 px-3">Date &amp; Time</th>
                  <th className="py-2.5 px-3">Applicant</th>
                  <th className="py-2.5 px-3">Vendor Information</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredAdminStamps.map((s) => (
                  <tr key={s.id} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <p>{s.id}</p>
                      <p className="text-[11px] text-neutral-500">
                        Vendor Sr. #{String(s.serialNo || 0).padStart(4, '0')}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                      <p>{s.issueDateDisplay}</p>
                      <p className="text-neutral-500">Valid: {s.validityDateDisplay}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-bold">{s.applicantName}</p>
                      <p className="font-mono text-neutral-500">{s.applicantCnic}</p>
                    </td>
                    <td className="py-2.5 px-3 max-w-[220px] truncate">
                      {s.vendorInformation}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                      Rs {s.amount}/-
                    </td>
                    <td className="py-2.5 px-3 font-bold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          s.status === 'valid' ? 'text-[#1a7a3a]' : 'text-red-700'
                        }`}
                      >
                        {s.status === 'valid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewStamp(s)}
                        className="px-2.5 py-1 font-semibold text-[#1a7a3a] bg-neutral-100 border border-neutral-300 rounded cursor-pointer"
                      >
                        View / Print
                      </button>
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => handleToggleStamp(s.id)}
                        className="px-2.5 py-1 font-semibold bg-neutral-100 border border-neutral-300 rounded cursor-pointer"
                      >
                        {s.status === 'valid' ? 'Void' : 'Restore'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredAdminStamps.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-neutral-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <LoadMoreBar
              shown={filteredAdminStamps.length}
              total={stampPage.total}
              hasMore={stampPage.hasMore}
              loadingMore={stampPage.loadingMore}
              onLoadMore={() => void fetchStampsPage(true)}
              label="stamps"
            />
          </div>
        </div>
          )}
        </div>
      )}

      {/* Section 4: Multi-Gmail Rotation & Email Alerts */}
      {section === 'email' && (
        <div className="space-y-6">
          {/* Summary & OTP Policy Card */}
          <div className="bg-white border border-neutral-200 rounded p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#1a7a3a]" />
                <div>
                  <h2 className="text-base font-bold text-[#222]">
                    Multi-Gmail Rotation Pool &amp; Automated Alerts
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Add 6–7 Gmail accounts with Google App Passwords. The portal rotates through them
                    automatically for OTPs, ID approval notices, Challan receipts, and Stamp alerts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadEmailPool()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Stats
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                <span className="text-neutral-500 block">Active Senders in Pool</span>
                <strong className="text-lg font-mono text-[#1a7a3a]">
                  {emailSenders.filter((s) => s.enabled).length} accounts
                </strong>
              </div>
              <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                <span className="text-neutral-500 block">Combined Daily Capacity</span>
                <strong className="text-lg font-mono text-neutral-900">
                  {emailSenders.reduce((a, s) => a + s.sentToday, 0)} /{' '}
                  {emailSenders
                    .filter((s) => s.enabled)
                    .reduce((a, s) => a + s.dailyLimit, 0)}{' '}
                  today
                </strong>
              </div>
              <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                <span className="text-neutral-500 block">All-Time Emails Delivered</span>
                <strong className="text-lg font-mono text-neutral-900">
                  {emailSenders.reduce((a, s) => a + s.totalSent, 0)}
                </strong>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-[#f7faf7] border border-[#b7d9bf] rounded text-xs text-neutral-900 cursor-pointer">
              <input
                type="checkbox"
                checked={requireStampOtp}
                onChange={(e) => void handleToggleOtpRequirement(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Require 6-Digit Gmail OTP Verification on Stamp Issuance:</strong> When checked
                (and at least 1 Gmail sender is active below), vendors must enter a 6-digit OTP code
                sent to their registered Gmail before issuing each stamp.
              </span>
            </label>
          </div>

          {/* Add Gmail Sender Form */}
          <div className="bg-white border border-neutral-200 rounded p-5 space-y-4">
            <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2">
              Add Gmail Sender Account (Up to 6–7+ Accounts)
            </h3>

            <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-950 leading-relaxed">
              <strong>How to get a Gmail App Password:</strong> Open Google Account →{' '}
              <strong>Security</strong> → enable <strong>2-Step Verification</strong> → open{' '}
              <strong>App Passwords</strong> → create a password for &quot;e-Stamping&quot; and
              paste the 16-character code below. Passwords are stored encrypted and never shown again.
            </div>

            <form onSubmit={handleAddEmailSender} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Label (Optional)</label>
                  <input
                    type="text"
                    value={senderLabel}
                    onChange={(e) => setSenderLabel(e.target.value)}
                    placeholder={`Gmail #${emailSenders.length + 1}`}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Gmail / Email Address *</label>
                  <input
                    type="email"
                    required
                    value={senderEmail}
                    onChange={(e) => setSenderEmail(e.target.value)}
                    placeholder="sender1@gmail.com"
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">16-Char App Password *</label>
                  <input
                    type="password"
                    required
                    value={senderAppPass}
                    onChange={(e) => setSenderAppPass(e.target.value)}
                    placeholder="xxxx xxxx xxxx xxxx"
                    className="w-full px-3 py-2 text-xs font-mono border border-neutral-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Daily Limit</label>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={senderDailyLimit}
                    onChange={(e) => setSenderDailyLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono border border-neutral-300 rounded"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCustomSmtp}
                    onChange={(e) => setShowCustomSmtp(e.target.checked)}
                  />
                  <span>Use custom SMTP host (optional — for Brevo / custom domain)</span>
                </label>

                <button
                  type="submit"
                  disabled={savingSender}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  {savingSender ? 'Saving...' : 'Add to Gmail Rotation Pool'}
                </button>
              </div>

              {showCustomSmtp && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-neutral-50 border border-neutral-200 rounded p-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">SMTP Host</label>
                    <input
                      type="text"
                      value={senderSmtpHost}
                      onChange={(e) => setSenderSmtpHost(e.target.value)}
                      placeholder="smtp.gmail.com"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-neutral-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">SMTP Port</label>
                    <select
                      value={senderSmtpPort}
                      onChange={(e) => setSenderSmtpPort(Number(e.target.value))}
                      className="w-full px-3 py-1.5 text-xs font-mono border border-neutral-300 rounded bg-white"
                    >
                      <option value={465}>465 (SSL)</option>
                      <option value={587}>587 (STARTTLS)</option>
                      <option value={2525}>2525</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">SMTP Username (Optional)</label>
                    <input
                      type="text"
                      value={senderSmtpUser}
                      onChange={(e) => setSenderSmtpUser(e.target.value)}
                      placeholder="Defaults to Email above"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-neutral-300 rounded bg-white"
                    />
                  </div>
                </div>
              )}

              {senderMsg && <p className="text-xs font-bold text-[#1a7a3a]">{senderMsg}</p>}
              {senderErr && <p className="text-xs font-bold text-red-700">{senderErr}</p>}
            </form>
          </div>

          {/* Sender Pool Table with Individual Test Email */}
          <div className="bg-white border border-neutral-200 rounded overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-neutral-900">
                Configured Gmail Senders ({emailSenders.length})
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="email"
                  value={testTargetEmail}
                  onChange={(e) => setTestTargetEmail(e.target.value)}
                  placeholder="Enter destination email for Test..."
                  className="px-3 py-1.5 text-xs border border-neutral-300 rounded w-64"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#1a7a3a] text-white">
                    <th className="py-2.5 px-3">Label &amp; Gmail</th>
                    <th className="py-2.5 px-3">Today / Limit</th>
                    <th className="py-2.5 px-3">Total Sent</th>
                    <th className="py-2.5 px-3">Status / Last Error</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {emailSenders.map((s) => (
                    <tr key={s.id} className="hover:bg-neutral-50">
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-neutral-900">{s.label}</p>
                        <p className="font-mono text-neutral-600">{s.email}</p>
                        <p className="text-[10px] text-neutral-400 font-mono">
                          {s.smtpHost}:{s.smtpPort}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        <strong>{s.sentToday}</strong> / {s.dailyLimit}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{s.totalSent}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                            !s.enabled
                              ? 'bg-neutral-200 text-neutral-700'
                              : s.sentToday >= s.dailyLimit
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-[#1a7a3a]'
                          }`}
                        >
                          {!s.enabled
                            ? 'Paused'
                            : s.sentToday >= s.dailyLimit
                            ? 'Daily Cap Reached'
                            : 'Active'}
                        </span>
                        {s.lastError && (
                          <p className="text-[11px] text-red-700 mt-1 max-w-xs truncate" title={s.lastError}>
                            {s.lastError}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={testingSenderId === s.id}
                          onClick={() => void handleTestSender(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1a7a3a] bg-[#eef7f0] border border-[#b7d9bf] rounded hover:bg-[#dff0e3] cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          {testingSenderId === s.id ? 'Sending...' : 'Test'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleSender(s.id)}
                          className="px-2.5 py-1 text-xs font-semibold bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                        >
                          {s.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSender(s.id)}
                          className="inline-flex items-center px-2 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
                          title="Delete Sender"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {emailSenders.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-neutral-500">
                        No Gmail sender accounts added yet. Add 1 to 7 Gmail accounts above to start
                        sending OTPs and notifications.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Email Delivery Logs */}
          <div className="bg-white border border-neutral-200 rounded overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2.5">
              <h3 className="text-sm font-bold text-neutral-900">
                Recent Automated Email Delivery Logs ({emailLogPage.total || emailLogs.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={emailLogSearch}
                    onChange={(e) => setEmailLogSearch(e.target.value)}
                    placeholder="Search email, subject, type..."
                    className="pl-8 pr-2.5 py-1 text-xs bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                  />
                </div>
                <select
                  value={emailLogStatus}
                  onChange={(e) => setEmailLogStatus(e.target.value as 'all' | 'sent' | 'failed')}
                  className="px-2 py-1 text-xs bg-white border border-neutral-300 rounded"
                >
                  <option value="all">All Status</option>
                  <option value="sent">Sent</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-100 text-neutral-700 border-b border-neutral-200">
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">To (Recipient)</th>
                    <th className="py-2 px-3">From (Sender Gmail)</th>
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {emailLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-neutral-50">
                      <td className="py-2 px-3 font-mono text-[11px] uppercase">{log.templateType}</td>
                      <td className="py-2 px-3 font-mono">{log.toEmail}</td>
                      <td className="py-2 px-3 font-mono text-neutral-600">{log.fromEmail}</td>
                      <td className="py-2 px-3 max-w-xs truncate">{log.subject}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-bold ${
                            log.status === 'sent' ? 'text-[#1a7a3a]' : 'text-red-700'
                          }`}
                        >
                          {log.status}
                        </span>
                        {log.errorMessage && (
                          <p className="text-[10px] text-red-600 max-w-[200px] truncate">
                            {log.errorMessage}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                  {emailLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-neutral-500">
                        No email logs yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <LoadMoreBar
                shown={emailLogs.length}
                total={emailLogPage.total}
                hasMore={emailLogPage.hasMore}
                loadingMore={emailLogPage.loadingMore}
                onLoadMore={() => void fetchEmailLogsPage(true)}
                label="email logs"
              />
            </div>
          </div>
        </div>
      )}

      {/* Section 5: Editable Payment & Admin Secret Settings */}
      {section === 'settings' && (
        <div className="max-w-3xl space-y-5">
          <SiteStatusControl config={config} onConfigUpdated={onConfigUpdated} />
          <div className="portal-card p-6">
          <div className="flex items-center gap-2 border-b border-[#e4e8e5] pb-3 mb-5">
            <Settings className="w-5 h-5 text-[#1a7a3a]" />
            <h2 className="text-base font-semibold text-[#1f2924]">
              Editable Payment, Portal &amp; Secret Admin ID Settings
            </h2>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Portal Title</label>
                <input
                  type="text"
                  required
                  value={portalName}
                  onChange={(e) => setPortalName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Portal Subtitle</label>
                <input
                  type="text"
                  required
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Helpline Banner Text</label>
                <input
                  type="text"
                  required
                  value={helpline}
                  onChange={(e) => setHelpline(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Stamp Prefix (e.g. PB)</label>
                <input
                  type="text"
                  required
                  value={provincePrefix}
                  onChange={(e) => setProvincePrefix(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded"
                />
              </div>
            </div>

            {/* Payment Mode Switch: Normal vs Card Payment */}
            <div className="border border-neutral-200 rounded p-4 bg-neutral-50 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-neutral-900">
                    Vendor Payment Method Mode
                  </p>
                  <p className="text-[11px] text-neutral-600">
                    Normal mode shows only the <strong>Scan to Pay</strong> QR code by default. Bank
                    / Account Number is strictly optional.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMode('normal')}
                  className={`flex items-start gap-2.5 p-3 rounded border text-left cursor-pointer transition-colors ${
                    paymentMode === 'normal'
                      ? 'bg-white border-[#1a7a3a] ring-1 ring-[#1a7a3a]'
                      : 'bg-white/60 border-neutral-300 hover:bg-white'
                  }`}
                >
                  <QrCode
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      paymentMode === 'normal' ? 'text-[#1a7a3a]' : 'text-neutral-500'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold text-neutral-900">
                      Normal Mode (Scan to Pay — QR Code)
                    </p>
                    <p className="text-[11px] text-neutral-600 mt-0.5">
                      Shows QR code (&ldquo;Scan to Pay&rdquo;) + &ldquo;Upload Your Payment Slip
                      for Proof&rdquo;. Account number is optional.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMode('card')}
                  className={`flex items-start gap-2.5 p-3 rounded border text-left cursor-pointer transition-colors ${
                    paymentMode === 'card'
                      ? 'bg-white border-[#1a7a3a] ring-1 ring-[#1a7a3a]'
                      : 'bg-white/60 border-neutral-300 hover:bg-white'
                  }`}
                >
                  <CreditCard
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      paymentMode === 'card' ? 'text-[#1a7a3a]' : 'text-neutral-500'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold text-neutral-900">
                      Card Payment Mode (Private Settlement)
                    </p>
                    <p className="text-[11px] text-neutral-600 mt-0.5">
                      Hides all personal Bank / Account / IBAN details &amp; switches to Online
                      Card Checkout + How-to-Pay guide.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {paymentMode === 'normal' ? (
              <div className="space-y-4">
                {/* Single Base Payment QR Code (Auto-Amount Generator) */}
                <AdminAmountQrManager />

                {/* Payment Till ID Fallback */}
                <div className="border border-amber-200 rounded p-4 bg-amber-50/60 space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showPaymentTillId}
                      onChange={(e) => setShowPaymentTillId(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1a7a3a] cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-neutral-900 block">
                        Show Payment Till ID below QR Code to Vendors
                      </span>
                      <span className="text-[11px] text-neutral-600">
                        {showPaymentTillId
                          ? 'Visible — vendors see this Till ID below every payment QR code with an exact-amount reminder.'
                          : 'Hidden — vendors only see the QR code. Turn ON anytime if QR shows "already under use".'}
                      </span>
                    </div>
                  </label>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-neutral-800">
                      Till ID (Editable anytime)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={paymentTillId}
                      onChange={(e) => setPaymentTillId(e.target.value)}
                      placeholder="e.g. 98765432 or JazzCash / Easypaisa Till ID"
                      className="w-full sm:max-w-sm px-3 py-2 text-sm font-mono border border-neutral-300 bg-white rounded"
                    />
                  </div>
                </div>

                {/* Optional Toggle for Bank / Account Details */}
                <div className="border border-neutral-200 rounded p-4 bg-white space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showAccountDetails}
                      onChange={(e) => setShowAccountDetails(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1a7a3a] cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-neutral-900 block">
                        Show Bank / Account Number alongside QR Code (Optional)
                      </span>
                      <span className="text-[11px] text-neutral-600">
                        {showAccountDetails
                          ? 'Only the fields you fill in below will be shown alongside the QR code.'
                          : 'Currently hidden — vendors see only the QR Code ("Scan to Pay") and all account numbers remain hidden.'}
                      </span>
                    </div>
                  </label>

                  {showAccountDetails && (
                    <div className="space-y-3 pt-2 border-t border-neutral-200">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold mb-1">
                            Bank / Wallet Service (Optional)
                          </label>
                          <input
                            type="text"
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            placeholder="e.g. Meezan Bank / Raast"
                            className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold mb-1">
                            Account Title (Optional)
                          </label>
                          <input
                            type="text"
                            value={accountTitle}
                            onChange={(e) => setAccountTitle(e.target.value)}
                            placeholder="e.g. Treasury Account Title"
                            className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold mb-1">
                            Account / Mobile Number (Optional)
                          </label>
                          <input
                            type="text"
                            value={accountNumber}
                            onChange={(e) => setAccountNumber(e.target.value)}
                            placeholder="Optional account or wallet number"
                            className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold mb-1">
                            IBAN / Raast ID (Optional)
                          </label>
                          <input
                            type="text"
                            value={iban}
                            onChange={(e) => setIban(e.target.value)}
                            placeholder="Optional IBAN / Raast ID"
                            className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    Payment Instructions (Shown on Challan 32-A)
                  </label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                  />
                </div>
              </div>
            ) : (
              <div className="border border-[#b7d9bf] bg-[#f7faf7] rounded p-4 space-y-4">
                <div className="flex items-start gap-2 text-xs text-[#1a7a3a]">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong>Privacy Active:</strong> Your personal Bank, Account Title, Number,
                    IBAN, JazzCash, and Easypaisa options are completely removed from the Vendor
                    Challan page and public API while Card Mode is selected.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      Card Checkout Section Title
                    </label>
                    <input
                      type="text"
                      required
                      value={cardPaymentTitle}
                      onChange={(e) => setCardPaymentTitle(e.target.value)}
                      placeholder="Online Debit / Credit Card Checkout"
                      className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">
                      Hosted Card Payment Link (https://...)
                    </label>
                    <input
                      type="url"
                      value={cardCheckoutUrl}
                      onChange={(e) => setCardCheckoutUrl(e.target.value)}
                      placeholder="https://pay.example.com/your-merchant-link"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded"
                    />
                    <p className="text-[11px] text-neutral-600 mt-1">
                      Connect a hosted merchant checkout link (e.g., PayFast, Safepay, NayaPay
                      Business, or UBL Payment Link) linked to your UBL account/card so vendors
                      pay by card without seeing your personal details.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    Private UBL Card / Settlement Note (Admin-Only — Never Shown to Vendors)
                  </label>
                  <input
                    type="text"
                    value={cardPrivateNote}
                    onChange={(e) => setCardPrivateNote(e.target.value)}
                    placeholder="Private settlement reference (kept strictly inside Admin Settings)"
                    className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    &quot;How to Pay&quot; Dropdown Steps (Shown Clearly Open on Challan Page)
                  </label>
                  <textarea
                    rows={4}
                    value={howToPaySteps}
                    onChange={(e) => setHowToPaySteps(e.target.value)}
                    placeholder="One step per line explaining how vendors complete card payment and submit Challan 32-A..."
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded leading-relaxed"
                  />
                </div>
              </div>
            )}

            {/* Optional Payment QR Code Upload (Card Mode only; Normal Mode has it at the top) */}
            {paymentMode === 'card' && (
              <div className="border border-neutral-200 rounded p-4 bg-neutral-50 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <QrCode className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-neutral-900">
                        Payment QR Code (Optional — Shown on Generated Challan 32-A)
                      </p>
                      <p className="text-[11px] text-neutral-600 mt-0.5">
                        If uploaded, vendors see this QR code under &ldquo;Scan to Pay&rdquo; on
                        their generated Challan 32-A slip.
                      </p>
                    </div>
                  </div>

                  {paymentQrImage && (
                    <button
                      type="button"
                      onClick={() => setPaymentQrImage('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove QR Code
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {paymentQrImage && (
                    <div className="p-2 bg-white border border-neutral-300 rounded w-fit shrink-0">
                      <img
                        src={paymentQrImage}
                        alt="Uploaded Payment QR"
                        className="w-28 h-28 object-contain"
                      />
                    </div>
                  )}

                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#1a7a3a] bg-white border border-dashed border-[#1a7a3a] rounded cursor-pointer hover:bg-[#f4fbf6] w-fit">
                    <Upload className="w-4 h-4" />
                    <span>
                      {paymentQrImage
                        ? 'Replace Payment QR Code'
                        : 'Upload Payment QR Code (PNG / JPG)'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePaymentQrUpload}
                      className="hidden"
                    />
                  </label>

                  <div className="pt-3 border-t border-neutral-200 space-y-2">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showPaymentTillId}
                        onChange={(e) => setShowPaymentTillId(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#1a7a3a] cursor-pointer"
                      />
                      <div>
                        <span className="text-xs font-bold text-neutral-900 block">
                          Show Payment Till ID below QR Code to Vendors
                        </span>
                        <span className="text-[11px] text-neutral-600">
                          {showPaymentTillId
                            ? 'Currently visible below the QR code with an exact-amount reminder.'
                            : 'Currently hidden from vendors.'}
                        </span>
                      </div>
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={paymentTillId}
                      onChange={(e) => setPaymentTillId(e.target.value)}
                      placeholder="e.g. 98765432"
                      className="w-full sm:max-w-sm px-3 py-2 text-sm font-mono border border-neutral-300 bg-white rounded"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">
                2-Day Approval Notice (Shown on Challan Page)
              </label>
              <textarea
                rows={2}
                value={approvalNotice}
                onChange={(e) => setApprovalNotice(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-200">
              <div>
                <label className="block text-xs font-bold mb-1">Support Contact Email</label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  Change Secret Admin CNIC / Access ID (Optional)
                </label>
                <input
                  type="text"
                  value={newAdminCnic}
                  onChange={(e) => setNewAdminCnic(e.target.value)}
                  placeholder="Leave blank to keep current Admin ID"
                  className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded"
                />
              </div>
            </div>

            {configMsg && <p className="text-xs font-bold text-[#1a7a3a]">{configMsg}</p>}
            {configErr && <p className="text-xs font-bold text-red-600">{configErr}</p>}

            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingConfig ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
          </div>

          <AdminTelegramSettings />
        </div>
      )}

      {/* Section 6: Stamp Rates Update Authority & Vendor Broadcast Notifications */}
      {section === 'rates' && (
        <div className="max-w-3xl space-y-6">
          <div className="bg-white border border-neutral-200 rounded p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-[#1a7a3a]" />
                <div>
                  <h2 className="text-base font-bold text-[#222]">
                    Stamp Challan Rates &amp; Vendor Notification
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Update Private Vendor ID Challan 32-A rates for Rs 100, Rs 200, and Rs 300
                    stamps. Every Vendor ID automatically receives an on-login notification.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveRates} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="border border-neutral-200 rounded p-3.5 bg-neutral-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900">Rs 100/- Stamp</span>
                    <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
                      Current: Rs {config.rate100 ?? 50}
                    </span>
                  </div>
                  <label className="block text-[11px] font-semibold text-neutral-600">
                    New Vendor Rate (PKR)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={String(rate100)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setRate100(Math.max(1, Math.min(50000, Number(d) || 0)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans font-bold bg-white border border-neutral-300 rounded tabular-nums"
                  />
                </div>

                <div className="border border-neutral-200 rounded p-3.5 bg-neutral-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900">Rs 200/- Stamp</span>
                    <span className="text-[11px] font-sans text-neutral-500 tabular-nums">
                      Current: Rs {config.rate200 ?? 100}
                    </span>
                  </div>
                  <label className="block text-[11px] font-semibold text-neutral-600">
                    New Vendor Rate (PKR)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={String(rate200)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setRate200(Math.max(1, Math.min(50000, Number(d) || 0)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans font-bold bg-white border border-neutral-300 rounded tabular-nums"
                  />
                </div>

                <div className="border border-neutral-200 rounded p-3.5 bg-neutral-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900">Rs 300/- Stamp</span>
                    <span className="text-[11px] font-sans text-neutral-500 tabular-nums">
                      Current: Rs {config.rate300 ?? 150}
                    </span>
                  </div>
                  <label className="block text-[11px] font-semibold text-neutral-600">
                    New Vendor Rate (PKR)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={String(rate300)}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      setRate300(Math.max(1, Math.min(50000, Number(d) || 0)));
                    }}
                    className="w-full px-3 py-2 text-sm font-sans font-bold bg-white border border-neutral-300 rounded tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  Rate Update Note for Vendors (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={rateNote}
                  onChange={(e) => setRateNote(e.target.value)}
                  placeholder="e.g. Revised stamp challan rates effective immediately"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>

              <div className="bg-[#f4fbf6] border border-[#b7d9bf] rounded p-3 text-xs text-neutral-800 flex items-start gap-2.5">
                <BellRing className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
                <span>
                  Saving rates immediately updates Challan 32-A amounts across the portal and sends
                  a simple dismissible notice asking vendors to check updated totals inside{' '}
                  <strong>Generate Challan 32-A</strong> (rate numbers stay hidden everywhere else
                  on the site).
                </span>
              </div>

              {rateMsg && <p className="text-xs font-bold text-[#1a7a3a]">{rateMsg}</p>}
              {rateErr && <p className="text-xs font-bold text-red-700">{rateErr}</p>}

              <button
                type="submit"
                disabled={savingRates}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingRates ? 'Updating & Notifying...' : 'Update Stamp Rates & Notify Vendors'}
              </button>
            </form>
          </div>

          {rateBroadcast && (
            <div className="bg-white border border-neutral-200 rounded p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-neutral-200 pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    Latest Rate Update Broadcast Status
                  </h3>
                  <p className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                    Sent: {rateBroadcast.createdDisplay}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadRateStatus()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                  <span className="text-neutral-500 block">Vendor IDs Notified</span>
                  <strong className="text-lg font-mono tabular-nums text-neutral-900">
                    {rateBroadcast.totalSent}
                  </strong>
                </div>
                <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                  <span className="text-neutral-500 block">Dismissed by Vendors</span>
                  <strong className="text-lg font-mono tabular-nums text-[#1a7a3a]">
                    {rateBroadcast.dismissedCount}
                  </strong>
                </div>
                <div className="bg-neutral-50 border border-neutral-200 rounded p-3">
                  <span className="text-neutral-500 block">Pending Dismissal</span>
                  <strong className="text-lg font-mono tabular-nums text-amber-700">
                    {rateBroadcast.pendingCount}
                  </strong>
                </div>
              </div>

              <p className="text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 rounded p-3 leading-relaxed">
                <strong>{rateBroadcast.title}:</strong> {rateBroadcast.message}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
