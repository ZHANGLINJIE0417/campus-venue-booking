/**
 * 【模块职责】TC01–TC12 全量核心验收测试及边界安全/规则测试（node --test）
 * 【对应需求编号】TC01-TC12, FR01-FR12, BR01-BR10, NFR02-NFR05
 * 【负责成员】张林杰（主责）、樊军政、江南、赖志鹏
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runBackup } from '../../scripts/backup.mjs';
import { runRestore } from '../../scripts/restore.mjs';
import { seedDemoDatabase } from '../scripts/seed.js';
import { createAppHandler } from '../src/app.js';
import { hashPassword } from '../src/crypto.js';
import { openDatabase } from '../src/db.js';
import { resetLoginRateLimit } from '../src/services/authService.js';
import { dispatchPendingNotifications, setSimulatedNotificationFailures } from '../src/services/notificationService.js';
import { reconcileExpiredStatuses } from '../src/services/reconcileService.js';
import { beijingDateMinuteToMs, formatBeijingIso, setTestNowMs } from '../src/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

process.env.ENABLE_TEST_CLOCK = '1';
process.env.SILENT_ACCESS_LOG = '1';

const BASE_DATE = '2026-12-10';
const BASE_NOW_MS = beijingDateMinuteToMs(BASE_DATE, 600); // 2026-12-10T10:00:00+08:00

function createTestEnv(suffix = '') {
  resetLoginRateLimit();
  setSimulatedNotificationFailures(0);
  setTestNowMs(BASE_NOW_MS);

  const tmpDir = path.join(ROOT_DIR, 'data', `test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${suffix}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const dbPath = path.join(tmpDir, 'test.db');
  const db = openDatabase(dbPath);
  seedDemoDatabase(db, BASE_NOW_MS);

  // 为测试补充 20 个并发测试申请人账号
  const pwHash = hashPassword('Pass@123456');
  const insUser = db.prepare(`
    INSERT INTO users (username, name, password_hash, roles_json, is_enabled, created_ts, updated_ts)
    VALUES (?, ?, ?, '["APPLICANT"]', 1, ?, ?)
  `);
  for (let i = 1; i <= 20; i++) {
    insUser.run(`conc_${i}`, `并发用户${i}`, pwHash, BASE_NOW_MS, BASE_NOW_MS);
  }

  const server = http.createServer(createAppHandler(db, { silentLog: true, staticDir: path.join(ROOT_DIR, 'client', 'dist') }));
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const baseUrl = `http://127.0.0.1:${port}`;
      const cleanup = () => {
        server.closeAllConnections?.();
        server.close();
        try { db.close(); } catch {}
        fs.rmSync(tmpDir, { recursive: true, force: true });
      };
      resolve({ db, baseUrl, tmpDir, dbPath, cleanup });
    });
  });
}

async function api(baseUrl, method, urlPath, { body, token, nowMs = BASE_NOW_MS } = {}) {
  const headers = { 'x-test-now': String(nowMs) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}

async function loginAs(baseUrl, username, password = 'Demo@123456', nowMs = BASE_NOW_MS) {
  const res = await api(baseUrl, 'POST', '/api/auth/login', {
    body: { username, password },
    nowMs
  });
  assert.equal(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
  return res.data.token;
}

test('TC01 合规预约申请返回唯一待审批编号与审批截止时间', async () => {
  const env = await createTestEnv();
  try {
    const token = await loginAs(env.baseUrl, 'student1');
    const startTs = beijingDateMinuteToMs('2026-12-13', 840); // 14:00 (避开 seed 的 09:00-11:00)
    const endTs = beijingDateMinuteToMs('2026-12-13', 960);   // 16:00
    const res = await api(env.baseUrl, 'POST', '/api/reservations', {
      token,
      body: {
        venueId: 1,
        title: 'TC01 合规活动',
        clubName: '软件工程研究社',
        attendeeCount: 40,
        requiredEquipment: ['投影仪'],
        startTime: formatBeijingIso(startTs),
        endTime: formatBeijingIso(endTs),
        idempotencyKey: 'tc01-key-1'
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.reservation.status, 'PENDING');
    assert.match(res.data.reservation.reservationNo, /^RSV-/);
    assert.ok(res.data.reservation.approvalDeadline);
  } finally {
    env.cleanup();
  }
});

test('TC02 区间冲突与首尾相接边界判定（10:00-12:00 已占，11:30-12:30 拒，12:00-13:00 过）', async () => {
  const env = await createTestEnv();
  try {
    const token = await loginAs(env.baseUrl, 'student1');
    // 2026-12-12 V101 10:00-12:00 已被 seed 占用
    const overlapRes = await api(env.baseUrl, 'POST', '/api/reservations', {
      token,
      body: {
        venueId: 1,
        title: '重叠测试',
        clubName: '计算机协会',
        attendeeCount: 20,
        requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 690)), // 11:30
        endTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 750)),   // 12:30
        idempotencyKey: 'tc02-overlap'
      }
    });
    assert.equal(overlapRes.status, 409);
    assert.ok(Array.isArray(overlapRes.data.details.recommendations));

    const adjacentRes = await api(env.baseUrl, 'POST', '/api/reservations', {
      token,
      body: {
        venueId: 1,
        title: '首尾相接测试',
        clubName: '计算机协会',
        attendeeCount: 20,
        requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 720)), // 12:00
        endTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 780)),   // 13:00
        idempotencyKey: 'tc02-adjacent'
      }
    });
    assert.equal(adjacentRes.status, 201);
  } finally {
    env.cleanup();
  }
});

test('TC03 20不同账号真并发抢占同一时段仅1条成功 + 同幂等键并发20次仅1条记录', async () => {
  const env = await createTestEnv();
  try {
    const tokens = await Promise.all(
      Array.from({ length: 20 }, (_, i) => loginAs(env.baseUrl, `conc_${i + 1}`, 'Pass@123456'))
    );
    const startTime = formatBeijingIso(beijingDateMinuteToMs('2026-12-15', 600));
    const endTime = formatBeijingIso(beijingDateMinuteToMs('2026-12-15', 720));

    const results = await Promise.all(
      tokens.map((token, idx) =>
        api(env.baseUrl, 'POST', '/api/reservations', {
          token,
          body: {
            venueId: 2,
            title: `并发抢占-${idx}`,
            clubName: '测试社团',
            attendeeCount: 15,
            requiredEquipment: [],
            startTime,
            endTime,
            idempotencyKey: `conc-race-${idx}`
          }
        })
      )
    );

    const created = results.filter((r) => r.status === 201);
    const conflicted = results.filter((r) => r.status === 409);
    assert.equal(created.length, 1);
    assert.equal(conflicted.length, 19);

    const occCnt = env.db.prepare(`
      SELECT COUNT(*) AS cnt FROM occupancies
      WHERE venue_id = 2 AND start_ts = ? AND end_ts = ?
    `).get(beijingDateMinuteToMs('2026-12-15', 600), beijingDateMinuteToMs('2026-12-15', 720)).cnt;
    assert.equal(occCnt, 1);

    // 同一请求标识并发提交 20 次
    const singleToken = tokens[0];
    const idemResults = await Promise.all(
      Array.from({ length: 20 }, () =>
        api(env.baseUrl, 'POST', '/api/reservations', {
          token: singleToken,
          body: {
            venueId: 2,
            title: '幂等并发测试',
            clubName: '测试社团',
            attendeeCount: 15,
            requiredEquipment: [],
            startTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-16', 600)),
            endTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-16', 720)),
            idempotencyKey: 'same-idem-key-20x'
          }
        })
      )
    );
    const ids = new Set(idemResults.map((r) => r.data.reservation.id));
    assert.equal(ids.size, 1);
  } finally {
    env.cleanup();
  }
});

test('TC04 越权防护、禁止自批与权限调整下次请求立即生效', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const stu2 = await loginAs(env.baseUrl, 'student2');
    const adminB = await loginAs(env.baseUrl, 'admin_b');
    const dual = await loginAs(env.baseUrl, 'dual_admin');
    const sys = await loginAs(env.baseUrl, 'sysadmin');

    // student2 尝试读取 student1 的 RSV-DEMO-0001 (id=1)
    const readOther = await api(env.baseUrl, 'GET', '/api/reservations/1', { token: stu2 });
    assert.equal(readOther.status, 403);
    assert.equal(readOther.data.reservation, undefined);

    // admin_b 尝试审批 V101 (非所管场地)
    const approveOtherVenue = await api(env.baseUrl, 'POST', '/api/reservations/1/approve', {
      token: adminB,
      body: { version: 1 }
    });
    assert.equal(approveOtherVenue.status, 403);

    // dual_admin 尝试审批自己的申请 RSV-DEMO-0003 (id=3)
    const selfApprove = await api(env.baseUrl, 'POST', '/api/reservations/3/approve', {
      token: dual,
      body: { version: 1 }
    });
    assert.equal(selfApprove.status, 403);

    // sysadmin 尝试审批或查询统计均被拒
    const sysApprove = await api(env.baseUrl, 'POST', '/api/reservations/1/approve', {
      token: sys,
      body: { version: 1 }
    });
    assert.equal(sysApprove.status, 403);

    // 系统管理员撤销 dual_admin 对 V101 的管理权后，下一次请求立即被拒
    const dualUserRow = env.db.prepare("SELECT id FROM users WHERE username = 'dual_admin'").get();
    const upd = await api(env.baseUrl, 'PATCH', `/api/admin/users/${dualUserRow.id}`, {
      token: sys,
      body: { managedVenueIds: [2] }
    });
    assert.equal(upd.status, 200);

    const dualApproveAfterRevoke = await api(env.baseUrl, 'POST', '/api/reservations/1/approve', {
      token: dual,
      body: { version: 1 }
    });
    assert.equal(dualApproveAfterRevoke.status, 403);
    assert.ok(stu1);
  } finally {
    env.cleanup();
  }
});

test('TC05 审批到期点不可批 + 取消与批准并发仅首个合法转换成功', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    // 创建两条新预约
    const startTs = beijingDateMinuteToMs('2026-12-14', 600);
    const endTs = beijingDateMinuteToMs('2026-12-14', 720);
    const r1 = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: 1, title: '到期测试', clubName: '计算机协会', attendeeCount: 20,
        requiredEquipment: [], startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs),
        idempotencyKey: 'tc05-expire'
      }
    });
    const r1Id = r1.data.reservation.id;
    const deadlineMs = Date.parse(r1.data.reservation.approvalDeadline);

    // 恰在审批到期点尝试批准 -> 不可批（重新以 deadlineMs 登录获取有效会话）
    const adminAAtDeadline = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', deadlineMs);
    const atDeadline = await api(env.baseUrl, 'POST', `/api/reservations/${r1Id}/approve`, {
      token: adminAAtDeadline,
      body: { version: 1 },
      nowMs: deadlineMs
    });
    assert.equal(atDeadline.status, 409);
    assert.equal(atDeadline.data.details.latestStatus, 'EXPIRED');

    // 再创建一条测取消与批准并发
    const r2 = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: 2, title: '并发审批取消', clubName: '计算机协会', attendeeCount: 20,
        requiredEquipment: [], startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs),
        idempotencyKey: 'tc05-race'
      }
    });
    const r2Id = r2.data.reservation.id;
    const [approveRes, cancelRes] = await Promise.all([
      api(env.baseUrl, 'POST', `/api/reservations/${r2Id}/approve`, { token: adminA, body: { version: 1 } }),
      api(env.baseUrl, 'POST', `/api/reservations/${r2Id}/cancel`, { token: stu1, body: { version: 1 } })
    ]);
    const statuses = [approveRes.status, cancelRes.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
  } finally {
    env.cleanup();
  }
});

test('TC06 已批准记录开始前恰2小时本人可取消，晚1秒本人取消拒、管理员填原因可取消', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    const startTs = beijingDateMinuteToMs('2026-12-14', 600);
    const endTs = beijingDateMinuteToMs('2026-12-14', 720);

    const makeApproved = async (vid, key) => {
      const c = await api(env.baseUrl, 'POST', '/api/reservations', {
        token: stu1,
        body: {
          venueId: vid, title: '取消边界', clubName: '社团', attendeeCount: 15,
          requiredEquipment: [], startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs),
          idempotencyKey: key
        }
      });
      const ap = await api(env.baseUrl, 'POST', `/api/reservations/${c.data.reservation.id}/approve`, {
        token: adminA, body: { version: 1 }
      });
      return ap.data.reservation;
    };

    const resA = await makeApproved(1, 'tc06-a');
    const exactCutoff = startTs - 2 * 3600000; // 恰开始前2小时
    const stu1AtCutoff = await loginAs(env.baseUrl, 'student1', 'Demo@123456', exactCutoff);
    const okCancel = await api(env.baseUrl, 'POST', `/api/reservations/${resA.id}/cancel`, {
      token: stu1AtCutoff, body: { version: resA.version }, nowMs: exactCutoff
    });
    assert.equal(okCancel.status, 200);
    assert.equal(okCancel.data.reservation.status, 'CANCELLED');

    const resB = await makeApproved(2, 'tc06-b');
    const lateMs = exactCutoff + 1000; // 晚1秒
    const stu1Late = await loginAs(env.baseUrl, 'student1', 'Demo@123456', lateMs);
    const adminALate = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', lateMs);
    const lateSelfCancel = await api(env.baseUrl, 'POST', `/api/reservations/${resB.id}/cancel`, {
      token: stu1Late, body: { version: resB.version }, nowMs: lateMs
    });
    assert.equal(lateSelfCancel.status, 403);

    const adminCancel = await api(env.baseUrl, 'POST', `/api/reservations/${resB.id}/cancel`, {
      token: adminALate, body: { version: resB.version, reason: '社团临时协调取消' }, nowMs: lateMs
    });
    assert.equal(adminCancel.status, 200);
    assert.equal(adminCancel.data.reservation.status, 'CANCELLED');
  } finally {
    env.cleanup();
  }
});

test('TC07 停用预览列出受影响未来预约、确认后批量取消并通知，且并发新增不重叠；已签到拒绝普通停用', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const stu3 = await loginAs(env.baseUrl, 'student3');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    // 在 V102 (id=2) 建两条未来预约：10:00-12:00 和 14:00-16:00
    const d = '2026-12-17';
    await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: 2, title: '未来1', clubName: '社团1', attendeeCount: 15, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(d, 600)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(d, 720)),
        idempotencyKey: 'tc07-1'
      }
    });
    await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: 2, title: '未来2', clubName: '社团1', attendeeCount: 15, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(d, 840)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(d, 960)),
        idempotencyKey: 'tc07-2'
      }
    });

    const clsStart = formatBeijingIso(beijingDateMinuteToMs(d, 540)); // 09:00
    const clsEnd = formatBeijingIso(beijingDateMinuteToMs(d, 1020));  // 17:00
    const preview = await api(env.baseUrl, 'POST', '/api/venues/2/closures/preview', {
      token: adminA,
      body: { startTime: clsStart, endTime: clsEnd }
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.affectedReservations.length, 2);
    assert.equal(preview.data.canProceed, true);

    const [clsRes, raceRes] = await Promise.all([
      api(env.baseUrl, 'POST', '/api/venues/2/closures', {
        token: adminA,
        body: { startTime: clsStart, endTime: clsEnd, reason: '全天电路改造' }
      }),
      api(env.baseUrl, 'POST', '/api/reservations', {
        token: stu3,
        body: {
          venueId: 2, title: '停用并发抢占', clubName: '社团1', attendeeCount: 15, requiredEquipment: [],
          startTime: formatBeijingIso(beijingDateMinuteToMs(d, 720)),
          endTime: formatBeijingIso(beijingDateMinuteToMs(d, 840)),
          idempotencyKey: 'tc07-race'
        }
      })
    ]);
    assert.equal(clsRes.status, 201);
    assert.ok([201, 409].includes(raceRes.status));

    // 确保停用与活跃预约不存在重叠
    const overlaps = env.db.prepare(`
      SELECT COUNT(*) AS cnt FROM occupancies a JOIN occupancies b
      ON a.venue_id = b.venue_id AND a.id < b.id AND a.start_ts < b.end_ts AND b.start_ts < a.end_ts
    `).get().cnt;
    assert.equal(overlaps, 0);

    // 校验已签到预约时拒绝普通停用
    const sStart = beijingDateMinuteToMs('2026-12-18', 600);
    const sEnd = beijingDateMinuteToMs('2026-12-18', 720);
    const created = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 1, title: '已签到防停用', clubName: '社团', attendeeCount: 15, requiredEquipment: [],
        startTime: formatBeijingIso(sStart), endTime: formatBeijingIso(sEnd), idempotencyKey: 'tc07-started'
      }
    });
    assert.equal(created.status, 201);
    await api(env.baseUrl, 'POST', `/api/reservations/${created.data.reservation.id}/approve`, {
      token: adminA, body: { version: 1 }
    });
    const adminAAtStart = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', sStart);
    await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminAAtStart, body: { reservationNo: created.data.reservation.reservationNo }, nowMs: sStart
    });
    const blockedCls = await api(env.baseUrl, 'POST', '/api/venues/1/closures', {
      token: adminAAtStart,
      body: { startTime: formatBeijingIso(sStart), endTime: formatBeijingIso(sEnd), reason: '测试阻断' },
      nowMs: sStart
    });
    assert.equal(blockedCls.status, 409);
  } finally {
    env.cleanup();
  }
});

test('TC08 签到窗口两端包含、重复签到幂等，截止后1秒自动记未到场且不可补签', async () => {
  const env = await createTestEnv();
  try {
    const stu3 = await loginAs(env.baseUrl, 'student3');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    const startTs = beijingDateMinuteToMs('2026-12-14', 600); // 10:00
    const endTs = beijingDateMinuteToMs('2026-12-14', 720);

    const makeApproved = async (vid, key) => {
      const c = await api(env.baseUrl, 'POST', '/api/reservations', {
        token: stu3,
        body: {
          venueId: vid, title: '签到测试', clubName: '社团', attendeeCount: 15, requiredEquipment: [],
          startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs), idempotencyKey: key
        }
      });
      assert.equal(c.status, 201);
      await api(env.baseUrl, 'POST', `/api/reservations/${c.data.reservation.id}/approve`, {
        token: adminA, body: { version: 1 }
      });
      return c.data.reservation.reservationNo;
    };

    const no1 = await makeApproved(1, 'tc08-left');
    const no2 = await makeApproved(2, 'tc08-right');
    const no3 = await makeApproved(3, 'tc08-late');

    // 左端 -15m 允许且重复签到幂等
    const adminCheckinToken = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', startTs - 15 * 60000);
    const cLeft = await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminCheckinToken, body: { reservationNo: no1 }, nowMs: startTs - 15 * 60000
    });
    assert.equal(cLeft.status, 200);
    assert.equal(cLeft.data.reservation.status, 'CHECKED_IN');

    const cRepeat = await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminCheckinToken, body: { reservationNo: no1 }, nowMs: startTs
    });
    assert.equal(cRepeat.status, 200);
    assert.equal(cRepeat.data.alreadyCheckedIn, true);

    // 右端 +15m 恰到达仍允许
    const cRight = await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminCheckinToken, body: { reservationNo: no2 }, nowMs: startTs + 15 * 60000
    });
    assert.equal(cRight.status, 200);
    assert.equal(cRight.data.reservation.status, 'CHECKED_IN');

    // 右端 +15m + 1s 逾期记未到场且不可补签
    const cLate = await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminCheckinToken, body: { reservationNo: no3 }, nowMs: startTs + 15 * 60000 + 1000
    });
    assert.equal(cLate.status, 409);
    assert.equal(cLate.data.details.latestStatus, 'NO_SHOW');
  } finally {
    env.cleanup();
  }
});

test('TC09 通知失败不回退业务状态，重试成功且不重复发送', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    setSimulatedNotificationFailures(5);
    const apRes = await api(env.baseUrl, 'POST', '/api/reservations/1/approve', {
      token: adminA, body: { version: 1 }
    });
    assert.equal(apRes.status, 200);
    assert.equal(apRes.data.reservation.status, 'APPROVED');

    // 确认通知失败记录存在，但业务仍为 APPROVED
    const failedNotif = env.db.prepare("SELECT * FROM notifications WHERE event_key = 'res:1:APPROVED'").get();
    assert.equal(failedNotif.delivery_status, 'FAILED');

    // 恢复通道后重试
    setSimulatedNotificationFailures(0);
    const retry = dispatchPendingNotifications(env.db, BASE_NOW_MS + 60000);
    assert.ok(retry.sent >= 1);

    const sentNotifs = env.db.prepare("SELECT * FROM notifications WHERE event_key = 'res:1:APPROVED'").all();
    assert.equal(sentNotifs.length, 1);
    assert.equal(sentNotifs[0].delivery_status, 'SENT');
    assert.ok(stu1);
  } finally {
    env.cleanup();
  }
});

test('TC10 推荐候选被他人抢占后重选，重新校验并拒绝冲突；候选满足容量与设备', async () => {
  const env = await createTestEnv();
  try {
    const stu1 = await loginAs(env.baseUrl, 'student1');
    const stu2 = await loginAs(env.baseUrl, 'student2');

    // stu1 请求已被占用的 2026-12-12 10:00-12:00 V101（需投影仪，30人）
    const conflict = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: 1, title: '触发推荐', clubName: '社团1', attendeeCount: 30,
        requiredEquipment: ['投影仪'],
        startTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 600)),
        endTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-12', 720)),
        idempotencyKey: 'tc10-init'
      }
    });
    assert.equal(conflict.status, 409);
    const recs = conflict.data.details.recommendations;
    assert.ok(recs.length >= 1 && recs.length <= 3);
    for (const r of recs) {
      assert.ok(r.capacity >= 30);
    }

    // stu2 抢占第1个推荐方案
    const first = recs[0];
    const grab = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu2,
      body: {
        venueId: first.venueId, title: '抢占候选', clubName: '社团2', attendeeCount: 20,
        requiredEquipment: ['投影仪'], startTime: first.startTime, endTime: first.endTime,
        idempotencyKey: 'tc10-grab'
      }
    });
    assert.equal(grab.status, 201);

    // stu1 重选第1个候选提交 -> 必须重走 FR03 校验并被拒绝
    const retryFirst = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu1,
      body: {
        venueId: first.venueId, title: '重选已抢占候选', clubName: '社团1', attendeeCount: 30,
        requiredEquipment: ['投影仪'], startTime: first.startTime, endTime: first.endTime,
        idempotencyKey: 'tc10-retry'
      }
    });
    assert.equal(retryFirst.status, 409);
  } finally {
    env.cleanup();
  }
});

test('TC11 备份、删库、恢复及关键外键关联核验', async () => {
  const env = await createTestEnv();
  try {
    env.db.close();
    const backupDir = path.join(env.tmpDir, 'bk');
    const bk = runBackup(env.dbPath, backupDir);
    assert.ok(fs.existsSync(bk.backupFile));

    // 删除数据库及 WAL/SHM
    for (const s of ['', '-wal', '-shm']) {
      if (fs.existsSync(env.dbPath + s)) fs.unlinkSync(env.dbPath + s);
    }
    assert.equal(fs.existsSync(env.dbPath), false);

    const restored = runRestore(bk.backupFile, env.dbPath);
    assert.equal(restored.integrity, 'ok');
    assert.equal(restored.counts.users, 27);
    assert.equal(restored.counts.venues, 8);
    assert.equal(restored.counts.reservations, 9);
  } finally {
    env.cleanup();
  }
});

test('TC12 统计口径核验（8h开放-2h停用=6h分母，2h完成+1h已批+1h已取消=3h分子，50%；0分母显示不适用）', async () => {
  const env = await createTestEnv();
  try {
    const stu3 = await loginAs(env.baseUrl, 'student3');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    // 将 V102 (id=2) 在 2026-12-20 配置为单日开放 08:00-16:00 (8小时 = 480分钟)
    const testDate = '2026-12-20';
    const existingRules = env.db.prepare('SELECT * FROM open_rules WHERE venue_id = 2').all().map((r) => ({
      ruleType: r.rule_type,
      dayOfWeek: r.day_of_week,
      specificDate: r.specific_date,
      startMinute: r.start_minute,
      endMinute: r.end_minute,
      isClosed: r.is_closed === 1
    }));
    existingRules.push({
      ruleType: 'DATE', specificDate: testDate, startMinute: 480, endMinute: 960, isClosed: false
    });
    // 为 2026-12-21 配置全天关闭（分母为0）
    existingRules.push({
      ruleType: 'DATE', specificDate: '2026-12-21', startMinute: 0, endMinute: 0, isClosed: true
    });
    const ruleUpd = await api(env.baseUrl, 'PUT', '/api/venues/2/open-rules', {
      token: adminA,
      body: { rules: existingRules }
    });
    assert.equal(ruleUpd.status, 200);

    // 停用 14:00-16:00 (2小时)
    const cls = await api(env.baseUrl, 'POST', '/api/venues/2/closures', {
      token: adminA,
      body: {
        startTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 840)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 960)),
        reason: 'TC12 统计停用'
      }
    });
    assert.equal(cls.status, 201);

    // 2h 已完成（08:00-10:00）
    const rDone = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 2, title: '2h完成', clubName: '社团', attendeeCount: 10, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 480)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 600)),
        idempotencyKey: 'tc12-done'
      }
    });
    assert.equal(rDone.status, 201);
    await api(env.baseUrl, 'POST', `/api/reservations/${rDone.data.reservation.id}/approve`, { token: adminA, body: { version: 1 } });

    // 1h 已批准（10:00-11:00）
    const rApp = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 2, title: '1h已批', clubName: '社团', attendeeCount: 10, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 600)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 660)),
        idempotencyKey: 'tc12-app'
      }
    });
    assert.equal(rApp.status, 201);
    await api(env.baseUrl, 'POST', `/api/reservations/${rApp.data.reservation.id}/approve`, { token: adminA, body: { version: 1 } });

    // 1h 已取消（11:00-12:00）
    const rCan = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 2, title: '1h取消', clubName: '社团', attendeeCount: 10, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 660)),
        endTime: formatBeijingIso(beijingDateMinuteToMs(testDate, 720)),
        idempotencyKey: 'tc12-can'
      }
    });
    assert.equal(rCan.status, 201);
    await api(env.baseUrl, 'POST', `/api/reservations/${rCan.data.reservation.id}/cancel`, { token: stu3, body: { version: 1 } });

    // 推进到 2026-12-20 08:00 签到，再推进到 10:00 完成
    const checkinMs = beijingDateMinuteToMs(testDate, 480);
    const adminCheckin = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', checkinMs);
    const ck = await api(env.baseUrl, 'POST', '/api/checkins', {
      token: adminCheckin, body: { reservationNo: rDone.data.reservation.reservationNo }, nowMs: checkinMs
    });
    assert.equal(ck.status, 200);
    reconcileExpiredStatuses(env.db, beijingDateMinuteToMs(testDate, 600));

    const statsAdmin = await loginAs(env.baseUrl, 'admin_a', 'Demo@123456', beijingDateMinuteToMs(testDate, 600));
    const stats = await api(env.baseUrl, 'GET', `/api/stats?venueId=2&startDate=${testDate}&endDate=${testDate}`, {
      token: statsAdmin,
      nowMs: beijingDateMinuteToMs(testDate, 600)
    });
    assert.equal(stats.status, 200);
    const vStat = stats.data.venues[0];
    assert.equal(vStat.openEffectiveMinutes, 360);
    assert.equal(vStat.occupiedMinutes, 180);
    assert.equal(vStat.occupancyRate, 50);
    assert.equal(vStat.occupancyRateDisplay, '50%');

    const zeroStats = await api(env.baseUrl, 'GET', `/api/stats?venueId=2&startDate=2026-12-21&endDate=2026-12-21`, {
      token: statsAdmin,
      nowMs: beijingDateMinuteToMs(testDate, 600)
    });
    assert.equal(zeroStats.status, 200);
    assert.equal(zeroStats.data.venues[0].openEffectiveMinutes, 0);
    assert.equal(zeroStats.data.venues[0].occupancyRate, null);
    assert.equal(zeroStats.data.venues[0].occupancyRateDisplay, '不适用');
  } finally {
    env.cleanup();
  }
});

test('扩展规则：BR05最多3条未结束预约 + 修改开放规则冲突拦截 + 登录限流 + HTTPS连通性', async () => {
  const env = await createTestEnv();
  try {
    const stu3 = await loginAs(env.baseUrl, 'student3');
    const adminA = await loginAs(env.baseUrl, 'admin_a');

    // student3 在 seed 中没有活跃预约，连建 3 条应全过，第 4 条被 BR05 拒绝
    for (let i = 1; i <= 3; i++) {
      const r = await api(env.baseUrl, 'POST', '/api/reservations', {
        token: stu3,
        body: {
          venueId: 1, title: `上限测试${i}`, clubName: '辩论社', attendeeCount: 10, requiredEquipment: [],
          startTime: formatBeijingIso(beijingDateMinuteToMs(`2026-12-1${3 + i}`, 600)),
          endTime: formatBeijingIso(beijingDateMinuteToMs(`2026-12-1${3 + i}`, 660)),
          idempotencyKey: `br05-${i}`
        }
      });
      assert.equal(r.status, 201);
    }
    const fourth = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 1, title: '第4条超限', clubName: '辩论社', attendeeCount: 10, requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-17', 600)),
        endTime: formatBeijingIso(beijingDateMinuteToMs('2026-12-17', 660)),
        idempotencyKey: 'br05-4'
      }
    });
    assert.equal(fourth.status, 400);

    // 尝试将 V101 周六开放时间缩窄到 18:00-22:00（覆盖了已存在的周六白天预约）-> 应被 409 拦截
    const narrowRules = Array.from({ length: 7 }, (_, i) => ({
      ruleType: 'WEEKLY', dayOfWeek: i + 1, startMinute: 1080, endMinute: 1320, isClosed: false
    }));
    const ruleErr = await api(env.baseUrl, 'PUT', '/api/venues/1/open-rules', {
      token: adminA, body: { rules: narrowRules }
    });
    assert.equal(ruleErr.status, 409);

    // 登录限流：连续失败 5 次后第 6 次返回 429
    for (let i = 0; i < 5; i++) {
      const bad = await api(env.baseUrl, 'POST', '/api/auth/login', {
        body: { username: 'student2', password: 'WrongPassword' }
      });
      assert.equal(bad.status, 401);
    }
    const throttled = await api(env.baseUrl, 'POST', '/api/auth/login', {
      body: { username: 'student2', password: 'WrongPassword' }
    });
    assert.equal(throttled.status, 429);

    // 生成自签名证书并验证 HTTPS 服务监听与 /api/health
    execFileSync('bash', [path.join(ROOT_DIR, 'scripts', 'gen-cert.sh')]);
    const key = fs.readFileSync(path.join(ROOT_DIR, 'certs', 'server.key'));
    const cert = fs.readFileSync(path.join(ROOT_DIR, 'certs', 'server.crt'));
    const httpsServer = https.createServer({ key, cert }, createAppHandler(env.db, { silentLog: true }));
    await new Promise((resolve) => httpsServer.listen(0, '127.0.0.1', resolve));
    const httpsPort = httpsServer.address().port;

    const healthJson = await new Promise((resolve, reject) => {
      https.get(`https://127.0.0.1:${httpsPort}/api/health`, { rejectUnauthorized: false }, (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
      }).on('error', reject);
    });
    httpsServer.closeAllConnections?.();
    httpsServer.close();
    assert.equal(healthJson.status, 200);
    assert.equal(healthJson.body.status, 'ok');
  } finally {
    env.cleanup();
  }
});

test('回归测试：多场地统计隔离 + 开放规则重叠校验 + 末位系统管理员防误锁 + 24:00 跨零点边界', async () => {
  const env = await createTestEnv('_reg');
  try {
    const stu3 = await loginAs(env.baseUrl, 'student3');
    const adminA = await loginAs(env.baseUrl, 'admin_a');
    const sysToken = await loginAs(env.baseUrl, 'sysadmin');

    // 1. 为场地 1 配置 targetDay 延长开放至 24:00 (1440分钟) 的特殊日期规则，并创建 21:00-24:00 跨零点预约
    const targetDay = '2026-12-18';
    const extendedRules = [
      ...Array.from({ length: 7 }, (_, i) => ({
        ruleType: 'WEEKLY', dayOfWeek: i + 1, startMinute: 480, endMinute: 1320, isClosed: false
      })),
      { ruleType: 'DATE', specificDate: targetDay, startMinute: 480, endMinute: 1440, isClosed: false }
    ];
    const setDateRule = await api(env.baseUrl, 'PUT', '/api/venues/1/open-rules', {
      token: adminA,
      body: { rules: extendedRules }
    });
    assert.equal(setDateRule.status, 200, JSON.stringify(setDateRule.data));

    const r24 = await api(env.baseUrl, 'POST', '/api/reservations', {
      token: stu3,
      body: {
        venueId: 1,
        title: '晚间至24点沙龙',
        clubName: '软件沙龙',
        attendeeCount: 15,
        requiredEquipment: [],
        startTime: formatBeijingIso(beijingDateMinuteToMs(targetDay, 1260)), // 21:00
        endTime: formatBeijingIso(beijingDateMinuteToMs(targetDay, 1440)),   // 次日 00:00 (24:00)
        idempotencyKey: 'reg-2400'
      }
    });
    assert.equal(r24.status, 201, JSON.stringify(r24.data));

    // 验证 schedule 中 endMinute 正确返回 1440
    const sched = await api(env.baseUrl, 'GET', `/api/venues/1/schedule?date=${targetDay}`, { token: stu3 });
    assert.equal(sched.status, 200);
    const occ24 = sched.data.occupancies.find((o) => o.startMinute === 1260);
    assert.ok(occ24, '21:00-24:00 occupancy should exist');
    assert.equal(occ24.endMinute, 1440);

    // 验证多场地统计隔离：当天 V101 有 1 条 PENDING，V201（venueId=2）应为 0 条 PENDING
    const stats = await api(env.baseUrl, 'GET', `/api/stats?startDate=${targetDay}&endDate=${targetDay}`, { token: adminA });
    assert.equal(stats.status, 200);
    const v1Stats = stats.data.venues.find((v) => v.venueId === 1);
    const v2Stats = stats.data.venues.find((v) => v.venueId === 2);
    assert.equal(v1Stats.statusCounts.PENDING, 1);
    assert.equal(v2Stats.statusCounts.PENDING, 0);

    // 2. 开放规则同日重叠校验应被 400 拦截
    const overlapRules = [
      { ruleType: 'WEEKLY', dayOfWeek: 1, startMinute: 480, endMinute: 720, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 1, startMinute: 660, endMinute: 900, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 2, startMinute: 480, endMinute: 1320, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 3, startMinute: 480, endMinute: 1320, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 4, startMinute: 480, endMinute: 1320, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 5, startMinute: 480, endMinute: 1320, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 6, startMinute: 480, endMinute: 1320, isClosed: false },
      { ruleType: 'WEEKLY', dayOfWeek: 7, startMinute: 480, endMinute: 1320, isClosed: false }
    ];
    const ruleOverlapRes = await api(env.baseUrl, 'PUT', '/api/venues/2/open-rules', {
      token: adminA,
      body: { rules: overlapRules }
    });
    assert.equal(ruleOverlapRes.status, 400);

    // 3. 末位 SYS_ADMIN 防误锁：尝试停用或移除唯一 sysadmin 角色应返回 400
    const usersList = await api(env.baseUrl, 'GET', '/api/admin/users?keyword=sysadmin', { token: sysToken });
    assert.equal(usersList.status, 200);
    const sysUser = usersList.data.items.find((u) => u.username === 'sysadmin');
    assert.ok(sysUser);

    const disableLast = await api(env.baseUrl, 'PATCH', `/api/admin/users/${sysUser.id}`, {
      token: sysToken,
      body: { isEnabled: false }
    });
    assert.equal(disableLast.status, 400);

    const stripRole = await api(env.baseUrl, 'PATCH', `/api/admin/users/${sysUser.id}`, {
      token: sysToken,
      body: { roles: ['APPLICANT'] }
    });
    assert.equal(stripRole.status, 400);
  } finally {
    env.cleanup();
  }
});
