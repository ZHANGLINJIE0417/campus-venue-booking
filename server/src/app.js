/**
 * 【模块职责】HTTP/HTTPS请求路由分发、统一鉴权、脱敏错误处理与前端SPA静态资源托管
 * 【对应需求编号】第8.2节, NFR02, NFR03, NFR04, NFR09
 * 【负责成员】张林杰
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateRequestId } from './crypto.js';
import { getSettings } from './db.js';
import {
  getAdminSettings,
  listAuditLogs,
  listTaskLogs,
  listUsers,
  createUser,
  retryFailedNotifications,
  updateAdminSettings,
  updateUser
} from './services/adminService.js';
import { authenticate, login, logout } from './services/authService.js';
import { lookupCheckin, performCheckin } from './services/checkinService.js';
import { AppError, notFoundError, unauthenticatedError, validationError } from './services/errors.js';
import {
  dispatchPendingNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from './services/notificationService.js';
import { recommendSlots } from './services/recommendationService.js';
import {
  approveReservation,
  cancelReservation,
  createReservation,
  getReservationDetail,
  listApprovalQueue,
  listMyReservations,
  rejectReservation
} from './services/reservationService.js';
import { exportStatsCsv, getStats } from './services/statsService.js';
import {
  createClosure,
  createVenue,
  getVenueDetail,
  getVenueSchedule,
  listVenues,
  previewClosure,
  releaseClosure,
  updateOpenRules,
  updateVenue
} from './services/venueService.js';
import { formatBeijingIso, getNowMs, parseIsoWithTimezone } from './time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATIC_DIR = path.resolve(__dirname, '../../client/dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function extractToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.cvb_session || null;
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(validationError('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(validationError('请求体不是合法的 JSON 格式'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function serveStatic(res, staticDir, reqPath) {
  if (!staticDir || !fs.existsSync(staticDir)) {
    return false;
  }
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let target = path.join(staticDir, safePath === '/' ? 'index.html' : safePath);
  if (!target.startsWith(staticDir)) {
    return false;
  }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(staticDir, 'index.html');
  }
  if (!fs.existsSync(target)) {
    return false;
  }
  const ext = path.extname(target).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(target);
  res.writeHead(200, {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  });
  res.end(content);
  return true;
}

export function createAppHandler(db, options = {}) {
  const staticDir = options.staticDir ?? DEFAULT_STATIC_DIR;
  const silentLog = options.silentLog ?? process.env.SILENT_ACCESS_LOG === '1';

  return async function handleRequest(req, res) {
    const startMs = Date.now();
    const requestId = generateRequestId();
    res.setHeader('X-Request-Id', requestId);
    const nowMs = getNowMs(req);

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();
    const q = Object.fromEntries(parsedUrl.searchParams.entries());

    const logOutcome = (statusCode, actorId = null) => {
      if (silentLog) return;
      const elapsed = Date.now() - startMs;
      if (pathname.startsWith('/api/')) {
        console.log(
          JSON.stringify({
            ts: formatBeijingIso(nowMs),
            requestId,
            method,
            path: pathname,
            status: statusCode,
            actorId,
            durationMs: elapsed
          })
        );
      }
    };

    try {
      if (!pathname.startsWith('/api/')) {
        if (method === 'GET' && serveStatic(res, staticDir, pathname)) {
          logOutcome(200);
          return;
        }
        sendJson(res, 404, { code: 'NOT_FOUND', message: '页面不存在，请先构建前端或检查路径', requestId });
        logOutcome(404);
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          serverTime: formatBeijingIso(nowMs),
          requestId
        });
        logOutcome(200);
        return;
      }

      const isHttps = Boolean(
        (req.socket && req.socket.encrypted) ||
        String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https'
      );

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const forwardedIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        const ip = forwardedIp || req.socket?.remoteAddress || 'local';
        const result = login(db, {
          username: body.username,
          password: body.password,
          ip: String(ip),
          nowMs,
          requestId
        });
        const secureAttr = isHttps ? '; Secure' : '';
        sendJson(
          res,
          200,
          { ...result, requestId },
          {
            'Set-Cookie': `cvb_session=${encodeURIComponent(result.token)}; HttpOnly; Path=/; SameSite=Lax${secureAttr}`
          }
        );
        logOutcome(200, result.user.id);
        return;
      }

      const rawToken = extractToken(req);
      const auth = authenticate(db, rawToken, nowMs);

      if (method === 'POST' && pathname === '/api/auth/logout') {
        logout(db, rawToken, auth ? auth.user : null, nowMs, requestId);
        const secureAttr = isHttps ? '; Secure' : '';
        sendJson(
          res,
          200,
          { loggedOut: true, requestId },
          {
            'Set-Cookie': `cvb_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${secureAttr}`
          }
        );
        logOutcome(200, auth?.user?.id || null);
        return;
      }

      if (!auth) {
        throw unauthenticatedError('请先登录或会话已超时失效');
      }
      const user = auth.user;

      if (method === 'GET' && pathname === '/api/auth/me') {
        sendJson(res, 200, { user, expiresAt: auth.expiresAt, settings: getSettings(db), requestId });
        logOutcome(200, user.id);
        return;
      }

      // --- 场地接口 ---
      if (method === 'GET' && pathname === '/api/venues') {
        const data = listVenues(db, q, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/venues') {
        const body = await readJsonBody(req);
        const venue = createVenue(db, body, user, nowMs, requestId);
        sendJson(res, 201, { venue, requestId });
        logOutcome(201, user.id);
        return;
      }

      let match;
      if ((match = pathname.match(/^\/api\/venues\/(\d+)$/)) && method === 'GET') {
        const venue = getVenueDetail(db, Number(match[1]), user, nowMs);
        sendJson(res, 200, { venue, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/venues\/(\d+)$/)) && method === 'PATCH') {
        const body = await readJsonBody(req);
        const venue = updateVenue(db, Number(match[1]), body, user, nowMs, requestId);
        sendJson(res, 200, { venue, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/venues\/(\d+)\/schedule$/)) && method === 'GET') {
        const data = getVenueSchedule(db, Number(match[1]), q.date, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/venues\/(\d+)\/open-rules$/)) && method === 'PUT') {
        const body = await readJsonBody(req);
        const result = updateOpenRules(db, Number(match[1]), body.rules, user, nowMs, requestId);
        sendJson(res, 200, { ...result, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/venues\/(\d+)\/closures\/preview$/)) && method === 'POST') {
        const body = await readJsonBody(req);
        const preview = previewClosure(db, Number(match[1]), body, user, nowMs);
        sendJson(res, 200, { ...preview, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/venues\/(\d+)\/closures$/)) && method === 'POST') {
        const body = await readJsonBody(req);
        const closure = createClosure(db, Number(match[1]), body, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, 201, { closure, requestId });
        logOutcome(201, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/closures\/(\d+)\/release$/)) && method === 'POST') {
        const closure = releaseClosure(db, Number(match[1]), user, nowMs, requestId);
        sendJson(res, 200, { closure, requestId });
        logOutcome(200, user.id);
        return;
      }

      // --- 推荐与预约接口 ---
      if (method === 'POST' && pathname === '/api/recommendations') {
        const body = await readJsonBody(req);
        const originStartTs = parseIsoWithTimezone(body.startTime);
        const originEndTs = parseIsoWithTimezone(body.endTime);
        if (originStartTs === null || originEndTs === null || originEndTs <= originStartTs) {
          throw validationError('推荐查询起止时间格式无效', 'startTime');
        }
        const recs = recommendSlots(db, {
          originVenueId: Number(body.venueId),
          originStartTs,
          durationMinutes: Math.round((originEndTs - originStartTs) / 60000),
          attendeeCount: Number(body.attendeeCount) || 1,
          requiredEquipment: Array.isArray(body.requiredEquipment) ? body.requiredEquipment : [],
          nowMs
        });
        sendJson(res, 200, { recommendations: recs, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/reservations') {
        const body = await readJsonBody(req);
        const result = createReservation(db, body, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, result.idempotentHit ? 200 : 201, { ...result, requestId });
        logOutcome(result.idempotentHit ? 200 : 201, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/reservations/my') {
        const data = listMyReservations(db, q, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/reservations/approvals') {
        const data = listApprovalQueue(db, q, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/reservations\/(\d+)$/)) && method === 'GET') {
        const reservation = getReservationDetail(db, Number(match[1]), user, nowMs);
        sendJson(res, 200, { reservation, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/reservations\/(\d+)\/approve$/)) && method === 'POST') {
        const body = await readJsonBody(req);
        const reservation = approveReservation(db, Number(match[1]), body, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, 200, { reservation, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/reservations\/(\d+)\/reject$/)) && method === 'POST') {
        const body = await readJsonBody(req);
        const reservation = rejectReservation(db, Number(match[1]), body, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, 200, { reservation, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/reservations\/(\d+)\/cancel$/)) && method === 'POST') {
        const body = await readJsonBody(req);
        const reservation = cancelReservation(db, Number(match[1]), body, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, 200, { reservation, requestId });
        logOutcome(200, user.id);
        return;
      }

      // --- 签到与统计 ---
      if (method === 'GET' && pathname === '/api/checkins/lookup') {
        const data = lookupCheckin(db, q.reservationNo, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/checkins') {
        const body = await readJsonBody(req);
        const data = performCheckin(db, body.reservationNo, user, nowMs, requestId);
        dispatchPendingNotifications(db, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/stats') {
        const data = getStats(db, q, user, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/stats/export') {
        const data = getStats(db, q, user, nowMs);
        const csv = exportStatsCsv(data);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="venue-stats-${data.startDate}-${data.endDate}.csv"`,
          'X-Content-Type-Options': 'nosniff',
          'X-Request-Id': requestId
        });
        res.end(csv);
        logOutcome(200, user.id);
        return;
      }

      // --- 站内通知 ---
      if (method === 'GET' && pathname === '/api/notifications') {
        const data = listNotifications(db, user.id, {
          unreadOnly: q.unreadOnly === 'true' || q.unreadOnly === '1',
          page: q.page,
          pageSize: q.pageSize
        });
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/notifications\/(\d+)\/read$/)) && method === 'POST') {
        const data = markNotificationRead(db, Number(match[1]), user.id, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/notifications/read-all') {
        const data = markAllNotificationsRead(db, user.id, nowMs);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      // --- 系统管理 ---
      if (method === 'GET' && pathname === '/api/admin/users') {
        const data = listUsers(db, q, user);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/users') {
        const body = await readJsonBody(req);
        const created = createUser(db, body, user, nowMs, requestId);
        sendJson(res, 201, { user: created, requestId });
        logOutcome(201, user.id);
        return;
      }

      if ((match = pathname.match(/^\/api\/admin\/users\/(\d+)$/)) && method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = updateUser(db, Number(match[1]), body, user, nowMs, requestId);
        sendJson(res, 200, { user: updated, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/settings') {
        const settings = getAdminSettings(db, user);
        sendJson(res, 200, { settings, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await readJsonBody(req);
        const settings = updateAdminSettings(db, body, user, nowMs, requestId);
        sendJson(res, 200, { settings, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/audit-logs') {
        const data = listAuditLogs(db, q, user);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/task-logs') {
        const data = listTaskLogs(db, q, user);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/notifications/retry') {
        const data = retryFailedNotifications(db, user, nowMs, requestId);
        sendJson(res, 200, { ...data, requestId });
        logOutcome(200, user.id);
        return;
      }

      throw notFoundError('接口路径不存在');
    } catch (err) {
      if (err instanceof AppError) {
        sendJson(res, err.status, {
          code: err.code,
          message: err.message,
          details: err.details,
          requestId
        });
        logOutcome(err.status);
        return;
      }
      console.error(`[ERROR] requestId=${requestId}`, err);
      sendJson(res, 500, {
        code: 'INTERNAL_ERROR',
        message: '服务器内部处理异常，请凭请求 ID 联系管理员排查',
        requestId
      });
      logOutcome(500);
    }
  };
}
