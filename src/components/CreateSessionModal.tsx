'use client';

import React, { useState } from 'react';
import {
  Plus,
  X,
  ShieldAlert,
  AlertCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { OpenWaClient } from '@/lib/openwa-client';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { ModalDialog } from './ui/ModalDialog';

interface CreateSessionModalProps {
  baseUrl: string;
  apiKey: string;
  onClose: () => void;
  onSessionCreated: (session: OpenWaSessionDto) => void;
}

export function CreateSessionModal({
  baseUrl,
  apiKey,
  onClose,
  onSessionCreated,
}: CreateSessionModalProps) {
  const [sessionNameInput, setSessionNameInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const client = new OpenWaClient(baseUrl, apiKey);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sessionNameInput.trim();

    // Client-side validation matching NestJS CreateSessionDto
    if (!cleanName || cleanName.length < 3 || cleanName.length > 50) {
      setErrorMessage('Session name must be between 3 and 50 characters in length.');
      return;
    }

    if (!/^[a-zA-Z0-9-]+$/.test(cleanName)) {
      setErrorMessage('Session name can only contain letters, numbers, and hyphens (e.g. sales-bot-1).');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      // POST /api/sessions with strict { name: string } payload
      const created = await client.createSession(cleanName);
      onSessionCreated(created);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to create session on OpenWA gateway.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalDialog open onClose={onClose} labelledBy="create-session-modal-title">
      <div className="wa-card w-[92vw] max-w-md p-7 space-y-5 relative overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--wa-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#E7FCE3] dark:bg-[#005C4B] border border-[var(--wa-border-ink)] flex items-center justify-center text-[var(--wa-ink)]">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 id="create-session-modal-title" className="text-[18px] font-normal text-[var(--wa-ink)]">
                Create WhatsApp session
              </h3>
              <p className="text-xs text-[var(--wa-ink-muted)]">Register a new WhatsApp Gateway instance</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-full bg-[var(--wa-panel-alt)] hover:bg-[var(--wa-active)] text-[var(--wa-ink-muted)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Safety Note Warning Callout Box */}
        <div className="p-4 rounded-2xl wa-alert-warn text-xs space-y-1">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>WhatsApp Safety Notice</span>
          </div>
          <p className="text-xs leading-relaxed pl-6">
            We recommend linking a{' '}
            <strong className="underline">dedicated phone number</strong> rather than your primary personal account.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="session-name-input" className="text-xs font-semibold text-[var(--wa-ink)] block mb-1.5">
              Session name (letters, numbers &amp; hyphens)
            </label>
            <input
              id="session-name-input"
              type="text"
              autoFocus
              value={sessionNameInput}
              onChange={(e) => setSessionNameInput(e.target.value)}
              placeholder="e.g., sales-agent-1"
              maxLength={50}
              className="w-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] rounded-xl p-3 text-xs text-[var(--wa-ink)] font-mono focus:outline-none focus:border-[#008069]"
            />
            <span className="text-[11px] text-[var(--wa-ink-muted)] mt-1 block">
              3 to 50 characters. Used as unique identifier on the gateway.
            </span>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 rounded-xl wa-alert-error text-xs flex items-center gap-2" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--wa-border)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs wa-pill-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !sessionNameInput.trim()}
              className="px-5 py-2 text-xs wa-pill-primary disabled:opacity-40 flex items-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Create session</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
}
