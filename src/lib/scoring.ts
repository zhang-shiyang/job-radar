import type { EducationLevel, RecruitType, UserProfile } from './types';

export const DEFAULT_PROFILE: UserProfile = {
  keywords: [
    'C++',
    '后端',
    'Linux',
    'RPC',
    '网络编程',
    '分布式',
    '软件开发',
    '2027届',
    '实习',
    '服务端',
    '基础架构',
    '系统开发',
    '引擎',
  ],
  preferredCities: ['北京', '上海', '深圳', '杭州', '成都', '重庆', '广州'],
  excludeKeywords: ['销售', '运营', '客服', '行政', '人力', '法务', '市场', '主播', '财务', '采购'],
  autoSyncDaily: true,
  lastAutoSyncDate: null,
};

export interface ScoreResult {
  score: number;
  matchedKeywords: string[];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsKeyword(haystack: string, keyword: string): boolean {
  const kw = keyword.trim();
  if (!kw) return false;
  if (/^[a-zA-Z0-9+#.]+$/.test(kw)) {
    const pattern = new RegExp(`(^|[^a-zA-Z0-9_])${escapeRegExp(kw)}([^a-zA-Z0-9_]|$)`, 'i');
    return pattern.test(haystack);
  }
  return haystack.toLowerCase().includes(kw.toLowerCase());
}

export function inferRecruitType(
  title: string,
  extraText = '',
  fallback: RecruitType = 'unknown'
): RecruitType {
  const text = `${title} ${extraText}`;
  if (/实习|暑期|日常实习|intern/i.test(text)) return 'intern';
  if (/校招|应届|2027届|2026届|27届|26届|校园招聘|毕业生|campus/i.test(text)) return 'campus';
  if (fallback !== 'unknown') return fallback;
  if (/社招|社会招聘|\d+年以上|经验优先/i.test(text)) return 'social';
  return 'unknown';
}

export function inferEducation(
  rawEducation = '',
  title = '',
  requirement = '',
  description = ''
): EducationLevel {
  const raw = rawEducation.trim();
  if (raw) {
    if (/博士|phd/i.test(raw)) return 'phd';
    if (/硕士|研究生|master/i.test(raw) && !/本科/.test(raw)) return 'master';
    if (/本科|学士|bachelor/i.test(raw)) return 'bachelor';
    if (/大专|专科/i.test(raw)) return 'college';
    if (/不限/.test(raw)) return 'unlimited';
  }

  const combined = `${title}\n${requirement}\n${description}`;
  if (/仅限博士|博士及以上|博士学历|全日制博士/.test(combined)) return 'phd';
  if (/本科及以上|全日制本科|统招本科|本科学历|本科在读|本科三年级|大三|本科或以上/.test(combined)) {
    return 'bachelor';
  }
  if (/仅限硕士|硕士及以上|研究生及以上|硕士学历|全日制硕士|硕博|研究生学历/.test(combined)) {
    return 'master';
  }
  if (/大专及以上|专科及以上/.test(combined)) return 'college';
  return 'unlimited';
}

export function inferCompanyTier(
  company: string,
  tags: string[] = []
): 'bigtech' | 'soe' | 'unicorn' | 'sme' {
  const text = `${company} ${tags.join(' ')}`;
  if (/^(字节跳动|腾讯|阿里巴巴|阿里|美团|小红书|网易|百度|京东|拼多多|华为|小米|快手|哔哩哔哩|B站|蚂蚁|滴滴|携程)/.test(company)) {
    return 'bigtech';
  }
  if (/(国有企业|央企|国企|事业单位|研究所|研究院|中国|国家|电网|银行|证券|航天|航空|船舶|中电|中核|中建|中铁|中交|兵器|电科)/.test(text)) {
    return 'soe';
  }
  if (/(理想汽车|蔚来|小鹏|米哈游|地平线|大疆|影石|宇树|拓竹|禾赛|文远|Momenta|月之暗面|智谱|MiniMax|阶跃|百川|DeepSeek|鹰角|库洛|莉莉丝|得物|商汤|旷视|极氪|零跑|中科创达|比亚迪|宁德时代)/.test(company)) {
    return 'unicorn';
  }
  return 'sme';
}

export function scoreJob(
  job: {
    title: string;
    company: string;
    department?: string;
    cities: string;
    recruitType: RecruitType;
    description?: string;
    requirement?: string;
    tags?: string[];
  },
  profile: UserProfile
): ScoreResult {
  const titleText = `${job.title} ${job.department || ''} ${(job.tags || []).join(' ')}`;
  const bodyText = `${job.description || ''} ${job.requirement || ''}`;

  for (const ex of profile.excludeKeywords) {
    if (ex.trim() && containsKeyword(job.title, ex)) {
      return { score: 0, matchedKeywords: [] };
    }
  }

  let score = 0;
  const matched = new Set<string>();

  for (const kw of profile.keywords) {
    const clean = kw.trim();
    if (!clean) continue;
    const inTitle = containsKeyword(titleText, clean);
    const inBody = !inTitle && containsKeyword(bodyText, clean);

    if (inTitle) {
      matched.add(clean);
      if (/^(c\+\+|后端|服务端|基础架构|分布式|rpc|网络|linux|系统开发)$/i.test(clean)) {
        score += 24;
      } else {
        score += 14;
      }
    } else if (inBody) {
      matched.add(clean);
      if (/^(c\+\+|后端|服务端|基础架构|分布式|rpc|网络|linux)$/i.test(clean)) {
        score += 12;
      } else {
        score += 6;
      }
    }
  }

  if (job.recruitType === 'intern' || job.recruitType === 'campus') {
    score += 12;
  }

  for (const city of profile.preferredCities) {
    const c = city.trim();
    if (c && job.cities.includes(c)) {
      score += 8;
      break;
    }
  }

  if (
    score > 0 &&
    /(开发|研发|工程师|架构|后端|客户端|系统|内核|基础|平台|引擎|存储|中间件|嵌入式)/i.test(
      job.title
    )
  ) {
    score += 6;
  }

  return {
    score: Math.min(100, Math.max(0, Math.round(score))),
    matchedKeywords: Array.from(matched),
  };
}

export function getBeijingDateString(date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function isSameBeijingDay(isoStr: string | null | undefined, todayStr: string): boolean {
  if (!isoStr) return false;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr.slice(0, 10) === todayStr;
  return getBeijingDateString(d) === todayStr;
}

export function isWithinDays(isoStr: string | null | undefined, days: number): boolean {
  if (!isoStr) return false;
  const t = new Date(isoStr).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= days * 24 * 60 * 60 * 1000;
}
