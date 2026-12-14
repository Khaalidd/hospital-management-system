/**
 * Medical record form with prescription lines (FR-5.1, FR-5.2).
 * Used to write a new record and to edit one within 24 hours (FR-5.4).
 */
import {
  field, formGrid, validateForm, applyApiError, setBusy, formAlert,
} from '../../components/forms.js';
import { itemsEditor } from '../../components/itemsEditor.js';
import { rules } from '../../utils/validators.js';
import { h } from '../../utils/dom.js';

const ITEM_RULES = {
  medicine: [rules.required('Medicine is required'), rules.maxLength(100)],
  dosage: [rules.required('Dosage is required'), rules.maxLength(50)],
  frequency: [rules.required('Frequency is required'), rules.maxLength(50)],
  duration: [rules.required('Duration is required'), rules.maxLength(50)],
};

/**
 * @param record  existing record (edit) or null (new)
 * @param save    async (payload) => saved record
 * @param onSaved called with the saved record
 */
export function recordForm({ record = null, save, onSaved, submitLabel = 'Save medical record', id }) {
  const editor = itemsEditor({
    caption: 'Prescription',
    addLabel: 'Add medicine',
    items: record?.items || [],
    minRows: record?.items?.length ? 0 : 1,
    columns: [
      { name: 'medicine', label: 'Medicine', placeholder: 'e.g. Paracetamol 500 mg', rules: ITEM_RULES.medicine, attrs: { maxlength: 100 } },
      { name: 'dosage', label: 'Dosage', placeholder: 'e.g. 1 tablet', rules: ITEM_RULES.dosage, attrs: { maxlength: 50 } },
      { name: 'frequency', label: 'Frequency', placeholder: 'e.g. Every 8 hours', rules: ITEM_RULES.frequency, attrs: { maxlength: 50 } },
      { name: 'duration', label: 'Duration', placeholder: 'e.g. 5 days', rules: ITEM_RULES.duration, attrs: { maxlength: 50 } },
    ],
  });

  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel);
  const form = formGrid({ id, 'aria-label': 'Medical record' },
    field({ label: 'Symptoms', name: 'symptoms', type: 'textarea', value: record?.symptoms, full: true, rows: 2 }),
    field({ label: 'Diagnosis', name: 'diagnosis', type: 'textarea', required: true, value: record?.diagnosis, full: true, rows: 2 }),
    field({ label: 'Notes', name: 'notes', type: 'textarea', value: record?.notes, full: true, rows: 2 }),
    h('h3', { class: 'form-section-title' }, 'Prescription'),
    h('div', { class: 'form-row-full' }, editor.element,
      h('p', { class: 'form-hint' }, 'Leave the prescription empty if no medicine is needed. Empty lines are ignored.')));
  form.append(h('div', { class: 'form-actions' }, submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, {
      diagnosis: [rules.required('Diagnosis is required'), rules.maxLength(2000)],
      symptoms: [rules.maxLength(2000)],
      notes: [rules.maxLength(2000)],
    });
    if (!values) return;
    const itemError = editor.validateItems();
    if (itemError) {
      formAlert(form, itemError);
      return;
    }
    setBusy(submit, true);
    try {
      const saved = await save({
        symptoms: values.symptoms, diagnosis: values.diagnosis, notes: values.notes, items: editor.getItems(),
      });
      onSaved(saved);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
  return form;
}
