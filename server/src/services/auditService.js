import { toSqlVal } from '../db.js';

const SENSITIVE_KEY_RE = /password|token|secret|credential/i;

function sanitizeDetail(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeDetail);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeDetail(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function writeAuditLog(db, {
  requestId,
  actor = null,
  action,
  targetType,
  targetId = null,
  result,
  detail = null,
  durationMs = 0,
  nowMs = Date.now()
}) {
  const safeDetail = detail ? JSON.stringify(sanitizeDetail(detail)) : null;
  db.prepare(`
    INSERT INTO audit_logs (
      request_id, actor_id, actor_name, action, target_type, target_id,
      result, detail_json, duration_ms, created_ts
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(requestId || 'system'),
    toSqlVal(actor ? actor.id : null),
    toSqlVal(actor ? actor.name : null),
    String(action),
    String(targetType),
    toSqlVal(targetId !== null && targetId !== undefined ? String(targetId) : null),
    String(result),
    toSqlVal(safeDetail),
    Math.max(0, Math.round(durationMs || 0)),
    nowMs
  );
}

export function writeTaskLog(db, {
  taskType,
  status,
  summary,
  errorMessage = null,
  durationMs = 0,
  nowMs = Date.now()
}) {
  db.prepare(`
    INSERT INTO task_logs (task_type, status, summary, error_message, duration_ms, created_ts)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(taskType),
    String(status),
    String(summary),
    toSqlVal(errorMessage),
    Math.max(0, Math.round(durationMs || 0)),
    nowMs
  );
}
