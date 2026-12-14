/**
 * The single gateway between the application and its data.
 *
 * UI modules never touch the backend directly. They call services, services
 * call this client, and the client sends the request to the backend API at
 * CONFIG.apiBaseUrl using fetch with a Bearer token.
 */
import { CONFIG } from '../../core/config.js';
import { session } from '../../core/state.js';

export class ApiError extends Error {
  constructor(status, detail, code = null, fields = null) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = code;
    this.fields = fields;
  }
}

let unauthorizedHandler = null;

/** Called by the app shell so an expired session leads back to the login page. */
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

function cleanQuery(query = {}) {
  const out = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') out[key] = String(value);
  }
  return out;
}

/** Turns FastAPI's 422 validation list into { field: message }. */
function fieldsFromDetail(detail) {
  if (!Array.isArray(detail)) return null;
  const fields = {};
  for (const item of detail) {
    const name = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
    if (name) fields[name] = item.msg;
  }
  return fields;
}

async function httpTransport({ method, path, query, body, token }) {
  const qs = new URLSearchParams(query).toString();
  const url = `${CONFIG.apiBaseUrl}${path}${qs ? `?${qs}` : ''}`;
  const headers = { Accept: 'application/json' };
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return { status: 204, data: null };
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = res.ok ? null : { detail: res.statusText || 'Request failed' };
  }
  if (!res.ok && data && Array.isArray(data.detail)) {
    data = { detail: data.detail[0]?.msg || 'Invalid input', fields: fieldsFromDetail(data.detail) };
  }
  return { status: res.status === 422 ? 400 : res.status, data };
}

export async function request(method, path, { query, body } = {}) {
  const token = session.getToken();
  let res;
  try {
    res = await httpTransport({ method, path, query: cleanQuery(query), body, token });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (res.status >= 400) {
    const data = res.data || {};
    const err = new ApiError(res.status, data.detail || 'Request failed', data.code || null, data.fields || null);
    if (res.status === 401 && token && unauthorizedHandler) unauthorizedHandler(err);
    throw err;
  }
  return res.data;
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  delete: (path) => request('DELETE', path),
};
