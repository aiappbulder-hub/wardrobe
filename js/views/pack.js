import { all, get, put, del, newId } from '../store.js';
import { TEMPLATES, GROUPS, SLOTS, qtyFor } from '../data.js';
import { h, button, iconButton, select, sheet, ask, field, toast, refresh, icon } from '../ui.js';
import { picture } from '../photo.js';
import { itemName } from '../items.js';
import { outfitName } from './mix.js';

const line = (name, group, rule, nights) => ({ id: newId(), name, group, rule, qty: qtyFor(rule, nights), packed: false });
const save = list => put('lists', { ...list, updated: Date.now() });
const nightsText = n => n === 0 ? 'no overnight' : `${n} night${n > 1 ? 's' : ''}`;

async function createList(t) {
  const list = { id: newId(), name: t.name, nights: t.nights, created: Date.now(),
    lines: t.lines.map(([name, group, rule, itemId]) => ({ ...line(name, group, rule, t.nights), ...(itemId ? { itemId } : {}) })) };
  await save(list);
  location.hash = `#pack/${list.id}`;
}

// Quantities follow the nights unless they were changed by hand (fixed).
function setNights(list, n) {
  list.nights = Math.max(0, Math.min(60, Math.round(n) || 0));
  for (const l of list.lines) if (!l.fixed) l.qty = qtyFor(l.rule, list.nights);
}

async function pickItems(list) {
  const [items, outfits] = await Promise.all([all('items'), all('outfits')]);
  if (!items.length) return toast('Add some items on the Stuff tab first');
  const have = new Set(list.lines.map(l => l.itemId).filter(Boolean));
  const boxes = new Map();
  const free = items.filter(i => !have.has(i.id));
  const rows = free.map(i => {
    const box = h('input', { type: 'checkbox' });
    boxes.set(i.id, box);
    return h('li', {}, h('label', {}, box, picture(i), h('span', {}, itemName(i))));
  });
  const s = sheet('Add from your wardrobe', [
    outfits.length > 0 && [h('h3', {}, 'Saved outfits'), h('ul', { class: 'outfits' }, outfits.map(o => {
      const ids = SLOTS.map(([k]) => o.slots[k]).filter(id => items.some(i => i.id === id));
      const name = outfitName(o);
      return h('li', {}, h('button', { type: 'button', class: 'outfitpics', 'aria-label': `Select ${name}`, onclick: () => ids.forEach(id => { const b = boxes.get(id); if (b) b.checked = true; }) },
        ids.map(id => picture(items.find(i => i.id === id)))), h('small', {}, `${name} (tap to select)`));
    }))],
    h('h3', {}, 'Items'),
    free.length ? h('ul', { class: 'picker' }, rows) : h('p', { class: 'hint' }, 'Everything is already on this list.'),
    h('div', { class: 'actions savebar' }, button('Add to list', async () => {
      const fresh = await get('lists', list.id);
      for (const i of free) if (boxes.get(i.id).checked) fresh.lines.push({ ...line(itemName(i), 'Clothes', 1, fresh.nights), fixed: true, itemId: i.id });
      await save(fresh);
      s.close();
    }, 'primary')),
  ], { onclose: refresh });
}

