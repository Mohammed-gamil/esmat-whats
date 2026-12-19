import { NextRequest, NextResponse } from "next/server";
import { listActiveChats } from "@/lib/chat-store";
import { syncChatsFromGateway } from "@/services/openwa-sync-service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get("sync") === "1";
    const syncResult = await syncChatsFromGateway({ force }).catch(() => null);
    const chats = await listActiveChats(100);
    return NextResponse.json({ success: true, chats, syncResult });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
