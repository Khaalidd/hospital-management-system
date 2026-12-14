/**
 * Simple modal dialogs: a general dialog and a confirmation prompt for
 * destructive actions (SRS 8.1 UI rules).
 */
import { h } from '../utils/dom.js';

/**
 * Opens a dialog. `body` is a node; `actions` are buttons for the footer.
 * Returns { close, element }.
 */
export function openModal({ title, body, actions = [], width = 520, onClose } = {}) {
  const previouslyFocused = document.activeElement;
  const titleId = `modal-title-${Date.now()}`;

  function close() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (onClose) onClose();
    if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  const footerButtons = actions.map((a) => h('button', {
    type: a.type || 'button',
    class: `btn ${a.variant ? `btn-${a.variant}` : ''}`,
    form: a.form,
    onClick: a.onClick ? (e) => a.onClick(e, close) : null,
  }, a.label));

  const dialog = h('div', {
    class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, style: { maxWidth: `${width}px` },
  },
  h('div', { class: 'modal-header' },
    h('h2', { id: titleId, class: 'modal-title' }, title),
    h('button', { type: 'button', class: 'modal-close', 'aria-label': 'Close', onClick: close }, '×')),
  h('div', { class: 'modal-body' }, body),
  footerButtons.length ? h('div', { class: 'modal-footer' }, footerButtons) : null);

  const overlay = h('div', { class: 'modal-overlay' }, dialog);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);

  const firstInput = dialog.querySelector('input, select, textarea, button.btn-primary');
  (firstInput || dialog.querySelector('.modal-close')).focus();
  return { close, element: dialog };
}

/** Asks the user to confirm. Resolves true when confirmed. */
export function confirmDialog({
  title = 'Please confirm', message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false,
}) {
  return new Promise((resolve) => {
    let answered = false;
    const finish = (value, close) => {
      answered = true;
      close();
      resolve(value);
    };
    openModal({
      title,
      body: h('p', {}, message),
      width: 440,
      actions: [
        { label: cancelLabel, onClick: (e, close) => finish(false, close) },
        { label: confirmLabel, variant: danger ? 'danger' : 'primary', onClick: (e, close) => finish(true, close) },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}
