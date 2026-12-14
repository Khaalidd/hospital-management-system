/**
 * My profile (route /profile): own details, change password (FR-1.5),
 * a patient's contact details (FR-2.4) and "My medical records" (FR-5.3, UC-07).
 */
import { ROLES, labelOf } from '../../core/domain.js';
import { authService } from '../../services/authService.js';
import { patientService } from '../../services/patientService.js';
import { recordService } from '../../services/recordService.js';
import { pageHeader, panel, detailList } from '../../components/layout.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy, clearErrors,
} from '../../components/forms.js';
import { notify, withLoading } from '../../components/feedback.js';
import { dataTable } from '../../components/tables.js';
import { rules } from '../../utils/validators.js';
import { h, mount, link } from '../../utils/dom.js';
import {
  formatDate, formatPlainDate, doctorName, ageFrom,
} from '../../utils/format.js';

function tabs(active, isPatient) {
  const items = [['details', 'My details'], ['password', 'Change password']];
  if (isPatient) items.push(['records', 'My medical records']);
  return h('nav', { class: 'tabs', 'aria-label': 'Profile sections' }, items.map(([key, label]) => link(
    key === 'details' ? '/profile' : `/profile?tab=${key}`,
    label,
    { class: `tab${active === key ? ' active' : ''}`, 'aria-current': active === key ? 'page' : null },
  )));
}

function contactForm(patient, onSaved) {
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save contact details');
  const form = formGrid({ 'aria-label': 'Contact details' },
    field({ label: 'Phone', name: 'phone', type: 'tel', required: true, value: patient.phone }),
    field({ label: 'Address', name: 'address', value: patient.address || '', attrs: { maxlength: 255 } }));
  form.append(h('div', { class: 'form-actions' }, submit));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, { phone: [rules.required('Phone is required'), rules.phone()], address: [rules.maxLength(255)] });
    if (!values) return;
    setBusy(submit, true);
    try {
      const updated = await patientService.update(patient.id, values);
      notify('Contact details saved.');
      onSaved(updated);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
  return form;
}

function passwordForm() {
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Change password');
  const form = formGrid({ 'aria-label': 'Change password' },
    field({ label: 'Current password', name: 'current_password', type: 'password', required: true, full: true, attrs: { autocomplete: 'current-password' } }),
    field({ label: 'New password', name: 'new_password', type: 'password', required: true, hint: 'At least 8 characters.', attrs: { autocomplete: 'new-password' } }),
    field({ label: 'Repeat new password', name: 'repeat_password', type: 'password', required: true, attrs: { autocomplete: 'new-password' } }));
  form.append(h('div', { class: 'form-actions' }, submit));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, {
      current_password: [rules.required('Current password is required')],
      new_password: [rules.required('New password is required'), rules.minLength(8, 'Password must be at least 8 characters')],
      repeat_password: [rules.required('Please repeat the new password'), rules.matches('new_password', 'Passwords do not match')],
    });
    if (!values) return;
    setBusy(submit, true);
    try {
      await authService.changePassword(values.current_password, values.new_password);
      form.reset();
      clearErrors(form);
      notify('Your password has been changed.');
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
  return form;
}

export default async function render({ container, query, user }) {
  const isPatient = user.role === ROLES.PATIENT;
  const tab = ['password', 'records'].includes(query.tab) && (query.tab !== 'records' || isPatient) ? query.tab : 'details';
  const body = h('div');
  mount(container,
    pageHeader(tab === 'records' ? 'My medical records' : 'My profile', { subtitle: `${user.full_name} · ${labelOf(user.role)}` }),
    tabs(tab, isPatient),
    body);

  if (tab === 'password') {
    mount(body, h('div', { class: 'medium' }, panel('Change password', passwordForm())));
    return;
  }

  if (tab === 'records') {
    await withLoading(body, () => recordService.listForPatient(), (records) => panel('Medical records', dataTable({
      caption: 'My medical records',
      emptyText: 'You have no medical records yet. Records appear after a completed visit.',
      rows: records,
      columns: [
        { label: 'Visit date', className: 'nowrap', render: (r) => formatDate(r.appointment.start_at) },
        { label: 'Doctor', render: (r) => doctorName(r.doctor.full_name) },
        { label: 'Department', render: (r) => r.doctor.department_name },
        { label: 'Diagnosis', render: (r) => r.diagnosis },
        { label: 'Prescription', render: (r) => (r.items.length ? `${r.items.length} item(s)` : 'None') },
        { label: '', className: 'actions', render: (r) => link(`/records/${r.id}`, 'View / print', { class: 'btn btn-small' }) },
      ],
    })));
    return;
  }

  await withLoading(body,
    async () => {
      const me = await authService.refreshCurrentUser();
      const patient = me.patient_id ? await patientService.get(me.patient_id) : null;
      return { me, patient };
    },
    ({ me, patient }) => {
      const account = panel('Account', detailList([
        ['Name', me.full_name],
        ['Email', me.email],
        ['Phone', me.phone],
        ['Role', labelOf(me.role)],
        ['Account status', me.is_active ? 'Active' : 'Disabled'],
      ]));
      if (!patient) {
        return h('div', { class: 'grid-2' }, account,
          panel('Changes to your details', h('p', {}, 'Name, email and role are managed by the hospital administrator. Contact them if your details are wrong.')));
      }
      const patientBox = h('div');
      const showPatient = (p) => mount(patientBox,
        panel('Patient details', detailList([
          ['MRN', p.mrn],
          ['Full name', p.full_name],
          ['Date of birth', `${formatPlainDate(p.date_of_birth)} (age ${ageFrom(p.date_of_birth)})`],
          ['Gender', labelOf(p.gender)],
          ['Phone', p.phone],
          ['Address', p.address],
        ])),
        panel('Update contact details', h('div', {},
          h('p', { class: 'small muted' }, 'You can change your phone and address. For other changes, please contact reception.'),
          contactForm(p, showPatient)), { className: 'mt-2' }));
      showPatient(patient);
      return h('div', { class: 'grid-2' }, account, patientBox);
    });
}
