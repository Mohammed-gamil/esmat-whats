import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto-vault";
import { addToDnc } from "@/lib/dnc-store";
import { LlmClient, LlmConfig, LlmMessage, LlmProviderId } from "@/lib/llm-client";
import { ConversationMemory } from "./conversation-memory";
import { AiAgentDecision, LeadProfileContext } from "./types";
import { trackEvent } from "@/lib/telemetry";

export interface FaqRule {
  id?: string;
  keywords: string[];
  reply: string;
  enabled?: boolean;
  attachmentUrl?: string;
}

export interface AutoReplyRuntimeConfig {
  llmProvider: LlmProviderId;
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  llmTemperature: number;
  llmMaxTokens: number;
  llmFallbackProvider: string;
  llmFallbackModel: string;
  llmFallbackApiKey: string;
  llmCustomPrompt: string;
  systemPrompt: string;
  businessName: string;
  businessDescription: string;
  businessKnowledgeBase: string;
  aiTone: string;
  aiLanguage: string;
  maxHistoryTurns: number;
  activeHoursEnabled: boolean;
  activeHoursStart: string;
  activeHoursEnd: string;
  outsideHoursMessage: string;
  faqRulesJson: string;
  handoverKeywords: string;
}

const TONE_MAP: Record<string, string> = {
  friendly_professional: "Warm, concise, helpful, and professional.",
  casual_egyptian: "Natural, friendly Egyptian conversational style without slang overload.",
  formal_executive: "Formal, crisp, executive B2B communication.",
  sales_closer: "Persuasive, benefit-driven, always guiding toward booking or buying.",
  support_specialist: "Patient, clear, step-by-step customer support specialist.",
};

export function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function isWithinActiveHours(
  startHHMM: string,
  endHHMM: string,
  now: Date = new Date()
): boolean {
  const parseMins = (hhmm: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const start = parseMins(startHHMM);
  const end = parseMins(endHHMM);
  if (start === null || end === null) return true;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  // Overnight window (e.g. 20:00 -> 04:00)
  return cur >= start || cur <= end;
}

export function matchFaqRule(incomingBody: string, faqRulesJson: string): FaqRule | null {
  if (!faqRulesJson || !incomingBody.trim()) return null;
  let rules: FaqRule[];
  try {
    const parsed = JSON.parse(faqRulesJson);
    if (!Array.isArray(parsed)) return null;
    rules = parsed;
  } catch {
    return null;
  }

  const normalized = incomingBody.toLowerCase().trim();
  for (const rule of rules) {
    if (rule.enabled === false || !rule.reply?.trim() || !Array.isArray(rule.keywords)) continue;
    const matched = rule.keywords.some((kw) => {
      const cleanKw = String(kw || "").toLowerCase().trim();
      return cleanKw.length >= 2 && normalized.includes(cleanKw);
    });
    if (matched) return rule;
  }
  return null;
}

export function matchHandoverKeyword(incomingBody: string, handoverKeywordsCsv: string): boolean {
  if (!handoverKeywordsCsv?.trim() || !incomingBody.trim()) return false;
  const normalized = incomingBody.toLowerCase();
  return handoverKeywordsCsv
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2)
    .some((kw) => normalized.includes(kw));
}

function calcScoreDelta(body: string): number {
  let delta = 0;
  if (/price|cost|pricing|how much|rate|plan|سعر|تكلفة|بكام|أسعار/i.test(body)) delta += 25;
  if (/demo|call|meeting|book|schedule|order|buy|\binterested\b|مكالمة|مواعيد|موافق|تم|عرض|طلب|شراء/i.test(body)) delta += 35;
  if (/yes|sure|sounds good|نعم|تمام|صح/i.test(body)) delta += 15;
  return Math.min(delta, 50);
}

function extractAttachmentUrl(rawText: string): { text: string; attachmentUrl?: string } {
  const match = /\[ATTACHMENT:\s*(https?:\/\/[^\s\]]+)\s*\]/i.exec(rawText);
  if (!match) return { text: rawText };
  return {
    text: rawText.replace(match[0], "").trim(),
    attachmentUrl: match[1].trim(),
  };
}

function sanitizeReply(rawText: string): string {
  return rawText
    .replace(/\[insert [^\]]+\]/gi, "")
    .replace(/\[[^\]]{1,40}\]/g, "")
    .trim();
}

