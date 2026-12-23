import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PROFILE,
  getBeijingDateString,
  inferCompanyTier,
  inferEducation,
  isSameBeijingDay,
  isWithinDays,
  scoreJob,
} from './scoring';
import type {
  CompanyGroup,
  DashboardSummary,
  EducationLevel,
  JobRecord,
  JobTrackStatus,
  RawJob,
  RecruitType,
  SourceSyncStat,
  SyncRunRecord,
  UserProfile,
} from './types';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'job-radar.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      external_id TEXT NOT NULL,
      company TEXT NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT '',
      recruit_type TEXT NOT NULL DEFAULT 'unknown',
      education TEXT NOT NULL DEFAULT 'unlimited',
      salary TEXT NOT NULL DEFAULT '',
      cities TEXT NOT NULL DEFAULT '',
      apply_url TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      requirement TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      published_at TEXT,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      missed_sync_count INTEGER NOT NULL DEFAULT 0,
      match_score INTEGER NOT NULL DEFAULT 0,
      matched_keywords_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'todo',
      referral_code TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      applied_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(source_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_active_score ON jobs(is_active, match_score DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_first_seen ON jobs(first_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

    CREATE TABLE IF NOT EXISTS profile_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      keywords_json TEXT NOT NULL,
      preferred_cities_json TEXT NOT NULL,
      exclude_keywords_json TEXT NOT NULL,
      auto_sync_daily INTEGER NOT NULL DEFAULT 1,
      last_auto_sync_date TEXT
    );

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      trigger_type TEXT NOT NULL,
      status TEXT NOT NULL,
      total_fetched INTEGER NOT NULL DEFAULT 0,
      new_jobs INTEGER NOT NULL DEFAULT 0,
      updated_jobs INTEGER NOT NULL DEFAULT 0,
      expired_jobs INTEGER NOT NULL DEFAULT 0,
      source_stats_json TEXT NOT NULL DEFAULT '[]',
      error_message TEXT
    );
  `);

  // Safe schema migration for existing databases
  const cols = db.prepare('PRAGMA table_info(jobs)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  let migratedEducation = false;
  if (!colNames.has('education')) {
    db.exec("ALTER TABLE jobs ADD COLUMN education TEXT NOT NULL DEFAULT 'unlimited';");
    migratedEducation = true;
  }
  if (!colNames.has('salary')) {
    db.exec("ALTER TABLE jobs ADD COLUMN salary TEXT NOT NULL DEFAULT '';");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_jobs_education ON jobs(education);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_jobs_company ON jobs(company);');

  if (migratedEducation) {
    backfillEducation(db);
  }

  const row = db.prepare('SELECT id FROM profile_settings WHERE id = 1').get();
  if (!row) {
    db.prepare(
      `INSERT INTO profile_settings (id, keywords_json, preferred_cities_json, exclude_keywords_json, auto_sync_daily, last_auto_sync_date)
       VALUES (1, ?, ?, ?, ?, NULL)`
    ).run(
      JSON.stringify(DEFAULT_PROFILE.keywords),
      JSON.stringify(DEFAULT_PROFILE.preferredCities),
      JSON.stringify(DEFAULT_PROFILE.excludeKeywords),
      DEFAULT_PROFILE.autoSyncDaily ? 1 : 0
    );
  }
}

function backfillEducation(db: DatabaseSync) {
  const rows = db
    .prepare('SELECT id, title, requirement, description FROM jobs')
    .all() as Array<Record<string, unknown>>;
  const stmt = db.prepare('UPDATE jobs SET education = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const edu = inferEducation(
        '',
        String(r.title || ''),
        String(r.requirement || ''),
        String(r.description || '')
      );
      stmt.run(edu, String(r.id));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getUserProfile(): UserProfile {
  const db = getDb();
  const row = db.prepare('SELECT * FROM profile_settings WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  if (!row) return { ...DEFAULT_PROFILE };
  return {
    keywords: safeParseJson<string[]>(row.keywords_json, DEFAULT_PROFILE.keywords),
    preferredCities: safeParseJson<string[]>(row.preferred_cities_json, DEFAULT_PROFILE.preferredCities),
    excludeKeywords: safeParseJson<string[]>(row.exclude_keywords_json, DEFAULT_PROFILE.excludeKeywords),
    autoSyncDaily: Boolean(row.auto_sync_daily),
    lastAutoSyncDate: (row.last_auto_sync_date as string | null) ?? null,
  };
}

export function updateUserProfile(patch: Partial<UserProfile>): UserProfile {
  const db = getDb();
  const current = getUserProfile();
  const next: UserProfile = {
    keywords: patch.keywords ?? current.keywords,
    preferredCities: patch.preferredCities ?? current.preferredCities,
    excludeKeywords: patch.excludeKeywords ?? current.excludeKeywords,
    autoSyncDaily: patch.autoSyncDaily ?? current.autoSyncDaily,
    lastAutoSyncDate:
      patch.lastAutoSyncDate !== undefined ? patch.lastAutoSyncDate : current.lastAutoSyncDate,
  };

  db.prepare(
    `UPDATE profile_settings
     SET keywords_json = ?, preferred_cities_json = ?, exclude_keywords_json = ?, auto_sync_daily = ?, last_auto_sync_date = ?
     WHERE id = 1`
  ).run(
    JSON.stringify(next.keywords),
    JSON.stringify(next.preferredCities),
    JSON.stringify(next.excludeKeywords),
    next.autoSyncDaily ? 1 : 0,
    next.lastAutoSyncDate
  );

  if (patch.keywords || patch.preferredCities || patch.excludeKeywords) {
    rescoreAllJobs(next);
  }

  return next;
}

export function rescoreAllJobs(profile?: UserProfile): number {
  const db = getDb();
  const activeProfile = profile ?? getUserProfile();
  const rows = db
    .prepare(
      'SELECT id, title, company, department, cities, recruit_type, description, requirement, tags_json FROM jobs'
    )
    .all() as Array<Record<string, unknown>>;

  const updateStmt = db.prepare(
    'UPDATE jobs SET match_score = ?, matched_keywords_json = ? WHERE id = ?'
  );

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const { score, matchedKeywords } = scoreJob(
        {
          title: String(r.title || ''),
          company: String(r.company || ''),
          department: String(r.department || ''),
          cities: String(r.cities || ''),
          recruitType: (r.recruit_type as RecruitType) || 'unknown',
          description: String(r.description || ''),
          requirement: String(r.requirement || ''),
          tags: safeParseJson<string[]>(r.tags_json, []),
        },
        activeProfile
      );
      updateStmt.run(score, JSON.stringify(matchedKeywords), String(r.id));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return rows.length;
}

function mapRowToJob(row: Record<string, unknown>, todayStr: string): JobRecord {
  const firstSeenAt = String(row.first_seen_at);
  const publishedAt = (row.published_at as string | null) ?? null;
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    sourceName: String(row.source_name),
    externalId: String(row.external_id),
    company: String(row.company),
    title: String(row.title),
    department: String(row.department || ''),
    recruitType: (row.recruit_type as RecruitType) || 'unknown',
    education: (row.education as EducationLevel) || 'unlimited',
    salary: String(row.salary || ''),
    cities: String(row.cities || ''),
    applyUrl: String(row.apply_url),
    description: String(row.description || ''),
    requirement: String(row.requirement || ''),
    tags: safeParseJson<string[]>(row.tags_json, []),
    publishedAt,
    firstSeenAt,
    lastSeenAt: String(row.last_seen_at),
    isActive: Number(row.is_active) === 1,
    missedSyncCount: Number(row.missed_sync_count || 0),
    matchScore: Number(row.match_score || 0),
    matchedKeywords: safeParseJson<string[]>(row.matched_keywords_json, []),
    status: (row.status as JobTrackStatus) || 'todo',
    referralCode: String(row.referral_code || ''),
    notes: String(row.notes || ''),
    appliedAt: (row.applied_at as string | null) ?? null,
    updatedAt: String(row.updated_at),
    isNewToday: isSameBeijingDay(firstSeenAt, todayStr) || isSameBeijingDay(publishedAt, todayStr),
    isRecent3Days: isWithinDays(firstSeenAt, 3) || isWithinDays(publishedAt, 3),
  };
}

export interface UpsertBatchResult {
  newCount: number;
  updatedCount: number;
  expiredCount: number;
}

export function upsertJobsForSource(
  sourceId: string,
  rawJobs: RawJob[],
  options: { markMissingAsExpired?: boolean } = {}
): UpsertBatchResult {
  const db = getDb();
  const profile = getUserProfile();
  const now = new Date().toISOString();

  const seenIds = new Set<string>();
  let newCount = 0;
  let updatedCount = 0;

  const existingStmt = db.prepare('SELECT id FROM jobs WHERE id = ?');
  const insertStmt = db.prepare(`
    INSERT INTO jobs (
      id, source_id, source_name, external_id, company, title, department,
      recruit_type, education, salary, cities, apply_url, description, requirement, tags_json,
      published_at, first_seen_at, last_seen_at, is_active, missed_sync_count,
      match_score, matched_keywords_json, status, referral_code, notes, applied_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, 'todo', '', '', NULL, ?)
  `);
  const updateStmt = db.prepare(`
    UPDATE jobs SET
      source_name = ?,
      company = ?,
      title = ?,
      department = ?,
      recruit_type = ?,
      education = CASE WHEN ? != 'unlimited' THEN ? ELSE education END,
      salary = CASE WHEN length(?) > 0 THEN ? ELSE salary END,
      cities = ?,
      apply_url = ?,
      description = CASE WHEN length(?) > 0 THEN ? ELSE description END,
      requirement = CASE WHEN length(?) > 0 THEN ? ELSE requirement END,
      tags_json = ?,
      published_at = COALESCE(?, published_at),
      last_seen_at = ?,
      is_active = 1,
      missed_sync_count = 0,
      match_score = ?,
      matched_keywords_json = ?,
      updated_at = ?
    WHERE id = ?
  `);

  db.exec('BEGIN');
  try {
    for (const item of rawJobs) {
      const id = `${item.sourceId}:${item.externalId}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const { score, matchedKeywords } = scoreJob(item, profile);
      const education =
        item.education ||
        inferEducation(item.educationRaw || '', item.title, item.requirement || '', item.description || '');
      const salary = item.salary || '';
      const exists = existingStmt.get(id);

      if (!exists) {
        insertStmt.run(
          id,
          item.sourceId,
          item.sourceName,
          item.externalId,
          item.company,
          item.title,
          item.department || '',
          item.recruitType,
          education,
          salary,
          item.cities || '全国/未注明',
          item.applyUrl,
          item.description || '',
          item.requirement || '',
          JSON.stringify(item.tags || []),
          item.publishedAt || null,
          now,
          now,
          score,
          JSON.stringify(matchedKeywords),
          now
        );
        newCount++;
      } else {
        const desc = item.description || '';
        const req = item.requirement || '';
        updateStmt.run(
          item.sourceName,
          item.company,
          item.title,
          item.department || '',
          item.recruitType,
          education,
          education,
          salary,
          salary,
          item.cities || '全国/未注明',
          item.applyUrl,
          desc,
          desc,
          req,
          req,
          JSON.stringify(item.tags || []),
          item.publishedAt || null,
          now,
          score,
          JSON.stringify(matchedKeywords),
          now,
          id
        );
        updatedCount++;
      }
    }

    let expiredCount = 0;
    if (options.markMissingAsExpired && seenIds.size > 0) {
      const activeRows = db
        .prepare('SELECT id, missed_sync_count FROM jobs WHERE source_id = ? AND is_active = 1')
        .all(sourceId) as Array<{ id: string; missed_sync_count: number }>;

      const missStmt = db.prepare(
        'UPDATE jobs SET missed_sync_count = ?, is_active = ?, updated_at = ? WHERE id = ?'
      );

      for (const row of activeRows) {
        if (!seenIds.has(row.id)) {
          const nextMissed = Number(row.missed_sync_count || 0) + 1;
          const nextActive = nextMissed >= 3 ? 0 : 1;
          if (nextActive === 0) expiredCount++;
          missStmt.run(nextMissed, nextActive, now, row.id);
        }
      }
    }

    db.exec('COMMIT');
    return { newCount, updatedCount, expiredCount };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export interface QueryJobsParams {
  q?: string;
  company?: string;
  sourceId?: string;
  recruitType?: string;
  education?: string; // 'all' | 'bachelor_ok' | 'bachelor' | 'master' | 'phd' | 'unlimited'
  status?: string;
  city?: string;
  freshness?: 'all' | 'today' | '3days' | 'expired';
  minScore?: number;
  sort?: 'score' | 'newest' | 'company';
  includeIgnored?: boolean;
  limit?: number;
  offset?: number;
}

