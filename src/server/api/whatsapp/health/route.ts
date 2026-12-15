import { NextRequest, NextResponse } from 'next/server';
import { OpenWaHealthMonitor } from '@/services/openwa-health-monitor';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const force = req.nextUrl.searchParams.get('refresh') === '1';
    const monitor = OpenWaHealthMonitor.getInstance();
    monitor.start();
    const health = await monitor.getHealth(force);
    return NextResponse.json({ success: true, ...health });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        status: 'disconnected',
        gatewayReachable: false,
        connectedSessions: 0,
        totalSessions: 0,
        lastCheckedAt: new Date().toISOString(),
        consecutiveFailures: 1,
        reconnectAttempt: 0,
        lastError: error?.message || 'Health check failed',
      },
      { status: 500 }
    );
  }
}
