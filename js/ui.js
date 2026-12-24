// Small DOM helpers. Text is only ever added as text nodes, never parsed as HTML.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !k.startsWith('aria') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false && k !== ''));
  return el;
}

const ICONS = {
  stuff: 'M12 8V6.600c1.400-.2 2.200-1.100 2.200-2.200A2.200 2.200 0 0 0 9.900 4.200M12 8l-8.600 6.600c-.9.700-.4 2.100.7 2.100h15.800c1.100 0 1.600-1.400.7-2.100z',
  basics: 'M10 6h10M10 12h10M10 18h10M3.500 6 5 7.500l2.500-2.500M3.500 12 5 13.500 7.500 11M3.500 18 5 19.500 7.500 17',
  shop: 'M5 8h14l-1 12H6zM9 10V7a3 3 0 0 1 6 0v3',
  mix: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.500 4-3M13 10c1-1.500 2-3 4-3h3M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500',
  pack: 'M4 8h16v12H4zM9 8V5h6v3M8 8v12M16 8v12',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.500 10 17l9-10', close: 'M6 6l12 12M18 6 6 18',
  left: 'M14.500 5 8 12l6.500 7', right: 'M9.500 5 16 12l-6.500 7', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400',
  image: 'M4 5h16v14H4zM4 16l5-5 5 5 2-2 4 4M15.500 9.500h.01',
  shoes: 'M3 17v-6l4-2 3 3 7 2c3 .7 4 1.500 4 3v1H3zM10 12l2-2M13 13l2-2',
  tops: 'M8 4 3 7.500 5 11l2-1v10h10V10l2 1 2-3.500L16 4c-1 1.500-2.500 2-4 2S9 5.500 8 4z',
  bottoms: 'M6 4h12l1.500 16h-5L12 9l-2.500 11h-5z',
  jackets: 'M8 4 4 7 3 20h5V11M16 4l4 3 1 13h-5V11M8 4l4 6 4-6M8 4h8M8 20h8M12 10v10',
  formal: 'M9 4h6l-1.500 4 2 9-3.500 4-3.500-4 2-9z',
  sleep: 'M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10z',
  swim: 'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0',
  accessories: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9.500 7.500 10 3h4l.5 4.500M9.500 16.500 10 21h4l.5-4.500M12 10v2l1.500 1',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.stuff);
  svg.append(p);
  return svg;
}

export const button = (label, onclick, cls = '', props = {}) => h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick, ...props }, label);
export const iconButton = (name, label, onclick, cls = '', props = {}) =>
  h('button', { type: 'button', class: `iconbtn ${cls}`.trim(), onclick, 'aria-label': label, title: label, ...props }, icon(name));
export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);
export const select = (options, value, onchange, props = {}) =>
  h('select', { onchange: e => onchange?.(e.target.value), ...props },
    options.map(([v, l]) => h('option', { value: v, selected: v === (value ?? '') }, l)));

// A radio group drawn as chips. options: [value, label, swatchColour?]
export function chips(legend, name, options, value, onchange, cls = '') {
  return h('fieldset', { class: `chips ${cls}` }, h('legend', {}, legend),
    h('div', { class: 'chiprow' }, options.map(([v, l, swatch]) => {
      const dot = swatch && h('i', { class: `dot ${swatch === 'multi' ? 'multi' : ''}` });
      if (dot && swatch !== 'multi') dot.style.background = swatch;
      return h('label', { class: 'chip' },
        h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange?.(v), 'data-key': `${name}:${v}` }),
        h('span', {}, dot, l));
    })));
}

// Modal bottom sheet (dialog gives focus trapping and Escape).
export function sheet(title, body, { onclose } = {}) {
  const opener = document.activeElement;
  const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => dlg.close();
  const content = h('div', { class: 'sheetbody' }, body);
  dlg.append(h('div', { class: 'sheethead' }, h('h2', {}, title), iconButton('close', 'Close', close)), content);
  dlg.addEventListener('close', () => { const t = dlg.querySelector('#toast'); if (t) document.body.append(t); dlg.remove(); onclose?.(); if (opener?.isConnected) opener.focus(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
  return { close, el: dlg, body: content };
}

// Resolves to the chosen value, or null if dismissed. actions: [value, label, class?]
export function ask(title, message, actions, extra) {
  return new Promise(resolve => {
    let answer = null;
    const s = sheet(title, [message && h('p', {}, message), extra,
      h('div', { class: 'actions stack' }, actions.map(([v, l, c]) => button(l, () => { answer = v; s.close(); }, c)))],
      { onclose: () => resolve(answer) });
  });
}

let timer;
export function toast(message, undo) {
  const box = document.getElementById('toast');
  const hide = () => box.replaceChildren();
  // Inside the open sheet, or the message would sit behind its backdrop.
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(box);
  clearTimeout(timer);
  box.replaceChildren(h('div', { class: 'toast' }, h('span', {}, message),
    undo && button('Undo', async () => { hide(); await undo(); }, 'ghost')));
  timer = setTimeout(hide, undo ? 8000 : 3500);
}

export const money = n => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(n || 0);
export const empty = (title, text, ...actions) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, text), actions.length > 0 && h('div', { class: 'actions' }, actions));

let refreshFn = () => {};
export const onRefresh = fn => { refreshFn = fn; };
export const refresh = () => refreshFn();
