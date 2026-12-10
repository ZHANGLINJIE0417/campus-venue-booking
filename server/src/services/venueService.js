/**
 * 【模块职责】场地信息查询、按日时间表隐私脱敏、开放规则维护及场地停用/恢复原子处理
 * 【对应需求编号】FR02, FR04, FR07, UC04, BR03, BR04, BR10, NFR08
 * 【负责成员】江南
 */
import { toSqlVal, withTransaction } from '../db.js';
import {
  beijingDateMinuteToMs,
  beijingDateToRangeMs,
  formatBeijingIso,
  getBeijingDateStr,
  getBeijingDayOfWeek,
  getBeijingMinutesOfDay,
  isAligned30Min,
  isValidDateStr,
  minuteToHHmm,
  parseIsoWithTimezone
} from '../time.js';
import { writeAuditLog } from './auditService.js';
import { conflictError, forbiddenError, notFoundError, validationError } from './errors.js';
import { enqueueNotification } from './notificationService.js';
import { reconcileExpiredStatuses } from './reconcileService.js';

export function hasRole(user, role) {
  return Boolean(user && Array.isArray(user.roles) && user.roles.includes(role));
}

export function canManageVenue(user, venueId) {
  return hasRole(user, 'VENUE_ADMIN') && Array.isArray(user.managedVenueIds) && user.managedVenueIds.includes(Number(venueId));
}

export function requireVenueManagerOrSysAdmin(user, venueId) {
  if (canManageVenue(user, venueId) || hasRole(user, 'SYS_ADMIN')) {
    return;
  }
  throw forbiddenError('无权限维护该场地');
}

export function formatVenueRow(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    capacity: row.capacity,
    equipment: JSON.parse(row.equipment_json || '[]'),
    description: row.description || '',
    isEnabled: row.is_enabled === 1,
    createdAt: formatBeijingIso(row.created_ts),
    updatedAt: formatBeijingIso(row.updated_ts)
  };
}

export function getEffectiveOpenSegments(db, venueId, dateStr) {
  const dateRules = db.prepare(`
    SELECT start_minute, end_minute, is_closed
    FROM open_rules
    WHERE venue_id = ? AND rule_type = 'DATE' AND specific_date = ?
    ORDER BY start_minute ASC
  `).all(venueId, dateStr);

  if (dateRules.length > 0) {
    if (dateRules.some((r) => r.is_closed === 1)) {
      return [];
    }
    return dateRules.map((r) => ({
      startMinute: r.start_minute,
      endMinute: r.end_minute,
      startTime: minuteToHHmm(r.start_minute),
      endTime: minuteToHHmm(r.end_minute),
      startTs: beijingDateMinuteToMs(dateStr, r.start_minute),
      endTs: beijingDateMinuteToMs(dateStr, r.end_minute)
    }));
  }

  const dayStart = beijingDateToRangeMs(dateStr)[0];
  const dow = getBeijingDayOfWeek(dayStart);
  const weeklyRules = db.prepare(`
    SELECT start_minute, end_minute, is_closed
    FROM open_rules
    WHERE venue_id = ? AND rule_type = 'WEEKLY' AND day_of_week = ?
    ORDER BY start_minute ASC
  `).all(venueId, dow);

  if (weeklyRules.some((r) => r.is_closed === 1)) {
    return [];
  }
  return weeklyRules.map((r) => ({
    startMinute: r.start_minute,
    endMinute: r.end_minute,
    startTime: minuteToHHmm(r.start_minute),
    endTime: minuteToHHmm(r.end_minute),
    startTs: beijingDateMinuteToMs(dateStr, r.start_minute),
    endTs: beijingDateMinuteToMs(dateStr, r.end_minute)
  }));
}

