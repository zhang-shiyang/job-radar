import crypto from 'node:crypto';
import { inferRecruitType } from '../scoring';
import type { RawJob, RecruitType } from '../types';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface JobSourceAdapter {
  id: string;
  name: string;
  fetchJobs: () => Promise<RawJob[]>;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseTimestampToIso(val: unknown): string | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    const s = val.trim();
    const cnMatch = s.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (cnMatch) {
      const y = cnMatch[1];
      const m = cnMatch[2].padStart(2, '0');
      const d = cnMatch[3].padStart(2, '0');
      return new Date(`${y}-${m}-${d}T08:00:00+08:00`).toISOString();
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return new Date(`${s}T08:00:00+08:00`).toISOString();
    }
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return undefined;
}

function cleanCity(raw: string): string {
  const cleaned = raw
    .replace(/中国[-/]?/g, '')
    .replace(/市/g, '')
    .replace(/总部/g, '')
    .replace(/\s+/g, ' / ')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/^\/\s*|\s*\/$/g, '')
    .trim();
  return cleaned || '全国/未注明';
}

function dedupeByExternalId(jobs: RawJob[]): RawJob[] {
  const map = new Map<string, RawJob>();
  for (const j of jobs) {
    if (!map.has(j.externalId)) map.set(j.externalId, j);
  }
  return Array.from(map.values());
}

/**
 * 0. 教育部国家大学生就业服务平台 (24365 / ncss.cn)
 * 覆盖全国大量中小科技公司、民营企业、上市软件公司、国企与研究所，原生带学历与薪资字段
 */
const ncss24365Adapter: JobSourceAdapter = {
  id: 'ncss_24365',
  name: '国家24365大学生就业平台(中小/民企/国企)',
  fetchJobs: async () => {
    const keywords = ['C++', '后端', '软件开发', 'Linux', '嵌入式', '服务端'];
    const results: RawJob[] = [];

    for (const kw of keywords) {
      const url = `https://www.ncss.cn/student/jobs/jobslist/ajax/?jobName=${encodeURIComponent(
        kw
      )}&offset=1&limit=40`;
      const res = await fetchWithTimeout(url, {
        headers: { Referer: 'https://www.ncss.cn/student/jobs/index.html' },
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: {
          list?: Array<{
            jobId: string;
            jobName: string;
            recName: string;
            areaCodeName?: string;
            degreeName?: string;
            lowMonthPay?: number;
            highMonthPay?: number;
            recProperty?: string;
            recScale?: string;
            major?: string;
            publishDate?: number;
            updateDate?: number;
            recruitType?: string;
          }>;
        };
      };

      for (const item of json?.data?.list || []) {
        if (!item.jobId || !item.recName || !item.jobName) continue;
        const salary =
          item.lowMonthPay && item.highMonthPay
            ? `${item.lowMonthPay}K-${item.highMonthPay}K`
            : item.lowMonthPay
              ? `${item.lowMonthPay}K+`
              : '';
        const tags = [item.recProperty, item.recScale, item.degreeName ? `学历:${item.degreeName}` : '']
          .filter(Boolean) as string[];

        results.push({
          sourceId: 'ncss_24365',
          sourceName: '国家24365大学生就业平台(中小/民企/国企)',
          externalId: String(item.jobId),
          company: item.recName.trim(),
          title: item.jobName.trim(),
          department: [item.recProperty, item.recScale].filter(Boolean).join(' · '),
          recruitType: inferRecruitType(
            item.jobName,
            item.recruitType === '2' ? '实习' : '校招',
            'campus'
          ),
          educationRaw: item.degreeName || '',
          salary,
          cities: cleanCity(item.areaCodeName || ''),
          applyUrl: `https://www.ncss.cn/student/jobs/${item.jobId}/detail.html`,
          requirement: item.major ? `专业要求：${item.major.slice(0, 260)}` : '',
          tags,
          publishedAt: parseTimestampToIso(item.updateDate || item.publishDate),
        });
      }
    }
    return dedupeByExternalId(results);
  },
};

/**
 * 1. 飞书招聘通用适配器 (字节校招 / 理想汽车等)
 */
function createFeishuAdapter(config: {
  id: string;
  name: string;
  company: string;
  host: string;
  websitePath: string;
  portalType: number;
  keywords: string[];
  defaultRecruitType: RecruitType;
  limitPerKeyword?: number;
}): JobSourceAdapter {
  return {
    id: config.id,
    name: config.name,
    fetchJobs: async () => {
      const csrfRes = await fetchWithTimeout(`https://${config.host}/api/v1/csrf/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'website-path': config.websitePath,
          Referer: `https://${config.host}/${config.websitePath}/position`,
        },
        body: JSON.stringify({ portal_entrance: 1 }),
      });
      const csrfJson = (await csrfRes.json()) as { data?: { token?: string } };
      const token = csrfJson?.data?.token;
      if (!token) throw new Error('无法获取 CSRF token');
      const setCookies = csrfRes.headers.getSetCookie ? csrfRes.headers.getSetCookie() : [];
      const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');

      const results: RawJob[] = [];
      for (const kw of config.keywords) {
        const res = await fetchWithTimeout(`https://${config.host}/api/v1/search/job/posts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': token,
            'website-path': config.websitePath,
            Cookie: cookieHeader,
            Referer: `https://${config.host}/${config.websitePath}/position`,
          },
          body: JSON.stringify({
            keyword: kw,
            limit: config.limitPerKeyword ?? 30,
            offset: 0,
            portal_type: config.portalType,
            portal_entrance: 1,
          }),
        });
        const json = (await res.json()) as {
          data?: {
            job_post_list?: Array<{
              id: string;
              title: string;
              description?: string;
              requirement?: string;
              publish_time?: number;
              city_info?: { name?: string };
              city_list?: Array<{ name?: string }>;
              job_category?: { name?: string };
              recruit_type?: { name?: string };
              job_subject?: { name?: { zh_cn?: string } };
            }>;
          };
        };

        for (const item of json?.data?.job_post_list || []) {
          const cityList = (item.city_list || [])
            .map((c) => c.name || '')
            .filter(Boolean);
          const cityStr =
            cityList.length > 0 ? cityList.join(' / ') : item.city_info?.name || '';
          const recruitName = item.recruit_type?.name || '';
          const category = item.job_category?.name || '';
          const subject = item.job_subject?.name?.zh_cn || '';

          results.push({
            sourceId: config.id,
            sourceName: config.name,
            externalId: String(item.id),
            company: config.company,
            title: item.title,
            department: [category, subject].filter(Boolean).join(' · '),
            recruitType: inferRecruitType(
              item.title,
              `${recruitName} ${subject}`,
              config.defaultRecruitType
            ),
            cities: cleanCity(cityStr),
            applyUrl: `https://${config.host}/${config.websitePath}/position/${item.id}/detail`,
            description: item.description || '',
            requirement: item.requirement || '',
            tags: [recruitName, category].filter(Boolean),
            publishedAt: parseTimestampToIso(item.publish_time),
          });
        }
      }
      return dedupeByExternalId(results);
    },
  };
}

