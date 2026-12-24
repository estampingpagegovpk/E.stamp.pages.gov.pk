import { SlipExtractedDetails } from '../types';

const BANK_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Easypaisa', regex: /\b(?:easypaisa|easy\s*paisa|telenor\s*microfinance|tmfb)\b/i },
  { name: 'JazzCash', regex: /\b(?:jazzcash|jazz\s*cash|mobilink\s*microfinance|mmbl)\b/i },
  { name: 'SadaPay', regex: /\b(?:sadapay|sada\s*pay)\b/i },
  { name: 'NayaPay', regex: /\b(?:nayapay|naya\s*pay)\b/i },
  { name: 'Meezan Bank', regex: /\b(?:meezan\s*bank|meezan)\b/i },
  { name: 'HBL', regex: /\b(?:habib\s*bank|hbl\s*mobile|hbl\s*konnect|hbl)\b/i },
  { name: 'UBL', regex: /\b(?:united\s*bank|ubl\s*digital|ubl)\b/i },
  { name: 'MCB', regex: /\b(?:mcb\s*live|muslim\s*commercial|mcb)\b/i },
  { name: 'Bank Alfalah', regex: /\b(?:bank\s*alfalah|alfa\s*app|alfalah)\b/i },
  { name: 'Allied Bank', regex: /\b(?:allied\s*bank|myabl|abl)\b/i },
  { name: 'Askari Bank', regex: /\b(?:askari\s*bank|askari)\b/i },
  { name: 'Bank of Punjab', regex: /\b(?:bank\s*of\s*punjab|bop)\b/i },
  { name: 'BankIslami', regex: /\b(?:bank\s*islami|bankislami)\b/i },
  { name: 'Faysal Bank', regex: /\b(?:faysal\s*bank|faysal\s*digi|faysal)\b/i },
  { name: 'HabibMetro', regex: /\b(?:habib\s*metro|habibmetro|hmb)\b/i },
  { name: 'JS Bank', regex: /\b(?:js\s*bank|zindigi)\b/i },
  { name: 'Standard Chartered', regex: /\b(?:standard\s*chartered|scb)\b/i },
  { name: 'Soneri Bank', regex: /\b(?:soneri\s*bank|soneri)\b/i },
  { name: 'Dubai Islamic Bank', regex: /\b(?:dubai\s*islamic|dib)\b/i },
  { name: 'NBP', regex: /\b(?:national\s*bank|nbp\s*digital|nbp)\b/i },
  { name: 'UPaisa', regex: /\b(?:upaisa|u\s*paisa|u\s*microfinance)\b/i },
  { name: 'Raast', regex: /\b(?:raast)\b/i },
];

const NOISE_NAME_RE =
  /^(?:transaction|receipt|successful|completed|sent|paid|transferred|details?|summary|amount|total|fee|charges?|tax|date|time|id|tid|ref|reference|stan|iban|account|number|no\.?|bank|wallet|easypaisa|jazzcash|sadapay|nayapay|meezan|hbl|ubl|mcb|alfalah|raast|pkr|rs\.?|from|sender|to|recipient|receiver|beneficiary|status|share|save|download|done|close|ok|copy|copied|funding|source|purpose|paid\s+to|sent\s+to|sent\s+by|transfer\s+from|transfer\s+to|money\s+sent|payment\s+successful|e-?receipt|digital\s+receipt|thank\s+you|note|remarks?|comment|description|balance|available|home|back|via|powered\s+by|sbp)$/i;

