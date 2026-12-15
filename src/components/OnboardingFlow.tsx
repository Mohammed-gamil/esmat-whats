'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowLeft,
  Check,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Moon,
  Sparkles,
} from 'lucide-react';
import type { ClientLicenseStatus } from '@/components/LicenseGate';
import {
  QuartLogoMark,
  QuartPixelAccent,
  SPRING_PRIMARY,
} from '@/components/ui/MotionPrimitives';

interface OnboardingFlowProps {
  theme: 'light' | 'dark';
  onSelectTheme: (next: 'light' | 'dark') => void;
  licStatus: ClientLicenseStatus;
  onComplete: () => void;
  onSkip: () => void;
}

type StepNum = 1 | 2 | 3;
type Lang = 'en' | 'ar';

const CONNECTED_STATUSES = new Set(['ready', 'working', 'connected', 'authenticated']);
const STARTING_STATUSES = new Set(['created', 'disconnected', 'stopped', 'failed']);

function isConnectedStatus(status?: string | null): boolean {
  return CONNECTED_STATUSES.has(String(status || '').toLowerCase());
}

/**
 * Lightweight inline geometric Quart mascot peeking cleanly from the card edge.
 * Uses pure inline SVG with GPU-only transforms (zero external asset fetches).
 */
function QuartMascotSvg({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 76"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Floating blue signal pixel */}
      <rect x="26" y="4" width="8" height="8" rx="2" fill="#1D63FF" />
      <rect x="36" y="8" width="5" height="5" rx="1.2" fill="#1D63FF" fillOpacity="0.45" />
      {/* Body */}
      <rect
        x="10"
        y="16"
        width="44"
        height="48"
        rx="14"
        fill="var(--quart-cta-bg)"
        stroke="var(--wa-border-strong)"
        strokeWidth="2"
      />
      {/* Visor */}
      <rect x="17" y="27" width="30" height="16" rx="7" fill="var(--wa-panel)" />
      {/* Eyes */}
      <rect x="23" y="32" width="5" height="6" rx="1.5" fill="#1D63FF" />
      <rect x="36" y="32" width="5" height="6" rx="1.5" fill="#1D63FF" />
      {/* Peeking hand */}
      <rect
        x="4"
        y="38"
        width="10"
        height="14"
        rx="5"
        fill="var(--wa-panel)"
        stroke="var(--wa-border-strong)"
        strokeWidth="2"
      />
      {/* Pixel smile */}
      <rect x="27" y="51" width="10" height="3" rx="1.5" fill="#1FAF5A" />
    </svg>
  );
}