export function listVenues(db, filters = {}, user = null, nowMs = Date.now()) {
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];
  const params = [];

  if (!filters.includeDisabled || (!hasRole(user, 'SYS_ADMIN') && !hasRole(user, 'VENUE_ADMIN'))) {
    conditions.push('is_enabled = 1');
  }
  if (filters.minCapacity !== undefined && filters.minCapacity !== '') {
    const minCap = Number(filters.minCapacity);
    if (Number.isNaN(minCap) || minCap < 1) {
      throw validationError('最小容量必须为正整数', 'minCapacity');
    }
    conditions.push('capacity >= ?');
    params.push(minCap);
  }
  if (filters.location && String(filters.location).trim()) {
    conditions.push('location LIKE ?');
    params.push(`%${String(filters.location).trim()}%`);
  }
  if (filters.keyword && String(filters.keyword).trim()) {
    const kw = `%${String(filters.keyword).trim()}%`;
    conditions.push('(name LIKE ? OR code LIKE ? OR location LIKE ?)');
    params.push(kw, kw, kw);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const allMatched = db.prepare(`
    SELECT * FROM venues ${where} ORDER BY code ASC, id ASC
  `).all(...params);

  let reqEq = [];
  if (filters.equipment) {
    reqEq = Array.isArray(filters.equipment)
      ? filters.equipment.map((s) => String(s).trim()).filter(Boolean)
      : String(filters.equipment).split(',').map((s) => s.trim()).filter(Boolean);
  }

  let filtered = allMatched;
  if (reqEq.length > 0) {
    filtered = filtered.filter((v) => {
      const eq = JSON.parse(v.equipment_json || '[]');
      return reqEq.every((item) => eq.includes(item));
    });
  }

  const dateStr = filters.date && isValidDateStr(filters.date) ? filters.date : getBeijingDateStr(nowMs);
  const total = filtered.length;
  const pageItems = filtered.slice(offset, offset + pageSize).map((v) => {
    const formatted = formatVenueRow(v);
    const segments = getEffectiveOpenSegments(db, v.id, dateStr);
    return {
      ...formatted,
      openSegmentsToday: segments.map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime
      }))
    };
  });

  return {
    items: pageItems,
    date: dateStr,
    pagination: { page, pageSize, total }
  };
}

export function getVenueDetail(db, venueId, user, nowMs = Date.now()) {
  const row = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!row) {
    throw notFoundError('场地不存在');
  }
  const rules = db.prepare(`
    SELECT id, rule_type, day_of_week, specific_date, start_minute, end_minute, is_closed
    FROM open_rules
    WHERE venue_id = ?
    ORDER BY rule_type ASC, day_of_week ASC, specific_date ASC, start_minute ASC
  `).all(venueId);

  const closures = db.prepare(`
    SELECT id, start_ts, end_ts, reason, status, created_ts, released_ts
    FROM closures
    WHERE venue_id = ? AND status = 'ACTIVE' AND end_ts > ?
    ORDER BY start_ts ASC
  `).all(venueId, nowMs);

  const adminRows = db.prepare(`
    SELECT u.id, u.username, u.name
    FROM venue_admins va
    JOIN users u ON u.id = va.user_id
    WHERE va.venue_id = ?
  `).all(venueId);

  return {
    ...formatVenueRow(row),
    admins: adminRows,
    openRules: rules.map((r) => ({
      id: r.id,
      ruleType: r.rule_type,
      dayOfWeek: r.day_of_week,
      specificDate: r.specific_date,
      startMinute: r.start_minute,
      endMinute: r.end_minute,
      startTime: minuteToHHmm(r.start_minute),
      endTime: minuteToHHmm(r.end_minute),
      isClosed: r.is_closed === 1
    })),
    activeClosures: closures.map((c) => ({
      id: c.id,
      startTime: formatBeijingIso(c.start_ts),
      endTime: formatBeijingIso(c.end_ts),
      reason: c.reason,
      status: c.status,
      createdAt: formatBeijingIso(c.created_ts)
    })),
    canManage: canManageVenue(user, venueId)
  };
}

