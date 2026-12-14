/** Patient self-registration (FR-1.2, UC-01). */
import { CONFIG } from '../../core/config.js';
import { GENDERS, labelOf } from '../../core/domain.js';
import { authService } from '../../services/authService.js';
import { panel } from '../../components/layout.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy,
} from '../../components/forms.js';
import { notify } from '../../components/feedback.js';
import { rules } from '../../utils/validators.js';
import { todayIn } from '../../utils/time.js';
import { h, mount, link } from '../../utils/dom.js';

export default async function render({ container, navigate }) {
  const today = todayIn(CONFIG.timeZone);
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Create account');
  const form = formGrid({ 'aria-label': 'Patient registration' },
    field({ label: 'Full name', name: 'full_name', required: true, full: true, attrs: { autocomplete: 'name', maxlength: 100 } }),
    field({ label: 'Email', name: 'email', type: 'email', required: true, attrs: { autocomplete: 'email' } }),
    field({ label: 'Phone', name: 'phone', type: 'tel', required: true, attrs: { autocomplete: 'tel' } }),
    field({
      label: 'Password', name: 'password', type: 'password', required: true, hint: 'At least 8 characters.', attrs: { autocomplete: 'new-password' },
    }),
    field({ label: 'Confirm password', name: 'password_confirm', type: 'password', required: true, attrs: { autocomplete: 'new-password' } }),
    field({ label: 'Date of birth', name: 'date_of_birth', type: 'date', required: true, attrs: { max: today } }),
    field({
      label: 'Gender', name: 'gender', type: 'select', required: true,
      options: [{ value: '', label: 'Select...' }, ...GENDERS.map((g) => ({ value: g, label: labelOf(g) }))],
    }),
    field({ label: 'Address', name: 'address', full: true, attrs: { autocomplete: 'street-address', maxlength: 255 } }));
  form.append(h('div', { class: 'form-actions' }, submit,
    h('span', { class: 'muted' }, 'Already registered? ', link('/login', 'Log in'))));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, {
      full_name: [rules.required('Full name is required'), rules.maxLength(100)],
      email: [rules.required('Email is required'), rules.email()],
      phone: [rules.required('Phone is required'), rules.phone()],
      password: [rules.required('Password is required'), rules.minLength(8, 'Password must be at least 8 characters')],
      password_confirm: [rules.required('Please repeat the password'), rules.matches('password', 'Passwords do not match')],
      date_of_birth: [rules.required('Date of birth is required'), rules.date(), rules.notFutureDate(today, 'Date of birth cannot be in the future')],
      gender: [rules.required('Gender is required')],
    });
    if (!values) return;
    setBusy(submit, true, 'Creating account...');
    try {
      const { password_confirm: _ignored, ...data } = values;
      await authService.register(data);
      notify('Account created. You can now log in.');
      navigate('/login', { registered: '1', email: values.email });
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });

  mount(container, h('div', { class: 'narrow' },
    panel('Register as a new patient', h('div', {},
      h('p', { class: 'muted' }, 'Hospital staff accounts are created by the administrator. This form is for patients.'),
      form))));
  form.querySelector('input[name="full_name"]').focus();
}
