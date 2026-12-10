/**
 * 【模块职责】按场地与日期统计预约状态、按区间裁剪及停用差集计算占用率与CSV导出
 * 【对应需求编号】FR10, 第10.2节, TC12
 * 【负责成员】张林杰
 */
import {
  addBeijingDays,
  beijingDateToRangeMs,
  getBeijingDateStr,
  isValidDateStr
} from '../time.js';
import { forbiddenError, validationError } from './errors.js';
import { reconcileExpiredStatuses } from './reconcileService.js';
import { canManageVenue, getEffectiveOpenSegments, hasRole } from './venueService.js';

function subtractIntervals(baseIntervals, subtractList) {
  let current = baseIntervals.map((iv) => [iv[0], iv[1]]);
  for (const [subStart, subEnd] of subtractList) {
    const next = [];
    for (const [a, b] of current) {
      if (subEnd <= a || subStart >= b) {
        next.push([a, b]);
      } else {
        if (subStart > a) next.push([a, subStart]);
        if (subEnd < b) next.push([subEnd, b]);
      }
    }
    current = next;
  }
  return current;
}

function sumIntervalMinutes(intervals) {
  let ms = 0;
  for (const [a, b] of intervals) {
    if (b > a) ms += b - a;
  }
  return Math.round(ms / 60000);
}

function emptyStatusCounts() {
  return {
    PENDING: 0,
    APPROVED: 0,
    CHECKED_IN: 0,
    COMPLETED: 0,
    NO_SHOW: 0,
    REJECTED: 0,
    CANCELLED: 0,
    EXPIRED: 0
  };
}

export function getStats(db, filters = {}, user, nowMs = Date.now()) {
  if (!hasRole(user, 'VENUE_ADMIN')) {
    throw forbiddenError('仅场地管理员可查看统计报表');
  }
  const today = getBeijingDateStr(nowMs);
  const startDate = filters.startDate ? String(filters.startDate).trim() : today;
  const endDate = filters.endDate ? String(filters.endDate).trim() : today;

  if (!isValidDateStr(startDate)) throw validationError('开始日期格式必须为 YYYY-MM-DD', 'startDate');
  if (!isValidDateStr(endDate)) throw validationError('结束日期格式必须为 YYYY-MM-DD', 'endDate');
  if (endDate < startDate) throw validationError('结束日期不能早于开始日期', 'endDate');

  let targetVenueIds = [...(user.managedVenueIds || [])];
  if (filters.venueId !== undefined && filters.venueId !== '' && filters.venueId !== null) {
    const vid = Number(filters.venueId);
    if (!canManageVenue(user, vid)) {
      throw forbiddenError('无权限查看非所管场地统计');
    }
    targetVenueIds = [vid];
  }

  reconcileExpiredStatuses(db, nowMs);

  if (targetVenueIds.length === 0) {
    return {
      startDate,
      endDate,
      venues: [],
      summary: {
        totalCount: 0,
        completedCount: 0,
        noShowCount: 0,
        statusCounts: emptyStatusCounts(),
        occupiedMinutes: 0,
        openEffectiveMinutes: 0,
        occupancyRate: null,
        occupancyRateDisplay: '不适用'
      }
    };
  }

  const rangeStartMs = beijingDateToRangeMs(startDate)[0];
  const rangeEndMs = beijingDateToRangeMs(endDate)[1];

  const dates = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    dates.push(cursor);
    cursor = addBeijingDays(cursor, 1);
  }

  const placeholders = targetVenueIds.map(() => '?').join(',');
  const venueRows = db.prepare(`
    SELECT id, code, name, location FROM venues WHERE id IN (${placeholders}) ORDER BY code ASC
  `).all(...targetVenueIds);

  const countRows = db.prepare(`
    SELECT venue_id, status, COUNT(*) AS cnt
    FROM reservations
    WHERE venue_id IN (${placeholders}) AND start_ts >= ? AND start_ts < ?
    GROUP BY venue_id, status
  `).all(...targetVenueIds, rangeStartMs, rangeEndMs);

  const occupiedRows = db.prepare(`
    SELECT venue_id, start_ts, end_ts
    FROM reservations
    WHERE venue_id IN (${placeholders})
      AND status IN ('APPROVED', 'CHECKED_IN', 'COMPLETED')
      AND start_ts < ? AND end_ts > ?
  `).all(...targetVenueIds, rangeEndMs, rangeStartMs);

  const closureRows = db.prepare(`
    SELECT venue_id, start_ts, end_ts
    FROM closures
    WHERE venue_id IN (${placeholders})
      AND status = 'ACTIVE'
      AND start_ts < ? AND end_ts > ?
  `).all(...targetVenueIds, rangeEndMs, rangeStartMs);

  const summaryCounts = emptyStatusCounts();
  let summaryOccupiedMin = 0;
  let summaryOpenEffMin = 0;

  const venueResults = venueRows.map((v) => {
    const statusCounts = emptyStatusCounts();
    let totalCount = 0;
    for (const cr of countRows) {
      if (cr.venue_id === v.id) {
        statusCounts[cr.status] = cr.cnt;
        totalCount += cr.cnt;
        summaryCounts[cr.status] += cr.cnt;
      }
    }

    let occupiedMinutes = 0;
    for (const orow of occupiedRows) {
      if (orow.venue_id === v.id) {
        const s = Math.max(orow.start_ts, rangeStartMs);
        const e = Math.min(orow.end_ts, rangeEndMs);
        if (e > s) occupiedMinutes += Math.round((e - s) / 60000);
      }
    }

    const vClosures = closureRows
      .filter((c) => c.venue_id === v.id)
      .map((c) => [Math.max(c.start_ts, rangeStartMs), Math.min(c.end_ts, rangeEndMs)]);

    const openIntervals = [];
    for (const d of dates) {
      const segs = getEffectiveOpenSegments(db, v.id, d);
      for (const s of segs) {
        openIntervals.push([s.startTs, s.endTs]);
      }
    }

    const effectiveIntervals = subtractIntervals(openIntervals, vClosures);
    const openEffectiveMinutes = sumIntervalMinutes(effectiveIntervals);

    summaryOccupiedMin += occupiedMinutes;
    summaryOpenEffMin += openEffectiveMinutes;

    const rate = openEffectiveMinutes === 0
      ? null
      : Number(((occupiedMinutes / openEffectiveMinutes) * 100).toFixed(2));

    return {
      venueId: v.id,
      venueCode: v.code,
      venueName: v.name,
      location: v.location,
      totalCount,
      completedCount: statusCounts.COMPLETED,
      noShowCount: statusCounts.NO_SHOW,
      statusCounts,
      occupiedMinutes,
      openEffectiveMinutes,
      occupancyRate: rate,
      occupancyRateDisplay: rate === null ? '不适用' : `${rate}%`
    };
  });

  const summaryRate = summaryOpenEffMin === 0
    ? null
    : Number(((summaryOccupiedMin / summaryOpenEffMin) * 100).toFixed(2));
  const summaryTotal = Object.values(summaryCounts).reduce((a, b) => a + b, 0);

  return {
    startDate,
    endDate,
    venues: venueResults,
    summary: {
      totalCount: summaryTotal,
      completedCount: summaryCounts.COMPLETED,
      noShowCount: summaryCounts.NO_SHOW,
      statusCounts: summaryCounts,
      occupiedMinutes: summaryOccupiedMin,
      openEffectiveMinutes: summaryOpenEffMin,
      occupancyRate: summaryRate,
      occupancyRateDisplay: summaryRate === null ? '不适用' : `${summaryRate}%`
    }
  };
}

