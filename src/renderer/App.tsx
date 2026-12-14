'use client';

import React, { useState } from 'react';
import { CsvAutomationAgent } from '@/components/CsvAutomationAgent';
import { OpenWaSessionsView } from '@/components/OpenWaSessionsView';
import { GroupSuiteManager } from '@/components/groups/GroupSuiteManager';
import { AiAutoReplySettings } from '@/components/AiAutoReplySettings';
import { WhatsAppAgentTab } from '@/components/WhatsAppAgentTab';
import { LicenseGate } from '@/components/LicenseGate';
import { LicenseBadge } from '@/components/LicenseBadge';
import { MessageCircle, Layers, FileSpreadsheet, Users, Bot, Inbox } from 'lucide-react';

export default function Home() {
  const [activeTab, setActiveTab] = useState<
    'automation' | 'inbox' | 'ai-reply' | 'sessions' | 'groups'
  >('automation');

  const navItems: Array<{
    id: typeof activeTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'automation',
      label: 'Bulk Sender',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'inbox',
      label: 'Live Inbox',
      icon: <Inbox className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'ai-reply',
      label: 'AI Auto-Reply',
      icon: <Bot className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'groups',
      label: 'Groups',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'sessions',
      label: 'Sessions',
      icon: <Layers className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <LicenseGate>
      {(licenseStatus, refreshLicense) => (
        <main className="min-h-screen text-[#e9edef] p-3 md:p-6 space-y-5 max-w-7xl mx-auto">
          {/* Compact WhatsApp-themed Header */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 glass-panel rounded-2xl px-4 py-3.5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0b152b] flex items-center justify-center shadow-lg ring-1 ring-blue-500/40 shrink-0 overflow-hidden p-1">
                <img
                  src="/brand/quart-mascot-wave.png"
                  alt="quart-ai mascot"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#e9edef] flex items-center gap-2 flex-wrap">
                  <span>Whats-Flow</span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 text-[11px] border border-blue-500/35 font-semibold inline-flex items-center gap-1">
                    <img src="/brand/quart-icon.png" alt="quart-ai" className="w-3.5 h-3.5 rounded-sm" />
                    quart-ai
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#00a884]/15 text-[#25D366] text-[11px] border border-[#00a884]/35 font-mono font-semibold">
                    v1.1
                  </span>
                  <LicenseBadge status={licenseStatus} onRefresh={refreshLicense} />
                </h1>
                <p className="text-[11px] text-[#8696a0] truncate">
                  WhatsApp Automation, Live CRM Inbox &amp; AI Auto-Reply by quart-ai
                </p>
              </div>
            </div>

            {/* Single-row scannable Navigation Tabs */}
            <nav
              aria-label="Primary sections"
              role="tablist"
              className="flex items-center gap-1 p-1 rounded-xl bg-[#0b141a] border border-white/10 overflow-x-auto"
            >
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(item.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-brand-gradient text-white shadow-md font-bold'
                        : 'text-[#8696a0] hover:text-[#e9edef] hover:bg-[#202c33]/60'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </header>

          {/* Tab Content Rendering */}
          {activeTab === 'automation' ? (
            <CsvAutomationAgent />
          ) : activeTab === 'inbox' ? (
            <WhatsAppAgentTab />
          ) : activeTab === 'ai-reply' ? (
            <AiAutoReplySettings />
          ) : activeTab === 'groups' ? (
            <GroupSuiteManager onImportToAutomation={() => setActiveTab('automation')} />
          ) : (
            <OpenWaSessionsView />
          )}
        </main>
      )}
    </LicenseGate>
  );
}
