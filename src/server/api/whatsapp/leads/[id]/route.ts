import { NextRequest, NextResponse } from 'next/server';
import { getLeadDetail } from '@/lib/lead-profile-store';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const lead = await getLeadDetail(decodeURIComponent(id));
    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, lead });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load lead detail' },
      { status: 500 }
    );
  }
}
