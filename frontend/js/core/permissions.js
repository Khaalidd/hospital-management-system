/**
 * Role-based access control matrix (SRS 2.3, FR-1.4).
 *
 * The UI uses it to show or hide pages, menu items and buttons. The backend
 * enforces the same rules independently (C-3): hiding a button
 * is never the only protection.
 */
import { ROLES, ALL_ROLES } from './domain.js';

const { ADMIN, DOCTOR, RECEPTIONIST, PATIENT } = ROLES;

export const PERMISSIONS = Object.freeze({
  'users.manage': [ADMIN],

  'patients.view': [ADMIN, RECEPTIONIST, DOCTOR],
  'patients.create': [ADMIN, RECEPTIONIST],
  'patients.edit': [ADMIN, RECEPTIONIST],

  'departments.manage': [ADMIN],
  'doctors.view': ALL_ROLES,
  'doctors.manage': [ADMIN],
  'availability.manage': [ADMIN],

  'appointments.view': ALL_ROLES,
  'appointments.book': [PATIENT, RECEPTIONIST],
  'appointments.confirm': [RECEPTIONIST, DOCTOR],
  'appointments.cancel': [PATIENT, RECEPTIONIST, ADMIN],
  'appointments.complete': [DOCTOR],
  'appointments.noShow': [DOCTOR],

  'records.view': [DOCTOR, PATIENT],
  'records.write': [DOCTOR],

  'invoices.view': [RECEPTIONIST, ADMIN, PATIENT],
  'invoices.manage': [RECEPTIONIST, ADMIN],
});

/** True when the user's role holds the permission. */
export function can(user, permission) {
  if (!user) return false;
  const roles = PERMISSIONS[permission];
  if (!roles) throw new Error(`Unknown permission: ${permission}`);
  return roles.includes(user.role);
}

/** True when the user's role is one of the given roles. */
export function hasRole(user, roles) {
  return Boolean(user) && roles.includes(user.role);
}
