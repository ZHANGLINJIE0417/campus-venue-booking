/**
 * 【模块职责】系统管理员专属：用户/角色/管理范围维护、业务参数配置、不可篡改审计与任务日志查询
 * 【对应需求编号】FR11, NFR03, NFR08, NFR09
 * 【负责成员】江南
 */
import { hashPassword } from '../crypto.js';
import { DEFAULT_SETTINGS, getSettings, withTransaction } from '../db.js';
import { formatBeijingIso } from '../time.js';
import { writeAuditLog } from './auditService.js';
import { conflictError, forbiddenError, notFoundError, validationError } from './errors.js';
import { dispatchPendingNotifications } from './notificationService.js';
import { hasRole } from './venueService.js';

const VALID_ROLES = new Set(['APPLICANT', 'VENUE_ADMIN', 'SYS_ADMIN']);

function requireSysAdmin(user) {
  if (!hasRole(user, 'SYS_ADMIN')) {
    throw forbiddenError('仅系统管理员可执行此操作');
  }
}

function validateRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    throw validationError('至少分配一个角色', 'roles');
  }
  const unique = [...new Set(roles.map((r) => String(r).trim()))];
  for (const r of unique) {
    if (!VALID_ROLES.has(r)) {
      throw validationError(`无效角色：${r}`, 'roles');
    }
  }
  return unique;
}

