import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { decryptSecret, isMaskedPlaceholder } from '@/lib/crypto-vault';
import { LlmClient, LlmProviderId } from '@/lib/llm-client';
import { requireValidLicense } from '@/lib/license/guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const body = await req.json().catch(() => ({}));
    const sys = await prisma.systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null);

    const provider = (body.llmProvider || sys?.llmProvider || 'openai') as LlmProviderId;
    const model = String(body.llmModel || sys?.llmModel || '').trim();
    const baseUrl = String(body.llmBaseUrl ?? sys?.llmBaseUrl ?? '').trim();

    let apiKey = '';
    if (body.llmApiKey && !isMaskedPlaceholder(body.llmApiKey)) {
      apiKey = String(body.llmApiKey).trim();
    } else {
      apiKey = decryptSecret(sys?.llmApiKey);
    }

    const result = await LlmClient.complete(
      {
        provider,
        apiKey,
        model,
        baseUrl,
        temperature: 0,
        maxTokens: 16,
        timeoutMs: 12000,
      },
      'You are a connectivity check. Reply with exactly: OK',
      [{ role: 'user', content: 'Ping' }]
    );

    return NextResponse.json({
      success: true,
      reply: result.text,
      latencyMs: result.latencyMs,
      provider: result.provider,
      model: result.model,
      tokens: result.inputTokens + result.outputTokens,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Connection test failed' },
      { status: 400 }
    );
  }
}