const COPY = {
  en: {
    skip: 'Skip to Workspace',
    step1Eyebrow: 'STEP 01 // WELCOME',
    step1Title: 'Outreach, engineered with calm precision.',
    step1Body:
      'Choose your workspace surface. You can switch between Warm Alabaster and Matte Charcoal anytime from the rail.',
    warmName: 'Warm Alabaster',
    warmDesc: 'Daylight stone & crisp paper',
    darkName: 'Matte Charcoal',
    darkDesc: 'Low-glare studio slate',
    getStarted: 'Get Started',
    step2Eyebrow: 'STEP 02 // WHATSAPP SESSION',
    step2Title: 'Link your WhatsApp number.',
    waitingQr: 'Waiting for scan...',
    startingEngine: 'Starting WhatsApp gateway...',
    connectedLabel: 'Connected',
    instr1: '1. Open WhatsApp on your phone',
    instr2: '2. Go to Settings → Linked Devices',
    instr3: '3. Point your camera at this QR code',
    refreshQr: 'Refresh QR',
    linkLater: 'Link later →',
    continueBtn: 'Continue',
    step3Eyebrow: 'STEP 03 // READY',
    step3Title: 'Your workspace is ready.',
    step3Subtitle: 'Verified license, anti-ban pacing, and local lead tracking are active.',
    passTitle: 'QUART WORKSPACE PASS',
    rowSession: 'WhatsApp Session',
    rowNotLinked: 'Not linked yet (link in Settings)',
    rowPlan: 'Active Plan',
    rowDaysLeft: 'Days Left',
    rowQuota: 'Message Quota',
    rowQuotaUnit: 'messages available',
    rowSafety: 'Anti-Ban Guard',
    rowSafetyVal: 'Safe Pacing & Auto-DNC Active',
    launchBtn: 'Launch First Campaign',
  },
  ar: {
    skip: 'تخطي إلى مساحة العمل',
    step1Eyebrow: 'STEP 01 // الترحيب',
    step1Title: 'تواصل واتساب، مصمم بهدوء ودقة.',
    step1Body:
      'اختر مظهر مساحة العمل المفضل لديك. يمكنك التبديل بين الفاتح الدافئ والداكن في أي وقت من القائمة.',
    warmName: 'Warm Alabaster',
    warmDesc: 'إضاءة نهارية مريحة للعين',
    darkName: 'Matte Charcoal',
    darkDesc: 'وضع داكن هادئ للاستوديو',
    getStarted: 'ابدأ الآن',
    step2Eyebrow: 'STEP 02 // ربط واتساب',
    step2Title: 'اربط رقم الواتساب الخاص بك.',
    waitingQr: 'بانتظار مسح الرمز...',
    startingEngine: 'جاري تشغيل محرك واتساب...',
    connectedLabel: 'متصل',
    instr1: '١. افتح تطبيق واتساب على هاتفك',
    instr2: '٢. ادخل إلى الإعدادات ← الأجهزة المرتبطة',
    instr3: '٣. وجّه الكاميرا نحو رمز الاستجابة السريعة',
    refreshQr: 'تحديث الرمز',
    linkLater: 'الربط لاحقاً ←',
    continueBtn: 'متابعة',
    step3Eyebrow: 'STEP 03 // جاهز للانطلاق',
    step3Title: 'مساحة عملك جاهزة.',
    step3Subtitle: 'الترخيص مفعل، وحماية الحظر وتتبع العملاء جاهزان للعمل.',
    passTitle: 'بطاقة مساحة عمل QUART',
    rowSession: 'جلسة واتساب',
    rowNotLinked: 'غير مربوط بعد (اربطه من الإعدادات)',
    rowPlan: 'الخطة النشطة',
    rowDaysLeft: 'يوم متبقي',
    rowQuota: 'رصيد الرسائل',
    rowQuotaUnit: 'رسالة متاحة',
    rowSafety: 'حماية الحظر',
    rowSafetyVal: 'التأخير الذكي والقائمة السوداء مفعّلان',
    launchBtn: 'ابدأ أول حملة',
  },
} as const;

