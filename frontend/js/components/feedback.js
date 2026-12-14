/**
 * User feedback: toast notifications and the loading / empty / error states
 * every data view uses.
 */
import { h, mount } from '../utils/dom.js';

let toastArea = null;

function area() {
  if (!toastArea || !document.body.contains(toastArea)) {
    toastArea = h('div', { class: 'toast-area', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastArea);
  }
  return toastArea;
}

/** Shows a short message; type is 'success' | 'error' | 'info'. */
export function notify(message, type = 'success', timeoutMs = 4000) {
  const close = () => toast.remove();
  const toast = h('div', { class: `toast toast-${type}` },
    h('span', { class: 'toast-text' }, message),
    h('button', { type: 'button', class: 'toast-close', 'aria-label': 'Dismiss', onClick: close }, '×'));
  area().append(toast);
  if (timeoutMs) setTimeout(close, timeoutMs);
}

export function loadingBlock(text = 'Loading...') {
  return h('div', { class: 'state state-loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), text);
}

export function emptyBlock(text = 'No records found.') {
  return h('div', { class: 'state state-empty' }, text);
}

export function errorBlock(error, onRetry) {
  const message = error?.detail || error?.message || 'Something went wrong.';
  return h('div', { class: 'state state-error', role: 'alert' },
    h('strong', {}, 'Could not load data. '), message,
    onRetry ? h('button', { type: 'button', class: 'btn btn-small', onClick: onRetry }, 'Try again') : null);
}

/** Inline message box used at the top of forms and pages. */
export function alertBox(message, type = 'error') {
  return h('div', { class: `alert alert-${type}`, role: type === 'error' ? 'alert' : 'status' }, message);
}

/**
 * Shows a loading state, runs `load`, then renders the result into `container`.
 * On failure it shows the error with a "Try again" button.
 */
export async function withLoading(container, load, render) {
  mount(container, loadingBlock());
  try {
    const data = await load();
    mount(container, render(data));
  } catch (error) {
    mount(container, errorBlock(error, () => withLoading(container, load, render)));
  }
}
