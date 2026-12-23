'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Radar,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  Search,
  ExternalLink,
  MapPin,
  Building2,
  Calendar,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Tag,
  StickyNote,
  Send,
  GraduationCap,
  LayoutGrid,
  List,
  X,
} from 'lucide-react';
import type {
  CompanyGroup,
  DashboardSummary,
  EducationLevel,
  JobRecord,
  JobTrackStatus,
  RecruitType,
  UserProfile,
} from '@/lib/types';
import ProfileModal from './ProfileModal';
import ImportModal from './ImportModal';

interface JobRadarClientProps {
  initialCompanies: CompanyGroup[];
  initialTotalCompanies: number;
  initialCompanyTotalJobs: number;
  initialJobs: JobRecord[];
  initialTotal: number;
  initialSummary: DashboardSummary;
  initialProfile: UserProfile;
  needsDailySync: boolean;
}

const STATUS_OPTIONS: Array<{ value: JobTrackStatus; label: string }> = [
  { value: 'todo', label: '待投递' },
  { value: 'applied', label: '已投递' },
  { value: 'written_test', label: '笔试中' },
  { value: 'interview', label: '面试中' },
  { value: 'offer', label: '已拿 Offer' },
  { value: 'closed', label: '流程结束' },
  { value: 'ignored', label: '暂不考虑' },
];