/**
 * 2. 腾讯校招 (join.qq.com)
 */
const tencentCampusAdapter: JobSourceAdapter = {
  id: 'tencent_campus',
  name: '腾讯校招官网',
  fetchJobs: async () => {
    const keywords = ['C++', '后端', '后台', '客户端', '研发'];
    const results: RawJob[] = [];
    for (const kw of keywords) {
      const res = await fetchWithTimeout('https://join.qq.com/api/v1/position/searchPosition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Referer: 'https://join.qq.com/' },
        body: JSON.stringify({
          projectIdList: [],
          keyword: kw,
          bgList: [],
          workCountryType: 0,
          workCityList: [],
          recruitCityList: [],
          positionFidList: [],
          pageIndex: 1,
          pageSize: 30,
        }),
      });
      const json = (await res.json()) as {
        data?: {
          positionList?: Array<{
            postId: string;
            positionTitle: string;
            bgs?: string;
            workCities?: string;
            projectName?: string;
            recruitLabelName?: string;
          }>;
        };
      };
      for (const item of json?.data?.positionList || []) {
        if (!item.postId) continue;
        const label = item.recruitLabelName || item.projectName || '校招';
        results.push({
          sourceId: 'tencent_campus',
          sourceName: '腾讯校招官网',
          externalId: String(item.postId),
          company: '腾讯',
          title: item.positionTitle,
          department: (item.bgs || '').trim().replace(/\s+/g, ' / '),
          recruitType: inferRecruitType(item.positionTitle, label, 'campus'),
          educationRaw: '本科及以上',
          cities: cleanCity(item.workCities || ''),
          applyUrl: `https://join.qq.com/post_detail.html?postid=${item.postId}`,
          tags: [label].filter(Boolean),
        });
      }
    }
    return dedupeByExternalId(results);
  },
};

/**
 * 3. 腾讯社招 (careers.tencent.com)
 */
