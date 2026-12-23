import { NextRequest, NextResponse } from 'next/server';
import { getLatestSyncRun, getUserProfile } from '@/lib/db';
import { getBeijingDateString } from '@/lib/scoring';
import { runFullSync } from '@/lib/sync';

export const dynamic = 'force-dynamic';

export async function GET() {
  const lastSync = getLatestSyncRun();
  const profile = getUserProfile();
  const today = getBeijingDateString();
  const needsDailySync = profile.autoSyncDaily && profile.lastAutoSyncDate !== today;
  return NextResponse.json({ lastSync, needsDailySync, today });
}

export async function POST(req: NextRequest) {
  try {
    let triggerType: 'auto' | 'manual' | 'cli' = 'manual';
    try {
      const body = (await req.json()) as { triggerType?: 'auto' | 'manual' | 'cli' };
      if (body?.triggerType) triggerType = body.triggerType;
    } catch {
      // empty body is fine
    }

    const result = await runFullSync(triggerType);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '同步失败' },
      { status: 500 }
    );
  }
}
