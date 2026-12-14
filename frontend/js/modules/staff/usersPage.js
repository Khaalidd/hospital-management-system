/** Staff account management (FR-1.3, FR-1.6): create, edit, deactivate / reactivate. */
import { CONFIG } from '../../core/config.js';
import { ROLES, STAFF_ROLES, labelOf } from '../../core/domain.js';
import { userService } from '../../services/userService.js';
import { pageHeader } from '../../components/layout.js';
import { withLoading, notify } from '../../components/feedback.js';
import { dataTable, pagination, statusBadge } from '../../components/tables.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy,
} from '../../components/forms.js';
import { rules } from '../../utils/validators.js';
import { h, mount, link } from '../../utils/dom.js';
import { formatDate } from '../../utils/format.js';

const ROLE_FILTERS = [
  { value: 'staff', label: 'All staff' },
  ...STAFF_ROLES.map((r) => ({ value: r, label: labelOf(r) })),
  { value: 'patient', label: 'Patient accounts' },
];

function openUserForm({ account = null, onSaved }) {
  const isNew = !account;
  const isPatient = account?.role === ROLES.PATIENT;
  const formId = `user-form-${Date.now()}`;
  const form = formGrid({ id: formId, 'aria-label': isNew ? 'New staff account' : 'Edit account' },
    field({ label: 'Full name', name: 'full_name', required: true, value: account?.full_name, full: true, attrs: { maxlength: 100 } }),
    field({ label: 'Email (login)', name: 'email', type: 'email', required: true, value: account?.email }),
    field({ label: 'Phone', name: 'phone', type: 'tel', value: account?.phone }),
    isPatient ? null : field({
      label: 'Role', name: 'role', type: 'select', required: true, value: account?.role,
      options: [{ value: '', label: 'Select...' }, ...STAFF_ROLES.map((r) => ({ value: r, label: labelOf(r) }))],
      hint: 'A doctor account also needs a doctor profile (Doctors page).',
    }),
    field({
      label: isNew ? 'Initial password' : 'New password',
      name: 'password',
      type: 'password',
      required: isNew,
      hint: isNew ? 'At least 8 characters. Ask the user to change it after the first login.' : 'Leave empty to keep the current password.',
      attrs: { autocomplete: 'new-password' },
    }));

  const submit = h('button', { type: 'submit', class: 'btn btn-primary', form: formId }, isNew ? 'Create account' : 'Save changes');
  const modal = openModal({ title: isNew ? 'New staff account' : `Edit ${account.full_name}`, body: form, width: 600 });
  modal.element.append(h('div', { class: 'modal-footer' },
    h('button', { type: 'button', class: 'btn', onClick: () => modal.close() }, 'Cancel'), submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const schema = {
      full_name: [rules.required('Full name is required'), rules.maxLength(100)],
      email: [rules.required('Email is required'), rules.email()],
      phone: [rules.phone()],
      password: isNew
        ? [rules.required('Initial password is required'), rules.minLength(8, 'Password must be at least 8 characters')]
        : [rules.minLength(8, 'Password must be at least 8 characters')],
    };
    if (!isPatient) schema.role = [rules.required('Role is required')];
    const values = validateForm(form, schema);
    if (!values) return;
    if (!values.password) delete values.password;
    setBusy(submit, true);
    try {
      const saved = isNew ? await userService.create(values) : await userService.update(account.id, values);
      notify(isNew ? `Account created for ${saved.full_name}.` : 'Account saved.');
      modal.close();
      onSaved(saved);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}

export default async function render({ container, query, user, navigate, refresh }) {
  const filters = { role: query.role || 'staff', status: query.status || '', q: query.q || '' };
  const page = Number(query.page) || 1;

  const filterForm = h('form', {
    class: 'filters',
    'aria-label': 'Filter accounts',
    onSubmit: (e) => {
      e.preventDefault();
      navigate('/users', Object.fromEntries(new FormData(filterForm)));
    },
  },
  h('div', { class: 'form-row grow' }, h('label', { for: 'usr-q' }, 'Name, email or phone'),
    h('input', { id: 'usr-q', type: 'search', name: 'q', value: filters.q })),
  h('div', { class: 'form-row' }, h('label', { for: 'usr-role' }, 'Role'),
    h('select', { id: 'usr-role', name: 'role' }, ROLE_FILTERS.map((o) => h('option', { value: o.value, selected: o.value === filters.role }, o.label)))),
  h('div', { class: 'form-row' }, h('label', { for: 'usr-status' }, 'Status'),
    h('select', { id: 'usr-status', name: 'status' }, [
      { value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Disabled' },
    ].map((o) => h('option', { value: o.value, selected: o.value === filters.status }, o.label)))),
  h('div', { class: 'btn-group' },
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Apply'),
    link('/users', 'Clear', { class: 'btn' })));

  async function setActive(account, active) {
    const yes = await confirmDialog({
      title: active ? 'Enable account' : 'Disable account',
      message: active
        ? `Allow ${account.full_name} to log in again?`
        : `Disable ${account.full_name}? The user will not be able to log in until the account is enabled again.`,
      confirmLabel: active ? 'Enable' : 'Disable',
      danger: !active,
    });
    if (!yes) return;
    try {
      await userService.update(account.id, { is_active: active });
      notify(active ? 'Account enabled.' : 'Account disabled.');
      refresh();
    } catch (error) {
      notify(error.detail || 'The account could not be changed.', 'error', 7000);
    }
  }

  const results = h('div');
  mount(container,
    pageHeader('Staff accounts', {
      subtitle: 'Admin, doctor and receptionist logins. Patients register themselves or at reception.',
      actions: [h('button', { type: 'button', class: 'btn btn-primary', onClick: () => openUserForm({ onSaved: () => refresh() }) }, 'New staff account')],
    }),
    filterForm,
    results);

  await withLoading(results, () => userService.list({ ...filters, page, page_size: CONFIG.pageSize }), (data) => h('div', {},
    dataTable({
      caption: 'Accounts',
      rows: data.items,
      emptyText: 'No accounts match these filters.',
      columns: [
        { label: 'Name', render: (u) => h('strong', {}, u.full_name) },
        { label: 'Email', render: (u) => u.email },
        { label: 'Phone', className: 'nowrap', render: (u) => u.phone || '—' },
        { label: 'Role', render: (u) => labelOf(u.role) },
        { label: 'Status', render: (u) => statusBadge(u.is_active ? 'active' : 'inactive') },
        { label: 'Created', className: 'nowrap', render: (u) => formatDate(u.created_at) },
        {
          label: 'Actions',
          className: 'actions',
          render: (u) => h('div', { class: 'btn-group' },
            h('button', { type: 'button', class: 'btn btn-small', onClick: () => openUserForm({ account: u, onSaved: () => refresh() }) }, 'Edit'),
            u.id === user.id ? null : h('button', {
              type: 'button',
              class: `btn btn-small ${u.is_active ? 'btn-danger' : 'btn-success'}`,
              onClick: () => setActive(u, !u.is_active),
            }, u.is_active ? 'Disable' : 'Enable')),
        },
      ],
    }),
    pagination({
      page: data.page, pageSize: data.page_size, total: data.total, onChange: (next) => navigate('/users', { ...filters, page: next }),
    })));
}
