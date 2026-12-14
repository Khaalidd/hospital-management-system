/**
 * Form building blocks with inline validation messages (SRS 8.1 UI rules).
 */
import { h } from '../utils/dom.js';
import { validate, hasErrors } from '../utils/validators.js';
import { alertBox } from './feedback.js';

let fieldCounter = 0;

/**
 * A labelled form field.
 * type: text | email | password | tel | date | time | number | select | textarea
 * options (select): [{ value, label }]
 */
export function field({
  label, name, type = 'text', value = '', required = false, options = [], placeholder = '',
  hint = '', rows = 3, attrs = {}, full = false,
}) {
  fieldCounter += 1;
  const id = `f-${name}-${fieldCounter}`;
  const errorId = `${id}-error`;
  const common = {
    id, name, required, 'aria-describedby': errorId, ...attrs,
  };
  let control;
  if (type === 'select') {
    control = h('select', common,
      options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label)));
  } else if (type === 'textarea') {
    control = h('textarea', { ...common, rows, placeholder }, value ?? '');
  } else {
    control = h('input', {
      ...common, type, value: value ?? '', placeholder,
    });
  }
  return h('div', { class: `form-row${full ? ' form-row-full' : ''}`, dataset: { field: name } },
    h('label', { for: id }, label, required ? h('span', { class: 'required', 'aria-hidden': 'true' }, ' *') : null),
    control,
    hint ? h('div', { class: 'form-hint' }, hint) : null,
    h('div', { class: 'form-error', id: errorId }));
}

/** Reads named controls into an object (strings trimmed, unchecked boxes false). */
export function readForm(form) {
  const values = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.closest('.items-editor')) continue;
    if (el.type === 'checkbox') values[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) values[el.name] = el.value; }
    else values[el.name] = typeof el.value === 'string' ? el.value.trim() : el.value;
  }
  return values;
}

export function clearErrors(form) {
  form.querySelectorAll('.form-error').forEach((el) => { el.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  form.querySelectorAll(':scope > .alert, .form-alert-slot > .alert').forEach((el) => el.remove());
}

/** Writes { field: message } under each field; returns true if any were shown. */
export function showErrors(form, errors) {
  let first = null;
  for (const [name, message] of Object.entries(errors || {})) {
    const row = form.querySelector(`[data-field="${CSS.escape(name)}"]`);
    if (!row) continue;
    const control = row.querySelector('input, select, textarea');
    row.querySelector('.form-error').textContent = message;
    if (control) {
      control.setAttribute('aria-invalid', 'true');
      if (!first) first = control;
    }
  }
  if (first) first.focus();
  return Boolean(first);
}

/** Shows a message box at the top of the form. */
export function formAlert(form, message, type = 'error') {
  const slot = form.querySelector('.form-alert-slot') || form;
  slot.querySelector(':scope > .alert')?.remove();
  slot.prepend(alertBox(message, type));
}

/** Client-side check before sending; returns the values or null when invalid. */
export function validateForm(form, schema) {
  clearErrors(form);
  const values = readForm(form);
  const errors = validate(values, schema);
  if (hasErrors(errors)) {
    showErrors(form, errors);
    return null;
  }
  return values;
}

/** Shows an API error on the form: field messages inline, the rest at the top. */
export function applyApiError(form, error) {
  const shown = error.fields ? showErrors(form, error.fields) : false;
  if (!shown || !error.fields) formAlert(form, error.detail || 'Request failed');
}

/** Disables a button while a request runs. */
export function setBusy(button, busy, busyText = 'Saving...') {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.label || button.textContent;
    button.disabled = false;
  }
}

/** A <form> with a two-column grid of fields and an alert slot. */
export function formGrid(props, ...fields) {
  return h('form', { class: 'form', novalidate: true, ...props },
    h('div', { class: 'form-alert-slot' }),
    h('div', { class: 'form-grid' }, fields));
}

/** Builds select options, optionally with a leading placeholder option. */
export function toOptions(list, valueKey, labelKey, placeholder) {
  const opts = list.map((item) => ({
    value: item[valueKey],
    label: typeof labelKey === 'function' ? labelKey(item) : item[labelKey],
  }));
  return placeholder ? [{ value: '', label: placeholder }, ...opts] : opts;
}
