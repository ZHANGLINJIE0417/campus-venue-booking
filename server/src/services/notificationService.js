import { toSqlVal } from '../db.js';
import { formatBeijingIso } from '../time.js';
import { notFoundError } from './errors.js';
import { writeTaskLog } from './auditService.js';

export function enqueueNotification(db, {
  eventKey,
  recipientId,
  reservationId = null,
  title,
  content,
  nowMs
}) {
  db.prepare(`
    INSERT OR IGNORE INTO notifications (
      event_key, recipient_id, reservation_id, title, content,
      delivery_status, retry_count, last_error, created_ts, sent_ts, read_ts
    ) VALUES (?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, NULL, NULL)
  `).run(
    String(eventKey),
    recipientId,
    toSqlVal(reservationId),
    String(title),
    String(content),
    nowMs
  );
}

let simulatedFailuresRemaining = 0;

export function setSimulatedNotificationFailures(count) {
  simulatedFailuresRemaining = Math.max(0, Number(count) || 0);
}

export function dispatchPendingNotifications(db, nowMs, { deliverHook = null } = {}) {
  const start = Date.now();
  const pending = db.prepare(`
    SELECT id, event_key, recipient_id, reservation_id, title, content, retry_count
    FROM notifications
    WHERE delivery_status IN ('PENDING', 'FAILED') AND retry_count < 5
    ORDER BY id ASC
    LIMIT 200
  `).all();

  if (pending.length === 0) {
    return { attempted: 0, sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const markSent = db.prepare(`
    UPDATE notifications
    SET delivery_status = 'SENT', sent_ts = ?, last_error = NULL
    WHERE id = ?
  `);
  const markFailed = db.prepare(`
    UPDATE notifications
    SET delivery_status = 'FAILED', retry_count = retry_count + 1, last_error = ?
    WHERE id = ?
  `);

  for (const item of pending) {
    try {
      if (simulatedFailuresRemaining > 0) {
        simulatedFailuresRemaining -= 1;
        throw new Error('模拟站内信通道投递超时');
      }
      if (deliverHook) {
        deliverHook(item);
      }
      markSent.run(nowMs, item.id);
      sent += 1;
    } catch (err) {
      const errMsg = String(err && err.message ? err.message : err);
      markFailed.run(errMsg, item.id);
      failed += 1;
      writeTaskLog(db, {
        taskType: 'NOTIFICATION_DISPATCH',
        status: 'FAILED',
        summary: `通知 ${item.event_key} (id=${item.id}) 发送失败，第 ${item.retry_count + 1} 次重试`,
        errorMessage: errMsg,
        durationMs: Date.now() - start,
        nowMs
      });
    }
  }

  return { attempted: pending.length, sent, failed };
}

export function listNotifications(db, userId, { unreadOnly = false, page = 1, pageSize = 20 } = {}) {
  const limit = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const p = Math.max(1, Number(page) || 1);
  const offset = (p - 1) * limit;

  const where = unreadOnly ? 'WHERE recipient_id = ? AND read_ts IS NULL' : 'WHERE recipient_id = ?';
  const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM notifications ${where}`).get(userId);
  const unreadRow = db.prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_id = ? AND read_ts IS NULL`).get(userId);
  const rows = db.prepare(`
    SELECT id, event_key, reservation_id, title, content, delivery_status, retry_count, last_error, created_ts, sent_ts, read_ts
    FROM notifications
    ${where}
    ORDER BY created_ts DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(userId, limit, offset);

  return {
    items: rows.map((r) => ({
      id: r.id,
      eventKey: r.event_key,
      reservationId: r.reservation_id,
      title: r.title,
      content: r.content,
      deliveryStatus: r.delivery_status,
      retryCount: r.retry_count,
      lastError: r.last_error,
      isRead: r.read_ts !== null,
      createdAt: formatBeijingIso(r.created_ts),
      sentAt: formatBeijingIso(r.sent_ts),
      readAt: formatBeijingIso(r.read_ts)
    })),
    unreadCount: unreadRow.cnt,
    pagination: {
      page: p,
      pageSize: limit,
      total: totalRow.cnt
    }
  };
}

export function markNotificationRead(db, notificationId, userId, nowMs) {
  const row = db.prepare('SELECT id, recipient_id, read_ts FROM notifications WHERE id = ?').get(notificationId);
  if (!row || row.recipient_id !== userId) {
    throw notFoundError('通知不存在');
  }
  if (row.read_ts === null) {
    db.prepare('UPDATE notifications SET read_ts = ? WHERE id = ?').run(nowMs, notificationId);
  }
  return { id: notificationId, isRead: true, readAt: formatBeijingIso(row.read_ts ?? nowMs) };
}

export function markAllNotificationsRead(db, userId, nowMs) {
  const res = db.prepare('UPDATE notifications SET read_ts = ? WHERE recipient_id = ? AND read_ts IS NULL').run(nowMs, userId);
  return { updated: Number(res.changes || 0) };
}
