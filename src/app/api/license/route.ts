import { NextRequest, NextResponse } from 'next/server';
import {
  activateLicenseOnline,
  deactivateLicenseOnline,
  getLocalLicenseStatus,
  refreshLicenseOnline,
} from '@/lib/license/license-verifier';

export const dynamic = 'force-dynamic';

export async function GET() {
  const status = getLocalLicenseStatus();
  // If 24h lease expired while app was closed, try automatic online refresh
  if (!status.valid && status.code === 'LEASE_EXPIRED') {
    const refreshed = await refreshLicenseOnline();
    return NextResponse.json({ success: refreshed.valid, ...refreshed });
  }
  return NextResponse.json({ success: status.valid, ...status });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'activate');

    if (action === 'activate') {
      const status = await activateLicenseOnline(String(body.licenseKey || ''), body.serverUrl);
      return NextResponse.json({ success: status.valid, ...status }, { status: status.valid ? 200 : 403 });
    }

    if (action === 'refresh') {
      const status = await refreshLicenseOnline();
      return NextResponse.json({ success: status.valid, ...status }, { status: status.valid ? 200 : 403 });
    }

    if (action === 'deactivate') {
      const status = await deactivateLicenseOnline();
      return NextResponse.json({ success: true, ...status });
    }

    return NextResponse.json({ success: false, error: 'Unsupported license action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'License operation failed' },
      { status: 500 }
    );
  }
}
