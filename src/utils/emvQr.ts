export type EmvQrFormat = 'p2m' | 'p2p';

export interface EmvTlvEntry {
  tag: string;
  value: string;
}

export interface EmvQrValidation {
  valid: boolean;
  error?: string;
  qrFormat?: EmvQrFormat;
  merchantName?: string;
  merchantCity?: string;
  currency?: string;
  initiationMethod?: string;
  hasExistingAmount?: boolean;
  existingAmount?: string;
  maskedIban?: string;
}

const PK_IBAN_BANK_NAMES: Record<string, string> = {
  TMFB: 'Easypaisa (Telenor)',
  JCMA: 'JazzCash',
  MEZN: 'Meezan Bank',
  HABB: 'HBL',
  UNIL: 'United Bank (UBL)',
  ALFH: 'Bank Alfalah',
  MUCB: 'MCB Bank',
  BPUN: 'Bank of Punjab',
  ABPA: 'Allied Bank',
  SADA: 'SadaPay',
  NAYA: 'NayaPay',
  ASCM: 'Askari Bank',
  FAYS: 'Faysal Bank',
  BAHL: 'Bank AL Habib',
  NBPA: 'National Bank (NBP)',
  SCBL: 'Standard Chartered',
  SUMB: 'Summit Bank',
  SONE: 'Soneri Bank',
  JSBL: 'JS Bank',
  DUIB: 'Dubai Islamic Bank',
  MCIB: 'MCB Islamic',
  KHBL: 'Khushhali Bank',
};

function labelFromIban(iban: string): { label: string; masked: string } {
  const clean = String(iban || '').trim().toUpperCase();
  if (!/^PK\d{2}[A-Z]{4}/.test(clean)) {
    return { label: 'Raast P2P Account', masked: '' };
  }
  const bankCode = clean.slice(4, 8);
  const bankName = PK_IBAN_BANK_NAMES[bankCode] || `${bankCode} Bank`;
  const masked =
    clean.length >= 12 ? `${clean.slice(0, 8)}••••${clean.slice(-4)}` : `${clean.slice(0, 8)}••••`;
  return { label: `${bankName} (Raast P2P)`, masked };
}

/**
 * Standard EMVCo / SBP Raast CRC-16/CCITT-FALSE checksum
 * Polynomial: 0x1021, Initial value: 0xFFFF, No reflection, XOROut: 0x0000
 */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvTlv(payload: string): EmvTlvEntry[] | null {
  const entries: EmvTlvEntry[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const tag = payload.slice(i, i + 2);
    const lenStr = payload.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null;
    const len = parseInt(lenStr, 10);
    if (i + 4 + len > payload.length) return null;
    const value = payload.slice(i + 4, i + 4 + len);
    entries.push({ tag, value });
    i += 4 + len;
  }
  return entries;
}

function serializeEmvTlv(entries: EmvTlvEntry[]): string {
  return entries
    .map(({ tag, value }) => {
      const len = String(value.length).padStart(2, '0');
      return `${tag}${len}${value}`;
    })
    .join('');
}

export function validateEmvQrPayload(raw: string): EmvQrValidation {
  const payload = String(raw || '').trim();
  if (!payload || payload.length < 30 || payload.length > 600) {
    return {
      valid: false,
      error: 'QR data does not look like a valid Pakistani / Raast payment QR code.',
    };
  }

  const isMerchant = payload.startsWith('000201');
  const isP2p = payload.startsWith('000202');

  if (!isMerchant && !isP2p) {
    return {
      valid: false,
      error:
        'Only Pakistani EMVCo / Raast payment QR codes (Merchant 000201 or Personal P2P 000202 — JazzCash, Easypaisa, Banks) are supported.',
    };
  }

  const entries = parseEmvTlv(payload);
  if (!entries || entries.length < 4) {
    return { valid: false, error: 'Could not read payment tags inside this QR code.' };
  }

  const getTag = (t: string) => entries.find((e) => e.tag === t)?.value;
  const last = entries[entries.length - 1];
  const expectedCrcTag = isP2p ? '10' : '63';

  if (!last || last.tag !== expectedCrcTag || last.value.length !== 4) {
    return {
      valid: false,
      error: `Missing ${isP2p ? 'Raast P2P' : 'EMVCo'} CRC checksum (Tag ${expectedCrcTag}).`,
    };
  }

  const bodyWithCrcTag = payload.slice(0, payload.length - 4);
  const expectedCrc = crc16CcittFalse(bodyWithCrcTag);
  if (expectedCrc !== last.value.toUpperCase()) {
    return {
      valid: false,
      error: `CRC checksum mismatch (expected ${expectedCrc}, found ${last.value.toUpperCase()}).`,
    };
  }

  if (isP2p) {
    const iban = getTag('04') || '';
    if (!iban || iban.length < 10) {
      return {
        valid: false,
        error: 'No valid account / IBAN (Tag 04) found inside this Raast P2P QR code.',
      };
    }
    const fiName = getTag('03') || '';
    const ibanInfo = labelFromIban(iban);
    const existingAmount = getTag('05');
    return {
      valid: true,
      qrFormat: 'p2p',
      merchantName: fiName ? `${fiName} (Raast P2P)` : ibanInfo.label,
      merchantCity: ibanInfo.masked,
      currency: '586',
      initiationMethod: getTag('01') || '12',
      hasExistingAmount: Boolean(existingAmount && Number(existingAmount) > 0),
      existingAmount: existingAmount || '',
      maskedIban: ibanInfo.masked,
    };
  }

  // Merchant P2M (000201)
  const hasMerchantAccount = entries.some((e) => {
    const n = Number(e.tag);
    return n >= 2 && n <= 51;
  });
  if (!hasMerchantAccount) {
    return {
      valid: false,
      error: 'No merchant/bank account identifier found inside this QR code.',
    };
  }

  const existingAmount = getTag('54');
  return {
    valid: true,
    qrFormat: 'p2m',
    merchantName: getTag('59') || 'Raast Merchant Account',
    merchantCity: getTag('60') || '',
    currency: getTag('53') || '586',
    initiationMethod: getTag('01') || '11',
    hasExistingAmount: Boolean(existingAmount),
    existingAmount: existingAmount || '',
  };
}