export function getVenueSchedule(db, venueId, dateStr, user, nowMs = Date.now()) {
  if (!isValidDateStr(dateStr)) {
    throw validationError('日期格式必须为 YYYY-MM-DD', 'date');
  }
  const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!venue) {
    throw notFoundError('场地不存在');
  }
  reconcileExpiredStatuses(db, nowMs);

  const [dayStartMs, dayEndMs] = beijingDateToRangeMs(dateStr);
  const openSegments = getEffectiveOpenSegments(db, venueId, dateStr);
  const occRows = db.prepare(`
    SELECT id, start_ts, end_ts, source_type, source_id
    FROM occupancies
    WHERE venue_id = ? AND start_ts < ? AND end_ts > ?
    ORDER BY start_ts ASC
  `).all(venueId, dayEndMs, dayStartMs);

  const isManager = canManageVenue(user, venueId);
  const occupancies = occRows.map((o) => {
    const clippedStart = Math.max(o.start_ts, dayStartMs);
    const clippedEnd = Math.min(o.end_ts, dayEndMs);
    const base = {
      startTime: formatBeijingIso(clippedStart),
      endTime: formatBeijingIso(clippedEnd),
      startMinute: getBeijingMinutesOfDay(clippedStart),
      endMinute: clippedEnd === dayEndMs ? 1440 : getBeijingMinutesOfDay(clippedEnd),
      occupancyType: o.source_type === 'CLOSURE' ? 'CLOSURE' : 'OCCUPIED'
    };
    if (isManager && o.source_type === 'RESERVATION') {
      const r = db.prepare('SELECT reservation_no, club_name, title, status FROM reservations WHERE id = ?').get(o.source_id);
      if (r) {
        base.reservationNo = r.reservation_no;
        base.clubName = r.club_name;
        base.title = r.title;
        base.status = r.status;
      }
    } else if (o.source_type === 'CLOSURE') {
      const c = db.prepare('SELECT reason FROM closures WHERE id = ?').get(o.source_id);
      if (c && isManager) {
        base.reason = c.reason;
      }
    }
    return base;
  });

  return {
    venue: formatVenueRow(venue),
    date: dateStr,
    openSegments: openSegments.map((s) => ({
      startMinute: s.startMinute,
      endMinute: s.endMinute,
      startTime: s.startTime,
      endTime: s.endTime
    })),
    occupancies
  };
}

