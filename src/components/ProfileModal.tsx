'use client';

import { useState } from 'react';
import { X, Plus, SlidersHorizontal, Save } from 'lucide-react';
import type { UserProfile } from '@/lib/types';

interface ProfileModalProps {
  profile: UserProfile;
  onClose: () => void;
  onSaved: (profile: UserProfile) => void;
}

export default function ProfileModal({ profile, onClose, onSaved }: ProfileModalProps) {
  const [keywords, setKeywords] = useState<string[]>(profile.keywords);
  const [preferredCities, setPreferredCities] = useState<string[]>(profile.preferredCities);
  const [excludeKeywords, setExcludeKeywords] = useState<string[]>(profile.excludeKeywords);
  const [autoSyncDaily, setAutoSyncDaily] = useState<boolean>(profile.autoSyncDaily);

  const [kwInput, setKwInput] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [exInput, setExInput] = useState('');
  const [saving, setSaving] = useState(false);

  const addItem = (
    input: string,
    list: string[],
    setter: (next: string[]) => void,
    clear: () => void
  ) => {
    const items = input
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) return;
    const merged = Array.from(new Set([...list, ...items]));
    setter(merged);
    clear();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords,
          preferredCities,
          excludeKeywords,
          autoSyncDaily,
        }),
      });
      const data = (await res.json()) as { profile?: UserProfile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error || '保存失败');
      onSaved(data.profile);
      onClose();
    } catch (err) {
      alert(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">个人关键词画像 & 打分规则</h2>
              <p className="text-xs text-slate-500">保存后自动重算全库岗位匹配度（0~100分）</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-5">
          {/* Core Keywords */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-800">
              核心目标关键词（命中标题权重最高）
            </label>
            <div className="mb-2 flex gap-2">
              <input
                value={kwInput}
                onChange={(e) => setKwInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addItem(kwInput, keywords, setKeywords, () => setKwInput(''));
                  }
                }}
                placeholder="输入关键词回车添加，如：Rust, Go, 存储, 内核（支持逗号批量）"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="button"
                onClick={() => addItem(kwInput, keywords, setKeywords, () => setKwInput(''))}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                >
                  {kw}
                  <button
                    onClick={() => setKeywords(keywords.filter((k) => k !== kw))}
                    className="rounded-full p-0.5 hover:bg-blue-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Preferred Cities */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-800">
              意向城市（命中额外加分）
            </label>
            <div className="mb-2 flex gap-2">
              <input
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addItem(cityInput, preferredCities, setPreferredCities, () => setCityInput(''));
                  }
                }}
                placeholder="如：北京, 上海, 深圳, 杭州, 成都, 重庆"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="button"
                onClick={() =>
                  addItem(cityInput, preferredCities, setPreferredCities, () => setCityInput(''))
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {preferredCities.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
                >
                  {c}
                  <button
                    onClick={() => setPreferredCities(preferredCities.filter((x) => x !== c))}
                    className="rounded-full p-0.5 hover:bg-emerald-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Exclude Keywords */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-800">
              屏蔽词（岗位标题命中直接降为 0 分沉底）
            </label>
            <div className="mb-2 flex gap-2">
              <input
                value={exInput}
                onChange={(e) => setExInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addItem(exInput, excludeKeywords, setExcludeKeywords, () => setExInput(''));
                  }
                }}
                placeholder="如：销售, 运营, 客服, 主播"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="button"
                onClick={() =>
                  addItem(exInput, excludeKeywords, setExcludeKeywords, () => setExInput(''))
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {excludeKeywords.map((ex) => (
                <span
                  key={ex}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700"
                >
                  {ex}
                  <button
                    onClick={() => setExcludeKeywords(excludeKeywords.filter((x) => x !== ex))}
                    className="rounded-full p-0.5 hover:bg-rose-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Auto Sync */}
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <div className="text-sm font-medium text-slate-800">每日首次打开自动增量同步</div>
              <div className="text-xs text-slate-500">
                当天第一次访问页面时自动在后台抓取 11 个活源并标出「今日新增」
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoSyncDaily}
              onChange={(e) => setAutoSyncDaily(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? '保存并重算中...' : '保存并重算匹配分'}
          </button>
        </div>
      </div>
    </div>
  );
}
