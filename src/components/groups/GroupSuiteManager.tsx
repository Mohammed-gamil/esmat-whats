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
      <div className="glass-panel rounded-2xl p-4 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brand-gradient flex items-center justify-center text-white font-bold shadow-brand-glow">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <span>OpenWA WhatsApp Group Feature Suite</span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs border border-emerald-500/30 font-mono font-semibold">
                4-in-1 Toolkit
              </span>
            </h2>
            <p className="text-xs text-white/50">
              Extract group members, auto-join invite links, bulk-add participants, and generate populated groups
            </p>
          </div>
        </div>

        {/* Global Active Session Selector & Sub-Tab Switcher */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Active Session Picker */}
          <div className="flex items-center gap-2 bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] px-3.5 py-1.5 rounded-full">
            <span className="text-xs text-[var(--wa-ink-muted)]">Session:</span>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              disabled={loadingSessions}
              className="bg-transparent text-[var(--wa-ink)] text-xs font-semibold focus:outline-none"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>

          {/* Sub-Tab Selector Buttons */}
          <div className="flex items-center gap-1.5 p-1 rounded-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] flex-wrap">
            <button
              onClick={() => setActiveSubTab('extractor')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'extractor'
                  ? 'bg-[#25D366] text-[#111B21] border border-[#111B21] font-semibold'
                  : 'text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>1. Group Extractor</span>
            </button>

            <button
              onClick={() => setActiveSubTab('joiner')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'joiner'
                  ? 'bg-[#25D366] text-[#111B21] border border-[#111B21] font-semibold'
                  : 'text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
              }`}
            >
              <Link className="w-3.5 h-3.5" />
              <span>2. Auto Joiner</span>
            </button>

            <button
              onClick={() => setActiveSubTab('adder')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'adder'
                  ? 'bg-[#25D366] text-[#111B21] border border-[#111B21] font-semibold'
                  : 'text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>3. Member Adder</span>
            </button>

            <button
              onClick={() => setActiveSubTab('generator')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === 'generator'
                  ? 'bg-[#25D366] text-[#111B21] border border-[#111B21] font-semibold'
                  : 'text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>4. Group Generator</span>
            </button>
          </div>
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
