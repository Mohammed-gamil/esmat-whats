import { NextRequest, NextResponse } from "next/server";
import { WhatsAppService } from "@/services/whatsapp-service";
import { requireValidLicense } from "@/lib/license/guard";

export async function GET() {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const sessions = await WhatsAppService.getSessions();
    return NextResponse.json({ success: true, sessions });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch sessions" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const lic = await requireValidLicense();
    if (!lic.valid) return lic.response;

    const body = await req.json().catch(() => ({}));
    const sessionId = body.sessionId || "sales-agent-1";
    const session = await WhatsAppService.startSession(sessionId);
    return NextResponse.json({ success: true, session });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to start session" },
      { status: 500 }
    );
  }
}
