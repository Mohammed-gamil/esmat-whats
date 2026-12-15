'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Send,
  Inbox,
  Bot,
  Users,
  Smartphone,
  Sun,
  Moon,
  ShieldCheck,
  MessageCircle,
  BookUser,
} from 'lucide-react';
import { CsvAutomationAgent } from '@/components/CsvAutomationAgent';
import { MyLeadsPanel } from '@/components/MyLeadsPanel';
import { WhatsAppAgentTab } from '@/components/WhatsAppAgentTab';
import { AiAutoReplySettings } from '@/components/AiAutoReplySettings';
import { GroupSuiteManager } from '@/components/groups/GroupSuiteManager';
import { OpenWaSessionsView } from '@/components/OpenWaSessionsView';
import { LicenseGate, ClientLicenseStatus } from '@/components/LicenseGate';
import { LicenseBadge } from '@/components/LicenseBadge';
import { TermsModal } from '@/components/TermsModal';
import { UpdateBanner } from '@/components/UpdateBanner';
import { CsvParseResult } from '@/types/automation';

type WorkspaceTab = 'automation' | 'leads' | 'inbox' | 'ai-reply' | 'groups' | 'sessions';

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'automation',
    label: 'Bulk Sender',
    subtitle: 'Excel & CSV Personalized Campaigns',
    icon: Send,
  },
  {
    id: 'leads',
    label: 'My Leads',
    subtitle: 'Outreach Profiles, Follow-ups & DNC',
    icon: BookUser,
  },
  {
    id: 'inbox',
    label: 'Chats',
    subtitle: 'Live Inbox & Human Handover',
    icon: Inbox,
  },
  {
    id: 'ai-reply',
    label: 'AI Auto-Reply',
    subtitle: 'BYOK LLM Sales Assistant',
    icon: Bot,
  },
  {
    id: 'groups',
    label: 'Groups',
    subtitle: 'Group Extractor & Member Tools',
    icon: Users,
  },
  {
    id: 'sessions',
    label: 'Linked Devices',
    subtitle: 'WhatsApp Sessions & QR Pairing',
    icon: Smartphone,
  },
];