const tencentSocialAdapter: JobSourceAdapter = {
  id: 'tencent_social',
  name: '腾讯招聘官网',
  fetchJobs: async () => {
    const keywords = ['C++', '后台开发', '基础架构'];
    const results: RawJob[] = [];
    for (const kw of keywords) {
      const url = `https://careers.tencent.com/tencentcareer/api/post/Query?timestamp=${Date.now()}&keyword=${encodeURIComponent(
        kw
      )}&pageIndex=1&pageSize=25&language=zh-cn&area=cn`;
      const res = await fetchWithTimeout(url);
      const json = (await res.json()) as {
        Data?: {
          Posts?: Array<{
            PostId: string;
            RecruitPostName: string;
            LocationName?: string;
            BGName?: string;
            ProductName?: string;
            CategoryName?: string;
            Responsibility?: string;
            LastUpdateTime?: string;
            PostURL?: string;
            RequireWorkYearsName?: string;
          }>;
        };
      };
      for (const item of json?.Data?.Posts || []) {
        results.push({
          sourceId: 'tencent_social',
          sourceName: '腾讯招聘官网',
          externalId: String(item.PostId),
          company: '腾讯',
          title: item.RecruitPostName,
          department: [item.BGName, item.ProductName].filter(Boolean).join(' · '),
          recruitType: inferRecruitType(
            item.RecruitPostName,
            item.RequireWorkYearsName || '',
            'social'
          ),
          cities: cleanCity(item.LocationName || ''),
          applyUrl:
            (item.PostURL || `https://careers.tencent.com/jobdesc.html?postId=${item.PostId}`).replace(
              /^http:/,
              'https:'
            ),
          description: item.Responsibility || '',
          tags: [item.CategoryName, item.RequireWorkYearsName].filter(Boolean) as string[],
          publishedAt: parseTimestampToIso(item.LastUpdateTime),
        });
      }
    }
    return dedupeByExternalId(results);
  },
};

/**
 * 4 & 5. 小红书校招 & 社招 (job.xiaohongshu.com)
 */
function createXiaohongshuAdapter(recruitType: 'campus' | 'social'): JobSourceAdapter {
  const isCampus = recruitType === 'campus';
  const id = isCampus ? 'xiaohongshu_campus' : 'xiaohongshu_social';
  const name = isCampus ? '小红书校招/实习' : '小红书社招官网';
  const keywords = isCampus ? ['后端', 'C++', '开发', '基础架构'] : ['C++', '后端'];

  return {
    id,
    name,
    fetchJobs: async () => {
      const results: RawJob[] = [];
      for (const kw of keywords) {
        const res = await fetchWithTimeout(
          'https://job.xiaohongshu.com/websiterecruit/position/pageQueryPosition',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Referer: 'https://job.xiaohongshu.com/' },
            body: JSON.stringify({
              recruitType,
              positionName: kw,
              pageNum: 1,
              pageSize: 25,
            }),
          }
        );
        const json = (await res.json()) as {
          data?: {
            list?: Array<{
              positionId: number | string;
              positionName: string;
              workplace?: string;
              publishTime?: string;
              duty?: string;
              qualification?: string;
              jobType?: string;
            }>;
          };
        };
        for (const item of json?.data?.list || []) {
          results.push({
            sourceId: id,
            sourceName: name,
            externalId: String(item.positionId),
            company: '小红书',
            title: item.positionName,
            department: item.jobType || (isCampus ? '校园招聘' : '技术研发'),
            recruitType: inferRecruitType(
              item.positionName,
              item.qualification || '',
              isCampus ? 'campus' : 'social'
            ),
            cities: cleanCity(item.workplace || ''),
            applyUrl: `https://job.xiaohongshu.com/${recruitType}/position/${item.positionId}`,
            description: item.duty || '',
            requirement: item.qualification || '',
            tags: [isCampus ? '校招/实习' : '社招', item.jobType || ''].filter(Boolean),
            publishedAt: parseTimestampToIso(item.publishTime),
          });
        }
      }
      return dedupeByExternalId(results);
    },
  };
}

/**
 * 6 & 7. 美团校招/实习 & 社招 (zhaopin.meituan.com)
 */
