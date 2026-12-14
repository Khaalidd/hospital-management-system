/**
 * Patient profile (FR-2.5): details, appointments, medical records (doctors
 * only, NFR-7) and invoices (Admin / Receptionist only).
 */
import { ROLES, labelOf } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { patientService } from '../../services/patientService.js';
import { appointmentService } from '../../services/appointmentService.js';
import { recordService } from '../../services/recordService.js';
import { invoiceService } from '../../services/invoiceService.js';
import { pageHeader, panel, detailList } from '../../components/layout.js';
import { withLoading } from '../../components/feedback.js';
import { dataTable, statusBadge } from '../../components/tables.js';
import { h, mount, link } from '../../utils/dom.js';
import {
  formatDate, formatDateTime, formatPlainDate, formatMoney, doctorName, ageFrom,
} from '../../utils/format.js';

function tabBar(patientId, active, tabs) {
  return h('nav', { class: 'tabs', 'aria-label': 'Patient sections' }, tabs.map(([key, label]) => link(
    key === 'details' ? `/patients/${patientId}` : `/patients/${patientId}?tab=${key}`,
    label,
    { class: `tab${active === key ? ' active' : ''}`, 'aria-current': active === key ? 'page' : null },
  )));
}

export default async function render({ container, params, query, user, refresh }) {
  const id = Number(params.id);
  const patient = await patientService.get(id);
  const isDoctor = user.role === ROLES.DOCTOR;
  const seesBilling = can(user, 'invoices.manage');

  const tabs = [['details', 'Details'], ['appointments', 'Appointments']];
  if (isDoctor) tabs.push(['records', 'Medical records']);
  if (seesBilling) tabs.push(['invoices', 'Invoices']);
  const active = tabs.some(([k]) => k === query.tab) ? query.tab : 'details';

  const actions = [];
  if (can(user, 'patients.edit')) {
    actions.push(h('button', {
      type: 'button',
      class: 'btn',
      onClick: async () => {
        const { openPatientForm } = await import('./patientForm.js');
        openPatientForm({ patient, onSaved: () => refresh() });
      },
    }, 'Edit details'));
  }
  if (can(user, 'appointments.book')) {
    actions.push(link(`/appointments/new?patient_id=${patient.id}`, 'Book appointment', { class: 'btn btn-primary' }));
  }

  const body = h('div');
  mount(container,
    pageHeader(patient.full_name, {
      subtitle: `${patient.mrn} · ${labelOf(patient.gender)}, age ${ageFrom(patient.date_of_birth)}`,
      actions,
      back: { path: '/patients', label: 'Patients' },
    }),
    tabBar(patient.id, active, tabs),
    body);

  if (active === 'details') {
    mount(body, h('div', { class: 'grid-2' },
      panel('Patient details', detailList([
        ['MRN', patient.mrn],
        ['Full name', patient.full_name],
        ['Date of birth', formatPlainDate(patient.date_of_birth)],
        ['Gender', labelOf(patient.gender)],
        ['Phone', patient.phone],
        ['Address', patient.address],
      ])),
      panel('Record information', detailList([
        ['Login account', patient.has_account ? `Yes (${patient.email})` : 'No (registered at reception)'],
        ['Registered on', formatDate(patient.created_at)],
        ['Last updated', formatDateTime(patient.updated_at)],
      ]))));
    return;
  }

  if (active === 'appointments') {
    await withLoading(body, () => appointmentService.list({ patient_id: patient.id, page_size: 100 }), (data) => panel(
      `Appointments (${data.total})`,
      dataTable({
        caption: 'Appointments of this patient',
        rows: data.items,
        emptyText: 'This patient has no appointments.',
        columns: [
          { label: 'Date and time', className: 'nowrap', render: (a) => formatDateTime(a.start_at) },
          { label: 'Doctor', render: (a) => `${doctorName(a.doctor.full_name)} (${a.doctor.department_name})` },
          { label: 'Reason', render: (a) => a.reason || '—' },
          { label: 'Status', render: (a) => statusBadge(a.status) },
          { label: '', className: 'actions', render: (a) => link(`/appointments/${a.id}`, 'Open', { class: 'btn btn-small' }) },
        ],
      }),
    ));
    return;
  }

  if (active === 'records') {
    await withLoading(body, () => recordService.listForPatient(patient.id), (records) => panel('Medical records (newest first)', dataTable({
      caption: 'Medical records',
      rows: records,
      emptyText: 'No medical records yet.',
      columns: [
        { label: 'Visit date', className: 'nowrap', render: (r) => formatDate(r.appointment.start_at) },
        { label: 'Doctor', render: (r) => `${doctorName(r.doctor.full_name)} (${r.doctor.department_name})` },
        { label: 'Diagnosis', render: (r) => r.diagnosis },
        { label: 'Prescription', render: (r) => (r.items.length ? r.items.map((i) => i.medicine).join(', ') : 'None') },
        { label: '', className: 'actions', render: (r) => link(`/records/${r.id}`, 'View', { class: 'btn btn-small' }) },
      ],
    })));
    return;
  }

  await withLoading(body, () => invoiceService.list({ patient_id: patient.id, page_size: 100 }), (data) => panel('Invoices', dataTable({
    caption: 'Invoices of this patient',
    rows: data.items,
    emptyText: 'No invoices for this patient.',
    columns: [
      { label: 'Invoice', render: (i) => `#${i.id}` },
      { label: 'Visit', className: 'nowrap', render: (i) => formatDate(i.appointment.start_at) },
      { label: 'Doctor', render: (i) => doctorName(i.doctor.full_name) },
      { label: 'Total', className: 'num', render: (i) => formatMoney(i.total) },
      { label: 'Status', render: (i) => statusBadge(i.status) },
      { label: '', className: 'actions', render: (i) => link(`/invoices?appointment_id=${i.appointment_id}`, 'Open', { class: 'btn btn-small' }) },
    ],
  })));
}
