/** Bordered data tables, pagination and status badges. */
import { h } from '../utils/dom.js';
import { labelOf } from '../core/domain.js';
import { emptyBlock } from './feedback.js';

/**
 * columns: [{ label, render: (row) => node|string, className?, width? }]
 */
export function dataTable({ columns, rows, emptyText = 'No records found.', caption }) {
  if (!rows.length) return emptyBlock(emptyText);
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'data-table' },
      caption ? h('caption', { class: 'sr-only' }, caption) : null,
      h('thead', {}, h('tr', {}, columns.map((c) => h('th', {
        scope: 'col', class: c.className || null, style: c.width ? { width: c.width } : null,
      }, c.label)))),
      h('tbody', {}, rows.map((row) => h('tr', {}, columns.map((c) => h('td', {
        class: c.className || null, 'data-label': c.label,
      }, c.render(row))))))));
}

/** Basic pagination bar: "Showing 21-40 of 95  [< Previous] Page 2 of 5 [Next >]". */
export function pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return h('div', { class: 'pagination' },
    h('span', { class: 'pagination-info' }, `Showing ${from}-${to} of ${total}`),
    h('div', { class: 'pagination-controls' },
      h('button', {
        type: 'button', class: 'btn btn-small', disabled: page <= 1, onClick: () => onChange(page - 1),
      }, '‹ Previous'),
      h('span', { class: 'pagination-page' }, `Page ${page} of ${pages}`),
      h('button', {
        type: 'button', class: 'btn btn-small', disabled: page >= pages, onClick: () => onChange(page + 1),
      }, 'Next ›')));
}

/** Status shown as a bordered label (SRS 8.1: statuses as coloured badges). */
export function statusBadge(status) {
  return h('span', { class: `badge badge-${status}` }, labelOf(status));
}
