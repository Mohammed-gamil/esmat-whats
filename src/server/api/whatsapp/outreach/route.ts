import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireValidLicense } from "@/lib/license/guard";
import { syncChatsFromGateway } from "@/services/openwa-sync-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const { searchParams } = new URL(req.url);
    const forceSync = searchParams.get("sync") === "1";
    // Pull live chats + inbound replies from OpenWA (throttled every 12s unless ?sync=1).
    // Automatically updates My Leads response status and Auto-DNC even if a webhook was missed.
    const syncResult = await syncChatsFromGateway({ force: forceSync }).catch(() => null);

    const filter = (searchParams.get("filter") || "").trim().toLowerCase();
    const status = (searchParams.get("status") || "").trim().toLowerCase();
    const tag = (searchParams.get("tag") || "").trim();
    const q = (searchParams.get("q") || searchParams.get("search") || "").trim();

    const now = new Date();
    const andConditions: Record<string, unknown>[] = [];

    if (status && status !== "all") {
      andConditions.push({ status });
    }

    if (filter === "unread") {
      andConditions.push({ unreadCount: { gt: 0 } });
    } else if (filter === "needs_human" || filter === "human") {
      andConditions.push({
        OR: [{ isHumanHandled: true }, { aiPausedUntil: { gt: now } }],
      });
    } else if (filter === "ai_active") {
      andConditions.push({
        isHumanHandled: false,
        status: { not: "closed" },
        OR: [{ aiPausedUntil: null }, { aiPausedUntil: { lte: now } }],
      });
    } else if (filter === "qualified") {
      andConditions.push({
        OR: [{ status: "qualified" }, { leadScore: { gte: 60 } }],
      });
    }

    if (tag) {
      andConditions.push({ tags: { contains: tag } });
    }

    if (q) {
      andConditions.push({
        OR: [
          { recipientName: { contains: q } },
          { contactPhone: { contains: q } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : undefined;

    const rawOutreaches = await prisma.whatsAppOutreach.findMany({
      where,
      include: {
        messages: { orderBy: { createdAt: "asc" } },
        session: true,
      },
      orderBy: { updatedAt: "desc" },
    });

    // Exact tag token match if tag filter was provided + normalize CRM fields
    const outreaches = rawOutreaches
      .filter((o) => {
        if (!tag) return true;
        const tokens = (o.tags || "")
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        return tokens.includes(tag.toLowerCase());
      })
      .map((o) => ({
        ...o,
        tags: o.tags || "",
        unreadCount: o.unreadCount ?? 0,
        isHumanHandled: Boolean(o.isHumanHandled),
        aiPausedUntil: o.aiPausedUntil || null,
        leadScore: o.leadScore ?? 0,
      }));

    return NextResponse.json({ success: true, outreaches, syncResult });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch outreaches" },
      { status: 500 }
    );
  }
}
