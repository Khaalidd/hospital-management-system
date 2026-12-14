/** Staff account management (FR-1.3, FR-1.6): Admin only. */
import { ROLES, STAFF_ROLES, ALL_ROLES } from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { sql, insert, update } from '../db/database.js';
import { assertValid, badRequest, conflict } from '../lib/httpError.js';
import { hashPassword } from '../lib/security.js';
import { publicUser, paginateQuery } from '../lib/serializers.js';
import {
  ok, created, clean, mustGet, likePattern,
} from './common.js';

const ADMIN_ONLY = [ROLES.ADMIN];

export const userRoutes = [
  {
    method: 'GET',
    path: '/users',
    auth: ADMIN_ONLY,
    handler({ db, query }) {
      const role = query.role || 'staff';
      const where = [];
      const params = [];
      if (role === 'staff') {
        where.push(`role IN (${STAFF_ROLES.map(() => '?').join(', ')})`);
        params.push(...STAFF_ROLES);
      } else if (role !== 'all') {
        where.push('role = ?');
        params.push(role);
      }
      if (query.status === 'active') where.push('is_active = 1');
      if (query.status === 'inactive') where.push('is_active = 0');
      const q = clean(query.q);
      if (q) {
        where.push("(full_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')");
        params.push(likePattern(q), likePattern(q), likePattern(q));
      }
      return ok(paginateQuery(db, {
        select: 'SELECT *',
        fromWhere: `FROM users${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`,
        orderBy: 'full_name COLLATE NOCASE, id',
        params,
        query,
        map: publicUser,
      }));
    },
  },
  {
    method: 'POST',
    path: '/users',
    auth: ADMIN_ONLY,
    handler({ db, user, body }) {
      const values = {
        full_name: clean(body.full_name),
        email: clean(body.email)?.toLowerCase() ?? null,
        phone: clean(body.phone),
        role: clean(body.role),
        password: body.password,
      };
      assertValid(values, {
        full_name: [rules.required('Full name is required'), rules.maxLength(100)],
        email: [rules.required('Email is required'), rules.email()],
        phone: [rules.phone()],
        role: [rules.required('Role is required'), rules.oneOf(STAFF_ROLES, 'Staff role must be Admin, Doctor or Receptionist')],
        password: [rules.required('Initial password is required'), rules.minLength(8, 'Password must be at least 8 characters')],
      });
      const row = insert(db, 'users', {
        email: values.email,
        role: values.role,
        full_name: values.full_name,
        phone: values.phone,
        is_active: true,
        password_hash: hashPassword(values.password),
      }, user.id);
      return created(publicUser(row));
    },
  },
  {
    method: 'PATCH',
    path: '/users/:id',
    auth: ADMIN_ONLY,
    handler({ db, user, params, body }) {
      const target = mustGet(db, 'users', params.id, 'User');
      const patch = {};
      if ('full_name' in body) patch.full_name = clean(body.full_name);
      if ('email' in body) patch.email = clean(body.email)?.toLowerCase() ?? null;
      if ('phone' in body) patch.phone = clean(body.phone);
      if ('role' in body) patch.role = clean(body.role);
      if ('is_active' in body) patch.is_active = Boolean(body.is_active);

      assertValid({ ...target, ...patch }, {
        full_name: [rules.required('Full name is required'), rules.maxLength(100)],
        email: [rules.required('Email is required'), rules.email()],
        phone: [rules.phone()],
        role: [rules.oneOf(ALL_ROLES)],
      });
      if (target.id === user.id && (patch.is_active === false || (patch.role && patch.role !== target.role))) {
        throw conflict('You cannot deactivate your own account or change your own role');
      }
      if (patch.role && patch.role !== target.role) {
        if (target.role === ROLES.PATIENT || patch.role === ROLES.PATIENT) {
          throw badRequest('Patient accounts cannot be converted to staff accounts or back');
        }
        if (target.role === ROLES.DOCTOR && sql(db, 'SELECT 1 FROM doctors WHERE user_id = ?').get(target.id)) {
          throw conflict('This user has a doctor profile; the role cannot be changed');
        }
      }
      if (body.password) {
        assertValid(body, { password: [rules.minLength(8, 'Password must be at least 8 characters')] });
        patch.password_hash = hashPassword(body.password);
      }
      // A disabled user's tokens stop working at once: every request re-checks is_active.
      return ok(publicUser(update(db, 'users', target.id, patch, user.id)));
    },
  },
];
