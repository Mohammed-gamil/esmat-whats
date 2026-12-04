import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getHardwareId } from './license/hwid';
import { getLicenseDataDir } from './license/license-verifier';

const VAULT_PREFIX = 'enc:v1:';
let cachedMasterKey: Buffer | null = null;

function getOrCreateVaultSecret(): string {
  if (process.env.LLM_VAULT_SECRET) {
    return process.env.LLM_VAULT_SECRET;
  }
  const dir = getLicenseDataDir();
  const keyFile = path.join(dir, '.vault-key');
  try {
    if (fs.existsSync(keyFile)) {
      const existing = fs.readFileSync(keyFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(dir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(keyFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return 'wa-agent-default-vault-fallback-2026';
  }
}

function getMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;
  const hwid = getHardwareId();
  const secret = getOrCreateVaultSecret();
  cachedMasterKey = crypto.createHash('sha256').update(`${hwid}:${secret}`).digest();
  return cachedMasterKey;
}

export function encryptSecret(plaintext: string): string {
  const clean = (plaintext || '').trim();
  if (!clean) return '';
  if (clean.startsWith(VAULT_PREFIX)) return clean;

  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VAULT_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string | null | undefined): string {
  const clean = (stored || '').trim();
  if (!clean) return '';
  if (!clean.startsWith(VAULT_PREFIX)) {
    // Legacy plaintext key already in SQLite
    return clean;
  }

  try {
    const rest = clean.slice(VAULT_PREFIX.length);
    const [ivHex, tagHex, dataHex] = rest.split(':');
    if (!ivHex || !tagHex || !dataHex) return '';
    const key = getMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(storedOrPlain: string | null | undefined): string {
  const plain = decryptSecret(storedOrPlain);
  if (!plain) return '';
  if (plain.length <= 8) return '••••••••';
  return `${plain.slice(0, 6)}••••••${plain.slice(-4)}`;
}

export function isMaskedPlaceholder(value: string | null | undefined): boolean {
  return Boolean(value && value.includes('••••'));
}
