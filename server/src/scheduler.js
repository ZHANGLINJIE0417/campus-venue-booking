/**
 * 【模块职责】周期性后台任务调度器（自动结算过期状态与重试站内通知）
 * 【对应需求编号】BR09, BR10, NFR09
 * 【负责成员】张林杰
 */
import { writeTaskLog } from './services/auditService.js';
import { dispatchPendingNotifications } from './services/notificationService.js';
import { reconcileExpiredStatuses } from './services/reconcileService.js';
import { getNowMs } from './time.js';

export function runMaintenanceCycle(db, nowMs = getNowMs()) {
  const start = Date.now();
  try {
    const rec = reconcileExpiredStatuses(db, nowMs);
    const notif = dispatchPendingNotifications(db, nowMs);
    const totalChanges = rec.expiredCount + rec.noShowCount + rec.completedCount + notif.sent + notif.failed;
    if (totalChanges > 0) {
      writeTaskLog(db, {
        taskType: 'MAINTENANCE_CYCLE',
        status: notif.failed > 0 ? 'PARTIAL' : 'SUCCESS',
        summary: `失效:${rec.expiredCount} 未到场:${rec.noShowCount} 完成:${rec.completedCount} 通知成功:${notif.sent} 失败:${notif.failed}`,
        durationMs: Date.now() - start,
        nowMs
      });
    }
    return { rec, notif };
  } catch (err) {
    try {
      writeTaskLog(db, {
        taskType: 'MAINTENANCE_CYCLE',
        status: 'FAILED',
        summary: '定时任务执行异常',
        errorMessage: String(err && err.message ? err.message : err),
        durationMs: Date.now() - start,
        nowMs
      });
    } catch {
      // ignore nested logging errors
    }
    return null;
  }
}

export function startScheduler(db, intervalMs = 30000) {
  const timer = setInterval(() => {
    runMaintenanceCycle(db, getNowMs());
  }, intervalMs);
  if (timer.unref) {
    timer.unref();
  }
  return () => clearInterval(timer);
}
