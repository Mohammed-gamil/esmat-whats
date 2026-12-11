export interface CountryCodeEntry {
  code: string;
  name: string;
  iso: string;
}

export const AUTO_COUNTRY_CODE = 'auto';

/**
 * Comprehensive ITU-T E.164 world country calling codes.
 */
export const WORLD_COUNTRY_CODES: CountryCodeEntry[] = [
  { code: '1', name: 'United States / Canada', iso: 'US/CA' },
  { code: '7', name: 'Russia / Kazakhstan', iso: 'RU/KZ' },
  { code: '20', name: 'Egypt', iso: 'EG' },
  { code: '27', name: 'South Africa', iso: 'ZA' },
  { code: '30', name: 'Greece', iso: 'GR' },
  { code: '31', name: 'Netherlands', iso: 'NL' },
  { code: '32', name: 'Belgium', iso: 'BE' },
  { code: '33', name: 'France', iso: 'FR' },
  { code: '34', name: 'Spain', iso: 'ES' },
  { code: '36', name: 'Hungary', iso: 'HU' },
  { code: '39', name: 'Italy', iso: 'IT' },
  { code: '40', name: 'Romania', iso: 'RO' },
  { code: '41', name: 'Switzerland', iso: 'CH' },
  { code: '43', name: 'Austria', iso: 'AT' },
  { code: '44', name: 'United Kingdom', iso: 'GB' },
  { code: '45', name: 'Denmark', iso: 'DK' },
  { code: '46', name: 'Sweden', iso: 'SE' },
  { code: '47', name: 'Norway', iso: 'NO' },
  { code: '48', name: 'Poland', iso: 'PL' },
  { code: '49', name: 'Germany', iso: 'DE' },
  { code: '51', name: 'Peru', iso: 'PE' },
  { code: '52', name: 'Mexico', iso: 'MX' },
  { code: '53', name: 'Cuba', iso: 'CU' },
  { code: '54', name: 'Argentina', iso: 'AR' },
  { code: '55', name: 'Brazil', iso: 'BR' },
  { code: '56', name: 'Chile', iso: 'CL' },
  { code: '57', name: 'Colombia', iso: 'CO' },
  { code: '58', name: 'Venezuela', iso: 'VE' },
  { code: '60', name: 'Malaysia', iso: 'MY' },
  { code: '61', name: 'Australia', iso: 'AU' },
  { code: '62', name: 'Indonesia', iso: 'ID' },
  { code: '63', name: 'Philippines', iso: 'PH' },
  { code: '64', name: 'New Zealand', iso: 'NZ' },
  { code: '65', name: 'Singapore', iso: 'SG' },
  { code: '66', name: 'Thailand', iso: 'TH' },
  { code: '81', name: 'Japan', iso: 'JP' },
  { code: '82', name: 'South Korea', iso: 'KR' },
  { code: '84', name: 'Vietnam', iso: 'VN' },
  { code: '86', name: 'China', iso: 'CN' },
  { code: '90', name: 'Turkey', iso: 'TR' },
  { code: '91', name: 'India', iso: 'IN' },
  { code: '92', name: 'Pakistan', iso: 'PK' },
  { code: '93', name: 'Afghanistan', iso: 'AF' },
  { code: '94', name: 'Sri Lanka', iso: 'LK' },
  { code: '95', name: 'Myanmar', iso: 'MM' },
  { code: '98', name: 'Iran', iso: 'IR' },
  { code: '211', name: 'South Sudan', iso: 'SS' },
  { code: '212', name: 'Morocco', iso: 'MA' },
  { code: '213', name: 'Algeria', iso: 'DZ' },
  { code: '216', name: 'Tunisia', iso: 'TN' },
  { code: '218', name: 'Libya', iso: 'LY' },
  { code: '220', name: 'Gambia', iso: 'GM' },
  { code: '221', name: 'Senegal', iso: 'SN' },
  { code: '222', name: 'Mauritania', iso: 'MR' },
  { code: '223', name: 'Mali', iso: 'ML' },
  { code: '224', name: 'Guinea', iso: 'GN' },
  { code: '225', name: 'Ivory Coast', iso: 'CI' },
  { code: '226', name: 'Burkina Faso', iso: 'BF' },
  { code: '227', name: 'Niger', iso: 'NE' },
  { code: '228', name: 'Togo', iso: 'TG' },
  { code: '229', name: 'Benin', iso: 'BJ' },
  { code: '230', name: 'Mauritius', iso: 'MU' },
  { code: '231', name: 'Liberia', iso: 'LR' },
  { code: '232', name: 'Sierra Leone', iso: 'SL' },
  { code: '233', name: 'Ghana', iso: 'GH' },
  { code: '234', name: 'Nigeria', iso: 'NG' },
  { code: '235', name: 'Chad', iso: 'TD' },
  { code: '236', name: 'Central African Republic', iso: 'CF' },
  { code: '237', name: 'Cameroon', iso: 'CM' },
  { code: '238', name: 'Cape Verde', iso: 'CV' },
  { code: '239', name: 'Sao Tome and Principe', iso: 'ST' },
  { code: '240', name: 'Equatorial Guinea', iso: 'GQ' },
  { code: '241', name: 'Gabon', iso: 'GA' },
  { code: '242', name: 'Republic of the Congo', iso: 'CG' },
  { code: '243', name: 'DR Congo', iso: 'CD' },
  { code: '244', name: 'Angola', iso: 'AO' },
  { code: '245', name: 'Guinea-Bissau', iso: 'GW' },
  { code: '246', name: 'British Indian Ocean Territory', iso: 'IO' },
  { code: '248', name: 'Seychelles', iso: 'SC' },
  { code: '249', name: 'Sudan', iso: 'SD' },
  { code: '250', name: 'Rwanda', iso: 'RW' },
  { code: '251', name: 'Ethiopia', iso: 'ET' },
  { code: '252', name: 'Somalia', iso: 'SO' },
  { code: '253', name: 'Djibouti', iso: 'DJ' },
  { code: '254', name: 'Kenya', iso: 'KE' },
  { code: '255', name: 'Tanzania', iso: 'TZ' },
  { code: '256', name: 'Uganda', iso: 'UG' },
  { code: '257', name: 'Burundi', iso: 'BI' },
  { code: '258', name: 'Mozambique', iso: 'MZ' },
  { code: '260', name: 'Zambia', iso: 'ZM' },
  { code: '261', name: 'Madagascar', iso: 'MG' },
  { code: '262', name: 'Reunion / Mayotte', iso: 'RE' },
  { code: '263', name: 'Zimbabwe', iso: 'ZW' },
  { code: '264', name: 'Namibia', iso: 'NA' },
  { code: '265', name: 'Malawi', iso: 'MW' },
  { code: '266', name: 'Lesotho', iso: 'LS' },
  { code: '267', name: 'Botswana', iso: 'BW' },
  { code: '268', name: 'Eswatini', iso: 'SZ' },
  { code: '269', name: 'Comoros', iso: 'KM' },
  { code: '290', name: 'Saint Helena', iso: 'SH' },
  { code: '291', name: 'Eritrea', iso: 'ER' },
  { code: '297', name: 'Aruba', iso: 'AW' },
  { code: '298', name: 'Faroe Islands', iso: 'FO' },
  { code: '299', name: 'Greenland', iso: 'GL' },
  { code: '350', name: 'Gibraltar', iso: 'GI' },
  { code: '351', name: 'Portugal', iso: 'PT' },
  { code: '352', name: 'Luxembourg', iso: 'LU' },
  { code: '353', name: 'Ireland', iso: 'IE' },
  { code: '354', name: 'Iceland', iso: 'IS' },
  { code: '355', name: 'Albania', iso: 'AL' },
  { code: '356', name: 'Malta', iso: 'MT' },
  { code: '357', name: 'Cyprus', iso: 'CY' },
  { code: '358', name: 'Finland', iso: 'FI' },
  { code: '359', name: 'Bulgaria', iso: 'BG' },
  { code: '370', name: 'Lithuania', iso: 'LT' },
  { code: '371', name: 'Latvia', iso: 'LV' },
  { code: '372', name: 'Estonia', iso: 'EE' },
  { code: '373', name: 'Moldova', iso: 'MD' },
  { code: '374', name: 'Armenia', iso: 'AM' },
  { code: '375', name: 'Belarus', iso: 'BY' },
  { code: '376', name: 'Andorra', iso: 'AD' },
  { code: '377', name: 'Monaco', iso: 'MC' },
  { code: '378', name: 'San Marino', iso: 'SM' },
  { code: '380', name: 'Ukraine', iso: 'UA' },
  { code: '381', name: 'Serbia', iso: 'RS' },
  { code: '382', name: 'Montenegro', iso: 'ME' },
  { code: '383', name: 'Kosovo', iso: 'XK' },
  { code: '385', name: 'Croatia', iso: 'HR' },
  { code: '386', name: 'Slovenia', iso: 'SI' },
  { code: '387', name: 'Bosnia and Herzegovina', iso: 'BA' },
  { code: '389', name: 'North Macedonia', iso: 'MK' },
  { code: '420', name: 'Czech Republic', iso: 'CZ' },
  { code: '421', name: 'Slovakia', iso: 'SK' },
  { code: '423', name: 'Liechtenstein', iso: 'LI' },
  { code: '500', name: 'Falkland Islands', iso: 'FK' },
  { code: '501', name: 'Belize', iso: 'BZ' },
  { code: '502', name: 'Guatemala', iso: 'GT' },
  { code: '503', name: 'El Salvador', iso: 'SV' },
  { code: '504', name: 'Honduras', iso: 'HN' },
  { code: '505', name: 'Nicaragua', iso: 'NI' },
  { code: '506', name: 'Costa Rica', iso: 'CR' },
  { code: '507', name: 'Panama', iso: 'PA' },
  { code: '508', name: 'Saint Pierre and Miquelon', iso: 'PM' },
  { code: '509', name: 'Haiti', iso: 'HT' },
  { code: '590', name: 'Guadeloupe', iso: 'GP' },
  { code: '591', name: 'Bolivia', iso: 'BO' },
  { code: '592', name: 'Guyana', iso: 'GY' },
  { code: '593', name: 'Ecuador', iso: 'EC' },
  { code: '594', name: 'French Guiana', iso: 'GF' },
  { code: '595', name: 'Paraguay', iso: 'PY' },
  { code: '596', name: 'Martinique', iso: 'MQ' },
  { code: '597', name: 'Suriname', iso: 'SR' },
  { code: '598', name: 'Uruguay', iso: 'UY' },
  { code: '599', name: 'Curacao / Bonaire', iso: 'CW' },
  { code: '670', name: 'Timor-Leste', iso: 'TL' },
  { code: '672', name: 'Norfolk Island', iso: 'NF' },
  { code: '673', name: 'Brunei', iso: 'BN' },
  { code: '674', name: 'Nauru', iso: 'NR' },
  { code: '675', name: 'Papua New Guinea', iso: 'PG' },
  { code: '676', name: 'Tonga', iso: 'TO' },
  { code: '677', name: 'Solomon Islands', iso: 'SB' },
  { code: '678', name: 'Vanuatu', iso: 'VU' },
  { code: '679', name: 'Fiji', iso: 'FJ' },
  { code: '680', name: 'Palau', iso: 'PW' },
  { code: '681', name: 'Wallis and Futuna', iso: 'WF' },
  { code: '682', name: 'Cook Islands', iso: 'CK' },
  { code: '683', name: 'Niue', iso: 'NU' },
  { code: '685', name: 'Samoa', iso: 'WS' },
  { code: '686', name: 'Kiribati', iso: 'KI' },
  { code: '687', name: 'New Caledonia', iso: 'NC' },
  { code: '688', name: 'Tuvalu', iso: 'TV' },
  { code: '689', name: 'French Polynesia', iso: 'PF' },
  { code: '690', name: 'Tokelau', iso: 'TK' },
  { code: '691', name: 'Micronesia', iso: 'FM' },
  { code: '692', name: 'Marshall Islands', iso: 'MH' },
  { code: '850', name: 'North Korea', iso: 'KP' },
  { code: '852', name: 'Hong Kong', iso: 'HK' },
  { code: '853', name: 'Macau', iso: 'MO' },
  { code: '855', name: 'Cambodia', iso: 'KH' },
  { code: '856', name: 'Laos', iso: 'LA' },
  { code: '880', name: 'Bangladesh', iso: 'BD' },
  { code: '886', name: 'Taiwan', iso: 'TW' },
  { code: '960', name: 'Maldives', iso: 'MV' },
  { code: '961', name: 'Lebanon', iso: 'LB' },
  { code: '962', name: 'Jordan', iso: 'JO' },
  { code: '963', name: 'Syria', iso: 'SY' },
  { code: '964', name: 'Iraq', iso: 'IQ' },
  { code: '965', name: 'Kuwait', iso: 'KW' },
  { code: '966', name: 'Saudi Arabia', iso: 'SA' },
  { code: '967', name: 'Yemen', iso: 'YE' },
  { code: '968', name: 'Oman', iso: 'OM' },
  { code: '970', name: 'Palestine', iso: 'PS' },
  { code: '971', name: 'United Arab Emirates', iso: 'AE' },
  { code: '972', name: 'Israel', iso: 'IL' },
  { code: '973', name: 'Bahrain', iso: 'BH' },
  { code: '974', name: 'Qatar', iso: 'QA' },
  { code: '975', name: 'Bhutan', iso: 'BT' },
  { code: '976', name: 'Mongolia', iso: 'MN' },
  { code: '977', name: 'Nepal', iso: 'NP' },
  { code: '992', name: 'Tajikistan', iso: 'TJ' },
  { code: '993', name: 'Turkmenistan', iso: 'TM' },
  { code: '994', name: 'Azerbaijan', iso: 'AZ' },
  { code: '995', name: 'Georgia', iso: 'GE' },
  { code: '996', name: 'Kyrgyzstan', iso: 'KG' },
  { code: '998', name: 'Uzbekistan', iso: 'UZ' },
];

