/**
 * Passwords and access tokens.
 *   - Passwords are hashed with bcrypt (NFR-3). The hash is never sent to clients.
 *   - Access tokens are signed JWTs valid for CONFIG.tokenTtlMinutes (FR-1.1, C-2).
 * Tokens are stateless: logging out just discards the token in the browser.
 * Every request re-reads the user, so a disabled account loses access at once (FR-1.6).
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { CONFIG } from '../config.js';
import { get } from '../db/database.js';

export function hashPassword(password) {
  return bcrypt.hashSync(String(password), CONFIG.bcryptRounds);
}

export function verifyPassword(password, user) {
  if (!user || !user.password_hash || typeof password !== 'string') return false;
  return bcrypt.compareSync(password, user.password_hash);
}

/** Login response fields: { access_token, token_type, expires_at }. */
export function issueToken(user) {
  const expiresInSeconds = CONFIG.tokenTtlMinutes * 60;
  const token = jwt.sign({ sub: String(user.id), role: user.role }, CONFIG.jwtSecret, { expiresIn: expiresInSeconds });
  const { exp } = jwt.decode(token);
  return { access_token: token, token_type: 'bearer', expires_at: new Date(exp * 1000).toISOString() };
}

/** Returns the active user for a token, or null when it is missing, invalid, expired or disabled. */
export function userForToken(db, token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, CONFIG.jwtSecret);
  } catch {
    return null;
  }
  const user = get(db, 'users', payload.sub);
  if (!user || !user.is_active) return null;
  return user;
}
