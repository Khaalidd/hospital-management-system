// Shared rule: same code as frontend/js/core/appointmentRules.js. Change both together.
/**
 * Appointment status transition table (SRS 6.1) kept in ONE place, as the SRS asks.
 *
 * `evaluateTransition` is pure: the backend turns a refusal into an HTTP error,
 * and the UI uses the same function to decide which action buttons to show.
 */
import { CONFIG } from '../config.js';
import { ROLES, APPOINTMENT_STATUS as S } from './domain.js';
import { localDateOf, todayIn } from './time.js';

const { ADMIN, DOCTOR, RECEPTIONIST, PATIENT } = ROLES;

export const TRANSITIONS = Object.freeze([
  { from: [S.PENDING], to: S.CONFIRMED, roles: [RECEPTIONIST, DOCTOR], action: 'Confirm' },
  { from: [S.PENDING, S.CONFIRMED], to: S.CANCELLED, roles: [PATIENT, RECEPTIONIST, ADMIN], action: 'Cancel' },
  { from: [S.CONFIRMED], to: S.COMPLETED, roles: [DOCTOR], action: 'Complete' },
  { from: [S.CONFIRMED], to: S.NO_SHOW, roles: [DOCTOR], action: 'Mark no-show' },
]);

export const FINAL_STATUSES = Object.freeze([S.CANCELLED, S.COMPLETED, S.NO_SHOW]);

/**
 * @param appointment  { status, start_at, patient_id, doctor_id }
 * @param next         target status
 * @param actor        { role, patient_id?, doctor_id? }
 * @returns { ok: true } or { ok: false, status: 403|409, reason }
 */
export function evaluateTransition(appointment, next, actor, now = new Date()) {
  const rule = TRANSITIONS.find((t) => t.to === next && t.from.includes(appointment.status));
  if (!rule) return { ok: false, status: 409, reason: 'invalid status change' };
  if (!rule.roles.includes(actor.role)) {
    return { ok: false, status: 403, reason: 'Your role cannot make this status change' };
  }
  if (actor.role === DOCTOR && appointment.doctor_id !== actor.doctor_id) {
    return { ok: false, status: 403, reason: 'Doctors can only change their own appointments' };
  }
  if (actor.role === PATIENT && appointment.patient_id !== actor.patient_id) {
    return { ok: false, status: 403, reason: 'Patients can only change their own appointments' };
  }

  const start = new Date(appointment.start_at);
  if (next === S.CANCELLED && actor.role === PATIENT) {
    const hoursLeft = (start.getTime() - now.getTime()) / 3600000;
    if (hoursLeft <= CONFIG.patientCancelCutoffHours) {
      return {
        ok: false,
        status: 409,
        reason: `Patients can cancel only more than ${CONFIG.patientCancelCutoffHours} hours before the start. Please contact reception.`,
      };
    }
  }
  if (next === S.COMPLETED && localDateOf(start, CONFIG.timeZone) > todayIn(CONFIG.timeZone, now)) {
    return { ok: false, status: 409, reason: 'A future appointment cannot be completed yet' };
  }
  if (next === S.NO_SHOW && start > now) {
    return { ok: false, status: 409, reason: 'No-show can be recorded only after the start time' };
  }
  return { ok: true };
}

/** Transitions the actor may perform right now, for showing buttons. */
export function availableTransitions(appointment, actor, now = new Date()) {
  return TRANSITIONS
    .filter((t) => t.from.includes(appointment.status))
    .filter((t) => evaluateTransition(appointment, t.to, actor, now).ok);
}
