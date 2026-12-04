import { NextResponse } from 'next/server';
import axios from 'axios';
import { WhatsAppService } from '@/services/whatsapp-service';
import { requireValidLicense } from '@/lib/license/guard';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const settings = await WhatsAppService.getSettings();
    const apiKey = WhatsAppService.getOpenWaApiKey(settings.apiKey);
    const headers = WhatsAppService.getHeaders(apiKey);
    const base = WhatsAppService.normalizeGatewayUrl(settings.gatewayUrl);

    const listRes = await axios.get(`${base}/api/sessions`, { headers, timeout: 8000 });
    const sessions = Array.isArray(listRes.data) ? listRes.data : [];

    const details = [];
    let syncedCount = 0;
    for (const sess of sessions) {
      const id = sess.id || sess.name;
      if (!id) continue;
      const result = await WhatsAppService.ensureSessionWebhook(id);
      if (result.registered) syncedCount += 1;
      details.push({ session: sess.name || id, ...result });
    }

    return NextResponse.json({
      success: true,
      totalSessions: sessions.length,
      syncedCount,
      webhookUrl: WhatsAppService.getWebhookCallbackUrl(),
      details,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to sync OpenWA webhooks' },
      { status: 500 }
    );
  }
}
