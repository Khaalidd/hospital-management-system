/** Login page (FR-1.1, FR-1.6, UC-02). */
import { CONFIG } from '../../core/config.js';
import { labelOf } from '../../core/domain.js';
import { authService } from '../../services/authService.js';
import { panel } from '../../components/layout.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy, formAlert,
} from '../../components/forms.js';
import { notify } from '../../components/feedback.js';
import { dataTable } from '../../components/tables.js';
import { rules } from '../../utils/validators.js';
import { h, mount, link } from '../../utils/dom.js';

export default async function render({ container, query, navigate }) {
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Log in');
  const form = formGrid({ 'aria-label': 'Log in' },
    field({
      label: 'Email', name: 'email', type: 'email', required: true, value: query.email || '', full: true, attrs: { autocomplete: 'username' },
    }),
    field({
      label: 'Password', name: 'password', type: 'password', required: true, full: true, attrs: { autocomplete: 'current-password' },
    }));
  form.append(h('div', { class: 'form-actions' }, submit,
    h('span', { class: 'muted' }, 'New patient? ', link('/register', 'Create an account'))));

  if (query.registered) formAlert(form, 'Your account has been created. Please log in.', 'success');
  if (query.expired) formAlert(form, 'Your session has expired. Please log in again.', 'info');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, {
      email: [rules.required('Email is required'), rules.email()],
      password: [rules.required('Password is required')],
    });
    if (!values) return;
    setBusy(submit, true, 'Logging in...');
    try {
      const user = await authService.login(values.email, values.password);
      notify(`Welcome, ${user.full_name}.`);
      const next = query.next && query.next.startsWith('/') && !query.next.startsWith('/login') ? query.next : '/dashboard';
      const [path, qs = ''] = next.split('?');
      navigate(path, Object.fromEntries(new URLSearchParams(qs)));
    } catch (error) {
      applyApiError(form, error);
      form.querySelector('input[name="password"]').value = '';
    } finally {
      setBusy(submit, false);
    }
  });

  const blocks = [panel('Log in', form)];

  // Test helper: the accounts that the backend's test data creates.
  if (CONFIG.showSeedAccounts) {
    const fill = (acc) => {
      form.querySelector('input[name="email"]').value = acc.email;
      form.querySelector('input[name="password"]').value = acc.password;
      submit.focus();
    };
    blocks.push(panel('Sample accounts (test data)', h('div', {},
      h('p', { class: 'small muted' }, 'These accounts come from the backend\'s test data. Other seeded doctors use doctor2@hms.local to doctor8@hms.local and patients patient2@hms.local to patient5@hms.local with the same passwords.'),
      dataTable({
        columns: [
          { label: 'Role', render: (a) => labelOf(a.role) },
          { label: 'Email', render: (a) => a.email },
          { label: 'Password', render: (a) => a.password },
          { label: '', className: 'actions', render: (a) => h('button', { type: 'button', class: 'btn btn-small', onClick: () => fill(a) }, 'Use') },
        ],
        rows: CONFIG.seedAccounts,
      })), { className: 'seed-accounts' }));
  }

  mount(container, h('div', { class: 'narrow' }, blocks));
  form.querySelector(query.email ? 'input[name="password"]' : 'input[name="email"]').focus();
}
