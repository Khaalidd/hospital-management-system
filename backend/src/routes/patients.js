/** Patient management (M2: FR-2.1 - FR-2.5). */
import { CONFIG } from '../config.js';
import { ROLES, GENDERS } from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { todayIn } from '../shared/time.js';
import { sql, insert, update } from '../db/database.js';
import { assertValid, conflict, forbidden } from '../lib/httpError.js';
import { hashPassword } from '../lib/security.js';
import {
  patientView, patientById, paginateQuery, PATIENT_COLUMNS, PATIENT_FROM,
} from '../lib/serializers.js';
import {
  ok, created, clean, pickFields, mustGet, likePattern,
} from './common.js';
import { mrnFor } from './auth.js';

const { ADMIN, RECEPTIONIST, DOCTOR, PATIENT } = ROLES;
const STAFF_EDITABLE = ['full_name', 'date_of_birth', 'gender', 'phone', 'address'];
const PATIENT_EDITABLE = ['phone', 'address']; // FR-2.4: patients edit own contact details only

function patientRules() {
  return {
    full_name: [rules.required('Full name is required'), rules.maxLength(100)],
    date_of_birth: [rules.required('Date of birth is required'), rules.date(),
      rules.notFutureDate(todayIn(CONFIG.timeZone), 'Date of birth cannot be in the future')],
    gender: [rules.required('Gender is required'), rules.oneOf(GENDERS)],
    phone: [rules.required('Phone is required'), rules.phone()],
    address: [rules.maxLength(255)],
  };
}

const normalisePhone = (p) => String(p || '').replace(/[\s-]/g, '');
/** The phone column without spaces and dashes, for search and duplicate checks. */
const PHONE_SQL = "REPLACE(REPLACE(p.phone, ' ', ''), '-', '')";

export const patientRoutes = [
  {
    method: 'GET',
    path: '/patients',
    auth: [ADMIN, RECEPTIONIST, DOCTOR],
    // FR-2.3: search by name, MRN or phone; 20 per page.
    handler({ db, query }) {
      const q = clean(query.q);
      const params = [];
      let where = '';
      if (q) {
        const qPhone = normalisePhone(q);
        where = "WHERE (p.full_name LIKE ? ESCAPE '\\' OR p.mrn LIKE ? ESCAPE '\\'";
        params.push(likePattern(q), likePattern(q));
        if (qPhone.length >= 3) {
          where += ` OR ${PHONE_SQL} LIKE ? ESCAPE '\\'`;
          params.push(likePattern(qPhone));
        }
        where += ')';
      }
      return ok(paginateQuery(db, {
        select: PATIENT_COLUMNS,
        fromWhere: `${PATIENT_FROM} ${where}`,
        orderBy: 'p.full_name COLLATE NOCASE, p.id',
        params,
        query,
        map: patientView,
      }));
    },
  },
  {
    method: 'POST',
    path: '/patients',
    auth: [ADMIN, RECEPTIONIST],
    // FR-2.1 / UC-08: register a walk-in patient; a login account is optional.
    handler({ db, user, body }) {
      const values = pickFields(body, STAFF_EDITABLE);
      assertValid(values, patientRules());

      const duplicate = sql(db, `SELECT p.full_name, p.mrn FROM patients p WHERE ${PHONE_SQL} = ? ORDER BY p.id LIMIT 1`)
        .get(normalisePhone(values.phone));
      if (duplicate && !body.confirm_duplicate_phone) {
        throw conflict(`A patient with this phone already exists (${duplicate.full_name}, ${duplicate.mrn}).`, 'duplicate_phone');
      }

      let userId = null;
      const accountEmail = clean(body.account_email)?.toLowerCase();
      if (accountEmail) {
        assertValid({ account_email: accountEmail, account_password: body.account_password }, {
          account_email: [rules.email()],
          account_password: [rules.required('Initial password is required for the login account'),
            rules.minLength(8, 'Password must be at least 8 characters')],
        });
        const account = insert(db, 'users', {
          email: accountEmail,
          role: PATIENT,
          full_name: values.full_name,
          phone: values.phone,
          is_active: true,
          password_hash: hashPassword(body.account_password),
        }, user.id);
        userId = account.id;
      }

      const row = insert(db, 'patients', {
        full_name: null, date_of_birth: null, gender: null, phone: null, address: null,
        ...values, user_id: userId, mrn: null,
      }, user.id);
      // FR-2.2: MRN generated right after the row is inserted.
      update(db, 'patients', row.id, { mrn: mrnFor(row.id) }, user.id);
      return created(patientById(db, row.id));
    },
  },
  {
    method: 'GET',
    path: '/patients/:id',
    auth: 'any',
    handler({ db, user, params }) {
      const patient = mustGet(db, 'patients', params.id, 'Patient');
      if (user.role === PATIENT && patient.id !== user.patient_id) throw forbidden();
      return ok(patientById(db, patient.id));
    },
  },
  {
    method: 'PATCH',
    path: '/patients/:id',
    auth: [ADMIN, RECEPTIONIST, PATIENT],
    // FR-2.4: staff edit details; a patient edits only own contact details.
    handler({ db, user, params, body }) {
      const patient = mustGet(db, 'patients', params.id, 'Patient');
      let allowed = STAFF_EDITABLE;
      if (user.role === PATIENT) {
        if (patient.id !== user.patient_id) throw forbidden();
        allowed = PATIENT_EDITABLE;
        const blocked = Object.keys(body).filter((k) => STAFF_EDITABLE.includes(k) && !allowed.includes(k));
        if (blocked.length) throw forbidden('Patients can only change their phone and address');
      }
      const patch = pickFields(body, allowed);
      assertValid({ ...patient, ...patch }, patientRules());
      const row = update(db, 'patients', patient.id, patch, user.id);
      // Keep the linked login account's contact details in step.
      if (row.user_id) {
        update(db, 'users', row.user_id, { full_name: row.full_name, phone: row.phone }, user.id);
      }
      return ok(patientById(db, row.id));
    },
  },
];
