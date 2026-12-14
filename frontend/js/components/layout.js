/**
 * Application frame: top bar, role-based side menu (SRS 8.1: all pages share a
 * top bar with logo, user name and logout, and a role-based side menu),
 * plus page header and panel building blocks.
 */
import { CONFIG } from '../core/config.js';
import { ROLES, labelOf } from '../core/domain.js';
import { h, link } from '../utils/dom.js';

const { ADMIN, DOCTOR, RECEPTIONIST, PATIENT } = ROLES;
const ALL = [ADMIN, DOCTOR, RECEPTIONIST, PATIENT];

/** Side menu, grouped like a classic admin application. */
const MENU = [
  {
    heading: 'General',
    items: [
      { path: '/dashboard', label: 'Dashboard', roles: ALL },
      { path: '/appointments', label: 'Appointments', roles: [ADMIN, DOCTOR, RECEPTIONIST] },
      { path: '/appointments', label: 'My appointments', roles: [PATIENT] },
      { path: '/appointments/new', label: 'Book appointment', roles: [PATIENT, RECEPTIONIST] },
    ],
  },
  {
    heading: 'Records',
    items: [
      { path: '/patients', label: 'Patients', roles: [ADMIN, DOCTOR, RECEPTIONIST] },
      { path: '/profile', query: 'tab=records', label: 'My medical records', roles: [PATIENT] },
      { path: '/invoices', label: 'Invoices', roles: [ADMIN, RECEPTIONIST] },
      { path: '/invoices', label: 'My invoices', roles: [PATIENT] },
    ],
  },
  {
    heading: 'Hospital',
    items: [
      { path: '/doctors', label: 'Doctors', roles: ALL },
      { path: '/departments', label: 'Departments', roles: [ADMIN] },
      { path: '/users', label: 'Staff accounts', roles: [ADMIN] },
    ],
  },
  {
    heading: 'Account',
    items: [{ path: '/profile', label: 'My profile', roles: ALL }],
  },
];

export function menuFor(role) {
  return MENU
    .map((group) => ({ ...group, items: group.items.filter((i) => i.roles.includes(role)) }))
    .filter((group) => group.items.length);
}

/** Builds the signed-in frame. Returns the content element and a menu highlighter. */
export function createAppShell(user, { onLogout }) {
  const nav = h('nav', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Main menu' },
    menuFor(user.role).map((group) => h('div', { class: 'nav-group' },
      h('div', { class: 'nav-heading' }, group.heading),
      h('ul', { class: 'nav-list' }, group.items.map((item) => h('li', {},
        link(item.query ? `${item.path}?${item.query}` : item.path, item.label, {
          class: 'nav-link', dataset: { path: item.path, query: item.query || '' },
        })))))));

  const toggle = h('button', {
    type: 'button', class: 'menu-toggle', 'aria-controls': 'sidebar', 'aria-expanded': 'false',
    onClick: () => {
      const open = document.body.classList.toggle('sidebar-open');
      toggle.setAttribute('aria-expanded', String(open));
    },
  }, 'Menu');

  const header = h('header', { class: 'topbar' },
    toggle,
    h('a', { class: 'brand', href: '#/dashboard' },
      h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, CONFIG.appShortName),
      h('span', { class: 'brand-name' }, CONFIG.appName)),
    h('div', { class: 'topbar-user' },
      h('span', { class: 'topbar-name' }, user.full_name),
      h('span', { class: 'topbar-role' }, labelOf(user.role)),
      link('/profile', 'Profile', { class: 'topbar-link' }),
      h('button', { type: 'button', class: 'btn btn-small btn-topbar', onClick: onLogout }, 'Log out')));

  const content = h('main', { class: 'content', id: 'main', tabindex: '-1' });
  const element = h('div', { class: 'app' },
    h('a', { class: 'skip-link', href: '#main', onClick: (e) => { e.preventDefault(); content.focus(); } }, 'Skip to content'),
    header,
    h('div', { class: 'app-body' }, nav, content),
    h('footer', { class: 'footer' }, `${CONFIG.appName} · Times shown in ${CONFIG.timeZone.replace('_', ' ')} time`));

  function setActive(path, query = {}) {
    document.body.classList.remove('sidebar-open');
    toggle.setAttribute('aria-expanded', 'false');
    const links = [...nav.querySelectorAll('.nav-link')];
    for (const a of links) {
      a.classList.remove('active');
      a.removeAttribute('aria-current');
    }
    const wantedQuery = path === '/profile' && query.tab === 'records' ? 'tab=records' : '';
    let target = links.find((a) => a.dataset.path === path && a.dataset.query === wantedQuery);
    if (!target) {
      // Detail pages highlight their list page, e.g. /patients/5 -> Patients.
      target = links
        .filter((a) => !a.dataset.query && path.startsWith(`${a.dataset.path}/`))
        .sort((x, y) => y.dataset.path.length - x.dataset.path.length)[0];
    }
    if (!target && path.startsWith('/records/')) {
      target = links.find((a) => a.dataset.query === 'tab=records') || links.find((a) => a.dataset.path === '/patients');
    }
    if (target) {
      target.classList.add('active');
      target.setAttribute('aria-current', 'page');
    }
  }

  return { element, content, setActive };
}

/** Frame for public pages (landing, login, register). */
export function createPublicShell(user) {
  const content = h('main', { class: 'public-content', id: 'main', tabindex: '-1' });
  const actions = user
    ? [link('/dashboard', 'Go to dashboard', { class: 'btn btn-small' })]
    : [link('/login', 'Log in', { class: 'btn btn-small' }), link('/register', 'Register', { class: 'btn btn-small btn-primary' })];
  const element = h('div', { class: 'public' },
    h('header', { class: 'topbar' },
      h('a', { class: 'brand', href: '#/' },
        h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, CONFIG.appShortName),
        h('span', { class: 'brand-name' }, CONFIG.appName)),
      h('div', { class: 'topbar-user' }, actions)),
    content,
    h('footer', { class: 'footer' }, CONFIG.appName));
  return { element, content };
}

/** Page title row with optional subtitle and action buttons. */
export function pageHeader(title, { subtitle, actions = [], back } = {}) {
  return h('div', { class: 'page-header' },
    h('div', { class: 'page-heading' },
      back ? link(back.path, `‹ ${back.label}`, { class: 'back-link' }) : null,
      h('h1', { class: 'page-title' }, title),
      subtitle ? h('p', { class: 'page-subtitle' }, subtitle) : null),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
}

/** A bordered box with a title strip, the classic panel. */
export function panel(title, body, { actions = [], className = '' } = {}) {
  return h('section', { class: `panel ${className}` },
    h('div', { class: 'panel-header' },
      h('h2', { class: 'panel-title' }, title),
      actions.length ? h('div', { class: 'panel-actions' }, actions) : null),
    h('div', { class: 'panel-body' }, body));
}

/** Label / value pairs shown as a two-column definition table. */
export function detailList(pairs) {
  return h('table', { class: 'detail-table' },
    h('tbody', {}, pairs.filter(Boolean).map(([label, value]) => h('tr', {},
      h('th', { scope: 'row' }, label),
      h('td', {}, value === '' || value == null ? '—' : value)))));
}
