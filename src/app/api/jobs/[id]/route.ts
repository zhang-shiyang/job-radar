import { NextRequest, NextResponse } from 'next/server';
import { updateJobTracking } from '@/lib/db';
import type { JobTrackStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = (await req.json()) as {
      status?: JobTrackStatus;
      referralCode?: string;
      notes?: string;
    };

    const updated = updateJobTracking(decodedId, body);
    if (!updated) {
      return NextResponse.json({ error: '岗位不存在' }, { status: 404 });
    }
    return NextResponse.json({ job: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '更新失败' },
      { status: 500 }
    );
  }
}
