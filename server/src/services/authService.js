/**
 * 【模块职责】账号认证、登录限流、会话生命周期（30分钟滑动失效）与实时RBAC鉴权服务
 * 【对应需求编号】FR01, FR11, NFR03, NFR04
 * 【负责成员】江南
 */
import { generateToken, sha256, verifyPassword } from '../crypto.js';
import { formatBeijingIso } from '../time.js';
import { writeAuditLog } from './auditService.js';
import { rateLimitError, unauthenticatedError, validationError } from './errors.js';

const SESSION_IDLE_MS = 30 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

const loginFailures = new Map();

export function resetLoginRateLimit() {
  loginFailures.clear();
}

function getRateKey(username, ip) {
  return `${String(username || '').toLowerCase()}::${String(ip || 'local')}`;
}

function checkRateLimit(key, nowMs) {
  const arr = loginFailures.get(key) || [];
  const valid = arr.filter((ts) => nowMs - ts < LOGIN_WINDOW_MS);
  if (valid.length === 0) {
    loginFailures.delete(key);
  } else {
    loginFailures.set(key, valid);
  }
  if (valid.length >= LOGIN_MAX_FAILURES) {
    throw rateLimitError('连续登录失败次数过多，请 5 分钟后再试');
  }
}

function recordFailure(key, nowMs) {
  const arr = (loginFailures.get(key) || []).filter((ts) => nowMs - ts < LOGIN_WINDOW_MS);
  arr.push(nowMs);
  loginFailures.set(key, arr);
}

export function clearRateLimitFor(username, ip) {
  loginFailures.delete(getRateKey(username, ip));
}

export function loadUserContext(db, userId) {
  const userRow = db.prepare(`
    SELECT id, username, name, roles_json, is_enabled
    FROM users
    WHERE id = ?
  `).get(userId);
  if (!userRow || userRow.is_enabled !== 1) {
    return null;
  }
  const managedRows = db.prepare('SELECT venue_id FROM venue_admins WHERE user_id = ?').all(userId);
  return {
    id: userRow.id,
    username: userRow.username,
    name: userRow.name,
    roles: JSON.parse(userRow.roles_json || '[]'),
    isEnabled: userRow.is_enabled === 1,
    managedVenueIds: managedRows.map((r) => r.venue_id)
  };
}

export function login(db, { username, password, ip = 'local', nowMs = Date.now(), requestId = 'login' }) {
  const start = Date.now();
  if (!username || typeof username !== 'string' || !username.trim()) {
    throw validationError('请输入登录名', 'username');
  }
  if (!password || typeof password !== 'string') {
    throw validationError('请输入密码', 'password');
  }
  const uname = username.trim();
  const rateKey = getRateKey(uname, ip);
  checkRateLimit(rateKey, nowMs);

  const user = db.prepare(`
    SELECT id, username, name, password_hash, roles_json, is_enabled
    FROM users
    WHERE username = ?
  `).get(uname);

  const valid = Boolean(user && user.is_enabled === 1 && verifyPassword(password, user.password_hash));
  if (!valid) {
    recordFailure(rateKey, nowMs);
    writeAuditLog(db, {
      requestId,
      actor: user ? { id: user.id, name: user.name } : { id: null, name: uname },
      action: 'AUTH_LOGIN',
      targetType: 'USER',
      targetId: user ? user.id : uname,
      result: 'FAILED',
      detail: { username: uname, reason: 'invalid_credentials_or_disabled' },
      durationMs: Date.now() - start,
      nowMs
    });
    throw unauthenticatedError('用户名或密码错误');
  }

  clearRateLimitFor(uname, ip);
  const rawToken = generateToken();
  const tokenHash = sha256(rawToken);
  const expiresTs = nowMs + SESSION_IDLE_MS;

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_ts, last_active_ts, expires_ts, revoked)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(tokenHash, user.id, nowMs, nowMs, expiresTs);

  const context = loadUserContext(db, user.id);
  writeAuditLog(db, {
    requestId,
    actor: { id: user.id, name: user.name },
    action: 'AUTH_LOGIN',
    targetType: 'USER',
    targetId: user.id,
    result: 'SUCCESS',
    detail: { username: uname },
    durationMs: Date.now() - start,
    nowMs
  });

  return {
    token: rawToken,
    expiresAt: formatBeijingIso(expiresTs),
    user: context
  };
}

export function authenticate(db, rawToken, nowMs = Date.now()) {
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }
  const tokenHash = sha256(rawToken.trim());
  const session = db.prepare(`
    SELECT token_hash, user_id, expires_ts, revoked
    FROM sessions
    WHERE token_hash = ?
  `).get(tokenHash);

  if (!session || session.revoked === 1 || session.expires_ts <= nowMs) {
    return null;
  }

  const user = loadUserContext(db, session.user_id);
  if (!user) {
    return null;
  }

  const nextExpires = nowMs + SESSION_IDLE_MS;
  db.prepare(`
    UPDATE sessions
    SET last_active_ts = ?, expires_ts = ?
    WHERE token_hash = ?
  `).run(nowMs, nextExpires, tokenHash);

  return {
    tokenHash,
    expiresAt: formatBeijingIso(nextExpires),
    user
  };
}

export function logout(db, rawToken, user, nowMs = Date.now(), requestId = 'logout') {
  if (rawToken) {
    const tokenHash = sha256(rawToken.trim());
    db.prepare('UPDATE sessions SET revoked = 1 WHERE token_hash = ?').run(tokenHash);
  }
  if (user) {
    writeAuditLog(db, {
      requestId,
      actor: user,
      action: 'AUTH_LOGOUT',
      targetType: 'USER',
      targetId: user.id,
      result: 'SUCCESS',
      nowMs
    });
  }
  return { loggedOut: true };
}
