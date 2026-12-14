/**
 * Test helpers: start the real API (Express + SQLite) in this process on a
 * free port, with an in-memory database, and call it over HTTP.
 */
import { after } from 'node:test';
import { todayIn, addDays, dayOfWeek, zonedToUtc } from '../src/shared/time.js';

process.env.BCRYPT_ROUNDS ??= '4'; // fast hashing for tests only

const { CONFIG } = await import('../src/config.js');
const { openDatabase, recreateSchema } = await import('../src/db/database.js');
const { seedDatabase } = await import('../src/db/seed.js');
const { createApp, API_PREFIX } = await import('../src/app.js');

const db = openDatabase(':memory:');
const server = createApp({ db, testClock: true }).listen(0);
await new Promise((resolve) => { server.once('listening', resolve); });
const baseUrl = `http://127.0.0.1:${server.address().port}${API_PREFIX}`;
after(() => new Promise((resolve) => { server.close(resolve); }));

/** Deletes all data and loads the test data again. */
export function resetData() {
  recreateSchema(db);
  seedDatabase(db);
}

/**
 * Sends one request. `now` overrides the server clock for that request (tests only).
 * @returns {Promise<{status: number, data: any}>}
 */
export async function api(method, path, { token, body, query, now } = {}) {
  const qs = new URLSearchParams(query || {}).toString();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (now) headers['X-Test-Now'] = now.toISOString();
  const res = await fetch(`${baseUrl}${path}${qs ? `?${qs}` : ''}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

export async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.data.detail}`);
  return res.data.access_token;
}

export const accounts = {
  admin: ['admin@hms.local', 'Admin@123'],
  reception: ['reception@hms.local', 'Reception@123'],
  doctor1: ['doctor1@hms.local', 'Doctor@123'],
  doctor2: ['doctor2@hms.local', 'Doctor@123'],
  patient1: ['patient1@hms.local', 'Patient@123'],
  patient2: ['patient2@hms.local', 'Patient@123'],
};

/** The next date (after today) that falls on the given weekday (0 = Sunday). */
export function nextWeekday(weekday) {
  let d = addDays(todayIn(CONFIG.timeZone), 1);
  while (dayOfWeek(d) !== weekday) d = addDays(d, 1);
  return d;
}

export const slotIso = (date, time) => zonedToUtc(date, time, CONFIG.timeZone).toISOString();

/** First free slot of a doctor on the next given weekday (avoids clashing with seed data). */
export async function freeSlot(token, doctorId, weekday, offset = 0) {
  const date = nextWeekday(weekday);
  const res = await api('GET', `/doctors/${doctorId}/slots`, { token, query: { date } });
  const slot = res.data.slots[offset];
  if (!slot) throw new Error(`No free slot for doctor ${doctorId} on ${date}`);
  return slot.start_at;
}
