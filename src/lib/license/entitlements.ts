import { prisma } from '@/lib/prisma';
import {
  DEFAULT_ENTITLEMENTS,
  getLocalLicenseStatus,
  LicenseEntitlements,
} from '@/lib/license/license-verifier';
import { trackEvent } from '@/lib/telemetry';

export interface EffectiveEntitlementsResult {
  valid: boolean;
  code: string;
  plan?: string;
  isMaster: boolean;
  serverUrl: string;
  entitlements: LicenseEntitlements;
}

export interface DailyUsageSnapshot {
  dailySent: number;
  maxMessagesPerDay: number;
  remaining: number;
  maxSessions: number;
  allowAiAutoReply: boolean;
  allowGroupSuite: boolean;
}

export function getEffectiveEntitlements(): EffectiveEntitlementsResult {
  const status = getLocalLicenseStatus();
  return {
    valid: status.valid,
    code: status.code,
    plan: status.plan,
    isMaster: Boolean(status.isMaster),
    serverUrl: status.serverUrl,
    entitlements: status.entitlements || { ...DEFAULT_ENTITLEMENTS },
  };
}

export async function getDailyUsageSnapshot(): Promise<DailyUsageSnapshot> {
  const { entitlements } = getEffectiveEntitlements();
  const today = new Date().toISOString().slice(0, 10);

  let dailySent = 0;
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { dailySentCount: true, dailySentDate: true },
    });
    if (setting && setting.dailySentDate === today) {
      dailySent = Math.max(0, setting.dailySentCount || 0);
    }
  } catch {
    dailySent = 0;
  }

  return {
    dailySent,
    maxMessagesPerDay: entitlements.maxMessagesPerDay,
    remaining: Math.max(0, entitlements.maxMessagesPerDay - dailySent),
    maxSessions: entitlements.maxSessions,
    allowAiAutoReply: entitlements.allowAiAutoReply,
    allowGroupSuite: entitlements.allowGroupSuite,
  };
}

export async function incrementDailySentCount(by: number = 1): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const delta = Math.max(1, Math.floor(by));
  try {
    const existing = await prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { dailySentCount: true, dailySentDate: true },
    });
    const nextCount =
      existing && existing.dailySentDate === today
        ? Math.max(0, existing.dailySentCount || 0) + delta
        : delta;

    await prisma.systemSetting.upsert({
      where: { id: 'default' },
      update: { dailySentCount: nextCount, dailySentDate: today },
      create: { id: 'default', dailySentCount: nextCount, dailySentDate: today },
    });
    return nextCount;
  } catch {
    return 0;
  }
}

export function enforceSessionLimit(currentCount: number): {
  allowed: boolean;
  code?: string;
  limit: number;
  error?: string;
} {
  const { entitlements } = getEffectiveEntitlements();
  const limit = entitlements.maxSessions;
  if (currentCount >= limit) {
    void trackEvent('session_limit_hit');
    return {
      allowed: false,
      code: 'SESSION_LIMIT_REACHED',
      limit,
      error: `Your plan allows up to ${limit} WhatsApp session${limit === 1 ? '' : 's'}. Upgrade your license to connect more accounts.`,
    };
  }
  return { allowed: true, limit };
}

export async function enforceDailyMessageQuota(): Promise<{
  allowed: boolean;
  code?: string;
  limit: number;
  used: number;
  error?: string;
}> {
  const snapshot = await getDailyUsageSnapshot();
  if (snapshot.dailySent >= snapshot.maxMessagesPerDay) {
    void trackEvent('daily_limit_hit');
    return {
      allowed: false,
      code: 'DAILY_LIMIT_REACHED',
      limit: snapshot.maxMessagesPerDay,
      used: snapshot.dailySent,
      error: `Daily license message limit reached (${snapshot.dailySent}/${snapshot.maxMessagesPerDay}). Resets tomorrow or contact support to raise your limit.`,
    };
  }
  return { allowed: true, limit: snapshot.maxMessagesPerDay, used: snapshot.dailySent };
}

export function enforceFeatureEntitlement(feature: 'ai' | 'groups'): {
  allowed: boolean;
  code?: string;
  error?: string;
} {
  const { entitlements } = getEffectiveEntitlements();
  if (feature === 'ai' && !entitlements.allowAiAutoReply) {
    return {
      allowed: false,
      code: 'FEATURE_DISABLED',
      error: 'AI Auto-Reply is not enabled on your current license plan.',
    };
  }
  if (feature === 'groups' && !entitlements.allowGroupSuite) {
    return {
      allowed: false,
      code: 'FEATURE_DISABLED',
      error: 'Group Suite tools are not enabled on your current license plan.',
    };
  }
  return { allowed: true };
}