async function detail(list) {
  const items = new Map((await all('items')).map(i => [i.id, i]));
  const change = async fn => { fn(); await save(list); refresh(); };
  const amend = async fn => { const fresh = await get('lists', list.id); fn(fresh); await save(fresh); refresh(); };
  const packed = list.lines.filter(l => l.packed).length;
  const nameIn = h('input', { type: 'text', maxLength: 80, placeholder: 'Add something…', 'aria-label': 'New packing item', autocomplete: 'off', 'data-key': 'newline' });
  let group = 'Essentials';

  const row = l => h('li', { class: `packrow ${l.packed ? 'packed' : ''}`, 'data-name': l.name },
    h('label', {},
      h('input', { type: 'checkbox', class: 'tick', checked: l.packed, 'data-key': `pk:${l.id}`, onchange: e => change(() => l.packed = e.target.checked) }),
      l.itemId && picture(items.get(l.itemId)),
      h('span', {}, l.name)),
    h('div', { class: 'stepper', role: 'group', 'aria-label': `Quantity of ${l.name}` },
      iconButton('minus', `Fewer ${l.name}`, () => change(() => { l.qty--; l.fixed = true; }), '', { disabled: l.qty <= 1, 'data-key': `m:${l.id}` }),
      h('output', {}, String(l.qty)),
      iconButton('plus', `More ${l.name}`, () => change(() => { l.qty++; l.fixed = true; }), '', { 'data-key': `p:${l.id}` })),
    iconButton('close', `Remove ${l.name}`, async () => {
      const at = list.lines.indexOf(l);
      await change(() => list.lines.splice(at, 1));
      toast(`Removed ${l.name}`, () => amend(f => f.lines.splice(at, 0, l)));
    }, 'quiet'));

  return [
    h('a', { class: 'back', href: '#pack' }, icon('left'), 'All lists'),
    h('div', { class: 'packhead' },
      h('h2', {}, list.name),
      h('p', { class: 'hint' }, `${packed} of ${list.lines.length} packed`),
      h('progress', { max: list.lines.length || 1, value: packed, 'aria-label': 'Packed' }),
      h('div', { class: 'line nights' }, h('label', { htmlFor: 'nights' }, 'Nights'),
        h('div', { class: 'stepper' },
          iconButton('minus', 'One night less', () => change(() => setNights(list, list.nights - 1)), '', { disabled: list.nights <= 0, 'data-key': 'n-' }),
          h('input', { id: 'nights', type: 'number', min: 0, max: 60, inputMode: 'numeric', value: list.nights, 'data-key': 'nights', onchange: e => change(() => setNights(list, Number(e.target.value))) }),
          iconButton('plus', 'One night more', () => change(() => setNights(list, list.nights + 1)), '', { 'data-key': 'n+' })))),
    GROUPS.map(g => {
      const lines = list.lines.filter(l => l.group === g);
      return lines.length > 0 && h('section', {}, h('h2', {}, g), h('ul', { class: 'rows' }, lines.map(row)));
    }),
    h('form', { class: 'addline', onsubmit: e => {
      e.preventDefault();
      const name = nameIn.value.trim();
      if (!name) return;
      nameIn.value = '';
      change(() => list.lines.push({ ...line(name, group, 1, list.nights), fixed: true }));
    } }, nameIn, select(GROUPS.map(g => [g, g]), group, v => group = v, { 'aria-label': 'Group' }), h('button', { type: 'submit', class: 'btn' }, 'Add')),
    h('div', { class: 'actions wrap' },
      button('From my wardrobe', () => pickItems(list), 'primary'),
      button('Untick all', () => {
        const before = list.lines.map(l => l.packed);
        change(() => list.lines.forEach(l => l.packed = false));
        toast('All unticked', () => amend(f => f.lines.forEach((l, i) => l.packed = before[i])));
      }),
      button('Save as template', async () => {
        const input = h('input', { type: 'text', maxLength: 60, value: `My ${list.name.toLowerCase()}` });
        if (!await ask('Save as template', '', [['ok', 'Save', 'primary']], field('Template name', input)) || !input.value.trim()) return;
        await put('templates', { id: newId(), name: input.value.trim(), nights: list.nights, updated: Date.now(),
          lines: list.lines.map(l => [l.name, l.group, l.fixed ? l.qty : l.rule, l.itemId || null]) });
        toast('Template saved');
      }),
      button('Delete list', async () => {
        await del('lists', list.id);
        location.hash = '#pack';
        toast('List deleted', async () => { await put('lists', list); refresh(); });
      }, 'danger')),
  ];
}

export default async function pack(id) {
  const list = id && await get('lists', id);
  if (list) return detail(list);
  const [lists, own] = await Promise.all([all('lists'), all('templates')]);
  const tile = (t, mine) => h('li', {},
    h('button', { type: 'button', class: 'tile', onclick: () => createList(t), 'data-template': t.id },
      h('strong', {}, t.name), h('small', {}, `${t.lines.length} things · ${nightsText(t.nights)}`)),
    mine && iconButton('close', `Delete template ${t.name}`, async () => {
      await del('templates', t.id); refresh();
      toast('Template deleted', async () => { await put('templates', t); refresh(); });
    }, 'quiet'));
  return [
    lists.length > 0 && h('section', {}, h('h2', {}, 'Your lists'), h('ul', { class: 'rows' }, lists.sort((a, b) => b.created - a.created).map(l => h('li', {},
      h('a', { class: 'rowmain', href: `#pack/${l.id}` }, h('span', {}, l.name, h('small', {}, nightsText(l.nights))),
        h('span', { class: 'tally' }, `${l.lines.filter(x => x.packed).length} / ${l.lines.length}`)))))),
    h('section', {}, h('h2', {}, 'Start a list'), h('p', { class: 'hint' }, 'Quantities follow the number of nights, which you can change.'),
      h('ul', { class: 'tiles' }, TEMPLATES.map(t => tile(t)))),
    own.length > 0 && h('section', {}, h('h2', {}, 'Your templates'), h('ul', { class: 'tiles' }, own.map(t => tile(t, true)))),
  ];
}
