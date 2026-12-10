/**
 * 【模块职责】前端API请求封装、会话超时自动跳转、状态名称与时间格式化公共工具
 * 【对应需求编号】第8.2节, NFR06
 * 【负责成员】赖志鹏
 */
let onUnauthenticated = null;

export function setUnauthenticatedHandler(fn) {
  onUnauthenticated = fn;
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, skipAuthRedirect = false } = options;
  const reqHeaders = { ...headers };
  let reqBody = undefined;

  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  }

  const res = await fetch(path, {
    method,
    headers: reqHeaders,
    body: reqBody,
    credentials: 'include'
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text || '响应解析失败' };
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuthRedirect && onUnauthenticated) {
      onUnauthenticated();
    }
    const err = new Error(data.message || `请求失败 (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    err.details = data.details || null;
    err.requestId = data.requestId;
    throw err;
  }

  return data;
}

export const STATUS_META = {
  PENDING: { label: '待审批', cls: 'badge-amber' },
  APPROVED: { label: '已批准', cls: 'badge-blue' },
  CHECKED_IN: { label: '已签到', cls: 'badge-teal' },
  COMPLETED: { label: '已完成', cls: 'badge-green' },
  NO_SHOW: { label: '未到场', cls: 'badge-red' },
  REJECTED: { label: '已驳回', cls: 'badge-rose' },
  CANCELLED: { label: '已取消', cls: 'badge-gray' },
  EXPIRED: { label: '已失效', cls: 'badge-slate' }
};

export const ROLE_LABELS = {
  APPLICANT: '申请人',
  VENUE_ADMIN: '场地管理员',
  SYS_ADMIN: '系统管理员'
};

export function formatEndHm(startIso, endIso) {
  if (!endIso) return '';
  if (startIso && endIso.slice(0, 10) !== startIso.slice(0, 10) && endIso.slice(11, 16) === '00:00') {
    return '24:00';
  }
  return endIso.slice(11, 16);
}

export function formatTimeRange(startIso, endIso) {
  if (!startIso || !endIso) return '';
  const date = startIso.slice(0, 10);
  const s = startIso.slice(11, 16);
  const e = formatEndHm(startIso, endIso);
  return `${date} ${s}~${e}`;
}

export function formatIsoLocal(iso) {
  if (!iso) return '-';
  return iso.slice(0, 19).replace('T', ' ');
}

export function todayBeijingDate() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

export function addDaysDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) + days * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}