export function classifyInboundSentiment(incomingBody: string): "positive" | "negative" | undefined {
  const strippedForNeg = incomingBody
    .replace(/\b(?:no\s+(?:problem|worries|issue|issues|doubt|rush|big\s+deal)|not\s+a\s+problem)\b/gi, "")
    .replace(/لا\s*(?:مشكلة|مشكله|بأس|تقلق|يوجد\s*مشكلة|شكر\s*على\s*واجب)/g, "");

  if (
    /\b(?:not interested|no thanks|no thank you|unsubscribe|don'?t contact|do not contact|please remove|remove me|opt\s*out)\b|^\s*(?:no|nope|stop)\s*[!.]*$|(?:^|\s)لا(?:\s|$|[.!؟،])|مش مهتم|غير مهتم|إلغاء|توقف/i.test(
      strippedForNeg
    )
  ) {
    return "negative";
  }

  if (
    /call|demo|schedule|yes|sure|sounds good|no problem|no worries|لا مشكلة|لا مشكله|\binterested\b|book|order|مكالمة|مواعيد|تم|موافق/i.test(
      incomingBody
    )
  ) {
    return "positive";
  }

  return undefined;
}

export function buildOptimizedSystemPrompt(
  cfg: Partial<AutoReplyRuntimeConfig>,
  leadContext?: LeadProfileContext | null,
  conversationSummary?: string | null,
  arabicInput?: boolean
): string {
  const parts: string[] = [];

  if (cfg.businessName?.trim()) {
    parts.push(`Business: ${cfg.businessName.trim()}`);
  }
  if (cfg.businessDescription?.trim()) {
    parts.push(`About: ${cfg.businessDescription.trim()}`);
  }

  const baseRole =
    cfg.systemPrompt?.trim() ||
    "You are a concise, helpful WhatsApp assistant. Answer accurately using the knowledge base below and keep replies under 3 short sentences suitable for WhatsApp.";
  parts.push(`Role & Instructions:\n${baseRole}`);

  const toneDesc = TONE_MAP[cfg.aiTone || "friendly_professional"] || TONE_MAP.friendly_professional;
  let langInstruction = arabicInput
    ? "Reply in natural Arabic matching the user's dialect."
    : "Reply in the same language as the user's latest message.";
  if (cfg.aiLanguage === "ar") langInstruction = "Always reply in natural Arabic.";
  else if (cfg.aiLanguage === "en") langInstruction = "Always reply in clear English.";
  parts.push(`Tone: ${toneDesc} ${langInstruction}`);

  if (cfg.businessKnowledgeBase?.trim()) {
    parts.push(`Knowledge Base (facts, prices, FAQs):\n${cfg.businessKnowledgeBase.trim()}`);
  }

  if (cfg.llmCustomPrompt?.trim()) {
    parts.push(`Additional Rules:\n${cfg.llmCustomPrompt.trim()}`);
  }

  if (leadContext) {
    const leadLines = [
      leadContext.recipientName && leadContext.recipientName !== "Lead" ? `Name: ${leadContext.recipientName}` : "",
      leadContext.companyName ? `Company: ${leadContext.companyName}` : "",
      leadContext.sector ? `Sector: ${leadContext.sector}` : "",
      leadContext.jobTitle ? `Role: ${leadContext.jobTitle}` : "",
      leadContext.signals ? `Signals: ${leadContext.signals}` : "",
    ].filter(Boolean);
    if (leadLines.length > 0) {
      parts.push(`Contact Context: ${leadLines.join(" | ")}`);
    }
    if (leadContext.dossierPrompt?.trim()) {
      parts.push(`Lead Dossier & Instructions:\n${leadContext.dossierPrompt.trim()}`);
    }
  }

  if (conversationSummary?.trim()) {
    parts.push(`Earlier Conversation Summary:\n${conversationSummary.trim()}`);
  }

  parts.push("WhatsApp Formatting: Keep replies natural, scannable, concise (no markdown tables or placeholder brackets).");

  return parts.join("\n\n");
}

