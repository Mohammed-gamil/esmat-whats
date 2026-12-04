'use client';

import React, { useState, useCallback } from 'react';
import {
  Clock,
  Layers,
  Users,
  Code2,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Ban,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  CsvParseResult,
  DelaySettings,
  MessageVariation,
  SavedTemplate,
} from '@/types/automation';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { CsvUploader } from './CsvUploader';
import { SavedTemplatesSection } from './SavedTemplatesSection';
import { MessageBuilderSection } from './MessageBuilderSection';
import { DelaySettingsSection } from './DelaySettingsSection';
import { AutomationMonitorSection } from './AutomationMonitorSection';
import { parseCsv, SAMPLE_CSV_DATASETS } from '@/lib/csv-parser';

const DEFAULT_B2B_CSV =
  SAMPLE_CSV_DATASETS.find((s) => s.id === 'b2b_outreach')?.csv ||
  `name,phone,company,industry,offer
John Doe,+13125550199,TechCorp,SaaS,20% Enterprise Automation Discount
Layla Mahmoud,+201122334455,Al-Amal Logistics,Supply Chain,Free 1-on-1 Operations Audit
David Miller,+447700900077,Apex Dynamics,Fintech,Custom WhatsApp Gateway Trial
Nour El-Din,+201555443322,Smart Retail,E-Commerce,Automated Customer Support Integration`;

const DEFAULT_VARIATIONS: MessageVariation[] = [
  {
    id: 'var_default_1',
    title: 'Variation 1 (Warm Intro)',
    content:
      '{Hello|Hi|Hey} {{name}}, noticed {{company}} is scaling in {{industry}}. We are offering a {{offer}} this week — {let me know|reply if interested} if you would like details!',
  },
  {
    id: 'var_default_2',
    title: 'Variation 2 (Direct Value)',
    content:
      '{Hi|Hello} {{name}}, reaching out to {{company}} regarding our {{offer}} tailored for {{industry}} teams. Would a quick 10-min walkthrough work for you?',
  },
];

interface NumberVerifyResultItem {
  rawPhone: string;
  normalizedPhone: string;
  exists: boolean | null;
  whatsappId: string | null;
  isDnc: boolean;
  error?: string;
}

interface NumberVerifySummary {
  total: number;
  validCount: number;
  invalidCount: number;
  unknownCount: number;
  dncCount: number;
}

function formatCompactDelay(delaySettings: DelaySettings): string {
  const min = delaySettings.minDelaySeconds ?? delaySettings.delaySeconds ?? 30;
  const max = delaySettings.maxDelaySeconds ?? min;
  const fmt = (sec: number) => {
    const r = Math.round(sec);
    if (r < 60) return `${r}s`;
    const mins = Math.floor(r / 60);
    const rem = r % 60;
    if (rem === 0) return `${mins}m`;
    const decimalMins = Math.round((r / 60) * 10) / 10;
    return `${decimalMins}m`;
  };
  if (min === max) return fmt(min);
  return `${fmt(min)}–${fmt(max)}`;
}

