import crypto from 'crypto';

const memState = {
  id: 'default',
  pendingJson: '{}',
  localSalt: 'test-salt-hex-1234567890abcdef',
  lastFlushedAt: null as Date | null,
};
const memHashes = new Map<string, { hash: string; countryIso: string }>();
let memSetting = { dailySentCount: 0, dailySentDate: new Date().toISOString().slice(0, 10) };

jest.mock('@/lib/prisma', () => ({
  prisma: {
    telemetryState: {
      findUnique: jest.fn(async () => ({ ...memState })),
      create: jest.fn(async ({ data }: any) => {
        Object.assign(memState, data);
        return { ...memState };
      }),
      update: jest.fn(async ({ data }: any) => {
        Object.assign(memState, data);
        return { ...memState };
      }),
    },
    telemetryContactHash: {
      findUnique: jest.fn(async ({ where }: any) => memHashes.get(where.hash) || null),
      create: jest.fn(async ({ data }: any) => {
        memHashes.set(data.hash, data);
        return data;
      }),
    },
    systemSetting: {
      findUnique: jest.fn(async () => ({ ...memSetting })),
      upsert: jest.fn(async ({ update, create }: any) => {
        memSetting = { ...memSetting, ...(update || create) };
        return { ...memSetting };
      }),
    },
  },
}));

import * as verifier from '../lib/license/license-verifier';
import { hashContactLocally, resolveCountryIso, trackContactReach, trackEvent } from '../lib/telemetry';
import { enforceDailyMessageQuota, enforceSessionLimit } from '../lib/license/entitlements';

const { signLease } = require('../../license-server/crypto');

describe('Zero-PII Behavioral Telemetry & Dynamic License Entitlements', () => {
  beforeEach(() => {
    memState.pendingJson = '{}';
    memHashes.clear();
    memSetting = { dailySentCount: 0, dailySentDate: new Date().toISOString().slice(0, 10) };
  });

  it('resolves international dialing prefixes to ISO country codes without storing numbers', () => {
    expect(resolveCountryIso('+201012345678')).toBe('EG');
    expect(resolveCountryIso('+966501234567')).toBe('SA');
    expect(resolveCountryIso('00971501234567')).toBe('AE');
    const usIso = resolveCountryIso('+14155550123');
    expect(usIso).toMatch(/US|CA|UNK/);
    expect(usIso).not.toContain('4155550123');
    expect(resolveCountryIso('123')).toBe('UNK');
  });

  it('hashes contacted numbers deterministically with salt and emits zero raw PII', async () => {
    const rawPhone = '+201098765432';
    const hash1 = hashContactLocally('201098765432', memState.localSalt);
    const hash2 = hashContactLocally('201098765432', memState.localSalt);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain('1098765432');

    await trackContactReach(rawPhone);
    await trackContactReach(rawPhone); // duplicate should not double-count unique contacts

    const parsed = JSON.parse(memState.pendingJson);
    expect(parsed.uniqueContactsCount).toBe(1);
    expect(parsed.countries.EG).toBe(1);
    expect(memState.pendingJson).not.toContain('1098765432');
  });

  it('aggregates campaign variations, stop-points, AI friction, and group extractions cleanly', async () => {
    await trackEvent('campaign_started', { variationsCount: 4, hasSpintax: true, hasImage: false, isScheduled: true });
    await trackEvent('campaign_started', { variationsCount: 2, hasSpintax: false, hasImage: true, isScheduled: false });
    await trackEvent('campaign_finished', {
      status: 'stopped',
      recordStopPoint: true,
      sentIndex: 45,
      totalCount: 100,
      reason: 'user_stop',
    });
    await trackEvent('ai_reply', { tokens: 120, provider: 'openai', phone: '+966551112223' });
    await trackEvent('ai_friction', { negativeSentiment: true, handover: true, optOut: true });
    await trackEvent('group_extraction', { memberCount: 142 });

    const p = JSON.parse(memState.pendingJson);
    expect(p.campaignsStarted).toBe(2);
    expect(p.variationsSum).toBe(6);
    expect(p.spintaxCampaigns).toBe(1);
    expect(p.imageCampaigns).toBe(1);
    expect(p.scheduledCampaigns).toBe(1);
    expect(p.stopAtIndexSum).toBe(45);
    expect(p.stopEventsCount).toBe(1);
    expect(p.stopPctBuckets['26-50']).toBe(1);
    expect(p.stopReasons.user_stop).toBe(1);
    expect(p.aiRepliesSent).toBe(1);
    expect(p.aiNegativeSentiments).toBe(1);
    expect(p.aiHandoverRequests).toBe(1);
    expect(p.aiOptOuts).toBe(1);
    expect(p.groupExtractionsCount).toBe(1);
    expect(p.groupMembersExtractedTotal).toBe(142);
    expect(p.countries.SA).toBe(1);
    expect(memState.pendingJson).not.toContain('551112223');
  });

  it('verifies v2 Ed25519 signed entitlements and rejects forged entitlements tampering', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const hwid = 'HW-TESTDEVICE123456';
    const token = signLease(
      {
        key: 'WA-ENT-1111-2222-3333',
        plan: 'pro-monthly',
        customerName: 'Agency Co',
        maxSeats: 1,
        expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        entitlements: {
          maxSessions: 5,
          maxMessagesPerDay: 900,
          allowAiAutoReply: true,
          allowGroupSuite: false,
        },
      },
      hwid,
      privateKey
    );

    const verified = verifier.verifyLeaseToken(token, hwid, publicKey);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.payload.v).toBe(2);
      expect(verified.payload.entitlements.maxSessions).toBe(5);
      expect(verified.payload.entitlements.maxMessagesPerDay).toBe(900);
      expect(verified.payload.entitlements.allowGroupSuite).toBe(false);
    }

    // Tamper with maxSessions inside payload without re-signing
    const [payloadB64, sigB64] = token.split('.');
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    decoded.entitlements.maxSessions = 999;
    const tamperedB64 = Buffer.from(JSON.stringify(decoded)).toString('base64url');

    const tamperedRes = verifier.verifyLeaseToken(`${tamperedB64}.${sigB64}`, hwid, publicKey);
    expect(tamperedRes.valid).toBe(false);
    expect(tamperedRes.code).toBe('TAMPERED_LEASE');
  });

  it('enforces dynamic session and daily message quotas from signed entitlements', async () => {
    const spy = jest.spyOn(verifier, 'getLocalLicenseStatus').mockReturnValue({
      valid: true,
      code: 'ACTIVE',
      hwid: 'HW-123',
      plan: 'starter-monthly',
      serverUrl: 'https://whatsapp-agent-license-server.vercel.app',
      entitlements: {
        maxSessions: 2,
        maxMessagesPerDay: 150,
        allowAiAutoReply: true,
        allowGroupSuite: true,
      },
    });

    try {
      expect(enforceSessionLimit(1).allowed).toBe(true);
      const blockedSession = enforceSessionLimit(2);
      expect(blockedSession.allowed).toBe(false);
      expect(blockedSession.code).toBe('SESSION_LIMIT_REACHED');

      memSetting.dailySentCount = 149;
      const allowedMsg = await enforceDailyMessageQuota();
      expect(allowedMsg.allowed).toBe(true);

      memSetting.dailySentCount = 150;
      const blockedMsg = await enforceDailyMessageQuota();
      expect(blockedMsg.allowed).toBe(false);
      expect(blockedMsg.code).toBe('DAILY_LIMIT_REACHED');
    } finally {
      spy.mockRestore();
    }
  });
});
