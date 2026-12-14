// Shared rule: same code as frontend/js/utils/time.js. Change both together.
/**
 * Time-zone helpers. Instants are stored in UTC (ISO strings); dates and times
 * are entered and shown in the hospital's zone (C-4). Works with any IANA zone,
 * including daylight-saving changes, using only the built-in Intl API.
 */

const formatterCache = new Map();

function partsFormatter(timeZone) {
  if (!formatterCache.has(timeZone)) {
    formatterCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  return formatterCache.get(timeZone);
}

/** Wall-clock parts of an instant in a zone. */
export function zonedParts(date, timeZone) {
  const out = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year, month: out.month, day: out.day,
    hour: out.hour === 24 ? 0 : out.hour, minute: out.minute, second: out.second,
  };
}

/** Offset of the zone from UTC at an instant, in minutes. */
export function zoneOffsetMinutes(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' + 'HH:MM' in the zone -> Date (UTC instant). */
export function zonedToUtc(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = zoneOffsetMinutes(new Date(guess), timeZone);
  let t = guess - first * 60000;
  const second = zoneOffsetMinutes(new Date(t), timeZone);
  if (second !== first) t = guess - second * 60000;
  return new Date(t);
}

/** Local calendar date ('YYYY-MM-DD') of an instant in the zone. */
export function localDateOf(value, timeZone) {
  const p = zonedParts(new Date(value), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Local time ('HH:MM') of an instant in the zone. */
export function localTimeOf(value, timeZone) {
  const p = zonedParts(new Date(value), timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Today's date in the zone. */
export function todayIn(timeZone, now = new Date()) {
  return localDateOf(now, timeZone);
}

/** Day of week of a calendar date, 0 = Sunday (matches doctor_availability.day_of_week). */
export function dayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Calendar date arithmetic on 'YYYY-MM-DD'. */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 'HH:MM' -> minutes since midnight. */
export function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

/** minutes since midnight -> 'HH:MM'. */
export function minutesToTime(total) {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [y, m, d] = value.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function isValidTimeString(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
}
