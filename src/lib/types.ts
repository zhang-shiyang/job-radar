export type RecruitType = 'campus' | 'intern' | 'social' | 'unknown';

export type EducationLevel = 'college' | 'bachelor' | 'master' | 'phd' | 'unlimited';

export type JobTrackStatus =
  | 'todo'
  | 'applied'
  | 'written_test'
  | 'interview'
  | 'offer'
  | 'closed'
  | 'ignored';

export interface RawJob {
  sourceId: string;
  sourceName: string;
  externalId: string;
  company: string;
  title: string;
  department?: string;
  recruitType: RecruitType;
  education?: EducationLevel;
  educationRaw?: string;
  salary?: string;
  cities: string;
  applyUrl: string;
  description?: string;
  requirement?: string;
  tags?: string[];
  publishedAt?: string;
}

export interface JobRecord {
  id: string;
  sourceId: string;
  sourceName: string;
  externalId: string;
  company: string;
  title: string;
  department: string;
  recruitType: RecruitType;
  education: EducationLevel;
  salary: string;
  cities: string;
  applyUrl: string;
  description: string;
  requirement: string;
  tags: string[];
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  isActive: boolean;
  missedSyncCount: number;
  matchScore: number;
  matchedKeywords: string[];
  status: JobTrackStatus;
  referralCode: string;
  notes: string;
  appliedAt: string | null;
  updatedAt: string;
  /** Derived flags computed against current Beijing date */
  isNewToday?: boolean;
  isRecent3Days?: boolean;
}

export interface CompanyGroup {
  company: string;
  companyTier: 'bigtech' | 'soe' | 'unicorn' | 'sme';
  jobCount: number;
  newTodayCount: number;
  maxScore: number;
  cities: string[];
  recruitTypes: RecruitType[];
  educations: EducationLevel[];
  sources: string[];
  latestDate: string | null;
  trackedCount: number;
  topJobs: Array<{
    id: string;
    title: string;
    matchScore: number;
    recruitType: RecruitType;
    education: EducationLevel;
    salary: string;
    applyUrl: string;
  }>;
}

export interface UserProfile {
  keywords: string[];
  preferredCities: string[];
  excludeKeywords: string[];
  autoSyncDaily: boolean;
  lastAutoSyncDate: string | null;
}

export interface SourceSyncStat {
  sourceId: string;
  sourceName: string;
  ok: boolean;
  fetched: number;
  newCount: number;
  durationMs: number;
  error?: string;
}

export interface SyncRunRecord {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  triggerType: 'auto' | 'manual' | 'cli';
  status: 'running' | 'success' | 'partial' | 'failed';
  totalFetched: number;
  newJobs: number;
  updatedJobs: number;
  expiredJobs: number;
  sourceStats: SourceSyncStat[];
  errorMessage: string | null;
}

export interface DashboardSummary {
  totalActive: number;
  totalCompanies: number;
  newToday: number;
  recent3Days: number;
  highMatch: number;
  bachelorOkCount: number;
  expiredCount: number;
  trackedCounts: Record<JobTrackStatus, number>;
  sourceCounts: Array<{ sourceId: string; sourceName: string; count: number }>;
  lastSync: SyncRunRecord | null;
}
