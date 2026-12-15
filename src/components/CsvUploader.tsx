'use client';

import React, { useState, useRef } from 'react';
import {
  FileSpreadsheet,
  UploadCloud,
  AlertCircle,
  Sparkles,
  Hash,
  Database,
  ArrowRight,
  Code,
  Layers,
} from 'lucide-react';
import { CsvParseResult } from '@/types/automation';
import { parseCsv, parseFileBufferAsync, SAMPLE_CSV_DATASETS } from '@/lib/csv-core';

interface CsvUploaderProps {
  parseResult: CsvParseResult | null;
  onCsvParsed: (result: CsvParseResult) => void;
  onVariableClick?: (varName: string) => void;
  onSelectRecipientColumn?: (column: string) => void;
}

export function CsvUploader({
  parseResult,
  onCsvParsed,
  onVariableClick,
  onSelectRecipientColumn,
}: CsvUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showPasteText, setShowPasteText] = useState(false);
  const [pastedContent, setPastedContent] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFileUpload = (file: File) => {
    if (!file) return;
    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const buffer = e.target?.result as ArrayBuffer;
        const result = await parseFileBufferAsync(buffer, file.name);
        onCsvParsed(result);
        if (result.totalRows > 0) {
          void fetch('/api/telemetry', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'csv_import' }),
          }).catch(() => {});
        }
      } catch {
        onCsvParsed({
          headers: [],
          recipientColumn: null,
          rows: [],
          totalRows: 0,
          validRowsCount: 0,
          errors: ['Failed to parse uploaded spreadsheet. Please check the file format.'],
          filename: file.name,
        });
      } finally {
        setIsProcessing(false);
      }
    };

    reader.onerror = () => {
      onCsvParsed({
        headers: [],
        recipientColumn: null,
        rows: [],
        totalRows: 0,
        validRowsCount: 0,
        errors: ['Failed to read file. Please check file permissions or formatting.'],
        filename: file.name,
      });
      setIsProcessing(false);
    };

    reader.readAsArrayBuffer(file);
  };

  const handleSheetChange = async (sheetName: string) => {
    if (!parseResult || !parseResult.rawBuffer || !parseResult.filename) return;
    setIsProcessing(true);
    try {
      const updated = await parseFileBufferAsync(
        parseResult.rawBuffer,
        parseResult.filename,
        sheetName
      );
      onCsvParsed(updated);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handlePasteSubmit = () => {
    if (!pastedContent.trim()) return;
    setIsProcessing(true);
    const result = parseCsv(pastedContent, 'pasted_data.csv');
    onCsvParsed(result);
    if (result.totalRows > 0) {
      void fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'csv_import' }),
      }).catch(() => {});
    }
    setIsProcessing(false);
    setShowPasteText(false);
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_CSV_DATASETS.find((s) => s.id === sampleId);
    if (sample) {
      setIsProcessing(true);
      const result = parseCsv(sample.csv, `${sample.id}.csv`);
      onCsvParsed(result);
      setIsProcessing(false);
    }
  };

  return (
    <div className="wa-card p-6 md:p-7 space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--wa-border)] pb-4">
        <div className="flex items-center gap-3.5">
          <div className="w-8 h-8 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] flex items-center justify-center text-sm font-semibold text-[var(--wa-ink)] shrink-0">
            1
          </div>
          <div>
            <h2 className="text-[20px] font-normal text-[var(--wa-ink)] flex items-center gap-2.5 flex-wrap">
              <span>Upload contacts (CSV &amp; Excel)</span>
              {parseResult && parseResult.validRowsCount > 0 && (
                <span className="px-3 py-0.5 rounded-full bg-[#E7FCE3] text-[#111B21] border border-[#111B21]/30 text-xs font-medium">
                  {parseResult.validRowsCount} rows ({parseResult.fileType ? parseResult.fileType.toUpperCase() : 'CSV'})
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--wa-ink-muted)] mt-0.5">
              Upload a CSV or Excel (.xlsx / .xls) file to auto-detect dynamic message variables.
            </p>
          </div>
        </div>

        {/* Preset Sample CSV Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-[var(--wa-ink-muted)] font-medium">
            Samples:
          </span>
          {SAMPLE_CSV_DATASETS.map((sample) => (
            <button
              key={sample.id}
              onClick={() => handleLoadSample(sample.id)}
              className="px-3 py-1.5 text-xs wa-pill-secondary flex items-center gap-1.5 cursor-pointer"
              title={sample.description}
            >
              <Database className="w-3 h-3 text-[#008069]" />
              <span>{sample.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Upload Drop Zone / Raw Text Input */}
      {!showPasteText ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-[20px] p-10 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-[#25D366] bg-[#E7FCE3]/50 dark:bg-[#005C4B]/30'
              : 'border-[var(--wa-border-ink)]/35 bg-[var(--wa-cream)] hover:border-[#25D366] hover:bg-[#E7FCE3]/30 dark:hover:bg-[#202C33]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv, .xlsx, .xls, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel, text/csv"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileUpload(e.target.files[0]);
              }
            }}
          />

          <div className="flex flex-col items-center justify-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] flex items-center justify-center text-[#008069] dark:text-[#25D366]">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-[var(--wa-ink)]">
                Drag &amp; drop your CSV or Excel (.xlsx / .xls) file here, or{' '}
                <span className="wa-link font-semibold">browse files</span>
              </p>
              <p className="text-xs text-[var(--wa-ink-muted)] mt-1">
                Supports .csv, .xlsx, and .xls spreadsheets with column header rows
              </p>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowPasteText(true);
                }}
                className="text-xs px-4 py-1.5 wa-pill-secondary flex items-center gap-1.5 cursor-pointer"
              >
                <Code className="w-3.5 h-3.5 text-[#008069]" />
                <span>Paste raw text data instead</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3 wa-card-soft p-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
              <Code className="w-4 h-4 text-[#008069]" />
              Paste CSV / raw data (first row must be headers):
            </label>
            <button
              onClick={() => setShowPasteText(false)}
              className="text-xs wa-link cursor-pointer"
            >
              Cancel &amp; upload file
            </button>
          </div>
          <textarea
            value={pastedContent}
            onChange={(e) => setPastedContent(e.target.value)}
            rows={5}
            placeholder={`name,phone,result\nSarah,+12025550143,Passed\nMohamed,+201234567890,Passed`}
            className="w-full bg-[var(--wa-panel)] border border-[var(--wa-border-strong)] rounded-xl p-3 text-xs font-mono text-[var(--wa-ink)] focus:outline-none focus:border-[#008069]"
          />
          <div className="flex justify-end">
            <button
              onClick={handlePasteSubmit}
              disabled={!pastedContent.trim() || isProcessing}
              className="px-5 py-2 text-xs wa-pill-primary disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              <span>Parse content</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Excel Sheet Selector Dropdown */}
      {parseResult && parseResult.availableSheets && parseResult.availableSheets.length > 1 && (
        <div className="p-3.5 rounded-2xl wa-card-soft flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--wa-ink)]">
            <Layers className="w-4 h-4 text-[#008069] shrink-0" />
            <span className="font-semibold">Excel workbook sheets:</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--wa-ink-muted)]">Active Sheet:</span>
            <select
              value={parseResult.selectedSheet || parseResult.availableSheets[0]}
              onChange={(e) => handleSheetChange(e.target.value)}
              className="bg-[var(--wa-panel)] border border-[var(--wa-border-strong)] text-[var(--wa-ink)] font-semibold text-xs rounded-full px-3 py-1 focus:outline-none focus:border-[#008069]"
            >
              {parseResult.availableSheets.map((sheet) => (
                <option key={sheet} value={sheet}>
                  {sheet}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Validation Errors Box */}
      {parseResult && parseResult.errors.length > 0 && (
        <div className="p-4 rounded-2xl wa-alert-error space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>File validation warnings:</span>
          </div>
          <ul className="list-disc list-inside text-xs space-y-1 pl-1">
            {parseResult.errors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Detected Column Headers & Variables Section */}
      {parseResult && parseResult.headers.length > 0 && (
        <div className="space-y-4 pt-3 border-t border-[var(--wa-border)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 wa-card-soft p-4">
            <div>
              <span className="text-xs text-[var(--wa-ink-muted)] font-medium">
                {parseResult.fileType ? parseResult.fileType.toUpperCase() : 'CSV'} headers detected
              </span>
              <p className="text-sm font-semibold text-[var(--wa-ink)] mt-0.5 flex items-center gap-2">
                <span>{parseResult.headers.length} dynamic variables available</span>
                <span className="text-xs font-normal text-[var(--wa-ink-muted)] font-mono">
                  ({parseResult.filename})
                </span>
              </p>
            </div>

            {/* Recipient Column Selector */}
            <div className="flex items-center gap-2">
              <label className="text-xs text-[var(--wa-ink-muted)] whitespace-nowrap">
                Recipient column:
              </label>
              <select
                value={parseResult.recipientColumn || parseResult.headers[0]}
                onChange={(e) => onSelectRecipientColumn && onSelectRecipientColumn(e.target.value)}
                className="bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] text-[var(--wa-ink)] text-xs font-semibold rounded-full px-3.5 py-1.5 focus:outline-none focus:border-[#008069]"
              >
                {parseResult.headers.map((header) => (
                  <option key={header} value={header}>
                    {header} {header === parseResult.recipientColumn ? '(Auto-Detected)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dynamic Variable Badges / Pills */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-medium text-[var(--wa-ink)] flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-[#008069]" />
                Click a variable pill to insert into message:
              </span>
              <span className="text-[11px] text-[var(--wa-ink-muted)] font-mono">
                &#123;&#123;variable&#125;&#125;
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {parseResult.headers.map((header) => {
                const isRecipient = header === parseResult.recipientColumn;
                const sampleVal = parseResult.rows[0]?.[header] || 'Sample';
                return (
                  <button
                    key={header}
                    onClick={() => onVariableClick && onVariableClick(header)}
                    className={`px-3.5 py-1.5 rounded-full border text-xs transition-colors flex items-center gap-2 cursor-pointer ${
                      isRecipient
                        ? 'bg-[#E7FCE3] border-[#111B21] text-[#111B21] dark:bg-[#005C4B] dark:border-[#00A884] dark:text-[#E9EDEF]'
                        : 'bg-[var(--wa-panel)] border-[var(--wa-border-strong)] text-[var(--wa-ink)] hover:border-[var(--wa-border-ink)] hover:bg-[var(--wa-panel-alt)]'
                    }`}
                    title={`Sample value: "${sampleVal}". Click to insert {{${header}}}`}
                  >
                    <span className="font-mono font-semibold">
                      &#123;&#123;{header}&#125;&#125;
                    </span>
                    <span className="text-[11px] text-[var(--wa-ink-muted)] max-w-[100px] truncate">
                      {sampleVal}
                    </span>
                    {isRecipient && (
                      <span className="px-1.5 py-0.2 rounded-full bg-[#25D366] text-[#111B21] text-[9px] font-semibold">
                        Phone
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sample Rows Table Preview */}
          {parseResult.rows.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="text-xs text-[var(--wa-ink-muted)] font-medium block">
                Preview (first 3 of {parseResult.rows.length} rows):
              </span>
              <div className="overflow-x-auto rounded-2xl border border-[var(--wa-border-strong)] bg-[var(--wa-panel)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--wa-panel-alt)] text-[var(--wa-ink)] border-b border-[var(--wa-border)]">
                    <tr>
                      <th className="p-3 font-semibold text-[var(--wa-ink-muted)]">#</th>
                      {parseResult.headers.map((h) => (
                        <th
                          key={h}
                          className={`p-3 font-semibold ${
                            h === parseResult.recipientColumn
                              ? 'bg-[#E7FCE3]/60 dark:bg-[#005C4B]/40 text-[var(--wa-ink)]'
                              : 'text-[var(--wa-ink)]'
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--wa-border)] text-[var(--wa-ink)]">
                    {parseResult.rows.slice(0, 3).map((row, idx) => (
                      <tr key={row.__id} className="hover:bg-[var(--wa-panel-alt)]">
                        <td className="p-3 text-[var(--wa-ink-muted)] font-mono">{idx + 1}</td>
                        {parseResult.headers.map((h) => (
                          <td
                            key={h}
                            className={`p-3 max-w-[180px] truncate ${
                              h === parseResult.recipientColumn
                                ? 'bg-[#E7FCE3]/40 dark:bg-[#005C4B]/20 font-mono font-semibold text-[#008069] dark:text-[#25D366]'
                                : 'text-[var(--wa-ink)]'
                            }`}
                          >
                            {row[h] || <span className="text-[var(--wa-ink-muted)] italic">N/A</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
