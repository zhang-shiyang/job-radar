import { getDashboardSummary, getUserProfile, queryCompanyGroups, queryJobs } from '@/lib/db';
import { getBeijingDateString } from '@/lib/scoring';
import JobRadarClient from '@/components/JobRadarClient';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const defaultEducation = 'bachelor_ok';
  const { companies, totalCompanies, totalJobs } = queryCompanyGroups({
    education: defaultEducation,
    sort: 'score',
  });
  const { jobs, total } = queryJobs({
    education: defaultEducation,
    sort: 'score',
    limit: 100,
  });
  const summary = getDashboardSummary();
  const profile = getUserProfile();
  const today = getBeijingDateString();
  const needsDailySync = profile.autoSyncDaily && profile.lastAutoSyncDate !== today;

  return (
    <JobRadarClient
      initialCompanies={companies}
      initialTotalCompanies={totalCompanies}
      initialCompanyTotalJobs={totalJobs}
      initialJobs={jobs}
      initialTotal={total}
      initialSummary={summary}
      initialProfile={profile}
      needsDailySync={needsDailySync}
    />
  );
}
