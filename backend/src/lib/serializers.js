/**
 * Shapes database rows into API responses (SRS 8.2). Joins the related rows
 * the UI needs and never exposes password hashes.
 */
import { CONFIG } from '../config.js';
import { sql, get } from '../db/database.js';

export function publicUser(user) {
  if (!user) return null;
  const {
    id, email, role, full_name, phone, is_active, created_at, updated_at,
  } = user;
  return { id, email, role, full_name, phone, is_active: Boolean(is_active), created_at, updated_at };
}

/** Current-user payload: adds the linked patient / doctor profile id. */
export function sessionUser(db, user) {
  const patient = sql(db, 'SELECT id FROM patients WHERE user_id = ?').get(user.id);
  const doctor = sql(db, 'SELECT id FROM doctors WHERE user_id = ?').get(user.id);
  return { ...publicUser(user), patient_id: patient ? patient.id : null, doctor_id: doctor ? doctor.id : null };
}

/** Doctor columns joined with the doctor's user account and department. */
export const DOCTOR_SELECT = `
  SELECT d.*, u.full_name, u.is_active, u.email, u.phone, dep.name AS department_name
  FROM doctors d
  JOIN users u ON u.id = d.user_id
  LEFT JOIN departments dep ON dep.id = d.department_id`;

/** Builds the doctor response from a DOCTOR_SELECT row. */
export function doctorView(row, { withContact = true } = {}) {
  const view = {
    id: row.id,
    user_id: row.user_id,
    full_name: row.full_name || '',
    is_active: Boolean(row.is_active),
    department_id: row.department_id,
    department_name: row.department_name || '',
    specialization: row.specialization || '',
    consultation_fee: row.consultation_fee,
  };
  if (withContact) {
    view.email = row.email || '';
    view.phone = row.phone || '';
  }
  return view;
}

export function doctorById(db, id, options) {
  const row = sql(db, `${DOCTOR_SELECT} WHERE d.id = ?`).get(Number(id));
  return row ? doctorView(row, options) : null;
}

/** Patient columns plus the linked login account's email. */
export const PATIENT_COLUMNS = 'SELECT p.*, u.email AS account_email';
export const PATIENT_FROM = 'FROM patients p LEFT JOIN users u ON u.id = p.user_id';
export const PATIENT_SELECT = `${PATIENT_COLUMNS} ${PATIENT_FROM}`;

export function patientView(row) {
  const { account_email: email, ...patient } = row;
  return { ...patient, has_account: email != null, email: email ?? null };
}

export function patientById(db, id) {
  const row = sql(db, `${PATIENT_SELECT} WHERE p.id = ?`).get(Number(id));
  return row ? patientView(row) : null;
}

function patientRef(db, id) {
  const p = sql(db, 'SELECT id, full_name, mrn, phone FROM patients WHERE id = ?').get(id);
  return p || null;
}

function doctorRef(db, id) {
  const row = sql(db, `${DOCTOR_SELECT} WHERE d.id = ?`).get(id);
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name || '',
    department_name: row.department_name || '',
    specialization: row.specialization || '',
    consultation_fee: row.consultation_fee,
  };
}

/** Appointment columns with the patient, doctor, record and invoice the UI shows next to it. */
export const APPOINTMENT_COLUMNS = `
  SELECT a.*,
    p.full_name AS p_full_name, p.mrn AS p_mrn, p.phone AS p_phone,
    du.full_name AS d_full_name, dep.name AS d_department_name,
    d.specialization AS d_specialization, d.consultation_fee AS d_consultation_fee,
    r.id AS record_id, i.id AS invoice_id, i.status AS invoice_status`;
export const APPOINTMENT_FROM = `
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id
  JOIN users du ON du.id = d.user_id
  LEFT JOIN departments dep ON dep.id = d.department_id
  LEFT JOIN medical_records r ON r.appointment_id = a.id
  LEFT JOIN invoices i ON i.appointment_id = a.id`;
export const APPOINTMENT_SELECT = `${APPOINTMENT_COLUMNS} ${APPOINTMENT_FROM}`;

/** Builds the appointment response from an APPOINTMENT_SELECT row. */
export function appointmentView(row) {
  const {
    p_full_name, p_mrn, p_phone, d_full_name, d_department_name, d_specialization, d_consultation_fee,
    record_id, invoice_id, invoice_status, ...appt
  } = row;
  return {
    ...appt,
    patient: {
      id: appt.patient_id, full_name: p_full_name, mrn: p_mrn, phone: p_phone,
    },
    doctor: {
      id: appt.doctor_id,
      full_name: d_full_name || '',
      department_name: d_department_name || '',
      specialization: d_specialization || '',
      consultation_fee: d_consultation_fee,
    },
    record_id: record_id ?? null,
    invoice_id: invoice_id ?? null,
    invoice_status: invoice_status ?? null,
  };
}

export function appointmentById(db, id) {
  const row = sql(db, `${APPOINTMENT_SELECT} WHERE a.id = ?`).get(Number(id));
  return row ? appointmentView(row) : null;
}

export function recordView(db, record) {
  const appt = get(db, 'appointments', record.appointment_id);
  const patient = get(db, 'patients', appt.patient_id);
  const author = get(db, 'users', record.created_by);
  const editableUntil = new Date(new Date(record.created_at).getTime() + CONFIG.recordEditWindowHours * 3600000);
  return {
    ...record,
    items: sql(db, 'SELECT * FROM prescription_items WHERE record_id = ? ORDER BY id').all(record.id),
    appointment: {
      id: appt.id, start_at: appt.start_at, status: appt.status, reason: appt.reason,
    },
    patient: {
      id: patient.id,
      full_name: patient.full_name,
      mrn: patient.mrn,
      date_of_birth: patient.date_of_birth,
      gender: patient.gender,
    },
    doctor: doctorRef(db, appt.doctor_id),
    author_name: author ? author.full_name : '',
    editable_until: editableUntil.toISOString(),
  };
}

export function invoiceView(db, invoice) {
  const appt = get(db, 'appointments', invoice.appointment_id);
  return {
    ...invoice,
    items: sql(db, 'SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(invoice.id),
    appointment: { id: appt.id, start_at: appt.start_at },
    patient: patientRef(db, appt.patient_id),
    doctor: doctorRef(db, appt.doctor_id),
  };
}

/**
 * Runs a paginated list query and returns { items, total, page, page_size }.
 * `fromWhere` is the SQL after SELECT ... (FROM, JOINs and WHERE), `orderBy` the ORDER BY list.
 */
export function paginateQuery(db, {
  select, fromWhere, orderBy, params = [], query = {}, map = (r) => r,
}) {
  const pageSize = Math.min(Math.max(Number(query.page_size) || CONFIG.pageSize, 1), 100);
  const total = db.prepare(`SELECT COUNT(*) AS n ${fromWhere}`).get(...params).n;
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(Math.max(Number(query.page) || 1, 1), pages);
  const rows = db.prepare(`${select} ${fromWhere} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);
  return {
    items: rows.map(map), total, page, page_size: pageSize,
  };
}
