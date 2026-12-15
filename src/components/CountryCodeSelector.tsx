'use client';

import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { AUTO_COUNTRY_CODE, WORLD_COUNTRY_CODES } from '@/lib/country-codes';

interface CountryCodeSelectorProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  compact?: boolean;
  allowAuto?: boolean;
  label?: string;
  helperText?: string;
}

export function CountryCodeSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
  allowAuto = true,
  label,
  helperText,
}: CountryCodeSelectorProps) {
  const normalized = (value || '').trim().toLowerCase();
  const isKnownPreset =
    (allowAuto && normalized === AUTO_COUNTRY_CODE) ||
    WORLD_COUNTRY_CODES.some((c) => c.code === value);

  const [customMode, setCustomMode] = useState<boolean>(Boolean(value) && !isKnownPreset);

  return (
    <div className={compact ? 'space-y-1' : 'space-y-2'}>
      {(label || !compact) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#008069]" />
              <span>{label}</span>
            </label>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCustomMode((prev) => !prev)}
            className="text-xs wa-link cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {customMode ? 'World List' : 'Custom Code'}
          </button>
        </div>
      )}

      {!customMode ? (
        <select
          value={isKnownPreset ? (normalized === AUTO_COUNTRY_CODE ? AUTO_COUNTRY_CODE : value) : allowAuto ? AUTO_COUNTRY_CODE : '20'}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] text-[var(--wa-ink)] text-xs rounded-xl px-3 py-2 focus:border-[var(--quart-accent)] disabled:opacity-50"
        >
          {allowAuto && (
            <option value={AUTO_COUNTRY_CODE}>Auto-Detect (All World Keys)</option>
          )}
          {WORLD_COUNTRY_CODES.map((c) => (
            <option key={`${c.code}-${c.iso}`} value={c.code}>
              +{c.code} ({c.name})
            </option>
          ))}
        </select>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-[var(--wa-ink-muted)]">+</span>
          <input
            type="text"
            value={value === AUTO_COUNTRY_CODE ? '' : value}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^\d]/g, '');
              onChange(digits || (allowAuto ? AUTO_COUNTRY_CODE : ''));
            }}
            disabled={disabled}
            placeholder="e.g. 20, 1, 44, 966"
            maxLength={4}
            className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] text-[var(--wa-ink)] text-xs rounded-xl px-3 py-2 font-mono focus:border-[var(--quart-accent)] disabled:opacity-50"
          />
          {compact && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setCustomMode(false)}
              className="text-xs wa-link shrink-0"
            >
              List
            </button>
          )}
        </div>
      )}

      {helperText && (
        <p className="text-[11px] text-[var(--wa-ink-muted)]">{helperText}</p>
      )}
    </div>
  );
}