function createMeituanAdapter(mode: 'campus' | 'social'): JobSourceAdapter {
  const isCampus = mode === 'campus';
  const id = isCampus ? 'meituan_campus' : 'meituan_social';
  const name = isCampus ? '美团校招/实习' : '美团社招官网';
  const jobTypeCode = isCampus ? '2' : '3';
  const keywords = isCampus ? ['后端', 'C++', '研发'] : ['C++', '后端'];

  return {
    id,
    name,
    fetchJobs: async () => {
      const results: RawJob[] = [];
      for (const kw of keywords) {
        const res = await fetchWithTimeout(
          'https://zhaopin.meituan.com/api/official/job/getJobList',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Referer: 'https://zhaopin.meituan.com/' },
            body: JSON.stringify({
              page: { pageNo: 1, pageSize: 25 },
              jobShareType: '1',
              keywords: kw,
              cityList: [],
              department: [],
              jfJgList: [],
              jobType: [{ code: jobTypeCode, subCode: [] }],
            }),
          }
        );
        const json = (await res.json()) as {
          data?: {
            list?: Array<{
              jobUnionId: string;
              name: string;
              jobFamily?: string;
              jobFamilyGroup?: string;
              cityList?: Array<{ name?: string }>;
              department?: Array<{ name?: string }>;
              jobDuty?: string;
              jobRequirement?: string;
              refreshTime?: number;
              firstPostTime?: number;
            }>;
          };
        };
        for (const item of json?.data?.list || []) {
          const cities = (item.cityList || []).map((c) => c.name || '').filter(Boolean);
          const dept = (item.department || []).map((d) => d.name || '').filter(Boolean);
          results.push({
            sourceId: id,
            sourceName: name,
            externalId: String(item.jobUnionId),
            company: '美团',
            title: item.name,
            department: dept.join(' · ') || item.jobFamilyGroup || '',
            recruitType: inferRecruitType(
              item.name,
              item.jobRequirement || '',
              isCampus ? 'campus' : 'social'
            ),
            cities: cleanCity(cities.join(' / ')),
            applyUrl: `https://zhaopin.meituan.com/web/position/detail?jobUnionId=${item.jobUnionId}&highlightType=${mode}`,
            description: item.jobDuty || '',
            requirement: item.jobRequirement || '',
            tags: [item.jobFamily, item.jobFamilyGroup].filter(Boolean) as string[],
            publishedAt: parseTimestampToIso(item.refreshTime || item.firstPostTime),
          });
        }
      }
      return dedupeByExternalId(results);
    },
  };
}

/**
 * 8. 网易招聘 (hr.163.com)
 */
const neteaseAdapter: JobSourceAdapter = {
  id: 'netease_social',
  name: '网易招聘官网',
  fetchJobs: async () => {
    const keywords = ['C++', '服务端', '后端'];
    const results: RawJob[] = [];
    for (const kw of keywords) {
      const res = await fetchWithTimeout('https://hr.163.com/api/hr163/position/queryPage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Referer: 'https://hr.163.com/' },
        body: JSON.stringify({ currentPage: 1, pageSize: 25, keyword: kw }),
      });
      const json = (await res.json()) as {
        data?: {
          list?: Array<{
            id: number | string;
            name: string;
            firstDepName?: string;
            productName?: string;
            workPlaceNameList?: string[];
            description?: string;
            requirement?: string;
            updateTime?: number;
            reqWorkYearsName?: string;
            reqEducationName?: string;
          }>;
        };
      };
      for (const item of json?.data?.list || []) {
        results.push({
          sourceId: 'netease_social',
          sourceName: '网易招聘官网',
          externalId: String(item.id),
          company: '网易',
          title: item.name,
          department: [item.productName, item.firstDepName].filter(Boolean).join(' · '),
          recruitType: inferRecruitType(item.name, item.reqWorkYearsName || '', 'social'),
          educationRaw: item.reqEducationName || '',
          cities: cleanCity((item.workPlaceNameList || []).join(' / ')),
          applyUrl: `https://hr.163.com/position/detail.html?id=${item.id}`,
          description: item.description || '',
          requirement: item.requirement || '',
          tags: [item.reqWorkYearsName || '', item.reqEducationName || ''].filter(Boolean),
          publishedAt: parseTimestampToIso(item.updateTime),
        });
      }
    }
    return dedupeByExternalId(results);
  },
};

/**
 * GitHub 每日自动更新的 2027 国内企业官网校招/实习汇总仓
 */
