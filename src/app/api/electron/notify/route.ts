import { NextRequest, NextResponse } from 'next/server';
import { sendDesktopNotification } from '@/lib/electron-notifier';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, message, type } = body;

    if (!title || !message) {
      return NextResponse.json({ error: 'Missing title or message' }, { status: 400 });
    }

    const sent = await sendDesktopNotification({
      title,
      body: message,
      type: type || 'info',
    });

    return NextResponse.json({ success: true, deliveredToDesktop: sent });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
