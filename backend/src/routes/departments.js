/** Departments (FR-3.1): public list, Admin create / edit / delete. */
import { ROLES } from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { sql, insert, update, remove } from '../db/database.js';
import { assertValid, conflict } from '../lib/httpError.js';
import {
  ok, created, noContent, clean, mustGet,
} from './common.js';

const ADMIN_ONLY = [ROLES.ADMIN];

const DEPARTMENT_SELECT = `
  SELECT dep.*,
    (SELECT COUNT(*) FROM doctors d WHERE d.department_id = dep.id) AS doctor_count,
    (SELECT COUNT(*) FROM doctors d JOIN users u ON u.id = d.user_id
      WHERE d.department_id = dep.id AND u.is_active = 1) AS active_doctor_count
  FROM departments dep`;

const departmentById = (db, id) => sql(db, `${DEPARTMENT_SELECT} WHERE dep.id = ?`).get(id);

const departmentRules = {
  name: [rules.required('Department name is required'), rules.maxLength(80)],
  description: [rules.maxLength(1000)],
};

export const departmentRoutes = [
  {
    method: 'GET',
    path: '/departments',
    auth: 'public',
    handler({ db }) {
      return ok(sql(db, `${DEPARTMENT_SELECT} ORDER BY dep.name COLLATE NOCASE, dep.id`).all());
    },
  },
  {
    method: 'POST',
    path: '/departments',
    auth: ADMIN_ONLY,
    handler({ db, user, body }) {
      const values = { name: clean(body.name), description: clean(body.description) };
      assertValid(values, departmentRules);
      return created(departmentById(db, insert(db, 'departments', values, user.id).id));
    },
  },
  {
    method: 'PATCH',
    path: '/departments/:id',
    auth: ADMIN_ONLY,
    handler({ db, user, params, body }) {
      const dept = mustGet(db, 'departments', params.id, 'Department');
      const patch = {};
      if ('name' in body) patch.name = clean(body.name);
      if ('description' in body) patch.description = clean(body.description);
      assertValid({ ...dept, ...patch }, departmentRules);
      update(db, 'departments', dept.id, patch, user.id);
      return ok(departmentById(db, dept.id));
    },
  },
  {
    method: 'DELETE',
    path: '/departments/:id',
    auth: ADMIN_ONLY,
    // UC-11 alternate flow: a department that still has doctors cannot be deleted.
    handler({ db, params }) {
      const dept = mustGet(db, 'departments', params.id, 'Department');
      if (sql(db, 'SELECT 1 FROM doctors WHERE department_id = ?').get(dept.id)) {
        throw conflict('This department has doctors and cannot be deleted. Move the doctors first.');
      }
      remove(db, 'departments', dept.id);
      return noContent();
    },
  },
];