function buildWhereClause(params: QueryJobsParams, todayStr: string): {
  whereSql: string;
  bind: Array<string | number>;
} {
  const where: string[] = [];
  const bind: Array<string | number> = [];

  if (params.freshness === 'expired') {
    where.push('is_active = 0');
  } else {
    where.push('is_active = 1');
  }

  if (!params.includeIgnored && params.status !== 'ignored') {
    where.push("status != 'ignored'");
  }

  if (params.company && params.company.trim()) {
    where.push('company = ?');
    bind.push(params.company.trim());
  }

  if (params.q && params.q.trim()) {
    const like = `%${params.q.trim()}%`;
    where.push(
      '(title LIKE ? OR company LIKE ? OR department LIKE ? OR cities LIKE ? OR description LIKE ? OR requirement LIKE ? OR notes LIKE ?)'
    );
    bind.push(like, like, like, like, like, like, like);
  }

  if (params.sourceId && params.sourceId !== 'all') {
    where.push('source_id = ?');
    bind.push(params.sourceId);
  }

  if (params.recruitType && params.recruitType !== 'all') {
    where.push('recruit_type = ?');
    bind.push(params.recruitType);
  }

  if (params.education && params.education !== 'all') {
    if (params.education === 'bachelor_ok') {
      where.push("education IN ('bachelor', 'college', 'unlimited')");
    } else {
      where.push('education = ?');
      bind.push(params.education);
    }
  }

  if (params.status && params.status !== 'all') {
    where.push('status = ?');
    bind.push(params.status);
  }

  if (params.city && params.city !== 'all') {
    where.push('cities LIKE ?');
    bind.push(`%${params.city}%`);
  }

  if (typeof params.minScore === 'number' && params.minScore > 0) {
    where.push('match_score >= ?');
    bind.push(params.minScore);
  }

  if (params.freshness === 'today') {
    const startUtc = new Date(`${todayStr}T00:00:00+08:00`).toISOString();
    where.push('(first_seen_at >= ? OR published_at >= ?)');
    bind.push(startUtc, todayStr);
  } else if (params.freshness === '3days') {
    const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    where.push('(first_seen_at >= ? OR published_at >= ?)');
    bind.push(cutoff, cutoff.slice(0, 10));
  }

  return {
    whereSql: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    bind,
  };
}

