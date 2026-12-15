'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode as QrIcon,
  Phone,
  RefreshCw,
  X,
  AlertCircle,
  Copy,
  Check,
  ChevronRight,
  Lock,
} from 'lucide-react';
import { OpenWaSessionDto } from '@/types/openwa-session';
import { OpenWaClient } from '@/lib/openwa-client';
import { ModalDialog } from './ui/ModalDialog';

interface OpenWaQrPairingModalProps {
  session: OpenWaSessionDto;
  baseUrl: string;
  apiKey: string;
  onClose: () => void;
  onSessionUpdated?: () => void;
}

export function OpenWaQrPairingModal({
  session,
  baseUrl,
  apiKey,
  onClose,
  onSessionUpdated,
}: OpenWaQrPairingModalProps) {
  const [activeTab, setActiveTab] = useState<'qr' | 'pairing'>('qr');

  const [qrCodeData, setQrCodeData] = useState<string | null>(null);
  const [loadingQr, setLoadingQr] = useState<boolean>(true);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrRefreshSeconds, setQrRefreshSeconds] = useState<number>(20);

  const [phoneNumberInput, setPhoneNumberInput] = useState<string>('');
  const [pairingCodeResult, setPairingCodeResult] = useState<string | null>(null);
  const [pairingLoading, setPairingLoading] = useState<boolean>(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const qrIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const client = new OpenWaClient(baseUrl, apiKey);

  const fetchQr = async () => {
    setLoadingQr(true);
    setQrError(null);
    try {
      const res = await client.fetchQrCode(session.id);
      if (res && res.qrCode) {
        setQrCodeData(res.qrCode);
      } else {
        setQrError('QR code string not ready yet. Retrying...');
      }
    } catch (err: any) {
      setQrError(err.message || 'Failed to load QR code. Session might be authenticating.');
    } finally {
      setLoadingQr(false);
      setQrRefreshSeconds(20);
    }
  };

  useEffect(() => {
    fetchQr();

    qrIntervalRef.current = setInterval(() => {
      fetchQr();
    }, 20000);

    timerRef.current = setInterval(() => {
      setQrRefreshSeconds((prev) => (prev > 1 ? prev - 1 : 20));
    }, 1000);

    return () => {
      if (qrIntervalRef.current) clearInterval(qrIntervalRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [session.id]);

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneNumberInput.replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 6 || cleanPhone.length > 15) {
      setPairingError(
        'Phone number must contain 6 to 15 digits in international format (e.g. 201012345678 or 14155550123).'
      );
      return;
    }

    setPairingLoading(true);
    setPairingError(null);
    setPairingCodeResult(null);

    try {
      const res = await client.requestPairingCode(session.id, cleanPhone);
      if (res && res.pairingCode) {
        setPairingCodeResult(res.pairingCode);
        if (onSessionUpdated) onSessionUpdated();
      } else {
        setPairingError('Gateway returned empty pairing code.');
      }
    } catch (err: any) {
      setPairingError(err.message || 'Failed to request pairing code.');
    } finally {
      setPairingLoading(false);
    }
  };

  const handleCopyPairingCode = () => {
    if (!pairingCodeResult) return;
    navigator.clipboard.writeText(pairingCodeResult);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <ModalDialog open onClose={onClose} labelledBy="qr-pairing-modal-title">
      <div className="bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] rounded-[24px] w-[94vw] max-w-[740px] p-7 md:p-9 space-y-6 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-5 right-5 p-2 rounded-full bg-[var(--wa-panel-alt)] hover:bg-[var(--wa-active)] text-[var(--wa-ink-muted)] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {activeTab === 'qr' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            {/* Left Side matching WhatsApp Web Screenshot */}
            <div className="md:col-span-7 space-y-6">
              <div>
                <h3 id="qr-pairing-modal-title" className="text-[26px] font-normal text-[var(--wa-ink)]">
                  Scan to log in
                </h3>
                <p className="text-xs text-[var(--wa-ink-muted)] mt-1 font-mono">
                  Session: <span className="font-semibold text-[#008069]">{session.name}</span>
                </p>
              </div>

              <ol className="relative space-y-5 text-sm text-[var(--wa-ink)] pl-1">
                <div className="absolute left-[13px] top-4 bottom-4 w-[1px] bg-[var(--wa-border-strong)]" />
                <li className="relative flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] text-xs font-semibold flex items-center justify-center shrink-0 z-10">
                    1
                  </span>
                  <span className="pt-0.5">Open WhatsApp on your phone</span>
                </li>
                <li className="relative flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] text-xs font-semibold flex items-center justify-center shrink-0 z-10">
                    2
                  </span>
                  <span className="pt-0.5">
                    Tap <strong>Menu</strong> or <strong>Settings</strong> and select{' '}
                    <strong>Linked Devices</strong>
                  </span>
                </li>
                <li className="relative flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] text-xs font-semibold flex items-center justify-center shrink-0 z-10">
                    3
                  </span>
                  <span className="pt-0.5">
                    Tap <strong>Link a device</strong> and point your phone at this QR code
                  </span>
                </li>
              </ol>

              <div className="pt-2 flex items-center justify-between text-xs">
                <span className="text-[var(--wa-ink-muted)] flex items-center gap-1.5">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingQr ? 'animate-spin text-[#008069]' : ''}`} />
                  Refreshes in {qrRefreshSeconds}s
                </span>
                <button
                  type="button"
                  onClick={fetchQr}
                  disabled={loadingQr}
                  className="text-[#008069] font-semibold hover:underline cursor-pointer"
                >
                  Refresh QR
                </button>
              </div>
            </div>

            {/* Right Side: Clean Crisp QR Card */}
            <div className="md:col-span-5 flex flex-col items-center space-y-4">
              <div className="w-60 h-60 bg-white rounded-2xl p-3 border border-[var(--wa-border-strong)] flex items-center justify-center overflow-hidden">
                {loadingQr && !qrCodeData ? (
                  <div className="flex flex-col items-center justify-center text-[#54656F] space-y-2.5">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#008069]" />
                    <span className="text-xs font-medium">Loading QR code...</span>
                  </div>
                ) : qrError && !qrCodeData ? (
                  <div className="p-3 text-center text-xs text-[#EA0038] space-y-2.5">
                    <AlertCircle className="w-7 h-7 mx-auto" />
                    <span className="block">{qrError}</span>
                    <button
                      type="button"
                      onClick={fetchQr}
                      className="px-4 py-1.5 bg-[#25D366] text-[#111B21] rounded-full font-semibold text-xs border border-[#111B21] cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : qrCodeData ? (
                  <img
                    src={qrCodeData}
                    alt="WhatsApp Gateway QR Code"
                    className="w-full h-full object-contain block rounded-lg"
                  />
                ) : (
                  <span className="text-xs text-[#54656F]">QR Code Unavailable</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('pairing')}
                className="text-sm font-medium text-[#008069] hover:underline flex items-center gap-1 cursor-pointer"
              >
                Log in with phone number <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 max-w-md mx-auto py-2">
            <div>
              <h3 id="qr-pairing-modal-title" className="text-[24px] font-normal text-[var(--wa-ink)]">
                Enter phone number
              </h3>
              <p className="text-xs text-[var(--wa-ink-muted)] mt-1">
                Select country code and enter your WhatsApp phone number (digits only, no +).
              </p>
            </div>

            <form onSubmit={handleRequestPairingCode} className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Phone className="w-4 h-4 text-[var(--wa-ink-muted)] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={phoneNumberInput}
                    onChange={(e) => setPhoneNumberInput(e.target.value)}
                    placeholder="e.g. 201012345678"
                    className="w-full bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] rounded-xl pl-10 pr-3 py-2.5 text-sm text-[var(--wa-ink)] font-mono focus:outline-none focus:border-[#008069]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pairingLoading || !phoneNumberInput.trim()}
                  className="px-5 py-2.5 text-xs font-semibold rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-[#111B21] border border-[#111B21] disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {pairingLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Next'}
                </button>
              </div>
            </form>

            {pairingError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-[#EA0038] dark:text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pairingError}</span>
              </div>
            )}

            {pairingCodeResult && (
              <div className="p-4 rounded-2xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] text-center space-y-2.5">
                <span className="text-[11px] text-[var(--wa-ink-muted)] font-semibold uppercase block">
                  Enter code on phone:
                </span>
                <div className="flex items-center justify-center gap-2.5">
                  <span className="text-2xl font-bold font-mono tracking-widest text-[#111B21] dark:text-[#E9EDEF] bg-[var(--wa-panel)] px-4 py-2 rounded-xl border border-[var(--wa-border-ink)]">
                    {pairingCodeResult.slice(0, 4)} - {pairingCodeResult.slice(4)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPairingCode}
                    className="p-2.5 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-strong)] hover:bg-[var(--wa-active)] text-[var(--wa-ink)] cursor-pointer"
                    title="Copy code"
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-[#008069]" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--wa-ink-muted)]">
                  WhatsApp &gt; Linked Devices &gt; Link a Device &gt; Link with phone number instead.
                </p>
              </div>
            )}

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('qr')}
                className="text-xs font-medium text-[#008069] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <QrIcon className="w-3.5 h-3.5" />
                Log in with QR code instead
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--wa-border)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--wa-ink-muted)]">
          <Lock className="w-3 h-3" />
          <span>Status updates automatically from qr_ready to ready once scanned.</span>
        </div>
      </div>
    </ModalDialog>
  );
}
