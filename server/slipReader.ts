import { GoogleGenAI } from '@google/genai';

export interface SlipExtractedDetails {
  bankOrApp: string;
  amount: number | null;
  transactionId: string;
  senderName: string;
  senderNumber: string;
  recipientName: string;
  paymentDateTime: string;
  statusText: string;
  notes: string;
  extractedAt: string;
}

const SLIP_SCHEMA = {
  type: 'object' as const,
  properties: {
    bankOrApp: {
      type: 'string' as const,
      description: 'Bank or mobile wallet app name shown on the receipt (e.g., JazzCash, Easypaisa, SadaPay, NayaPay, Meezan Bank, HBL, UBL, Alfalah, MCB, Raast). Empty string if unknown.',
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
      description: 'Receiver / To account title or merchant name if shown. Empty string if not shown.',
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
      description: 'Any brief extra visible info such as fee, payment purpose, or receiver bank/number (under 140 chars). Empty string if none.',
    },
  },
  required: [
    'bankOrApp',
    'amount',
    'transactionId',
    'senderName',
    'senderNumber',
    'recipientName',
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
      'Automatic slip reading is not enabled on this server yet. You can still upload your slip and submit manually.',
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

  const result: SlipExtractedDetails = {
    bankOrApp: clamp(obj.bankOrApp, 80),
    amount,
    transactionId: clamp(obj.transactionId, 100),
    senderName: clamp(obj.senderName, 100),
    senderNumber: clamp(obj.senderNumber, 60),
    recipientName: clamp(obj.recipientName, 100),
    paymentDateTime: clamp(obj.paymentDateTime, 80),
    statusText: clamp(obj.statusText, 60),
    notes: clamp(obj.notes, 180),
    extractedAt: clamp(obj.extractedAt, 40) || new Date().toISOString(),
  };

  const hasAny =
    Boolean(result.bankOrApp) ||
    result.amount !== null ||
    Boolean(result.transactionId) ||
    Boolean(result.senderName) ||
    Boolean(result.senderNumber) ||
    Boolean(result.recipientName) ||
    Boolean(result.paymentDateTime) ||
    Boolean(result.statusText);

  return hasAny ? result : null;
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
      'You extract payment receipt details from ANY Pakistani or international bank, Raast, or mobile wallet screenshot (JazzCash, Easypaisa, SadaPay, NayaPay, Meezan, HBL, UBL, MCB, Allied, Alfalah, BOP, etc.). Return strictly accurate text visible on the image. Never guess or fabricate missing fields; return empty string or null if not clearly visible. Do NOT include any bank fee inside amount — extract the transferred/paid amount only.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: 'Read this payment receipt/slip screenshot carefully and extract all visible payment details as JSON.',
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
