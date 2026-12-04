import { encryptSecret, decryptSecret, maskSecret } from '../lib/crypto-vault';
import {
  isWithinActiveHours,
  matchFaqRule,
  matchHandoverKeyword,
  WhatsAppAiAgent,
} from '../domain/whatsapp/ai-agent';
import {
  coalesceInboundMessage,
  clearDebouncerForTesting,
  markAiSent,
  isRecentlyAiSent,
} from '../services/message-debouncer';

describe('BYOK LLM Auto-Reply Optimization', () => {
  afterEach(() => {
    clearDebouncerForTesting();
  });

  it('encrypts, decrypts, and masks API keys without exposing plaintext', () => {
    const raw = 'sk-proj-abc123456789xyz9988';
    const encrypted = encryptSecret(raw);
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain(raw);
    expect(decryptSecret(encrypted)).toBe(raw);
    expect(maskSecret(encrypted)).toBe('sk-pro••••••9988');
  });

  it('handles legacy plaintext keys transparently in decryptSecret', () => {
    expect(decryptSecret('AIzaSyLegacyPlainKey123')).toBe('AIzaSyLegacyPlainKey123');
  });

  it('matches zero-token FAQ rules case-insensitively', async () => {
    const faqJson = JSON.stringify([
      { id: '1', keywords: ['address', 'location', 'العنوان'], reply: 'Our office is in Maadi, Cairo.', enabled: true },
    ]);
    expect(matchFaqRule('Where is your LOCATION?', faqJson)?.reply).toBe('Our office is in Maadi, Cairo.');

    const sim = await WhatsAppAiAgent.simulateReply('ممكن اعرف العنوان؟', [], {
      faqRulesJson: faqJson,
      activeHoursEnabled: false,
      llmApiKey: '',
    });
    expect(sim.source).toBe('faq');
    expect(sim.tokensUsed).toBe(0);
    expect(sim.response).toBe('Our office is in Maadi, Cairo.');
  });

  it('triggers zero-token human handover on configured keywords', async () => {
    expect(matchHandoverKeyword('I want to talk to a human agent', 'agent,human,موظف')).toBe(true);
    const sim = await WhatsAppAiAgent.simulateReply('عايز اكلم موظف خدمة العملاء', [], {
      handoverKeywords: 'agent,human,موظف',
      activeHoursEnabled: false,
      llmApiKey: '',
    });
    expect(sim.action).toBe('HUMAN_TAKEOVER');
    expect(sim.tokensUsed).toBe(0);
  });

  it('validates active hours including overnight windows', () => {
    const noon = new Date('2026-12-04T12:00:00');
    const midnight = new Date('2026-12-04T23:30:00');
    expect(isWithinActiveHours('09:00', '22:00', noon)).toBe(true);
    expect(isWithinActiveHours('09:00', '22:00', midnight)).toBe(false);
    expect(isWithinActiveHours('20:00', '04:00', midnight)).toBe(true);
  });

  it('coalesces rapid multi-message bursts into one turn', async () => {
    const p1 = coalesceInboundMessage('chat-1', 'Hi', 40);
    const p2 = coalesceInboundMessage('chat-1', 'How much is plan A?', 40);
    const p3 = coalesceInboundMessage('chat-1', 'And delivery time?', 40);

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1).toBeNull();
    expect(r2).toBeNull();
    expect(r3).toBe('Hi\nHow much is plan A?\nAnd delivery time?');
  });

  it('distinguishes AI-sent outbound echoes from manual owner messages', () => {
    markAiSent('201001234567', 'Hello! Here are our prices.');
    expect(isRecentlyAiSent('201001234567@c.us', 'Hello! Here are our prices.')).toBe(true);
    expect(isRecentlyAiSent('201001234567@c.us', 'Hey, Mohammed here, calling you now')).toBe(false);
  });
});
