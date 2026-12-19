import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncChatsFromGateway } from '@/services/openwa-sync-service';
import {
  DEFAULT_OPT_OUT_KEYWORDS,
  getBestTimeToSendInsights,
  queryLeads,
  setLeadDnc,
} from '@/lib/lead-profile-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    // Keep My Leads response status in sync with OpenWA (throttled to every 12s)
    await syncChatsFromGateway({ force: sp.get('sync') === '1' }).catch(() => null);
    const campaignId = sp.get('campaignId') || undefined;
    const responseStatus = (sp.get('responseStatus') as 'all' | 'responded' | 'no_response') || 'all';
    const replySpeedClass = (sp.get('replySpeedClass') as 'all' | 'fast' | 'normal' | 'slow') || 'all';
    const dncFilter = (sp.get('dncFilter') as 'all' | 'only' | 'exclude') || 'all';
    const olderRaw = sp.get('lastSentOlderThanDays');
    const withinRaw = sp.get('lastSentWithinDays');
    const lastSentOlderThanDays = olderRaw ? Number(olderRaw) : undefined;
    const lastSentWithinDays = withinRaw ? Number(withinRaw) : undefined;
    const search = sp.get('search') || undefined;
    const limit = sp.get('limit') ? Number(sp.get('limit')) : 200;
    const offset = sp.get('offset') ? Number(sp.get('offset')) : 0;

    const [result, bestTimeToSend, setting] = await Promise.all([
      queryLeads({
        campaignId,
        responseStatus,
        replySpeedClass,
        dncFilter,
        lastSentOlderThanDays: Number.isFinite(lastSentOlderThanDays) ? lastSentOlderThanDays : undefined,
        lastSentWithinDays: Number.isFinite(lastSentWithinDays) ? lastSentWithinDays : undefined,
        search,
        limit,
        offset,
      }),
      getBestTimeToSendInsights(),
      prisma.systemSetting
        .findUnique({ where: { id: 'default' }, select: { dncOptOutKeywords: true } })
        .catch(() => null),
    ]);

    return NextResponse.json({
      success: true,
      ...result,
      bestTimeToSend,
      dncOptOutKeywords: setting?.dncOptOutKeywords || DEFAULT_OPT_OUT_KEYWORDS,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load leads' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'toggle-dnc') {
      const target = String(body.phone || body.leadId || '').trim();
      if (!target) {
        return NextResponse.json({ success: false, error: 'phone or leadId is required' }, { status: 400 });
      }
      const isDnc = Boolean(body.isDnc);
      const reason = String(body.reason || 'manual').slice(0, 120);
      const updated = await setLeadDnc(target, isDnc, reason, 'manual', body.defaultCountryCode || '20');
      return NextResponse.json({ success: true, ...updated });
    }

    if (action === 'update-keywords') {
      const keywords = String(body.dncOptOutKeywords || '').trim();
      await prisma.systemSetting.upsert({
        where: { id: 'default' },
        update: { dncOptOutKeywords: keywords || DEFAULT_OPT_OUT_KEYWORDS },
        create: { id: 'default', dncOptOutKeywords: keywords || DEFAULT_OPT_OUT_KEYWORDS },
      });
      return NextResponse.json({
        success: true,
        dncOptOutKeywords: keywords || DEFAULT_OPT_OUT_KEYWORDS,
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update lead settings' },
      { status: 500 }
    );
  }
}
