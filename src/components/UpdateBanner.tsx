'use client';

import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, AlertTriangle, X, ExternalLink, CheckCircle2 } from 'lucide-react';

interface UpdateInfo {
  currentVersion?: string;
  latestVersion?: string;
  minRequiredVersion?: string;
  updateAvailable?: boolean;
  forceUpdate?: boolean;
  downloadUrl?: string;
  releaseNotes?: string;
}

export function UpdateBanner() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [status, setStatus] = useState<string>('idle');
  const [percent, setPercent] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [dismissed, setDismissed] = useState<boolean>(false);

  const hasDesktopUpdater =
    typeof window !== 'undefined' && Boolean((window as any)?.electronAPI?.downloadUpdate);

  useEffect(() => {
    fetch('/api/updates', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success) {
          setInfo(d);
          if (d.updateAvailable || d.forceUpdate) {
            setStatus('available');
          }
        }
      })
      .catch(() => {});

    const onUpdateStatus = (window as any)?.electronAPI?.onUpdateStatus;
    if (typeof onUpdateStatus === 'function') {
      return onUpdateStatus((evt: any) => {
        if (!evt?.status) return;
        setStatus(evt.status);
        if (typeof evt.percent === 'number') setPercent(evt.percent);
        if (evt.error) setErrorMsg(String(evt.error));
        if (evt.version) {
          setInfo((prev) => ({
            ...prev,
            currentVersion: evt.currentVersion || prev?.currentVersion,
            latestVersion: evt.version || prev?.latestVersion,
            minRequiredVersion: evt.minRequiredVersion || prev?.minRequiredVersion,
            updateAvailable: evt.status === 'available' || evt.status === 'downloading' || evt.status === 'downloaded' ? true : prev?.updateAvailable,
            forceUpdate: evt.forceUpdate ?? prev?.forceUpdate,
            downloadUrl: evt.downloadUrl || prev?.downloadUrl,
            releaseNotes: evt.releaseNotes || prev?.releaseNotes,
          }));
        }
      });
    }
  }, []);

  const handleDownload = () => {
    setErrorMsg('');
    if (hasDesktopUpdater) {
      (window as any).electronAPI.downloadUpdate();
    } else if (info?.downloadUrl) {
      window.open(info.downloadUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleInstall = () => {
    if ((window as any)?.electronAPI?.installUpdate) {
      (window as any).electronAPI.installUpdate();
    }
  };

  const isForce = Boolean(info?.forceUpdate);
  const showBanner = isForce || ((info?.updateAvailable || status === 'downloading' || status === 'downloaded') && !dismissed);

  if (!showBanner || !info) return null;

  if (isForce) {
    return (
      <div className="fixed inset-0 z-[60] bg-[var(--wa-cream)] flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-[var(--wa-panel)] border border-[var(--wa-border-ink)] rounded-[24px] p-8 space-y-5 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--wa-ink)]">
                Required Update ({info.latestVersion})
              </h2>
              <p className="text-xs text-[var(--wa-ink-muted)]">
                Your version ({info.currentVersion}) is below the minimum required ({info.minRequiredVersion}).
              </p>
            </div>
          </div>

          {info.releaseNotes && (
            <div className="p-4 rounded-xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border)] text-xs text-[var(--wa-ink)] whitespace-pre-wrap">
              {info.releaseNotes}
            </div>
          )}

          {status === 'downloading' && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-[var(--wa-ink-muted)]">
                <span>Downloading installer...</span>
                <span>{percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--wa-border)] overflow-hidden">
                <div className="h-full bg-[#25D366] transition-all" style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-[var(--wa-danger)]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center gap-3">
            {status === 'downloaded' ? (
              <button
                type="button"
                onClick={handleInstall}
                className="flex-1 py-2.5 px-5 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-[#111B21] font-semibold text-sm border border-[#111B21] flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Install &amp; Restart Now
              </button>
            ) : (
              <button
                type="button"
                disabled={status === 'downloading' || (!hasDesktopUpdater && !info.downloadUrl)}
                onClick={handleDownload}
                className="flex-1 py-2.5 px-5 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-[#111B21] font-semibold text-sm border border-[#111B21] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {status === 'downloading' ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {status === 'downloading' ? `Downloading ${percent}%` : `Download Update v${info.latestVersion}`}
              </button>
            )}

            {info.downloadUrl && (
              <a
                href={info.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-full border border-[var(--wa-border-strong)] text-xs font-semibold text-[var(--wa-ink)] hover:bg-[var(--wa-hover)] flex items-center gap-1.5"
              >
                Browser <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-2 bg-[#D9FDD3] dark:bg-[#005C4B] border-b border-[var(--wa-border)] text-[#111B21] dark:text-[#E9EDEF] flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <Download className="w-3.5 h-3.5 shrink-0 text-[#008069] dark:text-[#25D366]" />
        <span className="font-semibold shrink-0">Update v{info.latestVersion} available</span>
        {info.releaseNotes && (
          <span className="truncate opacity-80 hidden md:inline">— {info.releaseNotes}</span>
        )}
        {errorMsg && <span className="text-[var(--wa-danger)] font-medium">({errorMsg})</span>}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {status === 'downloading' ? (
          <span className="px-3 py-1 rounded-full bg-white/80 dark:bg-black/30 font-semibold">
            Downloading {percent}%...
          </span>
        ) : status === 'downloaded' ? (
          <button
            type="button"
            onClick={handleInstall}
            className="px-3.5 py-1 rounded-full bg-[#25D366] text-[#111B21] font-semibold border border-[#111B21] cursor-pointer"
          >
            Install &amp; Restart
          </button>
        ) : (
          <button
            type="button"
            onClick={handleDownload}
            className="px-3.5 py-1 rounded-full bg-[#008069] text-white font-semibold hover:opacity-90 cursor-pointer"
          >
            Download
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
          aria-label="Dismiss update banner"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