async function loadRuntimeConfig(): Promise<AutoReplyRuntimeConfig> {
  const [waSetting, sysSetting] = await Promise.all([
    prisma.whatsAppSetting.findUnique({ where: { id: "default" } }).catch(() => null),
    prisma.systemSetting.findUnique({ where: { id: "default" } }).catch(() => null),
  ]);

  const rawKey =
    decryptSecret(sysSetting?.llmApiKey) ||
    process.env.OPENAI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    "";

  const rawFallbackKey = decryptSecret(sysSetting?.llmFallbackApiKey);

  return {
    llmProvider: ((sysSetting?.llmProvider || "openai") as LlmProviderId),
    llmApiKey: rawKey,
    llmModel: sysSetting?.llmModel || "gpt-4o-mini",
    llmBaseUrl: sysSetting?.llmBaseUrl || "",
    llmTemperature: sysSetting?.llmTemperature ?? 0.4,
    llmMaxTokens: sysSetting?.llmMaxTokens ?? 250,
    llmFallbackProvider: sysSetting?.llmFallbackProvider || "",
    llmFallbackModel: sysSetting?.llmFallbackModel || "",
    llmFallbackApiKey: rawFallbackKey,
    llmCustomPrompt: sysSetting?.llmCustomPrompt || "",
    systemPrompt: waSetting?.systemPrompt || "",
    businessName: sysSetting?.businessName || "",
    businessDescription: sysSetting?.businessDescription || "",
    businessKnowledgeBase: sysSetting?.businessKnowledgeBase || "",
    aiTone: sysSetting?.aiTone || "friendly_professional",
    aiLanguage: sysSetting?.aiLanguage || "auto",
    maxHistoryTurns: sysSetting?.maxHistoryTurns ?? 12,
    activeHoursEnabled: sysSetting?.activeHoursEnabled ?? false,
    activeHoursStart: sysSetting?.activeHoursStart || "09:00",
    activeHoursEnd: sysSetting?.activeHoursEnd || "22:00",
    outsideHoursMessage: sysSetting?.outsideHoursMessage || "",
    faqRulesJson: sysSetting?.faqRulesJson || "[]",
    handoverKeywords: sysSetting?.handoverKeywords ?? "agent,human,support,موظف,خدمة العملاء,بشري",
  };
}

export class WhatsAppAiAgent {
  static async generateReply(
    outreachId: string,
    incomingBody: string,
    now: Date = new Date()
  ): Promise<AiAgentDecision> {
    const cfg = await loadRuntimeConfig();
    return this.executePipeline(cfg, incomingBody, { outreachId, now });
  }

  static async simulateReply(
    incomingBody: string,
    history: LlmMessage[] = [],
    overrideCfg?: Partial<AutoReplyRuntimeConfig>
  ): Promise<AiAgentDecision> {
    const base = await loadRuntimeConfig();
    const merged: AutoReplyRuntimeConfig = {
      ...base,
      ...overrideCfg,
      llmApiKey:
        overrideCfg?.llmApiKey && !overrideCfg.llmApiKey.includes("••••")
          ? overrideCfg.llmApiKey
          : base.llmApiKey,
      llmFallbackApiKey:
        overrideCfg?.llmFallbackApiKey && !overrideCfg.llmFallbackApiKey.includes("••••")
          ? overrideCfg.llmFallbackApiKey
          : base.llmFallbackApiKey,
    };
    return this.executePipeline(merged, incomingBody, { historyOverride: history, dryRun: true });
  }

