import crypto from 'crypto';
import os from 'os';
import { execSync } from 'child_process';
import fs from 'fs';

let cachedHwid: string | null = null;

function safeExec(cmd: string): string {
  try {
    return execSync(cmd, {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function getMachineGuidWindows(): string {
  const regOut = safeExec('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid');
  const match = regOut.match(/MachineGuid\s+REG_SZ\s+([A-Za-z0-9-]+)/i);
  return match ? match[1].trim() : '';
}

function getBiosUuidWindows(): string {
  const psOut = safeExec('powershell -NoProfile -Command "(Get-CimInstance Win32_ComputerSystemProduct).UUID"');
  if (psOut && !/FFFFFFFF|00000000-0000/i.test(psOut)) {
    return psOut.split(/\r?\n/)[0].trim();
  }
  return '';
}

/**
 * Computes a deterministic SHA-256 hardware fingerprint matching electron/license/hwid.js.
 */
export function getHardwareId(): string {
  if (cachedHwid) return cachedHwid;

  const parts = [
    process.platform,
    process.arch,
    os.hostname(),
    (os.cpus()[0]?.model || 'unknown-cpu').trim(),
    String(os.totalmem()),
  ];

  if (process.platform === 'win32') {
    const guid = getMachineGuidWindows();
    const bios = getBiosUuidWindows();
    if (guid) parts.push(`guid:${guid}`);
    if (bios) parts.push(`bios:${bios}`);
  } else {
    try {
      if (fs.existsSync('/etc/machine-id')) {
        parts.push(`mid:${fs.readFileSync('/etc/machine-id', 'utf8').trim()}`);
      }
    } catch { /* ignore */ }
  }

  const hash = crypto
    .createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .toUpperCase();

  cachedHwid = `HW-${hash.slice(0, 24)}`;
  return cachedHwid;
}
