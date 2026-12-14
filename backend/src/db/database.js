/**
 * SQLite access (better-sqlite3).
 *
 * `openDatabase` opens the file, turns on foreign keys and applies schema.sql.
 * The small helpers below (get / insert / update / remove) fill the audit
 * columns (NFR-15) and turn constraint errors into the API's 400 / 409 answers.
 * Everything else uses plain SQL through `sql(db, text)`, which caches the
 * prepared statement.
 */
import Database from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { badRequest, conflict } from '../lib/httpError.js';

const SCHEMA_SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** Child tables first, so they can be dropped in this order. */
export const TABLES = Object.freeze([
  'invoice_items', 'invoices', 'prescription_items', 'medical_records', 'appointments',
  'doctor_availability', 'doctors', 'departments', 'patients', 'users',
]);

/** Columns stored as 0/1 that the API returns as true/false. */
const BOOLEAN_COLUMNS = Object.freeze({ users: ['is_active'] });

/** Messages for UNIQUE violations, keyed by the columns SQLite reports. */
const UNIQUE_MESSAGES = Object.freeze({
  'users.email': ['This email is already registered'],
  'patients.mrn': ['MRN already exists'],
  'patients.user_id': ['This user already has a patient profile'],
  'departments.name': ['A department with this name already exists'],
  'doctors.user_id': ['This user already has a doctor profile'],
  'appointments.doctor_id, appointments.start_at': ['This slot is no longer available', 'slot_taken'],
  'medical_records.appointment_id': ['This appointment already has a medical record'],
  'invoices.appointment_id': ['This appointment already has an invoice'],
});

export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  return db;
}

/** Drops every table and creates them again, empty. */
export function recreateSchema(db) {
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      for (const table of TABLES) db.exec(`DROP TABLE IF EXISTS ${table}`);
      db.exec('DELETE FROM sqlite_sequence');
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
  db.exec(SCHEMA_SQL);
  statementCache.delete(db);
}

export function isEmpty(db) {
  return sql(db, 'SELECT COUNT(*) AS n FROM users').get().n === 0;
}

const statementCache = new WeakMap();

/** Prepared statement for `text`, prepared once per database. */
export function sql(db, text) {
  let cache = statementCache.get(db);
  if (!cache) {
    cache = new Map();
    statementCache.set(db, cache);
  }
  let stmt = cache.get(text);
  if (!stmt) {
    stmt = db.prepare(text);
    cache.set(text, stmt);
  }
  return stmt;
}

/** Converts a row from SQLite types to API types (0/1 -> boolean). */
export function fromRow(table, row) {
  if (!row) return null;
  for (const col of BOOLEAN_COLUMNS[table] || []) {
    if (col in row) row[col] = Boolean(row[col]);
  }
  return row;
}

function toDb(value) {
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value === undefined ? null : value;
}

/** Turns SQLite constraint errors into API errors; anything else is re-thrown. */
export function translateConstraintError(err) {
  if (!err || typeof err.code !== 'string' || !err.code.startsWith('SQLITE_CONSTRAINT')) return err;
  if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
    const cols = String(err.message).replace(/^UNIQUE constraint failed:\s*/, '');
    const [message, code] = UNIQUE_MESSAGES[cols] || ['This record already exists'];
    return conflict(message, code || 'unique_violation');
  }
  if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return badRequest('Invalid reference to a related record');
  return badRequest(`Invalid data: ${err.message}`);
}

function run(stmt, params) {
  try {
    return stmt.run(params);
  } catch (err) {
    throw translateConstraintError(err);
  }
}

export function get(db, table, id) {
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  return fromRow(table, sql(db, `SELECT * FROM ${table} WHERE id = ?`).get(n));
}

/**
 * Inserts a row and returns it as stored. `created_by` comes from the values
 * when given, otherwise from the acting user.
 */
export function insert(db, table, values, actorId = null) {
  const now = new Date().toISOString();
  const row = {
    ...values,
    created_at: values.created_at ?? now,
    updated_at: values.updated_at ?? now,
    created_by: values.created_by ?? actorId,
    updated_by: actorId,
  };
  const cols = Object.keys(row);
  const stmt = sql(db, `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => `@${c}`).join(', ')})`);
  const params = Object.fromEntries(cols.map((c) => [c, toDb(row[c])]));
  const info = run(stmt, params);
  return get(db, table, info.lastInsertRowid);
}

/** Updates the given columns of one row and returns the row as stored. */
export function update(db, table, id, patch, actorId = null) {
  if (!get(db, table, id)) throw badRequest(`${table} #${id} does not exist`);
  const row = { ...patch, updated_at: new Date().toISOString(), updated_by: actorId };
  delete row.id;
  const cols = Object.keys(row);
  const stmt = sql(db, `UPDATE ${table} SET ${cols.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`);
  const params = Object.fromEntries(cols.map((c) => [c, toDb(row[c])]));
  run(stmt, { ...params, id: Number(id) });
  return get(db, table, id);
}

/** Deletes one row; child rows declared ON DELETE CASCADE go with it. */
export function remove(db, table, id) {
  return run(sql(db, `DELETE FROM ${table} WHERE id = ?`), [Number(id)]).changes > 0;
}
