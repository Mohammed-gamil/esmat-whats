'use client';

import React, { useState } from 'react';
import {
  Clock,
  ShieldCheck,
  AlertCircle,
  Lock,
  Layers,
  Zap,
  Smartphone,
  CalendarClock,
  Coffee,
  RefreshCw,
} from 'lucide-react';
import { DelaySettings, MessageVariation } from '@/types/automation';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { validateAndSanitizeDelay } from '@/lib/automation-engine';
import { CountryCodeSelector } from './CountryCodeSelector';
import { AUTO_COUNTRY_CODE, formatCountryCodeLabel } from '@/lib/country-codes';

interface DelaySettingsSectionProps {
  delaySettings: DelaySettings;
  onUpdateDelay: (updated: DelaySettings) => void;
  variations: MessageVariation[];
  totalRecipients: number;
  sessions?: OpenWaSessionDto[];
  sessionsLoading?: boolean;
  onRefreshSessions?: () => void;
  selectedSessionId: string;
  onChangeSessionId: (sessionId: string) => void;
  selectedSessionIds?: string[];
  onChangeSessionIds?: (sessionIds: string[]) => void;
  defaultCountryCode: string;
  onChangeCountryCode: (code: string) => void;
  scheduledAt: string;
  onChangeScheduledAt: (isoOrLocal: string) => void;
}

const PRESET_RANGES = [
  { label: '10–20s', min: 10, max: 20, category: 'Fast', icon: '⚡' },
  { label: '15–35s', min: 15, max: 35, category: 'Recommended', icon: '✨' },
  { label: '30–60s', min: 30, max: 60, category: 'Safe', icon: '🛡️' },
  { label: '60–120s', min: 60, max: 120, category: 'Ultra-Safe', icon: '🔒' },
];

function isSessionConnected(status?: string | null): boolean {
  const st = (status || '').toLowerCase();
  return st === 'ready' || st === 'working' || st === 'connected' || st === 'authenticated';
}

