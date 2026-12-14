/** Medical records (M5: FR-5.3, FR-5.4). Receptionists and Admins never see clinical content (NFR-7). */
import { CONFIG } from '../config.js';
import { ROLES } from '../shared/domain.js';
import {
  sql, get, insert, update,
} from '../db/database.js';
import {
  assertValid, badRequest, conflict, forbidden,
} from '../lib/httpError.js';
import { recordView } from '../lib/serializers.js';
import { ok, clean, mustGet } from './common.js';
import { recordRules, readPrescriptionItems } from './appointments.js';

const { DOCTOR, PATIENT } = ROLES;

function patientIdOfRecord(db, record) {
  return get(db, 'appointments', record.appointment_id).patient_id;
}

export const recordRoutes = [
  {
    method: 'GET',
    path: '/records',
    auth: [DOCTOR, PATIENT],
    // FR-5.3: a patient's records in date order (newest first).
    handler({ db, user, query }) {
      const patientId = user.role === PATIENT ? user.patient_id : Number(query.patient_id) || null;
      if (!patientId) throw badRequest('patient_id is required');
      mustGet(db, 'patients', patientId, 'Patient');
      const rows = sql(db, `SELECT r.* FROM medical_records r
        JOIN appointments a ON a.id = r.appointment_id
        WHERE a.patient_id = ? ORDER BY a.start_at DESC, r.id`).all(patientId);
      return ok(rows.map((r) => recordView(db, r)));
    },
  },
  {
    method: 'GET',
    path: '/records/:id',
    auth: [DOCTOR, PATIENT],
    handler({ db, user, params }) {
      const record = mustGet(db, 'medical_records', params.id, 'Medical record');
      if (user.role === PATIENT && patientIdOfRecord(db, record) !== user.patient_id) throw forbidden();
      return ok(recordView(db, record));
    },
  },
  {
    method: 'PATCH',
    path: '/records/:id',
    auth: [DOCTOR],
    // FR-5.4: only the author may edit, within 24 hours of creation.
    handler({ db, user, params, body, now }) {
      const record = mustGet(db, 'medical_records', params.id, 'Medical record');
      if (record.created_by !== user.id) throw forbidden('Only the doctor who wrote this record can edit it');
      const ageHours = (now.getTime() - new Date(record.created_at).getTime()) / 3600000;
      if (ageHours > CONFIG.recordEditWindowHours) {
        throw conflict(`This record is read-only: it can be edited only within ${CONFIG.recordEditWindowHours} hours of creation`);
      }
      const patch = {};
      for (const key of ['symptoms', 'diagnosis', 'notes']) if (key in body) patch[key] = clean(body[key]);
      assertValid({ ...record, ...patch }, recordRules);
      update(db, 'medical_records', record.id, patch, user.id);
      if (Array.isArray(body.items)) {
        const items = readPrescriptionItems(body);
        sql(db, 'DELETE FROM prescription_items WHERE record_id = ?').run(record.id);
        for (const item of items) insert(db, 'prescription_items', { record_id: record.id, ...item }, user.id);
      }
      return ok(recordView(db, get(db, 'medical_records', record.id)));
    },
  },
];
