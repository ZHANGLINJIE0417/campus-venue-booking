/**
 * 【模块职责】数据库备份恢复脚本（SHA-256 完整性校验 + PRAGMA integrity_check）
 * 【对应需求编号】NFR05, TC11
 * 【负责成员】张林杰
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export function runRestore(backupFile, targetDbPath) {
  if (!fs.existsSync(backupFile)) {
    throw new Error(`备份文件不存在：${backupFile}`);
  }
  const shaFile = `${backupFile}.sha256`;
  const buf = fs.readFileSync(backupFile);
  const actualHash = crypto.createHash('sha256').update(buf).digest('hex');

  if (fs.existsSync(shaFile)) {
    const expectedLine = fs.readFileSync(shaFile, 'utf8').trim();
    const expectedHash = expectedLine.split(/\s+/)[0];
    if (expectedHash !== actualHash) {
      throw new Error(`SHA-256 校验失败：期望 ${expectedHash}，实际 ${actualHash}`);
    }
  }

  fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(targetDbPath + suffix)) {
      fs.unlinkSync(targetDbPath + suffix);
    }
  }
  fs.copyFileSync(backupFile, targetDbPath);

  const db = new DatabaseSync(targetDbPath);
  const check = db.prepare('PRAGMA integrity_check;').get();
  const status = Object.values(check)[0];
  if (status !== 'ok') {
    db.close();
    throw new Error(`恢复后数据库完整性检查异常：${status}`);
  }

  const counts = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    venues: db.prepare('SELECT COUNT(*) AS c FROM venues').get().c,
    reservations: db.prepare('SELECT COUNT(*) AS c FROM reservations').get().c,
    occupancies: db.prepare('SELECT COUNT(*) AS c FROM occupancies').get().c,
    auditLogs: db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get().c
  };
  const fkErrors = db.prepare('PRAGMA foreign_key_check;').all();
  db.close();

  if (fkErrors.length > 0) {
    throw new Error(`外键完整性异常：${JSON.stringify(fkErrors)}`);
  }

  return { targetDbPath, sha256: actualHash, integrity: status, counts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const backupFile = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : null;
  if (!backupFile) {
    console.error('用法: node scripts/restore.mjs <backup-file-path> [target-db-path]');
    process.exit(1);
  }
  const targetDb = path.resolve(ROOT_DIR, process.argv[3] || process.env.DB_PATH || 'data/campus_booking.db');
  const res = runRestore(backupFile, targetDb);
  console.log('Restore succeeded:', JSON.stringify(res));
}
