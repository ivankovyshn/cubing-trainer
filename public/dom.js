// Small helpers for building the page.

function build(element, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name in element && !(element instanceof SVGElement)) element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}
export const h = (tag, props, ...children) => build(document.createElement(tag), props, children);
export const svg = (tag, props, ...children) =>
  build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children);

// 12,34 or 1:02,34
export function clock(ms) {
  const hundredths = Math.floor(ms / 10);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = ((hundredths % 6000) / 100).toFixed(2).replace('.', ',');
  return minutes ? `${minutes}:${seconds.padStart(5, '0')}` : seconds;
}
export const seconds = (ms) => (ms / 1000).toFixed(2).replace('.', ',');
export const decimal = (value, digits = 1) => value.toFixed(digits).replace('.', ',');

// Ukrainian endings: 1 спроба, 2 спроби, 5 спроб
export function count(n, one, few, many) {
  const [tens, ones] = [n % 100, n % 10];
  const word = tens > 10 && tens < 15 ? many : ones === 1 ? one : ones > 1 && ones < 5 ? few : many;
  return `${n} ${word}`;
}

export function toggle(text, checked, onchange) {
  return h('label', { className: 'toggle' }, h('input', { type: 'checkbox', checked, onchange: (event) => onchange(event.target.checked) }), h('span', null, text));
}

export function choice(name, legend, options, value, onpick) {
  return h(
    'div',
    { className: 'choice', role: 'radiogroup', 'aria-label': legend },
    h('p', null, legend),
    options.map(([option, text]) =>
      h('label', null, h('input', { type: 'radio', name, value: option, checked: option === value, onchange: () => onpick(option) }), h('span', null, text)),
    ),
  );
}

export function openDialog(title, ...content) {
  const dialog = h(
    'dialog',
    { onclose: () => dialog.remove(), onclick: ({ target }) => target === dialog && dialog.close() },
    h('div', null, h('header', null, h('h2', null, title), h('button', { type: 'button', className: 'quiet', onclick: () => dialog.close() }, 'Закрити')), content),
  );
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
