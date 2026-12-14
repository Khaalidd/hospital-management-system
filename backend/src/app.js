/**
 * Express application: the REST API of SRS 8.2 under /api/v1.
 *
 * Request pipeline (mirrors the architecture diagram in SRS 3):
 *   route match -> auth guard (JWT + role) -> handler (business rules) -> SQLite
 * Every write runs in one database transaction, so a failed request leaves no
 * partial changes.
 */
import express from 'express';
import cors from 'cors';
import { CONFIG } from './config.js';
import { userForToken } from './lib/security.js';
import { sessionUser } from './lib/serializers.js';
import { HttpError, notFound, unauthorized, forbidden } from './lib/httpError.js';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { patientRoutes } from './routes/patients.js';
import { departmentRoutes } from './routes/departments.js';
import { doctorRoutes } from './routes/doctors.js';
import { appointmentRoutes } from './routes/appointments.js';
import { recordRoutes } from './routes/records.js';
import { invoiceRoutes } from './routes/invoices.js';
import { dashboardRoutes } from './routes/dashboard.js';

export const API_PREFIX = '/api/v1';

/**
 * Each route: { method, path, auth, handler }.
 * auth: 'public' (no token), 'optional' (token used when present), 'any' (any signed-in user)
 * or a list of roles. A handler gets { db, user, params, query, body, token, now } and
 * returns { status, data }.
 */
const ROUTES = [
  ...authRoutes, ...userRoutes, ...patientRoutes, ...departmentRoutes, ...doctorRoutes,
  ...appointmentRoutes, ...recordRoutes, ...invoiceRoutes, ...dashboardRoutes,
];

function bearerToken(req) {
  const header = req.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

function sendError(res, err) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ detail: err.detail, code: err.code, fields: err.fields });
    return;
  }
  console.error('[api] Unexpected error', err);
  res.status(500).json({ detail: 'Internal server error' });
}

/**
 * @param {object} options
 * @param {import('better-sqlite3').Database} options.db
 * @param {boolean} [options.testClock] lets automated tests set the request time with an
 *   X-Test-Now header (for the 2-hour and 24-hour rules). Never enable it in normal use.
 */
export function createApp({ db, testClock = false }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: CONFIG.corsOrigin.includes('*') ? true : CONFIG.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => {
    res.json({ name: 'Hospital Management System API', api: API_PREFIX });
  });
  app.get(`${API_PREFIX}/health`, (req, res) => res.json({ status: 'ok' }));

  for (const route of ROUTES) {
    app[route.method.toLowerCase()](`${API_PREFIX}${route.path}`, (req, res) => {
      try {
        const testNow = testClock ? req.get('X-Test-Now') : null;
        const now = testNow ? new Date(testNow) : new Date();
        const token = bearerToken(req);
        const account = userForToken(db, token);
        const user = account ? sessionUser(db, account) : null;
        if (route.auth !== 'public' && route.auth !== 'optional' && !user) {
          throw unauthorized(token ? 'Your session has expired. Please log in again.' : 'Not authenticated');
        }
        if (Array.isArray(route.auth) && !route.auth.includes(user.role)) throw forbidden();

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
        const ctx = {
          db, user, params: req.params, query: req.query || {}, body, token, now,
        };
        const run = () => route.handler(ctx);
        const result = route.method === 'GET' ? run() : db.transaction(run)();
        if (result.status === 204) res.status(204).end();
        else res.status(result.status).json(result.data);
      } catch (err) {
        sendError(res, err);
      }
    });
  }

  app.use((req, res) => sendError(res, notFound(`No endpoint for ${req.method} ${req.path}`)));
  // Malformed JSON bodies and other errors raised before a handler runs.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err?.type === 'entity.parse.failed') {
      sendError(res, new HttpError(400, 'The request body is not valid JSON'));
      return;
    }
    if (err?.status && err.status < 500) {
      sendError(res, new HttpError(err.status, err.message || 'Bad request'));
      return;
    }
    sendError(res, err);
  });
  return app;
}