export function CsvAutomationAgent() {
  const initialParse = parseCsv(DEFAULT_B2B_CSV, 'b2b_outreach_sample.csv');

  const [parseResult, setParseResult] = useState<CsvParseResult | null>(initialParse);
  const [variations, setVariations] = useState<MessageVariation[]>(DEFAULT_VARIATIONS);
  const [delaySettings, setDelaySettings] = useState<DelaySettings>({
    delaySeconds: 15,
    delayMinutes: 0.42,
    customSeconds: 25,
    minDelaySeconds: 15,
    maxDelaySeconds: 35,
    batchPauseEvery: 25,
    batchPauseMinutes: 5,
  });

  const [sessions, setSessions] = useState<OpenWaSessionDto[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [defaultCountryCode, setDefaultCountryCode] = useState<string>('20');
  const [scheduledAt, setScheduledAt] = useState<string>('');
  const [isMounted, setIsMounted] = useState(false);

  // Number verification state
  const [verifyingNumbers, setVerifyingNumbers] = useState<boolean>(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifySummary, setVerifySummary] = useState<NumberVerifySummary | null>(null);
  const [verifyResults, setVerifyResults] = useState<NumberVerifyResultItem[]>([]);

  const fetchSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await fetch('/api/whatsapp/sessions-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list' }),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      }
    } catch {
      // silent background refresh failure
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  // Restore saved localStorage state on client mount after initial hydration
  React.useEffect(() => {
    setIsMounted(true);
    fetchSessions();

    let savedCountryCode: string | null = null;
    try {
      const savedParse = localStorage.getItem('whatsapp_agent_csv_parse_result');
      if (savedParse) {
        const parsed = JSON.parse(savedParse);
        if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          setParseResult(parsed);
        }
      }
      const savedVars = localStorage.getItem('whatsapp_agent_variations');
      if (savedVars) {
        const parsedVars = JSON.parse(savedVars);
        if (Array.isArray(parsedVars) && parsedVars.length > 0) {
          setVariations(parsedVars);
        }
      }
      const savedDelays = localStorage.getItem('whatsapp_agent_delay_settings');
      if (savedDelays) {
        const parsedDelays = JSON.parse(savedDelays);
        const minSec = Math.max(
          5,
          parsedDelays.minDelaySeconds ||
            parsedDelays.delaySeconds ||
            (parsedDelays.delayMinutes ? Math.round(parsedDelays.delayMinutes * 60) : 15)
        );
        const maxSec = Math.max(minSec, parsedDelays.maxDelaySeconds || Math.max(minSec, 35));
        const avgSec = Math.round((minSec + maxSec) / 2);
        setDelaySettings({
          delaySeconds: minSec,
          delayMinutes: Math.round((avgSec / 60) * 100) / 100,
          customSeconds: avgSec,
          minDelaySeconds: minSec,
          maxDelaySeconds: maxSec,
          batchPauseEvery: parsedDelays.batchPauseEvery ?? 25,
          batchPauseMinutes: parsedDelays.batchPauseMinutes ?? 5,
        });
      }
      const savedCampaignOpts = localStorage.getItem('whatsapp_agent_campaign_options');
      if (savedCampaignOpts) {
        const opts = JSON.parse(savedCampaignOpts);
        if (typeof opts.selectedSessionId === 'string') setSelectedSessionId(opts.selectedSessionId);
        if (typeof opts.defaultCountryCode === 'string' && opts.defaultCountryCode) {
          savedCountryCode = opts.defaultCountryCode;
          setDefaultCountryCode(opts.defaultCountryCode);
        }
      }
    } catch {}

    // If user hasn't saved a country code locally yet, pick up workspace default from llm-settings
    if (!savedCountryCode) {
      fetch('/api/whatsapp/llm-settings', { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          const cc = data?.settings?.defaultCountryCode;
          if (typeof cc === 'string' && cc.trim()) {
            setDefaultCountryCode(cc.trim());
          }
        })
        .catch(() => {});
    }
  }, [fetchSessions]);

  // Save to localStorage on changes after mount (strip rawBuffer to prevent quota bloat)
  React.useEffect(() => {
    if (isMounted && parseResult) {
      try {
        const { rawBuffer: _omitBuffer, ...serializable } = parseResult;
        localStorage.setItem('whatsapp_agent_csv_parse_result', JSON.stringify(serializable));
      } catch {}
    }
  }, [isMounted, parseResult]);

  React.useEffect(() => {
    if (isMounted && variations.length > 0) {
      try {
        localStorage.setItem('whatsapp_agent_variations', JSON.stringify(variations));
      } catch {}
    }
  }, [isMounted, variations]);

  React.useEffect(() => {
    if (isMounted) {
      try {
        localStorage.setItem('whatsapp_agent_delay_settings', JSON.stringify(delaySettings));
      } catch {}
    }
  }, [isMounted, delaySettings]);

  React.useEffect(() => {
    if (isMounted) {
      try {
        localStorage.setItem(
          'whatsapp_agent_campaign_options',
          JSON.stringify({ selectedSessionId, defaultCountryCode })
        );
      } catch {}
    }
  }, [isMounted, selectedSessionId, defaultCountryCode]);

  const [insertedVarSignal, setInsertedVarSignal] = useState<{
    varName: string;
    timestamp: number;
  } | null>(null);

  const handleVariableClick = (varName: string) => {
    setInsertedVarSignal({
      varName,
      timestamp: Date.now(),
    });
  };

  const handleCsvParsed = (next: CsvParseResult) => {
    setParseResult(next);
    setVerifySummary(null);
    setVerifyResults([]);
    setVerifyError(null);
  };

  const handleSelectRecipientColumn = (column: string) => {
    if (parseResult) {
      setParseResult({
        ...parseResult,
        recipientColumn: column,
      });
      setVerifySummary(null);
      setVerifyResults([]);
    }
  };

  const handleApplyTemplate = (template: SavedTemplate) => {
    setVariations(template.variations);
  };

  const handleVerifyNumbers = async () => {
    if (!parseResult || parseResult.rows.length === 0) return;
    const recipientCol = parseResult.recipientColumn || 'phone';
    const phones = parseResult.rows.map((r) => String(r[recipientCol] || '').trim());

    setVerifyingNumbers(true);
    setVerifyError(null);

    try {
      const allResults: NumberVerifyResultItem[] = [];
      const CHUNK_SIZE = 500;
      for (let i = 0; i < phones.length; i += CHUNK_SIZE) {
        const chunk = phones.slice(i, i + CHUNK_SIZE);
        const res = await fetch('/api/whatsapp/check-numbers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phones: chunk,
            sessionId: selectedSessionId || undefined,
            defaultCountryCode: defaultCountryCode || '20',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          throw new Error(data.error || `Number verification failed (Status ${res.status})`);
        }
        if (Array.isArray(data.results)) {
          allResults.push(...data.results);
        }
      }

      const summary: NumberVerifySummary = {
        total: allResults.length,
        validCount: allResults.filter((r) => r.exists === true && !r.isDnc).length,
        invalidCount: allResults.filter((r) => r.exists === false).length,
        unknownCount: allResults.filter((r) => r.exists === null).length,
        dncCount: allResults.filter((r) => r.isDnc).length,
      };

      setVerifyResults(allResults);
      setVerifySummary(summary);
    } catch (err: any) {
      setVerifyError(err?.message || 'Failed to verify WhatsApp numbers.');
    } finally {
      setVerifyingNumbers(false);
    }
  };

  const handleFilterOutInvalidAndDnc = () => {
    if (!parseResult || verifyResults.length === 0) return;
    const recipientCol = parseResult.recipientColumn || 'phone';

    const badRawPhones = new Set(
      verifyResults
        .filter((r) => r.exists === false || r.isDnc)
        .map((r) => r.rawPhone)
    );

    if (badRawPhones.size === 0) return;

    const filteredRows = parseResult.rows.filter(
      (row) => !badRawPhones.has(String(row[recipientCol] || '').trim())
    );

    setParseResult({
      ...parseResult,
      rows: filteredRows,
      validRowsCount: filteredRows.length,
    });
    setVerifyResults((prev) => prev.filter((r) => r.exists !== false && !r.isDnc));
    setVerifySummary((prev) =>
      prev
        ? {
            ...prev,
            total: filteredRows.length,
            invalidCount: 0,
            dncCount: 0,
          }
        : null
    );
  };

  const activeRecipientsCount = parseResult?.validRowsCount || 0;
  const detectedHeadersCount = parseResult?.headers.length || 0;
  const badRowsCount = verifyResults.filter((r) => r.exists === false || r.isDnc).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Banner Stats Metric Cards using COLOR_SYSTEM.md tokens */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {/* Card 1: Recipients (Emerald Status Accent #10b981) */}
        <div className="p-4 rounded-2xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[11px] text-white/50 font-mono uppercase tracking-wider block">
              Recipients Detected
            </span>
            <span className="text-xl font-bold font-mono text-white mt-0.5 block">
              {activeRecipientsCount}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#10b981]/15 border border-[#10b981]/30 flex items-center justify-center text-[#10b981]">
            <Users className="w-5 h-5" />
          </div>
        </div>

        {/* Card 2: Mapped Variables (Brand Orange #f05a28) */}
        <div className="p-4 rounded-2xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[11px] text-white/50 font-mono uppercase tracking-wider block">
              Dynamic Variables
            </span>
            <span className="text-xl font-bold font-mono text-[#ff8c5a] mt-0.5 block">
              {detectedHeadersCount} Tags
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#f05a28]/15 border border-[#f05a28]/30 flex items-center justify-center text-[#ff8c5a]">
            <Code2 className="w-5 h-5" />
          </div>
        </div>

        {/* Card 3: Variations (Cyan Accent #06b6d4) */}
        <div className="p-4 rounded-2xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[11px] text-white/50 font-mono uppercase tracking-wider block">
              Message Variations
            </span>
            <span className="text-xl font-bold font-mono text-[#06b6d4] mt-0.5 block">
              {variations.length} Variation(s)
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#06b6d4]/15 border border-[#06b6d4]/30 flex items-center justify-center text-[#06b6d4]">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        {/* Card 4: Delay Setting (Brand Accent — cleanly rounded) */}
        <div className="p-4 rounded-2xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[11px] text-white/50 font-mono uppercase tracking-wider block">
              Pacing Delay
            </span>
            <span className="text-xl font-bold font-mono text-white mt-0.5 block">
              {formatCompactDelay(delaySettings)}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#f05a28]/15 border border-[#f05a28]/30 flex items-center justify-center text-[#ff8c5a]">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Step 1: CSV File Upload & Dynamic Variables */}
      <section id="step-csv-upload">
        <CsvUploader
          parseResult={parseResult}
          onCsvParsed={handleCsvParsed}
          onVariableClick={handleVariableClick}
          onSelectRecipientColumn={handleSelectRecipientColumn}
        />
      </section>

      {/* Step 2: Saved Templates & Compatibility Matching */}
      <section id="step-saved-templates">
        <SavedTemplatesSection
          csvHeaders={parseResult?.headers || []}
          onApplyTemplate={handleApplyTemplate}
          currentVariations={variations}
        />
      </section>

      {/* Step 3: Message Builder & Variations */}
      <section id="step-message-builder">
        <MessageBuilderSection
          parseResult={parseResult}
          variations={variations}
          onUpdateVariations={setVariations}
          insertedVariableSignal={insertedVarSignal}
        />
      </section>

      {/* Step 4: Delay Control, Session Picker, Country Code & Scheduler */}
      <section id="step-delay-control">
        <DelaySettingsSection
          delaySettings={delaySettings}
          onUpdateDelay={setDelaySettings}
          variations={variations}
          totalRecipients={activeRecipientsCount}
          sessions={sessions}
          sessionsLoading={sessionsLoading}
          onRefreshSessions={fetchSessions}
          selectedSessionId={selectedSessionId}
          onChangeSessionId={setSelectedSessionId}
          defaultCountryCode={defaultCountryCode}
          onChangeCountryCode={setDefaultCountryCode}
          scheduledAt={scheduledAt}
          onChangeScheduledAt={setScheduledAt}
        />
      </section>

      {/* Pre-Send WhatsApp Number Verification & DNC Check Bar */}
      <section className="glass-panel rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#06b6d4]/15 border border-[#06b6d4]/35 flex items-center justify-center text-[#06b6d4]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Pre-Send WhatsApp Number &amp; DNC Blacklist Validator
              </h3>
              <p className="text-xs text-white/50">
                Verify which CSV phone numbers are registered on WhatsApp and exclude opted-out DNC contacts before launching.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {badRowsCount > 0 && (
              <button
                type="button"
                onClick={handleFilterOutInvalidAndDnc}
                className="px-3.5 py-2 text-xs font-bold rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove {badRowsCount} Invalid / DNC Row(s)</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleVerifyNumbers}
              disabled={verifyingNumbers || activeRecipientsCount === 0}
              className="px-4 py-2.5 text-xs font-bold rounded-xl bg-[#06b6d4]/20 hover:bg-[#06b6d4]/30 border border-[#06b6d4]/45 text-cyan-200 transition-all flex items-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              {verifyingNumbers ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#06b6d4]" />
              )}
              <span>{verifyingNumbers ? 'Verifying Numbers...' : 'Verify WhatsApp Numbers'}</span>
            </button>
          </div>
        </div>

        {verifyError && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{verifyError}</span>
          </div>
        )}

        {verifySummary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-[#081419] border border-[#10b981]/30 flex items-center justify-between text-xs font-mono">
              <span className="text-white/60">Valid on WhatsApp</span>
              <span className="text-[#10b981] font-bold">{verifySummary.validCount}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#081419] border border-rose-500/30 flex items-center justify-between text-xs font-mono">
              <span className="text-white/60">Not Registered</span>
              <span className="text-rose-400 font-bold">{verifySummary.invalidCount}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#081419] border border-amber-500/30 flex items-center justify-between text-xs font-mono">
              <span className="text-white/60 flex items-center gap-1">
                <Ban className="w-3 h-3 text-amber-400" /> DNC Blocked
              </span>
              <span className="text-amber-300 font-bold">{verifySummary.dncCount}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#081419] border border-white/10 flex items-center justify-between text-xs font-mono">
              <span className="text-white/60">Unverified / Error</span>
              <span className="text-white/80 font-bold">{verifySummary.unknownCount}</span>
            </div>
          </div>
        )}
      </section>

      {/* Step 5: Deterministic Execution & Live Batch Monitor */}
      <section id="step-automation-monitor">
        <AutomationMonitorSection
          parseResult={parseResult}
          variations={variations}
          delaySettings={delaySettings}
          selectedSessionId={selectedSessionId}
          defaultCountryCode={defaultCountryCode}
          scheduledAt={scheduledAt}
        />
      </section>
    </div>
  );
}
