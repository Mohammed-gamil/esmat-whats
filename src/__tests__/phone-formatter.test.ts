import { formatWhatsAppPhone, formatWhatsAppJid } from '../lib/phone-formatter';
import {
  AUTO_COUNTRY_CODE,
  detectListCountryCodes,
  detectWorldCountryCode,
  WORLD_COUNTRY_CODES,
} from '../lib/country-codes';

describe('World Country Codes & Smart Phone Formatter', () => {
  it('contains comprehensive world country codes', () => {
    expect(WORLD_COUNTRY_CODES.length).toBeGreaterThan(150);
    expect(detectWorldCountryCode('966501234567')).toBe('966');
    expect(detectWorldCountryCode('447911123456')).toBe('44');
    expect(detectWorldCountryCode('12025550143')).toBe('1');
    expect(detectWorldCountryCode('201012345678')).toBe('20');
  });

  it('preserves explicit international numbers (+ or 00) regardless of defaultCountryCode', () => {
    expect(formatWhatsAppPhone('+1 202-555-0143', '20')).toBe('12025550143');
    expect(formatWhatsAppPhone('00447911123456', '20')).toBe('447911123456');
    expect(formatWhatsAppPhone('+966501234567', '20')).toBe('966501234567');
    expect(formatWhatsAppPhone('+491512345678', '20')).toBe('491512345678');
  });

  it('adapts to selected country code without forcing +20', () => {
    // German 015... number with Germany (49) selected should NOT become +20
    expect(formatWhatsAppPhone('01512345678', '49')).toBe('491512345678');
    // Saudi 050... number with KSA (966) selected
    expect(formatWhatsAppPhone('0501234567', '966')).toBe('966501234567');
    // US 10-digit number starting with 1 or 2 with US (1) selected
    expect(formatWhatsAppPhone('2025550143', '1')).toBe('12025550143');
    // UK 079... number with UK (44) selected
    expect(formatWhatsAppPhone('07911123456', '44')).toBe('447911123456');
  });

  it('still handles Egypt local shorthand when Egypt (20) is selected', () => {
    expect(formatWhatsAppPhone('01012345678', '20')).toBe('201012345678');
    expect(formatWhatsAppPhone('1012345678', '20')).toBe('201012345678');
    expect(formatWhatsAppJid('01012345678', '20')).toBe('201012345678@c.us');
  });

  it('supports auto-detect mode for mixed world numbers', () => {
    expect(formatWhatsAppPhone('966501234567', 'auto')).toBe('966501234567');
    expect(formatWhatsAppPhone('12025550143', 'auto')).toBe('12025550143');
    expect(formatWhatsAppPhone('447911123456', 'auto')).toBe('447911123456');
    expect(formatWhatsAppPhone('+6591234567', 'auto')).toBe('6591234567');
    expect(formatWhatsAppPhone('01012345678', 'auto')).toBe('201012345678');
  });

  it('auto-detects mixed country codes in a list and rejects scientific notation', () => {
    const mixed = detectListCountryCodes([
      '966501234567',
      '971501234567',
      '+201012345678',
      '447700900077',
    ]);
    expect(mixed.isMixed).toBe(true);
    expect(mixed.suggestedCode).toBe(AUTO_COUNTRY_CODE);
    expect(mixed.detectedCodes).toEqual(expect.arrayContaining(['966', '971', '20', '44']));

    const single = detectListCountryCodes(['966501234567', '966551234567']);
    expect(single.isMixed).toBe(false);
    expect(single.suggestedCode).toBe('966');

    const sci = detectListCountryCodes(['9.66598E+11', '966501234567']);
    expect(sci.scientificNotationCount).toBe(1);
    expect(formatWhatsAppPhone('9.66598E+11', '966')).toBe('');
  });
});
