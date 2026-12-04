import { NextResponse } from 'next/server';
import { getLocalLicenseStatus, refreshLicenseOnline, LicenseStatus } from './license-verifier';

let lastAutoRefreshAt = 0;

export async function requireValidLicense(): Promise<
  | { valid: true; status: LicenseStatus }
  | { valid: false; status: LicenseStatus; response: NextResponse }
> {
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
