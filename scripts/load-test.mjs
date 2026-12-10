/**
 * 【模块职责】NFR01 性能与并发一致性压测脚本（50场地/500账号/10000预约，50并发会话，读80%/写20%）
 * 【对应需求编号】NFR01, NFR02
 * 【负责成员】樊军政、张林杰
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedLoadTestDatabase } from '../server/scripts/seed.js';
import { createAppHandler } from '../server/src/app.js';
import { openDatabase } from '../server/src/db.js';
import { addBeijingDays, beijingDateMinuteToMs, formatBeijingIso, getBeijingDateStr } from '../server/src/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { duration: 30, concurrency: 50 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--duration=')) out.duration = Number(a.split('=')[1]);
    else if (a === '--duration' && argv[i + 1]) out.duration = Number(argv[++i]);
    else if (a.startsWith('--concurrency=')) out.concurrency = Number(a.split('=')[1]);
    else if (a === '--concurrency' && argv[i + 1]) out.concurrency = Number(argv[++i]);
  }
  return out;
}

async function reqJson(baseUrl, method, urlPath, body = null, token = null) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const t0 = performance.now();
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  await res.text();
  const ms = performance.now() - t0;
  return { status: res.status, ms };
}

function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.ceil((p / 100) * sortedArr.length) - 1);
  return sortedArr[idx];
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const durationMs = Math.max(5, opts.duration) * 1000;
  const concurrency = Math.max(1, opts.concurrency);

  const loadDbPath = path.join(ROOT_DIR, 'data', 'load_test.db');
  for (const s of ['', '-wal', '-shm']) {
    if (fs.existsSync(loadDbPath + s)) fs.unlinkSync(loadDbPath + s);
  }

  console.log(`Preparing NFR01 load-test database (50 venues, 500 users, 10,000 reservations)...`);
  const db = openDatabase(loadDbPath);
  const nowMs = Date.now();
  const seedSummary = seedLoadTestDatabase(db, nowMs);
  console.log('Seed summary:', JSON.stringify(seedSummary));

  const server = http.createServer(createAppHandler(db, { silentLog: true }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // 登录 50 个并发测试账号（user_061 .. user_110，均为 APPLICANT）
  const tokens = [];
  for (let i = 61; i <= 60 + concurrency; i++) {
    const uname = `load_user_${String(i).padStart(3, '0')}`;
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uname, password: 'Load@123456' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Login failed for ${uname}: ${JSON.stringify(data)}`);
    tokens.push(data.token);
  }
  console.log(`Authenticated ${tokens.length} concurrent sessions. Running load test for ${opts.duration}s...`);

  const todayStr = getBeijingDateStr(nowMs);
  const targetDate = addBeijingDays(todayStr, 2);

  const latencies = [];
  let totalReqs = 0;
  let readReqs = 0;
  let writeReqs = 0;
  let expectedRejects = 0; // 400/409/429 业务规则预期拦截（如额度满3条或时段冲突）
  let unexpectedErrors = 0; // 5xx 或连接异常

  const stopAt = Date.now() + durationMs;
  let writeSeq = 0;

  async function worker(workerIdx) {
    const token = tokens[workerIdx];
    const venueId = (workerIdx % 50) + 1;
    while (Date.now() < stopAt) {
      const isWrite = Math.random() < 0.2;
      try {
        if (!isWrite) {
          readReqs += 1;
          const r = Math.random();
          let res;
          if (r < 0.5) {
            res = await reqJson(baseUrl, 'GET', `/api/venues?date=${targetDate}&pageSize=20`, null, token);
          } else if (r < 0.8) {
            res = await reqJson(baseUrl, 'GET', `/api/venues/${venueId}/schedule?date=${targetDate}`, null, token);
          } else {
            res = await reqJson(baseUrl, 'GET', `/api/reservations/my?page=1&pageSize=10`, null, token);
          }
          totalReqs += 1;
          latencies.push(res.ms);
          if (res.status >= 500) unexpectedErrors += 1;
        } else {
          writeReqs += 1;
          const seq = ++writeSeq;
          const slotDay = addBeijingDays(todayStr, 2 + (seq % 10));
          const startMin = 480 + ((seq * 60) % 600); // 08:00..17:00
          const startTs = beijingDateMinuteToMs(slotDay, startMin);
          const endTs = startTs + 60 * 60000;
          const res = await reqJson(
            baseUrl,
            'POST',
            '/api/reservations',
            {
              venueId: ((seq + workerIdx) % 50) + 1,
              title: `压测预约-${seq}`,
              clubName: '压测社团',
              attendeeCount: 15,
              requiredEquipment: ['投影仪'],
              startTime: formatBeijingIso(startTs),
              endTime: formatBeijingIso(endTs),
              idempotencyKey: `lt-${workerIdx}-${seq}`
            },
            token
          );
          totalReqs += 1;
          latencies.push(res.ms);
          if (res.status === 400 || res.status === 409) {
            expectedRejects += 1;
          } else if (res.status >= 500 || (res.status !== 200 && res.status !== 201)) {
            unexpectedErrors += 1;
          }
        }
      } catch {
        totalReqs += 1;
        unexpectedErrors += 1;
      }
    }
  }

  const startBench = Date.now();
  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  const elapsedSec = (Date.now() - startBench) / 1000;

  latencies.sort((a, b) => a - b);
  const p50 = Number(percentile(latencies, 50).toFixed(2));
  const p95 = Number(percentile(latencies, 95).toFixed(2));
  const p99 = Number(percentile(latencies, 99).toFixed(2));
  const maxMs = Number((latencies[latencies.length - 1] || 0).toFixed(2));
  const errRate = totalReqs === 0 ? 0 : Number(((unexpectedErrors / totalReqs) * 100).toFixed(4));
  const qps = Number((totalReqs / elapsedSec).toFixed(2));

  // 检查压测后是否存在重叠占用
  const overlapCount = db.prepare(`
    SELECT COUNT(*) AS cnt
    FROM occupancies a
    JOIN occupancies b ON a.venue_id = b.venue_id AND a.id < b.id AND a.start_ts < b.end_ts AND b.start_ts < a.end_ts
  `).get().cnt;

  server.closeAllConnections?.();
  server.close();
  db.close();

  for (const s of ['', '-wal', '-shm']) {
    if (fs.existsSync(loadDbPath + s)) fs.unlinkSync(loadDbPath + s);
  }

  const report = {
    executedAt: formatBeijingIso(Date.now()),
    scale: seedSummary,
    concurrency,
    durationSeconds: Number(elapsedSec.toFixed(2)),
    totalRequests: totalReqs,
    readRequests: readReqs,
    writeRequests: writeReqs,
    expectedBusinessRejects: expectedRejects,
    unexpectedErrors,
    unexpectedErrorRatePercent: errRate,
    qps,
    latencyMs: { p50, p95, p99, max: maxMs },
    doubleBookingOverlapCount: overlapCount,
    passedNfr01: p95 <= 2000 && errRate < 1 && overlapCount === 0
  };

  const reportDir = path.join(ROOT_DIR, 'docs', 'reports');
  fs.mkdirSync(reportDir, { recursive: true });
  const md = `# NFR01 性能与并发一致性压测实测报告

- **执行时间**：${report.executedAt}
- **数据规模**：${seedSummary.venues} 场地 / ${seedSummary.users} 账号 / ${seedSummary.reservations} 初始预约
- **并发会话数**：${concurrency}（读约 ${((readReqs / totalReqs) * 100).toFixed(1)}% / 写约 ${((writeReqs / totalReqs) * 100).toFixed(1)}%）
- **持续时长**：${report.durationSeconds} 秒

| 指标 | 实测结果 | 验收标准 | 是否达标 |
| :--- | :--- | :--- | :--- |
| 总请求数 / 吞吐量 (QPS) | ${totalReqs} 次 / ${qps} req/s | - | - |
| P50 响应耗时 | ${p50} ms | - | - |
| **P95 响应耗时** | **${p95} ms** | **<= 2000 ms** | ${p95 <= 2000 ? '通过' : '未通过'} |
| P99 / Max 响应耗时 | ${p99} ms / ${maxMs} ms | - | - |
| 预期业务规则拒绝（400/409） | ${expectedRejects} 次 | 正常计数不计入系统错 | 正常 |
| **非预期服务错误率** | **${errRate}% (${unexpectedErrors} 次)** | **< 1%** | ${errRate < 1 ? '通过' : '未通过'} |
| **压测后重叠占用数** | **${overlapCount}** | **0** | ${overlapCount === 0 ? '通过' : '未通过'} |

> 完整 10 分钟正式压测可执行命令：\`npm run load-test:full\`
`;
  fs.writeFileSync(path.join(reportDir, 'load-test-report.md'), md, 'utf8');
  console.log('Load Test Result:', JSON.stringify(report, null, 2));

  if (!report.passedNfr01) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
