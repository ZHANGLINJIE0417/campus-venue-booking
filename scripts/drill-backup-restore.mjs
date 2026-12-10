/**
 * 【模块职责】NFR05 / TC11 备份-删库-恢复全流程演练脚本并生成恢复演练日志
 * 【对应需求编号】NFR05, TC11
 * 【负责成员】张林杰
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { seedDemoDatabase } from '../server/scripts/seed.js';
import { openDatabase } from '../server/src/db.js';
import { formatBeijingIso } from '../server/src/time.js';
import { runBackup } from './backup.mjs';
import { runRestore } from './restore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const drillDir = path.join(ROOT_DIR, 'backups', 'drill-temp');
const drillDb = path.join(drillDir, 'drill.db');
const backupDir = path.join(ROOT_DIR, 'backups');
const logPath = path.join(backupDir, 'restore-drill.log');

const t0 = Date.now();
const logs = [];
const log = (msg) => {
  const line = `[${formatBeijingIso(Date.now())}] ${msg}`;
  logs.push(line);
  console.log(line);
};

fs.mkdirSync(drillDir, { recursive: true });
for (const s of ['', '-wal', '-shm']) {
  if (fs.existsSync(drillDb + s)) fs.unlinkSync(drillDb + s);
}

const db = openDatabase(drillDb);
seedDemoDatabase(db);
const beforeCounts = {
  users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
  venues: db.prepare('SELECT COUNT(*) AS c FROM venues').get().c,
  reservations: db.prepare('SELECT COUNT(*) AS c FROM reservations').get().c,
  occupancies: db.prepare('SELECT COUNT(*) AS c FROM occupancies').get().c,
  auditLogs: db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get().c
};
db.close();
log(`1. 初始化演练库完成，原始记录数：${JSON.stringify(beforeCounts)}`);

const bk = runBackup(drillDb, backupDir);
log(`2. 执行在线热备份完成：${path.basename(bk.backupFile)} (${bk.sizeBytes} bytes, SHA256=${bk.sha256})`);

for (const s of ['', '-wal', '-shm']) {
  if (fs.existsSync(drillDb + s)) fs.unlinkSync(drillDb + s);
}
log(`3. 模拟故障删除测试库（${drillDb} 已删除，存在性=${fs.existsSync(drillDb)}）`);

const restored = runRestore(bk.backupFile, drillDb);
const elapsedMs = Date.now() - t0;
log(`4. 执行恢复与完整性核对通过（integrity=${restored.integrity}），恢复后记录数：${JSON.stringify(restored.counts)}`);

const match = JSON.stringify(beforeCounts) === JSON.stringify(restored.counts);
if (!match) {
  throw new Error('恢复前后记录数不一致！');
}

const checkDb = new DatabaseSync(drillDb);
const joinCheck = checkDb.prepare(`
  SELECT COUNT(*) AS c
  FROM occupancies o
  JOIN reservations r ON o.source_type = 'RESERVATION' AND o.source_id = r.id
`).get().c;
checkDb.close();
log(`5. 关键外键关联核对（占用到预约关联数=${joinCheck}），总耗时 ${elapsedMs} ms（远小于 30 分钟 SLA）`);

// 清理临时演练数据库文件（保留备份文件与日志）
fs.rmSync(drillDir, { recursive: true, force: true });
fs.writeFileSync(logPath, logs.join('\n') + '\n', 'utf8');
log(`6. 恢复演练日志已归档：${logPath}`);
