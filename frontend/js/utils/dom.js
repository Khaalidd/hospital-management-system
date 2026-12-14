/**
 * Safe DOM building. All text goes in through text nodes or `textContent`,
 * never through innerHTML, so data from users or the API cannot inject markup.
 */

const BOOLEAN_ATTRS = new Set(['disabled', 'required', 'checked', 'selected', 'readonly', 'hidden', 'multiple', 'autofocus']);

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/**
 * h('button', { class: 'btn', onClick: fn, type: 'button' }, 'Save')
 * - `class` / `className` set the class list
 * - `on<Event>` adds an event listener
 * - `dataset: {...}` sets data-* attributes
 * - `value` is set as a property (for inputs)
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class' || key === 'className') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') el.value = value;
    else if (BOOLEAN_ATTRS.has(key)) el[key] = Boolean(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  appendChildren(el, children);
  return el;
}

/** Replaces a container's content. */
export function mount(container, ...nodes) {
  container.replaceChildren();
  appendChildren(container, nodes);
}

/** A link inside the app (hash router). */
export function link(path, text, props = {}) {
  return h('a', { href: `#${path}`, ...props }, text);
}