export function createVenue(db, payload, user, nowMs = Date.now(), requestId = 'venue-create') {
  if (!hasRole(user, 'SYS_ADMIN') && !hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('无权限新增场地');
  }
  const code = String(payload.code || '').trim();
  const name = String(payload.name || '').trim();
  const location = String(payload.location || '').trim();
  const capacity = Number(payload.capacity);
  const equipment = Array.isArray(payload.equipment) ? payload.equipment.map((s) => String(s).trim()).filter(Boolean) : [];
  const description = String(payload.description || '').trim();

  if (!code) throw validationError('请填写场地编号', 'code');
  if (!name) throw validationError('请填写场地名称', 'name');
  if (!location) throw validationError('请填写场地位置', 'location');
  if (!Number.isInteger(capacity) || capacity <= 0) throw validationError('容量必须为正整数', 'capacity');

  const dup = db.prepare('SELECT id FROM venues WHERE code = ?').get(code);
  if (dup) {
    throw conflictError('场地编号已存在');
  }

  return withTransaction(db, () => {
    const info = db.prepare(`
      INSERT INTO venues (code, name, location, capacity, equipment_json, description, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(code, name, location, capacity, JSON.stringify(equipment), description, nowMs, nowMs);
    const venueId = Number(info.lastInsertRowid);

    const insertRule = db.prepare(`
      INSERT INTO open_rules (venue_id, rule_type, day_of_week, specific_date, start_minute, end_minute, is_closed)
      VALUES (?, 'WEEKLY', ?, NULL, 480, 1320, 0)
    `);
    for (let dow = 1; dow <= 7; dow++) {
      insertRule.run(venueId, dow);
    }

    if (hasRole(user, 'VENUE_ADMIN')) {
      db.prepare('INSERT OR IGNORE INTO venue_admins (user_id, venue_id, created_ts) VALUES (?, ?, ?)').run(user.id, venueId, nowMs);
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'VENUE_CREATE',
      targetType: 'VENUE',
      targetId: venueId,
      result: 'SUCCESS',
      detail: { code, name, capacity },
      nowMs
    });

    return formatVenueRow(db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId));
  });
}

export function updateVenue(db, venueId, payload, user, nowMs = Date.now(), requestId = 'venue-update') {
  requireVenueManagerOrSysAdmin(user, venueId);
  const existing = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!existing) throw notFoundError('场地不存在');

  const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const location = payload.location !== undefined ? String(payload.location).trim() : existing.location;
  const capacity = payload.capacity !== undefined ? Number(payload.capacity) : existing.capacity;
  const equipment = payload.equipment !== undefined
    ? (Array.isArray(payload.equipment) ? payload.equipment.map((s) => String(s).trim()).filter(Boolean) : [])
    : JSON.parse(existing.equipment_json || '[]');
  const description = payload.description !== undefined ? String(payload.description).trim() : existing.description;
  const isEnabled = payload.isEnabled !== undefined ? Boolean(payload.isEnabled) : existing.is_enabled === 1;

  if (!name) throw validationError('场地名称不能为空', 'name');
  if (!location) throw validationError('场地位置不能为空', 'location');
  if (!Number.isInteger(capacity) || capacity <= 0) throw validationError('容量必须为正整数', 'capacity');

  db.prepare(`
    UPDATE venues
    SET name = ?, location = ?, capacity = ?, equipment_json = ?, description = ?, is_enabled = ?, updated_ts = ?
    WHERE id = ?
  `).run(name, location, capacity, JSON.stringify(equipment), description, isEnabled ? 1 : 0, nowMs, venueId);

  writeAuditLog(db, {
    requestId,
    actor: user,
    action: 'VENUE_UPDATE',
    targetType: 'VENUE',
    targetId: venueId,
    result: 'SUCCESS',
    detail: { name, location, capacity, isEnabled },
    nowMs
  });

  return formatVenueRow(db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId));
}

function validateAndNormalizeRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    throw validationError('开放规则不能为空', 'rules');
  }
  const normalized = [];
  for (const r of rules) {
    const ruleType = r.ruleType === 'DATE' ? 'DATE' : 'WEEKLY';
    const dayOfWeek = ruleType === 'WEEKLY' ? Number(r.dayOfWeek) : null;
    const specificDate = ruleType === 'DATE' ? String(r.specificDate || '').trim() : null;
    const isClosed = Boolean(r.isClosed);
    const startMinute = isClosed ? 0 : Number(r.startMinute);
    const endMinute = isClosed ? 0 : Number(r.endMinute);

    if (ruleType === 'WEEKLY' && (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7)) {
      throw validationError('星期取值必须为 1 到 7', 'rules');
    }
    if (ruleType === 'DATE' && !isValidDateStr(specificDate)) {
      throw validationError('特殊日期格式必须为 YYYY-MM-DD', 'rules');
    }
    if (!isClosed) {
      if (
        !Number.isInteger(startMinute) ||
        !Number.isInteger(endMinute) ||
        startMinute < 0 ||
        endMinute > 1440 ||
        startMinute >= endMinute ||
        startMinute % 30 !== 0 ||
        endMinute % 30 !== 0
      ) {
        throw validationError('开放时段须按 30 分钟对齐且 0 <= 开始 < 结束 <= 1440', 'rules');
      }
    }
    normalized.push({ ruleType, dayOfWeek, specificDate, startMinute, endMinute, isClosed });
  }

  const grouped = new Map();
  for (const item of normalized) {
    const key = item.ruleType === 'DATE' ? `DATE:${item.specificDate}` : `WEEKLY:${item.dayOfWeek}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(item);
  }
  for (const list of grouped.values()) {
    const hasClosed = list.some((r) => r.isClosed);
    const hasOpen = list.some((r) => !r.isClosed);
    if (hasClosed && hasOpen) {
      throw validationError('同一日期或星期下不能同时设置全天关闭与开放时段', 'rules');
    }
    if (hasClosed && list.length > 1) {
      throw validationError('同一日期或星期下不能重复设置全天关闭规则', 'rules');
    }
    const openOnly = list.filter((r) => !r.isClosed).sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < openOnly.length; i++) {
      if (openOnly[i - 1].endMinute > openOnly[i].startMinute) {
        throw validationError('同一日期或星期下的开放时段规则不能重叠', 'rules');
      }
    }
  }

  return normalized;
}

function resolveSegmentsFromRuleSet(normalizedRules, dateStr) {
  const dateRules = normalizedRules.filter((r) => r.ruleType === 'DATE' && r.specificDate === dateStr);
  if (dateRules.length > 0) {
    if (dateRules.some((r) => r.isClosed)) return [];
    return dateRules;
  }
  const dow = getBeijingDayOfWeek(beijingDateToRangeMs(dateStr)[0]);
  const weekly = normalizedRules.filter((r) => r.ruleType === 'WEEKLY' && r.dayOfWeek === dow);
  if (weekly.some((r) => r.isClosed)) return [];
  return weekly;
}

export function updateOpenRules(db, venueId, rules, user, nowMs = Date.now(), requestId = 'open-rules-update') {
  requireVenueManagerOrSysAdmin(user, venueId);
  const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!venue) throw notFoundError('场地不存在');

  const normalized = validateAndNormalizeRules(rules);

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const activeReservations = db.prepare(`
      SELECT id, reservation_no, title, start_ts, end_ts, status
      FROM reservations
      WHERE venue_id = ? AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
      ORDER BY start_ts ASC
    `).all(venueId);

    const conflicts = [];
    for (const resv of activeReservations) {
      const dateStr = getBeijingDateStr(resv.start_ts);
      const dayStart = beijingDateToRangeMs(dateStr)[0];
      const startMin = Math.round((resv.start_ts - dayStart) / 60000);
      const endMin = Math.round((resv.end_ts - dayStart) / 60000);
      const segs = resolveSegmentsFromRuleSet(normalized, dateStr);
      const covered = segs.some((s) => s.startMinute <= startMin && s.endMinute >= endMin);
      if (!covered) {
        conflicts.push({
          reservationNo: resv.reservation_no,
          title: resv.title,
          status: resv.status,
          startTime: formatBeijingIso(resv.start_ts),
          endTime: formatBeijingIso(resv.end_ts)
        });
      }
    }

    if (conflicts.length > 0) {
      throw conflictError(
        `新开放规则与 ${conflicts.length} 条有效预约冲突，已拒绝保存；请先通过停用或取消流程处理相关预约`,
        { conflicts }
      );
    }

    db.prepare('DELETE FROM open_rules WHERE venue_id = ?').run(venueId);
    const ins = db.prepare(`
      INSERT INTO open_rules (venue_id, rule_type, day_of_week, specific_date, start_minute, end_minute, is_closed)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of normalized) {
      ins.run(venueId, r.ruleType, toSqlVal(r.dayOfWeek), toSqlVal(r.specificDate), r.startMinute, r.endMinute, r.isClosed ? 1 : 0);
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'OPEN_RULES_UPDATE',
      targetType: 'VENUE',
      targetId: venueId,
      result: 'SUCCESS',
      detail: { ruleCount: normalized.length },
      nowMs
    });

    return { venueId, ruleCount: normalized.length };
  });
}

function parseClosureRange(startTimeStr, endTimeStr) {
  const startTs = parseIsoWithTimezone(startTimeStr);
  const endTs = parseIsoWithTimezone(endTimeStr);
  if (startTs === null) throw validationError('停用开始时间格式无效，须包含明确时区', 'startTime');
  if (endTs === null) throw validationError('停用结束时间格式无效，须包含明确时区', 'endTime');
  if (!isAligned30Min(startTs) || !isAligned30Min(endTs)) {
    throw validationError('停用起止时间须按 30 分钟对齐', 'startTime');
  }
  if (endTs <= startTs) {
    throw validationError('停用结束时间必须晚于开始时间', 'endTime');
  }
  return { startTs, endTs };
}

export function previewClosure(db, venueId, { startTime, endTime }, user, nowMs = Date.now()) {
  if (!canManageVenue(user, venueId)) {
    throw forbiddenError('仅被分配该场地的场地管理员可执行停用操作');
  }
  const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!venue) throw notFoundError('场地不存在');

  const { startTs, endTs } = parseClosureRange(startTime, endTime);
  reconcileExpiredStatuses(db, nowMs);

  const affected = db.prepare(`
    SELECT id, reservation_no, applicant_id, applicant_name_snapshot, club_name, title, start_ts, end_ts, status
    FROM reservations
    WHERE venue_id = ?
      AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
      AND start_ts < ? AND end_ts > ?
    ORDER BY start_ts ASC
  `).all(venueId, endTs, startTs);

  const startedReservations = affected.filter((r) => r.status === 'CHECKED_IN' || r.start_ts <= nowMs);
  const overlappingClosures = db.prepare(`
    SELECT id, start_ts, end_ts, reason
    FROM closures
    WHERE venue_id = ? AND status = 'ACTIVE' AND start_ts < ? AND end_ts > ?
  `).all(venueId, endTs, startTs);

  return {
    venueId,
    startTime: formatBeijingIso(startTs),
    endTime: formatBeijingIso(endTs),
    canProceed: startedReservations.length === 0 && overlappingClosures.length === 0,
    startedReservations: startedReservations.map((r) => ({
      id: r.id,
      reservationNo: r.reservation_no,
      title: r.title,
      status: r.status,
      startTime: formatBeijingIso(r.start_ts),
      endTime: formatBeijingIso(r.end_ts)
    })),
    affectedReservations: affected.map((r) => ({
      id: r.id,
      reservationNo: r.reservation_no,
      applicantName: r.applicant_name_snapshot,
      clubName: r.club_name,
      title: r.title,
      status: r.status,
      startTime: formatBeijingIso(r.start_ts),
      endTime: formatBeijingIso(r.end_ts)
    })),
    overlappingClosures: overlappingClosures.map((c) => ({
      id: c.id,
      startTime: formatBeijingIso(c.start_ts),
      endTime: formatBeijingIso(c.end_ts),
      reason: c.reason
    }))
  };
}

export function createClosure(db, venueId, { startTime, endTime, reason }, user, nowMs = Date.now(), requestId = 'closure-create') {
  if (!canManageVenue(user, venueId)) {
    throw forbiddenError('仅被分配该场地的场地管理员可执行停用操作');
  }
  const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
  if (!venue) throw notFoundError('场地不存在');

  const trimmedReason = String(reason || '').trim();
  if (!trimmedReason || trimmedReason.length > 200) {
    throw validationError('停用原因须为 1 到 200 字', 'reason');
  }
  const { startTs, endTs } = parseClosureRange(startTime, endTime);

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });

    const affected = db.prepare(`
      SELECT id, reservation_no, applicant_id, venue_name_snapshot, title, start_ts, end_ts, status
      FROM reservations
      WHERE venue_id = ?
        AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
        AND start_ts < ? AND end_ts > ?
      ORDER BY start_ts ASC
    `).all(venueId, endTs, startTs);

    const started = affected.filter((r) => r.status === 'CHECKED_IN' || r.start_ts <= nowMs);
    if (started.length > 0) {
      throw conflictError('存在已开始或已签到的预约，拒绝普通停用操作；请先现场协调由管理员终止相关记录后重试', {
        startedReservations: started.map((r) => r.reservation_no)
      });
    }

    const cancelReason = `场地停用：${trimmedReason}`;
    const updRes = db.prepare(`
      UPDATE reservations
      SET status = 'CANCELLED', version = version + 1, decision_reason = ?, updated_ts = ?
      WHERE id = ?
    `);
    const delOcc = db.prepare(`DELETE FROM occupancies WHERE source_type = 'RESERVATION' AND source_id = ?`);
    const insHist = db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, ?, 'CANCELLED', ?, ?, 'USER', ?, ?)
    `);

    const cancelledIds = [];
    for (const r of affected) {
      updRes.run(cancelReason, nowMs, r.id);
      delOcc.run(r.id);
      insHist.run(r.id, r.status, user.id, user.name, cancelReason, nowMs);
      enqueueNotification(db, {
        eventKey: `res:${r.id}:CANCELLED_BY_CLOSURE`,
        recipientId: r.applicant_id,
        reservationId: r.id,
        title: `预约 ${r.reservation_no} 因场地停用已取消`,
        content: `您预约的 ${r.venue_name_snapshot}（${formatBeijingIso(r.start_ts)}）因场地停用已取消。原因：${trimmedReason}`,
        nowMs
      });
      cancelledIds.push(r.reservation_no);
    }

    const clsInfo = db.prepare(`
      INSERT INTO closures (venue_id, start_ts, end_ts, reason, status, created_by, created_ts)
      VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)
    `).run(venueId, startTs, endTs, trimmedReason, user.id, nowMs);
    const closureId = Number(clsInfo.lastInsertRowid);

    try {
      db.prepare(`
        INSERT INTO occupancies (venue_id, start_ts, end_ts, source_type, source_id, created_ts)
        VALUES (?, ?, ?, 'CLOSURE', ?, ?)
      `).run(venueId, startTs, endTs, closureId, nowMs);
    } catch (err) {
      if (String(err && err.message ? err.message : err).includes('OCCUPANCY_OVERLAP')) {
        throw conflictError('停用区间与现有停用或占用存在重叠');
      }
      throw err;
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'CLOSURE_CREATE',
      targetType: 'CLOSURE',
      targetId: closureId,
      result: 'SUCCESS',
      detail: { venueId, startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs), cancelledCount: cancelledIds.length, cancelledIds },
      nowMs
    });

    return {
      id: closureId,
      venueId,
      startTime: formatBeijingIso(startTs),
      endTime: formatBeijingIso(endTs),
      reason: trimmedReason,
      status: 'ACTIVE',
      cancelledReservationNos: cancelledIds
    };
  });
}

export function releaseClosure(db, closureId, user, nowMs = Date.now(), requestId = 'closure-release') {
  const cls = db.prepare('SELECT * FROM closures WHERE id = ?').get(closureId);
  if (!cls) throw notFoundError('停用记录不存在');
  if (!canManageVenue(user, cls.venue_id)) {
    throw forbiddenError('无权限恢复该场地停用');
  }
  if (cls.status !== 'ACTIVE') {
    throw conflictError('该停用记录已恢复或已失效');
  }

  return withTransaction(db, () => {
    db.prepare(`
      UPDATE closures
      SET status = 'RELEASED', released_by = ?, released_ts = ?
      WHERE id = ? AND status = 'ACTIVE'
    `).run(user.id, nowMs, closureId);
    db.prepare(`DELETE FROM occupancies WHERE source_type = 'CLOSURE' AND source_id = ?`).run(closureId);

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'CLOSURE_RELEASE',
      targetType: 'CLOSURE',
      targetId: closureId,
      result: 'SUCCESS',
      detail: { venueId: cls.venue_id },
      nowMs
    });

    return { id: closureId, status: 'RELEASED', releasedAt: formatBeijingIso(nowMs) };
  });
}