export function queryJobs(params: QueryJobsParams = {}): { jobs: JobRecord[]; total: number } {
  const db = getDb();
  const todayStr = getBeijingDateString();
  const { whereSql, bind } = buildWhereClause(params, todayStr);

  let orderSql = 'ORDER BY match_score DESC, COALESCE(published_at, first_seen_at) DESC';
  if (params.sort === 'newest') {
    orderSql = 'ORDER BY COALESCE(published_at, first_seen_at) DESC, match_score DESC';
  } else if (params.sort === 'company') {
    orderSql = 'ORDER BY company ASC, match_score DESC';
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM jobs ${whereSql}`)
    .get(...bind) as { cnt: number };

  const limit = Math.min(250, Math.max(1, params.limit ?? 80));
  const offset = Math.max(0, params.offset ?? 0);

  const rows = db
    .prepare(`SELECT * FROM jobs ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
    .all(...bind, limit, offset) as Array<Record<string, unknown>>;

  return {
    jobs: rows.map((r) => mapRowToJob(r, todayStr)),
    total: Number(countRow?.cnt || 0),
  };
}

export function queryCompanyGroups(
  params: QueryJobsParams & { companyTier?: string } = {}
): { companies: CompanyGroup[]; totalCompanies: number; totalJobs: number } {
  const db = getDb();
  const todayStr = getBeijingDateString();
  const { whereSql, bind } = buildWhereClause({ ...params, company: undefined }, todayStr);

  const rows = db
    .prepare(
      `SELECT id, company, title, recruit_type, education, salary, cities, source_name,
              apply_url, tags_json, published_at, first_seen_at, match_score, status
       FROM jobs ${whereSql}
       ORDER BY match_score DESC, COALESCE(published_at, first_seen_at) DESC`
    )
    .all(...bind) as Array<Record<string, unknown>>;

  const map = new Map<
    string,
    {
      company: string;
      tags: Set<string>;
      jobCount: number;
      newTodayCount: number;
      maxScore: number;
      cities: Set<string>;
      recruitTypes: Set<RecruitType>;
      educations: Set<EducationLevel>;
      sources: Set<string>;
      latestDate: string | null;
      trackedCount: number;
      topJobs: CompanyGroup['topJobs'];
    }
  >();

  for (const r of rows) {
    const company = String(r.company || '未知企业');
    const score = Number(r.match_score || 0);
    const publishedAt = (r.published_at as string | null) ?? null;
    const firstSeenAt = String(r.first_seen_at);
    const dateKey = publishedAt || firstSeenAt;
    const isToday = isSameBeijingDay(firstSeenAt, todayStr) || isSameBeijingDay(publishedAt, todayStr);
    const recruitType = (r.recruit_type as RecruitType) || 'unknown';
    const education = (r.education as EducationLevel) || 'unlimited';
    const status = String(r.status || 'todo');
    const tags = safeParseJson<string[]>(r.tags_json, []);

    let g = map.get(company);
    if (!g) {
      g = {
        company,
        tags: new Set<string>(),
        jobCount: 0,
        newTodayCount: 0,
        maxScore: score,
        cities: new Set<string>(),
        recruitTypes: new Set<RecruitType>(),
        educations: new Set<EducationLevel>(),
        sources: new Set<string>(),
        latestDate: dateKey,
        trackedCount: 0,
        topJobs: [],
      };
      map.set(company, g);
    }

    g.jobCount++;
    if (isToday) g.newTodayCount++;
    if (score > g.maxScore) g.maxScore = score;
    if (dateKey && (!g.latestDate || dateKey > g.latestDate)) g.latestDate = dateKey;
    if (['applied', 'written_test', 'interview', 'offer'].includes(status)) {
      g.trackedCount++;
    }
    g.recruitTypes.add(recruitType);
    g.educations.add(education);
    g.sources.add(String(r.source_name || ''));
    for (const t of tags) g.tags.add(t);

    const cityParts = String(r.cities || '')
      .split(/[\/,，、\s]+/)
      .map((s) => s.trim())
      .filter((s) => s && s !== '全国' && s !== '未注明');
    for (const c of cityParts.slice(0, 4)) g.cities.add(c);

    if (g.topJobs.length < 3) {
      g.topJobs.push({
        id: String(r.id),
        title: String(r.title),
        matchScore: score,
        recruitType,
        education,
        salary: String(r.salary || ''),
        applyUrl: String(r.apply_url),
      });
    }
  }

  let list: CompanyGroup[] = Array.from(map.values()).map((g) => ({
    company: g.company,
    companyTier: inferCompanyTier(g.company, Array.from(g.tags)),
    jobCount: g.jobCount,
    newTodayCount: g.newTodayCount,
    maxScore: g.maxScore,
    cities: Array.from(g.cities).slice(0, 6),
    recruitTypes: Array.from(g.recruitTypes),
    educations: Array.from(g.educations),
    sources: Array.from(g.sources),
    latestDate: g.latestDate,
    trackedCount: g.trackedCount,
    topJobs: g.topJobs,
  }));

  if (params.companyTier && params.companyTier !== 'all') {
    list = list.filter((c) => c.companyTier === params.companyTier);
  }

  if (params.sort === 'newest') {
    list.sort((a, b) => (b.latestDate || '').localeCompare(a.latestDate || '') || b.maxScore - a.maxScore);
  } else if (params.sort === 'company') {
    list.sort((a, b) => a.company.localeCompare(b.company, 'zh-CN'));
  } else {
    list.sort((a, b) => b.maxScore - a.maxScore || b.jobCount - a.jobCount);
  }

  const totalJobs = list.reduce((acc, c) => acc + c.jobCount, 0);
  return {
    companies: list,
    totalCompanies: list.length,
    totalJobs,
  };
}

export function updateJobTracking(
  id: string,
  patch: {
    status?: JobTrackStatus;
    referralCode?: string;
    notes?: string;
  }
): JobRecord | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? (existing.status as JobTrackStatus);
  const nextReferral =
    patch.referralCode !== undefined ? patch.referralCode : String(existing.referral_code || '');
  const nextNotes = patch.notes !== undefined ? patch.notes : String(existing.notes || '');
  let nextAppliedAt = (existing.applied_at as string | null) ?? null;

  if (
    patch.status &&
    ['applied', 'written_test', 'interview', 'offer'].includes(patch.status) &&
    !nextAppliedAt
  ) {
    nextAppliedAt = now;
  }

  db.prepare(
    `UPDATE jobs SET status = ?, referral_code = ?, notes = ?, applied_at = ?, updated_at = ? WHERE id = ?`
  ).run(nextStatus, nextReferral, nextNotes, nextAppliedAt, now, id);

  const updated = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Record<string, unknown>;
  return mapRowToJob(updated, getBeijingDateString());
}