function WorkspaceShell({
  licStatus,
  refreshLic,
}: {
  licStatus: ClientLicenseStatus;
  refreshLic: () => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('automation');
  const [followUpDraft, setFollowUpDraft] = useState<CsvParseResult | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [termsOpen, setTermsOpen] = useState(false);
  const [gatewayHealth, setGatewayHealth] = useState<{
    status: 'connected' | 'reconnecting' | 'disconnected';
    connectedSessions: number;
    totalSessions: number;
    lastError?: string | null;
  }>({ status: 'reconnecting', connectedSessions: 0, totalSessions: 0 });

  useEffect(() => {
    try {
      const saved = localStorage.getItem('wa_ui_theme');
      const resolved = saved === 'dark' || saved === 'light' ? saved : licStatus.uiTheme || 'light';
      setTheme(resolved);
      if (resolved === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
    } catch { /* ignore */ }
  }, [licStatus.uiTheme]);

  useEffect(() => {
    void fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'app_launch' }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const pollHealth = async () => {
      try {
        const res = await fetch('/api/whatsapp/health', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!active || !data) return;
        if (data.status === 'connected' || data.status === 'reconnecting' || data.status === 'disconnected') {
          setGatewayHealth({
            status: data.status,
            connectedSessions: Number(data.connectedSessions || 0),
            totalSessions: Number(data.totalSessions || 0),
            lastError: data.lastError || null,
          });
        }
      } catch {
        if (active) {
          setGatewayHealth((prev) => ({ ...prev, status: 'disconnected' }));
        }
      }
    };
    void pollHealth();
    const timer = setInterval(() => void pollHealth(), 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const handleSelectTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    void fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'tab_visit', tab }),
    }).catch(() => {});
  }, []);

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('wa_ui_theme', next);
      if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
      else document.documentElement.removeAttribute('data-theme');
    } catch { /* ignore */ }
    await fetch('/api/license', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set-theme', theme: next }),
    }).catch(() => {});
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const dailySent = licStatus.usage?.dailySent ?? 0;
  const maxMsgs = licStatus.entitlements?.maxMessagesPerDay ?? licStatus.usage?.maxMessagesPerDay ?? 500;
  const maxSessions = licStatus.entitlements?.maxSessions ?? licStatus.usage?.maxSessions ?? 3;

  return (
    <div className="min-h-screen h-screen flex bg-[var(--wa-app-bg)] text-[var(--wa-ink)] overflow-hidden">
      {/* Authentic WhatsApp Desktop Left Vertical Icon Rail */}
      <aside className="w-16 shrink-0 bg-[var(--wa-panel)] border-r border-[var(--wa-border)] flex flex-col items-center justify-between py-4 select-none">
        <div className="flex flex-col items-center gap-2.5 w-full">
          {/* App Mark */}
          <div
            className="w-10 h-10 rounded-full bg-[#25D366] border border-[#111B21] text-[#111B21] flex items-center justify-center mb-2"
            title="WhatsApp AI Sales Agent"
          >
            <MessageCircle className="w-5 h-5 fill-[#111B21]" />
          </div>

          {/* Primary Navigation Icons */}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                title={`${item.label} — ${item.subtitle}`}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#E7FCE3] dark:bg-[#005C4B] border border-[#111B21] dark:border-[#00A884] text-[#111B21] dark:text-[#E9EDEF]'
                    : 'text-[var(--wa-ink-muted)] hover:bg-[var(--wa-hover)] hover:text-[var(--wa-ink)]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>

        {/* Bottom Utility Icons */}
        <div className="flex flex-col items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={() => void toggleTheme()}
            title={theme === 'dark' ? 'Switch to WhatsApp Light Mode' : 'Switch to WhatsApp Dark Mode'}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--wa-ink-muted)] hover:bg-[var(--wa-hover)] hover:text-[var(--wa-ink)] cursor-pointer transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            title="Terms & Privacy Policy"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--wa-ink-muted)] hover:bg-[var(--wa-hover)] hover:text-[var(--wa-ink)] cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-5 h-5" />
          </button>

          <LicenseBadge status={licStatus} onRefresh={refreshLic} compact />
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <UpdateBanner />

        {/* Slim WhatsApp Top Header Strip */}
        <header className="h-14 shrink-0 bg-[var(--wa-cream)] border-b border-[var(--wa-border)] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-[18px] font-normal tracking-tight text-[var(--wa-ink)] truncate">
              {currentNav.label}
            </h1>
            <span className="hidden sm:inline text-xs text-[var(--wa-ink-muted)] truncate">
              {currentNav.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('sessions')}
              title={
                gatewayHealth.status === 'connected'
                  ? `WhatsApp Server Connected (${gatewayHealth.connectedSessions}/${gatewayHealth.totalSessions} session(s) active)`
                  : gatewayHealth.status === 'reconnecting'
                  ? `WhatsApp Server Reconnecting... ${gatewayHealth.lastError ? `(${gatewayHealth.lastError})` : ''}`
                  : `WhatsApp Server Disconnected ${gatewayHealth.lastError ? `(${gatewayHealth.lastError})` : ''}`
              }
              className={`px-3 py-1 rounded-full text-xs font-medium border flex items-center gap-1.5 cursor-pointer transition-colors ${
                gatewayHealth.status === 'connected'
                  ? 'wa-alert-mint'
                  : gatewayHealth.status === 'reconnecting'
                  ? 'wa-alert-warn'
                  : 'bg-[#FEF2F2] text-[#991B1B] border-[#FCA5A5] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:border-[#991B1B]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  gatewayHealth.status === 'connected'
                    ? 'bg-[#25D366]'
                    : gatewayHealth.status === 'reconnecting'
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-[#DC2626]'
                }`}
              />
              <span>
                {gatewayHealth.status === 'connected'
                  ? 'Connected'
                  : gatewayHealth.status === 'reconnecting'
                  ? 'Reconnecting'
                  : 'Disconnected'}
              </span>
            </button>

            <div className="hidden md:flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] text-xs text-[var(--wa-ink-muted)]">
              <span>
                Daily Quota:{' '}
                <strong className="font-semibold text-[var(--wa-ink)]">
                  {dailySent}/{maxMsgs}
                </strong>
              </span>
              <span className="text-[var(--wa-border-strong)]">|</span>
              <span>
                Sessions:{' '}
                <strong className="font-semibold text-[var(--wa-ink)]">{maxSessions}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="px-3.5 py-1.5 rounded-full wa-pill-secondary text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#00A884]" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#54656F]" />
                  <span>Dark</span>
                </>
              )}
            </button>

            <LicenseBadge status={licStatus} onRefresh={refreshLic} />
          </div>
        </header>

        {/* Workspace Scroll Container */}
        <main className="flex-1 overflow-y-auto p-5 md:p-7 bg-[var(--wa-cream)]">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'automation' && (
              <CsvAutomationAgent
                initialFollowUpDraft={followUpDraft}
                onClearFollowUpDraft={() => setFollowUpDraft(null)}
              />
            )}
            {activeTab === 'leads' && (
              <MyLeadsPanel
                onCreateFollowUpCampaign={(draft) => {
                  setFollowUpDraft(draft);
                  handleSelectTab('automation');
                }}
              />
            )}
            {activeTab === 'inbox' && <WhatsAppAgentTab />}
            {activeTab === 'ai-reply' && <AiAutoReplySettings />}
            {activeTab === 'groups' && (
              <GroupSuiteManager onImportToAutomation={() => handleSelectTab('automation')} />
            )}
            {activeTab === 'sessions' && <OpenWaSessionsView />}
          </div>
        </main>
      </div>

      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />
    </div>
  );
}

export default function HomePage() {
  return (
    <LicenseGate>
      {(licStatus, refreshLic) => (
        <WorkspaceShell licStatus={licStatus} refreshLic={refreshLic} />
      )}
    </LicenseGate>
  );
}
