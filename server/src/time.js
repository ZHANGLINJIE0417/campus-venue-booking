export const BJ_OFFSET_MS = 8 * 3600 * 1000;

let testClockOverrideMs = null;

export function setTestNowMs(ms) {
  testClockOverrideMs = ms;
}

export function getNowMs(req = null) {
  if (process.env.ENABLE_TEST_CLOCK === '1') {
    if (req && req.headers && req.headers['x-test-now'] !== undefined) {
      const headerVal = String(req.headers['x-test-now']).trim();
      if (/^\d+$/.test(headerVal)) {
        return Number(headerVal);
      }
      const parsed = Date.parse(headerVal);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
    if (testClockOverrideMs !== null) {
      return testClockOverrideMs;
    }
  }
  return Date.now();
}

export function parseIsoWithTimezone(str) {
  if (typeof str !== 'string') {
    return null;
  }
  const trimmed = str.trim();
  const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(trimmed)) {
    return null;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    return null;
  }
  return ms;
}

export function formatBeijingIso(ms) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) {
    return null;
  }
  const d = new Date(Number(ms) + BJ_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const sec = String(d.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}:${sec}+08:00`;
}

export function getBeijingDateStr(ms) {
  const d = new Date(Number(ms) + BJ_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getBeijingDayOfWeek(ms) {
  const d = new Date(Number(ms) + BJ_OFFSET_MS);
  const dow = d.getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function getBeijingMinutesOfDay(ms) {
  const d = new Date(Number(ms) + BJ_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function isValidDateStr(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

export function beijingDateToRangeMs(dateStr) {
  if (!isValidDateStr(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const startMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - BJ_OFFSET_MS;
  return [startMs, startMs + 24 * 3600 * 1000];
}

export function beijingDateMinuteToMs(dateStr, minute) {
  const range = beijingDateToRangeMs(dateStr);
  if (!range) return null;
  return range[0] + minute * 60000;
}

export function addBeijingDays(dateStr, days) {
  const range = beijingDateToRangeMs(dateStr);
  if (!range) return null;
  return getBeijingDateStr(range[0] + days * 24 * 3600 * 1000);
}

export function isAligned30Min(ms) {
  const d = new Date(Number(ms) + BJ_OFFSET_MS);
  return (
    d.getUTCMilliseconds() === 0 &&
    d.getUTCSeconds() === 0 &&
    (d.getUTCMinutes() === 0 || d.getUTCMinutes() === 30)
  );
}

export function minuteToHHmm(minute) {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
