/**
 * End-to-end acceptance run in a real browser: SRS 10.1 scenarios AT-1 to AT-10,
 * driven through the user interface only.
 *
 * Run:  cd backend  && npm run db:reset && npm start   (terminal 1: API with fresh test data)
 *       cd frontend && npm start                       (terminal 2: http://localhost:8080/)
 *       cd frontend && npm run test:e2e                (terminal 3)
 * Needs Playwright's Chromium (`npx playwright install chromium`) or set
 * CHROME_PATH to an installed Chrome. BASE_URL defaults to http://localhost:8080/.
 * The run adds data (a department, a doctor, patients...), so reset the
 * database before running it again.
 *
 * AT-9 (cancel within 2 hours) depends on the clock, so it is covered by the
 * unit tests (tests/unit/businessRules.test.js) instead of here.
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:8080/';
const results = [];
const consoleErrors = [];

let currentPage = null;

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok    ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  FAIL  ${name}\n        ${error.message.split('\n')[0]}`);
    if (process.env.SCREENSHOT_DIR && currentPage) {
      await currentPage.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name.slice(0, 4).trim()}.png`, fullPage: true }).catch(() => {});
    }
  }
}

function watch(page) {
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // The browser logs every 4xx API answer (for example 409 "slot taken" in AT-4 or
    // 403 "account disabled" in AT-10). The app handles those, so they are not errors.
    if (/^Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) return;
    consoleErrors.push(`console: ${m.text()}`);
  });
}

async function go(page, path) {
  await page.goto(`${BASE}#${path}`);
  await page.waitForSelector('.page-title');
  await page.waitForFunction(() => !document.querySelector('.state-loading'));
}

async function logout(page) {
  const button = page.locator('.btn-topbar');
  if (await button.count()) await button.click();
  await page.waitForSelector('input[name="email"]');
}

async function login(page, email, password) {
  // Signed-in users are redirected away from /login, so log out first when needed.
  await page.goto(`${BASE}#/login`);
  await page.waitForSelector('input[name="email"], .btn-topbar');
  if (await page.locator('.btn-topbar').count()) await logout(page);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('form button[type="submit"]');
}

async function loginOk(page, email, password) {
  await login(page, email, password);
  await page.waitForSelector('.topbar-name');
  await page.waitForFunction(() => !document.querySelector('.state-loading'));
}

/** Walks the booking wizard from the department step to the confirm step. */
async function wizardToConfirm(page, department, doctor) {
  await page.locator('.choice', { hasText: department }).click();
  await page.locator('.choice', { hasText: doctor }).click();
  await page.waitForSelector('.slot');
  await page.locator('.slot').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForSelector('text=Check and confirm');
}

async function confirmBooking(page) {
  await page.getByRole('button', { name: 'Confirm booking' }).click();
}

