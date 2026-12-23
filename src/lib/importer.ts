import crypto from 'node:crypto';
import { inferRecruitType } from './scoring';
import type { RawJob } from './types';

export interface ParsedImportItem {
  job: RawJob;
  referralCode?: string;
}

const CITY_PATTERN =
  /(北京|上海|深圳|广州|杭州|成都|重庆|南京|武汉|西安|苏州|厦门|天津|长沙|合肥|珠海|青岛|大连|沈阳|郑州|宁波|无锡|佛山|东莞|远程)/g;

function extractReferralCode(text: string): string {
  const match = text.match(/(?:内推码|推荐码|邀请码)[：:\s]*([A-Za-z0-9_-]{4,24})/i);
  return match ? match[1] : '';
}

function extractUrl(text: string): string {
  const m = text.match(/https?:\/\/[^\s)）\]>】"'，,]+/);
  return m ? m[0] : '';
}

function makeHashId(company: string, title: string, url: string): string {
  return crypto
    .createHash('md5')
    .update(`${company.trim()}|${title.trim()}|${url.trim()}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * 智能解析碎片招聘信息：
 * 1) Markdown 表格（| 公司 | 岗位 | 城市 | 链接 |）
 * 2) 制表符 / 逗号分隔的批量行（从飞书表格/Excel/牛客复制）
 * 3) 微信群/公众号单条或多条自由文本 JD
 */
export function parseFragmentedJdText(
  rawText: string,
  fallbackCompany = '',
  fallbackUrl = ''
): ParsedImportItem[] {
  const text = rawText.trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Case 1: Markdown table
  const mdRows = lines.filter((l) => l.startsWith('|') && l.endsWith('|') && !/^\|\s*[-:]+/.test(l));
  if (mdRows.length >= 1) {
    const items: ParsedImportItem[] = [];
    let lastCompany = fallbackCompany || '未知企业';
    for (const row of mdRows) {
      const cols = row
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cols.length < 2) continue;
      if (cols[0].includes('公司') && cols[1].includes('岗位')) continue;

      let company = cols[0].replace(/\*\*/g, '').trim();
      if (!company || company === '↳') company = lastCompany;
      else lastCompany = company;

      const linkMatch = cols[1].match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
      const title = linkMatch ? linkMatch[1].replace(/\*\*/g, '').trim() : cols[1].replace(/\*\*/g, '').trim();
      const applyUrl =
        (linkMatch ? linkMatch[2] : '') || extractUrl(row) || fallbackUrl || 'https://www.baidu.com';
      const cities =
        cols[2] && !cols[2].startsWith('http')
          ? cols[2]
          : Array.from(new Set(row.match(CITY_PATTERN) || [])).join(' / ') || '未注明';
      const referralCode = extractReferralCode(row);

      items.push({
        job: {
          sourceId: 'manual_import',
          sourceName: '手动碎片导入',
          externalId: makeHashId(company, title, applyUrl),
          company,
          title,
          recruitType: inferRecruitType(title, row, 'campus'),
          cities,
          applyUrl,
          description: row,
          tags: ['手动导入'],
          publishedAt: new Date().toISOString(),
        },
        referralCode,
      });
    }
    if (items.length > 0) return items;
  }

  // Case 2: Tab-separated rows (Excel / Feishu Sheet / Notion copy-paste)
  const tabRows = lines.filter((l) => l.includes('\t'));
  if (tabRows.length >= 1) {
    const items: ParsedImportItem[] = [];
    for (const row of tabRows) {
      const cols = row.split('\t').map((c) => c.trim());
      if (cols.length < 2) continue;
      if (cols[0].includes('公司') && cols[1].includes('岗位')) continue;
      const company = cols[0] || fallbackCompany || '未知企业';
      const title = cols[1] || '研发岗位';
      const applyUrl = extractUrl(row) || fallbackUrl || 'https://www.baidu.com';
      const cities =
        cols[2] && !cols[2].startsWith('http')
          ? cols[2]
          : Array.from(new Set(row.match(CITY_PATTERN) || [])).join(' / ') || '未注明';
      const referralCode = extractReferralCode(row);

      items.push({
        job: {
          sourceId: 'manual_import',
          sourceName: '手动碎片导入',
          externalId: makeHashId(company, title, applyUrl),
          company,
          title,
          recruitType: inferRecruitType(title, row, 'campus'),
          cities,
          applyUrl,
          description: row,
          tags: ['手动导入'],
          publishedAt: new Date().toISOString(),
        },
        referralCode,
      });
    }
    if (items.length > 0) return items;
  }

  // Case 3: Free-form JD text (WeChat / Nowcoder / Official Account)
  const url = extractUrl(text) || fallbackUrl || 'https://www.baidu.com';
  const referralCode = extractReferralCode(text);
  const cities = Array.from(new Set(text.match(CITY_PATTERN) || [])).join(' / ') || '未注明';

  // Try to extract company & title from first 2 lines or labeled fields
  const companyLabel = text.match(/(?:公司|企业|团队)[：:\s]*([^\n\r，,。]{2,24})/);
  const titleLabel = text.match(/(?:岗位|职位|招聘)[：:\s]*([^\n\r，,。]{2,36})/);

  let company = fallbackCompany.trim() || companyLabel?.[1]?.trim() || '';
  let title = titleLabel?.[1]?.trim() || '';

  if (!company || !title) {
    const firstLine = lines[0].replace(/https?:\/\/\S+/g, '').trim();
    const split = firstLine.split(/[-—–|｜/]/).map((s) => s.trim()).filter(Boolean);
    if (split.length >= 2) {
      company = company || split[0].slice(0, 24);
      title = title || split.slice(1).join(' - ').slice(0, 48);
    } else {
      company = company || '手动导入企业';
      title = title || firstLine.slice(0, 48) || '研发工程师';
    }
  }

  return [
    {
      job: {
        sourceId: 'manual_import',
        sourceName: '手动碎片导入',
        externalId: makeHashId(company, title, url),
        company,
        title,
        recruitType: inferRecruitType(title, text, 'campus'),
        cities,
        applyUrl: url,
        description: text,
        tags: ['手动导入'],
        publishedAt: new Date().toISOString(),
      },
      referralCode,
    },
  ];
}
