/**
 * Add / edit patient dialog (FR-2.1, FR-2.4, UC-08).
 * A login account for the patient is optional. A duplicate phone number is a
 * warning: staff can confirm and continue.
 */
import { CONFIG } from '../../core/config.js';
import { GENDERS, labelOf } from '../../core/domain.js';
import { patientService } from '../../services/patientService.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy,
} from '../../components/forms.js';
import { notify } from '../../components/feedback.js';
import { rules } from '../../utils/validators.js';
import { todayIn } from '../../utils/time.js';
import { h } from '../../utils/dom.js';

export function openPatientForm({ patient = null, onSaved }) {
  const today = todayIn(CONFIG.timeZone);
  const isNew = !patient;
  const p = patient || {};
  const formId = `patient-form-${Date.now()}`;

  const accountFields = h('div', { class: 'form-grid hidden' },
    field({ label: 'Login email', name: 'account_email', type: 'email' }),
    field({ label: 'Initial password', name: 'account_password', type: 'password', hint: 'At least 8 characters. Give it to the patient.' }));
  const accountToggle = h('input', { type: 'checkbox', name: 'create_account' });
  accountToggle.addEventListener('change', () => accountFields.classList.toggle('hidden', !accountToggle.checked));

  const form = formGrid({ id: formId, 'aria-label': isNew ? 'New patient' : 'Edit patient' },
    field({ label: 'Full name', name: 'full_name', required: true, value: p.full_name, full: true, attrs: { maxlength: 100 } }),
    field({ label: 'Date of birth', name: 'date_of_birth', type: 'date', required: true, value: p.date_of_birth, attrs: { max: today } }),
    field({
      label: 'Gender', name: 'gender', type: 'select', required: true, value: p.gender,
      options: [{ value: '', label: 'Select...' }, ...GENDERS.map((g) => ({ value: g, label: labelOf(g) }))],
    }),
    field({ label: 'Phone', name: 'phone', type: 'tel', required: true, value: p.phone }),
    field({ label: 'Address', name: 'address', value: p.address, attrs: { maxlength: 255 } }));

  if (isNew) {
    form.append(h('div', { class: 'mt-1' },
      h('label', { class: 'checkbox-row' }, accountToggle, 'Also create a login account for this patient (optional)'),
      accountFields));
  }

  const submit = h('button', { type: 'submit', class: 'btn btn-primary', form: formId }, isNew ? 'Register patient' : 'Save changes');
  const cancel = h('button', { type: 'button', class: 'btn' }, 'Cancel');
  const modal = openModal({
    title: isNew ? 'Register new patient' : `Edit patient ${p.mrn}`,
    body: form,
    width: 620,
  });
  modal.element.append(h('div', { class: 'modal-footer' }, cancel, submit));
  cancel.addEventListener('click', () => modal.close());

  async function save(values, confirmDuplicate = false) {
    const data = {
      full_name: values.full_name,
      date_of_birth: values.date_of_birth,
      gender: values.gender,
      phone: values.phone,
      address: values.address,
    };
    if (isNew && values.create_account) {
      data.account_email = values.account_email;
      data.account_password = values.account_password;
    }
    if (confirmDuplicate) data.confirm_duplicate_phone = true;
    return isNew ? patientService.create(data) : patientService.update(p.id, data);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const schema = {
      full_name: [rules.required('Full name is required'), rules.maxLength(100)],
      date_of_birth: [rules.required('Date of birth is required'), rules.date(), rules.notFutureDate(today, 'Date of birth cannot be in the future')],
      gender: [rules.required('Gender is required')],
      phone: [rules.required('Phone is required'), rules.phone()],
    };
    if (isNew && accountToggle.checked) {
      schema.account_email = [rules.required('Login email is required'), rules.email()];
      schema.account_password = [rules.required('Initial password is required'), rules.minLength(8, 'Password must be at least 8 characters')];
    }
    const values = validateForm(form, schema);
    if (!values) return;
    setBusy(submit, true);
    try {
      let saved;
      try {
        saved = await save(values);
      } catch (error) {
        if (error.code !== 'duplicate_phone') throw error;
        const goOn = await confirmDialog({
          title: 'Possible duplicate patient',
          message: `${error.detail} Register this patient anyway?`,
          confirmLabel: 'Register anyway',
          cancelLabel: 'Go back',
        });
        if (!goOn) return;
        saved = await save(values, true);
      }
      notify(isNew ? `Patient registered with MRN ${saved.mrn}.` : 'Patient details saved.');
      modal.close();
      onSaved(saved);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}