/**
 * Generates a fresh valid EMVCo / SBP Raast QR payload string with exact amount injected
 * and CRC-16/CCITT-FALSE recalculated cleanly.
 * - Merchant (P2M, 000201): Amount in Tag 54, CRC in Tag 63
 * - Personal (P2P, 000202): Amount in Tag 05, CRC in Tag 10
 */
export function buildEmvQrWithAmount(
  basePayload: string,
  amount: number,
  options?: { setDynamic?: boolean; decimalPlaces?: 0 | 2 },
): {
  payload: string;
  amountFormatted: string;
  initiationMethod: string;
  crc: string;
  qrFormat: EmvQrFormat;
  amountTag: '54' | '05';
} {
  const cleanBase = String(basePayload || '').trim();
  const check = validateEmvQrPayload(cleanBase);
  if (!check.valid || !check.qrFormat) {
    throw new Error(check.error || 'Invalid base payment QR payload.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new Error('Amount must be a positive number.');
  }

  const setDynamic = options?.setDynamic !== undefined ? options.setDynamic : true;
  const decimalPlaces = options?.decimalPlaces === 2 ? 2 : 0;
  const amountFormatted =
    decimalPlaces === 2 ? Number(amount).toFixed(2) : String(Math.round(amount));

  const originalEntries = parseEmvTlv(cleanBase)!;

  if (check.qrFormat === 'p2p') {
    // SBP Raast P2P (000202): Tag 05 = Amount, Tag 10 = CRC-16
    const filtered = originalEntries
      .filter((e) => e.tag !== '05' && e.tag !== '10')
      .map((e) => {
        if (e.tag === '01') {
          return { tag: '01', value: setDynamic ? '12' : '11' };
        }
        return e;
      });

    // Insert Tag 05 immediately after Tag 04 (IBAN)
    let insertIdx = filtered.findIndex((e) => e.tag === '04');
    if (insertIdx !== -1) {
      insertIdx += 1;
    } else {
      insertIdx = filtered.findIndex((e) => Number(e.tag) > 5);
      if (insertIdx === -1) insertIdx = filtered.length;
    }
    filtered.splice(insertIdx, 0, { tag: '05', value: amountFormatted });

    const bodyWithoutCrc = serializeEmvTlv(filtered);
    const bodyWithCrcHeader = `${bodyWithoutCrc}1004`;
    const crc = crc16CcittFalse(bodyWithCrcHeader);
    return {
      payload: `${bodyWithCrcHeader}${crc}`,
      amountFormatted,
      initiationMethod: setDynamic ? '12' : '11',
      crc,
      qrFormat: 'p2p',
      amountTag: '05',
    };
  }

  // EMVCo / Raast Merchant P2M (000201): Tag 54 = Amount, Tag 63 = CRC-16
  const filtered = originalEntries
    .filter((e) => e.tag !== '54' && e.tag !== '63')
    .map((e) => {
      if (e.tag === '01') {
        return { tag: '01', value: setDynamic ? '12' : '11' };
      }
      return e;
    });

  // Insert Tag 54 immediately after Tag 53 (Currency), else before Tag 58/59
  let insertIdx = filtered.findIndex((e) => e.tag === '53');
  if (insertIdx !== -1) {
    insertIdx += 1;
  } else {
    insertIdx = filtered.findIndex((e) => e.tag === '58' || e.tag === '59');
    if (insertIdx === -1) insertIdx = filtered.length;
  }
  filtered.splice(insertIdx, 0, { tag: '54', value: amountFormatted });

  const bodyWithoutCrc = serializeEmvTlv(filtered);
  const bodyWithCrcHeader = `${bodyWithoutCrc}6304`;
  const crc = crc16CcittFalse(bodyWithCrcHeader);
  return {
    payload: `${bodyWithCrcHeader}${crc}`,
    amountFormatted,
    initiationMethod: setDynamic ? '12' : '11',
    crc,
    qrFormat: 'p2m',
    amountTag: '54',
  };
}
