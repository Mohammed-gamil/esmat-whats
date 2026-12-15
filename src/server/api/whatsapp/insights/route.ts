import { NextRequest, NextResponse } from 'next/server';
import { getBestTimeToSendInsights, getVariationStats } from '@/lib/lead-profile-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const campaignId = req.nextUrl.searchParams.get('campaignId') || undefined;
    const [variationStats, bestTimeToSend] = await Promise.all([
      getVariationStats(campaignId),
      getBestTimeToSendInsights(),
    ]);

    return NextResponse.json({
      success: true,
      variationStats,
      bestTimeToSend,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load campaign insights' },
      { status: 500 }
    );
  }
}
