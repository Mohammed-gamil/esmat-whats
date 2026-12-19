'use client';

import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Link,
  FolderPlus,
  RefreshCw,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { GroupNumbersExtractor } from '../GroupNumbersExtractor';
import { AutoGroupJoiner } from './AutoGroupJoiner';
import { BulkMemberAdder } from './BulkMemberAdder';
import { BulkGroupGenerator } from './BulkGroupGenerator';

interface GroupSuiteManagerProps {
  onImportToAutomation?: () => void;
}

export function GroupSuiteManager({ onImportToAutomation }: GroupSuiteManagerProps) {
  const [activeSubTab, setActiveSubTab] = useState<'extractor' | 'joiner' | 'adder' | 'generator'>('extractor');
  const [sessions, setSessions] = useState<OpenWaSessionDto[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [loadingSessions, setLoadingSessions] = useState<boolean>(true);

  // Fetch connected sessions
  const fetchSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await fetch('/api/whatsapp/sessions-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list' }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
        const readySession = data.sessions.find((s: OpenWaSessionDto) => {
          const st = (s.status || '').toLowerCase();
          return st === 'ready' || st === 'working' || st === 'connected' || st === 'authenticated';
        });
        if (readySession) {
          setSelectedSessionId(readySession.id);
        } else if (data.sessions.length > 0) {
          setSelectedSessionId(data.sessions[0].id);
        }
      }
    } catch (e) {
      // ignore
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Sub-Navigation Header Bar for the 4 Group Features */}
      <div className="wa-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[var(--quart-cta-bg)] text-[var(--quart-cta-ink)] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[var(--wa-ink)] flex items-center gap-2 flex-wrap">
                <span className="truncate">OpenWA WhatsApp Group Feature Suite</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--wa-panel-alt)] text-[var(--wa-ink)] text-[11px] border border-[var(--wa-border-strong)] font-mono font-semibold whitespace-nowrap shrink-0">
                  4-in-1 Toolkit
                </span>
              </h2>
              <p className="text-xs text-[var(--wa-ink-muted)] mt-0.5">
                Extract group members, auto-join invite links, bulk-add participants, and generate populated groups
              </p>
            </div>
          </div>

          {/* Active Session Picker */}
          <div className="flex items-center gap-2 bg-[var(--wa-input-bg)] border border-[var(--wa-border-strong)] px-3.5 py-1.5 rounded-full shrink-0 self-start sm:self-center">
            <span className="text-xs text-[var(--wa-ink-muted)] whitespace-nowrap">Session:</span>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              disabled={loadingSessions}
              className="bg-transparent text-[var(--wa-ink)] text-xs font-semibold max-w-[180px]"
            >
              {sessions.length === 0 && <option value="">No sessions</option>}
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Clean Single-Row / Grid Sub-Tab Switcher */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)]">
          {[
            { id: 'extractor' as const, label: '1. Group Extractor', icon: Users },
            { id: 'joiner' as const, label: '2. Auto Joiner', icon: Link },
            { id: 'adder' as const, label: '3. Member Adder', icon: UserPlus },
            { id: 'generator' as const, label: '4. Group Generator', icon: FolderPlus },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3 py-2 text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--quart-cta-bg)] text-[var(--quart-cta-ink)] font-semibold shadow-sm'
                    : 'text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)] hover:bg-[var(--wa-hover)] font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Render Active Sub-Feature */}
      {activeSubTab === 'extractor' && (
        <GroupNumbersExtractor onImportToAutomation={onImportToAutomation} />
      )}

      {activeSubTab === 'joiner' && (
        <div className="wa-card p-6 space-y-4">
          <div className="border-b border-[var(--wa-border)] pb-3">
            <h3 className="text-[18px] font-normal text-[var(--wa-ink)] flex items-center gap-2">
              <Link className="w-4 h-4 text-[#008069]" />
              <span>Auto Group Joiner</span>
            </h3>
            <p className="text-xs text-[var(--wa-ink-muted)] mt-0.5">
              Join multiple WhatsApp groups sequentially with randomized safety pacing from a list of invite codes or links.
            </p>
          </div>
          <AutoGroupJoiner sessions={sessions} selectedSessionId={selectedSessionId} />
        </div>
      )}

      {activeSubTab === 'adder' && (
        <div className="wa-card p-6 space-y-4">
          <div className="border-b border-[var(--wa-border)] pb-3">
            <h3 className="text-[18px] font-normal text-[var(--wa-ink)] flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#008069]" />
              <span>Bulk Member Adder</span>
            </h3>
            <p className="text-xs text-[var(--wa-ink-muted)] mt-0.5">
              Add participants from CSV/XLSX to an existing WhatsApp group in paced chunks with detailed failure reporting.
            </p>
          </div>
          <BulkMemberAdder sessions={sessions} selectedSessionId={selectedSessionId} />
        </div>
      )}

      {activeSubTab === 'generator' && (
        <div className="wa-card p-6 space-y-4">
          <div className="border-b border-[var(--wa-border)] pb-3">
            <h3 className="text-[18px] font-normal text-[var(--wa-ink)] flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#008069]" />
              <span>Bulk Group Generator</span>
            </h3>
            <p className="text-xs text-[var(--wa-ink-muted)] mt-0.5">
              Create a new WhatsApp group, populate members in paced chunks, set description, and fetch instant invite link.
            </p>
          </div>
          <BulkGroupGenerator sessions={sessions} selectedSessionId={selectedSessionId} />
        </div>
      )}
    </div>
  );
}
