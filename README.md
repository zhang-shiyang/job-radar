> **English** | [简体中文](README.zh-CN.md)

# JobRadar

> Local-First Chinese Tech Job Radar — daily automated multi-source job aggregation, company-grouped browsing, degree filtering, keyword match scoring, and application tracking.

![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B%20node%3Asqlite-339933?style=flat-square&logo=node.js&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)

## Key Features

- **15 Concurrent Live Job Sources**: Aggregates public career APIs (ByteDance, Tencent, Xiaohongshu, Meituan, NetEase, Li Auto / Feishu ATS), China's National 24365 Campus Recruitment Platform (hundreds of SMEs & SOEs), and daily-updated GitHub campus hiring lists with per-source error isolation.
- **Company-Grouped + Flat Dual Views**: Avoids feed flooding from a single giant; defaults to company cards showing active count, new today, and top match score, with a slide-over drawer for all matching roles.
- **Bachelor-Friendly Degree Filtering**: Parses degree requirements automatically and filters out Master/PhD-only roles in one click.
- **Incremental Lifecycle Tracking**: Tracks `first_seen_at` and `last_seen_at`, highlights newly posted roles, and automatically sinks roles missing across 3 consecutive syncs as likely closed.
- **Real-Time Profile Scoring & Fragment JD Importer**: Customize tech keywords, preferred cities, and blocklists with instant full-DB rescoring (0–100); paste raw JD text or Markdown/Excel tables for deduplicated import and pipeline tracking (`To Apply → Applied → Written Test → Interview → Offer`).
- **Zero External Database**: Single-file local persistence via Node.js 22+ built-in `node:sqlite` (WAL mode).

## Quick Start

> Requires Node.js `>= 22.5` (Node.js `24+` recommended)

```powershell
npm install
npm run sync   # First full incremental sync
npm run dev    # Open http://localhost:3005
```

### Optional Windows Daily Auto-Sync

```powershell
.\scripts\setup-daily-task.ps1 -Time "09:30"
```

## Disclaimer

For personal job search and study only. All listings are fetched from public unauthenticated career endpoints or open-source lists without bypassing any login walls or anti-bot checks.