export default function OnboardingFlow({
  theme,
  onSelectTheme,
  licStatus,
  onComplete,
  onSkip,
}: OnboardingFlowProps) {
  const prefersReduced = useReducedMotion();
  const [step, setStep] = useState<StepNum>(1);
  const [lang, setLang] = useState<Lang>('en');

  // Step 2 live session + QR state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<string>('initializing');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [connectedPhone, setConnectedPhone] = useState<string | null>(null);
  const [isQrConnected, setIsQrConnected] = useState<boolean>(false);

  const startedSessionRef = useRef<Set<string>>(new Set());
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const t = COPY[lang];
  const isRtl = lang === 'ar';

  const extractQrUrl = (raw: any): string | null => {
    if (!raw) return null;
    if (typeof raw === 'string') return raw;
    return raw.qrCode || raw.qr || raw.image || null;
  };

  const fetchStep2SessionAndQr = useCallback(async (signal?: AbortSignal) => {
    try {
      const listRes = await fetch('/api/whatsapp/sessions-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list' }),
        cache: 'no-store',
        signal,
      });
      const listData = await listRes.json().catch(() => ({}));
      if (!listRes.ok || !listData.success) {
        throw new Error(listData.error || 'Gateway unavailable');
      }

      const sessions: Array<{ id: string; name?: string; status?: string; phone?: string | null }> =
        Array.isArray(listData.sessions) ? listData.sessions : [];

      const connected = sessions.find((s) => isConnectedStatus(s.status));
      if (connected) {
        setSessionId(connected.id);
        setSessionStatus(connected.status || 'connected');
        setConnectedPhone(connected.phone || null);
        setIsQrConnected(true);
        setQrError(null);
        return true;
      }

      let target = sessions[0] || null;
      if (!target) {
        const createRes = await fetch('/api/whatsapp/sessions-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', name: 'whatsflow-main' }),
          cache: 'no-store',
          signal,
        });
        const createData = await createRes.json().catch(() => ({}));
        if (createRes.ok && createData.session) {
          target = createData.session;
        }
      }

      if (!target) {
        setSessionStatus('initializing');
        return false;
      }

      setSessionId(target.id);
      const st = String(target.status || 'created').toLowerCase();
      setSessionStatus(st);

      if (STARTING_STATUSES.has(st) && !startedSessionRef.current.has(target.id)) {
        startedSessionRef.current.add(target.id);
        await fetch('/api/whatsapp/sessions-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start', id: target.id }),
          cache: 'no-store',
          signal,
        }).catch(() => {});
      }

      if (st === 'qr_ready' || st === 'scan_qr_code') {
        const qrRes = await fetch('/api/whatsapp/sessions-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'qr', id: target.id }),
          cache: 'no-store',
          signal,
        });
        const qrJson = await qrRes.json().catch(() => ({}));
        const img = extractQrUrl(qrJson?.qr);
        if (img) {
          setQrDataUrl(img);
          setQrError(null);
        }
      }
      return false;
    } catch (err: any) {
      if (err?.name === 'AbortError') return false;
      setQrError(err?.message || 'Waiting for WhatsApp gateway...');
      return false;
    }
  }, []);

  useEffect(() => {
    if (step !== 2) return;

    const controller = new AbortController();
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const tick = async () => {
      if (stopped) return;
      const done = await fetchStep2SessionAndQr(controller.signal);
      if (done && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    void tick();
    pollTimer = setInterval(() => {
      void tick();
    }, 2500);

    return () => {
      stopped = true;
      controller.abort();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [step, fetchStep2SessionAndQr]);

  // Smooth auto-advance to Step 3 shortly after WhatsApp connects
  useEffect(() => {
    if (step === 2 && isQrConnected) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        setStep(3);
      }, 1600);
    }
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [step, isQrConnected]);

  const handleManualRefreshQr = async () => {
    if (!sessionId) {
      void fetchStep2SessionAndQr();
      return;
    }
    setQrError(null);
    try {
      const qrRes = await fetch('/api/whatsapp/sessions-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'qr', id: sessionId }),
        cache: 'no-store',
      });
      const qrJson = await qrRes.json().catch(() => ({}));
      const img = extractQrUrl(qrJson?.qr);
      if (img) setQrDataUrl(img);
      else void fetchStep2SessionAndQr();
    } catch {
      void fetchStep2SessionAndQr();
    }
  };

  const maxMsgs =
    licStatus.entitlements?.maxMessagesPerDay ?? licStatus.usage?.maxMessagesPerDay ?? 500;
  const dailySent = licStatus.usage?.dailySent ?? 0;
  const remainingQuota = licStatus.usage?.remaining ?? Math.max(0, maxMsgs - dailySent);
  const daysLeft = licStatus.usage?.daysRemaining ?? licStatus.daysRemaining ?? 0;
  const planName = licStatus.plan || 'Pro';

  const cardMotion = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, scale: 0.96, y: 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.97, y: -6 },
        transition: SPRING_PRIMARY,
      };

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReduced ? undefined : { opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 bg-[var(--wa-app-bg)] text-[var(--wa-ink)] flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto transition-colors duration-300"
    >
      {/* Top Bar: Step Indicators + Language & Skip */}
      <div className="max-w-[520px] w-full mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" aria-label="Onboarding progress">
          {([1, 2, 3] as StepNum[]).map((num) => {
            const isCurrent = step === num;
            const isDone = step > num || (num === 2 && isQrConnected);
            return (
              <span
                key={num}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums border transition-colors ${
                  isCurrent
                    ? 'bg-[var(--quart-cta-bg)] text-[var(--quart-cta-ink)] border-[var(--quart-cta-bg)]'
                    : isDone
                    ? 'bg-[#1FAF5A]/15 text-[#1FAF5A] border-[#1FAF5A]/40'
                    : 'bg-[var(--wa-panel)] text-[var(--wa-ink-muted)] border-[var(--wa-border-strong)]'
                }`}
              >
                0{num}
              </span>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
            className="px-2.5 py-1 rounded-full bg-[var(--wa-panel)] border border-[var(--wa-border-strong)] text-[11px] font-mono font-semibold text-[var(--wa-ink)] hover:bg-[var(--wa-hover)] cursor-pointer transition-colors"
            title="Toggle English / Arabic"
          >
            {lang === 'en' ? 'عربي' : 'EN'}
          </button>

          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-medium text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)] underline underline-offset-4 cursor-pointer transition-colors"
          >
            {t.skip}
          </button>
        </div>
      </div>

      {/* Main Centered Onboarding Card */}
      <div className="max-w-[520px] w-full relative">
        {/* Step 2 Peeking Mascot (Right edge, never overlapping text) */}
        <AnimatePresence>
          {step === 2 && (
            <motion.div
              key="quart-mascot"
              initial={prefersReduced ? false : { x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={prefersReduced ? undefined : { x: -16, opacity: 0 }}
              transition={SPRING_PRIMARY}
              className="hidden sm:block absolute -right-12 top-1/2 -translate-y-1/2 z-0 pointer-events-none"
            >
              <QuartMascotSvg className="w-16 h-20 drop-shadow-sm" />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step-1"
              {...cardMotion}
              dir={isRtl ? 'rtl' : 'ltr'}
              className="relative z-10 rounded-[20px] bg-[var(--wa-panel)] border border-[var(--wa-border)] shadow-[var(--wa-card-shadow)] p-6 sm:p-8 space-y-6"
            >
              {/* Brand Emblem & Eyebrow */}
              <div className="flex items-center justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] flex items-center justify-center text-[var(--wa-ink)]">
                  <QuartLogoMark className="w-6 h-6" />
                </div>
                <span className="quart-eyebrow">{t.step1Eyebrow}</span>
              </div>

              {/* Editorial Headline */}
              <div className="space-y-2.5">
                <h1 className="quart-heading text-3xl sm:text-[36px] text-[var(--wa-ink)]">
                  {t.step1Title}
                </h1>
                <p className="text-xs sm:text-[13px] text-[var(--wa-ink-muted)] leading-relaxed">
                  {t.step1Body}
                </p>
              </div>

              {/* Live Theme Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onSelectTheme('light')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                    theme === 'light'
                      ? 'bg-[var(--wa-panel-alt)] border-[var(--quart-cta-bg)] ring-1 ring-[var(--quart-cta-bg)]'
                      : 'bg-[var(--wa-panel)] border-[var(--wa-border-strong)] hover:bg-[var(--wa-hover)]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-xl bg-[#EDEAE3] border border-[#C9C3B8] flex items-center justify-center shrink-0">
                    <Sun className="w-4 h-4 text-[#141413]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-[var(--wa-ink)] block truncate">
                      {t.warmName}
                    </span>
                    <span className="text-[11px] text-[var(--wa-ink-muted)] block truncate">
                      {t.warmDesc}
                    </span>
                  </span>
                  {theme === 'light' && (
                    <Check className="w-4 h-4 text-[#1D63FF] shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTheme('dark')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-3 ${
                    theme === 'dark'
                      ? 'bg-[var(--wa-panel-alt)] border-[var(--quart-cta-bg)] ring-1 ring-[var(--quart-cta-bg)]'
                      : 'bg-[var(--wa-panel)] border-[var(--wa-border-strong)] hover:bg-[var(--wa-hover)]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-xl bg-[#111110] border border-[#686860] flex items-center justify-center shrink-0">
                    <Moon className="w-4 h-4 text-[#F5F4F0]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-[var(--wa-ink)] block truncate">
                      {t.darkName}
                    </span>
                    <span className="text-[11px] text-[var(--wa-ink-muted)] block truncate">
                      {t.darkDesc}
                    </span>
                  </span>
                  {theme === 'dark' && (
                    <Check className="w-4 h-4 text-[#1D63FF] shrink-0" />
                  )}
                </button>
              </div>

              {/* Primary CTA */}
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full py-3 px-5 wa-pill-primary text-xs sm:text-sm flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <span>{t.getStarted}</span>
                {isRtl ? (
                  <ArrowLeft className="w-4 h-4" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <QuartPixelAccent />
              </button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              {...cardMotion}
              dir={isRtl ? 'rtl' : 'ltr'}
              className="relative z-10 rounded-[20px] bg-[var(--wa-panel)] border border-[var(--wa-border)] shadow-[var(--wa-card-shadow)] p-6 sm:p-8 space-y-5"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3">
                <span className="quart-eyebrow">{t.step2Eyebrow}</span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                    isQrConnected
                      ? 'bg-[#1FAF5A]/15 text-[#1FAF5A] border-[#1FAF5A]/40'
                      : 'bg-[var(--wa-panel-alt)] text-[var(--wa-ink-muted)] border-[var(--wa-border-strong)]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isQrConnected ? 'bg-[#1FAF5A]' : 'bg-[#1D63FF] animate-pulse'
                    }`}
                  />
                  <span>
                    {isQrConnected
                      ? `${t.connectedLabel}${connectedPhone ? ` · +${connectedPhone}` : ''}`
                      : qrDataUrl
                      ? t.waitingQr
                      : t.startingEngine}
                  </span>
                </span>
              </div>

              <h2 className="quart-heading text-2xl sm:text-[30px] text-[var(--wa-ink)]">
                {t.step2Title}
              </h2>

              {/* Crisp QR Frame / Connected Morph */}
              <div className="flex flex-col items-center gap-4 py-1">
                <div className="relative p-3 rounded-2xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)]">
                  {/* Subtle Corner Brackets */}
                  <span className="absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 border-[#1D63FF] rounded-tl" />
                  <span className="absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 border-[#1D63FF] rounded-tr" />
                  <span className="absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 border-[#1D63FF] rounded-bl" />
                  <span className="absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 border-[#1D63FF] rounded-br" />

                  <AnimatePresence mode="wait">
                    {isQrConnected ? (
                      <motion.div
                        key="qr-connected"
                        initial={prefersReduced ? false : { scale: 0.92, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={SPRING_PRIMARY}
                        className="w-[208px] h-[208px] rounded-xl bg-[#1FAF5A]/10 border border-[#1FAF5A]/40 flex flex-col items-center justify-center gap-2.5 text-center p-4"
                      >
                        <div className="w-12 h-12 rounded-full bg-[#1FAF5A] text-white flex items-center justify-center">
                          <Check className="w-6 h-6" />
                        </div>
                        <div className="text-sm font-semibold text-[#1FAF5A]">
                          {t.connectedLabel}
                        </div>
                        {connectedPhone && (
                          <div className="text-xs font-mono text-[var(--wa-ink)] tabular-nums">
                            +{connectedPhone}
                          </div>
                        )}
                      </motion.div>
                    ) : qrDataUrl ? (
                      <motion.div
                        key="qr-image"
                        initial={prefersReduced ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="w-[208px] h-[208px] rounded-xl bg-white p-2.5 flex items-center justify-center overflow-hidden"
                      >
                        <img
                          src={qrDataUrl}
                          alt="WhatsApp Session QR Code"
                          className="w-full h-full object-contain block rounded"
                        />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="qr-loading"
                        initial={prefersReduced ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="w-[208px] h-[208px] rounded-xl bg-white text-[#141413] flex flex-col items-center justify-center gap-2.5 p-4 text-center"
                      >
                        <RefreshCw className="w-6 h-6 text-[#1D63FF] animate-spin" />
                        <span className="text-xs font-medium text-[#4A4944]">
                          {qrError || t.startingEngine}
                        </span>
                        <span className="text-[10px] font-mono text-[#6B6A65] uppercase">
                          {sessionStatus}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* 3-line Instructions */}
                <div className="w-full p-3.5 rounded-xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border)] text-xs text-[var(--wa-ink)] space-y-1">
                  <div>{t.instr1}</div>
                  <div>{t.instr2}</div>
                  <div>{t.instr3}</div>
                </div>
              </div>

              {/* Footer Controls */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleManualRefreshQr()}
                  disabled={isQrConnected}
                  className="px-3.5 py-2 rounded-full wa-pill-secondary text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.refreshQr}</span>
                </button>

                {isQrConnected ? (
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-5 py-2 wa-pill-primary text-xs inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>{t.continueBtn}</span>
                    {isRtl ? (
                      <ArrowLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                    <QuartPixelAccent />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs font-medium text-[var(--wa-ink-muted)] hover:text-[var(--wa-ink)] cursor-pointer transition-colors"
                  >
                    {t.linkLater}
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step-3"
              {...cardMotion}
              dir={isRtl ? 'rtl' : 'ltr'}
              className="relative z-10 rounded-[20px] bg-[var(--wa-panel)] border border-[var(--wa-border)] shadow-[var(--wa-card-shadow)] p-6 sm:p-8 space-y-6"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="quart-eyebrow">{t.step3Eyebrow}</span>
                <Sparkles className="w-4 h-4 text-[#1D63FF]" />
              </div>

              <div className="space-y-1.5">
                <h2 className="quart-heading text-3xl sm:text-[34px] text-[var(--wa-ink)]">
                  {t.step3Title}
                </h2>
                <p className="text-xs text-[var(--wa-ink-muted)]">{t.step3Subtitle}</p>
              </div>

              {/* Arc-Inspired Quart Workspace Pass Card */}
              <div className="rounded-2xl bg-[var(--wa-panel-alt)] border border-[var(--wa-border-strong)] p-5 space-y-4 relative overflow-hidden">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--wa-border)]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--wa-panel)] border border-[var(--wa-border-strong)] flex items-center justify-center text-[var(--wa-ink)]">
                      <QuartLogoMark className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-[var(--wa-ink)]">
                      {t.passTitle}
                    </span>
                  </div>
                  <QuartPixelAccent />
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--wa-ink-muted)] flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>{t.rowSession}</span>
                    </span>
                    {isQrConnected ? (
                      <span className="font-semibold text-[#1FAF5A] tabular-nums">
                        ● {t.connectedLabel}
                        {connectedPhone ? ` · +${connectedPhone}` : ''}
                      </span>
                    ) : (
                      <span className="text-[var(--wa-ink-muted)] font-medium">
                        {t.rowNotLinked}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--wa-ink-muted)]">{t.rowPlan}</span>
                    <span className="font-semibold text-[var(--wa-ink)] tabular-nums">
                      {planName} · {daysLeft} {t.rowDaysLeft}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--wa-ink-muted)]">{t.rowQuota}</span>
                    <span className="font-mono font-semibold text-[var(--wa-ink)] tabular-nums">
                      {remainingQuota.toLocaleString()} / {maxMsgs.toLocaleString()} {t.rowQuotaUnit}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--wa-ink-muted)] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#1FAF5A]" />
                      <span>{t.rowSafety}</span>
                    </span>
                    <span className="font-medium text-[#1FAF5A]">{t.rowSafetyVal}</span>
                  </div>
                </div>
              </div>

              {/* Primary CTA */}
              <button
                type="button"
                onClick={onComplete}
                className="w-full py-3 px-5 wa-pill-primary text-xs sm:text-sm flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <span>{t.launchBtn}</span>
                {isRtl ? (
                  <ArrowLeft className="w-4 h-4" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <QuartPixelAccent />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
