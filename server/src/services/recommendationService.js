/**
 * 【模块职责】冲突时未来7天可用时段智能推荐算法（仅推荐不预占）
 * 【对应需求编号】FR12, 第8.3节, TC10
 * 【负责成员】张林杰
 */
import { getSettings } from '../db.js';
import {
  addBeijingDays,
  beijingDateMinuteToMs,
  formatBeijingIso,
  getBeijingDateStr
} from '../time.js';
import { reconcileExpiredStatuses } from './reconcileService.js';
import { getEffectiveOpenSegments } from './venueService.js';

export function recommendSlots(db, {
  originVenueId,
  originStartTs,
  durationMinutes,
  attendeeCount,
  requiredEquipment = [],
  nowMs = Date.now()
}) {
  const settings = getSettings(db);
  reconcileExpiredStatuses(db, nowMs);

  const minStartTs = nowMs + settings.min_advance_hours * 3600000;
  const maxAdvanceEndTs = nowMs + settings.max_advance_days * 24 * 3600000;

  const baseDate = getBeijingDateStr(nowMs);
  const seventhDayEndDate = addBeijingDays(baseDate, 7);
  const seventhDayEndTs = beijingDateMinuteToMs(seventhDayEndDate, 1440);
  const searchUpperTs = Math.min(maxAdvanceEndTs, seventhDayEndTs);

  const reqEq = Array.isArray(requiredEquipment) ? requiredEquipment : [];
  const candidateVenues = db.prepare(`
    SELECT id, code, name, location, capacity, equipment_json
    FROM venues
    WHERE is_enabled = 1 AND capacity >= ?
    ORDER BY code ASC
  `).all(attendeeCount).filter((v) => {
    const eq = JSON.parse(v.equipment_json || '[]');
    return reqEq.every((item) => eq.includes(item));
  });

  if (candidateVenues.length === 0) {
    return [];
  }

  const occRows = db.prepare(`
    SELECT venue_id, start_ts, end_ts
    FROM occupancies
    WHERE start_ts < ? AND end_ts > ?
  `).all(searchUpperTs, minStartTs);

  const occByVenue = new Map();
  for (const o of occRows) {
    if (!occByVenue.has(o.venue_id)) occByVenue.set(o.venue_id, []);
    occByVenue.get(o.venue_id).push(o);
  }

  const durationMs = durationMinutes * 60000;
  const candidates = [];

  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const dateStr = addBeijingDays(baseDate, dayOffset);
    for (const v of candidateVenues) {
      const segs = getEffectiveOpenSegments(db, v.id, dateStr);
      const venueOccs = occByVenue.get(v.id) || [];
      for (const seg of segs) {
        if (seg.endMinute - seg.startMinute < durationMinutes) continue;
        for (let m = seg.startMinute; m + durationMinutes <= seg.endMinute; m += 30) {
          const candStart = beijingDateMinuteToMs(dateStr, m);
          const candEnd = candStart + durationMs;
          if (candStart < minStartTs || candEnd > searchUpperTs) continue;
          const deadline = Math.min(
            nowMs + settings.pending_ttl_hours * 3600000,
            candStart - settings.cancel_cutoff_hours * 3600000
          );
          if (deadline <= nowMs) continue;

          const overlaps = venueOccs.some((o) => o.start_ts < candEnd && candStart < o.end_ts);
          if (!overlaps) {
            candidates.push({
              venueId: v.id,
              venueCode: v.code,
              venueName: v.name,
              location: v.location,
              capacity: v.capacity,
              startTs: candStart,
              endTs: candEnd,
              startTime: formatBeijingIso(candStart),
              endTime: formatBeijingIso(candEnd),
              sameVenue: v.id === Number(originVenueId),
              timeDiffMs: Math.abs(candStart - originStartTs)
            });
          }
        }
      }
    }
  }

  candidates.sort((a, b) => {
    if (a.sameVenue !== b.sameVenue) return a.sameVenue ? -1 : 1;
    if (a.timeDiffMs !== b.timeDiffMs) return a.timeDiffMs - b.timeDiffMs;
    if (a.startTs !== b.startTs) return a.startTs - b.startTs;
    return a.venueCode.localeCompare(b.venueCode);
  });

  return candidates.slice(0, 3).map((c) => ({
    venueId: c.venueId,
    venueCode: c.venueCode,
    venueName: c.venueName,
    location: c.location,
    capacity: c.capacity,
    startTime: c.startTime,
    endTime: c.endTime,
    sameVenue: c.sameVenue,
    timeOffsetMinutes: Math.round(c.timeDiffMs / 60000)
  }));
}
