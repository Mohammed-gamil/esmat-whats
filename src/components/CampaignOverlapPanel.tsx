'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { GitCompare, Ban, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { CsvParseResult } from '@/types/automation';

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
        // Automatically ensure all DNC matches are skipped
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
    if (m.isDnc) return; // DNC numbers are strictly locked as skipped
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

  // Preset 1: Skip All Replied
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

  // Preset 2: Skip Contacted in Last X Days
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

  // Preset 3: Select All Non-Responders (send to non-responders unless DNC; skip responded)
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
    <div className="wa-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#E7FCE3] dark:bg-[#005C4B] border border-[#111B21] dark:border-[#00A884] flex items-center justify-center text-[#111B21] dark:text-[#25D366] shrink-0">
            <GitCompare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--wa-ink)]">
              Campaign Overlap &amp; Duplicate Filter
            </h3>
            <p className="text-xs text-[var(--wa-ink-muted)]">
              Detect mutual numbers from previous campaigns, check reply status, and decide who to skip or message again.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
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
            onClick={() => {
              const next = !enabled;
              onToggleEnabled(next);
              if (!next) {
                onChangeSkippedPhones(new Set());
              }
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
              enabled
                ? 'bg-[#25D366] text-[#111B21] border-[#111B21]'
                : 'wa-pill-secondary'
            }`}
          >
            {enabled ? 'Overlap Check: ON' : 'Overlap Check: OFF'}
          </button>
        </div>
      </div>

      {enabled && (
        <div className="space-y-3 pt-1">
          {loading ? (
            <div className="text-xs text-[var(--wa-ink-muted)] py-2">
              Scanning previously contacted numbers...
            </div>
          ) : matches.length === 0 ? (
            <div className="p-3 rounded-xl wa-alert-mint text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#008069]" />
              <span>No overlapping numbers found between this list and previous campaigns.</span>
            </div>
          ) : (
            <>
              {/* 3 Quick Preset Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 wa-card-soft">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={applySkipAllReplied}
                    className="px-3 py-1.5 rounded-full wa-pill-secondary text-xs cursor-pointer"
                  >
                    Skip All Replied
                  </button>

                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-strong)]">
                    <button
                      type="button"
                      onClick={applySkipWithinDays}
                      className="text-xs font-medium text-[var(--wa-ink)] hover:text-[#008069] cursor-pointer"
                    >
                      Skip Contacted in Last
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={cooldownDays}
                      onChange={(e) => setCooldownDays(Math.max(1, Number(e.target.value) || 7))}
                      className="w-12 px-1.5 py-0.5 text-center rounded bg-[var(--wa-panel-alt)] border border-[var(--wa-border)] text-xs font-mono text-[var(--wa-ink)]"
                    />
                    <span className="text-xs text-[var(--wa-ink-muted)]">Days</span>
                  </div>

                  <button
                    type="button"
                    onClick={applySelectAllNonResponders}
                    className="px-3 py-1.5 rounded-full wa-pill-primary text-xs cursor-pointer"
                  >
                    Select All Non-Responders
                  </button>
                </div>

                <span className="text-xs font-mono text-[var(--wa-ink-muted)]">
                  {matches.length} mutual • {skippedMatchCount} skipped •{' '}
                  {matches.length - skippedMatchCount} included
                </span>
              </div>

              {/* Per-Number Overlap List */}
              <div className="max-h-60 overflow-y-auto border border-[var(--wa-border)] rounded-xl divide-y divide-[var(--wa-border)]">
                {matches.map((m) => {
                  const isSkipped =
                    m.isDnc || skippedPhones.has(m.normalizedPhone) || skippedPhones.has(m.rawPhone);
                  return (
                    <div
                      key={m.normalizedPhone}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-[var(--wa-panel)] hover:bg-[var(--wa-hover)]"
                    >
                      <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono font-semibold text-[var(--wa-ink)]">
                          +{m.normalizedPhone}
                        </span>
                        {m.displayName && (
                          <span className="text-[var(--wa-ink-muted)] truncate max-w-[140px]">
                            ({m.displayName})
                          </span>
                        )}
                        {m.responseStatus === 'responded' ? (
                          <span className="px-2 py-0.5 rounded-full wa-alert-mint text-[10px] font-semibold">
                            Responded
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full wa-alert-warn text-[10px] font-semibold">
                            Didn&apos;t Respond
                          </span>
                        )}
                        {m.isDnc && (
                          <span className="px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-semibold inline-flex items-center gap-1">
                            <Ban className="w-3 h-3" /> DNC Blocked
                          </span>
                        )}
                        <span className="text-[11px] text-[var(--wa-ink-muted)] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {m.lastCampaignName || 'Previous campaign'}
                          {m.daysSinceLastSent !== null ? ` (${m.daysSinceLastSent}d ago)` : ''}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={m.isDnc}
                        onClick={() => toggleOne(m)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold border shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          isSkipped
                            ? 'bg-[var(--wa-panel-alt)] text-[var(--wa-ink-muted)] border-[var(--wa-border-strong)]'
                            : 'bg-[#E7FCE3] text-[#111B21] border-[#008069] dark:bg-[#005C4B] dark:text-[#25D366]'
                        }`}
                      >
                        {m.isDnc ? 'Locked Skip (DNC)' : isSkipped ? 'Skipped' : 'Send Again'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
