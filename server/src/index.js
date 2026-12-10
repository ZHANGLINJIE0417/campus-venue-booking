/**
 * 【模块职责】服务启动入口（自动识别HTTPS证书或HTTP开发模式、挂载定时任务与优雅退出）
 * 【对应需求编号】NFR04, NFR08
 * 【负责成员】樊军政
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppHandler } from './app.js';
import { openDatabase } from './db.js';
import { runMaintenanceCycle, startScheduler } from './scheduler.js';
import { seedDemoDatabase } from '../scripts/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim();
      if (process.env[k] === undefined) {
        process.env[k] = v;
      }
    }
  }
}

loadEnvFile();

const args = process.argv.slice(2);
const forceHttp = args.includes('--http') || process.env.DISABLE_HTTPS === '1';

const dbPath = path.resolve(ROOT_DIR, process.env.DB_PATH || 'data/campus_booking.db');
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const keyPath = path.resolve(ROOT_DIR, process.env.CERT_KEY_PATH || 'certs/server.key');
const certPath = path.resolve(ROOT_DIR, process.env.CERT_CERT_PATH || 'certs/server.crt');

const hasCerts = !forceHttp && fs.existsSync(keyPath) && fs.existsSync(certPath);
const port = Number(process.env.PORT || (hasCerts ? 3443 : 3001));

const db = openDatabase(dbPath);
const existingUserCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
if (existingUserCount === 0 && process.env.AUTO_SEED !== '0') {
  const summary = seedDemoDatabase(db);
  console.log('Auto-seeded empty database with demo data:', JSON.stringify(summary));
}
runMaintenanceCycle(db);
const stopScheduler = startScheduler(db, 30000);
const handler = createAppHandler(db);

const server = hasCerts
  ? https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, handler)
  : http.createServer(handler);

server.listen(port, host, () => {
  const proto = hasCerts ? 'https' : 'http';
  console.log(`Campus Venue Booking server listening at ${proto}://${host}:${port}`);
  console.log(`Database: ${dbPath}`);
});

function shutdown() {
  stopScheduler();
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
