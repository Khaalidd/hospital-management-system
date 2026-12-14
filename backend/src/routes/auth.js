/** Authentication endpoints (M1): register, login, me, change password. */
import { CONFIG } from '../config.js';
import { ROLES, GENDERS } from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { todayIn } from '../shared/time.js';
import { sql, get, insert, update } from '../db/database.js';
import { assertValid, unauthorized, forbidden, badRequest } from '../lib/httpError.js';
import { hashPassword, verifyPassword, issueToken } from '../lib/security.js';
import { sessionUser } from '../lib/serializers.js';
import { ok, created, clean } from './common.js';

export function patientRegistrationRules() {
  return {
    full_name: [rules.required('Full name is required'), rules.maxLength(100)],
    email: [rules.required('Email is required'), rules.email()],
    password: [rules.required('Password is required'), rules.minLength(8, 'Password must be at least 8 characters')],
    phone: [rules.required('Phone is required'), rules.phone()],
    date_of_birth: [rules.required('Date of birth is required'), rules.date(),
      rules.notFutureDate(todayIn(CONFIG.timeZone), 'Date of birth cannot be in the future')],
    gender: [rules.required('Gender is required'), rules.oneOf(GENDERS)],
  };
}

/** FR-2.2: the MRN is derived from the new patient's id. */
export const mrnFor = (patientId) => `MRN-${String(patientId).padStart(6, '0')}`;

export const authRoutes = [
  {
    method: 'POST',
    path: '/auth/register',
    auth: 'public',
    // FR-1.2 / UC-01: self-registration creates a Patient user and patient profile with an MRN.
    handler({ db, body }) {
      const values = {
        full_name: clean(body.full_name),
        email: clean(body.email)?.toLowerCase() ?? null,
        password: body.password,
        phone: clean(body.phone),
        date_of_birth: clean(body.date_of_birth),
        gender: clean(body.gender),
      };
      assertValid(values, patientRegistrationRules());
      const user = insert(db, 'users', {
        email: values.email,
        role: ROLES.PATIENT,
        full_name: values.full_name,
        phone: values.phone,
        is_active: true,
        password_hash: hashPassword(values.password),
      });
      const patient = insert(db, 'patients', {
        user_id: user.id,
        mrn: null,
        full_name: values.full_name,
        date_of_birth: values.date_of_birth,
        gender: values.gender,
        phone: values.phone,
        address: clean(body.address),
      }, user.id);
      update(db, 'patients', patient.id, { mrn: mrnFor(patient.id) }, user.id);
      return created({ user: sessionUser(db, user) });
    },
  },
  {
    method: 'POST',
    path: '/auth/login',
    auth: 'public',
    // FR-1.1 / FR-1.6: returns a token valid for 60 minutes; disabled accounts are blocked.
    handler({ db, body }) {
      const email = clean(body.email)?.toLowerCase();
      const row = email ? sql(db, 'SELECT id FROM users WHERE email = ?').get(email) : null;
      const user = row ? get(db, 'users', row.id) : null;
      if (!user || !body.password || !verifyPassword(body.password, user)) {
        throw unauthorized('Invalid email or password');
      }
      if (!user.is_active) {
        throw forbidden('Account disabled. Please contact the hospital administrator.');
      }
      return ok({ ...issueToken(user), user: sessionUser(db, user) });
    },
  },
  {
    method: 'GET',
    path: '/auth/me',
    auth: 'any',
    handler({ db, user }) {
      return ok(sessionUser(db, get(db, 'users', user.id)));
    },
  },
  {
    method: 'PUT',
    path: '/auth/password',
    auth: 'any',
    // FR-1.5: change own password.
    handler({ db, user, body }) {
      assertValid(body, {
        current_password: [rules.required('Current password is required')],
        new_password: [rules.required('New password is required'),
          rules.minLength(8, 'New password must be at least 8 characters')],
      });
      const row = get(db, 'users', user.id);
      if (!verifyPassword(body.current_password, row)) {
        throw badRequest('Current password is incorrect', 'validation_error', { current_password: 'Current password is incorrect' });
      }
      update(db, 'users', user.id, { password_hash: hashPassword(body.new_password) }, user.id);
      return ok({ detail: 'Password changed' });
    },
  },
];
