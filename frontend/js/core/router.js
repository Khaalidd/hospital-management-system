/**
 * Hash-based router (#/path?query). Hash routing works from any static file
 * server with no server-side rewrite rules.
 *
 * Each route declares who may open it:
 *   'public' - anyone            'guest' - only signed-out visitors
 *   'auth'   - any signed-in user  [roles] - signed-in users with one of these roles
 */
import { session } from './state.js';

function compile(path) {
  const names = [];
  const pattern = path.replace(/:([a-zA-Z_]+)/g, (_, name) => {
    names.push(name);
    return '([^/]+)';
  });
  return { regex: new RegExp(`^${pattern}$`), names };
}

export function parseHash(hash = globalThis.location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function buildHash(path, query = {}) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null)).toString();
  return `#${path}${qs ? `?${qs}` : ''}`;
}

export function createRouter({ routes, onRoute, onForbidden, onNotFound }) {
  const compiled = routes.map((r) => ({ ...r, ...compile(r.path) }));

  function match(path) {
    for (const route of compiled) {
      const m = route.regex.exec(path);
      if (m) {
        const params = {};
        route.names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });
        return { route, params };
      }
    }
    return null;
  }

  function navigate(path, query = {}, { replace = false } = {}) {
    const hash = buildHash(path, query);
    if (replace) globalThis.location.replace(hash);
    else if (globalThis.location.hash === hash) resolve();
    else globalThis.location.hash = hash;
  }

  function resolve() {
    const { path, query } = parseHash();
    const found = match(path);
    if (!found) {
      onNotFound({ path, query });
      return;
    }
    const { route, params } = found;
    const user = session.isAuthenticated() ? session.user : null;

    if (route.access === 'guest' && user) {
      navigate('/dashboard', {}, { replace: true });
      return;
    }
    if (route.access !== 'public' && route.access !== 'guest' && !user) {
      navigate('/login', { next: buildHash(path, query).slice(1) }, { replace: true });
      return;
    }
    if (Array.isArray(route.access) && !route.access.includes(user.role)) {
      onForbidden({ route, path, query });
      return;
    }
    onRoute({ route, params, query, path, user });
  }

  return {
    start() {
      globalThis.addEventListener('hashchange', resolve);
      resolve();
    },
    navigate,
    refresh: resolve,
  };
}
