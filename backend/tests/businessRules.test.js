/**
 * Business-rule tests against the real API and SQLite database (in memory).
 * They follow the SRS requirements and the acceptance scenarios AT-1 to AT-10
 * (section 10.1).
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  api, login, accounts, nextWeekday, slotIso, freeSlot, resetData,
} from './helpers.js';

beforeEach(() => {
  resetData();
});

test('AT-1: a visitor registers, logs in and gets a Patient session with an MRN', async () => {
  const reg = await api('POST', '/auth/register', {
    body: {
      full_name: 'Test Patient', email: 'new.patient@example.com', password: 'secret123',
      phone: '+20 111 222 3333', date_of_birth: '1990-05-01', gender: 'female',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.role, 'patient');
  const token = await login('new.patient@example.com', 'secret123');
  const patient = await api('GET', `/patients/${reg.data.user.patient_id}`, { token });
  assert.match(patient.data.mrn, /^MRN-\d{6}$/);

  const again = await api('POST', '/auth/register', {
    body: {
      full_name: 'Dup', email: 'NEW.patient@example.com', password: 'secret123',
      phone: '+20 111 222 4444', date_of_birth: '1990-05-01', gender: 'male',
    },
  });
  assert.equal(again.status, 409, 'email must be unique (case-insensitive)');
});

test('registration validates required fields', async () => {
  const res = await api('POST', '/auth/register', { body: { email: 'bad' } });
  assert.equal(res.status, 400);
  assert.ok(res.data.fields.full_name);
  assert.ok(res.data.fields.email);
});

test('login: wrong password is 401', async () => {
  const res = await api('POST', '/auth/login', { body: { email: 'admin@hms.local', password: 'nope' } });
  assert.equal(res.status, 401);
});

test('AT-2: admin creates department, doctor and Sun-Thu 09:00-13:00 schedule; doctor shows 8 free slots', async () => {
  const admin = await login(...accounts.admin);
  const dept = await api('POST', '/departments', { token: admin, body: { name: 'Neurology' } });
  assert.equal(dept.status, 201);
  const user = await api('POST', '/users', {
    token: admin,
    body: { full_name: 'Rami Fouad', email: 'rami@hms.local', role: 'doctor', password: 'Doctor@123' },
  });
  assert.equal(user.status, 201);
  const doctor = await api('POST', '/doctors', {
    token: admin,
    body: { user_id: user.data.id, department_id: dept.data.id, specialization: 'Neurology', consultation_fee: 400 },
  });
  assert.equal(doctor.status, 201);
  const availability = [0, 1, 2, 3, 4].map((d) => ({ day_of_week: d, start_time: '09:00', end_time: '13:00' }));
  const put = await api('PUT', `/doctors/${doctor.data.id}/availability`, { token: admin, body: { availability } });
  assert.equal(put.status, 200);
  for (const weekday of [0, 1, 2, 3, 4]) {
    const slots = await api('GET', `/doctors/${doctor.data.id}/slots`, { token: admin, query: { date: nextWeekday(weekday) } });
    assert.equal(slots.data.slots.length, 8);
  }
  const friday = await api('GET', `/doctors/${doctor.data.id}/slots`, { token: admin, query: { date: nextWeekday(5) } });
  assert.equal(friday.data.slots.length, 0);
});

test('UC-10: overlapping availability is rejected', async () => {
  const admin = await login(...accounts.admin);
  const res = await api('PUT', '/doctors/1/availability', {
    token: admin,
    body: {
      availability: [
        { day_of_week: 0, start_time: '09:00', end_time: '12:00' },
        { day_of_week: 0, start_time: '11:30', end_time: '13:00' },
      ],
    },
  });
  assert.equal(res.status, 400);
  assert.match(res.data.detail, /Overlapping/);
});

test('AT-3 and AT-4: booking creates Pending; the same slot again returns 409', async () => {
  const p1 = await login(...accounts.patient1);
  const p2 = await login(...accounts.patient2);
  const date = nextWeekday(2);
  const startAt = await freeSlot(p1, 8, 2);
  const first = await api('POST', '/appointments', { token: p1, body: { doctor_id: 8, start_at: startAt, reason: 'Check-up' } });
  assert.equal(first.status, 201);
  assert.equal(first.data.status, 'pending');

  const second = await api('POST', '/appointments', { token: p2, body: { doctor_id: 8, start_at: startAt } });
  assert.equal(second.status, 409);
  assert.equal(second.data.code, 'slot_taken');

  const slots = await api('GET', '/doctors/8/slots', { token: p2, query: { date } });
  assert.ok(!slots.data.slots.some((s) => s.start_at === startAt), 'booked slot is no longer offered');

  const doctor = await login('doctor8@hms.local', 'Doctor@123');
  const reception = await login(...accounts.reception);
  for (const token of [p1, doctor, reception]) {
    const list = await api('GET', '/appointments', { token, query: { date } });
    assert.ok(list.data.items.some((a) => a.id === first.data.id), 'visible to patient, doctor and reception');
  }
});

test('FR-4.3: past slots and times outside availability are rejected', async () => {
  const p1 = await login(...accounts.patient1);
  const past = await api('POST', '/appointments', { token: p1, body: { doctor_id: 8, start_at: '2020-01-05T07:00:00.000Z' } });
  assert.equal(past.status, 400);
  const outside = await api('POST', '/appointments', { token: p1, body: { doctor_id: 8, start_at: slotIso(nextWeekday(1), '15:00') } });
  assert.equal(outside.status, 400);
});

test('AT-5: reception registers a walk-in patient (MRN) and books for them', async () => {
  const reception = await login(...accounts.reception);
  const patient = await api('POST', '/patients', {
    token: reception,
    body: { full_name: 'Walk In', date_of_birth: '1970-01-01', gender: 'male', phone: '+20 155 000 1111' },
  });
  assert.equal(patient.status, 201);
  assert.match(patient.data.mrn, /^MRN-\d{6}$/);
  assert.equal(patient.data.has_account, false);

  const dup = await api('POST', '/patients', {
    token: reception,
    body: { full_name: 'Walk In Two', date_of_birth: '1971-01-01', gender: 'male', phone: '+20 155 000 1111' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'duplicate_phone');
  const confirmed = await api('POST', '/patients', {
    token: reception,
    body: {
      full_name: 'Walk In Two', date_of_birth: '1971-01-01', gender: 'male', phone: '+20 155 000 1111', confirm_duplicate_phone: true,
    },
  });
  assert.equal(confirmed.status, 201, 'duplicate phone is a warning; staff may continue');

  const appt = await api('POST', '/appointments', {
    token: reception,
    body: { patient_id: patient.data.id, doctor_id: 7, start_at: await freeSlot(reception, 7, 3) },
  });
  assert.equal(appt.status, 201);
  assert.equal(appt.data.status, 'pending');
});

test('AT-6 and status rules: confirm, complete, record, print data; invalid transitions', async () => {
  const p1 = await login(...accounts.patient1);
  const reception = await login(...accounts.reception);
  const doctor = await login('doctor8@hms.local', 'Doctor@123');
  const otherDoctor = await login(...accounts.doctor2);
  const startAt = await freeSlot(p1, 8, 1);
  const booked = await api('POST', '/appointments', { token: p1, body: { doctor_id: 8, start_at: startAt } });
  const id = booked.data.id;

  assert.equal((await api('PATCH', `/appointments/${id}/status`, { token: reception, body: { status: 'confirmed' } })).status, 200);
  const early = await api('PATCH', `/appointments/${id}/status`, { token: doctor, body: { status: 'completed' } });
  assert.equal(early.status, 409, 'a future appointment cannot be completed');

  const afterVisit = new Date(new Date(startAt).getTime() + 40 * 60000);
  const foreign = await api('PATCH', `/appointments/${id}/status`, { token: otherDoctor, body: { status: 'completed' }, now: afterVisit });
  assert.equal(foreign.status, 403, 'doctors cannot see or change other doctors\' appointments');
  const done = await api('PATCH', `/appointments/${id}/status`, { token: doctor, body: { status: 'completed' }, now: afterVisit });
  assert.equal(done.status, 200);

  const back = await api('PATCH', `/appointments/${id}/status`, { token: reception, body: { status: 'cancelled' } });
  assert.equal(back.status, 409);
  assert.equal(back.data.detail, 'invalid status change');

  const record = await api('POST', `/appointments/${id}/record`, {
    token: doctor,
    body: {
      symptoms: 'Cough', diagnosis: 'URTI', notes: '',
      items: [
        { medicine: 'Paracetamol 500 mg', dosage: '1 tablet', frequency: 'Every 8 hours', duration: '5 days' },
        { medicine: 'Cetirizine 10 mg', dosage: '1 tablet', frequency: 'Once daily', duration: '7 days' },
      ],
    },
  });
  assert.equal(record.status, 201);
  assert.equal(record.data.items.length, 2);
  const second = await api('POST', `/appointments/${id}/record`, { token: doctor, body: { diagnosis: 'x' } });
  assert.equal(second.status, 409, 'one record per visit');

  const patientView = await api('GET', `/records/${record.data.id}`, { token: p1 });
  assert.equal(patientView.status, 200);
  assert.equal(patientView.data.items.length, 2);
});

test('FR-5.4: only the author edits a record, and only within 24 hours', async () => {
  const doctor = await login(...accounts.doctor1);
  const p1 = await login(...accounts.patient1);
  const recs = await api('GET', '/records', { token: p1 });
  const own = recs.data.find((r) => r.doctor.full_name === 'Ahmed Mansour');
  const late = await api('PATCH', `/records/${own.id}`, { token: doctor, body: { notes: 'late edit' } });
  assert.equal(late.status, 409, 'seeded records are older than 24 hours');
  const other = recs.data.find((r) => r.doctor.full_name !== 'Ahmed Mansour');
  const foreign = await api('PATCH', `/records/${other.id}`, { token: doctor, body: { notes: 'x' } });
  assert.equal(foreign.status, 403);
});

test('AT-7: invoice for a completed visit, total from items, mark paid', async () => {
  const reception = await login(...accounts.reception);
  const admin = await login(...accounts.admin);
  const list = await api('GET', '/appointments', { token: reception, query: { status: 'completed', page_size: 100 } });
  const withoutInvoice = list.data.items.find((a) => !a.invoice_id);
  let apptId = withoutInvoice?.id;
  if (!apptId) {
    // Every seeded completed visit already has an invoice: free one up by testing on a fresh visit.
    const p1 = await login(...accounts.patient1);
    const doctor = await login('doctor8@hms.local', 'Doctor@123');
    const startAt = await freeSlot(p1, 8, 4);
    const b = await api('POST', '/appointments', { token: p1, body: { doctor_id: 8, start_at: startAt } });
    await api('PATCH', `/appointments/${b.data.id}/status`, { token: reception, body: { status: 'confirmed' } });
    await api('PATCH', `/appointments/${b.data.id}/status`, {
      token: doctor, body: { status: 'completed' }, now: new Date(new Date(startAt).getTime() + 3600000),
    });
    apptId = b.data.id;
  }
  const before = await api('GET', '/dashboard', { token: admin });

  const pending = (await api('GET', '/appointments', { token: reception, query: { status: 'pending' } })).data.items[0];
  const refused = await api('POST', '/invoices', { token: reception, body: { appointment_id: pending.id } });
  assert.equal(refused.status, 409);

  const inv = await api('POST', '/invoices', {
    token: reception,
    body: { appointment_id: apptId, items: [{ description: 'Consultation fee', amount: 400 }, { description: 'ECG', amount: 150.5 }] },
  });
  assert.equal(inv.status, 201);
  assert.equal(inv.data.total, 550.5);
  assert.equal(inv.data.status, 'unpaid');

  const paid = await api('PATCH', `/invoices/${inv.data.id}/pay`, { token: reception, body: { payment_method: 'cash' } });
  assert.equal(paid.data.status, 'paid');
  const twice = await api('PATCH', `/invoices/${inv.data.id}/pay`, { token: reception, body: { payment_method: 'cash' } });
  assert.equal(twice.status, 409);

  const after = await api('GET', '/dashboard', { token: admin });
  assert.equal(after.data.counts.unpaid_total, before.data.counts.unpaid_total, 'created then paid: unpaid total back to the same');
});

test('AT-8: a patient cannot reach admin endpoints or another patient\'s data', async () => {
  const p1 = await login(...accounts.patient1);
  assert.equal((await api('GET', '/users', { token: p1 })).status, 403);
  assert.equal((await api('GET', '/patients/2', { token: p1 })).status, 403);
  const p2Records = await api('GET', '/records', { token: await login(...accounts.patient2) });
  for (const r of p2Records.data) {
    assert.equal((await api('GET', `/records/${r.id}`, { token: p1 })).status, 403);
  }
  assert.equal((await api('GET', '/records', { token: await login(...accounts.reception), query: { patient_id: 1 } })).status, 403,
    'receptionists cannot see clinical content (NFR-7)');
  assert.equal((await api('GET', '/users')).status, 401, 'no token -> 401');
});

test('AT-9: a patient cannot cancel within 2 hours; reception still can', async () => {
  const p1 = await login(...accounts.patient1);
  const reception = await login(...accounts.reception);
  const startAt = await freeSlot(p1, 6, 1);
  const b = await api('POST', '/appointments', { token: p1, body: { doctor_id: 6, start_at: startAt } });
  assert.equal(b.status, 201);
  const oneHourBefore = new Date(new Date(startAt).getTime() - 3600000);
  const refused = await api('PATCH', `/appointments/${b.data.id}/status`, { token: p1, body: { status: 'cancelled' }, now: oneHourBefore });
  assert.equal(refused.status, 409);
  const allowed = await api('PATCH', `/appointments/${b.data.id}/status`, { token: reception, body: { status: 'cancelled' }, now: oneHourBefore });
  assert.equal(allowed.status, 200);
  const freed = await api('GET', '/doctors/6/slots', { token: p1, query: { date: nextWeekday(1) } });
  assert.ok(freed.data.slots.some((s) => s.start_at === startAt), 'cancelling frees the slot');
});

test('AT-10: a deactivated doctor cannot log in', async () => {
  const admin = await login(...accounts.admin);
  const users = await api('GET', '/users', { token: admin, query: { q: 'doctor2@' } });
  const id = users.data.items[0].id;
  assert.equal((await api('PATCH', `/users/${id}`, { token: admin, body: { is_active: false } })).status, 200);
  const res = await api('POST', '/auth/login', { body: { email: 'doctor2@hms.local', password: 'Doctor@123' } });
  assert.equal(res.status, 403);
  assert.match(res.data.detail, /Account disabled/);
});

test('UC-11: a department with doctors cannot be deleted', async () => {
  const admin = await login(...accounts.admin);
  assert.equal((await api('DELETE', '/departments/1', { token: admin })).status, 409);
  const empty = await api('POST', '/departments', { token: admin, body: { name: 'Radiology' } });
  assert.equal((await api('DELETE', `/departments/${empty.data.id}`, { token: admin })).status, 204);
});

test('FR-2.4: a patient edits only own phone and address', async () => {
  const p1 = await login(...accounts.patient1);
  const me = await api('GET', '/auth/me', { token: p1 });
  const okEdit = await api('PATCH', `/patients/${me.data.patient_id}`, { token: p1, body: { phone: '+20 100 999 8888', address: 'New address' } });
  assert.equal(okEdit.status, 200);
  const blocked = await api('PATCH', `/patients/${me.data.patient_id}`, { token: p1, body: { full_name: 'Someone Else' } });
  assert.equal(blocked.status, 403);
});

test('seed data matches SRS 7.5', async () => {
  const admin = await login(...accounts.admin);
  const dash = await api('GET', '/dashboard', { token: admin });
  assert.equal(dash.data.counts.patients, 30);
  assert.equal(dash.data.counts.doctors, 8);
  const depts = await api('GET', '/departments');
  assert.equal(depts.data.length, 5);
  const appts = await api('GET', '/appointments', { token: admin, query: { page_size: 100 } });
  assert.ok(appts.data.total >= 40);
  const statuses = new Set(appts.data.items.map((a) => a.status));
  for (const s of ['pending', 'confirmed', 'cancelled', 'completed', 'no_show']) assert.ok(statuses.has(s), `has ${s}`);
});

test('FR-1.6: a disabled user\'s existing token stops working at once', async () => {
  const admin = await login(...accounts.admin);
  const doctor = await login(...accounts.doctor2);
  assert.equal((await api('GET', '/auth/me', { token: doctor })).status, 200);
  const users = await api('GET', '/users', { token: admin, query: { q: 'doctor2@' } });
  await api('PATCH', `/users/${users.data.items[0].id}`, { token: admin, body: { is_active: false } });
  assert.equal((await api('GET', '/auth/me', { token: doctor })).status, 401);
});

test('C-2: tampered or unknown tokens are rejected with 401', async () => {
  const token = await login(...accounts.patient1);
  const tampered = `${token.slice(0, -2)}xx`;
  const res = await api('GET', '/auth/me', { token: tampered });
  assert.equal(res.status, 401);
  assert.match(res.data.detail, /session has expired/);
  assert.equal((await api('GET', '/auth/me', { token: 'not-a-jwt' })).status, 401);
});

test('NFR-3: password hashes are never returned by the API', async () => {
  const admin = await login(...accounts.admin);
  const users = await api('GET', '/users', { token: admin, query: { role: 'all', page_size: 100 } });
  for (const u of users.data.items) assert.ok(!('password_hash' in u));
  const me = await api('POST', '/auth/login', { body: { email: 'admin@hms.local', password: 'Admin@123' } });
  assert.ok(!('password_hash' in me.data.user));
});
