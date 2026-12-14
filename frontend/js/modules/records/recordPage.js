/**
 * Medical record and prescription view with a clean printable layout
 * (FR-5.3, FR-5.5) and editing by the author within 24 hours (FR-5.4).
 */
import { CONFIG } from '../../core/config.js';
import { ROLES, labelOf } from '../../core/domain.js';
import { recordService } from '../../services/recordService.js';
import { pageHeader } from '../../components/layout.js';
import { openModal } from '../../components/modal.js';
import { notify, alertBox } from '../../components/feedback.js';
import { h, mount, link } from '../../utils/dom.js';
import {
  formatDate, formatDateTime, formatPlainDate, doctorName, ageFrom,
} from '../../utils/format.js';
import { recordForm } from './recordForm.js';

function section(title, text) {
  return h('div', { class: 'mb-1' }, h('h3', {}, title), h('p', {}, text || h('span', { class: 'muted' }, 'Not recorded')));
}

export default async function render({
  container, params, user, refresh,
}) {
  const record = await recordService.get(params.id);
  const isAuthor = user.role === ROLES.DOCTOR && record.created_by === user.id;
  const editable = isAuthor && new Date() < new Date(record.editable_until);

  const actions = [h('button', { type: 'button', class: 'btn btn-primary', onClick: () => globalThis.print() }, 'Print')];
  if (editable) {
    actions.push(h('button', {
      type: 'button',
      class: 'btn',
      onClick: () => {
        const modal = openModal({
          title: 'Edit medical record',
          width: 860,
          body: recordForm({
            record,
            submitLabel: 'Save changes',
            save: (data) => recordService.update(record.id, data),
            onSaved: () => {
              modal.close();
              notify('Medical record updated.');
              refresh();
            },
          }),
        });
      },
    }, 'Edit'));
  }

  const back = user.role === ROLES.PATIENT
    ? { path: '/profile?tab=records', label: 'My medical records' }
    : { path: `/appointments/${record.appointment.id}`, label: 'Appointment' };

  mount(container,
    pageHeader('Medical record and prescription', { subtitle: `Visit on ${formatDateTime(record.appointment.start_at)}`, actions, back }),
    isAuthor
      ? h('div', { class: 'no-print' }, alertBox(editable
        ? `You can edit this record until ${formatDateTime(record.editable_until)} (${CONFIG.recordEditWindowHours} hours after it was written).`
        : 'This record is read-only: the 24-hour editing period has ended.', 'info'))
      : null,
    h('article', { class: 'prescription' },
      h('div', { class: 'prescription-head' },
        h('div', {},
          h('strong', {}, CONFIG.appName),
          h('div', {}, record.doctor.department_name),
          h('div', {}, `${doctorName(record.doctor.full_name)} · ${record.doctor.specialization || 'General'}`)),
        h('div', { class: 'text-right' },
          h('div', {}, `Record #${record.id}`),
          h('div', {}, `Date: ${formatDate(record.appointment.start_at)}`))),
      h('table', { class: 'detail-table mb-1' }, h('tbody', {},
        h('tr', {}, h('th', {}, 'Patient'), h('td', {}, `${record.patient.full_name} (${record.patient.mrn})`)),
        h('tr', {}, h('th', {}, 'Date of birth'), h('td', {},
          `${formatPlainDate(record.patient.date_of_birth)} · age ${ageFrom(record.patient.date_of_birth)} · ${labelOf(record.patient.gender)}`)))),
      section('Symptoms', record.symptoms),
      section('Diagnosis', record.diagnosis),
      section('Notes', record.notes),
      h('div', { class: 'rx', 'aria-hidden': 'true' }, 'Rx'),
      record.items.length
        ? h('table', { class: 'data-table' },
          h('thead', {}, h('tr', {}, ['#', 'Medicine', 'Dosage', 'Frequency', 'Duration'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, record.items.map((item, i) => h('tr', {},
            h('td', {}, String(i + 1)), h('td', {}, item.medicine), h('td', {}, item.dosage),
            h('td', {}, item.frequency), h('td', {}, item.duration)))))
        : h('p', { class: 'muted' }, 'No medicines prescribed.'),
      h('p', { class: 'mt-2' }, `Written by ${doctorName(record.author_name)} on ${formatDateTime(record.created_at)}.`),
      h('p', { class: 'mt-2' }, 'Signature: ______________________')),
    user.role === ROLES.DOCTOR
      ? h('p', { class: 'no-print mt-1' }, link(`/patients/${record.patient.id}?tab=records`, 'See all records of this patient'))
      : null);
}
