/**
 * 【模块职责】预约提交、并发冲突控制、幂等保障、审批/驳回、取消与异常终止核心引擎
 * 【对应需求编号】FR03, FR04, FR05, FR06, UC01, UC02, UC03, BR01-BR08
 * 【负责成员】张林杰
 */
import crypto from 'node:crypto';
import { getSettings, toSqlVal, withTransaction } from '../db.js';
import {
  beijingDateToRangeMs,
  formatBeijingIso,
  getBeijingDateStr,
  isAligned30Min,
  parseIsoWithTimezone
} from '../time.js';
import { writeAuditLog } from './auditService.js';
import { AppError, conflictError, forbiddenError, notFoundError, validationError } from './errors.js';
import { enqueueNotification } from './notificationService.js';
import { recommendSlots } from './recommendationService.js';
import { reconcileExpiredStatuses } from './reconcileService.js';
import { canManageVenue, getEffectiveOpenSegments, hasRole } from './venueService.js';

const ACTIVE_STATUSES = ['PENDING', 'APPROVED', 'CHECKED_IN'];

function generateReservationNo(nowMs) {
  const datePart = getBeijingDateStr(nowMs).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RSV-${datePart}-${rand}`;
}

export function formatReservationRow(row, historyRows = null, checkinRow = null) {
  const out = {
    id: row.id,
    reservationNo: row.reservation_no,
    applicantId: row.applicant_id,
    applicantName: row.applicant_name_snapshot,
    venueId: row.venue_id,
    venueCode: row.venue_code_snapshot,
    venueName: row.venue_name_snapshot,
    venueLocation: row.venue_location_snapshot,
    clubName: row.club_name,
    title: row.title,
    description: row.description || '',
    attendeeCount: row.attendee_count,
    requiredEquipment: JSON.parse(row.required_equipment_json || '[]'),
    startTime: formatBeijingIso(row.start_ts),
    endTime: formatBeijingIso(row.end_ts),
    status: row.status,
    approvalDeadline: formatBeijingIso(row.approval_deadline_ts),
    version: row.version,
    idempotencyKey: row.idempotency_key,
    decisionReason: row.decision_reason || null,
    createdAt: formatBeijingIso(row.created_ts),
    updatedAt: formatBeijingIso(row.updated_ts)
  };
  if (historyRows) {
    out.history = historyRows.map((h) => ({
      id: h.id,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      actorId: h.actor_id,
      actorName: h.actor_name,
      actorType: h.actor_type,
      reason: h.reason,
      createdAt: formatBeijingIso(h.created_ts)
    }));
  }
  if (checkinRow) {
    out.checkin = {
      verifierId: checkinRow.verifier_id,
      verifierName: checkinRow.verifier_name,
      checkedInAt: formatBeijingIso(checkinRow.checked_in_ts)
    };
  }
  return out;
}

export function createReservation(db, payload, user, nowMs = Date.now(), requestId = 'res-create') {
  if (!hasRole(user, 'APPLICANT') && !hasRole(user, 'VENUE_ADMIN') && !hasRole(user, 'SYS_ADMIN')) {
    throw forbiddenError('无权提交预约申请');
  }

  const venueId = Number(payload.venueId);
  const title = String(payload.title || '').trim();
  const clubName = String(payload.clubName || '').trim();
  const description = String(payload.description || '').trim();
  const attendeeCount = Number(payload.attendeeCount);
  const requiredEquipment = Array.isArray(payload.requiredEquipment)
    ? payload.requiredEquipment.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const idempotencyKey = String(payload.idempotencyKey || '').trim();

  if (!Number.isInteger(venueId) || venueId <= 0) throw validationError('请选择有效场地', 'venueId');
  if (!title || title.length > 80) throw validationError('请填写 1 到 80 字的活动主题', 'title');
  if (!clubName || clubName.length > 50) throw validationError('请填写 1 到 50 字的社团名称', 'clubName');
  if (!Number.isInteger(attendeeCount) || attendeeCount <= 0) throw validationError('参与人数必须为正整数', 'attendeeCount');
  if (!idempotencyKey || idempotencyKey.length > 100) throw validationError('缺少有效的请求幂等标识', 'idempotencyKey');

  const startTs = parseIsoWithTimezone(payload.startTime);
  const endTs = parseIsoWithTimezone(payload.endTime);
  if (startTs === null) throw validationError('开始时间格式无效，须包含明确时区（如 +08:00）', 'startTime');
  if (endTs === null) throw validationError('结束时间格式无效，须包含明确时区（如 +08:00）', 'endTime');

  if (!isAligned30Min(startTs) || !isAligned30Min(endTs)) {
    throw validationError('开始与结束时间必须按 30 分钟对齐', 'startTime');
  }
  if (endTs <= startTs) {
    throw validationError('结束时间必须晚于开始时间', 'endTime');
  }
  const durationMinutes = Math.round((endTs - startTs) / 60000);
  if (durationMinutes < 60 || durationMinutes > 240) {
    throw validationError('单次预约时长必须为 1 至 4 小时', 'endTime');
  }

  const startDate = getBeijingDateStr(startTs);
  const endDate = getBeijingDateStr(endTs - 1);
  if (startDate !== endDate) {
    throw validationError('单次预约不允许跨日（24:00 结束除外）', 'endTime');
  }

  let conflictInfo = null;
  let createdOrExisting = null;
  try {
    createdOrExisting = withTransaction(db, () => {
    const existing = db.prepare(`
      SELECT * FROM reservations
      WHERE applicant_id = ? AND idempotency_key = ?
    `).get(user.id, idempotencyKey);
    if (existing) {
      return { reservation: formatReservationRow(existing), idempotentHit: true };
    }

    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const settings = getSettings(db);

    const venue = db.prepare('SELECT * FROM venues WHERE id = ?').get(venueId);
    if (!venue) throw notFoundError('目标场地不存在');
    if (venue.is_enabled !== 1) throw validationError('该场地当前已停用维护，不可提交申请', 'venueId');

    if (attendeeCount > venue.capacity) {
      throw validationError(`参与人数（${attendeeCount}）超过场地最大容量（${venue.capacity}）`, 'attendeeCount');
    }
    const venueEq = JSON.parse(venue.equipment_json || '[]');
    const missingEq = requiredEquipment.filter((eq) => !venueEq.includes(eq));
    if (missingEq.length > 0) {
      throw validationError(`场地缺少所需设备：${missingEq.join('、')}`, 'requiredEquipment');
    }

    const minStartTs = nowMs + settings.min_advance_hours * 3600000;
    const maxStartTs = nowMs + settings.max_advance_days * 24 * 3600000;
    if (startTs < minStartTs) {
      throw validationError(`开始时间须至少提前 ${settings.min_advance_hours} 小时`, 'startTime');
    }
    if (startTs > maxStartTs) {
      throw validationError(`开始时间最多提前 ${settings.max_advance_days} 天`, 'startTime');
    }

    const dayStart = beijingDateToRangeMs(startDate)[0];
    const startMin = Math.round((startTs - dayStart) / 60000);
    const endMin = Math.round((endTs - dayStart) / 60000);
    const segs = getEffectiveOpenSegments(db, venueId, startDate);
    const inOpenSegment = segs.some((s) => s.startMinute <= startMin && s.endMinute >= endMin);
    if (!inOpenSegment) {
      throw validationError('所选时段不在该场地当日开放规则范围内', 'startTime');
    }

    const activeCountRow = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM reservations
      WHERE applicant_id = ? AND status IN ('PENDING', 'APPROVED', 'CHECKED_IN')
    `).get(user.id);
    if (activeCountRow.cnt >= settings.max_active_reservations_per_user) {
      throw validationError(`每名申请人最多同时持有 ${settings.max_active_reservations_per_user} 条未结束预约`, 'applicant');
    }

    const approvalDeadlineTs = Math.min(
      nowMs + settings.pending_ttl_hours * 3600000,
      startTs - settings.cancel_cutoff_hours * 3600000
    );
    if (approvalDeadlineTs <= nowMs) {
      throw validationError('距离活动开始时间过近，无法满足审批窗口要求', 'startTime');
    }

    const overlap = db.prepare(`
      SELECT id, source_type, start_ts, end_ts
      FROM occupancies
      WHERE venue_id = ? AND start_ts < ? AND end_ts > ?
      LIMIT 1
    `).get(venueId, endTs, startTs);

    if (overlap) {
      conflictInfo = {
        originVenueId: venueId,
        originStartTs: startTs,
        durationMinutes,
        attendeeCount,
        requiredEquipment
      };
      return null;
    }

    let reservationNo = generateReservationNo(nowMs);
    while (db.prepare('SELECT 1 FROM reservations WHERE reservation_no = ?').get(reservationNo)) {
      reservationNo = generateReservationNo(nowMs);
    }

    const resInfo = db.prepare(`
      INSERT INTO reservations (
        reservation_no, applicant_id, venue_id,
        applicant_name_snapshot, venue_name_snapshot, venue_code_snapshot, venue_location_snapshot,
        club_name, title, description, attendee_count, required_equipment_json,
        start_ts, end_ts, status, approval_deadline_ts, version, idempotency_key,
        decision_reason, created_ts, updated_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, 1, ?, NULL, ?, ?)
    `).run(
      reservationNo,
      user.id,
      venueId,
      user.name,
      venue.name,
      venue.code,
      venue.location,
      clubName,
      title,
      description,
      attendeeCount,
      JSON.stringify(requiredEquipment),
      startTs,
      endTs,
      approvalDeadlineTs,
      idempotencyKey,
      nowMs,
      nowMs
    );
    const reservationId = Number(resInfo.lastInsertRowid);

    try {
      db.prepare(`
        INSERT INTO occupancies (venue_id, start_ts, end_ts, source_type, source_id, created_ts)
        VALUES (?, ?, ?, 'RESERVATION', ?, ?)
      `).run(venueId, startTs, endTs, reservationId, nowMs);
    } catch (err) {
      if (String(err && err.message ? err.message : err).includes('OCCUPANCY_OVERLAP')) {
        conflictInfo = {
          originVenueId: venueId,
          originStartTs: startTs,
          durationMinutes,
          attendeeCount,
          requiredEquipment
        };
        throw conflictError('OCCUPANCY_TRIGGER_CONFLICT');
      }
      throw err;
    }

    db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, NULL, 'PENDING', ?, ?, 'USER', '提交预约申请', ?)
    `).run(reservationId, user.id, user.name, nowMs);

    enqueueNotification(db, {
      eventKey: `res:${reservationId}:SUBMITTED:applicant`,
      recipientId: user.id,
      reservationId,
      title: `预约申请 ${reservationNo} 已提交`,
      content: `您申请的 ${venue.name}（${formatBeijingIso(startTs)} ~ ${formatBeijingIso(endTs)}）已提交，等待管理员审批。`,
      nowMs
    });

    const admins = db.prepare('SELECT user_id FROM venue_admins WHERE venue_id = ?').all(venueId);
    for (const adm of admins) {
      if (adm.user_id !== user.id) {
        enqueueNotification(db, {
          eventKey: `res:${reservationId}:SUBMITTED:admin:${adm.user_id}`,
          recipientId: adm.user_id,
          reservationId,
          title: `新待审批预约：${reservationNo}`,
          content: `${clubName}（${user.name}）申请使用 ${venue.name}，请在 ${formatBeijingIso(approvalDeadlineTs)} 前审批。`,
          nowMs
        });
      }
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'RESERVATION_CREATE',
      targetType: 'RESERVATION',
      targetId: reservationId,
      result: 'SUCCESS',
      detail: { reservationNo, venueId, startTime: formatBeijingIso(startTs), endTime: formatBeijingIso(endTs) },
      nowMs
    });

    const inserted = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationId);
    return { reservation: formatReservationRow(inserted), idempotentHit: false };
    });
  } catch (err) {
    if (!(err instanceof AppError && err.message === 'OCCUPANCY_TRIGGER_CONFLICT')) {
      throw err;
    }
  }

  if (!createdOrExisting && conflictInfo) {
    const recommendations = recommendSlots(db, { ...conflictInfo, nowMs });
    throw conflictError('所选场地与时段已被占用或停用，请选择其他时段', {
      conflictType: 'TIME_OVERLAP',
      recommendations
    });
  }

  return createdOrExisting;
}

export function listMyReservations(db, filters = {}, user, nowMs = Date.now()) {
  reconcileExpiredStatuses(db, nowMs);
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const conds = ['applicant_id = ?'];
  const params = [user.id];
  if (filters.status && String(filters.status).trim()) {
    conds.push('status = ?');
    params.push(String(filters.status).trim());
  }
  const where = `WHERE ${conds.join(' AND ')}`;
  const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM reservations ${where}`).get(...params);
  const rows = db.prepare(`
    SELECT * FROM reservations
    ${where}
    ORDER BY created_ts DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    items: rows.map((r) => formatReservationRow(r)),
    pagination: { page, pageSize, total: totalRow.cnt }
  };
}

export function listApprovalQueue(db, filters = {}, user, nowMs = Date.now()) {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可访问审批工作台');
  }
  reconcileExpiredStatuses(db, nowMs);

  if (!user.managedVenueIds || user.managedVenueIds.length === 0) {
    return { items: [], pagination: { page: 1, pageSize: 20, total: 0 } };
  }

  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const placeholders = user.managedVenueIds.map(() => '?').join(',');
  const conds = [`venue_id IN (${placeholders})`];
  const params = [...user.managedVenueIds];

  if (filters.venueId) {
    const vid = Number(filters.venueId);
    if (!canManageVenue(user, vid)) {
      throw forbiddenError('无权查看未分配场地的审批队列');
    }
    conds.push('venue_id = ?');
    params.push(vid);
  }
  if (filters.status && String(filters.status).trim()) {
    conds.push('status = ?');
    params.push(String(filters.status).trim());
  } else {
    conds.push(`status = 'PENDING'`);
  }

  const where = `WHERE ${conds.join(' AND ')}`;
  const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM reservations ${where}`).get(...params);
  const rows = db.prepare(`
    SELECT * FROM reservations
    ${where}
    ORDER BY approval_deadline_ts ASC, start_ts ASC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    items: rows.map((r) => formatReservationRow(r)),
    pagination: { page, pageSize, total: totalRow.cnt }
  };
}

export function getReservationDetail(db, id, user, nowMs = Date.now()) {
  reconcileExpiredStatuses(db, nowMs);
  const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
  if (!row) {
    throw notFoundError('预约记录不存在');
  }
  const isOwner = row.applicant_id === user.id;
  const isVenueMgr = canManageVenue(user, row.venue_id);
  if (!isOwner && !isVenueMgr) {
    throw forbiddenError('无权查看他人预约详情');
  }

  const history = db.prepare(`
    SELECT * FROM reservation_history WHERE reservation_id = ? ORDER BY created_ts ASC, id ASC
  `).all(row.id);
  const checkin = db.prepare('SELECT * FROM checkins WHERE reservation_id = ?').get(row.id);
  return formatReservationRow(row, history, checkin);
}

export function approveReservation(db, id, { version }, user, nowMs = Date.now(), requestId = 'res-approve') {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可审批预约');
  }
  const expectedVersion = Number(version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw validationError('缺少有效的记录版本号', 'version');
  }

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!row) throw notFoundError('预约记录不存在');
    if (!canManageVenue(user, row.venue_id)) {
      throw forbiddenError('无权限审批非所管场地的预约');
    }
    if (row.applicant_id === user.id) {
      throw forbiddenError('管理员不得审批自己提交的预约申请，请交由其他有权限的管理员处理');
    }
    if (row.status !== 'PENDING') {
      throw conflictError(`当前状态为 ${row.status}，无法执行批准操作`, {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }
    if (row.version !== expectedVersion) {
      throw conflictError('记录已被其他操作更新，请刷新后重试', {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }
    if (nowMs >= row.approval_deadline_ts) {
      throw conflictError('已超过审批截止时间，不可批准', {
        latestStatus: 'EXPIRED',
        latestVersion: row.version
      });
    }

    const occ = db.prepare(`
      SELECT id FROM occupancies WHERE source_type = 'RESERVATION' AND source_id = ?
    `).get(row.id);
    if (!occ) {
      throw conflictError('该预约缺少有效占用记录，无法批准');
    }

    const upd = db.prepare(`
      UPDATE reservations
      SET status = 'APPROVED', version = version + 1, updated_ts = ?
      WHERE id = ? AND version = ? AND status = 'PENDING'
    `).run(nowMs, row.id, expectedVersion);
    if (upd.changes === 0) {
      throw conflictError('审批发生并发状态变化，请刷新查看最新状态');
    }

    db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, 'PENDING', 'APPROVED', ?, ?, 'USER', '管理员审批通过', ?)
    `).run(row.id, user.id, user.name, nowMs);

    enqueueNotification(db, {
      eventKey: `res:${row.id}:APPROVED`,
      recipientId: row.applicant_id,
      reservationId: row.id,
      title: `预约 ${row.reservation_no} 已批准`,
      content: `您申请的 ${row.venue_name_snapshot}（${formatBeijingIso(row.start_ts)}）已批准，请按时到场签到。`,
      nowMs
    });

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'RESERVATION_APPROVE',
      targetType: 'RESERVATION',
      targetId: row.id,
      result: 'SUCCESS',
      detail: { reservationNo: row.reservation_no },
      nowMs
    });

    return getReservationDetail(db, row.id, user, nowMs);
  });
}

