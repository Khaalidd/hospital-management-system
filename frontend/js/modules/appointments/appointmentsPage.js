/**
 * Appointment list with filters by date, doctor and status, scoped by role
 * (FR-4.7), with status actions (FR-4.4 - FR-4.6).
 */
import { CONFIG } from '../../core/config.js';
import { ROLES, APPOINTMENT_STATUS, labelOf } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { appointmentService } from '../../services/appointmentService.js';
import { doctorService } from '../../services/doctorService.js';
import { pageHeader } from '../../components/layout.js';
import { withLoading } from '../../components/feedback.js';
import { dataTable, pagination, statusBadge } from '../../components/tables.js';
import { toOptions } from '../../components/forms.js';
import { h, mount, link } from '../../utils/dom.js';
import { formatDateTime, doctorName } from '../../utils/format.js';
import { todayIn } from '../../utils/time.js';
import { appointmentActions } from './appointmentActions.js';

const ORDERS = [
  { value: 'desc', label: 'Newest first' },
  { value: 'asc', label: 'Oldest first' },
];

export default async function render({ container, query, user, navigate, refresh }) {
  const isPatient = user.role === ROLES.PATIENT;
  const isDoctor = user.role === ROLES.DOCTOR;
  const filters = {
    date: query.date || '',
    doctor_id: query.doctor_id || '',
    status: query.status || '',
    sort: query.sort || (query.date ? 'asc' : 'desc'),
  };
  const page = Number(query.page) || 1;
  const doctors = isDoctor ? [] : await doctorService.list();

  const form = h('form', {
    class: 'filters',
    'aria-label': 'Filter appointments',
    onSubmit: (e) => {
      e.preventDefault();
      const data = new FormData(form);
      navigate('/appointments', Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])));
    },
  },
  h('div', { class: 'form-row' }, h('label', { for: 'flt-date' }, 'Date'),
    h('input', { id: 'flt-date', type: 'date', name: 'date', value: filters.date })),
  isDoctor ? null : h('div', { class: 'form-row' }, h('label', { for: 'flt-doctor' }, 'Doctor'),
    h('select', { id: 'flt-doctor', name: 'doctor_id' },
      toOptions(doctors, 'id', (d) => `${doctorName(d.full_name)} (${d.department_name})`, 'All doctors')
        .map((o) => h('option', { value: o.value, selected: String(o.value) === filters.doctor_id }, o.label)))),
  h('div', { class: 'form-row' }, h('label', { for: 'flt-status' }, 'Status'),
    h('select', { id: 'flt-status', name: 'status' },
      [{ value: '', label: 'All statuses' }, ...Object.values(APPOINTMENT_STATUS).map((s) => ({ value: s, label: labelOf(s) }))]
        .map((o) => h('option', { value: o.value, selected: o.value === filters.status }, o.label)))),
  h('div', { class: 'form-row' }, h('label', { for: 'flt-sort' }, 'Order'),
    h('select', { id: 'flt-sort', name: 'sort' }, ORDERS.map((o) => h('option', { value: o.value, selected: o.value === filters.sort }, o.label)))),
  h('div', { class: 'btn-group' },
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Apply'),
    h('button', { type: 'button', class: 'btn', onClick: () => navigate('/appointments', { date: todayIn(CONFIG.timeZone) }) }, 'Today'),
    link('/appointments', 'Clear', { class: 'btn' })));

  const results = h('div');
  mount(container,
    pageHeader(isPatient ? 'My appointments' : 'Appointments', {
      subtitle: isDoctor ? 'Your appointments only.' : null,
      actions: can(user, 'appointments.book') ? [link('/appointments/new', 'Book appointment', { class: 'btn btn-primary' })] : [],
    }),
    form,
    results);

  await withLoading(results,
    () => appointmentService.list({ ...filters, page, page_size: CONFIG.pageSize }),
    (data) => h('div', {},
      dataTable({
        caption: 'Appointments',
        rows: data.items,
        emptyText: 'No appointments match these filters.',
        columns: [
          { label: 'Date and time', className: 'nowrap', render: (a) => link(`/appointments/${a.id}`, formatDateTime(a.start_at)) },
          isPatient ? null : {
            label: 'Patient',
            render: (a) => h('span', {}, a.patient.full_name, h('div', { class: 'muted small' }, a.patient.mrn)),
          },
          isDoctor ? null : {
            label: 'Doctor',
            render: (a) => h('span', {}, doctorName(a.doctor.full_name), h('div', { class: 'muted small' }, a.doctor.department_name)),
          },
          { label: 'Reason', render: (a) => a.reason || h('span', { class: 'muted' }, '—') },
          { label: 'Status', render: (a) => statusBadge(a.status) },
          {
            label: 'Actions',
            className: 'actions',
            render: (a) => h('div', { class: 'btn-group' },
              link(`/appointments/${a.id}`, 'Open', { class: 'btn btn-small' }),
              appointmentActions(a, user, () => refresh())),
          },
        ].filter(Boolean),
      }),
      pagination({
        page: data.page,
        pageSize: data.page_size,
        total: data.total,
        onChange: (next) => navigate('/appointments', { ...filters, page: next }),
      })));
}
