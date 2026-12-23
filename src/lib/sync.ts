import { createSyncRun, finishSyncRun, upsertJobsForSource } from './db';
import { ALL_SOURCES } from './sources';
import type { SourceSyncStat } from './types';

let activeSyncPromise: Promise<SyncExecutionResult> | null = null;

export interface SyncExecutionResult {
  runId: number;
  status: 'success' | 'partial' | 'failed';
  totalFetched: number;
  newJobs: number;
  updatedJobs: number;
  expiredJobs: number;
  sourceStats: SourceSyncStat[];
}

export async function runFullSync(
  triggerType: 'auto' | 'manual' | 'cli' = 'manual'
): Promise<SyncExecutionResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = executeSync(triggerType).finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

async function executeSync(
  triggerType: 'auto' | 'manual' | 'cli'
): Promise<SyncExecutionResult> {
  const runId = createSyncRun(triggerType);
  let totalFetched = 0;
  let newJobs = 0;
  let updatedJobs = 0;
  let expiredJobs = 0;

  const stats: SourceSyncStat[] = await Promise.all(
    ALL_SOURCES.map(async (adapter) => {
      const start = Date.now();
      try {
        const rawJobs = await adapter.fetchJobs();
        const upsert = upsertJobsForSource(adapter.id, rawJobs, {
          markMissingAsExpired: rawJobs.length >= 5,
        });
        totalFetched += rawJobs.length;
        newJobs += upsert.newCount;
        updatedJobs += upsert.updatedCount;
        expiredJobs += upsert.expiredCount;

        return {
          sourceId: adapter.id,
          sourceName: adapter.name,
          ok: true,
          fetched: rawJobs.length,
          newCount: upsert.newCount,
          durationMs: Date.now() - start,
        };
      } catch (err) {
        return {
          sourceId: adapter.id,
          sourceName: adapter.name,
          ok: false,
          fetched: 0,
          newCount: 0,
          durationMs: Date.now() - start,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  const okCount = stats.filter((s) => s.ok).length;
  const status: 'success' | 'partial' | 'failed' =
    okCount === stats.length ? 'success' : okCount > 0 ? 'partial' : 'failed';

  const errorMessage =
    stats
      .filter((s) => !s.ok)
      .map((s) => `${s.sourceName}: ${s.error}`)
      .join(' | ') || undefined;

  finishSyncRun(runId, {
    status,
    totalFetched,
    newJobs,
    updatedJobs,
    expiredJobs,
    sourceStats: stats,
    errorMessage,
  });

  return {
    runId,
    status,
    totalFetched,
    newJobs,
    updatedJobs,
    expiredJobs,
    sourceStats: stats,
  };
}
