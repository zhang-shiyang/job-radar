import { NextRequest, NextResponse } from 'next/server';
import { getUserProfile, updateUserProfile } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ profile: getUserProfile() });
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      keywords?: string[];
      preferredCities?: string[];
      excludeKeywords?: string[];
      autoSyncDaily?: boolean;
    };
    const profile = updateUserProfile({
      keywords: Array.isArray(body.keywords)
        ? body.keywords.map((s) => s.trim()).filter(Boolean)
        : undefined,
      preferredCities: Array.isArray(body.preferredCities)
        ? body.preferredCities.map((s) => s.trim()).filter(Boolean)
        : undefined,
      excludeKeywords: Array.isArray(body.excludeKeywords)
        ? body.excludeKeywords.map((s) => s.trim()).filter(Boolean)
        : undefined,
      autoSyncDaily: typeof body.autoSyncDaily === 'boolean' ? body.autoSyncDaily : undefined,
    });
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '更新配置失败' },
      { status: 500 }
    );
  }
}
