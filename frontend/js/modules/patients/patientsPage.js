/** Patient list with search and "Add patient" (FR-2.1, FR-2.3). */
import { CONFIG } from '../../core/config.js';
import { labelOf } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { patientService } from '../../services/patientService.js';
import { pageHeader } from '../../components/layout.js';
import { withLoading } from '../../components/feedback.js';
import { dataTable, pagination } from '../../components/tables.js';
import { h, mount, link } from '../../utils/dom.js';
import { formatPlainDate, ageFrom } from '../../utils/format.js';
import { openPatientForm } from './patientForm.js';

export default async function render({ container, query, user, navigate }) {
  const page = Number(query.page) || 1;
  const q = query.q || '';
  const canCreate = can(user, 'patients.create');
  const canBook = can(user, 'appointments.book');

  const addPatient = () => openPatientForm({ onSaved: (p) => navigate(`/patients/${p.id}`) });
  const searchInput = h('input', {
    type: 'search', name: 'q', value: q, placeholder: 'Name, MRN or phone', 'aria-label': 'Search patients',
  });
  const searchForm = h('form', {
    class: 'filters',
    role: 'search',
    onSubmit: (e) => {
      e.preventDefault();
      navigate('/patients', { q: searchInput.value.trim() });
    },
  },
  h('div', { class: 'form-row grow' }, h('label', {}, 'Search patients'), searchInput),
  h('button', { type: 'submit', class: 'btn btn-primary' }, 'Search'),
  q ? link('/patients', 'Clear', { class: 'btn' }) : null);

  const results = h('div');
  mount(container,
    pageHeader('Patients', {
      subtitle: 'Search by name, MRN or phone number.',
      actions: canCreate ? [h('button', { type: 'button', class: 'btn btn-primary', onClick: addPatient }, 'Add patient')] : [],
    }),
    searchForm,
    results);

  if (query.new && canCreate) {
    // Open the form once; drop ?new=1 from the address without reloading the page.
    globalThis.history.replaceState(null, '', q ? `#/patients?q=${encodeURIComponent(q)}` : '#/patients');
    addPatient();
  }

  await withLoading(results, () => patientService.list({ q, page, page_size: CONFIG.pageSize }), (data) => h('div', {},
    dataTable({
      caption: 'Patients',
      rows: data.items,
      emptyText: q ? `No patients match "${q}".` : 'No patients registered yet.',
      columns: [
        { label: 'MRN', className: 'nowrap', render: (p) => p.mrn },
        { label: 'Name', render: (p) => link(`/patients/${p.id}`, p.full_name) },
        { label: 'Date of birth', className: 'nowrap', render: (p) => `${formatPlainDate(p.date_of_birth)} (${ageFrom(p.date_of_birth)})` },
        { label: 'Gender', render: (p) => labelOf(p.gender) },
        { label: 'Phone', className: 'nowrap', render: (p) => p.phone },
        { label: 'Login account', render: (p) => (p.has_account ? 'Yes' : 'No') },
        {
          label: 'Actions',
          className: 'actions',
          render: (p) => h('div', { class: 'btn-group' },
            link(`/patients/${p.id}`, 'View', { class: 'btn btn-small' }),
            canBook ? link(`/appointments/new?patient_id=${p.id}`, 'Book', { class: 'btn btn-small' }) : null),
        },
      ],
    }),
    pagination({
      page: data.page, pageSize: data.page_size, total: data.total, onChange: (next) => navigate('/patients', { q, page: next }),
    })));
  if (!query.new) searchInput.focus();
}
