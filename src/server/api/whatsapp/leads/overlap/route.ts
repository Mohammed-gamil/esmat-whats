import { NextRequest, NextResponse } from 'next/server';
import { checkCampaignOverlap } from '@/lib/lead-profile-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phones = Array.isArray(body.phones) ? body.phones.map((p: unknown) => String(p || '')) : [];
    const defaultCountryCode = String(body.defaultCountryCode || '20');

    const result = await checkCampaignOverlap(phones, defaultCountryCode);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to check campaign overlap' },
      { status: 500 }
    );
  }
}
