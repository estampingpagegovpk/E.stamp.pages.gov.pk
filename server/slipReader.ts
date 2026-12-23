import { GoogleGenAI } from '@google/genai';

export interface SlipExtractedDetails {
  bankOrApp: string;
  amount: number | null;
  transactionId: string;
  senderName: string;
  senderNumber: string;
  recipientName: string;
  recipientAccount: string;
  recipientBank: string;
  paymentDateTime: string;
  statusText: string;
  notes: string;
  recipientCheck?: 'matched' | 'mismatch' | 'unverified';
  recipientCheckMessage?: string;
  extractedAt: string;
}

export interface ExpectedRecipientHints {
  names: string[];
  accounts: string[];
  bankKeywords: string[];
}

const SLIP_SCHEMA = {
  type: 'object' as const,
  properties: {
    bankOrApp: {
      type: 'string' as const,
      description: 'Bank or mobile wallet app that issued the receipt (e.g., JazzCash, Easypaisa, SadaPay, NayaPay, Meezan Bank, HBL, UBL, Alfalah, MCB, Raast). Empty string if unknown.',
    },
    amount: {
      type: ['number', 'null'] as const,
      description: 'Exact PKR amount transferred/paid as a number (without Rs, commas, or /-). Use null if not readable.',
    },
    transactionId: {
      type: 'string' as const,
      description: 'Transaction ID, TID, Reference No., STAN, or Tracking ID. Empty string if not visible.',
    },
    senderName: {
      type: 'string' as const,
      description: 'Sender / From account holder name if shown. Empty string if not shown.',
    },
    senderNumber: {
      type: 'string' as const,
      description: 'Sender / From mobile number, account number, or IBAN if shown. Empty string if not shown.',
    },
    recipientName: {
      type: 'string' as const,
      description: 'Receiver / To / Beneficiary account title or merchant name if shown. Empty string if not shown.',
    },
    recipientAccount: {
      type: 'string' as const,
      description: 'Receiver / To / Beneficiary mobile number, account number, or IBAN (including masked digits like ****1234) if shown. Empty string if not shown.',
    },
    recipientBank: {
      type: 'string' as const,
      description: 'Receiver / To bank or wallet name (e.g., Easypaisa, Telenor Microfinance, JazzCash, Meezan, HBL, Raast) if shown. Empty string if not shown.',
    },
    paymentDateTime: {
      type: 'string' as const,
      description: 'Exact date and time printed on the receipt (keep original format). Empty string if not visible.',
    },
    statusText: {
      type: 'string' as const,
      description: 'Receipt status text (e.g., Successful, Completed, Sent, Pending, Failed). Empty string if not shown.',
    },
    notes: {
      type: 'string' as const,
      description: 'Any brief extra visible info such as fee or payment purpose (under 140 chars). Empty string if none.',
    },
  },
  required: [
    'bankOrApp',
    'amount',
    'transactionId',
    'senderName',
    'senderNumber',
    'recipientName',
    'recipientAccount',
    'recipientBank',
    'paymentDateTime',
    'statusText',
    'notes',
  ],
};

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Automatic slip reading is not enabled on this server yet (GEMINI_API_KEY is missing in hosting environment variables). Please enter payment details manually below.',
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function sanitizeSlipDetails(raw: unknown): SlipExtractedDetails | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const clamp = (val: unknown, max: number) =>
    String(val ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);

  let amount: number | null = null;
  if (obj.amount !== null && obj.amount !== undefined && obj.amount !== '') {
    const cleaned = Number(String(obj.amount).replace(/[, ]+/g, ''));
    if (Number.isFinite(cleaned) && cleaned > 0 && cleaned <= 100_000_000) {
      amount = Math.round(cleaned * 100) / 100;
    }
  }

  const checkRaw = String(obj.recipientCheck || '');
  const recipientCheck: 'matched' | 'mismatch' | 'unverified' | undefined =
    checkRaw === 'matched' || checkRaw === 'mismatch' || checkRaw === 'unverified'
      ? checkRaw
      : undefined;

  const result: SlipExtractedDetails = {
    bankOrApp: clamp(obj.bankOrApp, 80),
    amount,
    transactionId: clamp(obj.transactionId, 100),
    senderName: clamp(obj.senderName, 100),
    senderNumber: clamp(obj.senderNumber, 60),
    recipientName: clamp(obj.recipientName, 100),
    recipientAccount: clamp(obj.recipientAccount, 80),
    recipientBank: clamp(obj.recipientBank, 80),
    paymentDateTime: clamp(obj.paymentDateTime, 80),
    statusText: clamp(obj.statusText, 60),
    notes: clamp(obj.notes, 180),
    ...(recipientCheck ? { recipientCheck } : {}),
    ...(obj.recipientCheckMessage
      ? { recipientCheckMessage: clamp(obj.recipientCheckMessage, 200) }
      : {}),
    extractedAt: clamp(obj.extractedAt, 40) || new Date().toISOString(),
  };

  const hasAny =
    Boolean(result.bankOrApp) ||
    result.amount !== null ||
    Boolean(result.transactionId) ||
    Boolean(result.senderName) ||
    Boolean(result.senderNumber) ||
    Boolean(result.recipientName) ||
    Boolean(result.recipientAccount) ||
    Boolean(result.recipientBank) ||
    Boolean(result.paymentDateTime) ||
    Boolean(result.statusText);

  return hasAny ? result : null;
}

