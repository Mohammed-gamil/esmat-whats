'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GitCompare, Ban, CheckCircle2, Clock, RefreshCw, Check } from 'lucide-react';
import { CsvParseResult } from '@/types/automation';
import { SmoothAccordion } from '@/components/ui/MotionPrimitives';

export interface OverlapMatchItem {
  rawPhone: string;
  normalizedPhone: string;
  leadId: string;
  displayName: string | null;
  responseStatus: 'responded' | 'no_response';
  replySpeedClass: string | null;
  lastSentAt: string | null;
  daysSinceLastSent: number | null;
  lastCampaignId: string | null;
  lastCampaignName: string | null;
  isDnc: boolean;
}

interface CampaignOverlapPanelProps {
  parseResult: CsvParseResult | null;
  defaultCountryCode: string;
  enabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  skippedPhones: Set<string>;
  onChangeSkippedPhones: (next: Set<string>) => void;
}

export function CampaignOverlapPanel({
  parseResult,
  defaultCountryCode,
  enabled,
  onToggleEnabled,
  skippedPhones,
  onChangeSkippedPhones,
}: CampaignOverlapPanelProps) {
  const prefersReduced = useReducedMotion();
  const [loading, setLoading] = useState(false);
  const [matches, setMatches] = useState<OverlapMatchItem[]>([]);
  const [cooldownDays, setCooldownDays] = useState<number>(7);

  const checkOverlap = useCallback(async () => {
    if (!enabled || !parseResult || parseResult.rows.length === 0) {
      setMatches([]);
      return;
    }
    const col = parseResult.recipientColumn || 'phone';
    const phones = parseResult.rows.map((r) => String(r[col] || '').trim()).filter(Boolean);
    if (phones.length === 0) {
      setMatches([]);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/whatsapp/leads/overlap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phones, defaultCountryCode }),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && Array.isArray(data.matches)) {
        setMatches(data.matches);
        const nextSkipped = new Set(skippedPhones);
        for (const m of data.matches as OverlapMatchItem[]) {
          if (m.isDnc) {
            nextSkipped.add(m.normalizedPhone);
            nextSkipped.add(m.rawPhone);
          }
        }
        onChangeSkippedPhones(nextSkipped);
      }
    } finally {
      setLoading(false);
    }
  }, [enabled, parseResult, defaultCountryCode]);

  useEffect(() => {
    void checkOverlap();
  }, [checkOverlap]);

  const toggleOne = (m: OverlapMatchItem) => {
    if (m.isDnc) return;
    const next = new Set(skippedPhones);
    const currentlySkipped = next.has(m.normalizedPhone) || next.has(m.rawPhone);
    if (currentlySkipped) {
      next.delete(m.normalizedPhone);
      next.delete(m.rawPhone);
    } else {
      next.add(m.normalizedPhone);
      next.add(m.rawPhone);
    }
    onChangeSkippedPhones(next);
  };

  const applySkipAllReplied = () => {
    const next = new Set(skippedPhones);
    for (const m of matches) {
      if (m.isDnc || m.responseStatus === 'responded') {
        next.add(m.normalizedPhone);
        next.add(m.rawPhone);
      }
    }
    onChangeSkippedPhones(next);
  };

  const applySkipWithinDays = () => {
    const days = Math.max(1, Math.floor(cooldownDays || 7));
    const next = new Set(skippedPhones);
    for (const m of matches) {
      if (m.isDnc || (m.daysSinceLastSent !== null && m.daysSinceLastSent <= days)) {
        next.add(m.normalizedPhone);
        next.add(m.rawPhone);
      }
    }
    onChangeSkippedPhones(next);
  };

  const applySelectAllNonResponders = () => {
    const next = new Set<string>();
    for (const m of matches) {
      if (m.isDnc || m.responseStatus === 'responded') {
        next.add(m.normalizedPhone);
        next.add(m.rawPhone);
      }
    }
    onChangeSkippedPhones(next);
  };

  const skippedMatchCount = matches.filter(
    (m) => m.isDnc || skippedPhones.has(m.normalizedPhone) || skippedPhones.has(m.rawPhone)
  ).length;

  return (
    <div className="wa-card p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="quart-step-badge">03</span>
            <span className="quart-eyebrow">
              <GitCompare className="w-3.5 h-3.5 text-[#1D63FF]" />
              CAMPAIGN OVERLAP CHECK
            </span>
            {enabled && !loading && matches.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] text-[11px] font-mono text-[var(--wa-ink)] tabular-nums">
                {matches.length} mutual
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--wa-ink-muted)]">
            {enabled
              ? matches.length > 0
                ? `Found ${matches.length} mutual contact(s) with previous campaigns.`
                : 'Scanning current recipient list against contacted history.'
              : 'Detect mutual contacts from previous campaigns before sending.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          {enabled && (
            <button
              type="button"
              onClick={() => void checkOverlap()}
              disabled={loading}
              className="p-2 rounded-full wa-pill-secondary cursor-pointer disabled:opacity-40"
              title="Re-scan overlap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={() => {
              const next = !enabled;
              onToggleEnabled(next);
              if (!next) onChangeSkippedPhones(new Set());
            }}
            className={`w-11 h-6 rounded-full p-0.5 border-2 transition-colors cursor-pointer flex items-center ${
              enabled
                ? 'bg-[var(--quart-cta-bg)] border-[var(--quart-cta-bg)] justify-end'
                : 'bg-[var(--wa-panel-alt)] border-[var(--wa-border-strong)] justify-start'
            }`}
            title={enabled ? 'Disable overlap check' : 'Enable overlap check'}
          >
            <span
              className={`w-4 h-4 rounded-full shadow-sm transition-transform ${
                enabled ? 'bg-[var(--quart-cta-ink)]' : 'bg-[var(--wa-ink)]'
              }`}
            />
          </button>
        </div>
      </div>

      <SmoothAccordion open={enabled}>
        <div className="space-y-3 pt-2">
          {loading ? (
            <div className="text-xs text-[var(--wa-ink-muted)] py-2">
              Scanning previously contacted numbers…
            </div>
          ) : matches.length === 0 ? (
            <div className="p-3 rounded-xl wa-alert-mint text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#008069]" />
              <span>No overlapping numbers found between this list and previous campaigns.</span>
            </div>
          ) : (
            <>
              {/* 3 Quick Preset Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 wa-card-soft">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={applySkipAllReplied}
                    className="px-3 py-1 rounded-full wa-pill-secondary text-xs cursor-pointer"
                  >
                    Skip All Replied
                  </button>

                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-strong)]">
                    <button
                      type="button"
                      onClick={applySkipWithinDays}
                      className="text-xs font-medium text-[var(--wa-ink)] hover:text-[#1D63FF] cursor-pointer"
                    >
                      Cooldown
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={cooldownDays}
                      onChange={(e) => setCooldownDays(Math.max(1, Number(e.target.value) || 7))}
                      className="w-11 px-1 py-0.5 text-center rounded bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] text-xs font-mono text-[var(--wa-ink)] tabular-nums"
                    />
                    <span className="text-xs text-[var(--wa-ink-muted)]">Days</span>
                  </div>

                  <button
                    type="button"
                    onClick={applySelectAllNonResponders}
                    className="px-3 py-1 rounded-full wa-pill-secondary text-xs cursor-pointer"
                  >
                    Select Non-Responders
                  </button>
                </div>

                <span className="text-[11px] font-mono text-[var(--wa-ink-muted)] tabular-nums">
                  {skippedMatchCount} skipped · {matches.length - skippedMatchCount} send again
                </span>
              </div>

              {/* Per-Number Overlap Review List */}
              <div className="max-h-60 overflow-y-auto border border-[var(--wa-border)] rounded-xl divide-y divide-[var(--wa-border)]">
                {matches.map((m, idx) => {
                  const isSkipped =
                    m.isDnc || skippedPhones.has(m.normalizedPhone) || skippedPhones.has(m.rawPhone);
                  return (
                    <motion.div
                      key={m.normalizedPhone}
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.18,
                        delay: prefersReduced ? 0 : Math.min(idx * 0.025, 0.25),
                      }}
                      className="group px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-[var(--wa-panel)] hover:bg-[var(--wa-hover)] transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
                        <span className="font-semibold text-[var(--wa-ink)] truncate max-w-[160px]">
                          {m.displayName || `+${m.normalizedPhone}`}
                        </span>
                        {m.displayName && (
                          <span className="font-mono text-[11px] text-[var(--wa-ink-muted)] tabular-nums">
                            +{m.normalizedPhone}
                          </span>
                        )}
                        <span className="text-[11px] text-[var(--wa-ink-muted)] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Previously Sent ({m.responseStatus === 'responded' ? 'Responded' : 'No Response'})
                          {m.daysSinceLastSent !== null ? ` · ${m.daysSinceLastSent}d ago` : ''}
                        </span>
                        {m.isDnc && (
                          <span className="px-2 py-0.5 rounded-full wa-alert-error text-[10px] font-semibold inline-flex items-center gap-1">
                            <Ban className="w-3 h-3" /> DNC
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={m.isDnc}
                        onClick={() => toggleOne(m)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold border shrink-0 cursor-pointer inline-flex items-center gap-1 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${
                          isSkipped
                            ? 'bg-[var(--wa-panel-alt)] text-[var(--wa-ink-muted)] border-[var(--wa-border-strong)] hover:border-[var(--wa-border-ink)]'
                            : 'bg-[var(--wa-panel)] text-[var(--wa-ink)] border-[var(--wa-border-ink)] shadow-sm hover:bg-[var(--wa-hover)]'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        <span>{m.isDnc ? 'DNC Skip' : isSkipped ? 'Skip' : 'Send Again'}</span>
                      </button>
                    </motion.div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </SmoothAccordion>
    </div>
  );
}
