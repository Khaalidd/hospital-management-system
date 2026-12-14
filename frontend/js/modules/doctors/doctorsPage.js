/**
 * Doctors by department (FR-3.5) with Admin add / edit (FR-3.2, UC-10)
 * and a link to each doctor's weekly availability (FR-3.3).
 */
import { ROLES } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { doctorService } from '../../services/doctorService.js';
import { departmentService } from '../../services/departmentService.js';
import { userService } from '../../services/userService.js';
import { pageHeader } from '../../components/layout.js';
import { withLoading, notify, alertBox } from '../../components/feedback.js';
import { dataTable, statusBadge } from '../../components/tables.js';
import { openModal } from '../../components/modal.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy, toOptions,
} from '../../components/forms.js';
import { rules } from '../../utils/validators.js';
import { h, mount, link } from '../../utils/dom.js';
import { doctorName, formatMoney } from '../../utils/format.js';

async function openDoctorForm({ doctor = null, departments, onSaved }) {
  const isNew = !doctor;
  let candidates = [];
  if (isNew) {
    // Doctor-role accounts that do not have a profile yet.
    const [users, doctors] = await Promise.all([
      userService.list({ role: 'doctor', status: 'active', page_size: 100 }),
      doctorService.list({ include_inactive: 'true' }),
    ]);
    const linked = new Set(doctors.map((d) => d.user_id));
    candidates = users.items.filter((u) => !linked.has(u.id));
  }

  const formId = `doctor-form-${Date.now()}`;
  const form = formGrid({ id: formId, 'aria-label': isNew ? 'New doctor' : 'Edit doctor' },
    isNew
      ? field({
        label: 'Doctor user account', name: 'user_id', type: 'select', required: true, full: true,
        options: toOptions(candidates, 'id', (u) => `${u.full_name} (${u.email})`, candidates.length ? 'Select account...' : 'No free doctor accounts'),
        hint: 'Create the account first under Staff accounts with the role Doctor.',
      })
      : null,
    field({
      label: 'Department', name: 'department_id', type: 'select', required: true, value: doctor?.department_id,
      options: toOptions(departments, 'id', 'name', 'Select department...'),
    }),
    field({ label: 'Specialization', name: 'specialization', value: doctor?.specialization, attrs: { maxlength: 100 } }),
    field({
      label: 'Consultation fee', name: 'consultation_fee', type: 'number', required: true, value: doctor?.consultation_fee,
      attrs: { min: 0, step: '0.01' },
    }));
  if (isNew && !candidates.length) {
    form.querySelector('.form-alert-slot').append(alertBox(
      'Every doctor account already has a profile. Add a new staff account with the role Doctor first.',
      'info',
    ));
  }

  const submit = h('button', { type: 'submit', class: 'btn btn-primary', form: formId }, isNew ? 'Add doctor' : 'Save changes');
  const modal = openModal({ title: isNew ? 'Add doctor profile' : `Edit ${doctorName(doctor.full_name)}`, body: form, width: 600 });
  const cancel = h('button', { type: 'button', class: 'btn', onClick: () => modal.close() }, 'Cancel');
  modal.element.append(h('div', { class: 'modal-footer' },
    isNew ? link('/users', 'Go to staff accounts', { class: 'btn', onClick: () => modal.close() }) : null, cancel, submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const schema = {
      department_id: [rules.required('Department is required')],
      specialization: [rules.maxLength(100)],
      consultation_fee: [rules.required('Consultation fee is required'), rules.number({ min: 0 }, 'Fee must be 0 or more')],
    };
    if (isNew) schema.user_id = [rules.required('Select the doctor\'s user account')];
    const values = validateForm(form, schema);
    if (!values) return;
    setBusy(submit, true);
    try {
      const saved = isNew ? await doctorService.create(values) : await doctorService.update(doctor.id, values);
      notify(isNew ? `${doctorName(saved.full_name)} added. Now set the weekly availability.` : 'Doctor profile saved.');
      modal.close();
      onSaved(saved, isNew);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}

export default async function render({ container, query, user, navigate, refresh }) {
  const isAdmin = user.role === ROLES.ADMIN;
  const canBook = can(user, 'appointments.book');
  const departments = await departmentService.list();
  const deptId = query.department_id || '';

  const deptSelect = h('select', {
    name: 'department_id',
    'aria-label': 'Department',
    onChange: (e) => navigate('/doctors', { department_id: e.target.value }),
  }, toOptions(departments, 'id', 'name', 'All departments').map((o) => h('option', { value: o.value, selected: String(o.value) === String(deptId) }, o.label)));

  const actions = isAdmin
    ? [h('button', {
      type: 'button',
      class: 'btn btn-primary',
      onClick: () => openDoctorForm({
        departments,
        onSaved: (saved, isNew) => (isNew ? navigate(`/doctors/${saved.id}/schedule`) : refresh()),
      }),
    }, 'Add doctor')]
    : [];

  const results = h('div');
  mount(container,
    pageHeader('Doctors', { subtitle: 'Doctors listed by department.', actions }),
    h('div', { class: 'filters' }, h('div', { class: 'form-row' }, h('label', {}, 'Department'), deptSelect)),
    results);

  await withLoading(results,
    () => doctorService.list({ department_id: deptId, include_inactive: isAdmin ? 'true' : '' }),
    (doctors) => dataTable({
      caption: 'Doctors',
      rows: doctors,
      emptyText: 'No doctors in this department.',
      columns: [
        { label: 'Doctor', render: (d) => h('strong', {}, doctorName(d.full_name)) },
        { label: 'Department', render: (d) => d.department_name },
        { label: 'Specialization', render: (d) => d.specialization || '—' },
        { label: 'Consultation fee', className: 'num', render: (d) => formatMoney(d.consultation_fee) },
        user.role !== ROLES.PATIENT ? { label: 'Contact', render: (d) => h('span', { class: 'small' }, d.phone || '', h('br'), d.email || '') } : null,
        isAdmin ? { label: 'Account', render: (d) => statusBadge(d.is_active ? 'active' : 'inactive') } : null,
        {
          label: 'Actions',
          className: 'actions',
          render: (d) => h('div', { class: 'btn-group' },
            canBook && d.is_active
              ? link(`/appointments/new?department_id=${d.department_id}&doctor_id=${d.id}`, 'Book', { class: 'btn btn-small btn-primary' })
              : null,
            isAdmin ? link(`/doctors/${d.id}/schedule`, 'Availability', { class: 'btn btn-small' }) : null,
            isAdmin ? h('button', {
              type: 'button', class: 'btn btn-small', onClick: () => openDoctorForm({ doctor: d, departments, onSaved: () => refresh() }),
            }, 'Edit') : null),
        },
      ].filter(Boolean),
    }));
}
