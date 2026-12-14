/**
 * Billing dialogs: create an invoice for a completed visit, pre-filled with the
 * doctor's consultation fee (FR-6.1, FR-6.2), and record a payment (FR-6.3).
 */
import { CONFIG } from '../../core/config.js';
import { PAYMENT_METHODS, labelOf } from '../../core/domain.js';
import { invoiceService } from '../../services/invoiceService.js';
import { openModal } from '../../components/modal.js';
import {
  field, formGrid, validateForm, applyApiError, setBusy, formAlert,
} from '../../components/forms.js';
import { itemsEditor } from '../../components/itemsEditor.js';
import { notify } from '../../components/feedback.js';
import { detailList } from '../../components/layout.js';
import { rules } from '../../utils/validators.js';
import { todayIn, zonedToUtc } from '../../utils/time.js';
import { h } from '../../utils/dom.js';
import {
  formatDateTime, formatMoney, doctorName,
} from '../../utils/format.js';

export function openInvoiceForm({ appointment, onSaved }) {
  const editor = itemsEditor({
    caption: 'Invoice lines',
    addLabel: 'Add line',
    items: [{ description: 'Consultation fee', amount: appointment.doctor.consultation_fee }],
    columns: [
      { name: 'description', label: 'Description', rules: [rules.required('Description is required'), rules.maxLength(120)], attrs: { maxlength: 120 } },
      {
        name: 'amount', label: `Amount (${CONFIG.currency})`, type: 'number',
        rules: [rules.required('Amount is required'), rules.number({ min: 0 }, 'Amount must be 0 or more')],
        attrs: { min: 0, step: '0.01' },
      },
    ],
  });
  const totalCell = h('strong');
  const updateTotal = () => {
    const total = editor.getItems().reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
    totalCell.textContent = formatMoney(total);
  };
  editor.onChange(updateTotal);
  updateTotal();

  const formId = `invoice-form-${Date.now()}`;
  const form = h('form', { id: formId, class: 'form', novalidate: true },
    h('div', { class: 'form-alert-slot' }),
    detailList([
      ['Patient', `${appointment.patient.full_name} (${appointment.patient.mrn})`],
      ['Visit', `${formatDateTime(appointment.start_at)} · ${doctorName(appointment.doctor.full_name)}`],
    ]),
    h('div', { class: 'mt-1' }, editor.element),
    h('p', { class: 'mt-1 text-right' }, 'Total: ', totalCell));

  const submit = h('button', { type: 'submit', class: 'btn btn-primary', form: formId }, 'Create invoice');
  const modal = openModal({ title: 'Create invoice', body: form, width: 640 });
  modal.element.append(h('div', { class: 'modal-footer' },
    h('button', { type: 'button', class: 'btn', onClick: () => modal.close() }, 'Cancel'), submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const itemError = editor.validateItems();
    const items = editor.getItems();
    if (itemError || !items.length) {
      formAlert(form, itemError || 'Add at least one invoice line.');
      return;
    }
    setBusy(submit, true);
    try {
      const invoice = await invoiceService.create({ appointment_id: appointment.id, items });
      notify(`Invoice #${invoice.id} created: ${formatMoney(invoice.total)}, unpaid.`);
      modal.close();
      onSaved(invoice);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}

export function openPaymentForm({ invoice, onSaved }) {
  const today = todayIn(CONFIG.timeZone);
  const formId = `pay-form-${Date.now()}`;
  const form = formGrid({ id: formId, 'aria-label': 'Record payment' },
    field({
      label: 'Payment method', name: 'payment_method', type: 'select', required: true,
      options: [{ value: '', label: 'Select...' }, ...PAYMENT_METHODS.map((m) => ({ value: m, label: labelOf(m) }))],
    }),
    field({ label: 'Payment date', name: 'paid_date', type: 'date', required: true, value: today, attrs: { max: today } }));
  form.prepend(detailList([
    ['Invoice', `#${invoice.id}`],
    ['Patient', `${invoice.patient.full_name} (${invoice.patient.mrn})`],
    ['Amount due', formatMoney(invoice.total)],
  ]));

  const submit = h('button', { type: 'submit', class: 'btn btn-success', form: formId }, 'Mark as paid');
  const modal = openModal({ title: 'Record payment', body: form, width: 520 });
  modal.element.append(h('div', { class: 'modal-footer' },
    h('button', { type: 'button', class: 'btn', onClick: () => modal.close() }, 'Cancel'), submit));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = validateForm(form, {
      payment_method: [rules.required('Choose the payment method')],
      paid_date: [rules.required('Payment date is required'), rules.date(), rules.notFutureDate(today, 'Payment date cannot be in the future')],
    });
    if (!values) return;
    // Today means "now"; an earlier date is stored at midday hospital time.
    const paidAt = values.paid_date === today ? new Date().toISOString() : zonedToUtc(values.paid_date, '12:00', CONFIG.timeZone).toISOString();
    setBusy(submit, true);
    try {
      const paid = await invoiceService.pay(invoice.id, { payment_method: values.payment_method, paid_at: paidAt });
      notify(`Invoice #${paid.id} marked as paid (${labelOf(paid.payment_method)}).`);
      modal.close();
      onSaved(paid);
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setBusy(submit, false);
    }
  });
}
