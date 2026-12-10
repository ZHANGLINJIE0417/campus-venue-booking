/**
 * 【模块职责】活动核验签到、窗口边界校验（两端包含）与重复签到幂等处理
 * 【对应需求编号】FR08, UC05, BR08, TC08
 * 【负责成员】张林杰
 */
import { getSettings, withTransaction } from '../db.js';
import { formatBeijingIso } from '../time.js';
import { writeAuditLog } from './auditService.js';
import { conflictError, forbiddenError, notFoundError, validationError } from './errors.js';
import { enqueueNotification } from './notificationService.js';
import { reconcileExpiredStatuses } from './reconcileService.js';
import { formatReservationRow } from './reservationService.js';
import { canManageVenue, hasRole } from './venueService.js';

function getWindowBounds(row, settings) {
  const windowStart = row.start_ts - settings.checkin_before_minutes * 60000;
  const windowEnd = row.start_ts + settings.checkin_after_minutes * 60000;
  return { windowStart, windowEnd };
}

export function lookupCheckin(db, reservationNo, user, nowMs = Date.now()) {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可核验签到');
  }
  const rNo = String(reservationNo || '').trim();
  if (!rNo) throw validationError('请输入预约编号', 'reservationNo');

  reconcileExpiredStatuses(db, nowMs);
  const row = db.prepare('SELECT * FROM reservations WHERE reservation_no = ?').get(rNo);
  if (!row) throw notFoundError('未找到该预约编号');
  if (!canManageVenue(user, row.venue_id)) {
    throw forbiddenError('无权限核验非所管场地的预约签到');
  }

  const settings = getSettings(db);
  const { windowStart, windowEnd } = getWindowBounds(row, settings);
  const checkin = db.prepare('SELECT * FROM checkins WHERE reservation_id = ?').get(row.id);

  let windowStatus = 'IN_WINDOW';
  if (nowMs < windowStart) windowStatus = 'TOO_EARLY';
  else if (nowMs > windowEnd) windowStatus = 'EXPIRED';

  return {
    reservation: formatReservationRow(row, null, checkin),
    windowStart: formatBeijingIso(windowStart),
    windowEnd: formatBeijingIso(windowEnd),
    windowStatus,
    canCheckin: row.status === 'APPROVED' && windowStatus === 'IN_WINDOW'
  };
}

export function performCheckin(db, reservationNo, user, nowMs = Date.now(), requestId = 'checkin') {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可核验签到');
  }
  const rNo = String(reservationNo || '').trim();
  if (!rNo) throw validationError('请输入预约编号', 'reservationNo');

  return withTransaction(db, () => {
    reconcileExpiredStatuses(db, nowMs, { inTransaction: true });
    const row = db.prepare('SELECT * FROM reservations WHERE reservation_no = ?').get(rNo);
    if (!row) throw notFoundError('未找到该预约编号');
    if (!canManageVenue(user, row.venue_id)) {
      throw forbiddenError('无权限核验非所管场地的预约签到');
    }

    if (row.status === 'CHECKED_IN') {
      const existingCheckin = db.prepare('SELECT * FROM checkins WHERE reservation_id = ?').get(row.id);
      return {
        alreadyCheckedIn: true,
        reservation: formatReservationRow(row, null, existingCheckin)
      };
    }

    const settings = getSettings(db);
    const { windowStart, windowEnd } = getWindowBounds(row, settings);

    if (row.status === 'NO_SHOW' || (row.status === 'APPROVED' && nowMs > windowEnd)) {
      throw conflictError('已超过签到窗口，预约已记为未到场且不可补签', {
        latestStatus: row.status
      });
    }
    if (row.status !== 'APPROVED') {
      throw conflictError(`当前状态为 ${row.status}，无法核验签到`, {
        latestStatus: row.status
      });
    }
    if (nowMs < windowStart) {
      throw validationError(`尚未到签到窗口（允许开始时间：${formatBeijingIso(windowStart)}）`, 'reservationNo');
    }

    db.prepare(`
      INSERT OR IGNORE INTO checkins (reservation_id, verifier_id, verifier_name, checked_in_ts)
      VALUES (?, ?, ?, ?)
    `).run(row.id, user.id, user.name, nowMs);

    db.prepare(`
      UPDATE reservations
      SET status = 'CHECKED_IN', version = version + 1, updated_ts = ?
      WHERE id = ?
    `).run(nowMs, row.id);

    db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, 'APPROVED', 'CHECKED_IN', ?, ?, 'USER', '管理员核验到场签到', ?)
    `).run(row.id, user.id, user.name, nowMs);

    enqueueNotification(db, {
      eventKey: `res:${row.id}:CHECKED_IN`,
      recipientId: row.applicant_id,
      reservationId: row.id,
      title: `预约 ${row.reservation_no} 已签到`,
      content: `您在 ${row.venue_name_snapshot} 的活动已完成签到登记，核验人：${user.name}。`,
      nowMs
    });

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'RESERVATION_CHECKIN',
      targetType: 'RESERVATION',
      targetId: row.id,
      result: 'SUCCESS',
      detail: { reservationNo: row.reservation_no },
      nowMs
    });

    const updated = db.prepare('SELECT * FROM reservations WHERE id = ?').get(row.id);
    const checkin = db.prepare('SELECT * FROM checkins WHERE reservation_id = ?').get(row.id);
    return {
      alreadyCheckedIn: false,
      reservation: formatReservationRow(updated, null, checkin)
    };
  });
}
