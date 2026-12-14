/** Billing (M6: FR-6.1 - FR-6.4). */
import {
  ROLES, APPOINTMENT_STATUS, INVOICE_STATUS, PAYMENT_METHODS,
} from '../shared/domain.js';
import { rules } from '../shared/validators.js';
import { get, insert, update } from '../db/database.js';
import { assertValid, badRequest, conflict } from '../lib/httpError.js';
import { invoiceView, paginateQuery } from '../lib/serializers.js';
import {
  ok, created, clean, mustGet, toMoney, likePattern,
} from './common.js';

const { ADMIN, RECEPTIONIST, PATIENT } = ROLES;

export const invoiceRoutes = [
  {
    method: 'GET',
    path: '/invoices',
    auth: [ADMIN, RECEPTIONIST, PATIENT],
    handler({ db, user, query }) {
      const patientId = user.role === PATIENT ? user.patient_id : Number(query.patient_id) || null;
      const where = [];
      const params = [];
      const add = (clause, ...values) => { where.push(clause); params.push(...values); };
      if (patientId) add('a.patient_id = ?', patientId);
      if (query.status) add('i.status = ?', query.status);
      if (query.appointment_id) add('i.appointment_id = ?', Number(query.appointment_id));
      const q = clean(query.q);
      if (q) add("(p.full_name LIKE ? ESCAPE '\\' OR p.mrn LIKE ? ESCAPE '\\')", likePattern(q), likePattern(q));
      return ok(paginateQuery(db, {
        select: 'SELECT i.*',
        fromWhere: `FROM invoices i
          JOIN appointments a ON a.id = i.appointment_id
          JOIN patients p ON p.id = a.patient_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
        orderBy: 'i.created_at DESC, i.id',
        params,
        query,
        map: (row) => invoiceView(db, row),
      }));
    },
  },
  {
    method: 'POST',
    path: '/invoices',
    auth: [ADMIN, RECEPTIONIST],
    // FR-6.1 / FR-6.2: one invoice per completed visit; total computed from its items.
    handler({ db, user, body }) {
      const appt = mustGet(db, 'appointments', body.appointment_id, 'Appointment');
      if (appt.status !== APPOINTMENT_STATUS.COMPLETED) {
        throw conflict('An invoice can be created only for a completed appointment');
      }
      const doctor = get(db, 'doctors', appt.doctor_id);
      let items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) items = [{ description: 'Consultation fee', amount: doctor.consultation_fee }];
      items = items.map((item, i) => {
        const row = { description: clean(item.description), amount: item.amount === '' ? null : Number(item.amount) };
        assertValid(row, {
          description: [rules.required(`Line ${i + 1}: description is required`), rules.maxLength(120)],
          amount: [rules.required(`Line ${i + 1}: amount is required`), rules.number({ min: 0 }, `Line ${i + 1}: amount must be 0 or more`)],
        });
        return { description: row.description, amount: toMoney(row.amount) };
      });
      const total = toMoney(items.reduce((sum, it) => sum + it.amount, 0));
      const invoice = insert(db, 'invoices', {
        appointment_id: appt.id, total, status: INVOICE_STATUS.UNPAID, payment_method: null, paid_at: null,
      }, user.id);
      for (const item of items) insert(db, 'invoice_items', { invoice_id: invoice.id, ...item }, user.id);
      return created(invoiceView(db, invoice));
    },
  },
  {
    method: 'PATCH',
    path: '/invoices/:id/pay',
    auth: [ADMIN, RECEPTIONIST],
    // FR-6.3: mark paid with payment method and date.
    handler({ db, user, params, body, now }) {
      const invoice = mustGet(db, 'invoices', params.id, 'Invoice');
      if (invoice.status === INVOICE_STATUS.PAID) throw conflict('This invoice is already paid');
      const method = clean(body.payment_method);
      assertValid({ payment_method: method }, {
        payment_method: [rules.required('Payment method is required'), rules.oneOf(PAYMENT_METHODS)],
      });
      const paidAt = body.paid_at ? new Date(body.paid_at) : now;
      if (Number.isNaN(paidAt.getTime())) throw badRequest('Invalid payment date');
      if (paidAt > now) throw badRequest('Payment date cannot be in the future');
      const row = update(db, 'invoices', invoice.id, {
        status: INVOICE_STATUS.PAID, payment_method: method, paid_at: paidAt.toISOString(),
      }, user.id);
      return ok(invoiceView(db, row));
    },
  },
];
