// Shared rule: same code as frontend/js/utils/validators.js. Change both together.
/**
 * Input validation rules shared by forms (instant feedback) and the backend
 * (authoritative check). A rule returns an error message or null.
 */
import { isValidDateString, isValidTimeString } from './time.js';

const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '');

export const rules = {
  required: (message = 'This field is required') => (v) => (isBlank(v) ? message : null),

  email: (message = 'Enter a valid email address') => (v) =>
    (isBlank(v) || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()) ? null : message),

  phone: (message = 'Enter a valid phone number (digits, spaces, + or -)') => (v) =>
    (isBlank(v) || /^\+?[0-9][0-9\s-]{6,19}$/.test(String(v).trim()) ? null : message),

  minLength: (n, message) => (v) =>
    (isBlank(v) || String(v).length >= n ? null : message || `Must be at least ${n} characters`),

  maxLength: (n, message) => (v) =>
    (isBlank(v) || String(v).length <= n ? null : message || `Must be at most ${n} characters`),

  date: (message = 'Enter a valid date') => (v) => (isBlank(v) || isValidDateString(v) ? null : message),

  time: (message = 'Enter a valid time (HH:MM)') => (v) => (isBlank(v) || isValidTimeString(v) ? null : message),

  notFutureDate: (today, message = 'Date cannot be in the future') => (v) =>
    (isBlank(v) || v <= today ? null : message),

  number: ({ min, max } = {}, message) => (v) => {
    if (isBlank(v)) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return message || 'Enter a number';
    if (min != null && n < min) return message || `Must be ${min} or more`;
    if (max != null && n > max) return message || `Must be ${max} or less`;
    return null;
  },

  oneOf: (list, message = 'Choose a valid option') => (v) => (isBlank(v) || list.includes(v) ? null : message),

  matches: (otherField, message = 'Values do not match') => (v, all) => (v === all[otherField] ? null : message),
};

/** Validates values against { field: [rule, ...] }; returns { field: message } for failures. */
export function validate(values, schema) {
  const errors = {};
  for (const [field, fieldRules] of Object.entries(schema)) {
    for (const rule of fieldRules) {
      const message = rule(values[field], values);
      if (message) {
        errors[field] = message;
        break;
      }
    }
  }
  return errors;
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;
