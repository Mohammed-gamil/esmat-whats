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
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#06b6d4]" />
              <span>{label}</span>
            </label>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCustomMode((prev) => !prev)}
            className="text-[10px] text-cyan-400 hover:underline cursor-pointer disabled:opacity-40"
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
          className="w-full bg-[#111b21] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#00a884] disabled:opacity-50"
        >
          {allowAuto && (
            <option value={AUTO_COUNTRY_CODE}>🌍 Auto-Detect (All World Keys)</option>
          )}
          {WORLD_COUNTRY_CODES.map((c) => (
            <option key={`${c.code}-${c.iso}`} value={c.code}>
              +{c.code} ({c.name})
            </option>
          ))}
        </select>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-white/50">+</span>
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
            className="w-full bg-[#111b21] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#00a884] disabled:opacity-50"
          />
          {compact && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setCustomMode(false)}
              className="text-[10px] text-cyan-400 hover:underline shrink-0"
            >
              List
            </button>
          )}
        </div>
      )}

      {helperText && (
        <p className="text-[10px] text-white/45 font-mono">{helperText}</p>
      )}
    </div>
  );
}
