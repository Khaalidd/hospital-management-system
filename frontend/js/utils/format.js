/** Display formatting in the hospital's time zone and currency (C-4). */
import { CONFIG } from '../core/config.js';

const tz = CONFIG.timeZone;

const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const weekdayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' });
const plainDateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
const plainLongFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
});
const moneyFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const valid = (v) => v != null && v !== '' && !Number.isNaN(new Date(v).getTime());

/** Instant -> '13 Dec 2026' */
export const formatDate = (iso) => (valid(iso) ? dateFmt.format(new Date(iso)) : '');

/** Instant -> '09:30' */
export const formatTime = (iso) => (valid(iso) ? timeFmt.format(new Date(iso)) : '');

/** Instant -> 'Sun 13 Dec 2026, 09:30' */
export const formatDateTime = (iso) => (valid(iso)
  ? `${weekdayFmt.format(new Date(iso))} ${dateFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}`
  : '');

/** Calendar date 'YYYY-MM-DD' -> '13 Dec 2026' (no time-zone shift). */
export const formatPlainDate = (dateStr) => (dateStr ? plainDateFmt.format(new Date(`${dateStr}T00:00:00Z`)) : '');

/** Calendar date 'YYYY-MM-DD' -> 'Sunday, 13 December 2026' */
export const formatLongDate = (dateStr) => (dateStr ? plainLongFmt.format(new Date(`${dateStr}T00:00:00Z`)) : '');

export const formatMoney = (amount) => `${CONFIG.currency} ${moneyFmt.format(Number(amount) || 0)}`;

export const doctorName = (name) => (name ? `Dr. ${name}` : '');

/** Age in whole years from a 'YYYY-MM-DD' birth date. */
export function ageFrom(dob, today = new Date()) {
  if (!dob) return '';
  const [y, m, d] = dob.split('-').map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return age;
}
