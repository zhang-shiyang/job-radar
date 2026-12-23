'use client';

import { useState } from 'react';
import { X, Upload, Sparkles } from 'lucide-react';

interface ImportModalProps {
  onClose: () => void;
  onImported: () => void;
}

export default function ImportModal({ onClose, onImported }: ImportModalProps) {
  const [text, setText] = useState('');
  const [company, setCompany] = useState('');
  const [applyUrl, setApplyUrl] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleImport = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    setResultMsg(null);
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, company, applyUrl, referralCode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        parsedCount?: number;
        newCount?: number;
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || '导入失败');
      setResultMsg(
        `成功解析 ${data.parsedCount} 条：新增 ${data.newCount} 条，更新去重 ${data.updatedCount} 条`
      );
      onImported();
      setTimeout(() => onClose(), 900);
    } catch (err) {
      alert(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">碎片招聘信息一键解析入库</h2>
              <p className="text-xs text-slate-500">
                支持粘贴微信群/牛客/公众号 JD 文本、飞书/Excel 表格行、或 Markdown 汇总表格
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              粘贴 JD 原文 / 表格内容（自动提取公司、岗位、城市、链接与内推码）
            </label>
            <textarea
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`示例 1（微信群/牛客单条）：\n字节跳动 - 2027届基础架构C++实习生\n地点：北京/上海\n投递链接：https://jobs.bytedance.com/...\n内推码：ABC1234\n\n示例 2（Excel/飞书表格多行复制）：\n宇树科技\tC++机器人控制研发\t杭州\thttps://...\n影石Insta360\t后端开发实习生\t深圳\thttps://...`}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                补充公司名（可选）
              </label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="若原文未写可填"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                补充投递链接（可选）
              </label>
              <input
                value={applyUrl}
                onChange={(e) => setApplyUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                内推码（可选）
              </label>
              <input
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
                placeholder="自动识别或手动填"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {resultMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
              {resultMsg}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            onClick={handleImport}
            disabled={submitting || !text.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {submitting ? '解析入库中...' : '智能解析并去重入库'}
          </button>
        </div>
      </div>
    </div>
  );
}
