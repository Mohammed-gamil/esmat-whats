'use client';

import React, { useState } from 'react';
import { ShieldCheck, RefreshCw, LogOut, X, Copy, Check, Cpu } from 'lucide-react';
import type { ClientLicenseStatus } from './LicenseGate';

interface LicenseBadgeProps {
  status: ClientLicenseStatus;
  onRefresh: () => Promise<void>;
}

export function LicenseBadge({ status, onRefresh }: LicenseBadgeProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const days = status.daysRemaining ?? 0;
  const isExpiringSoon = days <= 5;

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh' }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (!confirm('Deactivate this PC so you can transfer your license to another machine?')) return;
    setBusy(true);
    try {
      await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'deactivate' }),
      });
      setOpen(false);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const copyHwid = async () => {
    await navigator.clipboard?.writeText(status.hwid).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
          isExpiringSoon
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:bg-amber-500/25'
            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
        }`}
        title="View license details"
      >
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>
          {status.plan || 'Pro'} • {days}d left
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-panel rounded-2xl p-6 border border-white/15 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white">Active Subscription</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs bg-[#081419] border border-white/10 rounded-xl p-4">
              <div className="flex justify-between">
                <span className="text-white/50">Customer</span>
                <span className="font-semibold text-white">{status.customerName || 'Licensed User'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Plan</span>
                <span className="font-mono text-[#ff8c5a]">{status.plan || 'pro-monthly'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">License Key</span>
                <span className="font-mono text-white/90">{status.licenseKeyMasked || 'Active'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Expires</span>
                <span className="text-white/90">
                  {status.expiresAt ? new Date(status.expiresAt).toLocaleDateString() : '-'} ({days} days left)
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="text-white/50 flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" /> HWID
                </span>
                <button
                  type="button"
                  onClick={copyHwid}
                  className="font-mono text-[11px] text-emerald-300 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <span>{status.hwid}</span>
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={busy}
                className="flex-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>Verify & Sync</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeactivate()}
                disabled={busy}
                className="py-2 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-300 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Transfer PC</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