export function DelaySettingsSection({
  delaySettings,
  onUpdateDelay,
  variations,
  totalRecipients,
  sessions = [],
  sessionsLoading = false,
  onRefreshSessions,
  selectedSessionId,
  onChangeSessionId,
  selectedSessionIds = [],
  onChangeSessionIds,
  defaultCountryCode,
  onChangeCountryCode,
  scheduledAt,
  onChangeScheduledAt,
}: DelaySettingsSectionProps) {
  const [warningMessage, setWarningMessage] = useState<string | null>(null);

  const minSec = Math.max(
    5,
    delaySettings.minDelaySeconds ?? delaySettings.delaySeconds ?? 15
  );
  const maxSec = Math.max(
    minSec,
    delaySettings.maxDelaySeconds ?? Math.max(minSec, delaySettings.delaySeconds || 35)
  );
  const batchPauseEvery = Math.max(0, delaySettings.batchPauseEvery ?? 25);
  const batchPauseMinutes = Math.max(0, delaySettings.batchPauseMinutes ?? 5);
  const simulateTypingEnabled = delaySettings.simulateTyping !== false;

  const updateDelayFields = (next: Partial<DelaySettings>) => {
    const rawMin = next.minDelaySeconds ?? minSec;
    const minCheck = validateAndSanitizeDelay(rawMin);
    if (!minCheck.isValid && minCheck.warning) {
      setWarningMessage(minCheck.warning);
    } else {
      setWarningMessage(null);
    }
    const cleanMin = minCheck.sanitizedSeconds;
    const rawMax = next.maxDelaySeconds ?? maxSec;
    const cleanMax = Math.max(cleanMin, Math.round(rawMax || cleanMin));
    const avgSec = Math.round((cleanMin + cleanMax) / 2);

    onUpdateDelay({
      ...delaySettings,
      ...next,
      delaySeconds: cleanMin,
      delayMinutes: Math.round((avgSec / 60) * 100) / 100,
      customSeconds: avgSec,
      minDelaySeconds: cleanMin,
      maxDelaySeconds: cleanMax,
      batchPauseEvery: next.batchPauseEvery ?? batchPauseEvery,
      batchPauseMinutes: next.batchPauseMinutes ?? batchPauseMinutes,
    });
  };

  const formatDurationDisplay = (totalSecs: number) => {
    const rounded = Math.round(totalSecs);
    if (rounded < 60) return `${rounded} sec(s)`;
    const mins = Math.floor(rounded / 60);
    const remainingSecs = rounded % 60;
    if (remainingSecs === 0) return `${mins} min(s)`;
    return `${mins}m ${remainingSecs}s`;
  };

  const avgDelaySec = (minSec + maxSec) / 2;
  const pauseCycles =
    batchPauseEvery > 0 && totalRecipients > batchPauseEvery
      ? Math.floor((totalRecipients - 1) / batchPauseEvery)
      : 0;
  const estimatedTotalSec =
    totalRecipients * avgDelaySec + pauseCycles * batchPauseMinutes * 60;
  const estimatedDisplay = formatDurationDisplay(estimatedTotalSec);

  const selectedSessionObj = sessions.find(
    (s) => s.id === selectedSessionId || s.name === selectedSessionId
  );

  return (
    <div className="wa-card p-5 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--wa-border)] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="quart-step-badge">04</span>
            <span className="quart-eyebrow">ANTI-BAN PACING</span>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] text-xs font-mono text-[var(--wa-ink)] tabular-nums">
              Delay: {minSec}–{maxSec}s
            </span>
            {batchPauseEvery > 0 && batchPauseMinutes > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] text-xs font-mono text-[var(--wa-ink)] tabular-nums">
                Cooldown: {batchPauseMinutes}m every {batchPauseEvery} msgs
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--wa-ink-muted)]">
            Randomized delay jitter, batch cooldowns, sending session, and optional schedule.
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1 rounded-full wa-alert-mint text-xs font-medium shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#008069]" />
          <span>Safe pacing</span>
        </div>
      </div>

      {/* Top Row: Session Picker, Country Code & Campaign Scheduler */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Session Picker */}
        <div className="p-4 wa-card-soft space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5 whitespace-nowrap">
              <Smartphone className="w-4 h-4 text-[#008069] shrink-0" />
              <span>Sending session</span>
            </label>
            {onRefreshSessions && (
              <button
                type="button"
                onClick={onRefreshSessions}
                disabled={sessionsLoading}
                className="text-xs wa-link flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="Refresh connected sessions"
              >
                <RefreshCw className={`w-3 h-3 ${sessionsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          <select
            value={selectedSessionIds.length > 1 ? '__multi__' : selectedSessionId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__multi__') return;
              onChangeSessionId(val);
              if (onChangeSessionIds) {
                onChangeSessionIds(val ? [val] : []);
              }
            }}
            className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] text-[var(--wa-ink)] text-xs rounded-xl px-3 py-2 focus:border-[var(--quart-accent)]"
          >
            <option value="">Auto-pick first connected session</option>
            {selectedSessionIds.length > 1 && (
              <option value="__multi__">
                Round-robin across {selectedSessionIds.length} selected sessions
              </option>
            )}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.phone || s.status}) — {isSessionConnected(s.status) ? 'Ready' : s.status}
              </option>
            ))}
          </select>

          {/* Multi-session round-robin selector pills */}
          {onChangeSessionIds && sessions.filter((s) => isSessionConnected(s.status)).length > 1 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--wa-ink-muted)]">
                <span className="font-medium">Distribute across sessions (anti-ban round-robin):</span>
                {selectedSessionIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSessionIds([]);
                      onChangeSessionId('');
                    }}
                    className="underline hover:text-[var(--wa-ink)] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sessions
                  .filter((s) => isSessionConnected(s.status))
                  .map((s) => {
                    const active = selectedSessionIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? selectedSessionIds.filter((id) => id !== s.id)
                            : [...selectedSessionIds, s.id];
                          onChangeSessionIds(next);
                          onChangeSessionId(next.length === 1 ? next[0] : '');
                        }}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-medium border cursor-pointer transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--quart-cta-bg)] text-[var(--quart-cta-ink)] border-[var(--quart-cta-bg)] font-semibold'
                            : 'bg-[var(--wa-panel)] text-[var(--wa-ink-muted)] border-[var(--wa-border-strong)] hover:text-[var(--wa-ink)]'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {s.name || s.phone || s.id.slice(0, 8)}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          <p className="text-[11px] text-[var(--wa-ink-muted)]">
            {selectedSessionIds.length > 1
              ? `Distributing round-robin across ${selectedSessionIds.length} sessions (~${Math.ceil(
                  totalRecipients / selectedSessionIds.length
                )} msg/session)`
              : selectedSessionId
              ? selectedSessionObj
                ? isSessionConnected(selectedSessionObj.status)
                  ? `Selected: ${selectedSessionObj.name} (${selectedSessionObj.phone || 'Connected'})`
                  : `Session status is "${selectedSessionObj.status}"`
                : `Session ID: ${selectedSessionId}`
              : sessions.some((s) => isSessionConnected(s.status))
              ? `${sessions.filter((s) => isSessionConnected(s.status)).length} active session(s) ready`
              : 'No connected session detected — link one in Sessions'}
          </p>
        </div>

        {/* Default Country Code */}
        <div className="p-4 wa-card-soft space-y-2">
          <CountryCodeSelector
            value={defaultCountryCode || AUTO_COUNTRY_CODE}
            onChange={onChangeCountryCode}
            label="Default country code"
            helperText="Auto-detects numbers with +/00 or uses selected country."
          />
        </div>

        {/* Campaign Scheduler */}
        <div className="p-4 wa-card-soft space-y-2 sm:col-span-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-[#008069]" />
              <span>Schedule launch</span>
            </label>
            {scheduledAt && (
              <button
                type="button"
                onClick={() => onChangeScheduledAt('')}
                className="text-xs wa-link cursor-pointer"
              >
                Send now
              </button>
            )}
          </div>

          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => onChangeScheduledAt(e.target.value)}
            className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] text-[var(--wa-ink)] text-xs rounded-xl px-3 py-2 focus:border-[var(--quart-accent)]"
          />

          <p className="text-[11px] text-[var(--wa-ink-muted)]">
            {scheduledAt
              ? `Scheduled for ${new Date(scheduledAt).toLocaleString()}`
              : 'Leave empty to start immediately.'}
          </p>
        </div>
      </div>

      {/* Delay Settings & Batch Cool-down Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Randomized Min/Max Jitter & Batch Cool-down */}
        <div className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#008069]" />
                <span>Randomized jitter presets</span>
              </span>
              <span className="text-xs font-medium text-[var(--wa-ink)]">
                {minSec}s – {maxSec}s
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {PRESET_RANGES.map((preset) => {
                const isSelected = minSec === preset.min && maxSec === preset.max;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      updateDelayFields({
                        minDelaySeconds: preset.min,
                        maxDelaySeconds: preset.max,
                      })
                    }
                    className={`px-3 py-2.5 rounded-2xl text-xs transition-colors border flex flex-col items-center justify-center gap-0.5 cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--quart-cta-bg)] text-[var(--quart-cta-ink)] border-[var(--quart-cta-bg)] font-semibold'
                        : 'bg-[var(--wa-panel)] hover:bg-[var(--wa-hover)] text-[var(--wa-ink)] border-[var(--wa-border-strong)] hover:border-[var(--wa-border-ink)]'
                    }`}
                  >
                    <span className="font-semibold tabular-nums">{preset.label}</span>
                    <span
                      className={`text-[10px] ${
                        isSelected ? 'opacity-80' : 'text-[var(--wa-ink-muted)]'
                      }`}
                    >
                      {preset.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Min / Max Custom Delay Inputs */}
          <div className="pt-2 border-t border-[var(--wa-border)] grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--wa-ink)] flex items-center justify-between">
                <span>Min delay (sec)</span>
                <span className="text-[11px] text-[var(--wa-ink-muted)]">≥ 5s</span>
              </label>
              <input
                type="number"
                min={5}
                max={3600}
                value={minSec}
                onChange={(e) =>
                  updateDelayFields({ minDelaySeconds: parseInt(e.target.value, 10) || 5 })
                }
                className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] rounded-xl p-2.5 text-sm font-semibold text-[var(--wa-ink)] text-center focus:border-[var(--quart-accent)] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--wa-ink)] flex items-center justify-between">
                <span>Max delay (sec)</span>
                <span className="text-[11px] text-[var(--wa-ink-muted)]">≥ Min</span>
              </label>
              <input
                type="number"
                min={minSec}
                max={3600}
                value={maxSec}
                onChange={(e) =>
                  updateDelayFields({ maxDelaySeconds: parseInt(e.target.value, 10) || minSec })
                }
                className="w-full bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] rounded-xl p-2.5 text-sm font-semibold text-[var(--wa-ink)] text-center focus:border-[var(--quart-accent)] tabular-nums"
              />
            </div>
          </div>

          {/* Batch Cool-down */}
          <div className="pt-2 border-t border-[var(--wa-border)] space-y-2">
            <label className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
              <Coffee className="w-4 h-4 text-[#008069]" />
              <span>Batch cool-down rest</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap text-xs text-[var(--wa-ink)] wa-card-soft p-3">
              <span>Pause</span>
              <input
                type="number"
                min={0}
                max={120}
                value={batchPauseMinutes}
                onChange={(e) =>
                  updateDelayFields({
                    batchPauseMinutes: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
                className="w-16 bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] rounded-lg px-2 py-1 text-center font-semibold text-[var(--wa-ink)] focus:border-[var(--quart-accent)] tabular-nums"
              />
              <span>min every</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={batchPauseEvery}
                onChange={(e) =>
                  updateDelayFields({
                    batchPauseEvery: Math.max(0, parseInt(e.target.value, 10) || 0),
                  })
                }
                className="w-16 bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] rounded-lg px-2 py-1 text-center font-semibold text-[var(--wa-ink)] focus:border-[var(--quart-accent)] tabular-nums"
              />
              <span>messages</span>
              <span className="text-[11px] text-[var(--wa-ink-muted)] ml-auto">
                {batchPauseEvery === 0 || batchPauseMinutes === 0 ? '(Off)' : '(Active)'}
              </span>
            </div>
          </div>

          {/* Simulate Human Typing */}
          <div className="pt-2 border-t border-[var(--wa-border)]">
            <div className="wa-card-soft p-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-xs font-semibold text-[var(--wa-ink)] block">
                  Simulate human typing
                </span>
                <span className="text-[11px] text-[var(--wa-ink-muted)] block">
                  Shows &ldquo;typing…&rdquo; presence for 1–3.5s before sending each message.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={simulateTypingEnabled}
                onClick={() => updateDelayFields({ simulateTyping: !simulateTypingEnabled })}
                className={`w-11 h-6 rounded-full p-0.5 border-2 transition-colors cursor-pointer flex items-center shrink-0 ${
                  simulateTypingEnabled
                    ? 'bg-[var(--quart-cta-bg)] border-[var(--quart-cta-bg)] justify-end'
                    : 'bg-[var(--wa-panel)] border-[var(--wa-border-strong)] justify-start'
                }`}
                title={simulateTypingEnabled ? 'Disable simulate typing' : 'Enable simulate typing'}
              >
                <span
                  className={`w-4 h-4 rounded-full shadow-sm transition-transform ${
                    simulateTypingEnabled ? 'bg-[var(--quart-cta-ink)]' : 'bg-[var(--wa-ink)]'
                  }`}
                />
              </button>
            </div>
          </div>

          {warningMessage && (
            <div className="p-3 rounded-xl wa-alert-warn text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{warningMessage}</span>
            </div>
          )}
        </div>

        {/* Right: Automation Queue Summary & Duration Calculation */}
        <div className="space-y-4 wa-card-soft p-5 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--wa-border)] pb-2.5">
              <span className="text-xs font-semibold text-[var(--wa-ink)] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#008069]" />
                <span>Execution summary</span>
              </span>
              <span className="text-xs text-[var(--wa-ink-muted)]">
                {totalRecipients} recipient(s)
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Variations</span>
                <span className="font-semibold text-[var(--wa-ink)]">{variations.length}</span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Sending session</span>
                <span className="font-semibold text-[var(--wa-ink)]">
                  {selectedSessionObj?.name || selectedSessionId || 'Auto-pick'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Country code</span>
                <span className="font-semibold text-[var(--wa-ink)]">
                  {formatCountryCodeLabel(defaultCountryCode || AUTO_COUNTRY_CODE)}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Delay window</span>
                <span className="font-semibold text-[#008069] dark:text-[#25D366]">
                  {minSec}s – {maxSec}s
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Batch cool-down</span>
                <span className="font-semibold text-[var(--wa-ink)]">
                  {batchPauseEvery > 0 && batchPauseMinutes > 0
                    ? `Pause ${batchPauseMinutes}m / ${batchPauseEvery} msgs`
                    : 'Disabled'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Simulate typing</span>
                <span className="font-semibold text-[var(--wa-ink)]">
                  {simulateTypingEnabled ? 'On (1–3.5s)' : 'Off'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-[var(--wa-border)]">
                <span className="text-[var(--wa-ink-muted)]">Launch time</span>
                <span className="font-semibold text-[var(--wa-ink)]">
                  {scheduledAt ? new Date(scheduledAt).toLocaleString() : 'Immediate'}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1.5">
                <span className="text-[var(--wa-ink-muted)]">Estimated duration</span>
                <span className="font-semibold text-[#008069] dark:text-[#25D366]">
                  ~{estimatedDisplay}
                </span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl wa-alert-mint text-xs flex items-start gap-2.5">
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#008069] dark:text-[#25D366]" />
            <div>
              <span className="font-semibold block">Human-like randomized jitter</span>
              <span className="text-[11px] opacity-85">
                Waits randomly between {minSec}s and {maxSec}s per message and skips Do-Not-Contact numbers.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
