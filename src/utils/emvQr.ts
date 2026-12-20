export interface EmvTlvEntry {
  tag: string;
  value: string;
}

export interface EmvQrValidation {
  valid: boolean;
  error?: string;
  merchantName?: string;
  merchantCity?: string;
  currency?: string;
  initiationMethod?: string;
  hasExistingAmount?: boolean;
  existingAmount?: string;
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
    return { valid: false, error: 'QR data does not look like a valid EMVCo / Raast payment QR.' };
  }
  if (!payload.startsWith('000201')) {
    return { valid: false, error: 'Only EMVCo / Raast Merchant QR codes (starting with 000201) are supported.' };
  }
  const entries = parseEmvTlv(payload);
  if (!entries || entries.length < 5) {
    return { valid: false, error: 'Could not read payment tags inside this QR code.' };
  }
  const last = entries[entries.length - 1];
  if (!last || last.tag !== '63' || last.value.length !== 4) {
    return { valid: false, error: 'Missing EMVCo CRC checksum (Tag 63).' };
  }
  const bodyWithCrcTag = payload.slice(0, payload.length - 4);
  const expectedCrc = crc16CcittFalse(bodyWithCrcTag);
  if (expectedCrc !== last.value.toUpperCase()) {
    return {
      valid: false,
      error: `CRC checksum mismatch (expected ${expectedCrc}, found ${last.value.toUpperCase()}).`,
    };
  }

  const getTag = (t: string) => entries.find((e) => e.tag === t)?.value;
  const hasMerchantAccount = entries.some((e) => {
    const n = Number(e.tag);
    return n >= 2 && n <= 51;
  });
  if (!hasMerchantAccount) {
    return { valid: false, error: 'No merchant/bank account identifier found inside this QR code.' };
  }

  const existingAmount = getTag('54');
  return {
    valid: true,
    merchantName: getTag('59') || '',
    merchantCity: getTag('60') || '',
    currency: getTag('53') || '586',
    initiationMethod: getTag('01') || '11',
    hasExistingAmount: Boolean(existingAmount),
    existingAmount: existingAmount || '',
  };
}

/**
 * Generates a fresh valid EMVCo / Raast QR payload string with Tag 54 (Amount)
 * injected and Tag 63 (CRC-16/CCITT-FALSE) recalculated cleanly.
 */
export function buildEmvQrWithAmount(
  basePayload: string,
  amount: number,
  options?: { setDynamic?: boolean; decimalPlaces?: 0 | 2 },
): { payload: string; amountFormatted: string; initiationMethod: string; crc: string } {
  const cleanBase = String(basePayload || '').trim();
  const check = validateEmvQrPayload(cleanBase);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid base EMVCo QR payload.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new Error('Amount must be a positive number.');
  }

  const setDynamic = options?.setDynamic !== undefined ? options.setDynamic : true;
  const decimalPlaces = options?.decimalPlaces === 2 ? 2 : 0;
  const amountFormatted =
    decimalPlaces === 2 ? Number(amount).toFixed(2) : String(Math.round(amount));

  const originalEntries = parseEmvTlv(cleanBase)!;
  // Remove existing Tag 54 (Transaction Amount) and Tag 63 (CRC)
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
  };
}
