// Shared rule: same code as frontend/js/core/domain.js. Change both together.
/**
 * Domain constants used by the API.
 * Values match the ENUM columns of the data dictionary (SRS 7.3).
 */
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  DOCTOR: 'doctor',
  RECEPTIONIST: 'receptionist',
  PATIENT: 'patient',
});

export const STAFF_ROLES = Object.freeze([ROLES.ADMIN, ROLES.DOCTOR, ROLES.RECEPTIONIST]);
export const ALL_ROLES = Object.freeze(Object.values(ROLES));

export const APPOINTMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
  NO_SHOW: 'no_show',
});

export const INVOICE_STATUS = Object.freeze({ UNPAID: 'unpaid', PAID: 'paid' });
export const PAYMENT_METHODS = Object.freeze(['cash', 'card']);
export const GENDERS = Object.freeze(['male', 'female']);

export const DAY_NAMES = Object.freeze([
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
]);

const LABELS = {
  admin: 'Admin',
  doctor: 'Doctor',
  receptionist: 'Receptionist',
  patient: 'Patient',
  pending: 'Pending',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
  unpaid: 'Unpaid',
  paid: 'Paid',
  cash: 'Cash',
  card: 'Card',
  male: 'Male',
  female: 'Female',
  active: 'Active',
  inactive: 'Disabled',
};

/** Human-readable label for any enum value. */
export function labelOf(value) {
  return LABELS[value] || String(value ?? '');
}
