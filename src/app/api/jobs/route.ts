import { NextRequest, NextResponse } from 'next/server';
import {
  getDashboardSummary,
  queryCompanyGroups,
  queryJobs,
  updateJobTracking,
  upsertJobsForSource,
} from '@/lib/db';
import { parseFragmentedJdText } from '@/lib/importer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const view = sp.get('view') || 'jobs';
    const commonParams = {
      q: sp.get('q') || undefined,
      company: sp.get('company') || undefined,
      sourceId: sp.get('sourceId') || undefined,
      recruitType: sp.get('recruitType') || undefined,
      education: sp.get('education') || undefined,
      status: sp.get('status') || undefined,
      city: sp.get('city') || undefined,
      freshness: (sp.get('freshness') as 'all' | 'today' | '3days' | 'expired') || 'all',
      minScore: sp.get('minScore') ? Number(sp.get('minScore')) : undefined,
      sort: (sp.get('sort') as 'score' | 'newest' | 'company') || 'score',
      includeIgnored: sp.get('includeIgnored') === '1',
      limit: sp.get('limit') ? Number(sp.get('limit')) : 100,
      offset: sp.get('offset') ? Number(sp.get('offset')) : 0,
    };

    const summary = getDashboardSummary();

    if (view === 'companies') {
      const companyRes = queryCompanyGroups({
        ...commonParams,
        companyTier: sp.get('companyTier') || undefined,
      });
      return NextResponse.json({ ...companyRes, summary });
    }

    const result = queryJobs(commonParams);
    return NextResponse.json({ ...result, summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '查询失败' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      text?: string;
      company?: string;
      applyUrl?: string;
      referralCode?: string;
    };
    const parsed = parseFragmentedJdText(body.text || '', body.company || '', body.applyUrl || '');
    if (parsed.length === 0) {
      return NextResponse.json({ error: '未能解析出有效岗位信息，请检查粘贴内容' }, { status: 400 });
    }

    const upsert = upsertJobsForSource(
      'manual_import',
      parsed.map((p) => p.job),
      { markMissingAsExpired: false }
    );

    for (const item of parsed) {
      const code = body.referralCode?.trim() || item.referralCode;
      if (code) {
        updateJobTracking(`${item.job.sourceId}:${item.job.externalId}`, {
          referralCode: code,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      parsedCount: parsed.length,
      newCount: upsert.newCount,
      updatedCount: upsert.updatedCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '导入失败' },
      { status: 500 }
    );
  }
}
