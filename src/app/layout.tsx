import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'JobRadar · 国内全网求职雷达',
  description: '本地优先的国内企业招聘每日自动更新、关键词精准匹配与投递追踪雷达',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
