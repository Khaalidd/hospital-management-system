/**
 * Invoices: list, create for completed visits, mark paid (FR-6.1 - FR-6.3);
 * patients see only their own invoices (FR-6.4).
 */
import { CONFIG } from '../../core/config.js';
import { ROLES, INVOICE_STATUS, labelOf } from '../../core/domain.js';
import { can } from '../../core/permissions.js';
import { invoiceService } from '../../services/invoiceService.js';
import { appointmentService } from '../../services/appointmentService.js';
import { pageHeader, detailList } from '../../components/layout.js';
import { withLoading, emptyBlock } from '../../components/feedback.js';
import { dataTable, pagination, statusBadge } from '../../components/tables.js';
import { openModal } from '../../components/modal.js';
import { h, mount, link } from '../../utils/dom.js';
import {
  formatDate, formatDateTime, formatMoney, doctorName,
} from '../../utils/format.js';
import { openInvoiceForm, openPaymentForm } from './invoiceForm.js';

function showInvoice(invoice) {
  openModal({
    title: `Invoice #${invoice.id}`,
    width: 600,
    body: h('div', {},
      detailList([
        ['Patient', `${invoice.patient.full_name} (${invoice.patient.mrn})`],
        ['Visit', `${formatDateTime(invoice.appointment.start_at)} · ${doctorName(invoice.doctor.full_name)}`],
        ['Issued', formatDateTime(invoice.created_at)],
        ['Status', statusBadge(invoice.status)],
        invoice.status === INVOICE_STATUS.PAID ? ['Paid', `${formatDateTime(invoice.paid_at)} · ${labelOf(invoice.payment_method)}`] : null,
      ]),
      h('div', { class: 'mt-1' }, dataTable({
        caption: 'Invoice lines',
        rows: [...invoice.items, { description: 'Total', amount: invoice.total, total: true }],
        columns: [
          { label: 'Description', render: (i) => (i.total ? h('strong', {}, i.description) : i.description) },
          { label: 'Amount', className: 'num', render: (i) => (i.total ? h('strong', {}, formatMoney(i.amount)) : formatMoney(i.amount)) },
        ],
      }))),
    actions: [{ label: 'Close', onClick: (e, close) => close() }],
  });
}

/** Lets reception pick a completed visit that has no invoice yet. */
async function chooseVisitAndInvoice(onSaved) {
  const list = h('div');
  const modal = openModal({ title: 'Create invoice: choose a completed visit', body: list, width: 720 });
  await withLoading(list, () => appointmentService.list({ status: 'completed', page_size: 100 }), (data) => {
    const open = data.items.filter((a) => !a.invoice_id);
    if (!open.length) return emptyBlock('Every completed visit already has an invoice.');
    return dataTable({
      caption: 'Completed visits without an invoice',
      rows: open,
      columns: [
        { label: 'Visit', className: 'nowrap', render: (a) => formatDateTime(a.start_at) },
        { label: 'Patient', render: (a) => `${a.patient.full_name} (${a.patient.mrn})` },
        { label: 'Doctor', render: (a) => doctorName(a.doctor.full_name) },
        {
          label: '',
          className: 'actions',
          render: (a) => h('button', {
            type: 'button',
            class: 'btn btn-small btn-primary',
            onClick: () => {
              modal.close();
              openInvoiceForm({ appointment: a, onSaved });
            },
          }, 'Select'),
        },
      ],
    });
  });
}

export default async function render({ container, query, user, navigate, refresh }) {
  const isPatient = user.role === ROLES.PATIENT;
  const manage = can(user, 'invoices.manage');
  const page = Number(query.page) || 1;
  const filters = { status: query.status || '', q: query.q || '', appointment_id: query.appointment_id || '' };

  const filterForm = h('form', {
    class: 'filters',
    'aria-label': 'Filter invoices',
    onSubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(filterForm));
      navigate('/invoices', data);
    },
  },
  isPatient ? null : h('div', { class: 'form-row grow' }, h('label', { for: 'inv-q' }, 'Patient name or MRN'),
    h('input', { id: 'inv-q', type: 'search', name: 'q', value: filters.q })),
  h('div', { class: 'form-row' }, h('label', { for: 'inv-status' }, 'Status'),
    h('select', { id: 'inv-status', name: 'status' }, [
      { value: '', label: 'All' }, { value: 'unpaid', label: 'Unpaid' }, { value: 'paid', label: 'Paid' },
    ].map((o) => h('option', { value: o.value, selected: o.value === filters.status }, o.label)))),
  h('div', { class: 'btn-group' },
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Apply'),
    link('/invoices', 'Clear', { class: 'btn' })));

  const results = h('div');
  mount(container,
    pageHeader(isPatient ? 'My invoices' : 'Invoices', {
      subtitle: filters.appointment_id ? `Showing the invoice of appointment #${filters.appointment_id}.` : 'Invoices are created for completed visits.',
      actions: manage ? [h('button', { type: 'button', class: 'btn btn-primary', onClick: () => chooseVisitAndInvoice(() => refresh()) }, 'Create invoice')] : [],
    }),
    filterForm,
    results);

  await withLoading(results,
    () => invoiceService.list({ ...filters, page, page_size: CONFIG.pageSize }),
    (data) => {
      if (filters.appointment_id && data.items.length === 1) setTimeout(() => showInvoice(data.items[0]), 0);
      return h('div', {},
        dataTable({
          caption: 'Invoices',
          rows: data.items,
          emptyText: 'No invoices found.',
          columns: [
            { label: 'Invoice', render: (i) => `#${i.id}` },
            { label: 'Issued', className: 'nowrap', render: (i) => formatDate(i.created_at) },
            isPatient ? null : { label: 'Patient', render: (i) => h('span', {}, i.patient.full_name, h('div', { class: 'muted small' }, i.patient.mrn)) },
            { label: 'Visit', render: (i) => h('span', {}, formatDate(i.appointment.start_at), h('div', { class: 'muted small' }, doctorName(i.doctor.full_name))) },
            { label: 'Total', className: 'num', render: (i) => formatMoney(i.total) },
            { label: 'Status', render: (i) => statusBadge(i.status) },
            { label: 'Payment', render: (i) => (i.paid_at ? `${formatDate(i.paid_at)} · ${labelOf(i.payment_method)}` : '—') },
            {
              label: 'Actions',
              className: 'actions',
              render: (i) => h('div', { class: 'btn-group' },
                h('button', { type: 'button', class: 'btn btn-small', onClick: () => showInvoice(i) }, 'View'),
                manage && i.status === INVOICE_STATUS.UNPAID
                  ? h('button', { type: 'button', class: 'btn btn-small btn-success', onClick: () => openPaymentForm({ invoice: i, onSaved: () => refresh() }) }, 'Mark paid')
                  : null),
            },
          ].filter(Boolean),
        }),
        pagination({
          page: data.page, pageSize: data.page_size, total: data.total, onChange: (next) => navigate('/invoices', { ...filters, page: next }),
        }));
    });
}
