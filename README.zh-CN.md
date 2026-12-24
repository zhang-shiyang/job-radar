> [English](README.md) | **简体中文**

# JobRadar · 国内全网求职雷达

> Local-First Chinese Tech Job Radar — 本地优先的国内企业招聘每日自动更新、按企业聚合、学历过滤、关键词精准匹配与投递追踪控制台。

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B%20node%3Asqlite-339933?logo=node.js&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)

## 核心特性

- **15 个国内真实在招活源并发抓取**：覆盖互联网大厂官网（字节、腾讯、小红书、美团、网易）、硬科技/车企（理想汽车等飞书招聘系）、**教育部国家 24365 大学生就业服务平台（海量中小科技企业、民企与国企）**，以及每日自动更新的 GitHub 2027 届校招/实习/AI/国企汇总清单。
- **按企业聚合主视图 + 岗位平铺双视图**：拒绝同类大厂岗位刷屏；默认按在招企业卡片聚合展示（含企业类型标签、在招数、今日新增、最高匹配分），点击任意企业即滑出该公司全部匹配岗位抽屉。
- **本科友好学历过滤**：自动从源站字段与 JD 文本解析学历要求（大专/本科/硕士/博士/不限），支持一键开启「**本科可投（自动过滤仅限硕博）**」或「明确要求本科及以上」。
- **每日增量更新 & 上下架生命周期管理**：记录每个岗位的 `first_seen_at` / `last_seen_at`，标出「今日新增」「近 3 天更新」，连续 3 次同步未在源站出现则自动标记「疑似已下架」并沉底。
- **个人关键词画像实时打分**：支持在页面随时增删改核心技术关键词、意向城市、非研发屏蔽词，保存后即时全库重算匹配分（0~100 分）。
- **碎片 JD 智能导入 & 投递全流程追踪**：支持粘贴微信群 / 牛客 / 公众号 JD 文本、Excel/飞书表格或 Markdown 表格自动解析去重入库；内置 `待投递 / 已投递 / 笔试 / 面试 / Offer / 已结束` 状态追踪、内推码与面经备注。
- **强风控平台一键直达**：不破解验证码或登录墙，搜索栏内置 Boss 直聘、牛客、实习僧、脉脉、拉勾、小红书内推的带关键词一键直达入口。
- **零外部数据库依赖**：基于 Node.js 22+ 原生内置 `node:sqlite` 本地单文件持久化（`data/job-radar.db`），开箱即用。

## 技术栈

- **Frontend / Full-Stack**：Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons
- **Storage**：Node.js 内置 `node:sqlite`（WAL 模式，零原生 C++ 编译依赖）
- **Sync Engine**：并发多源适配器（单源超时与错误隔离）+ CLI 静默同步 + Windows 计划任务脚本

## 快速开始

> 环境要求：Node.js `>= 22.5`（推荐 Node.js `24+`）

```powershell
# 1. 安装依赖
npm install

# 2. 执行首次全网同步（抓回真实在招岗位并入库）
npm run sync

# 3. 启动本地雷达控制台（默认端口 3005）
npm run dev
```

打开浏览器访问 `http://localhost:3005` 即可使用。

## 每日自动同步

- **网页自动同步**：默认开启，当天首次打开页面自动触发增量同步并标出「今日新增」。
- **Windows 后台定时任务（可选）**：
  ```powershell
  # 注册每天 09:30 自动静默同步
  .\scripts\setup-daily-task.ps1 -Time "09:30"

  # 取消计划任务
  .\scripts\setup-daily-task.ps1 -Remove
  ```

## 项目结构

```text
job-radar/
├── scripts/
│   ├── sync-cli.ts              # 命令行静默同步入口
│   └── setup-daily-task.ps1     # Windows 每日计划任务注册脚本
├── src/
│   ├── app/
│   │   ├── api/jobs/            # 岗位列表、企业聚合、碎片 JD 导入、投递状态更新 API
│   │   ├── api/profile/         # 个人关键词画像与全库重算 API
│   │   ├── api/sync/            # 全网增量同步触发与状态 API
│   │   └── page.tsx             # 服务端首屏直出入口
│   ├── components/
│   │   ├── JobRadarClient.tsx   # 主控制台（企业聚合/平铺视图、抽屉、筛选、追踪）
│   │   ├── ProfileModal.tsx     # 关键词画像配置弹窗
│   │   └── ImportModal.tsx      # 碎片 JD 智能解析导入弹窗
│   └── lib/
│       ├── db.ts                # node:sqlite 数据层、平滑迁移与企业聚合查询
│       ├── scoring.ts           # 关键词匹配打分、学历解析与企业分级
│       ├── importer.ts          # 多格式碎片 JD 解析器
│       ├── sync.ts              # 并发同步协调器与上下架识别
│       └── sources/index.ts     # 15 个国内公开招聘活源适配器
└── data/                        # 本地 SQLite 数据库（已加入 .gitignore，不会提交）
```

## 免责声明

本项目仅限**个人本地求职与学习研究使用**，所有岗位数据均来源于企业官网及公共平台的公开免登录接口或开源汇总仓库，不绕过任何登录墙或反爬验证。请合理控制同步频率，切勿高频抓取或用于任何商业用途。
