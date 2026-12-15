'use client';

import React, { useState } from 'react';
import { X, ShieldCheck, FileText, Lock, Check } from 'lucide-react';
import {
  TERMS_VERSION,
  TERMS_EFFECTIVE_DATE,
  TERMS_OF_SERVICE_SECTIONS,
  PRIVACY_POLICY_SECTIONS,
} from '@/lib/terms';

interface TermsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'terms' | 'privacy';
  onAccept?: () => Promise<void> | void;
  acceptLabel?: string;
}

export function TermsModal({
  open,
  onClose,
  initialTab = 'terms',
  onAccept,
  acceptLabel = 'Accept Terms & Continue',
}: TermsModalProps) {
  const [tab, setTab] = useState<'terms' | 'privacy'>(initialTab);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const sections = tab === 'terms' ? TERMS_OF_SERVICE_SECTIONS : PRIVACY_POLICY_SECTIONS;

  const handleAccept = async () => {
    if (!onAccept) return;
    setBusy(true);
    try {
      await onAccept();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] rounded-[24px] overflow-hidden shadow-xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 bg-[var(--wa-panel-alt)] border-b border-[var(--wa-border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--wa-ink)]">
                Terms &amp; Privacy Policy
              </h2>
              <p className="text-[11px] text-[var(--wa-ink-muted)]">
                Version {TERMS_VERSION} • Effective {TERMS_EFFECTIVE_DATE}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--wa-active)] text-[var(--wa-ink-muted)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 pb-2 border-b border-[var(--wa-border)] flex gap-2 bg-[var(--wa-panel)]">
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'terms'
                ? 'bg-[#D9FDD3] text-[#111B21] border border-[#25D366]'
                : 'bg-[var(--wa-panel-alt)] text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Terms of Service
          </button>
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'privacy'
                ? 'bg-[#D9FDD3] text-[#111B21] border border-[#25D366]'
                : 'bg-[var(--wa-panel-alt)] text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)]'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Privacy &amp; Zero-PII Telemetry
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-sm text-[var(--wa-ink)]">
          {sections.map((sec) => (
            <div
              key={sec.title}
              className="p-4 rounded-xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border)] space-y-1.5"
            >
              <h3 className="text-xs font-bold text-[var(--wa-ink)]">{sec.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--wa-ink-muted)]">{sec.body}</p>
            </div>
          ))}
        </div>

        <div className="px-6 py-4 bg-[var(--wa-panel-alt)] border-t border-[var(--wa-border)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-xs font-semibold border border-[var(--wa-border-strong)] bg-[var(--wa-panel)] text-[var(--wa-ink)] hover:bg-[var(--wa-hover)] cursor-pointer"
          >
            Close
          </button>
          {onAccept && (
            <button
              type="button"
              disabled={busy}
              onClick={handleAccept}
              className="px-5 py-2 rounded-full text-xs font-semibold bg-[#25D366] hover:bg-[#1EBE5D] text-[#111B21] border border-[#111B21] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : acceptLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
