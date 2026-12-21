/**
 * Tanzanian phone number normalization helpers for Door Plaque QR contact buttons
 * (WhatsApp wa.me, direct call tel:, and standard SMS sms:).
 */

export function extractPrimaryPhone(raw: string): string {
  const first = (raw || '').split('/')[0] || '';
  return first.trim();
}

export function normalizeTzPhoneDigits(raw: string): string {
  const digits = extractPrimaryPhone(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('255') && digits.length >= 12) {
    return digits.slice(0, 12);
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    return `255${digits.slice(1, 10)}`;
  }
  if (digits.length === 9 && (digits.startsWith('6') || digits.startsWith('7'))) {
    return `255${digits}`;
  }
  return digits;
}

export function formatPhoneInternational(raw: string): string {
  const digits = normalizeTzPhoneDigits(raw);
  if (!digits) return '';
  return `+${digits}`;
}

export function formatPhoneDisplay(raw: string): string {
  const digits = normalizeTzPhoneDigits(raw);
  if (digits.length === 12 && digits.startsWith('255')) {
    const local = `0${digits.slice(3)}`;
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7, 10)}`;
  }
  return extractPrimaryPhone(raw);
}

export const DEFAULT_CONTACT_GREETING = 'Habari yako kiongozi?';

export function buildDoorContactGreeting(): string {
  return DEFAULT_CONTACT_GREETING;
}

export function buildWhatsAppDirectUrl(phone: string, message?: string): string {
  const digits = normalizeTzPhoneDigits(phone);
  if (!digits) return '';
  const trimmed = (message || '').trim();
  return trimmed
    ? `https://wa.me/${digits}?text=${encodeURIComponent(trimmed)}`
    : `https://wa.me/${digits}`;
}

export function buildTelUrl(phone: string): string {
  const intl = formatPhoneInternational(phone);
  return intl ? `tel:${intl}` : '';
}

export function buildCompactDoorGreeting(): string {
  return DEFAULT_CONTACT_GREETING;
}

export function buildSmsUrl(phone: string, body?: string): string {
  const intl = formatPhoneInternational(phone);
  if (!intl) return '';
  const trimmed = (body || '').trim();
  return trimmed ? `sms:${intl}?body=${encodeURIComponent(trimmed)}` : `sms:${intl}`;
}

export function buildQrSmsUrl(phone: string, body?: string): string {
  const intl = formatPhoneInternational(phone);
  if (!intl) return '';
  const trimmed = (body || '').trim();
  return trimmed ? `SMSTO:${intl}:${trimmed}` : `sms:${intl}`;
}

export function buildOfflineVCardText(opts: {
  fullName: string;
  title: string;
  officeName: string;
  blockNumber: string;
  roomNumber: string;
  phone: string;
}): string {
  const intl = formatPhoneInternational(opts.phone) || opts.phone;
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${opts.fullName} (UDOSO-CNMS)`,
    `ORG:UDOSO-CNMS · ${opts.officeName}`,
    `TITLE:${opts.title}`,
    `TEL;TYPE=CELL:${intl}`,
    `ADR;TYPE=HOME:;;Chumba ${opts.roomNumber}, Block ${opts.blockNumber};UDOM Dodoma;;;Tanzania`,
    `NOTE:Chumba cha kiongozi. Tafadhali bisha hodi na subiri ruhusa kabla ya kuingia.`,
    'END:VCARD',
  ].join('\n');
}