function cleanLine(line: string): string {
  return line
    .replace(/[|•·~`^]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyPersonName(raw: string): boolean {
  const s = cleanLine(raw)
    .replace(/^[:\-–—.,#]+/, '')
    .replace(/[:\-–—.,]+$/, '')
    .trim();
  if (s.length < 3 || s.length > 55) return false;
  if (NOISE_NAME_RE.test(s)) return false;
  // Must contain mostly letters/spaces
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  const digits = (s.match(/\d/g) || []).length;
  if (letters < 3 || digits > 2) return false;
  if (/\b(?:rs|pkr|fee|tax|tid|ref|iban|date|time|sent|paid|total|amount|successful|completed|charges|account\s+number|bank\s+name|mobile\s+number|transaction|receipt|share|download|save\s+to|view\s+receipt)\b/i.test(s)) {
    return false;
  }
  const words = s.split(/\s+/);
  if (words.length > 6) return false;
  return true;
}

function parseAmountNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').replace(/\s+/g, '');
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 1 || val > 50_000_000) return null;
  return Math.round(val * 100) / 100;
}

function detectBankOrApp(text: string): string {
  // Prefer the app mentioned in the first ~6 lines (header/logo text)
  const head = text.split('\n').slice(0, 7).join('\n');
  for (const b of BANK_PATTERNS) {
    if (b.regex.test(head)) return b.name;
  }
  for (const b of BANK_PATTERNS) {
    if (b.regex.test(text)) return b.name;
  }
  return '';
}

function detectAmount(lines: string[]): number | null {
  interface Candidate {
    value: number;
    score: number;
  }
  const candidates: Candidate[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();
    const prevLower = i > 0 ? lines[i - 1].toLowerCase() : '';
    const isFeeLine = /\b(?:fee|charges?|fed|tax|commission|discount|cashback|balance)\b/.test(lower);
    const isTotalOrAmountLine = /\b(?:total\s*amount|amount\s*paid|transferred\s*amount|amount\s*sent|total|amount|you\s*sent|money\s*sent|paid)\b/.test(lower);
    const prevIsAmountLabel = /^(?:total\s*amount|amount\s*paid|transferred\s*amount|amount|total|you\s*sent|sent\s*amount)\s*:?$/.test(prevLower);

    // Match explicit currency patterns: Rs. 1,500.00 | PKR 300 | Rs 200/- | Rs100
    const currencyRe = /(?:rs\.?|pkr)\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{1,7}(?:\.[0-9]{1,2})?)\s*(?:\/-)?/gi;
    let m: RegExpExecArray | null;
    while ((m = currencyRe.exec(line)) !== null) {
      const value = parseAmountNumber(m[1]);
      if (value === null) continue;
      let score = 10;
      if (isTotalOrAmountLine) score += 8;
      if (prevIsAmountLabel) score += 7;
      if (/total\s*amount/i.test(lower)) score += 4;
      if (isFeeLine && !/total/i.test(lower)) score -= 12;
      if (value === 0) score -= 20;
      candidates.push({ value, score });
    }

    // Match labeled amount without Rs/PKR prefix (e.g., "Amount: 1,500.00" or next line after "Amount")
    if ((isTotalOrAmountLine || prevIsAmountLabel) && !isFeeLine) {
      const plainRe = /(?:^|[\s:])([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{2,7}(?:\.[0-9]{1,2})?)(?:\s*\/-)?(?:\s|$)/g;
      while ((m = plainRe.exec(line)) !== null) {
        const value = parseAmountNumber(m[1]);
        if (value === null) continue;
        // Skip years like 2024, 2025, 2026 when no decimals/commas and line looks like a date
        if (value >= 2020 && value <= 2035 && /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm)\b/i.test(line)) {
          continue;
        }
        // Skip long numbers that look like phone/TID/account numbers
        if (m[1].replace(/[,.]/g, '').length >= 8) continue;
        candidates.push({ value, score: prevIsAmountLabel ? 14 : 11 });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || b.value - a.value);
  return candidates[0].value;
}

function extractValueAfterLabel(lines: string[], labelRe: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(labelRe);
    if (!m) continue;
    const inline = cleanLine(line.slice((m.index || 0) + m[0].length))
      .replace(/^[:\-–—.]+\s*/, '')
      .trim();
    if (inline && isLikelyPersonName(inline)) {
      return inline;
    }
    // Check next 1–2 lines (very common in Easypaisa, JazzCash, SadaPay, NayaPay, Meezan, HBL)
    for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
      const next = cleanLine(lines[j]);
      if (!next) continue;
      if (/^(?:03\d{2}|\+?92|pk\d{2}|\*{2,}|[\d\s\-]{7,})/i.test(next)) continue;
      if (isLikelyPersonName(next)) return next;
      // Stop if we hit another section header like "To" / "Date" / "ID"
      if (/^(?:to|recipient|receiver|beneficiary|date|time|fee|total|amount|id|tid|ref|status)\b/i.test(next)) {
        break;
      }
    }
  }
  return '';
}

function extractAccountNearLabel(lines: string[], labelRe: RegExp): string {
  const accRe = /(PK\d{2}[A-Z0-9\s]{12,26}|\*{2,}[0-9]{3,6}|(?:\+?92[-\s]?|0)3\d{2}[-\s]?\d{7}|\d{4}[-\s]?\d{4}[-\s]?\d{2,8})/i;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!labelRe.test(line)) continue;
    for (let j = i; j <= Math.min(i + 3, lines.length - 1); j++) {
      const m = lines[j].match(accRe);
      if (m) return cleanLine(m[1]);
      if (j > i && /^(?:to|recipient|receiver|beneficiary|date|time|fee|total|amount|id|tid|ref|status)\b/i.test(lines[j])) {
        break;
      }
    }
  }
  return '';
}

function extractBankNearLabel(lines: string[], labelRe: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    const windowText = lines.slice(i, Math.min(i + 4, lines.length)).join(' ');
    for (const b of BANK_PATTERNS) {
      if (b.regex.test(windowText)) return b.name;
    }
  }
  return '';
}

function detectTransactionId(lines: string[]): string {
  const labelRe = /\b(?:transaction\s*(?:id|no\.?|number|#)?|trx\s*id|tid|ref(?:erence)?\s*(?:no\.?|number|id|#)?|tracking\s*id|stan|rrn|auth\s*id|id\s*#)\s*[:#\-–—]?\s*([A-Za-z0-9][A-Za-z0-9\-_]{5,32})/i;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(labelRe);
    if (m && /\d/.test(m[1])) {
      return m[1].trim();
    }
    if (/^(?:transaction\s*(?:id|no\.?)|tid|ref(?:erence)?\s*(?:no\.?|id)?|tracking\s*id|id#?)\s*:?$/i.test(lines[i]) && i + 1 < lines.length) {
      const next = cleanLine(lines[i + 1]).split(/\s+/)[0];
      if (next && /^[A-Za-z0-9\-_]{6,32}$/.test(next) && /\d/.test(next)) {
        return next;
      }
    }
  }
  return '';
}

function detectDateTime(text: string): string {
  const dtRe = /(\d{1,2}[\/\-\s](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2})[\/\-\s,]*\d{2,4}(?:[\s,|•·\-]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?)/i;
  const m = text.match(dtRe);
  if (m) return cleanLine(m[1]).slice(0, 60);
  const isoRe = /(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?)/i;
  const m2 = text.match(isoRe);
  return m2 ? cleanLine(m2[1]).slice(0, 60) : '';
}

function detectStatusText(text: string): string {
  const m = text.match(/\b(transaction\s+successful|payment\s+successful|money\s+sent|transfer\s+successful|successful|completed|approved|transferred|sent|paid)\b/i);
  return m ? cleanLine(m[1]).slice(0, 40) : '';
}

export function parsePakistaniSlipText(rawText: string): SlipExtractedDetails {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length > 0);
  const normalizedText = lines.join('\n');

  const senderLabelRe = /\b(?:sent\s*by|paid\s*by|from\s*account(?:\s*title)?|sender(?:\s*name)?|debited\s*from|source\s*account|transfer\s*from|from)\b/i;
  const recipientLabelRe = /\b(?:sent\s*to|paid\s*to|to\s*account(?:\s*title)?|recipient(?:\s*name)?|receiver(?:\s*name)?|beneficiary(?:\s*name)?|credited\s*to|transfer\s*to|to)\b/i;

  const bankOrApp = detectBankOrApp(normalizedText);
  const amount = detectAmount(lines);
  const senderName = extractValueAfterLabel(lines, senderLabelRe);
  const senderNumber = extractAccountNearLabel(lines, senderLabelRe);
  const recipientName = extractValueAfterLabel(lines, recipientLabelRe);
  const recipientAccount = extractAccountNearLabel(lines, recipientLabelRe);
  const recipientBank = extractBankNearLabel(lines, recipientLabelRe);
  const transactionId = detectTransactionId(lines);
  const paymentDateTime = detectDateTime(normalizedText);
  const statusText = detectStatusText(normalizedText);

  return {
    bankOrApp,
    amount,
    transactionId,
    senderName,
    senderNumber,
    recipientName,
    recipientAccount,
    recipientBank,
    paymentDateTime,
    statusText,
    notes: '',
    extractedAt: new Date().toISOString(),
  };
}

function preprocessImageForOcr(source: File | string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const startLoad = (srcUrl: string) => {
      const img = new Image();
      img.onload = () => {
        const targetMinW = 1000;
        const targetMaxW = 1600;
        let scale = 1;
        if (img.width < targetMinW) {
          scale = Math.min(2.2, targetMinW / Math.max(1, img.width));
        } else if (img.width > targetMaxW) {
          scale = targetMaxW / img.width;
        }
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not prepare image for OCR.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Mild grayscale + contrast boost improves Tesseract accuracy on colored wallet cards
        const imgData = ctx.getImageData(0, 0, width, height);
        const d = imgData.data;
        let totalLum = 0;
        for (let i = 0; i < d.length; i += 4) {
          totalLum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const avgLum = totalLum / Math.max(1, d.length / 4);
        const isDarkBg = avgLum < 110;

        for (let i = 0; i < d.length; i += 4) {
          let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (isDarkBg) lum = 255 - lum;
          // Stretch contrast gently around midpoint
          const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.35 + 128));
          d[i] = boosted;
          d[i + 1] = boosted;
          d[i + 2] = boosted;
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas);
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = srcUrl;
    };

    if (typeof source === 'string') {
      startLoad(source);
    } else {
      const reader = new FileReader();
      reader.onload = () => startLoad(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read uploaded image.'));
      reader.readAsDataURL(source);
    }
  });
}

export async function extractSlipDetailsWithOcr(
  source: File | string,
  onProgress?: (pct: number) => void,
): Promise<SlipExtractedDetails> {
  const canvas = await preprocessImageForOcr(source);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        onProgress?.(Math.min(99, Math.max(5, Math.round(msg.progress * 100))));
      }
    },
  });
  try {
    const result = await worker.recognize(canvas);
    const text = result?.data?.text || '';
    return parsePakistaniSlipText(text);
  } finally {
    await worker.terminate().catch(() => {});
  }
}
