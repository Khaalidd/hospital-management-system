/** Appointments (M4: FR-4.1 - FR-4.7) and writing a medical record (FR-5.1, FR-5.2). */
import { CONFIG } from '../config.js';
import { ROLES, APPOINTMENT_STATUS as S } from '../shared/domain.js';
import { evaluateTransition } from '../shared/appointmentRules.js';
import { rules } from '../shared/validators.js';
import { isValidDateString, zonedToUtc, addDays } from '../shared/time.js';
import { get, insert, update } from '../db/database.js';
import {
  assertValid, badRequest, conflict, forbidden, HttpError,
} from '../lib/httpError.js';
import {
  appointmentView, appointmentById, recordView, paginateQuery, APPOINTMENT_COLUMNS, APPOINTMENT_FROM,
} from '../lib/serializers.js';
import { isWithinAvailability } from '../rules/slots.js';
import {
  ok, created, clean, mustGet,
} from './common.js';

const { RECEPTIONIST, DOCTOR, PATIENT } = ROLES;

/** FR-4.7: a patient sees only own appointments, a doctor only their own. */
function canSee(user, appt) {
  if (user.role === PATIENT) return appt.patient_id === user.patient_id;
  if (user.role === DOCTOR) return appt.doctor_id === user.doctor_id;
  return true;
}

function loadScoped(db, user, id) {
  const appt = mustGet(db, 'appointments', id, 'Appointment');
  if (!canSee(user, appt)) throw forbidden('You cannot access this appointment');
  return appt;
}

/** First UTC instant of a local calendar date in the hospital's zone. */
const startOfLocalDay = (date) => zonedToUtc(date, '00:00', CONFIG.timeZone).toISOString();

function checkDate(value, name) {
  if (!isValidDateString(value)) throw badRequest(`${name} must be YYYY-MM-DD`);
  return value;
}

export function prescriptionItemsRules() {
  return {
    medicine: [rules.required('Medicine is required'), rules.maxLength(100)],
    dosage: [rules.required('Dosage is required'), rules.maxLength(50)],
    frequency: [rules.required('Frequency is required'), rules.maxLength(50)],
    duration: [rules.required('Duration is required'), rules.maxLength(50)],
  };
}

export function readPrescriptionItems(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  return items.map((item) => {
    const row = {
      medicine: clean(item.medicine),
      dosage: clean(item.dosage),
      frequency: clean(item.frequency),
      duration: clean(item.duration),
    };
    assertValid(row, prescriptionItemsRules());
    return row;
  });
}

export const recordRules = {
  symptoms: [rules.maxLength(2000)],
  diagnosis: [rules.required('Diagnosis is required'), rules.maxLength(2000)],
  notes: [rules.maxLength(2000)],
};

