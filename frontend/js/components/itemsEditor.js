/**
 * Editable list of line items (prescription items, invoice lines).
 * Rows can be added and removed; values are read back as objects.
 */
import { h } from '../utils/dom.js';
import { validate } from '../utils/validators.js';

/**
 * columns: [{ name, label, type?, placeholder?, attrs?, rules? }]
 * Returns { element, getItems(), validateItems() -> error message or null, onChange(fn) }.
 */
export function itemsEditor({
  columns, items = [], addLabel = 'Add line', emptyRow = {}, minRows = 0, caption,
}) {
  const listeners = new Set();
  const tbody = h('tbody');
  const changed = () => listeners.forEach((fn) => fn());

  function addRow(values = emptyRow) {
    const tr = h('tr', {},
      columns.map((c) => h('td', { 'data-label': c.label },
        h('input', {
          type: c.type || 'text',
          name: c.name,
          value: values[c.name] ?? '',
          placeholder: c.placeholder || '',
          'aria-label': c.label,
          ...(c.attrs || {}),
          onInput: changed,
        }))),
      h('td', { class: 'actions' },
        h('button', {
          type: 'button',
          class: 'btn btn-small',
          'aria-label': 'Remove line',
          onClick: () => {
            if (tbody.children.length <= minRows) return;
            tr.remove();
            changed();
          },
        }, 'Remove')));
    tbody.append(tr);
    changed();
    return tr;
  }

  const initial = items.length ? items : Array.from({ length: minRows }, () => emptyRow);
  initial.forEach((it) => addRow(it));

  const element = h('div', { class: 'items-editor' },
    h('div', { class: 'table-wrap' },
      h('table', { class: 'data-table items-table' },
        caption ? h('caption', { class: 'sr-only' }, caption) : null,
        h('thead', {}, h('tr', {}, columns.map((c) => h('th', { scope: 'col' }, c.label)), h('th', { scope: 'col' }, ''))),
        tbody)),
    h('div', { class: 'mt-1' },
      h('button', {
        type: 'button',
        class: 'btn btn-small',
        onClick: () => {
          const row = addRow();
          row.querySelector('input').focus();
        },
      }, `+ ${addLabel}`)));

  function getItems() {
    return [...tbody.querySelectorAll('tr')].map((tr) => {
      const item = {};
      for (const input of tr.querySelectorAll('input')) {
        item[input.name] = input.type === 'number' ? (input.value === '' ? '' : Number(input.value)) : input.value.trim();
      }
      return item;
    }).filter((item) => Object.values(item).some((v) => v !== '' && v != null));
  }

  /** Checks every non-empty row; returns the first message or null. */
  function validateItems() {
    const schema = Object.fromEntries(columns.filter((c) => c.rules).map((c) => [c.name, c.rules]));
    let message = null;
    [...tbody.querySelectorAll('tr')].forEach((tr, index) => {
      const inputs = [...tr.querySelectorAll('input')];
      inputs.forEach((i) => i.removeAttribute('aria-invalid'));
      const values = Object.fromEntries(inputs.map((i) => [i.name, i.value.trim()]));
      if (Object.values(values).every((v) => v === '')) return;
      const errors = validate(values, schema);
      for (const name of Object.keys(errors)) tr.querySelector(`input[name="${name}"]`).setAttribute('aria-invalid', 'true');
      if (!message && Object.keys(errors).length) message = `Line ${index + 1}: ${Object.values(errors)[0]}`;
    });
    return message;
  }

  return {
    element,
    getItems,
    validateItems,
    onChange(fn) {
      listeners.add(fn);
    },
  };
}
