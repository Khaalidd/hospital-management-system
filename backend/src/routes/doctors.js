/** Doctors, weekly availability and free slots (M3: FR-3.2 - FR-3.5). */
import { ROLES, DAY_NAMES } from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { isValidDateString, timeToMinutes } from '../shared/time.js';
import {
  sql, get, insert, update,
} from '../db/database.js';
import { assertValid, badRequest, notFound } from '../lib/httpError.js';
import { doctorView, doctorById, DOCTOR_SELECT } from '../lib/serializers.js';
import { generateSlots } from '../rules/slots.js';
import {
  ok, created, clean, mustGet,
} from './common.js';

const { ADMIN, DOCTOR } = ROLES;

const doctorRules = {
  department_id: [rules.required('Department is required')],
  specialization: [rules.maxLength(100)],
  consultation_fee: [rules.required('Consultation fee is required'), rules.number({ min: 0 }, 'Fee must be 0 or more')],
};

function readDoctorFields(body) {
  const out = {};
  if ('department_id' in body) out.department_id = body.department_id === '' || body.department_id == null ? null : Number(body.department_id);
  if ('specialization' in body) out.specialization = clean(body.specialization);
  if ('consultation_fee' in body) {
    out.consultation_fee = body.consultation_fee === '' || body.consultation_fee == null ? null : Number(body.consultation_fee);
  }
  return out;
}

const withContactFor = (user) => Boolean(user) && user.role !== ROLES.PATIENT;

/** An inactive doctor is visible only to the Admin. */
function visibleDoctor(db, id, user) {
  const doctor = mustGet(db, 'doctors', id, 'Doctor');
  const active = get(db, 'users', doctor.user_id)?.is_active;
  if (!active && user?.role !== ADMIN) throw notFound('Doctor not found');
  return doctor;
}

const AVAILABILITY_ORDER = 'ORDER BY day_of_week, start_time, id';

export const doctorRoutes = [
  {
    method: 'GET',
    path: '/doctors',
    auth: 'optional',
    // FR-3.5: public list of doctors by department (contact details only for staff).
    handler({ db, user, query }) {
      const includeInactive = user?.role === ADMIN && query.include_inactive === 'true';
      const deptId = query.department_id ? Number(query.department_id) : null;
      const where = [];
      const params = [];
      if (deptId) {
        where.push('d.department_id = ?');
        params.push(deptId);
      }
      if (!includeInactive) where.push('u.is_active = 1');
      const rows = db.prepare(`${DOCTOR_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY dep.name COLLATE NOCASE, u.full_name COLLATE NOCASE, d.id`).all(...params);
      return ok(rows.map((r) => doctorView(r, { withContact: withContactFor(user) })));
    },
  },
  {
    method: 'GET',
    path: '/doctors/:id',
    auth: 'optional',
    handler({ db, user, params }) {
      const doctor = visibleDoctor(db, params.id, user);
      return ok(doctorById(db, doctor.id, { withContact: withContactFor(user) }));
    },
  },
  {
    method: 'POST',
    path: '/doctors',
    auth: [ADMIN],
    // FR-3.2 / UC-10: profile linked to an existing user account with role Doctor.
    handler({ db, user, body }) {
      const values = { user_id: Number(body.user_id) || null, ...readDoctorFields(body) };
      assertValid(values, { user_id: [rules.required('Select the doctor\'s user account')], ...doctorRules });
      const account = mustGet(db, 'users', values.user_id, 'User');
      if (account.role !== DOCTOR) throw badRequest('The selected user account does not have the Doctor role');
      const row = insert(db, 'doctors', { specialization: null, ...values }, user.id);
      return created(doctorById(db, row.id));
    },
  },
  {
    method: 'PATCH',
    path: '/doctors/:id',
    auth: [ADMIN],
    handler({ db, user, params, body }) {
      const doctor = mustGet(db, 'doctors', params.id, 'Doctor');
      const patch = readDoctorFields(body);
      assertValid({ ...doctor, ...patch }, doctorRules);
      update(db, 'doctors', doctor.id, patch, user.id);
      return ok(doctorById(db, doctor.id));
    },
  },
  {
    method: 'GET',
    path: '/doctors/:id/availability',
    auth: 'any',
    handler({ db, user, params }) {
      const doctor = visibleDoctor(db, params.id, user);
      return ok(sql(db, `SELECT * FROM doctor_availability WHERE doctor_id = ? ${AVAILABILITY_ORDER}`).all(doctor.id));
    },
  },
  {
    method: 'PUT',
    path: '/doctors/:id/availability',
    auth: [ADMIN],
    // FR-3.3: replace the whole weekly availability; overlapping periods are rejected (UC-10).
    handler({ db, user, params, body }) {
      const doctor = mustGet(db, 'doctors', params.id, 'Doctor');
      const entries = Array.isArray(body.availability) ? body.availability : null;
      if (!entries) throw badRequest('availability must be a list');

      const parsed = entries.map((e, i) => {
        const row = {
          day_of_week: Number(e.day_of_week),
          start_time: clean(e.start_time),
          end_time: clean(e.end_time),
        };
        assertValid(row, {
          day_of_week: [rules.required(), rules.number({ min: 0, max: 6 }, 'Invalid day')],
          start_time: [rules.required(`Row ${i + 1}: start time is required`), rules.time()],
          end_time: [rules.required(`Row ${i + 1}: end time is required`), rules.time()],
        });
        if (!Number.isInteger(row.day_of_week)) throw badRequest('Invalid day');
        if (timeToMinutes(row.end_time) <= timeToMinutes(row.start_time)) {
          throw badRequest(`${DAY_NAMES[row.day_of_week]}: end time must be after start time`);
        }
        return row;
      });

      for (let day = 0; day < 7; day += 1) {
        const sameDay = parsed.filter((r) => r.day_of_week === day)
          .sort((a, b) => a.start_time.localeCompare(b.start_time));
        for (let i = 1; i < sameDay.length; i += 1) {
          if (timeToMinutes(sameDay[i].start_time) < timeToMinutes(sameDay[i - 1].end_time)) {
            throw badRequest(`Overlapping availability on ${DAY_NAMES[day]}`);
          }
        }
      }

      sql(db, 'DELETE FROM doctor_availability WHERE doctor_id = ?').run(doctor.id);
      for (const r of parsed) insert(db, 'doctor_availability', { ...r, doctor_id: doctor.id }, user.id);
      return ok(sql(db, `SELECT * FROM doctor_availability WHERE doctor_id = ? ${AVAILABILITY_ORDER}`).all(doctor.id));
    },
  },
  {
    method: 'GET',
    path: '/doctors/:id/slots',
    auth: 'any',
    // FR-3.4: free 30-minute slots for a date (booked and past slots excluded).
    handler({ db, user, params, query, now }) {
      const doctor = visibleDoctor(db, params.id, user);
      if (!isValidDateString(query.date)) throw badRequest('date must be YYYY-MM-DD');
      const slots = generateSlots(db, doctor.id, query.date, now).filter((s) => s.available);
      return ok({ doctor_id: doctor.id, date: query.date, slots });
    },
  },
];