export function listUsers(db, filters = {}, user) {
  requireSysAdmin(user);
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const conds = [];
  const params = [];
  if (filters.keyword && String(filters.keyword).trim()) {
    const kw = `%${String(filters.keyword).trim()}%`;
    conds.push('(username LIKE ? OR name LIKE ?)');
    params.push(kw, kw);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users ${where}`).get(...params);
  const rows = db.prepare(`
    SELECT id, username, name, roles_json, is_enabled, created_ts, updated_ts
    FROM users
    ${where}
    ORDER BY id ASC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  const vaRows = db.prepare('SELECT user_id, venue_id FROM venue_admins').all();
  const vaMap = new Map();
  for (const va of vaRows) {
    if (!vaMap.has(va.user_id)) vaMap.set(va.user_id, []);
    vaMap.get(va.user_id).push(va.venue_id);
  }

  return {
    items: rows.map((r) => ({
      id: r.id,
      username: r.username,
      name: r.name,
      roles: JSON.parse(r.roles_json || '[]'),
      isEnabled: r.is_enabled === 1,
      managedVenueIds: vaMap.get(r.id) || [],
      createdAt: formatBeijingIso(r.created_ts),
      updatedAt: formatBeijingIso(r.updated_ts)
    })),
    pagination: { page, pageSize, total: totalRow.cnt }
  };
}

export function createUser(db, payload, user, nowMs = Date.now(), requestId = 'user-create') {
  requireSysAdmin(user);
  const username = String(payload.username || '').trim();
  const name = String(payload.name || '').trim();
  const password = String(payload.password || '');
  const roles = validateRoles(payload.roles);
  const isEnabled = payload.isEnabled === undefined ? true : Boolean(payload.isEnabled);
  const managedVenueIds = Array.isArray(payload.managedVenueIds)
    ? [...new Set(payload.managedVenueIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];

  if (!username || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    throw validationError('登录名须为 3-32 位字母/数字/下划线/点/横线', 'username');
  }
  if (!name || name.length > 40) throw validationError('请填写 1-40 字姓名', 'name');
  if (password.length < 6) throw validationError('密码长度不得少于 6 位', 'password');

  const dup = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (dup) throw conflictError('登录名已存在');

  return withTransaction(db, () => {
    const pwHash = hashPassword(password);
    const info = db.prepare(`
      INSERT INTO users (username, name, password_hash, roles_json, is_enabled, created_ts, updated_ts)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(username, name, pwHash, JSON.stringify(roles), isEnabled ? 1 : 0, nowMs, nowMs);
    const userId = Number(info.lastInsertRowid);

    const insVa = db.prepare('INSERT OR IGNORE INTO venue_admins (user_id, venue_id, created_ts) VALUES (?, ?, ?)');
    for (const vid of managedVenueIds) {
      const existsVenue = db.prepare('SELECT id FROM venues WHERE id = ?').get(vid);
      if (!existsVenue) throw validationError(`场地 ID ${vid} 不存在`, 'managedVenueIds');
      insVa.run(userId, vid, nowMs);
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'USER_CREATE',
      targetType: 'USER',
      targetId: userId,
      result: 'SUCCESS',
      detail: { username, roles, isEnabled, managedVenueIds },
      nowMs
    });

    return {
      id: userId,
      username,
      name,
      roles,
      isEnabled,
      managedVenueIds
    };
  });
}

export function updateUser(db, targetUserId, payload, user, nowMs = Date.now(), requestId = 'user-update') {
  requireSysAdmin(user);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId);
  if (!existing) throw notFoundError('用户不存在');

  const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  const roles = payload.roles !== undefined ? validateRoles(payload.roles) : JSON.parse(existing.roles_json || '[]');
  const isEnabled = payload.isEnabled !== undefined ? Boolean(payload.isEnabled) : existing.is_enabled === 1;
  const password = payload.password ? String(payload.password) : null;
  if (!name) throw validationError('姓名不能为空', 'name');
  if (password !== null && password.length < 6) throw validationError('新密码长度不得少于 6 位', 'password');

  const existingRoles = JSON.parse(existing.roles_json || '[]');
  const wasSysAdmin = existingRoles.includes('SYS_ADMIN') && existing.is_enabled === 1;
  const keepsSysAdmin = roles.includes('SYS_ADMIN') && isEnabled;
  if (wasSysAdmin && !keepsSysAdmin) {
    const otherSysAdmins = db.prepare(`
      SELECT roles_json FROM users WHERE is_enabled = 1 AND id != ?
    `).all(targetUserId).filter((u) => {
      try {
        return JSON.parse(u.roles_json || '[]').includes('SYS_ADMIN');
      } catch {
        return false;
      }
    });
    if (otherSysAdmins.length === 0) {
      throw validationError('系统至少须保留一名已启用的系统管理员，不可停用或移除其角色', 'roles');
    }
  }

  return withTransaction(db, () => {
    if (password !== null) {
      const pwHash = hashPassword(password);
      db.prepare(`
        UPDATE users SET name = ?, roles_json = ?, is_enabled = ?, password_hash = ?, updated_ts = ? WHERE id = ?
      `).run(name, JSON.stringify(roles), isEnabled ? 1 : 0, pwHash, nowMs, targetUserId);
    } else {
      db.prepare(`
        UPDATE users SET name = ?, roles_json = ?, is_enabled = ?, updated_ts = ? WHERE id = ?
      `).run(name, JSON.stringify(roles), isEnabled ? 1 : 0, nowMs, targetUserId);
    }

    if (!isEnabled) {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(targetUserId);
    }

    let managedVenueIds = null;
    if (Array.isArray(payload.managedVenueIds)) {
      managedVenueIds = [...new Set(payload.managedVenueIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
      db.prepare('DELETE FROM venue_admins WHERE user_id = ?').run(targetUserId);
      const insVa = db.prepare('INSERT OR IGNORE INTO venue_admins (user_id, venue_id, created_ts) VALUES (?, ?, ?)');
      for (const vid of managedVenueIds) {
        const existsVenue = db.prepare('SELECT id FROM venues WHERE id = ?').get(vid);
        if (!existsVenue) throw validationError(`场地 ID ${vid} 不存在`, 'managedVenueIds');
        insVa.run(targetUserId, vid, nowMs);
      }
    } else {
      managedVenueIds = db.prepare('SELECT venue_id FROM venue_admins WHERE user_id = ?').all(targetUserId).map((r) => r.venue_id);
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'USER_UPDATE',
      targetType: 'USER',
      targetId: targetUserId,
      result: 'SUCCESS',
      detail: { name, roles, isEnabled, managedVenueIds, passwordReset: password !== null },
      nowMs
    });

    return {
      id: targetUserId,
      username: existing.username,
      name,
      roles,
      isEnabled,
      managedVenueIds
    };
  });
}

export function getAdminSettings(db, user) {
  requireSysAdmin(user);
  return getSettings(db);
}

const SETTING_LABELS = {
  min_advance_hours: '最小提前小时数',
  max_advance_days: '最大提前天数',
  max_active_reservations_per_user: '单人未结束预约上限',
  pending_ttl_hours: '待审批最长保留小时',
  cancel_cutoff_hours: '自助取消截止小时数',
  checkin_before_minutes: '签到提前分钟数',
  checkin_after_minutes: '签到延后分钟数'
};

export function updateAdminSettings(db, payload, user, nowMs = Date.now(), requestId = 'settings-update') {
  requireSysAdmin(user);
  const allowedKeys = Object.keys(DEFAULT_SETTINGS);
  const updates = {};

  for (const key of allowedKeys) {
    if (payload[key] !== undefined) {
      const val = Number(payload[key]);
      const label = SETTING_LABELS[key] || key;
      if (!Number.isInteger(val) || val < 0 || val > 3650) {
        throw validationError(`${label}须为 0 到 3650 之间的整数`, key);
      }
      if (['min_advance_hours', 'max_advance_days', 'max_active_reservations_per_user', 'pending_ttl_hours', 'cancel_cutoff_hours'].includes(key) && val < 1) {
        throw validationError(`${label}须大于等于 1`, key);
      }
      updates[key] = String(val);
    }
  }

  return withTransaction(db, () => {
    const stmt = db.prepare(`
      INSERT INTO system_settings (key, value, updated_by, updated_ts)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_ts = excluded.updated_ts
    `);
    for (const [k, v] of Object.entries(updates)) {
      stmt.run(k, v, user.id, nowMs);
    }

    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'SETTINGS_UPDATE',
      targetType: 'SYSTEM_SETTINGS',
      targetId: 'global',
      result: 'SUCCESS',
      detail: updates,
      nowMs
    });

    return getSettings(db);
  });
}

export function listAuditLogs(db, filters = {}, user) {
  requireSysAdmin(user);
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const conds = [];
  const params = [];
  if (filters.action && String(filters.action).trim()) {
    conds.push('action = ?');
    params.push(String(filters.action).trim());
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${where}`).get(...params);
  const rows = db.prepare(`
    SELECT * FROM audit_logs ${where} ORDER BY created_ts DESC, id DESC LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    items: rows.map((r) => ({
      id: r.id,
      requestId: r.request_id,
      actorId: r.actor_id,
      actorName: r.actor_name,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      result: r.result,
      detail: r.detail_json ? JSON.parse(r.detail_json) : null,
      durationMs: r.duration_ms,
      createdAt: formatBeijingIso(r.created_ts)
    })),
    pagination: { page, pageSize, total: totalRow.cnt }
  };
}

export function listTaskLogs(db, filters = {}, user) {
  requireSysAdmin(user);
  const page = Math.max(1, Number(filters.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const totalRow = db.prepare('SELECT COUNT(*) AS cnt FROM task_logs').get();
  const rows = db.prepare(`
    SELECT * FROM task_logs ORDER BY created_ts DESC, id DESC LIMIT ? OFFSET ?
  `).all(pageSize, offset);

  const failedNotifications = db.prepare(`
    SELECT id, event_key, recipient_id, title, delivery_status, retry_count, last_error, created_ts
    FROM notifications
    WHERE delivery_status != 'SENT'
    ORDER BY id DESC LIMIT 50
  `).all();

  return {
    items: rows.map((r) => ({
      id: r.id,
      taskType: r.task_type,
      status: r.status,
      summary: r.summary,
      errorMessage: r.error_message,
      durationMs: r.duration_ms,
      createdAt: formatBeijingIso(r.created_ts)
    })),
    pendingOrFailedNotifications: failedNotifications.map((n) => ({
      id: n.id,
      eventKey: n.event_key,
      recipientId: n.recipient_id,
      title: n.title,
      deliveryStatus: n.delivery_status,
      retryCount: n.retry_count,
      lastError: n.last_error,
      createdAt: formatBeijingIso(n.created_ts)
    })),
    pagination: { page, pageSize, total: totalRow.cnt }
  };
}

export function retryFailedNotifications(db, user, nowMs = Date.now(), requestId = 'notif-retry') {
  requireSysAdmin(user);
  const result = dispatchPendingNotifications(db, nowMs);
  writeAuditLog(db, {
    requestId,
    actor: user,
    action: 'NOTIFICATION_RETRY',
    targetType: 'NOTIFICATION',
    targetId: 'batch',
    result: 'SUCCESS',
    detail: result,
    nowMs
  });
  return result;
}
