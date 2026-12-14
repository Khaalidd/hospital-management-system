/**
 * Application entry point: route table, page rendering, session handling.
 *
 * Every page module exports `default async function render(ctx)` where
 * ctx = { container, params, query, user, navigate, refresh }.
 * Pages are loaded on demand with dynamic import().
 */
import { CONFIG } from './core/config.js';
import { ROLES } from './core/domain.js';
import { createRouter } from './core/router.js';
import { session } from './core/state.js';
import { onUnauthorized } from './services/api/apiClient.js';
import { authService } from './services/authService.js';
import { createAppShell, createPublicShell, pageHeader, panel } from './components/layout.js';
import { notify, loadingBlock, errorBlock } from './components/feedback.js';
import { h, mount, link } from './utils/dom.js';

const { ADMIN, DOCTOR, RECEPTIONIST, PATIENT } = ROLES;

/** Route table: the 16 pages of SRS 8.1. Order matters (/appointments/new before /appointments/:id). */
const ROUTES = [
  { path: '/', access: 'public', layout: 'public', title: 'Welcome', load: () => import('./modules/authentication/landingPage.js') },
  { path: '/login', access: 'guest', layout: 'public', title: 'Log in', load: () => import('./modules/authentication/loginPage.js') },
  { path: '/register', access: 'guest', layout: 'public', title: 'Register', load: () => import('./modules/authentication/registerPage.js') },
  { path: '/dashboard', access: 'auth', title: 'Dashboard', load: () => import('./modules/dashboard/dashboardPage.js') },
  { path: '/profile', access: 'auth', title: 'My profile', load: () => import('./modules/authentication/profilePage.js') },
  { path: '/patients', access: [ADMIN, RECEPTIONIST, DOCTOR], title: 'Patients', load: () => import('./modules/patients/patientsPage.js') },
  { path: '/patients/:id', access: [ADMIN, RECEPTIONIST, DOCTOR], title: 'Patient profile', load: () => import('./modules/patients/patientProfilePage.js') },
  { path: '/doctors', access: 'auth', title: 'Doctors', load: () => import('./modules/doctors/doctorsPage.js') },
  { path: '/doctors/:id/schedule', access: [ADMIN], title: 'Weekly availability', load: () => import('./modules/doctors/schedulePage.js') },
  { path: '/departments', access: [ADMIN], title: 'Departments', load: () => import('./modules/departments/departmentsPage.js') },
  { path: '/appointments', access: 'auth', title: 'Appointments', load: () => import('./modules/appointments/appointmentsPage.js') },
  { path: '/appointments/new', access: [PATIENT, RECEPTIONIST], title: 'Book appointment', load: () => import('./modules/appointments/bookingPage.js') },
  { path: '/appointments/:id', access: 'auth', title: 'Appointment', load: () => import('./modules/appointments/appointmentDetailPage.js') },
  { path: '/records/:id', access: [DOCTOR, PATIENT], title: 'Medical record', load: () => import('./modules/records/recordPage.js') },
  { path: '/invoices', access: [ADMIN, RECEPTIONIST, PATIENT], title: 'Invoices', load: () => import('./modules/billing/invoicesPage.js') },
  { path: '/users', access: [ADMIN], title: 'Staff accounts', load: () => import('./modules/staff/usersPage.js') },
];

const root = document.getElementById('app');
let shell = null;
let shellKey = '';
let renderCount = 0;

function logout() {
  authService.logout();
  notify('You have been logged out.', 'info');
  router.navigate('/login');
}

/** Builds the signed-in frame once per user (rebuilt if the profile changes). */
function ensureAppShell(user) {
  const key = `${user.id}|${user.role}|${user.full_name}`;
  if (!shell || shellKey !== key || !root.contains(shell.element)) {
    shell = createAppShell(user, { onLogout: logout });
    shellKey = key;
    mount(root, shell.element);
  }
  return shell;
}

/** Prepares the page container inside the right frame. */
function pageContainer(layout, user, path, query) {
  const container = h('div', { class: 'page' });
  if (layout === 'public') {
    const pub = createPublicShell(user);
    shell = null;
    mount(root, pub.element);
    pub.content.append(container);
  } else {
    const appShell = ensureAppShell(user);
    appShell.setActive(path, query);
    mount(appShell.content, container);
  }
  return container;
}

async function renderRoute({ route, params, query, path }) {
  const ticket = ++renderCount;
  const user = session.user;
  const container = pageContainer(route.layout, user, path, query);
  document.title = `${route.title} - ${CONFIG.appName}`;
  container.append(loadingBlock());
  globalThis.scrollTo(0, 0);
  try {
    const page = await route.load();
    if (ticket !== renderCount) return; // the user navigated away meanwhile
    mount(container);
    await page.default({
      container, params, query, user, navigate: router.navigate, refresh: router.refresh,
    });
  } catch (error) {
    if (ticket !== renderCount) return;
    console.error(error);
    mount(container, errorBlock(error, () => router.refresh()));
  }
}

function renderMessagePage(title, message) {
  const user = session.isAuthenticated() ? session.user : null;
  const container = pageContainer(user ? 'app' : 'public', user, '', {});
  document.title = `${title} - ${CONFIG.appName}`;
  mount(container,
    pageHeader(title),
    panel(title, h('div', {},
      h('p', {}, message),
      link(user ? '/dashboard' : '/', user ? 'Go to the dashboard' : 'Go to the home page', { class: 'btn' }))));
}

const router = createRouter({
  routes: ROUTES,
  onRoute: renderRoute,
  onForbidden: () => renderMessagePage('Access denied', 'Your role does not have access to this page.'),
  onNotFound: () => renderMessagePage('Page not found', 'The page you asked for does not exist.'),
});

// An expired or revoked token sends the user back to the login page.
onUnauthorized((error) => {
  if (!session.user) return;
  session.clear();
  notify(error.detail || 'Your session has expired. Please log in again.', 'error');
  router.navigate('/login', { expired: '1' });
});

// Check the token's expiry time once a minute (FR-1.1: tokens last 60 minutes).
setInterval(() => {
  if (session.user && !session.isAuthenticated()) {
    session.clear();
    notify('Your session has expired. Please log in again.', 'error');
    router.navigate('/login', { expired: '1' });
  }
}, 60000);

router.start();
