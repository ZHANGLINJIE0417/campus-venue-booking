/**
 * 【模块职责】数据库初始化与测试数据构造脚本（支持默认演示模式与NFR01万级压测数据模式）
 * 【对应需求编号】第7.2节, NFR01, NFR08
 * 【负责成员】张林杰
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../src/crypto.js';
import { openDatabase, withTransaction } from '../src/db.js';
import { addBeijingDays, beijingDateMinuteToMs, getBeijingDateStr } from '../src/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const out = { scale: 'demo', db: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--scale=')) out.scale = a.split('=')[1];
    else if (a === '--scale' && argv[i + 1]) out.scale = argv[++i];
    else if (a.startsWith('--db=')) out.db = a.split('=')[1];
    else if (a === '--db' && argv[i + 1]) out.db = argv[++i];
  }
  return out;
}

export function seedDemoDatabase(db, nowMs = Date.now()) {
  const pwHash = hashPassword('Demo@123456');

  return withTransaction(db, () => {
    const insUser = db.prepare(`
      INSERT INTO users (username, name, password_hash, roles_json, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `);

    const users = [
      { username: 'sysadmin', name: '张系统', roles: ['SYS_ADMIN'] },
      { username: 'admin_a', name: '江场地A', roles: ['VENUE_ADMIN'] },
      { username: 'admin_b', name: '林场地B', roles: ['VENUE_ADMIN'] },
      { username: 'dual_admin', name: '樊双角色', roles: ['APPLICANT', 'VENUE_ADMIN'] },
      { username: 'student1', name: '赖同学', roles: ['APPLICANT'] },
      { username: 'student2', name: '陈同学', roles: ['APPLICANT'] },
      { username: 'student3', name: '林同学', roles: ['APPLICANT'] }
    ];

    const userIds = {};
    for (const u of users) {
      const info = insUser.run(u.username, u.name, pwHash, JSON.stringify(u.roles), nowMs, nowMs);
      userIds[u.username] = Number(info.lastInsertRowid);
    }

    const insVenue = db.prepare(`
      INSERT INTO venues (code, name, location, capacity, equipment_json, description, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    const venues = [
      { code: 'V101', name: '学生活动中心 101 室', location: '大学城学生活动中心 1F', capacity: 50, eq: ['投影仪', '音响', '话筒'], desc: '中型社团例会与排练活动室' },
      { code: 'V102', name: '学生活动中心 102 室', location: '大学城学生活动中心 1F', capacity: 35, eq: ['投影仪', '白板'], desc: '小型研讨与读书沙龙室' },
      { code: 'V201', name: '社团多功能厅 201', location: '大学城学生活动中心 2F', capacity: 120, eq: ['投影仪', '音响', '话筒', 'LED屏'], desc: '大型讲座、路演与文艺晚会场地' },
      { code: 'V202', name: '创意工坊 202', location: '大学城学生活动中心 2F', capacity: 40, eq: ['白板', '录播'], desc: '手工、编程黑客松及工作坊场地' },
      { code: 'V301', name: '青年会议室 301', location: '行政副楼 3F', capacity: 25, eq: ['投影仪', '白板', '视频会议'], desc: '社团骨干联席会议室' },
      { code: 'V302', name: '学术报告厅 302', location: '行政副楼 3F', capacity: 200, eq: ['投影仪', '音响', '话筒', 'LED屏', '录播'], desc: '校级竞赛答辩与学术沙龙报告厅' },
      { code: 'V401', name: '舞蹈排练室 401', location: '文体馆 4F', capacity: 45, eq: ['音响', '镜墙'], desc: '艺术团与街舞社排练专用（每日两段开放）' },
      { code: 'V402', name: '辩论与演讲厅 402', location: '文体馆 4F', capacity: 60, eq: ['投影仪', '话筒', '计时器'], desc: '辩论赛、模拟联合国专用场地' }
    ];

    const venueIds = [];
    for (const v of venues) {
      const info = insVenue.run(v.code, v.name, v.location, v.capacity, JSON.stringify(v.eq), v.desc, nowMs, nowMs);
      venueIds.push(Number(info.lastInsertRowid));
    }

    const insRule = db.prepare(`
      INSERT INTO open_rules (venue_id, rule_type, day_of_week, specific_date, start_minute, end_minute, is_closed)
      VALUES (?, 'WEEKLY', ?, NULL, ?, ?, 0)
    `);
    for (let i = 0; i < venueIds.length; i++) {
      const vid = venueIds[i];
      for (let dow = 1; dow <= 7; dow++) {
        if (i === 6) {
          // V401 分两段开放：09:00-12:00 与 14:00-21:00
          insRule.run(vid, dow, 540, 720);
          insRule.run(vid, dow, 840, 1260);
        } else {
          insRule.run(vid, dow, 480, 1320);
        }
      }
    }

    // 分配管理范围：admin_a 管前4个 + V401；admin_b 管后4个；dual_admin 管 V101, V102
    const insVa = db.prepare('INSERT INTO venue_admins (user_id, venue_id, created_ts) VALUES (?, ?, ?)');
    for (const vid of [venueIds[0], venueIds[1], venueIds[2], venueIds[3], venueIds[6]]) {
      insVa.run(userIds.admin_a, vid, nowMs);
    }
    for (const vid of [venueIds[4], venueIds[5], venueIds[6], venueIds[7]]) {
      insVa.run(userIds.admin_b, vid, nowMs);
    }
    for (const vid of [venueIds[0], venueIds[1]]) {
      insVa.run(userIds.dual_admin, vid, nowMs);
    }

    const todayStr = getBeijingDateStr(nowMs);
    const tomorrowStr = addBeijingDays(todayStr, 1);
    const day2Str = addBeijingDays(todayStr, 2);
    const day3Str = addBeijingDays(todayStr, 3);
    const yesterdayStr = addBeijingDays(todayStr, -1);
    const twoDaysAgoStr = addBeijingDays(todayStr, -2);

    const insRes = db.prepare(`
      INSERT INTO reservations (
        reservation_no, applicant_id, venue_id,
        applicant_name_snapshot, venue_name_snapshot, venue_code_snapshot, venue_location_snapshot,
        club_name, title, description, attendee_count, required_equipment_json,
        start_ts, end_ts, status, approval_deadline_ts, version, idempotency_key,
        decision_reason, created_ts, updated_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);
    const insOcc = db.prepare(`
      INSERT INTO occupancies (venue_id, start_ts, end_ts, source_type, source_id, created_ts)
      VALUES (?, ?, ?, 'RESERVATION', ?, ?)
    `);
    const insHist = db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const demoSamples = [
      {
        no: 'RSV-DEMO-0001',
        applicant: 'student1',
        vIdx: 0,
        club: '计算机协会',
        title: '算法竞赛赛前分享会',
        count: 35,
        eq: ['投影仪'],
        startTs: beijingDateMinuteToMs(day2Str, 600), // 10:00
        endTs: beijingDateMinuteToMs(day2Str, 720),   // 12:00
        status: 'PENDING',
        reason: null,
        occupy: true
      },
      {
        no: 'RSV-DEMO-0002',
        applicant: 'student2',
        vIdx: 0,
        club: '吉他社',
        title: '秋季弹唱沙龙',
        count: 30,
        eq: ['音响'],
        startTs: beijingDateMinuteToMs(day2Str, 840), // 14:00
        endTs: beijingDateMinuteToMs(day2Str, 960),   // 16:00
        status: 'APPROVED',
        reason: null,
        occupy: true
      },
      {
        no: 'RSV-DEMO-0003',
        applicant: 'dual_admin',
        vIdx: 0,
        club: '开源社',
        title: 'Linux 安装派对（双角色申请示例）',
        count: 25,
        eq: ['投影仪'],
        startTs: beijingDateMinuteToMs(day3Str, 540), // 09:00
        endTs: beijingDateMinuteToMs(day3Str, 660),   // 11:00
        status: 'PENDING',
        reason: null,
        occupy: true
      },
      {
        no: 'RSV-DEMO-0004',
        applicant: 'student1',
        vIdx: 1,
        club: '读书会',
        title: '人文经典导读',
        count: 20,
        eq: ['投影仪'],
        startTs: nowMs - 10 * 60000, // 正在进行中窗口，可供演示或仅作已签到示例
        endTs: nowMs + 110 * 60000,
        status: 'CHECKED_IN',
        reason: null,
        occupy: false // 对齐30分钟由下面固定日期生成更好
      }
    ];

    // 使用整点/半点基准重新构造 CHECKED_IN、COMPLETED、NO_SHOW、REJECTED、CANCELLED、EXPIRED
    demoSamples[3] = {
      no: 'RSV-DEMO-0004',
      applicant: 'student1',
      vIdx: 1,
      club: '读书会',
      title: '人文经典导读',
      count: 20,
      eq: ['投影仪'],
      startTs: beijingDateMinuteToMs(yesterdayStr, 600),
      endTs: beijingDateMinuteToMs(yesterdayStr, 720),
      status: 'COMPLETED',
      reason: null,
      occupy: false
    };

    const moreSamples = [
      {
        no: 'RSV-DEMO-0005',
        applicant: 'student2',
        vIdx: 2,
        club: '街舞社',
        title: '迎新晚会彩排',
        count: 80,
        eq: ['音响', '话筒'],
        startTs: beijingDateMinuteToMs(yesterdayStr, 840),
        endTs: beijingDateMinuteToMs(yesterdayStr, 960),
        status: 'NO_SHOW',
        reason: '超过签到窗口仍未签到，系统自动记为未到场',
        occupy: false
      },
      {
        no: 'RSV-DEMO-0006',
        applicant: 'student3',
        vIdx: 2,
        club: '摄影协会',
        title: '商业人像摄影实训',
        count: 60,
        eq: ['投影仪'],
        startTs: beijingDateMinuteToMs(twoDaysAgoStr, 600),
        endTs: beijingDateMinuteToMs(twoDaysAgoStr, 720),
        status: 'REJECTED',
        reason: '该时段与校级彩排准备重叠，请调整至周六下午',
        occupy: false
      },
      {
        no: 'RSV-DEMO-0007',
        applicant: 'student1',
        vIdx: 3,
        club: '机器人俱乐部',
        title: '电控焊接基础培训',
        count: 25,
        eq: ['白板'],
        startTs: beijingDateMinuteToMs(tomorrowStr, 900),
        endTs: beijingDateMinuteToMs(tomorrowStr, 1020),
        status: 'CANCELLED',
        reason: '申请人主动取消',
        occupy: false
      },
      {
        no: 'RSV-DEMO-0008',
        applicant: 'student3',
        vIdx: 4,
        club: '辩论社',
        title: '新生杯辩论赛抽签会',
        count: 18,
        eq: ['投影仪'],
        startTs: beijingDateMinuteToMs(twoDaysAgoStr, 840),
        endTs: beijingDateMinuteToMs(twoDaysAgoStr, 960),
        status: 'EXPIRED',
        reason: '超过审批截止时间，系统自动失效并释放时段',
        occupy: false
      },
      {
        no: 'RSV-DEMO-0009',
        applicant: 'student2',
        vIdx: 5,
        club: '天文学会',
        title: '星空观测科普讲座',
        count: 150,
        eq: ['投影仪', '音响', '话筒'],
        startTs: beijingDateMinuteToMs(day2Str, 1140),
        endTs: beijingDateMinuteToMs(day2Str, 1260),
        status: 'APPROVED',
        reason: null,
        occupy: true
      }
    ];

    const allSamples = [...demoSamples, ...moreSamples];
    for (let idx = 0; idx < allSamples.length; idx++) {
      const s = allSamples[idx];
      const v = venues[s.vIdx];
      const vid = venueIds[s.vIdx];
      const uid = userIds[s.applicant];
      const uname = users.find((u) => u.username === s.applicant).name;
      const deadline = Math.min(nowMs + 24 * 3600000, s.startTs - 2 * 3600000);
      const info = insRes.run(
        s.no,
        uid,
        vid,
        uname,
        v.name,
        v.code,
        v.location,
        s.club,
        s.title,
        `${s.club}开展的${s.title}活动`,
        s.count,
        JSON.stringify(s.eq),
        s.startTs,
        s.endTs,
        s.status,
        deadline,
        `seed-${s.no}`,
        s.reason,
        nowMs - 3600000,
        nowMs
      );
      const rid = Number(info.lastInsertRowid);
      if (s.occupy) {
        insOcc.run(vid, s.startTs, s.endTs, rid, nowMs);
      }
      insHist.run(rid, null, 'PENDING', uid, uname, 'USER', '提交预约申请', nowMs - 3600000);
      if (s.status !== 'PENDING') {
        if (s.status === 'COMPLETED') {
          insHist.run(rid, 'PENDING', 'APPROVED', userIds.admin_a, '江场地A', 'USER', '管理员审批通过', nowMs - 3000000);
          insHist.run(rid, 'APPROVED', 'CHECKED_IN', userIds.admin_a, '江场地A', 'USER', '管理员核验到场签到', nowMs - 2000000);
          insHist.run(rid, 'CHECKED_IN', 'COMPLETED', null, '系统自动任务', 'SYSTEM', '活动时间已结束，系统自动标记为已完成', nowMs - 1000000);
          db.prepare('INSERT INTO checkins (reservation_id, verifier_id, verifier_name, checked_in_ts) VALUES (?, ?, ?, ?)').run(
            rid, userIds.admin_a, '江场地A', nowMs - 2000000
          );
        } else {
          const isSys = ['NO_SHOW', 'EXPIRED'].includes(s.status);
          insHist.run(
            rid,
            'PENDING',
            s.status,
            isSys ? null : userIds.admin_a,
            isSys ? '系统自动任务' : '江场地A',
            isSys ? 'SYSTEM' : 'USER',
            s.reason || '状态更新',
            nowMs - 1000000
          );
        }
      }
    }

    // 添加一条未来停用区间示例（V402 明天 10:00-12:00）
    const clsStart = beijingDateMinuteToMs(tomorrowStr, 600);
    const clsEnd = beijingDateMinuteToMs(tomorrowStr, 720);
    const clsInfo = db.prepare(`
      INSERT INTO closures (venue_id, start_ts, end_ts, reason, status, created_by, created_ts)
      VALUES (?, ?, ?, '多媒体设备年度检修', 'ACTIVE', ?, ?)
    `).run(venueIds[7], clsStart, clsEnd, userIds.admin_b, nowMs);
    db.prepare(`
      INSERT INTO occupancies (venue_id, start_ts, end_ts, source_type, source_id, created_ts)
      VALUES (?, ?, ?, 'CLOSURE', ?, ?)
    `).run(venueIds[7], clsStart, clsEnd, Number(clsInfo.lastInsertRowid), nowMs);

    // 示范站内通知
    db.prepare(`
      INSERT INTO notifications (event_key, recipient_id, reservation_id, title, content, delivery_status, created_ts, sent_ts)
      VALUES ('seed:welcome:student1', ?, NULL, '欢迎使用校园社团活动场地预约系统', '系统已完成初始化，您可按日期与容量筛选场地并提交预约。', 'SENT', ?, ?)
    `).run(userIds.student1, nowMs, nowMs);

    db.prepare(`
      INSERT INTO audit_logs (request_id, actor_id, actor_name, action, target_type, target_id, result, detail_json, duration_ms, created_ts)
      VALUES ('seed-init', ?, '张系统', 'SYSTEM_SEED', 'DATABASE', 'demo', 'SUCCESS', '{"users":7,"venues":8}', 12, ?)
    `).run(userIds.sysadmin, nowMs);

    return { users: users.length, venues: venues.length, reservations: allSamples.length };
  });
}

export function seedLoadTestDatabase(db, nowMs = Date.now()) {
  const pwHash = hashPassword('Load@123456');
  const todayStr = getBeijingDateStr(nowMs);

  return withTransaction(db, () => {
    const insUser = db.prepare(`
      INSERT INTO users (username, name, password_hash, roles_json, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `);
    const userIds = [];
    for (let i = 1; i <= 500; i++) {
      const roles = i <= 10 ? ['SYS_ADMIN'] : i <= 60 ? ['VENUE_ADMIN', 'APPLICANT'] : ['APPLICANT'];
      const info = insUser.run(
        `load_user_${String(i).padStart(3, '0')}`,
        `压测用户${i}`,
        pwHash,
        JSON.stringify(roles),
        nowMs,
        nowMs
      );
      userIds.push(Number(info.lastInsertRowid));
    }

    const insVenue = db.prepare(`
      INSERT INTO venues (code, name, location, capacity, equipment_json, description, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, ?, '压测场地', 1, ?, ?)
    `);
    const insRule = db.prepare(`
      INSERT INTO open_rules (venue_id, rule_type, day_of_week, specific_date, start_minute, end_minute, is_closed)
      VALUES (?, 'WEEKLY', ?, NULL, 480, 1320, 0)
    `);
    const insVa = db.prepare('INSERT INTO venue_admins (user_id, venue_id, created_ts) VALUES (?, ?, ?)');

    const venueIds = [];
    const eqPool = [['投影仪'], ['投影仪', '音响'], ['投影仪', '白板', '话筒']];
    for (let i = 1; i <= 50; i++) {
      const code = `LV${String(i).padStart(3, '0')}`;
      const info = insVenue.run(
        code,
        `压测活动室 ${code}`,
        `教学区 ${(i % 5) + 1} 号楼`,
        30 + (i % 6) * 20,
        JSON.stringify(eqPool[i % 3]),
        nowMs,
        nowMs
      );
      const vid = Number(info.lastInsertRowid);
      venueIds.push(vid);
      for (let dow = 1; dow <= 7; dow++) {
        insRule.run(vid, dow);
      }
      // 每个场地分配一个管理员
      insVa.run(userIds[10 + ((i - 1) % 50)], vid, nowMs);
    }

    const insRes = db.prepare(`
      INSERT INTO reservations (
        reservation_no, applicant_id, venue_id,
        applicant_name_snapshot, venue_name_snapshot, venue_code_snapshot, venue_location_snapshot,
        club_name, title, description, attendee_count, required_equipment_json,
        start_ts, end_ts, status, approval_deadline_ts, version, idempotency_key,
        decision_reason, created_ts, updated_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 20, '["投影仪"]', ?, ?, ?, ?, 1, ?, NULL, ?, ?)
    `);
    const insOcc = db.prepare(`
      INSERT INTO occupancies (venue_id, start_ts, end_ts, source_type, source_id, created_ts)
      VALUES (?, ?, ?, 'RESERVATION', ?, ?)
    `);

    // 50场地 * 200条历史/未来预约 = 10,000条（过去历史为COMPLETED/CANCELLED，未来少量占满固定错开槽位）
    let count = 0;
    for (let vIdx = 0; vIdx < 50; vIdx++) {
      const vid = venueIds[vIdx];
      const code = `LV${String(vIdx + 1).padStart(3, '0')}`;
      for (let j = 0; j < 200; j++) {
        count += 1;
        const applicantUid = userIds[60 + ((vIdx * 7 + j) % 440)];
        const isFutureActive = j < 6; // 每场地未来第2-7天各放1条占满18:00-20:00，其余历史终态保证10,000规模同时不堵塞压测白天slot
        const dayOffset = isFutureActive ? (2 + j) : -(1 + Math.floor(j / 3));
        const dateStr = addBeijingDays(todayStr, dayOffset);
        const startMin = isFutureActive ? 1080 : 480 + (j % 3) * 180;
        const endMin = startMin + 120;
        const startTs = beijingDateMinuteToMs(dateStr, startMin);
        const endTs = beijingDateMinuteToMs(dateStr, endMin);
        const status = isFutureActive ? 'APPROVED' : (j % 5 === 0 ? 'CANCELLED' : 'COMPLETED');

        const rNo = `LRS-${String(count).padStart(6, '0')}`;
        const info = insRes.run(
          rNo,
          applicantUid,
          vid,
          `压测用户`,
          `压测活动室 ${code}`,
          code,
          `教学区`,
          `压测社团${(count % 20) + 1}`,
          `压测活动 ${count}`,
          startTs,
          endTs,
          status,
          startTs - 7200000,
          `load-seed-${count}`,
          nowMs - 86400000,
          nowMs
        );
        if (isFutureActive) {
          insOcc.run(vid, startTs, endTs, Number(info.lastInsertRowid), nowMs);
        }
      }
    }

    return { users: 500, venues: 50, reservations: count };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const targetDb = path.resolve(ROOT_DIR, opts.db || process.env.DB_PATH || 'data/campus_booking.db');
  if (fs.existsSync(targetDb)) fs.unlinkSync(targetDb);
  if (fs.existsSync(targetDb + '-wal')) fs.unlinkSync(targetDb + '-wal');
  if (fs.existsSync(targetDb + '-shm')) fs.unlinkSync(targetDb + '-shm');

  const db = openDatabase(targetDb);
  const summary = opts.scale === 'load' ? seedLoadTestDatabase(db) : seedDemoDatabase(db);
  db.close();
  console.log(`Seed (${opts.scale}) completed for ${targetDb}:`, JSON.stringify(summary));
}
