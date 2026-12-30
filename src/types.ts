export type Language = 'en' | 'ur';

export interface VendorProfile {
  uid: string;
  cnic: string;
  name: string;
  email: string;
  phone: string;
  vendorCode: string;
  cityCode: string;
  officeLocation: string;
  stock100: number;
  stock200: number;
  stock300: number;
  issued100: number;
  issued200: number;
  issued300: number;
  purchased100: number;
  purchased200: number;
  purchased300: number;
  balance: number;
  totalIssued: number;
  status: 'pending' | 'active' | 'rejected' | 'suspended';
  adminNote?: string;
  warningMessage?: string;
  warningAt?: string;
  photoImage?: string;
  cnicFrontImage?: string;
  cnicBackImage?: string;
  highValueEnabled?: boolean;
  highValueFreeAccess?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMode = 'normal' | 'card';

export interface PortalConfig {
  portalName: string;
  subTitle: string;
  helpline: string;
  provincePrefix: string;
  paymentMode?: PaymentMode;
  showAccountDetails?: boolean;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  cardPaymentTitle?: string;
  cardCheckoutUrl?: string;
  cardPrivateNote?: string;
  paymentQrImage?: string;
  paymentTillId?: string;
  showPaymentTillId?: boolean;
  hasBaseQr?: boolean;
  howToPaySteps?: string;
  approvalNotice: string;
  instructions: string;
  contactEmail: string;
  requireStampEmailOtp?: boolean;
  rate100?: number;
  rate200?: number;
  rate300?: number;
  ratesUpdatedAt?: string;
  lowStampTemplate?: StampTemplateConfig;
  highStampTemplate?: StampTemplateConfig;
  siteOffline?: boolean;
  siteOfflineMessage?: string;
  siteOfflineAt?: string;
  customIcons?: Record<string, string>;
}

export type QrPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type LogoPosition = 'left' | 'center' | 'right';
export type WatermarkPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type StampElementId =
  | 'logo'
  | 'watermark'
  | 'heading'
  | 'summary'
  | 'details'
  | 'divider'
  | 'note'
  | 'qr'
  | 'pageNumber';

export interface StampElementOffset {
  x: number; // mm offset from default position
  y: number; // mm offset from default position
}

export type StampLayoutOffsets = Partial<Record<StampElementId, StampElementOffset>>;
export type StampLayoutScales = Partial<Record<StampElementId, number>>; // percentage (50..220, default 100)

export interface StampTemplateConfig {
  heading: string;
  subHeading: string;
  urduNote: string;
  qrPosition: QrPosition;
  qrCaption: string;
  logoImage: string;
  logoSize?: number; // mm (10..65)
  logoPosition?: LogoPosition;
  logoOffsetX?: number; // mm (-160..160)
  logoOffsetY?: number; // mm (-100..220)
  watermarkImage: string;
  showWatermark: boolean;
  watermarkOpacity: number;
  watermarkSize?: number; // mm (30..190)
  watermarkPosition?: WatermarkPosition;
  watermarkOffsetX?: number; // mm (-120..120)
  watermarkOffsetY?: number; // mm (-160..160)
  dividerText: string;
  showPageNumbers: boolean;
  layoutOffsets?: StampLayoutOffsets;
  layoutScales?: StampLayoutScales;
}

export const DEFAULT_LOW_STAMP_TEMPLATE: StampTemplateConfig = {
  heading: 'E-STAMP',
  subHeading: '',
  urduNote:
    'نوٹ : یہ ایک پرائیویٹ آئی ڈی ہے۔ تاریخ اجرا سے سات دنوں تک قابل استعمال اور تصدیق کیو آر کوڈ سے ممکن ہے۔',
  qrPosition: 'top-right',
  qrCaption: 'Scan for online verification',
  logoImage: '',
  logoSize: 14,
  logoPosition: 'left',
  logoOffsetX: 0,
  logoOffsetY: 0,
  watermarkImage: '',
  showWatermark: false,
  watermarkOpacity: 15,
  watermarkSize: 88,
  watermarkPosition: 'center',
  watermarkOffsetX: 0,
  watermarkOffsetY: 0,
  dividerText: '',
  showPageNumbers: false,
  layoutOffsets: {},
  layoutScales: {},
};

export const DEFAULT_HIGH_STAMP_TEMPLATE: StampTemplateConfig = {
  heading: 'E-STAMP',
  subHeading: '(PRIVATE VENDOR ID)',
  urduNote:
    'نوٹ : یہ ایک پرائیویٹ آئی ڈی ہے۔ تاریخ اجرا سے سات دنوں تک قابل استعمال اور تصدیق کیو آر کوڈ سے ممکن ہے۔',
  qrPosition: 'bottom-right',
  qrCaption: '',
  logoImage: '',
  logoSize: 32,
  logoPosition: 'left',
  logoOffsetX: 0,
  logoOffsetY: 0,
  watermarkImage: '',
  showWatermark: true,
  watermarkOpacity: 18,
  watermarkSize: 108,
  watermarkPosition: 'center',
  watermarkOffsetX: 0,
  watermarkOffsetY: 18,
  dividerText: 'Please Write Below This Line',
  showPageNumbers: true,
  layoutOffsets: {},
  layoutScales: {},
};

export function getElementScalePct(
  tpl: StampTemplateConfig | undefined,
  id: StampElementId,
): number {
  const raw = Number(tpl?.layoutScales?.[id] ?? 100);
  if (!Number.isFinite(raw)) return 100;
  const max = id === 'qr' ? 220 : 200;
  return Math.max(50, Math.min(max, Math.round(raw)));
}

export function getElementScale(
  tpl: StampTemplateConfig | undefined,
  id: StampElementId,
): number {
  return getElementScalePct(tpl, id) / 100;
}

export function getElementOffsetMm(
  tpl: StampTemplateConfig | undefined,
  id: StampElementId,
): { x: number; y: number } {
  if (!tpl) return { x: 0, y: 0 };
  if (id === 'logo') {
    return {
      x: Math.max(-160, Math.min(160, Number(tpl.logoOffsetX ?? 0) || 0)),
      y: Math.max(-100, Math.min(220, Number(tpl.logoOffsetY ?? 0) || 0)),
    };
  }
  if (id === 'watermark') {
    return {
      x: Math.max(-120, Math.min(120, Number(tpl.watermarkOffsetX ?? 0) || 0)),
      y: Math.max(-160, Math.min(160, Number(tpl.watermarkOffsetY ?? 0) || 0)),
    };
  }
  const entry = tpl.layoutOffsets?.[id];
  return {
    x: Math.max(-160, Math.min(160, Number(entry?.x ?? 0) || 0)),
    y: Math.max(-220, Math.min(220, Number(entry?.y ?? 0) || 0)),
  };
}

/**
 * Shared A4 (210mm x 297mm) watermark box calculation so Live Preview, Print, and PDF match.
 */
export function computeWatermarkRectMm(
  tpl: StampTemplateConfig,
  defaultSizeMm: number,
  defaultCenterYMm = 148.5,
): { xMm: number; yMm: number; sizeMm: number; centerXPercent: number; centerYPercent: number; widthPercent: number } {
  const pageW = 210;
  const pageH = 297;
  const sizeMm = Math.max(30, Math.min(190, Number(tpl.watermarkSize ?? defaultSizeMm) || defaultSizeMm));
  const pos: WatermarkPosition = tpl.watermarkPosition || 'center';
  const offsetX = Math.max(-120, Math.min(120, Number(tpl.watermarkOffsetX ?? 0) || 0));
  const offsetY = Math.max(-160, Math.min(160, Number(tpl.watermarkOffsetY ?? 0) || 0));

  const margin = 16;
  let cx = pageW / 2;
  if (pos.endsWith('left')) cx = margin + sizeMm / 2;
  else if (pos.endsWith('right')) cx = pageW - margin - sizeMm / 2;

  let cy = defaultCenterYMm;
  if (pos.startsWith('top-')) cy = margin + sizeMm / 2;
  else if (pos.startsWith('bottom-')) cy = pageH - margin - sizeMm / 2;
  else cy = defaultCenterYMm;

  cx += offsetX;
  cy += offsetY;

  return {
    xMm: cx - sizeMm / 2,
    yMm: cy - sizeMm / 2,
    sizeMm,
    centerXPercent: (cx / pageW) * 100,
    centerYPercent: (cy / pageH) * 100,
    widthPercent: (sizeMm / pageW) * 100,
  };
}

export const HIGH_VALUE_SERVICE_FEE = 15;

export interface EmailSender {
  id: string;
  label: string;
  email: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  dailyLimit: number;
  sentToday: number;
  totalSent: number;
  lastSentDate: string;
  lastError: string;
  lastUsedAt: string;
  enabled: boolean;
  createdAt: string;
}

export interface EmailLogEntry {
  id: string;
  templateType: string;
  toEmail: string;
  fromEmail: string;
  subject: string;
  status: 'sent' | 'failed';
  errorMessage: string;
  createdAt: string;
}

export interface SlipExtractedDetails {
  bankOrApp?: string;
  amount?: number | null;
  transactionId?: string;
  senderName?: string;
  senderNumber?: string;
  recipientName?: string;
  recipientAccount?: string;
  recipientBank?: string;
  paymentDateTime?: string;
  statusText?: string;
  notes?: string;
  recipientCheck?: 'matched' | 'mismatch' | 'unverified';
  recipientCheckMessage?: string;
  extractedAt?: string;
}

export interface ChallanRequest {
  id: string;
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  vendorPhone: string;
  vendorCnic: string;
  qty100: number;
  qty200: number;
  qty300: number;
  rate100?: number;
  rate200?: number;
  rate300?: number;
  totalAmount: number;
  paymentMethod: string;
  transactionId: string;
  senderAccount: string;
  slipImage: string;
  slipDetails?: SlipExtractedDetails | null;
  note: string;
  status: 'unpaid' | 'pending' | 'approved' | 'rejected' | 'cancelled';
  adminNote: string;
  paymentQrForAmount?: string;
  createdDisplay?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RateUpdateMeta {
  oldRates: { 100: number; 200: number; 300: number };
  newRates: { 100: number; 200: number; 300: number };
  note?: string;
}

export interface VendorNotification {
  id: string;
  vendorUid: string;
  type: string;
  title: string;
  message: string;
  meta: RateUpdateMeta | null;
  dismissed: boolean;
  dismissedAt: string;
  createdAt: string;
  createdDisplay: string;
}

export interface StampRecord {
  id: string;
  serialNo: number;
  vendorUid: string;
  vendorInformation: string;
  type: 'Low Denomination';
  amount: 100 | 200 | 300;
  amountInWords: string;
  description: string;
  applicantName: string;
  applicantCnic: string;
  relationType: 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian' | 'Representative From';
  relationName: string;
  applicantContact: string;
  applicantEmail: string;
  agent: string;
  address: string;
  reason: string;
  issueDateDisplay: string;
  validityDateDisplay: string;
  status: 'valid' | 'cancelled';
  createdAt: string;
  isHighValue?: boolean;
  psid?: string;
  paidThroughChallan?: string;
  highValueChallan?: HighValueChallan;
}

export interface HighValueParty {
  name: string;
  relationType: 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian' | 'Representative From';
  relationName: string;
  cnic: string;
  phone: string;
  email: string;
  address: string;
  verifiedAt?: string;
}

export interface HighValueAgent {
  name: string;
  fatherName: string;
  cnic: string;
  phone: string;
  email?: string;
  verifiedAt?: string;
}

export interface HighValueChallan {
  id: string;
  psid: string;
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  vendorPhone: string;
  vendorCnic: string;
  stampType: 'Non-Judicial' | 'Judicial';
  headOfAccount: string;
  district: string;
  tehsil: string;
  denomination: number;
  amountInWords: string;
  purpose: string;
  partyMode?: 'two-party' | 'single-party';
  reason?: string;
  contractAmount: number;
  propertyAddress: string;
  tenderedBy: 'Self' | 'Agent';
  dutyPaidBy?: 'First Party' | 'Second Party';
  agent: HighValueAgent | null;
  firstParty: HighValueParty;
  secondParty: HighValueParty;
  paymentMethod: string;
  transactionId: string;
  senderAccount: string;
  slipImage: string;
  slipDetails?: SlipExtractedDetails | null;
  status: 'unpaid' | 'pending' | 'approved' | 'rejected' | 'cancelled' | 'issued';
  stampId: string;
  issuedAt: string;
  adminNote: string;
  printedOnDisplay: string;
  validTillDisplay: string;
  serviceFee?: number;
  totalPayable?: number;
  paymentQrForAmount?: string;
  createdAt: string;
  updatedAt: string;
}

export const HIGH_VALUE_DENOMINATIONS = [500, 1000, 1200, 3000] as const;

export const HIGH_VALUE_SINGLE_PARTY_DENOMINATIONS = [
  100, 200, 300, 500, 1000, 1200, 2000, 3000,
] as const;

export const ALLOWED_DENOMINATIONS = [100, 200, 300] as const;

export const CHALLAN_PACK_OPTIONS = [0, 1, 5, 7, 15, 20, 50] as const;

// Private ID Half-Rate Challan Pricing
export const CHALLAN_RATES: Record<100 | 200 | 300, number> = {
  100: 50,
  200: 100,
  300: 150,
};

export interface PurposeOption {
  label: string;
  defaultDenom: 100 | 200 | 300;
}

export const PURPOSE_OPTIONS: PurposeOption[] = [
  { label: 'AGREEMENT OR MEMORANDUM OF AN AGREEMENT - 5(ccc)', defaultDenom: 100 },
  { label: 'AFFIDAVIT - 4', defaultDenom: 300 },
  { label: 'CERTIFICATE / UNDERTAKING - 4(b)', defaultDenom: 200 },
  { label: 'RENT / LEASE AGREEMENT - 35', defaultDenom: 200 },
  { label: 'PARTNERSHIP - 40(a)', defaultDenom: 300 },
  { label: 'TRUST - 64', defaultDenom: 300 },
  { label: 'ADMINISTRATION BOND - 2(b)', defaultDenom: 300 },
  { label: 'ADOPTION DEED - 3', defaultDenom: 300 },
  { label: 'AGREEMENT RELATING TO DEPOSIT OF TITLE DEEDS, PAWN OR PLEDGE - 6', defaultDenom: 200 },
  { label: 'APPOINTMENT IN EXECUTION OF A POWER - 7(a)', defaultDenom: 200 },
  { label: 'APPRAISEMENT OR VALUATION - 8(a)', defaultDenom: 200 },
  { label: 'BILL OF EXCHANGE - 13(b)', defaultDenom: 100 },
  { label: 'CUSTOMS BOND - 26', defaultDenom: 200 },
  { label: 'POWER OF ATTORNEY - 48', defaultDenom: 300 },
  { label: 'PROXY - 52', defaultDenom: 100 },
  { label: 'SECURITY BOND OR MORTGAGE DEED - 57(b)', defaultDenom: 300 },
  { label: 'TRANSFER - 62(a)', defaultDenom: 300 },
];

export const CITY_CODES = [
  { code: 'MLT', label: 'Multan (MLT)' },
  { code: 'LHR', label: 'Lahore (LHR)' },
  { code: 'RWP', label: 'Rawalpindi (RWP)' },
  { code: 'FSD', label: 'Faisalabad (FSD)' },
  { code: 'GUJ', label: 'Gujranwala (GUJ)' },
  { code: 'BWP', label: 'Bahawalpur (BWP)' },
  { code: 'SGD', label: 'Sargodha (SGD)' },
  { code: 'SKT', label: 'Sialkot (SKT)' },
  { code: 'KHI', label: 'Karachi (KHI)' },
  { code: 'ISB', label: 'Islamabad (ISB)' },
  { code: 'PSH', label: 'Peshawar (PSH)' },
];

export function formatCnicInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function formatLoginCnic(raw: string): string {
  if (/[a-zA-Z]/.test(raw)) {
    return raw.toUpperCase().slice(0, 32);
  }
  return formatCnicInput(raw);
}

export interface StampIssuanceLogEntry {
  id: string;
  logDate: string;
  issuedTimeDisplay: string;
  issuedAtDisplay: string;
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  category: 'low' | 'high';
  accessMode: 'stock' | 'paid_challan' | 'direct_free';
  stampId: string;
  challanId: string;
  psid: string;
  amount: number;
  partyMode: 'low' | 'single-party' | 'two-party';
  purpose: string;
  reason: string;
  applicantName: string;
  applicantCnic: string;
  secondPartyName: string;
  paymentSettled?: boolean;
  paymentSettledAt?: string;
  createdAt: string;
}

export interface DailyStampSummary {
  date: string;
  totalStamps: number;
  totalAmount: number;
  lowCount: number;
  lowAmount: number;
  highCount: number;
  highAmount: number;
  directFreeCount: number;
  directFreeAmount: number;
  byDenomination: Record<string, number>;
}

export interface DailyDenominationStat {
  amount: number;
  count: number;
  totalAmount: number;
  lowCount: number;
  highCount: number;
  directFreeCount: number;
}

export interface DailyVendorStat {
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  totalStamps: number;
  totalAmount: number;
  lowCount: number;
  highCount: number;
  directFreeCount: number;
  payableDue: number;
  totalPaid: number;
  remainingBalance: number;
}

export interface VendorLedgerPayment {
  id: string;
  vendorUid: string;
  vendorName: string;
  vendorCode: string;
  amountPaid: number;
  stampsCovered: number;
  paymentMethod: string;
  note: string;
  linkedStampId: string;
  paidDate: string;
  paidTimeDisplay: string;
  paidAtDisplay: string;
  dueBefore: number;
  balanceAfter: number;
  createdAt: string;
}

export interface DailyStampReportResponse {
  todayPkt: string;
  selectedDate: string;
  vendorUid: string;
  category: 'all' | 'low' | 'high';
  overallTotals: {
    totalStamps: number;
    totalAmount: number;
    lowCount: number;
    lowAmount: number;
    highCount: number;
    highAmount: number;
    directFreeCount: number;
    directFreeAmount: number;
  };
  denominationBreakdown: DailyDenominationStat[];
  dailySummaries: DailyStampSummary[];
  vendorBreakdown: DailyVendorStat[];
  entries: StampIssuanceLogEntry[];
  paymentLedger: {
    totalPayableDue: number;
    totalPaid: number;
    remainingBalance: number;
    directFreeStampsCount: number;
    settledStampsCount: number;
    unsettledStampsCount: number;
    payments: VendorLedgerPayment[];
  };
}

