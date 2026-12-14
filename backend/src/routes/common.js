/** Small helpers shared by the route handlers. */
import { get } from '../db/database.js';
import { notFound } from '../lib/httpError.js';

export const ok = (data, status = 200) => ({ status, data });
export const created = (data) => ({ status: 201, data });
export const noContent = () => ({ status: 204, data: null });

/** Trims strings; turns empty strings into null. */
export function clean(value) {
  if (typeof value !== 'string') return value ?? null;
  const t = value.trim();
  return t === '' ? null : t;
}

/** Picks only allowed keys from a request body, cleaning each value. */
export function pickFields(body, keys) {
  const out = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = clean(body[key]);
  }
  return out;
}

/** Loads a row or throws 404. */
export function mustGet(db, table, id, label) {
  const row = get(db, table, id);
  if (!row) throw notFound(`${label} not found`);
  return row;
}

/** Pattern for a case-insensitive "contains" search with LIKE ... ESCAPE '\'. */
export function likePattern(text) {
  return `%${String(text).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export const toMoney = (n) => Math.round(Number(n) * 100) / 100;
