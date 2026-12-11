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
              <div className="w-10 h-10 rounded-xl bg-brand-gradient flex items-center justify-center text-white font-bold shadow-brand-glow ring-1 ring-[#25D366]/40 shrink-0">
                <MessageCircle className="w-5 h-5 text-white stroke-[2.25]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#e9edef] flex items-center gap-2 flex-wrap">
                  <span>WhatsApp Automation</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#00a884]/15 text-[#25D366] text-[11px] border border-[#00a884]/35 font-mono font-semibold">
                    v1.1
                  </span>
                  <LicenseBadge status={licenseStatus} onRefresh={refreshLicense} />
                </h1>
                <p className="text-[11px] text-[#8696a0] truncate">
                  Bulk Outreach, Live CRM Inbox, AI Auto-Reply &amp; Session Gateway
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