function normAlpha(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTokens(input: string): string[] {
  const stop = new Set(['the', 'and', 'bank', 'limited', 'ltd', 'pvt', 'account', 'raast', 'p2p', 'merchant', 'microfinance', 'wallet', 'pakistan', 'pay']);
  return normAlpha(input)
    .split(' ')
    .filter((w) => w.length >= 2 && !stop.has(w));
}

function digitsOnly(input: string): string {
  return String(input || '').replace(/\D/g, '');
}

/**
 * Verifies whether the recipient shown on the uploaded payment slip matches
 * the expected destination account derived from the active Base QR code / portal config.
 */
export function verifySlipRecipient(
  details: SlipExtractedDetails,
  expected: ExpectedRecipientHints,
): { status: 'matched' | 'mismatch' | 'unverified'; message: string } {
  const expectedNames = expected.names.map((n) => n.trim()).filter((n) => n.length >= 3);
  const expectedAccounts = expected.accounts.map((a) => digitsOnly(a)).filter((d) => d.length >= 4);
  const expectedBanks = expected.bankKeywords.map((b) => normAlpha(b)).filter((b) => b.length >= 2);

  if (expectedNames.length === 0 && expectedAccounts.length === 0 && expectedBanks.length === 0) {
    return { status: 'unverified', message: '' };
  }

  const receiptAccDigits = digitsOnly(`${details.recipientAccount || ''} ${details.notes || ''}`);
  const receiptNameNorm = normAlpha(details.recipientName || '');
  const receiptBankNorm = normAlpha(`${details.recipientBank || ''} ${details.recipientAccount || ''} ${details.notes || ''}`);

  // 1) Strong match: last 4 digits of receiver IBAN / mobile / account number
  if (receiptAccDigits.length >= 4 && expectedAccounts.length > 0) {
    const matchedAcc = expectedAccounts.some((exp) => {
      const last4 = exp.slice(-4);
      const last6 = exp.length >= 6 ? exp.slice(-6) : last4;
      return receiptAccDigits.includes(last6) || receiptAccDigits.endsWith(last4) || receiptAccDigits.includes(last4);
    });
    if (matchedAcc) {
      return {
        status: 'matched',
        message: 'Receiver account matches the payment QR code.',
      };
    }
  }

  // 2) Strong match: receiver name / merchant title matches expected name
  if (receiptNameNorm && expectedNames.length > 0) {
    const receiptTokens = new Set(extractTokens(receiptNameNorm));
    for (const expName of expectedNames) {
      const expNorm = normAlpha(expName);
      if (expNorm && (receiptNameNorm.includes(expNorm) || expNorm.includes(receiptNameNorm))) {
        return {
          status: 'matched',
          message: 'Receiver name matches the payment QR code.',
        };
      }
      const expTokens = extractTokens(expName);
      if (expTokens.length > 0) {
        const overlap = expTokens.filter((t) => receiptTokens.has(t)).length;
        if (overlap >= Math.max(1, Math.ceil(expTokens.length * 0.6))) {
          return {
            status: 'matched',
            message: 'Receiver name matches the payment QR code.',
          };
        }
      }
    }
  }

  // 3) Check mismatch: if receipt clearly displays a receiver account/name and none matched
  const hasReceiptAccount = receiptAccDigits.length >= 4;
  const hasReceiptName = receiptNameNorm.length >= 3;

  if (hasReceiptAccount && expectedAccounts.length > 0) {
    return {
      status: 'mismatch',
      message: 'Payment slip is not valid — receiver account on this slip does not match the payment QR code.',
    };
  }

  if (hasReceiptName && expectedNames.length > 0) {
    return {
      status: 'mismatch',
      message: 'Payment slip is not valid — receiver name on this slip does not match the payment QR code.',
    };
  }

  // 4) If only bank keywords are present (e.g. P2P QR without receiver name hint and masked digits)
  if (expectedBanks.length > 0 && (details.recipientBank || '').trim().length >= 3) {
    const bankHit = expectedBanks.some((bk) => receiptBankNorm.includes(bk));
    if (!bankHit) {
      return {
        status: 'mismatch',
        message: 'Payment slip is not valid — receiver bank/wallet on this slip does not match the payment QR code.',
      };
    }
  }

  return {
    status: 'unverified',
    message: 'Receiver details could not be fully matched automatically; please double-check before submitting.',
  };
}

export async function extractPaymentSlipDetails(dataUrl: string): Promise<SlipExtractedDetails> {
  const match = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Unsupported image format. Please upload a JPG, PNG, or WebP payment slip.');
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    generation_config: { thinking_level: 'minimal' },
    system_instruction:
      'You extract payment receipt details from ANY Pakistani or international bank, Raast, or mobile wallet screenshot (JazzCash, Easypaisa, SadaPay, NayaPay, Meezan, HBL, UBL, MCB, Allied, Alfalah, BOP, etc.). Return strictly accurate text visible on the image. Never guess or fabricate missing fields; return empty string or null if not clearly visible. Do NOT include any bank fee inside amount — extract the transferred/paid amount only. Pay special attention to extracting the Receiver/To/Beneficiary Name, Account/IBAN/Mobile number (even if partially masked like ****1234), and Bank/Wallet name.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: 'Read this payment receipt/slip screenshot carefully and extract all visible payment details including sender and receiver details as JSON.',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: SLIP_SCHEMA,
    },
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('Could not read any details from this slip image. Please check image clarity or enter details manually.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Could not parse receipt details from this image. Please try a clearer screenshot.');
  }

  const sanitized = sanitizeSlipDetails(parsed);
  if (!sanitized) {
    throw new Error('No clear payment receipt details were detected in this image.');
  }
  return sanitized;
}
