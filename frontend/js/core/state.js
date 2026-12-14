/**
 * Session state: the access token and the signed-in user.
 *
 * The token is kept in localStorage so a page refresh keeps the user signed in
 * until the token expires (FR-1.1). Components subscribe to be told when the
 * user signs in, signs out or the profile changes.
 */
import { CONFIG } from './config.js';

const KEY = `${CONFIG.storagePrefix}session`;
const listeners = new Set();

function readStored() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value?.token || new Date(value.expires_at) <= new Date()) return null;
    return value;
  } catch {
    return null;
  }
}

function writeStored(value) {
  try {
    if (value) globalThis.localStorage?.setItem(KEY, JSON.stringify(value));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    // Storage can be unavailable (private mode); the session then lasts for this page only.
  }
}

let current = readStored();

function emit() {
  for (const fn of listeners) fn(current ? current.user : null);
}

export const session = {
  get user() {
    return current ? current.user : null;
  },

  getToken() {
    if (current && new Date(current.expires_at) <= new Date()) {
      current = null;
      writeStored(null);
    }
    return current ? current.token : null;
  },

  isAuthenticated() {
    return Boolean(this.getToken());
  },

  /** Stores the login response: { access_token, expires_at, user }. */
  start({ access_token: token, expires_at: expiresAt, user }) {
    current = { token, expires_at: expiresAt, user };
    writeStored(current);
    emit();
  },

  updateUser(user) {
    if (!current) return;
    current = { ...current, user };
    writeStored(current);
    emit();
  },

  clear() {
    const had = Boolean(current);
    current = null;
    writeStored(null);
    if (had) emit();
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
