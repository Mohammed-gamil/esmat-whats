import crypto from 'crypto';
import { verifyLeaseToken } from '../lib/license/license-verifier';
const { signLease, generateLicenseKey } = require('../../license-server/crypto');

describe('Ed25519 HWID-Locked Licensing', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const testHwid = 'HW-AABBCCDDEEFF001122334455';

  it('generates formatted WA-XXXX keys', () => {
    const key = generateLicenseKey();
    expect(key).toMatch(/^WA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });

  it('verifies a valid 24h signed lease for matching HWID', () => {
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const token = signLease(
      { key: 'WA-TEST-1111-2222-3333', plan: 'pro-monthly', customerName: 'Acme', maxSeats: 1, expiresAt },
      testHwid,
      privateKey
    );

    const res = verifyLeaseToken(token, testHwid, publicKey);
    expect(res.valid).toBe(true);
    expect(res.code).toBe('ACTIVE');
    if (res.valid) {
      expect(res.daysRemaining).toBe(30);
    }
  });

  it('rejects lease on HWID mismatch', () => {
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const token = signLease(
      { key: 'WA-TEST-1111-2222-3333', plan: 'pro-monthly', customerName: 'Acme', maxSeats: 1, expiresAt },
      testHwid,
      privateKey
    );

    const res = verifyLeaseToken(token, 'HW-DIFFERENTMACHINE00000000', publicKey);
    expect(res.valid).toBe(false);
    expect(res.code).toBe('HWID_MISMATCH');
  });

  it('rejects tampered lease payload', () => {
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const token = signLease(
      { key: 'WA-TEST-1111-2222-3333', plan: 'pro-monthly', customerName: 'Acme', maxSeats: 1, expiresAt },
      testHwid,
      privateKey
    );
    const [, sig] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        hwid: testHwid,
        exp: Date.now() + 999999999,
        licenseExpiresAt: Date.now() + 999999999,
        serverTime: Date.now(),
      })
    ).toString('base64url');

    const res = verifyLeaseToken(`${forgedPayload}.${sig}`, testHwid, publicKey);
    expect(res.valid).toBe(false);
    expect(res.code).toBe('TAMPERED_LEASE');
  });

  it('rejects expired 24h lease and expired monthly license', () => {
    const activeExp = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const token = signLease(
      { key: 'WA-TEST-1111-2222-3333', plan: 'pro-monthly', customerName: 'Acme', maxSeats: 1, expiresAt: activeExp },
      testHwid,
      privateKey
    );

    // Simulate 25 hours later -> lease expired
    const after25h = Date.now() + 25 * 3600 * 1000;
    const leaseExpired = verifyLeaseToken(token, testHwid, publicKey, 0, after25h);
    expect(leaseExpired.valid).toBe(false);
    expect(leaseExpired.code).toBe('LEASE_EXPIRED');

    // Simulate 31 days later -> monthly license expired
    const after31d = Date.now() + 31 * 86_400_000;
    const licExpired = verifyLeaseToken(token, testHwid, publicKey, 0, after31d);
    expect(licExpired.valid).toBe(false);
    expect(licExpired.code).toBe('EXPIRED');
  });

  it('rejects clock rollback attempts', () => {
    const activeExp = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const token = signLease(
      { key: 'WA-TEST-1111-2222-3333', plan: 'pro-monthly', customerName: 'Acme', maxSeats: 1, expiresAt: activeExp },
      testHwid,
      privateKey
    );
    const pastTime = Date.now() - 2 * 3600 * 1000; // 2 hours in the past
    const res = verifyLeaseToken(token, testHwid, publicKey, Date.now(), pastTime);
    expect(res.valid).toBe(false);
    expect(res.code).toBe('CLOCK_ROLLBACK');
  });
});
