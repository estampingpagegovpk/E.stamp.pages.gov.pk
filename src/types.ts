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
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  cardPaymentTitle?: string;
  cardCheckoutUrl?: string;
  cardPrivateNote?: string;
  paymentQrImage?: string;
  howToPaySteps?: string;
  approvalNotice: string;
  instructions: string;
  contactEmail: string;
  businessAddress?: string;
  businessHours?: string;
  requireStampEmailOtp?: boolean;
  rate100?: number;
  rate200?: number;
  rate300?: number;
  ratesUpdatedAt?: string;
  safepayConfigured?: boolean;
}

export interface ServiceCartItem {
  denom: 100 | 200 | 300;
  qty: number;
}

export interface CheckoutOrderReceipt {
  orderId: string;
  createdAt: string;
  createdDisplay: string;
  paymentMethod: 'card' | 'bank_transfer' | 'mobile_wallet';
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  city: string;
  officeAddress: string;
  items: Array<{
    denom: 100 | 200 | 300;
    title: string;
    unitPrice: number;
    qty: number;
    lineTotal: number;
  }>;
  subtotal: number;
  serviceFee: number;
  totalAmount: number;
  currency: 'PKR';
  status: 'PREVIEW_CONFIRMED';
  note?: string;
}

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
  note: string;
  status: 'unpaid' | 'pending' | 'approved' | 'rejected' | 'cancelled';
  adminNote: string;
  safepayTracker?: string;
  safepayRef?: string;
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
  relationType: 'S/O' | 'D/O' | 'W/O' | 'F/O' | 'Guardian';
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
}

export const ALLOWED_DENOMINATIONS = [100, 200, 300] as const;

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