  private static async executePipeline(
    cfg: AutoReplyRuntimeConfig,
    incomingBody: string,
    opts: {
      outreachId?: string;
      historyOverride?: LlmMessage[];
      dryRun?: boolean;
      now?: Date;
    }
  ): Promise<AiAgentDecision> {
    const arabicInput = isArabicText(incomingBody);
    const scoreDelta = calcScoreDelta(incomingBody);

    // Tier 0a: Active hours check (0 tokens)
    if (cfg.activeHoursEnabled && !isWithinActiveHours(cfg.activeHoursStart, cfg.activeHoursEnd, opts.now)) {
      const awayMsg =
        cfg.outsideHoursMessage.trim() ||
        (arabicInput
          ? `شكراً لتواصلك! ساعات العمل لدينا من ${cfg.activeHoursStart} إلى ${cfg.activeHoursEnd}. سنرد عليك فور بدء الدوام.`
          : `Thanks for reaching out! Our team is available ${cfg.activeHoursStart}–${cfg.activeHoursEnd}. We'll reply as soon as we're back.`);
      return {
        action: "REPLY",
        response: awayMsg,
        source: "guardrail",
        tokensUsed: 0,
      };
    }

    // Tier 0b: Human handover keywords (0 tokens)
    if (matchHandoverKeyword(incomingBody, cfg.handoverKeywords)) {
      if (!opts.dryRun) {
        void trackEvent("ai_friction", { handover: true });
      }
      if (!opts.dryRun && opts.outreachId) {
        await prisma.whatsAppOutreach
          .update({ where: { id: opts.outreachId }, data: { isHumanHandled: true } })
          .catch(() => {});
      }
      const handoverMsg = arabicInput
        ? "تم تحويل محادثتك لأحد ممثلي خدمة العملاء وسيتواصل معك في أقرب وقت."
        : "I'm connecting you with a human team member now—they'll reply shortly!";
      return {
        action: "HUMAN_TAKEOVER",
        response: handoverMsg,
        source: "guardrail",
        tokensUsed: 0,
        sentiment: "neutral",
      };
    }

    // Tier 0c: Explicit opt-out (0 tokens)
    if (
      /\b(?:not interested|no thanks|no thank you|unsubscribe|don'?t contact|do not contact|please remove|remove me|opt\s*out)\b|^\s*stop\s*[!.]*$|مش مهتم|غير مهتم|إلغاء|توقف/i.test(
        incomingBody
      )
    ) {
      if (!opts.dryRun) {
        void trackEvent("ai_friction", { optOut: true, negativeSentiment: true });
      }
      if (!opts.dryRun && opts.outreachId) {
        const outreachRow = await prisma.whatsAppOutreach
          .findUnique({ where: { id: opts.outreachId }, select: { contactPhone: true } })
          .catch(() => null);
        if (outreachRow?.contactPhone) {
          const sys = await prisma.systemSetting
            .findUnique({ where: { id: "default" }, select: { defaultCountryCode: true } })
            .catch(() => null);
          await addToDnc(
            outreachRow.contactPhone,
            "opt_out_reply",
            "ai_auto",
            sys?.defaultCountryCode || "20"
          ).catch(() => {});
        }
        await prisma.whatsAppOutreach
          .update({
            where: { id: opts.outreachId },
            data: { isHumanHandled: true, status: "closed", sentiment: "negative" },
          })
          .catch(() => {});
      }
      return {
        action: "REPLY",
        response: arabicInput
          ? "تم الفهم، شكراً لوقتك! لن نزعجك مرة أخرى."
          : "Understood—thanks for your time! We won't follow up further.",
        sentiment: "negative",
        intent: "opt_out",
        source: "guardrail",
        tokensUsed: 0,
      };
    }

    // Tier 1: Zero-token FAQ fast-path
    const faqHit = matchFaqRule(incomingBody, cfg.faqRulesJson);
    if (faqHit) {
      if (!opts.dryRun) {
        void trackEvent("ai_reply", { isFaq: true, provider: "faq" });
      }
      const faqAttachment = faqHit.attachmentUrl?.trim() || undefined;
      return {
        action: "REPLY",
        response: faqHit.reply.trim(),
        attachmentUrl: faqAttachment,
        sendBrochure: Boolean(faqAttachment),
        sentiment: "positive",
        leadScore: scoreDelta,
        source: "faq",
        tokensUsed: 0,
      };
    }

    // Tier 2: Optimized BYOK LLM completion
    const hasKey = Boolean(cfg.llmApiKey?.trim()) || cfg.llmProvider === "ollama";
    if (!hasKey) {
      if (!opts.dryRun) {
        void trackEvent("ai_friction", { errorFallback: true });
      }
      return {
        action: "IGNORE",
        response: "",
        source: "fallback",
        tokensUsed: 0,
      };
    }

    let history: LlmMessage[] = opts.historyOverride || [];
    let leadContext: LeadProfileContext | null = null;
    let outreachSummary: string | null = null;

    if (!opts.dryRun && opts.outreachId) {
      const [hist, ctx, outreachRow] = await Promise.all([
        ConversationMemory.getHistory(opts.outreachId, Math.max(2, cfg.maxHistoryTurns)),
        ConversationMemory.buildLeadContext(opts.outreachId),
        prisma.whatsAppOutreach
          .findUnique({ where: { id: opts.outreachId }, select: { conversationSummary: true } })
          .catch(() => null),
      ]);
      history = hist;
      leadContext = ctx;
      outreachSummary = outreachRow?.conversationSummary || null;
    }

    const systemPrompt = buildOptimizedSystemPrompt(cfg, leadContext, outreachSummary, arabicInput);

    // Ensure the latest user turn isn't duplicated if history already ends with it
    const turns: LlmMessage[] = [...history];
    const lastTurn = turns[turns.length - 1];
    if (!lastTurn || lastTurn.role !== "user" || lastTurn.content.trim() !== incomingBody.trim()) {
      turns.push({ role: "user", content: incomingBody });
    }

    const primaryCfg: LlmConfig = {
      provider: cfg.llmProvider,
      apiKey: cfg.llmApiKey,
      model: cfg.llmModel,
      baseUrl: cfg.llmBaseUrl,
      temperature: cfg.llmTemperature,
      maxTokens: cfg.llmMaxTokens,
    };

    const fallbackCfg: LlmConfig | null = cfg.llmFallbackProvider
      ? {
          provider: cfg.llmFallbackProvider as LlmProviderId,
          apiKey: cfg.llmFallbackApiKey,
          model: cfg.llmFallbackModel,
          temperature: cfg.llmTemperature,
          maxTokens: cfg.llmMaxTokens,
        }
      : null;

    const completion = await LlmClient.complete(primaryCfg, systemPrompt, turns, fallbackCfg);
    const extracted = extractAttachmentUrl(completion.text);
    const cleaned = sanitizeReply(extracted.text);
    const brochureRequested = /pdf|brochure|catalog|deck|profile|كتالوج|بروفايل|ملف/i.test(incomingBody);
    const configuredBrochureUrl = process.env.WHATSAPP_BROCHURE_URL?.trim() || undefined;
    const attachmentUrl = extracted.attachmentUrl || (brochureRequested ? configuredBrochureUrl : undefined);
    const totalTokens = completion.inputTokens + completion.outputTokens;

    if (!opts.dryRun) {
      void prisma.systemSetting
        .update({
          where: { id: "default" },
          data: {
            totalTokensUsed: { increment: totalTokens },
            totalRepliesSent: { increment: 1 },
          },
        })
        .catch(() => {});

      if (opts.outreachId) {
        void maybeUpdateRollingSummary(opts.outreachId, cfg.maxHistoryTurns, primaryCfg);
      }
    }

    const sentiment = classifyInboundSentiment(incomingBody);

    if (!opts.dryRun) {
      void trackEvent("ai_reply", { tokens: totalTokens, provider: completion.provider });
      if (sentiment === "negative") {
        void trackEvent("ai_friction", { negativeSentiment: true });
      }
    }

    return {
      action: "REPLY",
      response: cleaned,
      attachmentUrl,
      sendBrochure: Boolean(attachmentUrl),
      sentiment,
      leadScore: scoreDelta,
      source: "llm",
      tokensUsed: totalTokens,
      inputTokens: completion.inputTokens,
      outputTokens: completion.outputTokens,
      cachedTokens: completion.cachedTokens,
      latencyMs: completion.latencyMs,
      provider: completion.provider,
      model: completion.model,
    };
  }

