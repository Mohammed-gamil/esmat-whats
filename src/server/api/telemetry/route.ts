import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { flushTelemetry, trackEvent } from '@/lib/telemetry';

const TelemetryPostSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('tab_visit'), tab: z.string().min(2).max(24) }),
  z.object({ event: z.literal('csv_import') }),
  z.object({ event: z.literal('csv_report_export') }),
  z.object({ event: z.literal('leads_export') }),
  z.object({ event: z.literal('session_disconnect') }),
  z.object({ event: z.literal('app_launch') }),
  z.object({ event: z.literal('dnc_manual_add') }),
  z.object({ event: z.literal('flush'), force: z.boolean().optional() }),
]);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = TelemetryPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: 'Invalid telemetry event payload' }, { status: 400 });
    }

    const payload = parsed.data;
    if (payload.event === 'flush') {
      const res = await flushTelemetry(Boolean(payload.force));
      return NextResponse.json({ success: true, ...res });
    }

    if (payload.event === 'tab_visit') {
      await trackEvent('tab_visit', { tab: payload.tab });
    } else {
      await trackEvent(payload.event);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to record telemetry' }, { status: 500 });
  }
}
