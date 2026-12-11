import { NextResponse } from 'next/server';
import { getLocalLicenseStatus, refreshLicenseOnline, isMasterLicenseKey, LicenseStatus } from './license-verifier';
import { getHardwareId } from './hwid';
import { DEFAULT_LICENSE_SERVER_URL } from './public-key';

let lastAutoRefreshAt = 0;

export async function requireValidLicense(req?: { headers?: { get(name: string): string | null } }): Promise<
  | { valid: true; status: LicenseStatus }
  | { valid: false; status: LicenseStatus; response: NextResponse }
> {
  const headerKey =
    req?.headers?.get('x-master-license') ||
    req?.headers?.get('x-license-master-key') ||
    '';
  if (headerKey && isMasterLicenseKey(headerKey)) {
    return {
      valid: true,
      status: {
        valid: true,
        code: 'ACTIVE',
        hwid: getHardwareId(),
        plan: 'lifetime-master',
        customerName: 'Owner (Lifetime)',
        expiresAt: '2099-12-31T23:59:59.000Z',
        daysRemaining: 99999,
        licenseKeyMasked: 'MASTER-API',
        serverUrl: DEFAULT_LICENSE_SERVER_URL,
      },
    };
  }

  let status = getLocalLicenseStatus();

  // If the 24h lease expired, attempt a transparent online renewal before failing
  if (!status.valid && status.code === 'LEASE_EXPIRED' && Date.now() - lastAutoRefreshAt > 30_000) {
    lastAutoRefreshAt = Date.now();
    status = await refreshLicenseOnline();
  }

  if (status.valid) {
    return { valid: true, status };
  }

  return {
    valid: false,
    status,
    response: NextResponse.json(
      {
        success: false,
        error: status.error || 'Valid monthly license required.',
        code: status.code || 'LICENSE_REQUIRED',
      },
      { status: 402 }
    ),
  };
}
