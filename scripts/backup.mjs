/**
 * 【模块职责】数据库在线热备份脚本（SQLite VACUUM INTO + SHA-256 校验和）
 * 【对应需求编号】NFR05
 * 【负责成员】张林杰
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export function runBackup(dbPath, backupDir) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`源数据库不存在：${dbPath}`);
  }
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `campus_booking_${stamp}.db`);
  const shaFile = `${backupFile}.sha256`;

  const db = new DatabaseSync(dbPath);
  const escaped = backupFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  db.close();

  const buf = fs.readFileSync(backupFile);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  fs.writeFileSync(shaFile, `${hash}  ${path.basename(backupFile)}\n`, 'utf8');

  return { backupFile, shaFile, sha256: hash, sizeBytes: buf.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dbPath = path.resolve(ROOT_DIR, process.env.DB_PATH || 'data/campus_booking.db');
  const backupDir = path.resolve(ROOT_DIR, process.env.BACKUP_DIR || 'backups');
  const result = runBackup(dbPath, backupDir);
  console.log('Backup succeeded:', JSON.stringify(result));
}
