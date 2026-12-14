/**
 * Backend configuration. Every value can be overridden with an environment
 * variable, for example:  PORT=4000 JWT_SECRET=... npm start
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const backendRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const env = process.env;

export const CONFIG = Object.freeze({
  port: Number(env.PORT || 3000),
  /** SQLite database file. Created (and seeded with test data) on first start. */
  dbFile: env.DB_FILE || resolve(backendRoot, 'data', 'hms.sqlite'),
  /**
   * Origins allowed to call the API from a browser, comma-separated in CORS_ORIGIN,
   * e.g. https://hms-frontend.onrender.com. '*' allows any (fine for local development).
   */
  corsOrigin: (env.CORS_ORIGIN || '*').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),

  /** Signs the JWT access tokens (C-2). Set your own secret outside development. */
  jwtSecret: env.JWT_SECRET || 'hms-development-secret-change-me',
  isProduction: env.NODE_ENV === 'production',
  bcryptRounds: Number(env.BCRYPT_ROUNDS || 10), // NFR-3

  /** Business settings taken from the SRS (same values as frontend/js/core/config.js). */
  tokenTtlMinutes: 60,          // FR-1.1: JWT valid for 60 minutes
  slotMinutes: 30,              // A-2: fixed 30-minute slots
  pageSize: 20,                 // FR-2.3 / 8.1: 20 rows per page
  timeZone: 'Africa/Cairo',     // C-4: the hospital's local time zone
  patientCancelCutoffHours: 2,  // FR-4.5
  recordEditWindowHours: 24,    // FR-5.4
});
