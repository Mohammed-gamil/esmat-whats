'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Layers,
  QrCode,
  Smartphone,
  Ban,
  Trash2,
  X,
  WifiOff,
} from 'lucide-react';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { OpenWaSessionCard } from './OpenWaSessionCard';
import { CreateSessionModal } from './CreateSessionModal';

interface DisconnectAlert {
  id: string;
  name: string;
  phone?: string | null;
  status: string;
  detectedAt: string;
}

interface DncEntry {
  id: string;
  phone: string;
  reason?: string;
  source?: string;
  createdAt?: string;
}

function isWorkingStatus(status?: string | null): boolean {
  const st = (status || '').toLowerCase();
  return st === 'ready' || st === 'working' || st === 'connected' || st === 'authenticated';
}

function isDroppedStatus(status?: string | null): boolean {
  const st = (status || '').toLowerCase();
  return st === 'disconnected' || st === 'action_required' || st === 'failed' || st === 'stopped';
}

export function OpenWaSessionsView() {
  const [sessions, setSessions] = useState<OpenWaSessionDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [gatewayReachable, setGatewayReachable] = useState<boolean | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isLivePolling, setIsLivePolling] = useState<boolean>(true);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);

  // Disconnect alert tracking
  const [disconnectAlerts, setDisconnectAlerts] = useState<DisconnectAlert[]>([]);
  const prevStatusMapRef = useRef<Record<string, string>>({});

  // DNC / Opt-Out Blacklist Drawer state
  const [showDncDrawer, setShowDncDrawer] = useState<boolean>(false);
  const [dncEntries, setDncEntries] = useState<DncEntry[]>([]);
  const [dncLoading, setDncLoading] = useState<boolean>(false);
  const [dncError, setDncError] = useState<string | null>(null);
  const [dncSearch, setDncSearch] = useState<string>('');
  const [newDncPhone, setNewDncPhone] = useState<string>('');
  const [newDncReason, setNewDncReason] = useState<string>('manual');
  const [dncActionLoading, setDncActionLoading] = useState<boolean>(false);

  const pollingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const notifyDisconnectDesktop = useCallback((session: OpenWaSessionDto) => {
    fetch('/api/electron/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'WhatsApp Session Disconnected',
        message: `Session "${session.name}" (${session.phone || session.id}) changed to ${session.status}. Please reconnect.`,
        type: 'warning',
      }),
    }).catch(() => {});
  }, []);

  const checkSessionDrops = useCallback(
    (nextSessions: OpenWaSessionDto[]) => {
      const prevMap = prevStatusMapRef.current;
      const nextMap: Record<string, string> = {};
      const newDrops: DisconnectAlert[] = [];
      const recoveredIds = new Set<string>();

      nextSessions.forEach((s) => {
        const prevStatus = prevMap[s.id];
        if (prevStatus && isWorkingStatus(prevStatus) && isDroppedStatus(s.status)) {
          newDrops.push({
            id: s.id,
            name: s.name,
            phone: s.phone,
            status: s.status,
            detectedAt: new Date().toLocaleTimeString(),
          });
          notifyDisconnectDesktop(s);
        } else if (isWorkingStatus(s.status)) {
          recoveredIds.add(s.id);
        }
        nextMap[s.id] = s.status;
      });

      prevStatusMapRef.current = nextMap;

      if (newDrops.length > 0 || recoveredIds.size > 0) {
        setDisconnectAlerts((prev) => {
          const remaining = prev.filter(
            (a) => !recoveredIds.has(a.id) && !newDrops.some((d) => d.id === a.id)
          );
          return [...newDrops, ...remaining];
        });
      }
    },
    [notifyDisconnectDesktop]
  );

  // Fetch all sessions seamlessly via authenticated server proxy endpoint with overlap & abort guard
  const fetchSessionsList = useCallback(
    async (isManual = false) => {
      if (!isManual && inFlightRef.current) {
        return;
      }

      if (isManual && abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightRef.current = true;

      if (isManual) {
        setLoading(true);
        setGlobalError(null);
      }

      try {
        const proxyRes = await fetch('/api/whatsapp/sessions-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'list' }),
          cache: 'no-store',
          signal: controller.signal,
        });

        const data = await proxyRes.json().catch(() => ({}));
        if (!proxyRes.ok || !data.success) {
          throw new Error(data.error || `Gateway proxy error (Status ${proxyRes.status})`);
        }

        const list: OpenWaSessionDto[] = Array.isArray(data.sessions) ? data.sessions : [];
        setSessions(list);
        setGlobalError(null);
        setGatewayReachable(true);
        checkSessionDrops(list);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setGatewayReachable(false);
        setGlobalError(
          err?.message ||
            'Unable to connect to WhatsApp Gateway server. Please ensure the gateway process is running.'
        );
      } finally {
        if (abortControllerRef.current === controller) {
          inFlightRef.current = false;
          setLoading(false);
        }
      }
    },
    [checkSessionDrops]
  );

  // Setup live polling every 3 seconds with cleanup abort
  useEffect(() => {
    fetchSessionsList(true);

    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);

    if (isLivePolling) {
      pollingTimerRef.current = setInterval(() => {
        fetchSessionsList(false);
      }, 3000);
    }

    return () => {
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [isLivePolling, fetchSessionsList]);

  // DNC Drawer helpers
  const loadDncList = useCallback(async () => {
    setDncLoading(true);
    setDncError(null);
    try {
      const res = await fetch('/api/whatsapp/dnc', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || `Failed to load DNC list (Status ${res.status})`);
      }
      const list = data.contacts || data.dnc || data.items || data.list || [];
      setDncEntries(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setDncError(err?.message || 'Failed to load DNC blacklist');
    } finally {
      setDncLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showDncDrawer) {
      loadDncList();
    }
  }, [showDncDrawer, loadDncList]);

  const handleAddDnc = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = newDncPhone.trim();
    if (!phone) return;
    setDncActionLoading(true);
    setDncError(null);
    try {
      const res = await fetch('/api/whatsapp/dnc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          reason: newDncReason.trim() || 'manual',
          source: 'manual',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to add number to DNC blacklist');
      }
      setNewDncPhone('');
      await loadDncList();
    } catch (err: any) {
      setDncError(err?.message || 'Failed to add DNC entry');
    } finally {
      setDncActionLoading(false);
    }
  };

  const handleRemoveDnc = async (entry: DncEntry) => {
    setDncActionLoading(true);
    setDncError(null);
    try {
      const res = await fetch(
        `/api/whatsapp/dnc?id=${encodeURIComponent(entry.id)}&phone=${encodeURIComponent(entry.phone)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: entry.id, phone: entry.phone }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to remove DNC entry');
      }
      setDncEntries((prev) => prev.filter((item) => item.id !== entry.id && item.phone !== entry.phone));
    } catch (err: any) {
      setDncError(err?.message || 'Failed to remove DNC entry');
    } finally {
      setDncActionLoading(false);
    }
  };

  // Metric Computations
  const totalSessions = sessions.length;
  const readyCount = sessions.filter((s) => isWorkingStatus(s.status)).length;
  const qrReadyCount = sessions.filter(
    (s) => (s.status || '').toLowerCase() === 'qr_ready'
  ).length;
  const issueCount = sessions.filter((s) => isDroppedStatus(s.status)).length;

  // Filtered Sessions List
  const filteredSessions = sessions.filter((s) => {
    const query = searchQuery.toLowerCase().trim();
    const matchQuery =
      !query ||
      s.name.toLowerCase().includes(query) ||
      s.id.toLowerCase().includes(query) ||
      (s.phone && s.phone.includes(query));

    const st = (s.status || '').toLowerCase();
    let matchFilter = true;
    if (filterStatus === 'ready') matchFilter = isWorkingStatus(st);
    if (filterStatus === 'qr_ready') matchFilter = st === 'qr_ready';
    if (filterStatus === 'issues') matchFilter = isDroppedStatus(st);

    return matchQuery && matchFilter;
  });

  const filteredDnc = dncEntries.filter((entry) => {
    const q = dncSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.phone.toLowerCase().includes(q) ||
      (entry.reason || '').toLowerCase().includes(q) ||
      (entry.source || '').toLowerCase().includes(q)
    );
  });

  // Accurate gateway status badge
  const gatewayBadge = globalError
    ? {
        label: 'Gateway Error / Offline',
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
      }
    : !isLivePolling
    ? {
        label: 'Polling Paused',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      }
    : gatewayReachable === null
    ? {
        label: 'Connecting...',
        className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
      }
    : {
        label: 'Gateway Connected (Live 3s)',
        className: 'bg-[#10b981]/15 text-[#10b981] border-[#10b981]/30',
      };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Seamless UX Top Header Bar */}
      <div className="glass-panel rounded-2xl p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-brand-gradient flex items-center justify-center text-white font-bold shadow-brand-glow">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2 flex-wrap">
              <span>WhatsApp Sessions Manager</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs border font-mono font-semibold ${gatewayBadge.className}`}
              >
                {gatewayBadge.label}
              </span>
            </h2>
            <p className="text-xs text-white/50">
              Manage WhatsApp sessions, scan QR codes, monitor connection drops, and manage opt-out DNC list
            </p>
          </div>
        </div>

        {/* Primary Actions & Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 text-xs font-bold rounded-xl bg-brand-gradient hover:opacity-90 text-white shadow-brand-glow transition-all flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Session</span>
          </button>

          <button
            onClick={() => setShowDncDrawer(true)}
            className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 transition-colors flex items-center gap-1.5 cursor-pointer"
            title="View & Manage Do-Not-Contact / Opt-Out Blacklist"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>DNC Blacklist</span>
          </button>

          <button
            onClick={() => setIsLivePolling(!isLivePolling)}
            className={`px-3 py-2.5 text-xs font-mono rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
              isLivePolling
                ? 'bg-[#10b981]/15 text-[#10b981] border-[#10b981]/30 font-semibold'
                : 'bg-[#0b141a] text-white/50 border-white/10'
            }`}
            title="Toggle automatic status polling every 3 seconds"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLivePolling ? 'animate-spin text-[#10b981]' : ''}`} />
            <span>Polling: {isLivePolling ? 'ON (3s)' : 'PAUSED'}</span>
          </button>

          <button
            onClick={() => fetchSessionsList(true)}
            disabled={loading}
            className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-[#0b141a] hover:bg-white/10 text-white/70 hover:text-white border border-white/10 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Disconnect Alert Banner (when a previously WORKING session drops) */}
      {disconnectAlerts.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/45 text-amber-100 space-y-2 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-xs text-amber-200">
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              <span>Session Disconnect Alert ({disconnectAlerts.length})</span>
            </div>
            <button
              onClick={() => setDisconnectAlerts([])}
              className="text-xs text-amber-300/80 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Dismiss</span>
            </button>
          </div>
          <div className="space-y-1 pl-6">
            {disconnectAlerts.map((alert) => (
              <p key={alert.id} className="text-xs text-amber-100/90 font-mono">
                • Session <strong>{alert.name}</strong> ({alert.phone || alert.id}) dropped to{' '}
                <span className="text-rose-300 font-bold uppercase">{alert.status}</span> at{' '}
                {alert.detectedAt}. Campaigns using this session will pause/fail until reconnected.
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Global Error Banner */}
      {globalError && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 space-y-1 shadow-lg">
          <div className="flex items-center gap-2 font-bold text-xs text-rose-100">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>WhatsApp Gateway Error:</span>
          </div>
          <p className="text-xs text-rose-200/90 pl-6 leading-relaxed font-mono">
            {globalError}
          </p>
        </div>
      )}

      {/* Safety Notice Box */}
      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1.5 shadow-md">
        <div className="flex items-center gap-2 font-bold text-amber-100">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Important WhatsApp Safety Notice:</span>
        </div>
        <p className="text-xs text-amber-200/90 leading-relaxed pl-6">
          This system operates WhatsApp companion sessions using an unofficial Web protocol. We strongly advise linking a{' '}
          <strong className="text-white underline font-semibold">dedicated or burner phone number</strong> rather than your primary personal account to protect your main account from automated ban algorithms.
        </p>
      </div>

      {/* Metrics Summary Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[10px] text-white/50 font-mono uppercase">Total Sessions</span>
            <span className="text-lg font-bold font-mono text-white block mt-0.5">{totalSessions}</span>
          </div>
          <Layers className="w-5 h-5 text-white/40" />
        </div>

        <div className="p-4 rounded-xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[10px] text-white/50 font-mono uppercase">Ready / Connected</span>
            <span className="text-lg font-bold font-mono text-[#10b981] block mt-0.5">{readyCount}</span>
          </div>
          <CheckCircle2 className="w-5 h-5 text-[#10b981]" />
        </div>

        <div className="p-4 rounded-xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[10px] text-white/50 font-mono uppercase">QR Ready</span>
            <span className="text-lg font-bold font-mono text-amber-400 block mt-0.5">{qrReadyCount}</span>
          </div>
          <QrCode className="w-5 h-5 text-amber-400" />
        </div>

        <div className="p-4 rounded-xl glass-panel flex items-center justify-between">
          <div>
            <span className="text-[10px] text-white/50 font-mono uppercase">Action / Issues</span>
            <span className="text-lg font-bold font-mono text-rose-400 block mt-0.5">{issueCount}</span>
          </div>
          <AlertCircle className="w-5 h-5 text-rose-400" />
        </div>
      </div>

      {/* Search & Filter Bar */}
      {sessions.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#111b21] p-3.5 rounded-xl border border-white/10">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-white/40 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sessions by name, UUID, or phone number..."
              className="w-full bg-[#0b141a] border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00a884]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-white/50 font-mono">Filter Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-[#0b141a] border border-white/10 text-white text-xs rounded-lg px-3 py-1.5 font-mono focus:outline-none focus:border-[#00a884]"
            >
              <option value="all">All Statuses ({totalSessions})</option>
              <option value="ready">Ready ({readyCount})</option>
              <option value="qr_ready">QR Ready ({qrReadyCount})</option>
              <option value="issues">Issues / Stopped ({issueCount})</option>
            </select>
          </div>
        </div>
      )}

      {/* Sessions Grid */}
      {loading && sessions.length === 0 ? (
        <div className="p-12 text-center glass-panel rounded-2xl space-y-3">
          <RefreshCw className="w-8 h-8 animate-spin text-[#25D366] mx-auto" />
          <p className="text-xs text-slate-300 font-mono">Connecting & loading WhatsApp sessions...</p>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="p-12 text-center glass-panel rounded-2xl space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#00a884]/15 border border-[#00a884]/30 flex items-center justify-center text-[#25D366] mx-auto">
            <Layers className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-base font-bold text-white">No WhatsApp Sessions Found</h3>
            <p className="text-xs text-white/50 leading-relaxed">
              {searchQuery || filterStatus !== 'all'
                ? 'No sessions match your search filters.'
                : 'No active WhatsApp sessions exist yet.'}
            </p>
          </div>

          <button
            onClick={() => setShowCreateModal(true)}
            className="px-5 py-2.5 text-xs font-bold rounded-xl bg-brand-gradient hover:opacity-90 text-white shadow-brand-glow transition-all inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Create Your First Session</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSessions.map((session) => (
            <OpenWaSessionCard
              key={session.id}
              session={session}
              baseUrl=""
              apiKey=""
              onRefresh={() => fetchSessionsList(true)}
              onActionError={(err) => setGlobalError(err)}
            />
          ))}
        </div>
      )}

      {/* Create Session Modal */}
      {showCreateModal && (
        <CreateSessionModal
          baseUrl=""
          apiKey=""
          onClose={() => setShowCreateModal(false)}
          onSessionCreated={() => fetchSessionsList(true)}
        />
      )}

      {/* DNC / Opt-Out Blacklist Drawer */}
      {showDncDrawer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#111b21] border-l border-white/15 h-full flex flex-col shadow-2xl">
            <div className="p-5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">DNC / Opt-Out Blacklist</h3>
                  <p className="text-[11px] text-white/50">
                    Contacts blocked from bulk campaigns & AI auto-replies
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDncDrawer(false)}
                className="p-1.5 rounded-lg bg-[#0b141a] hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-white/10 space-y-3 bg-[#0b141a]/60">
              <form onSubmit={handleAddDnc} className="space-y-2">
                <label className="text-[11px] font-semibold text-slate-200 block">
                  Add Number to Do-Not-Contact List:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newDncPhone}
                    onChange={(e) => setNewDncPhone(e.target.value)}
                    placeholder="e.g. +14155550199"
                    className="flex-1 bg-[#0b141a] border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#00a884]"
                  />
                  <select
                    value={newDncReason}
                    onChange={(e) => setNewDncReason(e.target.value)}
                    className="bg-[#0b141a] border border-white/10 rounded-lg px-2 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="manual">Manual</option>
                    <option value="opt_out">Opt-Out</option>
                    <option value="complaint">Complaint</option>
                  </select>
                  <button
                    type="submit"
                    disabled={dncActionLoading || !newDncPhone.trim()}
                    className="px-3 py-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Block
                  </button>
                </div>
              </form>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={dncSearch}
                  onChange={(e) => setDncSearch(e.target.value)}
                  placeholder="Filter blacklisted numbers..."
                  className="w-full bg-[#0b141a] border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#06b6d4]"
                />
              </div>

              {dncError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                  {dncError}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-thin">
              {dncLoading ? (
                <div className="p-8 text-center text-xs text-white/50 font-mono space-y-2">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[#25D366]" />
                  <div>Loading DNC blacklist...</div>
                </div>
              ) : filteredDnc.length === 0 ? (
                <div className="p-8 text-center text-xs text-white/40 font-mono">
                  {dncEntries.length === 0
                    ? 'No contacts are currently on the Do-Not-Contact blacklist.'
                    : 'No entries match your filter.'}
                </div>
              ) : (
                filteredDnc.map((entry) => (
                  <div
                    key={entry.id || entry.phone}
                    className="p-3 rounded-xl bg-[#0b141a] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-white truncate">
                        {entry.phone}
                      </div>
                      <div className="text-[10px] text-white/50 font-mono flex items-center gap-2 mt-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/25 uppercase">
                          {entry.reason || 'opt_out'}
                        </span>
                        {entry.source && <span>via {entry.source}</span>}
                      </div>
                    </div>
                    <button
                      onClick={() => handleRemoveDnc(entry)}
                      disabled={dncActionLoading}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/50 hover:text-rose-300 transition-colors cursor-pointer"
                      title="Remove from DNC blacklist"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-white/10 flex items-center justify-between text-xs text-white/50 font-mono">
              <span>{dncEntries.length} Total Blocked</span>
              <button
                onClick={loadDncList}
                disabled={dncLoading}
                className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${dncLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
