import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { computeJitterDelaySeconds } from '../lib/automation-engine';
import { verifyLeaseToken } from '../lib/license/license-verifier';

const { LicenseStore } = require('../../license-server/store');
const { signLease } = require('../../license-server/crypto');

describe('Part 1 Bug Fixes Verification', () => {
  describe('1. Countdown Jitter Bounds & Monotonicity', () => {
    it('computes jitter strictly within [minDelaySeconds, maxDelaySeconds] and respects >= 5s safety floor', () => {
      for (let i = 0; i < 40; i++) {
        const d = computeJitterDelaySeconds({
          delaySeconds: 10,
          minDelaySeconds: 15,
          maxDelaySeconds: 35,
        });
        expect(d).toBeGreaterThanOrEqual(15);
        expect(d).toBeLessThanOrEqual(35);
      }

      const floorDelay = computeJitterDelaySeconds({
        delaySeconds: 1,
        minDelaySeconds: 2,
        maxDelaySeconds: 3,
      });
      expect(floorDelay).toBe(5);
    });

    it('uses deterministic RNG endpoints cleanly without collapsing to base delay', () => {
      const minVal = computeJitterDelaySeconds(
        { delaySeconds: 10, minDelaySeconds: 15, maxDelaySeconds: 35 },
        () => 0
      );
      const maxVal = computeJitterDelaySeconds(
        { delaySeconds: 10, minDelaySeconds: 15, maxDelaySeconds: 35 },
        () => 0.99999
      );
      expect(minVal).toBe(15);
      expect(maxVal).toBe(35);
    });
  });

  describe('3. Subscription Limits & Days Server Sync', () => {
    let tmpDir: string;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-lic-store-'));
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('records usage idempotently per batchId and rolls over dailyUsed on UTC date change', async () => {
      const store = new LicenseStore(tmpDir);
      const key = 'WA-SYNC-1111-2222-3333';
      const day1 = Date.UTC(2026, 11, 15, 10, 0, 0);
      const day2 = Date.UTC(2026, 11, 16, 1, 0, 0);

      await store.create({
        key,
        customerName: 'Sync Customer',
        plan: 'pro-monthly',
        status: 'active',
        maxSeats: 1,
        entitlements: { maxSessions: 3, maxMessagesPerDay: 500, allowAiAutoReply: true, allowGroupSuite: true },
        hwids: [{ hwid: 'HW-12345678', boundAt: new Date(day1).toISOString() }],
        createdAt: new Date(day1).toISOString(),
        expiresAt: new Date(day1 + 10 * 86_400_000).toISOString(),
      });

      const entitlements = { maxSessions: 3, maxMessagesPerDay: 500 };

      // First batch of 10 sends
      const res1 = await store.recordUsage(key, 10, 'batch-1', entitlements, day1);
      expect(res1.applied).toBe(true);
      expect(res1.usage.dailyUsed).toBe(10);
      expect(res1.usage.remainingToday).toBe(490);
      expect(res1.usage.totalUsed).toBe(10);

      // Duplicate retry of batch-1 must be idempotent
      const resDup = await store.recordUsage(key, 10, 'batch-1', entitlements, day1);
      expect(resDup.applied).toBe(false);
      expect(resDup.usage.dailyUsed).toBe(10);
      expect(resDup.usage.totalUsed).toBe(10);

      // Next day UTC rollover resets dailyUsed while keeping totalUsed
      const resDay2 = await store.recordUsage(key, 5, 'batch-2', entitlements, day2);
      expect(resDay2.applied).toBe(true);
      expect(resDay2.usage.quotaDate).toBe('2026-12-16');
      expect(resDay2.usage.dailyUsed).toBe(5);
      expect(resDay2.usage.totalUsed).toBe(15);
    });

    it('uses serverTime to compute daysRemaining and blocks rolled-back local clocks', () => {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      const hwid = 'HW-AABBCCDDEEFF001122334455';
      const serverNow = Date.UTC(2026, 11, 15, 12, 0, 0);
      const expiresAt = new Date(serverNow + 3 * 86_400_000).toISOString();
      const token = signLease(
        {
          key: 'WA-TIME-1111-2222-3333',
          plan: 'pro-monthly',
          customerName: 'Time Test',
          maxSeats: 1,
          expiresAt,
        },
        hwid,
        privateKey,
        serverNow
      );

      // Even if client local clock is set backward by 2 days (within drift? no, 2 days > 5 min drift -> CLOCK_ROLLBACK)
      const rolledBack = verifyLeaseToken(
        token,
        hwid,
        publicKey,
        serverNow,
        serverNow - 2 * 86_400_000
      );
      expect(rolledBack.valid).toBe(false);
      expect(rolledBack.code).toBe('CLOCK_ROLLBACK');

      // When lastSeenServerTime is already past licenseExpiresAt, local clock cannot extend it
      const pastExpiryServerTime = serverNow + 4 * 86_400_000;
      const expiredByServer = verifyLeaseToken(
        token,
        hwid,
        publicKey,
        pastExpiryServerTime,
        pastExpiryServerTime
      );
      expect(expiredByServer.valid).toBe(false);
      expect(expiredByServer.code).toBe('EXPIRED');
    });
  });
});
