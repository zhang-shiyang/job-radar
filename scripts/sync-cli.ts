import { runFullSync } from '../src/lib/sync';

async function main() {
  console.log(`[JobRadar] 开始全网同步 (${new Date().toLocaleString('zh-CN')})...`);
  const result = await runFullSync('cli');
  console.log(
    `[JobRadar] 同步结束：状态=${result.status}，总抓取=${result.totalFetched}，新增=${result.newJobs}，更新=${result.updatedJobs}，标记已下架=${result.expiredJobs}`
  );
  for (const s of result.sourceStats) {
    const icon = s.ok ? 'OK' : 'ERR';
    console.log(
      `  [${icon}] ${s.sourceName}: ${s.fetched} 条 (新增 ${s.newCount}, ${s.durationMs}ms)${
        s.error ? ` -> ${s.error}` : ''
      }`
    );
  }
}

main().catch((err) => {
  console.error('[JobRadar] 同步失败:', err);
  process.exit(1);
});