export function rejectReservation(db, id, { version, reason }, user, nowMs = Date.now(), requestId = 'res-reject') {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可驳回预约');
  }
  const expectedVersion = Number(version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw validationError('缺少有效的记录版本号', 'version');
  }
  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 1 || trimmedReason.length > 200) {
    throw validationError('驳回原因必须为 1 到 200 字', 'reason');
  }

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!row) throw notFoundError('预约记录不存在');
    if (!canManageVenue(user, row.venue_id)) {
      throw forbiddenError('无权限驳回非所管场地的预约');
    }
    if (row.applicant_id === user.id) {
      throw forbiddenError('管理员不得审批自己提交的预约申请');
    }
    if (row.status !== 'PENDING') {
      throw conflictError(`当前状态为 ${row.status}，不允许驳回`, {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }
    if (row.version !== expectedVersion) {
      throw conflictError('记录已被其他操作更新，请刷新后重试', {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }

    const upd = db.prepare(`
      UPDATE reservations
      SET status = 'REJECTED', version = version + 1, decision_reason = ?, updated_ts = ?
      WHERE id = ? AND version = ? AND status = 'PENDING'
    `).run(trimmedReason, nowMs, row.id, expectedVersion);
    if (upd.changes === 0) {
      throw conflictError('驳回发生并发冲突，请刷新后重试');
    }

    db.prepare(`DELETE FROM occupancies WHERE source_type = 'RESERVATION' AND source_id = ?`).run(row.id);

    db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, 'PENDING', 'REJECTED', ?, ?, 'USER', ?, ?)
    `).run(row.id, user.id, user.name, trimmedReason, nowMs);

    enqueueNotification(db, {
      eventKey: `res:${row.id}:REJECTED`,
      recipientId: row.applicant_id,
      reservationId: row.id,
      title: `预约 ${row.reservation_no} 已被驳回`,
      content: `您申请的 ${row.venue_name_snapshot}（${formatBeijingIso(row.start_ts)}）已被驳回。原因：${trimmedReason}`,
      nowMs
    });

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'RESERVATION_REJECT',
      targetType: 'RESERVATION',
      targetId: row.id,
      result: 'SUCCESS',
      detail: { reservationNo: row.reservation_no, reason: trimmedReason },
      nowMs
    });

    return getReservationDetail(db, row.id, user, nowMs);
  });
}

export function cancelReservation(db, id, { version, reason = '' }, user, nowMs = Date.now(), requestId = 'res-cancel') {
  const expectedVersion = Number(version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw validationError('缺少有效的记录版本号', 'version');
  }

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!row) throw notFoundError('预约记录不存在');

    const isOwner = row.applicant_id === user.id;
    const isVenueMgr = canManageVenue(user, row.venue_id);
    if (!isOwner && !isVenueMgr) {
      throw forbiddenError('无权取消该预约记录');
    }

    if (!ACTIVE_STATUSES.includes(row.status)) {
      throw conflictError(`当前状态为 ${row.status}，无法取消`, {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }
    if (row.version !== expectedVersion) {
      throw conflictError('记录状态已被其他操作更新，请刷新查看最新状态', {
        latestStatus: row.status,
        latestVersion: row.version
      });
    }

    const settings = getSettings(db);
    const cutoffMs = settings.cancel_cutoff_hours * 3600000;
    const trimmedReason = String(reason || '').trim();

    let finalReason = trimmedReason;
    if (row.status === 'PENDING') {
      if (!isOwner && !isVenueMgr) throw forbiddenError('无权取消');
      if (!isOwner && isVenueMgr && (!trimmedReason || trimmedReason.length > 200)) {
        throw validationError('管理员取消须填写 1 到 200 字原因', 'reason');
      }
      finalReason = finalReason || '申请人主动取消';
    } else if (row.status === 'APPROVED') {
      const canSelfCancel = isOwner && row.start_ts - nowMs >= cutoffMs;
      if (isOwner && !isVenueMgr && !canSelfCancel) {
        throw forbiddenError(`已超过开始前 ${settings.cancel_cutoff_hours} 小时自助取消时限，请联系场地管理员处理`);
      }
      if (!canSelfCancel) {
        if (!isVenueMgr) {
          throw forbiddenError(`已超过开始前 ${settings.cancel_cutoff_hours} 小时自助取消时限，请联系场地管理员处理`);
        }
        if (!trimmedReason || trimmedReason.length > 200) {
          throw validationError('临近开场由管理员取消须填写 1 到 200 字原因', 'reason');
        }
      } else if (!isOwner && isVenueMgr && (!trimmedReason || trimmedReason.length > 200)) {
        throw validationError('管理员取消须填写 1 到 200 字原因', 'reason');
      }
      finalReason = finalReason || '申请人于截止时间前取消';
    } else if (row.status === 'CHECKED_IN') {
      if (!isVenueMgr) {
        throw forbiddenError('已签到活动仅可由场地管理员执行现场异常终止');
      }
      if (!trimmedReason || trimmedReason.length > 200) {
        throw validationError('现场异常终止已签到预约必须填写 1 到 200 字原因', 'reason');
      }
      finalReason = `现场异常终止：${trimmedReason}`;
    }

    const upd = db.prepare(`
      UPDATE reservations
      SET status = 'CANCELLED', version = version + 1, decision_reason = ?, updated_ts = ?
      WHERE id = ? AND version = ?
    `).run(finalReason, nowMs, row.id, expectedVersion);
    if (upd.changes === 0) {
      throw conflictError('取消发生并发状态变化，请刷新查看最新状态');
    }

    db.prepare(`DELETE FROM occupancies WHERE source_type = 'RESERVATION' AND source_id = ?`).run(row.id);

    db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, ?, 'CANCELLED', ?, ?, 'USER', ?, ?)
    `).run(row.id, row.status, user.id, user.name, finalReason, nowMs);

    enqueueNotification(db, {
      eventKey: `res:${row.id}:CANCELLED:applicant`,
      recipientId: row.applicant_id,
      reservationId: row.id,
      title: `预约 ${row.reservation_no} 已取消`,
      content: `预约 ${row.venue_name_snapshot}（${formatBeijingIso(row.start_ts)}）已取消。原因：${finalReason}`,
      nowMs
    });

    const admins = db.prepare('SELECT user_id FROM venue_admins WHERE venue_id = ?').all(row.venue_id);
    for (const adm of admins) {
      enqueueNotification(db, {
        eventKey: `res:${row.id}:CANCELLED:admin:${adm.user_id}`,
        recipientId: adm.user_id,
        reservationId: row.id,
        title: `预约已取消通知：${row.reservation_no}`,
        content: `${row.venue_name_snapshot}（${formatBeijingIso(row.start_ts)}）预约已取消，时段已释放。操作人：${user.name}，原因：${finalReason}`,
        nowMs
      });
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: row.status === 'CHECKED_IN' ? 'RESERVATION_TERMINATE' : 'RESERVATION_CANCEL',
      targetType: 'RESERVATION',
      targetId: row.id,
      result: 'SUCCESS',
      detail: { reservationNo: row.reservation_no, fromStatus: row.status, reason: finalReason },
      nowMs
    });

    return getReservationDetail(db, row.id, user, nowMs);
  });
}