const RECRUIT_LABEL: Record<RecruitType, { text: string; cls: string }> = {
  intern: { text: '实习', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  campus: { text: '校招', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  social: { text: '社招', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  unknown: { text: '招聘', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
};

const EDUCATION_LABEL: Record<EducationLevel, { text: string; cls: string }> = {
  college: { text: '大专及以上', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  bachelor: { text: '本科及以上', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  master: { text: '硕士及以上', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  phd: { text: '仅限博士', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  unlimited: { text: '学历不限/未注明', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
};

const TIER_LABEL: Record<CompanyGroup['companyTier'], { text: string; cls: string }> = {
  bigtech: { text: '互联网大厂', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  unicorn: { text: '硬科技/独角兽', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  soe: { text: '国企/央企/院所', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  sme: { text: '中小/成长型企业', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '尚未同步';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export default function JobRadarClient({
  initialCompanies,
  initialTotalCompanies,
  initialCompanyTotalJobs,
  initialJobs,
  initialTotal,
  initialSummary,
  initialProfile,
  needsDailySync,
}: JobRadarClientProps) {
  // View mode: default to company-grouped view
  const [viewMode, setViewMode] = useState<'companies' | 'jobs'>('companies');

  const [companies, setCompanies] = useState<CompanyGroup[]>(initialCompanies);
  const [totalCompanies, setTotalCompanies] = useState<number>(initialTotalCompanies);
  const [companyTotalJobs, setCompanyTotalJobs] = useState<number>(initialCompanyTotalJobs);

  const [jobs, setJobs] = useState<JobRecord[]>(initialJobs);
  const [total, setTotal] = useState<number>(initialTotal);
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [profile, setProfile] = useState<UserProfile>(initialProfile);

  // Selected company drawer state
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);
  const [companyJobs, setCompanyJobs] = useState<JobRecord[]>([]);
  const [loadingCompanyJobs, setLoadingCompanyJobs] = useState(false);

  // Filters (default education = bachelor_ok so bachelor students avoid master/phd-only roles)
  const [q, setQ] = useState('');
  const [sourceId, setSourceId] = useState('all');
  const [recruitType, setRecruitType] = useState('all');
  const [education, setEducation] = useState('bachelor_ok');
  const [companyTier, setCompanyTier] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [city, setCity] = useState('all');
  const [freshness, setFreshness] = useState<'all' | 'today' | '3days' | 'expired'>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [sort, setSort] = useState<'score' | 'newest' | 'company'>('score');

  // UI States
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [showSourcesPanel, setShowSourcesPanel] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draftEdits, setDraftEdits] = useState<Record<string, { referralCode: string; notes: string }>>({});

  const autoSyncTriggeredRef = useRef(false);

  const buildSearchParams = useCallback(
    (extra: Record<string, string | undefined> = {}) => {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (sourceId !== 'all') sp.set('sourceId', sourceId);
      if (recruitType !== 'all') sp.set('recruitType', recruitType);
      if (education !== 'all') sp.set('education', education);
      if (companyTier !== 'all') sp.set('companyTier', companyTier);
      if (statusFilter !== 'all') sp.set('status', statusFilter);
      if (city !== 'all') sp.set('city', city);
      if (freshness !== 'all') sp.set('freshness', freshness);
      if (minScore > 0) sp.set('minScore', String(minScore));
      sp.set('sort', sort);
      for (const [k, v] of Object.entries(extra)) {
        if (v !== undefined) sp.set(k, v);
      }
      return sp;
    },
    [q, sourceId, recruitType, education, companyTier, statusFilter, city, freshness, minScore, sort]
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (viewMode === 'companies') {
        const sp = buildSearchParams({ view: 'companies' });
        const res = await fetch(`/api/jobs?${sp.toString()}`, { cache: 'no-store' });
        const data = (await res.json()) as {
          companies: CompanyGroup[];
          totalCompanies: number;
          totalJobs: number;
          summary: DashboardSummary;
        };
        if (res.ok) {
          setCompanies(data.companies);
          setTotalCompanies(data.totalCompanies);
          setCompanyTotalJobs(data.totalJobs);
          setSummary(data.summary);
        }
      } else {
        const sp = buildSearchParams({ view: 'jobs', limit: '100' });
        const res = await fetch(`/api/jobs?${sp.toString()}`, { cache: 'no-store' });
        const data = (await res.json()) as {
          jobs: JobRecord[];
          total: number;
          summary: DashboardSummary;
        };
        if (res.ok) {
          setJobs(data.jobs);
          setTotal(data.total);
          setSummary(data.summary);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [viewMode, buildSearchParams]);

  const fetchCompanyJobs = useCallback(
    async (companyName: string) => {
      setLoadingCompanyJobs(true);
      try {
        const sp = buildSearchParams({ view: 'jobs', company: companyName, limit: '200' });
        const res = await fetch(`/api/jobs?${sp.toString()}`, { cache: 'no-store' });
        const data = (await res.json()) as { jobs: JobRecord[] };
        if (res.ok) {
          setCompanyJobs(data.jobs);
        }
      } finally {
        setLoadingCompanyJobs(false);
      }
    },
    [buildSearchParams]
  );

  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchData();
      if (selectedCompany) {
        void fetchCompanyJobs(selectedCompany);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchData, fetchCompanyJobs, selectedCompany]);

  const openCompanyDrawer = (companyName: string) => {
    setSelectedCompany(companyName);
    setExpandedId(null);
    void fetchCompanyJobs(companyName);
  };

  const triggerSync = useCallback(
    async (triggerType: 'auto' | 'manual' = 'manual') => {
      if (syncing) return;
      setSyncing(true);
      setSyncBanner(
        triggerType === 'auto'
          ? '检测到今日尚未同步，正在后台拉取 15 个国内招聘活源...'
          : '正在并发拉取 15 个国内企业官网、24365中小企与校招活源...'
      );
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ triggerType }),
        });
        const data = (await res.json()) as {
          totalFetched?: number;
          newJobs?: number;
          updatedJobs?: number;
          expiredJobs?: number;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || '同步失败');
        setSyncBanner(
          `同步完成：抓回 ${data.totalFetched ?? 0} 条在招岗位（新增 ${data.newJobs ?? 0} 条 / 更新 ${
            data.updatedJobs ?? 0
          } 条 / 沉底已下架 ${data.expiredJobs ?? 0} 条）`
        );
        await fetchData();
        if (selectedCompany) await fetchCompanyJobs(selectedCompany);
      } catch (err) {
        setSyncBanner(`同步异常：${err instanceof Error ? err.message : '网络错误'}`);
      } finally {
        setSyncing(false);
      }
    },
    [syncing, fetchData, fetchCompanyJobs, selectedCompany]
  );

  useEffect(() => {
    if (autoSyncTriggeredRef.current) return;
    if (needsDailySync || initialSummary.totalActive === 0) {
      autoSyncTriggeredRef.current = true;
      void triggerSync('auto');
    }
  }, [needsDailySync, initialSummary.totalActive, triggerSync]);

  const handleUpdateJob = async (
    id: string,
    patch: { status?: JobTrackStatus; referralCode?: string; notes?: string }
  ) => {
    const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { job?: JobRecord };
    if (res.ok && data.job) {
      const updateList = (prev: JobRecord[]) =>
        prev
          .map((j) => (j.id === id ? data.job! : j))
          .filter((j) => !(statusFilter !== 'ignored' && j.status === 'ignored'));
      setJobs(updateList);
      setCompanyJobs(updateList);
      void fetchData();
    }
  };

  const quickSearchKw = encodeURIComponent(q.trim() || 'C++ 后端 实习');
  const externalSearchLinks = [
    { name: 'Boss直聘', url: `https://www.zhipin.com/web/geek/job?query=${quickSearchKw}` },
    { name: '牛客网', url: `https://www.nowcoder.com/jobs/intern/center?keyword=${quickSearchKw}` },
    { name: '实习僧', url: `https://www.shixiseng.com/interns?keyword=${quickSearchKw}` },
    { name: '脉脉招聘', url: `https://maimai.cn/web/search_center?type=job&query=${quickSearchKw}` },
    { name: '拉勾网', url: `https://www.lagou.com/wn/jobs?kd=${quickSearchKw}` },
    {
      name: '小红书内推',
      url: `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(
        (q.trim() || '2027届 C++ 后端') + ' 内推'
      )}`,
    },
  ];

  const trackedInProgressCount =
    (summary.trackedCounts.applied || 0) +
    (summary.trackedCounts.written_test || 0) +
    (summary.trackedCounts.interview || 0) +
    (summary.trackedCounts.offer || 0);

  const renderJobCard = (job: JobRecord, hideCompanyName = false) => {
    const isExpanded = expandedId === job.id;
    const recruitBadge = RECRUIT_LABEL[job.recruitType] || RECRUIT_LABEL.unknown;
    const eduBadge = EDUCATION_LABEL[job.education] || EDUCATION_LABEL.unlimited;
    const scoreClass =
      job.matchScore >= 70
        ? 'bg-emerald-600 text-white'
        : job.matchScore >= 40
          ? 'bg-blue-600 text-white'
          : 'bg-slate-200 text-slate-600';

    const draft = draftEdits[job.id] ?? {
      referralCode: job.referralCode,
      notes: job.notes,
    };

    return (
      <div
        key={job.id}
        className={`rounded-xl border bg-white transition ${
          !job.isActive
            ? 'border-slate-200 opacity-65'
            : job.matchScore >= 70
              ? 'border-emerald-200/90 shadow-2xs hover:border-emerald-300'
              : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                title="关键词画像匹配度"
                className={`inline-flex h-6 min-w-10 items-center justify-center rounded-md px-1.5 text-xs font-bold ${scoreClass}`}
              >
                {job.matchScore}分
              </span>

              {!hideCompanyName && (
                <button
                  onClick={() => openCompanyDrawer(job.company)}
                  className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 hover:text-blue-600"
                >
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  {job.company}
                </button>
              )}

              <a
                href={job.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-blue-700 hover:underline"
              >
                {job.title}
              </a>

              <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${recruitBadge.cls}`}>
                {recruitBadge.text}
              </span>

              <span className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[11px] font-medium ${eduBadge.cls}`}>
                <GraduationCap className="h-3 w-3" />
                {eduBadge.text}
              </span>

              {job.salary && (
                <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700">
                  {job.salary}
                </span>
              )}

              {job.isNewToday && job.isActive && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  今日新增
                </span>
              )}
              {!job.isNewToday && job.isRecent3Days && job.isActive && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                  近3天更新
                </span>
              )}
              {!job.isActive && (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  疑似已下架
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                {job.cities}
              </span>
              {job.department && <span className="truncate">{job.department}</span>}
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                {formatShortDate(job.publishedAt || job.firstSeenAt)}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                {job.sourceName}
              </span>
              {job.referralCode && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                  <Tag className="h-3 w-3" /> 内推码: {job.referralCode}
                </span>
              )}
            </div>

            {job.matchedKeywords.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {job.matchedKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700"
                  >
                    #{kw}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <select
              value={job.status}
              onChange={(e) =>
                void handleUpdateJob(job.id, { status: e.target.value as JobTrackStatus })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-600"
            >
              <Send className="h-3 w-3" />
              官网投递
            </a>

            <button
              onClick={() => {
                setExpandedId(isExpanded ? null : job.id);
                if (!draftEdits[job.id]) {
                  setDraftEdits((prev) => ({
                    ...prev,
                    [job.id]: { referralCode: job.referralCode, notes: job.notes },
                  }));
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              详情/备注
              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                {job.description && (
                  <div>
                    <h4 className="mb-1 text-xs font-semibold text-slate-700">岗位职责</h4>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-slate-600">
                      {job.description}
                    </p>
                  </div>
                )}
                {job.requirement && (
                  <div>
                    <h4 className="mb-1 text-xs font-semibold text-slate-700">任职要求</h4>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-slate-600">
                      {job.requirement}
                    </p>
                  </div>
                )}
                {!job.description && !job.requirement && (
                  <p className="text-xs text-slate-500">
                    该来源为精简直投清单，请点击右上角「官网投递」查看完整 JD 并直接网申。
                  </p>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <StickyNote className="h-3.5 w-3.5 text-blue-600" />
                  投递笔记 & 内推码
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">内推码</label>
                  <input
                    value={draft.referralCode}
                    onChange={(e) =>
                      setDraftEdits((prev) => ({
                        ...prev,
                        [job.id]: { ...draft, referralCode: e.target.value },
                      }))
                    }
                    placeholder="填写内推码或内推人"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">面经 / 进度备注</label>
                  <textarea
                    rows={3}
                    value={draft.notes}
                    onChange={(e) =>
                      setDraftEdits((prev) => ({
                        ...prev,
                        [job.id]: { ...draft, notes: e.target.value },
                      }))
                    }
                    placeholder="记录投递时间、笔试链接、一面考点..."
                    className="w-full rounded-lg border border-slate-200 p-2 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  onClick={() =>
                    void handleUpdateJob(job.id, {
                      referralCode: draft.referralCode,
                      notes: draft.notes,
                    })
                  }
                  className="w-full rounded-lg bg-blue-600 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  保存笔记
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-sm">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">JobRadar</h1>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  2027 届 · 本科友好 · {summary.totalCompanies} 家企业在招
                </span>
              </div>
              <button
                onClick={() => setShowSourcesPanel((v) => !v)}
                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800"
              >
                <Clock className="h-3 w-3" />
                <span>最近同步：{formatDateTime(summary.lastSync?.finishedAt || summary.lastSync?.startedAt)}</span>
                <span className="text-slate-300">·</span>
                <span className="font-medium text-blue-600">
                  查看 {summary.lastSync?.sourceStats?.length || 15} 个活源状态
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-600" />
              粘贴导入 JD
            </button>
            <button
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
              关键词画像 ({profile.keywords.length})
            </button>
            <button
              onClick={() => void triggerSync('manual')}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '全网拉取中...' : '立即全网同步'}
            </button>
          </div>
        </div>

        {syncBanner && (
          <div className="border-t border-blue-100 bg-blue-50/90 px-4 py-2 text-center text-xs font-medium text-blue-800">
            {syncBanner}
          </div>
        )}

        {showSourcesPanel && summary.lastSync?.sourceStats && (
          <div className="border-t border-slate-200 bg-slate-50/95 px-4 py-3">
            <div className="mx-auto max-w-7xl">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  最近一次同步各活源明细（共抓回 {summary.lastSync.totalFetched} 条，新增{' '}
                  {summary.lastSync.newJobs} 条）
                </span>
                <button
                  onClick={() => setShowSourcesPanel(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  收起
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {summary.lastSync.sourceStats.map((s) => (
                  <div
                    key={s.sourceId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      {s.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      )}
                      <span className="truncate font-medium text-slate-800">{s.sourceName}</span>
                    </div>
                    <span className="ml-2 shrink-0 text-[11px] text-slate-500">
                      {s.ok ? `${s.fetched}条` : '失败'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5 sm:px-6">
        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <button
            onClick={() => {
              setFreshness('all');
              setMinScore(0);
              setStatusFilter('all');
              setCompanyTier('all');
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              freshness === 'all' && minScore === 0 && statusFilter === 'all' && companyTier === 'all'
                ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-100'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-medium text-slate-500">在招企业 / 岗位</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {summary.totalCompanies}{' '}
              <span className="text-xs font-normal text-slate-400">家 · {summary.totalActive} 岗</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">大厂 / 中小企 / 国企全覆盖</div>
          </button>

          <button
            onClick={() => {
              setEducation('bachelor_ok');
              setFreshness('all');
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              education === 'bachelor_ok'
                ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-100'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-medium text-sky-700">
              <GraduationCap className="h-3.5 w-3.5" /> 本科可投岗位
            </div>
            <div className="mt-1 text-2xl font-bold text-sky-700">{summary.bachelorOkCount}</div>
            <div className="mt-0.5 text-[11px] text-sky-600/80">自动屏蔽仅限硕博岗位</div>
          </button>

          <button
            onClick={() => {
              setFreshness('today');
              setMinScore(0);
              setStatusFilter('all');
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              freshness === 'today'
                ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-100'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" /> 今日新增
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">{summary.newToday}</div>
            <div className="mt-0.5 text-[11px] text-emerald-600/80">当天首次发现或发布</div>
          </button>

          <button
            onClick={() => {
              setFreshness('all');
              setMinScore(40);
              setStatusFilter('all');
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              minScore >= 40
                ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-100'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-medium text-blue-700">高匹配推荐 (≥40分)</div>
            <div className="mt-1 text-2xl font-bold text-blue-700">{summary.highMatch}</div>
            <div className="mt-0.5 text-[11px] text-blue-600/80">精准命中 C++/后端画像</div>
          </button>

          <button
            onClick={() => {
              setFreshness('all');
              setMinScore(0);
              setStatusFilter(statusFilter === 'applied' ? 'all' : 'applied');
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              statusFilter !== 'all' && statusFilter !== 'todo'
                ? 'border-purple-500 bg-purple-50/50 ring-2 ring-purple-100'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-medium text-purple-700">投递跟进中</div>
            <div className="mt-1 text-2xl font-bold text-purple-700">{trackedInProgressCount}</div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              已投 {summary.trackedCounts.applied} · 笔试 {summary.trackedCounts.written_test} · 面试{' '}
              {summary.trackedCounts.interview}
            </div>
          </button>
        </section>

        {/* Search + Filters */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索公司名、岗位、城市、技术栈（如 C++、嵌入式、Linux、重庆、中科创达）..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pl-9 pr-4 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Education Filter */}
              <select
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                className="rounded-lg border border-sky-300 bg-sky-50/70 px-2.5 py-2 text-xs font-semibold text-sky-800 outline-none focus:border-sky-500"
              >
                <option value="bachelor_ok">🎓 本科可投（过滤仅限硕博）</option>
                <option value="bachelor">🎓 明确要求本科及以上</option>
                <option value="all">🎓 全部学历（含硕博）</option>
                <option value="college">🎓 大专及以上</option>
                <option value="master">🎓 仅看硕士及以上</option>
                <option value="unlimited">🎓 学历不限/未注明</option>
              </select>

              <select
                value={recruitType}
                onChange={(e) => setRecruitType(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="all">全部类型</option>
                <option value="intern">实习岗</option>
                <option value="campus">校招岗</option>
                <option value="social">社招岗</option>
              </select>

              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="all">全部城市</option>
                {profile.preferredCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="all">全部数据源</option>
                {summary.sourceCounts.map((s) => (
                  <option key={s.sourceId} value={s.sourceId}>
                    {s.sourceName} ({s.count})
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="all">全部投递状态</option>
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({summary.trackedCounts[opt.value] || 0})
                  </option>
                ))}
              </select>

              <select
                value={freshness}
                onChange={(e) =>
                  setFreshness(e.target.value as 'all' | 'today' | '3days' | 'expired')
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="all">全部在招</option>
                <option value="today">今日新增</option>
                <option value="3days">近 3 天更新</option>
                <option value="expired">已下架沉底 ({summary.expiredCount})</option>
              </select>

              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as 'score' | 'newest' | 'company')}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="score">按匹配分最高</option>
                <option value="newest">按最新发布</option>
                <option value="company">按公司名称</option>
              </select>
            </div>
          </div>

          {/* Company Tier Pills + View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-500">企业规模/类型：</span>
              {[
                { key: 'all', label: '全部企业' },
                { key: 'sme', label: '中小/成长型企业' },
                { key: 'unicorn', label: '硬科技/独角兽' },
                { key: 'soe', label: '国企/央企/院所' },
                { key: 'bigtech', label: '互联网大厂' },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => {
                    setCompanyTier(t.key);
                    setViewMode('companies');
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    companyTier === t.key
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* View Switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                onClick={() => setViewMode('companies')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
                  viewMode === 'companies'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                按企业聚合 ({totalCompanies})
              </button>
              <button
                onClick={() => setViewMode('jobs')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
                  viewMode === 'jobs'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                按岗位平铺 ({viewMode === 'jobs' ? total : companyTotalJobs})
              </button>
            </div>
          </div>

          {/* External Anti-bot Quick Search */}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs">
            <span className="font-medium text-slate-500">强风控平台带词一键直达：</span>
            {externalSearchLinks.map((link) => (
              <a
                key={link.name}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                {link.name}
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
            ))}
          </div>
        </section>

        {/* Results Count Bar */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <div>
            {viewMode === 'companies' ? (
              <>
                当前筛选命中 <span className="font-semibold text-slate-900">{totalCompanies}</span>{' '}
                家在招企业（共{' '}
                <span className="font-semibold text-slate-900">{companyTotalJobs}</span>{' '}
                个岗位）· 点击任意企业查看全部最新岗位
              </>
            ) : (
              <>
                当前筛选命中 <span className="font-semibold text-slate-900">{total}</span> 个岗位
              </>
            )}
            {loading && <span className="ml-2 text-blue-600">刷新中...</span>}
          </div>
          {(q ||
            sourceId !== 'all' ||
            recruitType !== 'all' ||
            companyTier !== 'all' ||
            statusFilter !== 'all' ||
            city !== 'all' ||
            freshness !== 'all' ||
            minScore > 0 ||
            education !== 'bachelor_ok') && (
            <button
              onClick={() => {
                setQ('');
                setSourceId('all');
                setRecruitType('all');
                setCompanyTier('all');
                setStatusFilter('all');
                setCity('all');
                setFreshness('all');
                setMinScore(0);
                setEducation('bachelor_ok');
              }}
              className="font-medium text-blue-600 hover:underline"
            >
              重置筛选（保持本科可投）
            </button>
          )}
        </div>

        {/* Main Content: Company Cards Grid OR Flat Jobs List */}
        {viewMode === 'companies' ? (
          <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {companies.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                <p className="text-sm font-medium text-slate-700">当前筛选条件下暂无匹配企业</p>
                <p className="mt-1 text-xs text-slate-400">可放宽筛选条件或点击右上角「立即全网同步」</p>
              </div>
            ) : (
              companies.map((c) => {
                const tier = TIER_LABEL[c.companyTier];
                const scoreCls =
                  c.maxScore >= 70
                    ? 'bg-emerald-600 text-white'
                    : c.maxScore >= 40
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-200 text-slate-700';

                return (
                  <div
                    key={c.company}
                    onClick={() => openCompanyDrawer(c.company)}
                    className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-blue-400 hover:shadow-md"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate text-base font-bold text-slate-900 group-hover:text-blue-700">
                              {c.company}
                            </h3>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${tier.cls}`}>
                              {tier.text}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {c.jobCount} 个在招岗位
                            </span>
                            {c.newTodayCount > 0 && (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                今日+{c.newTodayCount}
                              </span>
                            )}
                            {c.trackedCount > 0 && (
                              <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                                已跟进 {c.trackedCount}
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          title="该公司最高匹配岗位分"
                          className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${scoreCls}`}
                        >
                          {c.maxScore}分
                        </span>
                      </div>

                      {/* Cities & Recruit Types */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                          {c.cities.length > 0 ? c.cities.slice(0, 4).join(' / ') : '全国/未注明'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          {formatShortDate(c.latestDate)}
                        </span>
                      </div>

                      {/* Top Jobs Preview */}
                      <div className="space-y-1 rounded-xl bg-slate-50 p-2.5">
                        {c.topJobs.map((tj) => (
                          <div key={tj.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-slate-700">· {tj.title}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              {tj.salary && (
                                <span className="text-[10px] font-semibold text-orange-600">
                                  {tj.salary}
                                </span>
                              )}
                              <span className="rounded bg-white px-1 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                {tj.matchScore}分
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {c.recruitTypes.slice(0, 3).map((rt) => (
                          <span
                            key={rt}
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${RECRUIT_LABEL[rt].cls}`}
                          >
                            {RECRUIT_LABEL[rt].text}
                          </span>
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-0.5 font-semibold text-blue-600 group-hover:translate-x-0.5 transition">
                        查看全部 {c.jobCount} 岗
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        ) : (
          <section className="space-y-2.5">
            {jobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                <p className="text-sm font-medium text-slate-700">当前筛选条件下暂无岗位</p>
              </div>
            ) : (
              jobs.map((job) => renderJobCard(job, false))
            )}
          </section>
        )}
      </main>

      {/* Company Jobs Drawer */}
      {selectedCompany && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs"
          onClick={() => setSelectedCompany(null)}
        >
          <div
            className="flex h-full w-full max-w-4xl flex-col bg-slate-50 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-blue-600" />
                  <h2 className="text-lg font-bold text-slate-900">{selectedCompany}</h2>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                    共 {companyJobs.length} 个匹配岗位
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  已按匹配度与最新发布排序 · 当前学历过滤：
                  {education === 'bachelor_ok'
                    ? '本科可投（已过滤硕博限制）'
                    : education === 'bachelor'
                      ? '明确本科及以上'
                      : education === 'all'
                        ? '全部学历'
                        : education}
                </p>
              </div>
              <button
                onClick={() => setSelectedCompany(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {loadingCompanyJobs ? (
                <div className="py-16 text-center text-sm text-slate-500">正在加载该公司最新岗位...</div>
              ) : companyJobs.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  该公司在当前筛选条件下暂无岗位
                </div>
              ) : (
                companyJobs.map((job) => renderJobCard(job, true))
              )}
            </div>
          </div>
        </div>
      )}

      {showProfileModal && (
        <ProfileModal
          profile={profile}
          onClose={() => setShowProfileModal(false)}
          onSaved={(updated) => {
            setProfile(updated);
            void fetchData();
          }}
        />
      )}

      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onImported={() => void fetchData()}
        />
      )}
    </div>
  );
}
