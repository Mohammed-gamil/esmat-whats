const crypto = require('crypto');

const LEASE_DURATION_MS = 24 * 60 * 60 * 1000; // 24-hour signed lease

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function generateLicenseKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = () => {
    const bytes = crypto.randomBytes(4);
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `WA-${group()}-${group()}-${group()}-${group()}`;
}

/**
 * Signs a 24h HWID-bound lease token using Ed25519.
 * Token format: `<base64url(payloadJson)>.<base64url(ed25519Signature)>`
 */
function signLease(licenseRecord, hwid, privateKeyPem) {
  const now = Date.now();
  const licenseExpiresAt = new Date(licenseRecord.expiresAt).getTime();
  const leaseExp = Math.min(now + LEASE_DURATION_MS, licenseExpiresAt);

  const payload = {
    v: 1,
    keyId: licenseRecord.key.slice(-8),
    hwid,
    plan: licenseRecord.plan || 'pro-monthly',
    customerName: licenseRecord.customerName || 'Customer',
    maxSeats: licenseRecord.maxSeats || 1,
    iat: now,
    exp: leaseExp,
    licenseExpiresAt,
    serverTime: now,
  };

  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem);
  const sigB64 = base64UrlEncode(signature);
  return `${payloadB64}.${sigB64}`;
}

function timingSafeBearerMatch(authHeader, expectedSecret) {
  if (!authHeader || !expectedSecret) return false;
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) return false;
  const provided = authHeader.slice(prefix.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  LEASE_DURATION_MS,
  generateLicenseKey,
  signLease,
  timingSafeBearerMatch,
};
