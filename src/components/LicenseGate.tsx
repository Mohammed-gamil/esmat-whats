'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Server,
  ChevronDown,
  Lock,
} from 'lucide-react';

export interface ClientLicenseStatus {
  valid: boolean;
  code: string;
  error?: string;
  hwid: string;
  plan?: string;
  customerName?: string;
  expiresAt?: string;
  daysRemaining?: number;
  licenseKeyMasked?: string;
  serverUrl?: string;
}

interface LicenseGateProps {
  children: (status: ClientLicenseStatus, refresh: () => Promise<void>) => React.ReactNode;
}

export function LicenseGate({ children }: LicenseGateProps) {
  const [status, setStatus] = useState<ClientLicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [licenseKey, setLicenseKey] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/license', { cache: 'no-store' });
      const data = await res.json();
      setStatus(data);
      if (data.serverUrl && !serverUrl) {
        setServerUrl(data.serverUrl);
      }
    } catch {
      setStatus({
        valid: false,
        code: 'CONNECTION_ERROR',
        error: 'Unable to reach local license service.',
        hwid: 'UNKNOWN',
      });
    } finally {
      setLoading(false);
    }
  }, [serverUrl]);

  useEffect(() => {
    void fetchStatus();
    const api = (window as any)?.electronAPI?.license;
    if (api?.onStatusChanged) {
      return api.onStatusChanged(() => {
        void fetchStatus();
      });
    }
  }, [fetchStatus]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim()) return;
    setActivating(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'activate',
          licenseKey: licenseKey.trim(),
          serverUrl: serverUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      setStatus(data);
      if (!data.valid) {
        setErrorMsg(data.error || 'Activation failed.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to activate license.');
    } finally {
      setActivating(false);
    }
  };

  const copyHwid = async () => {
    if (!status?.hwid) return;
    await navigator.clipboard?.writeText(status.hwid).catch(() => {});
    setCopiedHwid(true);
    setTimeout(() => setCopiedHwid(false), 2000);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0b141a] text-white gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#00a884]" />
        <p className="text-xs text-white/60 tracking-wide">Verifying machine license...</p>
      </div>
    );
  }

  if (status?.valid) {
    return <>{children(status, fetchStatus)}</>;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0b141a] text-white p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-6 md:p-8 border border-white/15 shadow-2xl space-y-6">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[#0b152b] flex items-center justify-center shadow-lg ring-1 ring-blue-500/40 shrink-0 p-1 overflow-hidden">
            <img
              src="/brand/quart-mascot-wave.png"
              alt="quart-ai mascot"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-white">Whats-Flow Activation</h1>
              <span className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[10px] font-semibold border border-blue-500/30">
                quart-ai
              </span>
            </div>
            <p className="text-xs text-white/60">
              Hardware-locked monthly subscription • Ed25519 verified
            </p>
          </div>
        </div>

        {(errorMsg || (status?.code && status.code !== 'UNACTIVATED' && status.error)) && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-red-300">{status?.code || 'ERROR'}</div>
              <div className="mt-0.5 text-red-200/80">{errorMsg || status?.error}</div>
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-[#0b141a] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">
              This PC Hardware ID (HWID)
            </span>
            <button
              type="button"
              onClick={copyHwid}
              className="text-[11px] text-[#25D366] hover:text-white flex items-center gap-1 cursor-pointer"
            >
              {copiedHwid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedHwid ? 'Copied' : 'Copy HWID'}</span>
            </button>
          </div>
          <div className="font-mono text-xs text-emerald-300 select-all break-all">
            {status?.hwid || 'Detecting...'}
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-white/75 mb-1.5">
              Monthly License Key
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                placeholder="WA-XXXX-XXXX-XXXX-XXXX"
                className="w-full bg-[#0b141a] border border-white/15 rounded-xl pl-9 pr-3 py-2.5 text-sm font-mono text-white placeholder:text-white/30 focus:outline-none focus:border-[#00a884]"
                autoFocus
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-[11px] text-white/50 hover:text-white/80 flex items-center gap-1 cursor-pointer"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
              <span>License Server Settings</span>
            </button>
            {showAdvanced && (
              <div className="mt-2">
                <div className="relative">
                  <Server className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="https://license.yourdomain.com"
                    className="w-full bg-[#0b141a] border border-white/15 rounded-xl pl-8 pr-3 py-2 text-xs font-mono text-white/90 focus:outline-none focus:border-[#00a884]"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={activating || !licenseKey.trim()}
            className="w-full py-2.5 px-4 rounded-xl bg-brand-gradient text-white text-sm font-bold shadow-brand-glow hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {activating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Activating...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Activate License</span>
              </>
            )}
          </button>
        </form>

        <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px] text-white/45">
          <span>24h signed offline lease • Auto-renews online</span>
          <button
            type="button"
            onClick={() => void fetchStatus()}
            className="flex items-center gap-1 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Re-check</span>
          </button>
        </div>
      </div>
    </div>
  );
}
