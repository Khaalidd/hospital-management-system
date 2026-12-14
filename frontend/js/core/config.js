/**
 * Central application configuration.
 *
 * `apiBaseUrl` is where every API request goes: the backend in ../backend
 * (Node.js + Express + SQLite), served separately.
 *
 * Where the backend is:
 * - Deployed: put the backend's address in the `hms-api-origin` meta tag of
 *   index.html, for example  <meta name="hms-api-origin" content="https://hms-api.onrender.com">
 * - Left empty (local development): port 3000 of the host the page was opened from.
 */
const host = globalThis.location?.hostname || 'localhost';
const configuredOrigin = globalThis.document
  ?.querySelector('meta[name="hms-api-origin"]')
  ?.getAttribute('content')
  ?.trim()
  .replace(/\/+$/, '');
const API_ORIGIN = configuredOrigin || `http://${host}:3000`;

export const CONFIG = Object.freeze({
  appName: 'Hospital Management System',
  appShortName: 'HMS',

  apiBaseUrl: `${API_ORIGIN}/api/v1`,

  /** Business settings taken from the SRS. */
  tokenTtlMinutes: 60,          // FR-1.1: JWT valid for 60 minutes
  slotMinutes: 30,              // A-2: fixed 30-minute slots
  pageSize: 20,                 // FR-2.3 / 8.1: 20 rows per page
  timeZone: 'Africa/Cairo',     // C-4: shown in the hospital's local time zone
  patientCancelCutoffHours: 2,  // FR-4.5
  recordEditWindowHours: 24,    // FR-5.4
  currency: 'EGP',              // Assumption: the hospital bills in Egyptian pounds

  storagePrefix: 'hms.',         // prefix of the browser storage key that keeps the session token

  /** Lists the backend's test accounts on the login page. Set to false for real use. */
  showSeedAccounts: true,
  seedAccounts: Object.freeze([
    { role: 'admin', email: 'admin@hms.local', password: 'Admin@123' },
    { role: 'receptionist', email: 'reception@hms.local', password: 'Reception@123' },
    { role: 'doctor', email: 'doctor1@hms.local', password: 'Doctor@123' },
    { role: 'patient', email: 'patient1@hms.local', password: 'Patient@123' },
  ]),
});
