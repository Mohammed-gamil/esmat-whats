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
  Globe,
  CalendarClock,
  Coffee,
  RefreshCw,
} from 'lucide-react';
import { DelaySettings, MessageVariation } from '@/types/automation';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { validateAndSanitizeDelay } from '@/lib/automation-engine';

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

const COUNTRY_CODES = [
  { code: '20', label: '+20 (Egypt)' },
  { code: '1', label: '+1 (US / Canada)' },
  { code: '44', label: '+44 (UK)' },
  { code: '966', label: '+966 (Saudi Arabia)' },
  { code: '971', label: '+971 (UAE)' },
  { code: '965', label: '+965 (Kuwait)' },
  { code: '974', label: '+974 (Qatar)' },
  { code: '962', label: '+962 (Jordan)' },
  { code: '49', label: '+49 (Germany)' },
  { code: '33', label: '+33 (France)' },
  { code: '91', label: '+91 (India)' },
  { code: '61', label: '+61 (Australia)' },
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
  defaultCountryCode,
  onChangeCountryCode,
  scheduledAt,
  onChangeScheduledAt,
}: DelaySettingsSectionProps) {
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [customCountryInput, setCustomCountryInput] = useState<boolean>(
    !COUNTRY_CODES.some((c) => c.code === defaultCountryCode)
  );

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
    <div className="glass-panel rounded-2xl p-6 shadow-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f05a28]/15 border border-[#f05a28]/35 flex items-center justify-center text-[#ff8c5a] font-bold shadow-inner">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2 flex-wrap">
              <span>Step 4: Anti-Ban Pacing, Session & Scheduler</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#f05a28]/15 text-[#ff8c5a] text-xs border border-[#f05a28]/35 font-mono font-semibold">
                {minSec}s–{maxSec}s Jitter Active
              </span>
            </h2>
            <p className="text-xs text-white/50">
              Choose sending session, country prefix, randomized anti-ban delay range, batch cool-downs, or schedule launch time.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#10b981]/15 border border-[#10b981]/30 text-[#10b981] text-xs font-medium shrink-0">
          <ShieldCheck className="w-4 h-4 text-[#10b981] shrink-0" />
          <span>Anti-Ban Guardrails Active</span>
        </div>
      </div>

      {/* Top Row: Session Picker, Country Code & Campaign Scheduler */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Session Picker */}
        <div className="p-4 rounded-xl bg-[#081419] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#10b981]" />
              <span>Sending WhatsApp Session</span>
            </label>
            {onRefreshSessions && (
              <button
                type="button"
                onClick={onRefreshSessions}
                disabled={sessionsLoading}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                title="Refresh connected sessions"
              >
                <RefreshCw className={`w-3 h-3 ${sessionsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>

          <select
            value={selectedSessionId}
            onChange={(e) => onChangeSessionId(e.target.value)}
            className="w-full bg-[#0d2530] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#f05a28]"
          >
            <option value="">Auto-Pick First Connected Session</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.phone || s.status}) — {isSessionConnected(s.status) ? 'READY' : s.status.toUpperCase()}
              </option>
            ))}
          </select>

          <p className="text-[10px] text-white/45 font-mono">
            {selectedSessionId
              ? selectedSessionObj
                ? isSessionConnected(selectedSessionObj.status)
                  ? `✓ Selected: ${selectedSessionObj.name} (${selectedSessionObj.phone || 'Connected'})`
                  : `⚠ Session status is "${selectedSessionObj.status}"`
                : `Session ID: ${selectedSessionId}`
              : sessions.some((s) => isSessionConnected(s.status))
              ? `✓ ${sessions.filter((s) => isSessionConnected(s.status)).length} active session(s) ready`
              : '⚠ No connected session detected — connect in WhatsApp Sessions tab'}
          </p>
        </div>

        {/* Default Country Code */}
        <div className="p-4 rounded-xl bg-[#081419] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#06b6d4]" />
              <span>Default Country Code</span>
            </label>
            <button
              type="button"
              onClick={() => setCustomCountryInput(!customCountryInput)}
              className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
            >
              {customCountryInput ? 'Use Preset List' : 'Custom Code'}
            </button>
          </div>

          {!customCountryInput ? (
            <select
              value={
                COUNTRY_CODES.some((c) => c.code === defaultCountryCode)
                  ? defaultCountryCode
                  : '20'
              }
              onChange={(e) => onChangeCountryCode(e.target.value)}
              className="w-full bg-[#0d2530] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#f05a28]"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-white/50">+</span>
              <input
                type="text"
                value={defaultCountryCode}
                onChange={(e) => onChangeCountryCode(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="e.g. 20, 1, 44"
                maxLength={4}
                className="w-full bg-[#0d2530] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#f05a28]"
              />
            </div>
          )}

          <p className="text-[10px] text-white/45 font-mono">
            Applied automatically when CSV phone numbers lack a country prefix.
          </p>
        </div>

        {/* Campaign Scheduler */}
        <div className="p-4 rounded-xl bg-[#081419] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-[#ff8c5a]" />
              <span>Campaign Schedule</span>
            </label>
            {scheduledAt && (
              <button
                type="button"
                onClick={() => onChangeScheduledAt('')}
                className="text-[10px] text-amber-400 hover:underline cursor-pointer"
              >
                Send Now
              </button>
            )}
          </div>

          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => onChangeScheduledAt(e.target.value)}
            className="w-full bg-[#0d2530] border border-white/10 text-white text-xs rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-[#f05a28]"
          />

          <p className="text-[10px] text-white/45 font-mono">
            {scheduledAt
              ? `Scheduled for ${new Date(scheduledAt).toLocaleString()}`
              : 'Leave blank to launch immediately on Start.'}
          </p>
        </div>
      </div>

      {/* Delay Settings & Batch Cool-down Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Randomized Min/Max Jitter & Batch Cool-down */}
        <div className="space-y-4">
          {/* Quick Preset Delay Ranges */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#ff8c5a]" />
                <span>Randomized Jitter Presets:</span>
              </span>
              <span className="text-[11px] font-mono text-[#ff8c5a] font-bold">
                {minSec}s – {maxSec}s
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    className={`p-2.5 rounded-xl text-xs font-mono transition-all border flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      isSelected
                        ? 'bg-brand-gradient text-white border-[#ff8c5a] shadow-lg shadow-[#f05a28]/20 font-bold scale-[1.02]'
                        : 'bg-[#081419] hover:bg-[#0d2530] text-slate-200 border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <span>{preset.icon}</span>
                      <span className="font-bold">{preset.label}</span>
                    </div>
                    <span
                      className={`text-[9px] uppercase tracking-wider ${
                        isSelected ? 'text-white/80' : 'text-white/40'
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
          <div className="pt-2 border-t border-white/5 grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-200 flex items-center justify-between">
                <span>Min Delay (sec)</span>
                <span className="text-[10px] text-white/40">≥ 5s</span>
              </label>
              <input
                type="number"
                min={5}
                max={3600}
                value={minSec}
                onChange={(e) =>
                  updateDelayFields({ minDelaySeconds: parseInt(e.target.value, 10) || 5 })
                }
                className="w-full bg-[#081419] border border-white/10 rounded-xl p-2.5 text-sm font-bold font-mono text-white text-center focus:outline-none focus:border-[#f05a28] shadow-inner"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-200 flex items-center justify-between">
                <span>Max Delay (sec)</span>
                <span className="text-[10px] text-white/40">≥ Min</span>
              </label>
              <input
                type="number"
                min={minSec}
                max={3600}
                value={maxSec}
                onChange={(e) =>
                  updateDelayFields({ maxDelaySeconds: parseInt(e.target.value, 10) || minSec })
                }
                className="w-full bg-[#081419] border border-white/10 rounded-xl p-2.5 text-sm font-bold font-mono text-white text-center focus:outline-none focus:border-[#f05a28] shadow-inner"
              />
            </div>
          </div>

          {/* Batch Cool-down */}
          <div className="pt-2 border-t border-white/5 space-y-2">
            <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Coffee className="w-4 h-4 text-[#06b6d4]" />
              <span>Batch Cool-down Pause (Anti-Ban Rest):</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-300 bg-[#081419] p-3 rounded-xl border border-white/10">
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
                className="w-16 bg-[#0d2530] border border-white/15 rounded-lg px-2 py-1 text-center font-mono font-bold text-white focus:outline-none focus:border-[#06b6d4]"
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
                className="w-16 bg-[#0d2530] border border-white/15 rounded-lg px-2 py-1 text-center font-mono font-bold text-white focus:outline-none focus:border-[#06b6d4]"
              />
              <span>messages</span>
              <span className="text-[10px] text-white/40 ml-auto font-mono">
                {batchPauseEvery === 0 || batchPauseMinutes === 0 ? '(Disabled)' : '(Active)'}
              </span>
            </div>
          </div>

          {/* Warning notice if user typed < 5 sec */}
          {warningMessage && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{warningMessage}</span>
            </div>
          )}
        </div>

        {/* Right: Automation Queue Summary & Duration Calculation */}
        <div className="space-y-3 bg-[#081419] p-4 rounded-xl border border-white/10 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#06b6d4]" />
                <span>Execution & Anti-Ban Summary</span>
              </span>
              <span className="text-[11px] text-white/50 font-mono">
                {totalRecipients} Recipient(s)
              </span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-300">
              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Total Variations:</span>
                <span className="font-mono text-[#06b6d4] font-bold">{variations.length}</span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Sending Session:</span>
                <span className="font-mono text-white font-semibold">
                  {selectedSessionObj?.name || selectedSessionId || 'Auto-Pick Active'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Default Country Code:</span>
                <span className="font-mono text-cyan-300 font-bold">+{defaultCountryCode || '20'}</span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Randomized Delay Range:</span>
                <span className="font-mono text-[#ff8c5a] font-bold">
                  {minSec}s – {maxSec}s
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Batch Cool-down:</span>
                <span className="font-mono text-slate-200">
                  {batchPauseEvery > 0 && batchPauseMinutes > 0
                    ? `Pause ${batchPauseMinutes}m every ${batchPauseEvery} msgs`
                    : 'Disabled'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-white/5">
                <span className="text-white/50">Launch Timing:</span>
                <span className="font-mono text-amber-300">
                  {scheduledAt ? new Date(scheduledAt).toLocaleString() : 'Immediate'}
                </span>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-white/50">Estimated Total Duration:</span>
                <span className="font-mono text-[#10b981] font-bold">
                  ~{estimatedDisplay}
                </span>
              </div>
            </div>
          </div>

          {/* Guarantee Badge */}
          <div className="p-3 rounded-xl bg-[#10b981]/15 border border-[#10b981]/30 text-[#10b981] text-xs flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#10b981] shrink-0" />
            <div>
              <span className="font-bold block text-white">Human-Like Randomized Jitter:</span>
              <span className="text-[11px] text-[#10b981]/90">
                Each message waits a random {minSec}s–{maxSec}s interval (minimum 5s enforced) and respects DNC opt-outs &amp; daily limits.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
