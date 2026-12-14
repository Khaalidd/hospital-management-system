/** Role-specific dashboard (M7: FR-7.1 - FR-7.4). */
import { ROLES } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { dashboardService } from '../../services/dashboardService.js';
import { pageHeader, panel } from '../../components/layout.js';
import { withLoading } from '../../components/feedback.js';
import { dataTable, statusBadge } from '../../components/tables.js';
import { h, mount, link } from '../../utils/dom.js';
import {
  formatTime, formatDateTime, formatLongDate, formatMoney, doctorName,
} from '../../utils/format.js';
import { appointmentActions } from '../appointments/appointmentActions.js';

function stat(label, value, ...notes) {
  return h('div', { class: 'stat' },
    h('div', { class: 'stat-label' }, label),
    h('div', { class: 'stat-value' }, String(value)),
    notes.length ? h('div', { class: 'stat-note' }, notes) : null);
}

function appointmentTable(rows, user, reload, { showDoctor = true, showDate = false, emptyText }) {
  return dataTable({
    caption: 'Appointments',
    rows,
    emptyText,
    columns: [
      { label: showDate ? 'Date and time' : 'Time', className: 'nowrap', render: (a) => (showDate ? formatDateTime(a.start_at) : formatTime(a.start_at)) },
      user.role !== ROLES.PATIENT ? { label: 'Patient', render: (a) => h('span', {}, a.patient.full_name, h('span', { class: 'muted small' }, ` ${a.patient.mrn}`)) } : null,
      showDoctor ? { label: 'Doctor', render: (a) => h('span', {}, doctorName(a.doctor.full_name), h('div', { class: 'muted small' }, a.doctor.department_name)) } : null,
      { label: 'Reason', render: (a) => a.reason || h('span', { class: 'muted' }, '—') },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      {
        label: 'Actions',
        className: 'actions',
        render: (a) => h('div', { class: 'btn-group' },
          link(`/appointments/${a.id}`, 'Open', { class: 'btn btn-small' }),
          appointmentActions(a, user, reload)),
      },
    ].filter(Boolean),
  });
}

function quickPatientSearch(navigate) {
  const input = h('input', {
    type: 'search', name: 'q', placeholder: 'Name, MRN or phone', 'aria-label': 'Search patients',
  });
  return h('form', {
    class: 'filters',
    role: 'search',
    onSubmit: (e) => {
      e.preventDefault();
      navigate('/patients', { q: input.value.trim() });
    },
  },
  h('div', { class: 'form-row grow' }, h('label', {}, 'Quick patient search'), input),
  h('button', { type: 'submit', class: 'btn btn-primary' }, 'Search'),
  link('/patients?new=1', 'Register patient', { class: 'btn' }));
}

export default async function render({ container, user, navigate }) {
  const body = h('div');
  const actions = [];
  if (can(user, 'appointments.book')) actions.push(link('/appointments/new', 'Book appointment', { class: 'btn btn-primary' }));
  mount(container, pageHeader('Dashboard', { subtitle: `Welcome, ${user.role === ROLES.DOCTOR ? doctorName(user.full_name) : user.full_name}`, actions }), body);

  const load = () => withLoading(body, () => dashboardService.get(), (data) => {
    const reload = () => load();
    const todayTitle = `Today's appointments — ${formatLongDate(data.today)}`;
    const c = data.counts;

    if (data.role === ROLES.ADMIN) {
      return h('div', {},
        h('div', { class: 'stats' },
          stat('Patients', c.patients, link('/patients', 'View patients')),
          stat('Active doctors', c.doctors, link('/doctors', 'View doctors')),
          stat('Appointments today', c.appointments_today, link('/appointments', 'View appointments')),
          stat('Unpaid invoices', formatMoney(c.unpaid_total), `${c.unpaid_invoices} invoice(s) · `, link('/invoices?status=unpaid', 'View')),
          stat('Active staff accounts', c.staff_accounts, link('/users', 'Manage accounts'))),
        panel(todayTitle, appointmentTable(data.today_appointments, user, reload, { emptyText: 'No appointments today.' })));
    }

    if (data.role === ROLES.RECEPTIONIST) {
      return h('div', {},
        h('div', { class: 'stats' },
          stat('Appointments today', c.appointments_today),
          stat('Waiting for confirmation', c.pending_today),
          stat('Unpaid invoices', formatMoney(c.unpaid_total), link('/invoices?status=unpaid', `${c.unpaid_invoices} invoice(s)`))),
        quickPatientSearch(navigate),
        panel(todayTitle, appointmentTable(data.today_appointments, user, reload, { emptyText: 'No appointments today.' })));
    }

    if (data.role === ROLES.DOCTOR) {
      return h('div', {},
        h('div', { class: 'stats' },
          stat('Appointments today', c.appointments_today),
          stat('Waiting for confirmation', c.pending_today),
          stat('Completed today', c.completed_today),
          stat('Earlier visits to close', c.open_past)),
        panel(todayTitle, appointmentTable(data.today_appointments, user, reload, { showDoctor: false, emptyText: 'You have no appointments today.' })),
        data.open_past_appointments.length
          ? panel('Earlier confirmed visits not yet closed', appointmentTable(data.open_past_appointments, user, reload, { showDoctor: false, showDate: true }), { className: 'mt-2' })
          : null);
    }

    return h('div', {},
      h('div', { class: 'stats' },
        stat('Upcoming appointments', c.upcoming),
        stat('Medical records', c.records, link('/profile?tab=records', 'View records')),
        stat('Unpaid invoices', c.unpaid_invoices, link('/invoices', 'View invoices'))),
      panel('My upcoming appointments', appointmentTable(data.upcoming_appointments, user, reload, {
        showDate: true, emptyText: 'You have no upcoming appointments.',
      }), { actions: [link('/appointments/new', 'Book appointment', { class: 'btn btn-small btn-primary' })] }));
  });

  await load();
}
