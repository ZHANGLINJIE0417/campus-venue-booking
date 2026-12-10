import { getSettings, withTransaction } from '../db.js';
import { formatBeijingIso } from '../time.js';
import { enqueueNotification } from './notificationService.js';

export function reconcileExpiredStatuses(db, nowMs, { inTransaction = false } = {}) {
  const settings = getSettings(db);
  const checkinGraceMs = settings.checkin_after_minutes * 60000;

  if (!inTransaction) {
    const hasDue = db.prepare(`
      SELECT 1 FROM reservations
      WHERE (status = 'PENDING' AND approval_deadline_ts <= ?)
         OR (status = 'APPROVED' AND start_ts + ? < ?)
         OR (status = 'CHECKED_IN' AND end_ts <= ?)
      LIMIT 1
    `).get(nowMs, checkinGraceMs, nowMs, nowMs);
    if (!hasDue) {
      return { expiredCount: 0, noShowCount: 0, completedCount: 0 };
    }
  }

  const run = () => {
    let expiredCount = 0;
    let noShowCount = 0;
    let completedCount = 0;

    const delOccupancy = db.prepare(`DELETE FROM occupancies WHERE source_type = 'RESERVATION' AND source_id = ?`);
    const insertHistory = db.prepare(`
      INSERT INTO reservation_history (
        reservation_id, from_status, to_status, actor_id, actor_name, actor_type, reason, created_ts
      ) VALUES (?, ?, ?, NULL, '系统自动任务', 'SYSTEM', ?, ?)
    `);
    const updateStatus = db.prepare(`
      UPDATE reservations
      SET status = ?, version = version + 1, decision_reason = COALESCE(decision_reason, ?), updated_ts = ?
      WHERE id = ? AND status = ?
    `);

    const duePending = db.prepare(`
      SELECT id, reservation_no, applicant_id, venue_name_snapshot, start_ts, end_ts
      FROM reservations
      WHERE status = 'PENDING' AND approval_deadline_ts <= ?
    `).all(nowMs);

    for (const r of duePending) {
      const reason = '超过审批截止时间，系统自动失效并释放时段';
      const chg = updateStatus.run('EXPIRED', reason, nowMs, r.id, 'PENDING');
      if (chg.changes > 0) {
        delOccupancy.run(r.id);
        insertHistory.run(r.id, 'PENDING', 'EXPIRED', reason, nowMs);
        enqueueNotification(db, {
          eventKey: `res:${r.id}:EXPIRED`,
          recipientId: r.applicant_id,
          reservationId: r.id,
          title: `预约 ${r.reservation_no} 已自动失效`,
          content: `您预约的 ${r.venue_name_snapshot}（${formatBeijingIso(r.start_ts)}）因到期未审批已自动失效。`,
          nowMs
        });
        expiredCount += 1;
      }
    }

    const dueNoShow = db.prepare(`
      SELECT id, reservation_no, applicant_id, venue_name_snapshot, start_ts
      FROM reservations
      WHERE status = 'APPROVED' AND start_ts + ? < ?
    `).all(checkinGraceMs, nowMs);

    for (const r of dueNoShow) {
      const reason = '超过签到窗口仍未签到，系统自动记为未到场';
      const chg = updateStatus.run('NO_SHOW', reason, nowMs, r.id, 'APPROVED');
      if (chg.changes > 0) {
        delOccupancy.run(r.id);
        insertHistory.run(r.id, 'APPROVED', 'NO_SHOW', reason, nowMs);
        enqueueNotification(db, {
          eventKey: `res:${r.id}:NO_SHOW`,
          recipientId: r.applicant_id,
          reservationId: r.id,
          title: `预约 ${r.reservation_no} 记为未到场`,
          content: `您预约的 ${r.venue_name_snapshot}（${formatBeijingIso(r.start_ts)}）因逾期未签到已自动记为未到场。`,
          nowMs
        });
        noShowCount += 1;
      }
    }

    const dueCompleted = db.prepare(`
      SELECT id, reservation_no, applicant_id, venue_name_snapshot, end_ts
      FROM reservations
      WHERE status = 'CHECKED_IN' AND end_ts <= ?
    `).all(nowMs);

    for (const r of dueCompleted) {
      const reason = '活动时间已结束，系统自动标记为已完成';
      const chg = updateStatus.run('COMPLETED', null, nowMs, r.id, 'CHECKED_IN');
      if (chg.changes > 0) {
        delOccupancy.run(r.id);
        insertHistory.run(r.id, 'CHECKED_IN', 'COMPLETED', reason, nowMs);
        enqueueNotification(db, {
          eventKey: `res:${r.id}:COMPLETED`,
          recipientId: r.applicant_id,
          reservationId: r.id,
          title: `预约 ${r.reservation_no} 已完成`,
          content: `您预约的 ${r.venue_name_snapshot} 活动已顺利结束。`,
          nowMs
        });
        completedCount += 1;
      }
    }

    return { expiredCount, noShowCount, completedCount };
  };

  if (inTransaction) {
    return run();
  }
  return withTransaction(db, run);
}