const DIAL_CODE_SET = new Set(WORLD_COUNTRY_CODES.map((c) => c.code));

/**
 * Detects a known ITU-T E.164 country calling code prefix (1-3 digits) from raw digits
 * using longest-prefix matching.
 */
export function detectWorldCountryCode(digits: string): string | null {
  const clean = String(digits || '').replace(/[^\d]/g, '');
  if (!clean) return null;
  for (const len of [3, 2, 1]) {
    if (clean.length > len) {
      const prefix = clean.slice(0, len);
      if (DIAL_CODE_SET.has(prefix)) {
        return prefix;
      }
    }
  }
  return null;
}

export function findCountryByDialCode(code: string): CountryCodeEntry | undefined {
  const clean = String(code || '').replace(/[^\d]/g, '');
  return WORLD_COUNTRY_CODES.find((c) => c.code === clean);
}

export function formatCountryCodeLabel(code: string): string {
  if (!code || code.toLowerCase() === AUTO_COUNTRY_CODE) {
    return 'Auto (World)';
  }
  const clean = code.replace(/[^\d]/g, '');
  if (!clean) return 'Auto (World)';
  const found = findCountryByDialCode(clean);
  return found ? `+${found.code} (${found.name})` : `+${clean}`;
}

export interface ListCountryDetectionResult {
  detectedCodes: string[];
  isMixed: boolean;
  suggestedCode: string | null;
  scientificNotationCount: number;
}

