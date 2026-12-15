import { CsvParseResult } from '@/types/automation';
import { parseCsv } from './csv-core';
import { parseExcelBuffer } from './excel-parser';

export { parseCsv, parseFileBufferAsync, SAMPLE_CSV_DATASETS } from './csv-core';
export { parseExcelBuffer } from './excel-parser';

/**
 * Synchronous format-aware file parser for CSV, XLSX, and XLS inputs
 * (preserved for unit tests and server-side synchronous callers).
 */
export function parseFileBuffer(
  buffer: ArrayBuffer,
  filename: string,
  targetSheetName?: string
): CsvParseResult {
  const lowerName = filename.toLowerCase();

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const excelRes = parseExcelBuffer(buffer, filename, targetSheetName);
    excelRes.rawBuffer = buffer;
    return excelRes;
  }

  const text = new TextDecoder('utf-8').decode(buffer);
  const csvRes = parseCsv(text, filename);
  csvRes.rawBuffer = buffer;
  return csvRes;
}