function escapeCsv(val) {
  const str = String(val ?? '');
  if (/[,"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportStatsCsv(stats) {
  const headers = [
    '场地编号',
    '场地名称',
    '位置',
    '预约总数',
    '待审批',
    '已批准',
    '已签到',
    '已完成',
    '未到场',
    '已驳回',
    '已取消',
    '已失效',
    '有效占用时长(分钟)',
    '有效可开放时长(分钟)',
    '预约占用率'
  ];

  const lines = [headers.map(escapeCsv).join(',')];
  for (const v of stats.venues) {
    lines.push([
      v.venueCode,
      v.venueName,
      v.location,
      v.totalCount,
      v.statusCounts.PENDING,
      v.statusCounts.APPROVED,
      v.statusCounts.CHECKED_IN,
      v.statusCounts.COMPLETED,
      v.statusCounts.NO_SHOW,
      v.statusCounts.REJECTED,
      v.statusCounts.CANCELLED,
      v.statusCounts.EXPIRED,
      v.occupiedMinutes,
      v.openEffectiveMinutes,
      v.occupancyRateDisplay
    ].map(escapeCsv).join(','));
  }
  const s = stats.summary;
  lines.push([
    '合计',
    `统计区间 ${stats.startDate} ~ ${stats.endDate}`,
    '-',
    s.totalCount,
    s.statusCounts.PENDING || 0,
    s.statusCounts.APPROVED || 0,
    s.statusCounts.CHECKED_IN || 0,
    s.statusCounts.COMPLETED || 0,
    s.statusCounts.NO_SHOW || 0,
    s.statusCounts.REJECTED || 0,
    s.statusCounts.CANCELLED || 0,
    s.statusCounts.EXPIRED || 0,
    s.occupiedMinutes,
    s.openEffectiveMinutes,
    s.occupancyRateDisplay
  ].map(escapeCsv).join(','));

  return '\uFEFF' + lines.join('\r\n');
}