const SCIENTIFIC_NOTATION_RE = /^\s*\d+(\.\d+)?[eE][+-]?\d+\s*$/;

/**
 * Inspects a list of raw phone numbers to detect all E.164 country calling codes present.
 * When more than one country code is found, suggests 'auto' so mixed-country lists format accurately.
 */
export function detectListCountryCodes(phones: string[]): ListCountryDetectionResult {
  const counts = new Map<string, number>();
  let scientificNotationCount = 0;

  for (const raw of phones) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;

    if (SCIENTIFIC_NOTATION_RE.test(trimmed)) {
      scientificNotationCount += 1;
      continue;
    }

    const hasExplicitIntl = trimmed.startsWith('+') || trimmed.startsWith('00');
    let digits = trimmed.replace(/[^\d]/g, '');
    if (!digits) continue;

    if (digits.startsWith('00')) {
      digits = digits.substring(2);
    }

    let code: string | null = null;
    if (hasExplicitIntl) {
      code = detectWorldCountryCode(digits);
    } else if (/^01[0125]\d{8}$/.test(digits)) {
      // Egyptian local mobile (010/011/012/015 + 8 digits)
      code = '20';
    } else if (!digits.startsWith('0') && digits.length >= 10 && digits.length <= 15) {
      code = detectWorldCountryCode(digits);
    }

    if (code) {
      counts.set(code, (counts.get(code) || 0) + 1);
    }
  }

  const detectedCodes = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([code]) => code);

  const isMixed = detectedCodes.length > 1;
  const suggestedCode = isMixed
    ? AUTO_COUNTRY_CODE
    : detectedCodes.length === 1
    ? detectedCodes[0]
    : null;

  return {
    detectedCodes,
    isMixed,
    suggestedCode,
    scientificNotationCount,
  };
}
