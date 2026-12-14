import { NextRequest, NextResponse } from 'next/server';
import { WhatsAppAiAgent } from '@/domain/whatsapp/ai-agent';
import { requireValidLicense } from '@/lib/license/guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const body = await req.json().catch(() => ({}));
    const message = String(body.message || '').trim();
    if (!message) {
      return NextResponse.json({ success: false, error: 'Message is required' }, { status: 400 });
    }

    const history = Array.isArray(body.history) ? body.history : [];
    const override = body.settings
      ? {
          ...body.settings,
          faqRulesJson: Array.isArray(body.settings.faqRules)
            ? JSON.stringify(body.settings.faqRules)
            : body.settings.faqRulesJson,
        }
      : undefined;

    const decision = await WhatsAppAiAgent.simulateReply(message, history, override);

    return NextResponse.json({
      success: true,
      decision,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Simulation failed' },
      { status: 400 }
    );
  }
}
