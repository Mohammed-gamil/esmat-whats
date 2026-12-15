import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  activateLicenseOnline,
  deactivateLicenseOnline,
  getLocalLicenseStatus,
  refreshLicenseOnline,
} from '@/lib/license/license-verifier';
import { getDailyUsageSnapshot } from '@/lib/license/entitlements';
import { TERMS_VERSION } from '@/lib/terms';

export const dynamic = 'force-dynamic';

async function getSettingMeta() {
  try {
    const s = await prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { termsAcceptedVersion: true, termsAcceptedAt: true, uiTheme: true },
    });
    return {
      termsAcceptedVersion: s?.termsAcceptedVersion || '',
      termsAcceptedAt: s?.termsAcceptedAt ? s.termsAcceptedAt.toISOString() : null,
      uiTheme: s?.uiTheme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return { termsAcceptedVersion: '', termsAcceptedAt: null, uiTheme: 'light' as const };
  }
}

export async function GET() {
  let status = getLocalLicenseStatus();
  if (!status.valid && status.code === 'LEASE_EXPIRED') {
    status = await refreshLicenseOnline();
  }
  const [usage, meta] = await Promise.all([getDailyUsageSnapshot(), getSettingMeta()]);
  const needsTermsAcceptance = Boolean(status.valid && meta.termsAcceptedVersion !== TERMS_VERSION);

  return NextResponse.json({
    success: status.valid,
    ...status,
    usage,
    termsAcceptedVersion: meta.termsAcceptedVersion,
    termsAcceptedAt: meta.termsAcceptedAt,
    requiredTermsVersion: TERMS_VERSION,
    needsTermsAcceptance,
    uiTheme: meta.uiTheme,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'activate');

    if (action === 'activate') {
      if (body.termsAccepted !== true) {
        return NextResponse.json(
          {
            success: false,
            code: 'TERMS_REQUIRED',
            error: 'Please accept the Terms & Conditions and Privacy Policy before activating.',
          },
          { status: 400 }
        );
      }

      const status = await activateLicenseOnline(
        String(body.licenseKey || ''),
        body.serverUrl,
        TERMS_VERSION
      );

      if (status.valid) {
        await prisma.systemSetting.upsert({
          where: { id: 'default' },
          update: { termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: new Date() },
          create: { id: 'default', termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: new Date() },
        });
      }

      const [usage, meta] = await Promise.all([getDailyUsageSnapshot(), getSettingMeta()]);
      return NextResponse.json(
        {
          success: status.valid,
          ...status,
          usage,
          ...meta,
          requiredTermsVersion: TERMS_VERSION,
          needsTermsAcceptance: Boolean(status.valid && meta.termsAcceptedVersion !== TERMS_VERSION),
        },
        { status: status.valid ? 200 : 403 }
      );
    }

    if (action === 'accept-terms') {
      if (body.termsAccepted !== true) {
        return NextResponse.json(
          { success: false, error: 'You must agree to the Terms & Conditions.' },
          { status: 400 }
        );
      }
      const now = new Date();
      await prisma.systemSetting.upsert({
        where: { id: 'default' },
        update: { termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: now },
        create: { id: 'default', termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: now },
      });
      return NextResponse.json({
        success: true,
        termsAcceptedVersion: TERMS_VERSION,
        termsAcceptedAt: now.toISOString(),
        needsTermsAcceptance: false,
      });
    }

    if (action === 'set-theme') {
      const uiTheme = body.theme === 'dark' ? 'dark' : 'light';
      await prisma.systemSetting.upsert({
        where: { id: 'default' },
        update: { uiTheme },
        create: { id: 'default', uiTheme },
      });
      return NextResponse.json({ success: true, uiTheme });
    }

    if (action === 'refresh') {
      const status = await refreshLicenseOnline();
      const [usage, meta] = await Promise.all([getDailyUsageSnapshot(), getSettingMeta()]);
      return NextResponse.json(
        {
          success: status.valid,
          ...status,
          usage,
          ...meta,
          requiredTermsVersion: TERMS_VERSION,
          needsTermsAcceptance: Boolean(status.valid && meta.termsAcceptedVersion !== TERMS_VERSION),
        },
        { status: status.valid ? 200 : 403 }
      );
    }

    if (action === 'deactivate') {
      const status = await deactivateLicenseOnline();
      const [usage, meta] = await Promise.all([getDailyUsageSnapshot(), getSettingMeta()]);
      return NextResponse.json({ success: true, ...status, usage, ...meta, requiredTermsVersion: TERMS_VERSION });
    }

    return NextResponse.json({ success: false, error: 'Unsupported license action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'License operation failed' },
      { status: 500 }
    );
  }
}