export const appointmentRoutes = [
  {
    method: 'GET',
    path: '/appointments',
    auth: 'any',
    handler({ db, user, query, now }) {
      const where = [];
      const params = [];
      const add = (clause, ...values) => { where.push(clause); params.push(...values); };

      if (user.role === PATIENT) add('a.patient_id = ?', user.patient_id);
      if (user.role === DOCTOR) add('a.doctor_id = ?', user.doctor_id);
      // Dates are local (Africa/Cairo) calendar days; start_at is stored in UTC.
      if (query.date) {
        const date = checkDate(query.date, 'date');
        add('a.start_at >= ? AND a.start_at < ?', startOfLocalDay(date), startOfLocalDay(addDays(date, 1)));
      }
      if (query.from_date) add('a.start_at >= ?', startOfLocalDay(checkDate(query.from_date, 'from_date')));
      if (query.to_date) add('a.start_at < ?', startOfLocalDay(addDays(checkDate(query.to_date, 'to_date'), 1)));
      if (query.doctor_id) add('a.doctor_id = ?', Number(query.doctor_id));
      if (query.patient_id) add('a.patient_id = ?', Number(query.patient_id));
      if (query.status) {
        const statuses = String(query.status).split(',');
        add(`a.status IN (${statuses.map(() => '?').join(', ')})`, ...statuses);
      }
      if (query.upcoming === 'true') add('a.start_at >= ?', now.toISOString());

      const direction = query.sort === 'asc' ? 'ASC' : 'DESC';
      return ok(paginateQuery(db, {
        select: APPOINTMENT_COLUMNS,
        fromWhere: `${APPOINTMENT_FROM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
        orderBy: `a.start_at ${direction}, a.id`,
        params,
        query,
        map: appointmentView,
      }));
    },
  },
  {
    method: 'POST',
    path: '/appointments',
    auth: [PATIENT, RECEPTIONIST],
    // FR-4.1 - FR-4.3; see the sequence diagram in SRS 6.3.
    handler({ db, user, body, now }) {
      const patientId = user.role === PATIENT ? user.patient_id : Number(body.patient_id) || null;
      if (!patientId) throw badRequest('Select a patient', 'validation_error', { patient_id: 'Select a patient' });
      mustGet(db, 'patients', patientId, 'Patient');

      const doctor = mustGet(db, 'doctors', body.doctor_id, 'Doctor');
      if (!get(db, 'users', doctor.user_id)?.is_active) throw badRequest('This doctor is not accepting appointments');

      const start = new Date(body.start_at);
      if (!body.start_at || Number.isNaN(start.getTime())) throw badRequest('Select a time slot');
      const startAt = start.toISOString();
      if (start <= now) throw badRequest('The selected slot is in the past');
      if (!isWithinAvailability(db, doctor.id, startAt)) {
        throw badRequest('The selected time is outside the doctor\'s availability');
      }
      const reason = clean(body.reason);
      assertValid({ reason }, { reason: [rules.maxLength(255)] });

      // No pre-check for a free slot: the partial unique index decides (NFR-9),
      // so two people clicking at the same moment cannot both win.
      try {
        const row = insert(db, 'appointments', {
          patient_id: patientId,
          doctor_id: doctor.id,
          start_at: startAt,
          end_at: new Date(start.getTime() + CONFIG.slotMinutes * 60000).toISOString(),
          status: S.PENDING,
          reason,
          created_by: user.id,
        }, user.id);
        return created(appointmentById(db, row.id));
      } catch (err) {
        if (err instanceof HttpError && err.code === 'slot_taken') {
          throw conflict('This slot is no longer available. Please choose another time.', 'slot_taken');
        }
        throw err;
      }
    },
  },
  {
    method: 'GET',
    path: '/appointments/:id',
    auth: 'any',
    handler({ db, user, params }) {
      return ok(appointmentById(db, loadScoped(db, user, params.id).id));
    },
  },
  {
    method: 'PATCH',
    path: '/appointments/:id/status',
    auth: 'any',
    // FR-4.4 - FR-4.6 using the single transition table of SRS 6.1.
    handler({ db, user, params, body, now }) {
      const appt = loadScoped(db, user, params.id);
      const next = clean(body.status);
      const verdict = evaluateTransition(appt, next, user, now);
      if (!verdict.ok) {
        if (verdict.status === 403) throw forbidden(verdict.reason);
        throw conflict(verdict.reason, 'invalid_transition');
      }
      update(db, 'appointments', appt.id, { status: next }, user.id);
      return ok(appointmentById(db, appt.id));
    },
  },
  {
    method: 'POST',
    path: '/appointments/:id/record',
    auth: [DOCTOR],
    // FR-5.1 / FR-5.2: the treating doctor writes one record for a completed visit.
    handler({ db, user, params, body }) {
      const appt = loadScoped(db, user, params.id);
      if (appt.status !== S.COMPLETED) {
        throw conflict('A medical record can be written only for a completed appointment');
      }
      const values = {
        symptoms: clean(body.symptoms), diagnosis: clean(body.diagnosis), notes: clean(body.notes),
      };
      assertValid(values, recordRules);
      const items = readPrescriptionItems(body);
      const record = insert(db, 'medical_records', { appointment_id: appt.id, ...values }, user.id);
      for (const item of items) insert(db, 'prescription_items', { record_id: record.id, ...item }, user.id);
      return created(recordView(db, record));
    },
  },
];
