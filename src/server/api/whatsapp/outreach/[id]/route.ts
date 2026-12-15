import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { WhatsAppService } from "@/services/whatsapp-service";
import { SendChatMessageSchema } from "@/domain/whatsapp/validation";
import { requireValidLicense } from "@/lib/license/guard";
import { trackEvent } from "@/lib/telemetry";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set([
  "queued",
  "sent",
  "delivered",
  "replied",
  "qualified",
  "closed",
  "failed",
]);

function normalizeTagsInput(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  const list = Array.isArray(raw)
    ? raw.map((t) => String(t).trim())
    : String(raw)
        .split(",")
        .map((t) => t.trim());
  const deduped = Array.from(new Set(list.filter(Boolean)));
  return deduped.join(",");
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Outreach ID is required" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const data: Record<string, unknown> = {};

    if (typeof body.isHumanHandled === "boolean") {
      data.isHumanHandled = body.isHumanHandled;
      // When resuming AI explicitly without a new future pause, clear temporary phone pause
      if (body.isHumanHandled === false && body.aiPausedUntil === undefined && body.pauseMinutes === undefined) {
        data.aiPausedUntil = null;
      }
    }

    if (body.aiPausedUntil === null || body.aiPausedUntil === "" || body.clearPause === true) {
      data.aiPausedUntil = null;
    } else if (typeof body.aiPausedUntil === "string") {
      const parsedDate = new Date(body.aiPausedUntil);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid aiPausedUntil timestamp" },
          { status: 400 }
        );
      }
      data.aiPausedUntil = parsedDate;
    } else if (typeof body.pauseMinutes === "number" && body.pauseMinutes > 0) {
      data.aiPausedUntil = new Date(Date.now() + body.pauseMinutes * 60_000);
    }

    const normalizedTags = normalizeTagsInput(body.tags);
    if (normalizedTags !== undefined) {
      data.tags = normalizedTags;
    }

    if (typeof body.status === "string") {
      const nextStatus = body.status.trim().toLowerCase();
      if (!ALLOWED_STATUSES.has(nextStatus)) {
        return NextResponse.json(
          { success: false, error: `Invalid status "${body.status}"` },
          { status: 400 }
        );
      }
      data.status = nextStatus;
    }

    if (body.markRead === true) {
      data.unreadCount = 0;
    } else if (typeof body.unreadCount === "number" && Number.isFinite(body.unreadCount)) {
      data.unreadCount = Math.max(0, Math.floor(body.unreadCount));
    }

    if (typeof body.leadScore === "number" && Number.isFinite(body.leadScore)) {
      data.leadScore = Math.max(0, Math.min(100, Math.round(body.leadScore)));
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid update fields provided" },
        { status: 400 }
      );
    }

    const existing = await prisma.whatsAppOutreach.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Conversation not found" },
        { status: 404 }
      );
    }

    const outreach = await prisma.whatsAppOutreach.update({
      where: { id },
      data,
      include: {
        messages: { orderBy: { createdAt: "asc" } },
        session: true,
      },
    });

    if (data.isHumanHandled === true && !existing.isHumanHandled) {
      void trackEvent("ai_friction", { manualTakeover: true });
    }

    return NextResponse.json({
      success: true,
      outreach: {
        ...outreach,
        tags: outreach.tags || "",
        unreadCount: outreach.unreadCount ?? 0,
        isHumanHandled: Boolean(outreach.isHumanHandled),
        aiPausedUntil: outreach.aiPausedUntil || null,
        leadScore: outreach.leadScore ?? 0,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update conversation" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const parsed = SendChatMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid message payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const existing = await prisma.whatsAppOutreach.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Conversation not found" },
        { status: 404 }
      );
    }

    const message = await WhatsAppService.sendMessage(id, parsed.data.message);
    void trackEvent("inbox_manual_reply");
    if (!existing.isHumanHandled) {
      void trackEvent("ai_friction", { manualTakeover: true });
    }

    // Human replied manually -> mark human takeover active and clear unread badge
    const outreach = await prisma.whatsAppOutreach.update({
      where: { id },
      data: {
        isHumanHandled: true,
        unreadCount: 0,
      },
      include: {
        messages: { orderBy: { createdAt: "asc" } },
        session: true,
      },
    });

    return NextResponse.json({
      success: true,
      message,
      outreach: {
        ...outreach,
        tags: outreach.tags || "",
        unreadCount: outreach.unreadCount ?? 0,
        isHumanHandled: Boolean(outreach.isHumanHandled),
        aiPausedUntil: outreach.aiPausedUntil || null,
        leadScore: outreach.leadScore ?? 0,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to send manual reply" },
      { status: 500 }
    );
  }
}
