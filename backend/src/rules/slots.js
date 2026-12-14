/**
 * Slot generation (FR-3.4): bookable 30-minute slots are derived from a
 * doctor's weekly availability for a date, excluding slots already booked
 * (non-cancelled) and slots in the past.
 */
import { CONFIG } from '../config.js';
import { sql } from '../db/database.js';
import {
  dayOfWeek, zonedToUtc, minutesToTime, timeToMinutes, localDateOf,
} from '../shared/time.js';

export function generateSlots(db, doctorId, dateStr, now = new Date()) {
  const step = CONFIG.slotMinutes;
  const windows = sql(db, `SELECT start_time, end_time FROM doctor_availability
    WHERE doctor_id = ? AND day_of_week = ? ORDER BY start_time, id`).all(doctorId, dayOfWeek(dateStr));

  const slots = [];
  for (const w of windows) {
    const end = timeToMinutes(w.end_time);
    for (let m = timeToMinutes(w.start_time); m + step <= end; m += step) {
      const time = minutesToTime(m);
      const start = zonedToUtc(dateStr, time, CONFIG.timeZone);
      slots.push({
        start_at: start.toISOString(),
        end_at: new Date(start.getTime() + step * 60000).toISOString(),
        time,
        available: start > now,
      });
    }
  }
  if (slots.length) {
    const taken = new Set(sql(db, `SELECT start_at FROM appointments
      WHERE doctor_id = ? AND status <> 'cancelled' AND start_at >= ? AND start_at <= ?`)
      .all(doctorId, slots[0].start_at, slots[slots.length - 1].start_at)
      .map((r) => r.start_at));
    for (const s of slots) if (taken.has(s.start_at)) s.available = false;
  }
  return slots;
}

/** True when start_at matches one of the doctor's generated slots for that day. */
export function isWithinAvailability(db, doctorId, startAt) {
  const dateStr = localDateOf(startAt, CONFIG.timeZone);
  return generateSlots(db, doctorId, dateStr, new Date(0)).some((s) => s.start_at === startAt);
}
