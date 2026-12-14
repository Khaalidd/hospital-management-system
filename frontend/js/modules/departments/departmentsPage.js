/** Department management (FR-3.1, UC-11). */
import { departmentService } from '../../services/departmentService.js';
import { pageHeader } from '../../components/layout.js';
import { withLoading, notify } from '../../components/feedback.js';
import { dataTable } from '../../components/tables.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy,
} from '../../components/forms.js';
import { rules } from '../../utils/validators.js';
import { h, mount, link } from '../../utils/dom.js';

function openDepartmentForm({ department = null, onSaved }) {
  const isNew = !department;
  const formId = `dept-form-${Date.now()}`;
  const form = formGrid({ id: formId, 'aria-label': 'Department' },
    field({ label: 'Name', name: 'name', required: true, value: department?.name, full: true, attrs: { maxlength: 80 } }),
    field({ label: 'Description', name: 'description', type: 'textarea', value: department?.description, full: true, rows: 3 }));
  const submit = h('button', { type: 'submit', class: 'btn btn-primary', form: formId }, isNew ? 'Add department' : 'Save changes');
  const modal = openModal({ title: isNew ? 'Add department' : `Edit ${department.name}`, body: form });
  modal.element.append(h('div', { class: 'modal-footer' },
    h('button', { type: 'button', class: 'btn', onClick: () => modal.close() }, 'Cancel'), submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, { name: [rules.required('Name is required'), rules.maxLength(80)] });
    if (!values) return;
    setBusy(submit, true);
    try {
      if (isNew) await departmentService.create(values);
      else await departmentService.update(department.id, values);
      notify(isNew ? 'Department added.' : 'Department saved.');
      modal.close();
      onSaved();
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}

export default async function render({ container }) {
  const list = h('div');
  const load = () => withLoading(list, () => departmentService.list(), (departments) => dataTable({
    caption: 'Departments',
    rows: departments,
    emptyText: 'No departments yet.',
    columns: [
      { label: 'Name', render: (d) => h('strong', {}, d.name) },
      { label: 'Description', render: (d) => d.description || h('span', { class: 'muted' }, '—') },
      { label: 'Doctors', className: 'num', render: (d) => link(`/doctors?department_id=${d.id}`, String(d.doctor_count)) },
      {
        label: 'Actions',
        className: 'actions',
        render: (d) => h('div', { class: 'btn-group' },
          h('button', { type: 'button', class: 'btn btn-small', onClick: () => openDepartmentForm({ department: d, onSaved: load }) }, 'Edit'),
          h('button', {
            type: 'button',
            class: 'btn btn-small btn-danger',
            onClick: async () => {
              const yes = await confirmDialog({
                title: 'Delete department',
                message: `Delete the department "${d.name}"? This cannot be undone.`,
                confirmLabel: 'Delete',
                danger: true,
              });
              if (!yes) return;
              try {
                await departmentService.remove(d.id);
                notify('Department deleted.');
                load();
              } catch (error) {
                notify(error.detail || 'The department could not be deleted.', 'error', 7000);
              }
            },
          }, 'Delete')),
      },
    ],
  }));

  mount(container,
    pageHeader('Departments', {
      subtitle: 'A department that still has doctors cannot be deleted.',
      actions: [h('button', { type: 'button', class: 'btn btn-primary', onClick: () => openDepartmentForm({ onSaved: load }) }, 'Add department')],
    }),
    list);
  await load();
}
