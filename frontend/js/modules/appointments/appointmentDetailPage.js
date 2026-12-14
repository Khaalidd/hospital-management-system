/**
 * Appointment detail (UC-05, UC-06, UC-09): details, status actions, the
 * visit's medical record (doctor writes it here) and its invoice (reception).
 */
import { ROLES, APPOINTMENT_STATUS as S } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { appointmentService } from '../../services/appointmentService.js';
import { pageHeader, panel, detailList } from '../../components/layout.js';
import { notify } from '../../components/feedback.js';
import { statusBadge } from '../../components/tables.js';
import { h, mount, link } from '../../utils/dom.js';
import { formatDateTime, formatTime, doctorName, formatMoney } from '../../utils/format.js';
import { appointmentActions } from './appointmentActions.js';
import { recordForm } from '../records/recordForm.js';

function recordSection(appt, user, navigate) {
  const isDoctor = user.role === ROLES.DOCTOR;
  const own = isDoctor && appt.doctor_id === user.doctor_id;

  if (appt.record_id) {
    if (can(user, 'records.view')) {
      return panel('Medical record', h('div', {},
        h('p', {}, 'The medical record and prescription for this visit have been written.'),
        link(`/records/${appt.record_id}`, 'View medical record', { class: 'btn btn-primary' })));
    }
    return panel('Medical record', h('p', { class: 'muted' }, 'Written by the doctor. Clinical details are visible only to doctors and the patient.'));
  }
  if (appt.status === S.COMPLETED && own) {
    return panel('Write medical record', recordForm({
      id: 'record-form',
      save: (data) => appointmentService.writeRecord(appt.id, data),
      onSaved: (record) => {
        notify('Medical record saved.');
        navigate(`/records/${record.id}`);
      },
    }));
  }
  if (appt.status === S.CONFIRMED && own) {
    return panel('Medical record', h('p', { class: 'muted' }, 'Complete the visit first; then the record form appears here.'));
  }
  if (appt.status === S.COMPLETED) {
    return panel('Medical record', h('p', { class: 'muted' }, 'Not written yet.'));
  }
  return null;
}

function invoiceSection(appt, user, refresh) {
  if (appt.status !== S.COMPLETED) return null;
  if (can(user, 'invoices.manage')) {
    if (appt.invoice_id) {
      return panel('Invoice', h('div', {},
        h('p', {}, `Invoice #${appt.invoice_id} · `, statusBadge(appt.invoice_status)),
        link(`/invoices?appointment_id=${appt.id}`, 'Open invoice', { class: 'btn' })));
    }
    return panel('Invoice', h('div', {},
      h('p', {}, `No invoice yet. The consultation fee is ${formatMoney(appt.doctor.consultation_fee)}.`),
      h('button', {
        type: 'button',
        class: 'btn btn-primary',
        onClick: async () => {
          const { openInvoiceForm } = await import('../billing/invoiceForm.js');
          openInvoiceForm({ appointment: appt, onSaved: () => refresh() });
        },
      }, 'Create invoice')));
  }
  if (user.role === ROLES.PATIENT && appt.invoice_id) {
    return panel('Invoice', h('div', {},
      h('p', {}, `Invoice #${appt.invoice_id} · `, statusBadge(appt.invoice_status)),
      link('/invoices', 'My invoices', { class: 'btn' })));
  }
  return null;
}

export default async function render({
  container, params, user, navigate, refresh,
}) {
  const appt = await appointmentService.get(params.id);
  const seesPatientProfile = can(user, 'patients.view');
  const actions = appointmentActions(appt, user, () => refresh(), { small: false });

  mount(container,
    pageHeader(`Appointment #${appt.id}`, {
      subtitle: `${formatDateTime(appt.start_at)} – ${formatTime(appt.end_at)}`,
      back: { path: '/appointments', label: 'Appointments' },
    }),
    h('div', { class: 'grid-main-side' },
      h('div', { class: 'stack' },
        panel('Appointment details', detailList([
          ['Status', statusBadge(appt.status)],
          ['Date and time', `${formatDateTime(appt.start_at)} – ${formatTime(appt.end_at)}`],
          ['Patient', seesPatientProfile
            ? link(`/patients/${appt.patient.id}`, `${appt.patient.full_name} (${appt.patient.mrn})`)
            : `${appt.patient.full_name} (${appt.patient.mrn})`],
          user.role !== ROLES.PATIENT ? ['Patient phone', appt.patient.phone] : null,
          ['Doctor', `${doctorName(appt.doctor.full_name)} · ${appt.doctor.specialization || 'General'}`],
          ['Department', appt.doctor.department_name],
          ['Reason', appt.reason],
          ['Booked on', formatDateTime(appt.created_at)],
        ])),
        recordSection(appt, user, navigate)),
      h('div', { class: 'stack' },
        panel('Actions', actions || h('p', { class: 'muted' }, appt.status === S.PENDING || appt.status === S.CONFIRMED
          ? 'No status changes are available to you right now.'
          : 'This appointment is closed.')),
        invoiceSection(appt, user, refresh))));
}
