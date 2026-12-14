/**
 * API error with an HTTP status and the `{ "detail": "..." }` body of SRS 8.2.
 * Optional extras: `code` lets the UI react to a specific case (for example a
 * duplicate phone) and `fields` maps form fields to validation messages.
 */
import { validate, hasErrors } from '../shared/validators.js';

export class HttpError extends Error {
  constructor(status, detail, code, fields) {
    super(detail);
    this.status = status;
    this.detail = detail;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (detail, code, fields) => new HttpError(400, detail, code, fields);
export const unauthorized = (detail = 'Not authenticated') => new HttpError(401, detail);
export const forbidden = (detail = 'You do not have permission for this action') => new HttpError(403, detail);
export const notFound = (detail = 'Not found') => new HttpError(404, detail);
export const conflict = (detail, code) => new HttpError(409, detail, code);

/** Throws 400 with every field message when the body fails validation. */
export function assertValid(values, schema) {
  const errors = validate(values, schema);
  if (hasErrors(errors)) {
    throw badRequest(Object.values(errors)[0], 'validation_error', errors);
  }
}
