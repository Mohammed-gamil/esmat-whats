import { AUTO_COUNTRY_CODE, detectWorldCountryCode } from './country-codes';

/**
 * WhatsApp Phone Number Formatter & Global Country Code Utility.
 * Supports 'auto' (worldwide auto-detection) or any explicit E.164 country calling code.
 */

const SCIENTIFIC_NOTATION_RE = /^\s*\d+(\.\d+)?[eE][+-]?\d+\s*$/;

export function formatWhatsAppPhone(rawPhone: string, defaultCountryCode: string = '20'): string {
  if (!rawPhone) return '';

  const trimmed = String(rawPhone).trim();
  // Reject Excel scientific notation (e.g. "9.66598E+11") instead of stripping "E+" into bogus digits
  if (SCIENTIFIC_NOTATION_RE.test(trimmed)) return '';

  const hasExplicitIntlPrefix = trimmed.startsWith('+') || trimmed.startsWith('00');

  // Clean all non-digit characters
  let cleaned = trimmed.replace(/[^\d]/g, '');
  if (!cleaned) return '';

  // Strip international 00 prefix if present
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
    if (!cleaned) return '';
  }

  // If the caller explicitly provided + or 00, treat it as an international number as-is
  if (hasExplicitIntlPrefix) {
    return cleaned;
  }

  const rawCode = String(defaultCountryCode || '').trim().toLowerCase();
  const isAuto = !rawCode || rawCode === AUTO_COUNTRY_CODE;
  const countryDigits = isAuto ? '' : rawCode.replace(/[^\d]/g, '');

  if (isAuto) {
    // Recognize Egyptian local mobile (010/011/012/015 + 8 digits) when no country code is specified
    if (/^01[0125]\d{8}$/.test(cleaned)) {
      return '20' + cleaned.substring(1);
    }
    // If it already starts with a recognized world country code and has international length, keep as-is
    const detected = detectWorldCountryCode(cleaned);
    if (detected && cleaned.length >= 9 && cleaned.length <= 15 && !cleaned.startsWith('0')) {
      return cleaned;
    }
    return cleaned;
  }

  // Egypt-specific local shorthand rules ONLY when Egypt (+20) is the active country code
  if (countryDigits === '20') {
    if (/^01[0125]\d{8}$/.test(cleaned)) {
      return '20' + cleaned.substring(1); // 01012345678 -> 201012345678
    }
    if (/^1[0125]\d{8}$/.test(cleaned)) {
      return '20' + cleaned; // 1012345678 -> 201012345678
    }
  }

  // Numbers starting with national trunk '0' (e.g. 0501234567, 07911123456, 01512345678)
  if (cleaned.startsWith('0') && cleaned.length >= 8) {
    return countryDigits + cleaned.substring(1);
  }

  // Short local numbers missing country prefix (7 to 10 digits that don't start with country prefix)
  if (cleaned.length >= 7 && cleaned.length <= 10 && !cleaned.startsWith(countryDigits)) {
    return countryDigits + cleaned;
  }

  return cleaned;
}

export function formatWhatsAppJid(rawPhone: string, defaultCountryCode: string = '20'): string {
  const formattedDigits = formatWhatsAppPhone(rawPhone, defaultCountryCode);
  if (!formattedDigits) return '';
  return `${formattedDigits}@c.us`;
}