export function createSyncRun(triggerType: 'auto' | 'manual' | 'cli'): number {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(`INSERT INTO sync_runs (started_at, trigger_type, status) VALUES (?, ?, 'running')`)
    .run(now, triggerType);
  return Number(res.lastInsertRowid);
}

export function finishSyncRun(
  runId: number,
  data: {
    status: 'success' | 'partial' | 'failed';
    totalFetched: number;
    newJobs: number;
    updatedJobs: number;
    expiredJobs: number;
    sourceStats: SourceSyncStat[];
    errorMessage?: string;
  }
): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE sync_runs SET
      finished_at = ?,
      status = ?,
      total_fetched = ?,
      new_jobs = ?,
      updated_jobs = ?,
      expired_jobs = ?,
      source_stats_json = ?,
      error_message = ?
     WHERE id = ?`
  ).run(
    now,
    data.status,
    data.totalFetched,
    data.newJobs,
    data.updatedJobs,
    data.expiredJobs,
    JSON.stringify(data.sourceStats),
    data.errorMessage || null,
    runId
  );

  if (data.status === 'success' || data.status === 'partial') {
    updateUserProfile({ lastAutoSyncDate: getBeijingDateString() });
  }
}

export function getLatestSyncRun(): SyncRunRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1')
    .get() as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: Number(row.id),
    startedAt: String(row.started_at),
    finishedAt: (row.finished_at as string | null) ?? null,
    triggerType: row.trigger_type as 'auto' | 'manual' | 'cli',
    status: row.status as 'running' | 'success' | 'partial' | 'failed',
    totalFetched: Number(row.total_fetched || 0),
    newJobs: Number(row.new_jobs || 0),
    updatedJobs: Number(row.updated_jobs || 0),
    expiredJobs: Number(row.expired_jobs || 0),
    sourceStats: safeParseJson<SourceSyncStat[]>(row.source_stats_json, []),
    errorMessage: (row.error_message as string | null) ?? null,
  };
}

export function getDashboardSummary(): DashboardSummary {
  const db = getDb();
  const todayStr = getBeijingDateString();
  const todayStartUtc = new Date(`${todayStr}T00:00:00+08:00`).toISOString();
  const cutoff3d = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();

  const totalActive = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored'")
        .get() as { c: number }
    )?.c || 0
  );
  const totalCompanies = Number(
    (
      db
        .prepare(
          "SELECT COUNT(DISTINCT company) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored'"
        )
        .get() as { c: number }
    )?.c || 0
  );
  const newToday = Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored' AND (first_seen_at >= ? OR published_at >= ?)"
        )
        .get(todayStartUtc, todayStr) as { c: number }
    )?.c || 0
  );
  const recent3Days = Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored' AND (first_seen_at >= ? OR published_at >= ?)"
        )
        .get(cutoff3d, cutoff3d.slice(0, 10)) as { c: number }
    )?.c || 0
  );
  const highMatch = Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored' AND match_score >= 40"
        )
        .get() as { c: number }
    )?.c || 0
  );
  const bachelorOkCount = Number(
    (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored' AND education IN ('bachelor', 'college', 'unlimited')"
        )
        .get() as { c: number }
    )?.c || 0
  );
  const expiredCount = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM jobs WHERE is_active = 0').get() as { c: number })?.c || 0
  );

  const trackedCounts: Record<JobTrackStatus, number> = {
    todo: 0,
    applied: 0,
    written_test: 0,
    interview: 0,
    offer: 0,
    closed: 0,
    ignored: 0,
  };
  const statusRows = db
    .prepare('SELECT status, COUNT(*) AS c FROM jobs WHERE is_active = 1 GROUP BY status')
    .all() as Array<{ status: JobTrackStatus; c: number }>;
  for (const r of statusRows) {
    if (r.status in trackedCounts) trackedCounts[r.status] = Number(r.c || 0);
  }

  const sourceRows = db
    .prepare(
      "SELECT source_id, source_name, COUNT(*) AS c FROM jobs WHERE is_active = 1 AND status != 'ignored' GROUP BY source_id, source_name ORDER BY c DESC"
    )
    .all() as Array<{ source_id: string; source_name: string; c: number }>;

  return {
    totalActive,
    totalCompanies,
    newToday,
    recent3Days,
    highMatch,
    bachelorOkCount,
    expiredCount,
    trackedCounts,
    sourceCounts: sourceRows.map((s) => ({
      sourceId: s.source_id,
      sourceName: s.source_name,
      count: Number(s.c || 0),
    })),
    lastSync: getLatestSyncRun(),
  };
}