function createGitHubTableAdapter(config: {
  id: string;
  name: string;
  repo: string;
  defaultRecruitType: RecruitType;
}): JobSourceAdapter {
  return {
    id: config.id,
    name: config.name,
    fetchJobs: async () => {
      const res = await fetchWithTimeout(
        `https://api.github.com/repos/${config.repo}/readme`,
        {
          headers: { Accept: 'application/vnd.github.raw+json' },
        },
        15000
      );
      if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
      const markdown = await res.text();
      const lines = markdown.split('\n');

      const results: RawJob[] = [];
      let currentSection = '';
      let lastCompany = '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (line.startsWith('## ') || line.startsWith('### ')) {
          currentSection = line
            .replace(/^#+\s*/, '')
            .replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s/+-]/g, '')
            .trim();
          continue;
        }
        if (!line.startsWith('|') || !line.endsWith('|')) continue;
        if (/^\|\s*[-:]+/.test(line)) continue;

        const cols = line
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());
        if (cols.length < 4) continue;
        if (cols[0].includes('公司') && cols[1].includes('岗位')) continue;

        let companyRaw = cols[0].replace(/\*\*/g, '').trim();
        if (companyRaw === '↳' || companyRaw === '〃' || companyRaw === '') {
          companyRaw = lastCompany;
        } else {
          lastCompany = companyRaw;
        }
        if (!companyRaw) continue;

        const linkMatch = cols[1].match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
        if (!linkMatch) continue;
        const title = linkMatch[1].replace(/\*\*/g, '').trim();
        const applyUrl = linkMatch[2].trim();

        const cityRaw = cols[2]?.replace(/\*\*/g, '').trim() || '';
        const dateRaw = cols[3]?.trim() || '';
        const deadlineRaw = cols[4]?.trim() || '';

        const externalId = crypto
          .createHash('md5')
          .update(`${applyUrl}|${companyRaw}|${title}`)
          .digest('hex')
          .slice(0, 16);

        const tags: string[] = [];
        if (currentSection) tags.push(currentSection);
        if (deadlineRaw && deadlineRaw !== '—' && deadlineRaw !== '-') {
          tags.push(`截止 ${deadlineRaw}`);
        }

        results.push({
          sourceId: config.id,
          sourceName: config.name,
          externalId,
          company: companyRaw,
          title,
          department: currentSection,
          recruitType: inferRecruitType(
            title,
            `${currentSection} ${config.name}`,
            config.defaultRecruitType
          ),
          cities: cleanCity(cityRaw),
          applyUrl,
          tags,
          publishedAt: parseTimestampToIso(dateRaw),
        });
      }
      return dedupeByExternalId(results);
    },
  };
}

export const ALL_SOURCES: JobSourceAdapter[] = [
  ncss24365Adapter,
  createGitHubTableAdapter({
    id: 'github_2027_se_intern',
    name: 'GitHub 2027软开实习库',
    repo: 'jinliqiuzhi/2027-Software-Engineer-Internship',
    defaultRecruitType: 'intern',
  }),
  createGitHubTableAdapter({
    id: 'github_2027_se',
    name: 'GitHub 2027软开校招库',
    repo: 'jinliqiuzhi/2027-Software-Engineer-Campus',
    defaultRecruitType: 'campus',
  }),
  createGitHubTableAdapter({
    id: 'github_2027_jobs',
    name: 'GitHub 2027全网直投库',
    repo: 'jinliqiuzhi/2027-Jobs',
    defaultRecruitType: 'campus',
  }),
  createGitHubTableAdapter({
    id: 'github_2027_ai_llm',
    name: 'GitHub 2027 AI/大模型库',
    repo: 'jinliqiuzhi/2027-AI-LLM-Jobs',
    defaultRecruitType: 'campus',
  }),
  createGitHubTableAdapter({
    id: 'github_2027_soe',
    name: 'GitHub 2027国企校招库',
    repo: 'jinliqiuzhi/2027-SOE-Campus',
    defaultRecruitType: 'campus',
  }),
  createFeishuAdapter({
    id: 'bytedance_campus',
    name: '字节跳动校招/实习',
    company: '字节跳动',
    host: 'jobs.bytedance.com',
    websitePath: 'campus',
    portalType: 3,
    keywords: ['C++', '后端', '基础架构', '系统开发'],
    defaultRecruitType: 'campus',
    limitPerKeyword: 30,
  }),
  tencentCampusAdapter,
  createXiaohongshuAdapter('campus'),
  createMeituanAdapter('campus'),
  tencentSocialAdapter,
  createXiaohongshuAdapter('social'),
  createMeituanAdapter('social'),
  neteaseAdapter,
  createFeishuAdapter({
    id: 'lixiang_feishu',
    name: '理想汽车招聘',
    company: '理想汽车',
    host: 'li.jobs.feishu.cn',
    websitePath: 'index',
    portalType: 2,
    keywords: ['C++', '后端'],
    defaultRecruitType: 'social',
    limitPerKeyword: 25,
  }),
];