  /**
   * Preserved for backwards-compatible unit tests and quick turn evaluation.
   */
  static async evaluateTurn(
    turns: Array<{ direction: string; body: string; createdAt: string }>,
    _leadProfile: { contactPhone: string; recipientName?: string }
  ): Promise<AiAgentDecision> {
    const isAr = turns.some((t) => /[\u0600-\u06FF]/.test(t.body));
    const isBrochure = turns.some((t) => /pdf|brochure|catalog|deck|profile|كتالوج|بروفايل|ملف/i.test(t.body));
    const text = isAr
      ? `أهلاً بك! سعداء بالتواصل معك. كيف يمكننا مساعدتك اليوم؟`
      : `Hello! Thank you for contacting us. How can we assist you today?`;
    return {
      action: "REPLY",
      response: text,
      replyText: text,
      sendBrochure: isBrochure,
      confidence: 0.95,
    };
  }
}

async function maybeUpdateRollingSummary(
  outreachId: string,
  maxHistoryTurns: number,
  llmCfg: LlmConfig
): Promise<void> {
  try {
    const count = await prisma.whatsAppMessage.count({ where: { outreachId } });
    if (count < maxHistoryTurns + 6 || count % 8 !== 0) return;

    const olderMessages = await prisma.whatsAppMessage.findMany({
      where: { outreachId },
      orderBy: { createdAt: "asc" },
      take: Math.max(4, count - maxHistoryTurns),
    });
    if (olderMessages.length < 4) return;

    const transcript = olderMessages
      .map((m) => `${m.direction === "inbound" ? "User" : "Assistant"}: ${m.body}`)
      .join("\n")
      .slice(0, 3000);

    const summaryRes = await LlmClient.complete(
      { ...llmCfg, maxTokens: 120, temperature: 0.2 },
      "Summarize the key facts, customer intent, and commitments from this WhatsApp conversation in 2 concise bullet points.",
      [{ role: "user", content: transcript }]
    );

    if (summaryRes.text) {
      await prisma.whatsAppOutreach.update({
        where: { id: outreachId },
        data: { conversationSummary: summaryRes.text.trim() },
      });
    }
  } catch {
    // Non-critical background optimization
  }
}
