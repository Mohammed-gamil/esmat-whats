import { CsvRow } from '@/types/automation';
import { renderMessageTemplate } from '@/lib/template-engine';

const SPINTAX_BLOCK_REGEX = /\{([^{}\r\n]+\|[^{}\r\n]+)\}/g;
const RTL_SCRIPT_REGEX = /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/;

/**
 * Detects whether a message starts with / primarily contains Arabic or RTL script.
 */
export function detectTextDirection(text: string): 'rtl' | 'ltr' {
  if (!text) return 'ltr';
  const stripped = text.replace(/\{\{[^}]+\}\}/g, '').replace(/[{}|0-9\s.,!?؟،؛:"'()-]/g, '');
  if (!stripped) return 'ltr';
  const rtlMatches = stripped.match(/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g);
  const rtlCount = rtlMatches ? rtlMatches.length : 0;
  if (rtlCount > 0 && (rtlCount >= stripped.length * 0.25 || RTL_SCRIPT_REGEX.test(stripped[0]))) {
    return 'rtl';
  }
  return 'ltr';
}

export function resolveSpintaxWithSeed(text: string, seed: number): string {
  if (!text) return '';
  let blockIdx = 0;
  return text.replace(new RegExp(SPINTAX_BLOCK_REGEX.source, 'g'), (_full, inner) => {
    const options = String(inner).split('|').map((s) => s.trim());
    if (options.length === 0) return '';
    const pick = options[(seed + blockIdx) % options.length];
    blockIdx += 1;
    return pick;
  });
}

export function resolvePreviewTextWithSpintax(
  template: string,
  row: CsvRow | null,
  spinSeed: number
): string {
  if (!template) return '';
  if (!row) return resolveSpintaxWithSeed(template, spinSeed);

  const placeholders: string[] = [];
  const protectedTpl = template.replace(new RegExp(SPINTAX_BLOCK_REGEX.source, 'g'), (match) => {
    const token = `__SPINTAX_${placeholders.length}__`;
    placeholders.push(match);
    return token;
  });
  let interpolated = renderMessageTemplate(protectedTpl, row);
  placeholders.forEach((raw, idx) => {
    interpolated = interpolated.replace(`__SPINTAX_${idx}__`, raw);
  });
  return resolveSpintaxWithSeed(interpolated, spinSeed);
}