async function unpaidTotal(page) {
  await go(page, '/dashboard');
  const text = await page.locator('.stat', { hasText: 'Unpaid invoices' }).locator('.stat-value').textContent();
  return Number(text.replace(/[^0-9.]/g, ''));
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  currentPage = page;
  watch(page);

  // Start signed out (the browser keeps only the session token).
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());

  const stamp = Date.now();
  const newPatientEmail = `at1.${stamp}@example.com`;
  const doctorEmail = `rami.${stamp}@hms.local`;
  let at6AppointmentPath = '';

  console.log('Acceptance scenarios (SRS 10.1)');

  await step('AT-1 register as a patient, log in, land on the Patient dashboard', async () => {
    await page.goto(`${BASE}#/register`);
    await page.waitForSelector('input[name="full_name"]');
    await page.fill('input[name="full_name"]', 'Samir Wahba');
    await page.fill('input[name="email"]', newPatientEmail);
    await page.fill('input[name="phone"]', '+20 111 555 7777');
    await page.fill('input[name="password"]', 'secret123');
    await page.fill('input[name="password_confirm"]', 'secret123');
    await page.fill('input[name="date_of_birth"]', '1985-04-12');
    await page.selectOption('select[name="gender"]', 'male');
    await page.click('form button[type="submit"]');
    await page.waitForSelector('text=Your account has been created');
    await page.fill('input[name="password"]', 'secret123');
    await page.click('form button[type="submit"]');
    await page.waitForSelector('text=My upcoming appointments');
    assert.equal(await page.locator('.topbar-role').textContent(), 'Patient');
  });

  await step('AT-2 admin creates department, doctor and Sun-Thu 09:00-13:00 schedule; 8 slots per day', async () => {
    await loginOk(page, 'admin@hms.local', 'Admin@123');
    await go(page, '/departments');
    await page.getByRole('button', { name: 'Add department' }).first().click();
    await page.fill('.modal input[name="name"]', 'Neurology');
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector('td:has-text("Neurology")');

    await go(page, '/users');
    await page.getByRole('button', { name: 'New staff account' }).click();
    await page.fill('.modal input[name="full_name"]', 'Rami Fouad');
    await page.fill('.modal input[name="email"]', doctorEmail);
    await page.selectOption('.modal select[name="role"]', 'doctor');
    await page.fill('.modal input[name="password"]', 'Doctor@123');
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector(`td:has-text("${doctorEmail}")`);

    await go(page, '/doctors');
    await page.getByRole('button', { name: 'Add doctor' }).click();
    await page.selectOption('.modal select[name="user_id"]', { label: `Rami Fouad (${doctorEmail})` });
    await page.selectOption('.modal select[name="department_id"]', { label: 'Neurology' });
    await page.fill('.modal input[name="specialization"]', 'Clinical Neurology');
    await page.fill('.modal input[name="consultation_fee"]', '400');
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector('text=Weekly availability');

    for (let day = 0; day < 5; day += 1) {
      await page.getByRole('button', { name: '+ Add period' }).click();
      await page.locator('tbody tr').nth(day).locator('select').selectOption(String(day));
    }
    await page.getByRole('button', { name: 'Save availability' }).click();
    await page.waitForSelector('text=Availability saved: 5 period(s)');
    for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']) {
      const row = await page.locator('.detail-table tr', { hasText: day }).textContent();
      assert.match(row, /09:00.13:00 · 8 slot\(s\)/);
    }
  });

  await step('AT-3 a patient books a free slot; it is Pending for patient, doctor and reception', async () => {
    await loginOk(page, newPatientEmail, 'secret123');
    await go(page, '/appointments/new');
    await wizardToConfirm(page, 'Neurology', 'Rami Fouad');
    await confirmBooking(page);
    await page.waitForSelector('.page-title:has-text("Appointment #")');
    assert.equal(await page.locator('.detail-table .badge').first().textContent(), 'Pending');
    const path = new URL(page.url()).hash.slice(1);

    await loginOk(page, doctorEmail, 'Doctor@123');
    await go(page, path);
    assert.equal(await page.locator('.detail-table .badge').first().textContent(), 'Pending');
    await loginOk(page, 'reception@hms.local', 'Reception@123');
    await go(page, path);
    assert.ok(await page.locator('text=Samir Wahba').count());
  });

  await step('AT-4 two patients pick the same slot: the second gets "slot no longer available"', async () => {
    const second = await context.newPage();
    watch(second);
    await loginOk(page, 'patient1@hms.local', 'Patient@123');
    await go(page, '/appointments/new');
    await wizardToConfirm(page, 'Neurology', 'Rami Fouad');
    // The second tab signs in as another patient; the first tab keeps its own session in memory.
    await loginOk(second, 'patient2@hms.local', 'Patient@123');
    await go(second, '/appointments/new');
    await wizardToConfirm(second, 'Neurology', 'Rami Fouad');
    await confirmBooking(second);
    await second.waitForSelector('.page-title:has-text("Appointment #")');
    await confirmBooking(page);
    await page.waitForSelector('text=that slot is no longer available');
    await second.close();
  });

  await step('AT-5 reception registers a walk-in patient (MRN) and books for them', async () => {
    await loginOk(page, 'reception@hms.local', 'Reception@123');
    await go(page, '/patients');
    await page.getByRole('button', { name: 'Add patient' }).click();
    await page.fill('.modal input[name="full_name"]', 'Walk In Patient');
    await page.fill('.modal input[name="date_of_birth"]', '1960-02-02');
    await page.selectOption('.modal select[name="gender"]', 'female');
    await page.fill('.modal input[name="phone"]', `+20 155 ${String(stamp).slice(-7)}`);
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector('.page-subtitle:has-text("MRN-")');
    await page.locator('.page-actions').getByRole('link', { name: 'Book appointment' }).click();
    await page.waitForSelector('text=Patient:');
    await wizardToConfirm(page, 'Neurology', 'Rami Fouad');
    await confirmBooking(page);
    await page.waitForSelector('.page-title:has-text("Appointment #")');
    assert.equal(await page.locator('.detail-table .badge').first().textContent(), 'Pending');
  });

  await step('AT-6 doctor completes a confirmed visit, writes a record with 2 medicines; patient views and prints it', async () => {
    await loginOk(page, 'doctor1@hms.local', 'Doctor@123');
    await go(page, '/appointments?status=confirmed&sort=asc');
    await page.locator('tr', { hasText: 'Fatma Ali' }).first().getByRole('link', { name: 'Open' }).click();
    await page.waitForSelector('.page-title:has-text("Appointment #")');
    at6AppointmentPath = new URL(page.url()).hash.slice(1);
    await page.getByRole('button', { name: 'Complete' }).click();
    await page.click('.modal-footer >> text=Complete visit');
    await page.waitForSelector('text=Write medical record');
    await page.fill('textarea[name="symptoms"]', 'Dizziness');
    await page.fill('textarea[name="diagnosis"]', 'Benign positional vertigo');
    const rows = page.locator('.items-editor tbody tr');
    await rows.nth(0).locator('input[name="medicine"]').fill('Betahistine 16 mg');
    await rows.nth(0).locator('input[name="dosage"]').fill('1 tablet');
    await rows.nth(0).locator('input[name="frequency"]').fill('Twice daily');
    await rows.nth(0).locator('input[name="duration"]').fill('14 days');
    await page.getByRole('button', { name: '+ Add medicine' }).click();
    await rows.nth(1).locator('input[name="medicine"]').fill('Paracetamol 500 mg');
    await rows.nth(1).locator('input[name="dosage"]').fill('1 tablet');
    await rows.nth(1).locator('input[name="frequency"]').fill('When needed');
    await rows.nth(1).locator('input[name="duration"]').fill('5 days');
    await page.getByRole('button', { name: 'Save medical record' }).click();
    await page.waitForSelector('.page-title:has-text("Medical record and prescription")');
    assert.equal(await page.locator('.prescription .data-table tbody tr').count(), 2);

    await loginOk(page, 'patient2@hms.local', 'Patient@123');
    await go(page, '/profile?tab=records');
    await page.locator('tr', { hasText: 'Benign positional vertigo' }).getByRole('link', { name: 'View / print' }).click();
    await page.waitForSelector('text=Betahistine 16 mg');
    assert.ok(await page.getByRole('button', { name: 'Print' }).isVisible());
  });

  await step('AT-7 reception invoices the completed visit and marks it paid; patient sees Paid; unpaid total drops', async () => {
    await loginOk(page, 'reception@hms.local', 'Reception@123');
    await go(page, at6AppointmentPath);
    await page.getByRole('button', { name: 'Create invoice' }).click();
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector('text=Open invoice');

    await loginOk(page, 'admin@hms.local', 'Admin@123');
    const before = await unpaidTotal(page);

    await loginOk(page, 'reception@hms.local', 'Reception@123');
    await go(page, '/invoices?status=unpaid&q=Fatma');
    await page.locator('tr', { hasText: 'Fatma Ali' }).first().getByRole('button', { name: 'Mark paid' }).click();
    await page.selectOption('.modal select[name="payment_method"]', 'cash');
    await page.click('.modal-footer button[type="submit"]');
    await page.waitForSelector('text=marked as paid');

    await loginOk(page, 'patient2@hms.local', 'Patient@123');
    await go(page, '/invoices?status=paid');
    assert.ok(await page.locator('.badge-paid').count() >= 1);

    await loginOk(page, 'admin@hms.local', 'Admin@123');
    const after = await unpaidTotal(page);
    assert.ok(after < before, `unpaid total should drop (${before} -> ${after})`);
  });

  await step('AT-8 a patient cannot open admin pages', async () => {
    await loginOk(page, 'patient1@hms.local', 'Patient@123');
    await go(page, '/users');
    assert.equal(await page.locator('.page-title').textContent(), 'Access denied');
    await go(page, '/patients');
    assert.equal(await page.locator('.page-title').textContent(), 'Access denied');
  });

  await step('AT-10 a disabled doctor account cannot log in', async () => {
    await loginOk(page, 'admin@hms.local', 'Admin@123');
    await go(page, '/users?q=doctor2%40');
    await page.locator('tr', { hasText: 'doctor2@hms.local' }).getByRole('button', { name: 'Disable' }).click();
    await page.click('.modal-footer >> text=Disable');
    await page.waitForSelector('text=Account disabled.');
    await login(page, 'doctor2@hms.local', 'Doctor@123');
    await page.waitForSelector('.alert-error:has-text("Account disabled")');
  });

  await step('no JavaScript errors in the browser console', async () => {
    assert.deepEqual(consoleErrors, []);
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
