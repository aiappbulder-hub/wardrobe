import { all, put, del, patch, newId, setMeta } from '../store.js';
import { h, button, iconButton, money, empty, ask, toast, refresh } from '../ui.js';
import { picture } from '../photo.js';
import { itemName, addSheet, removeItem, badFit } from '../items.js';
import { basicsState, saveBasic } from './basics.js';
import { basicCategoryName } from '../data.js';

const openGroups = new Set();

export async function shoppingList() {
  const [items, state, manual, meta] = await Promise.all([all('items'), basicsState(), all('shop'), all('meta')]);
  const prices = Object.fromEntries(meta.filter(m => m.id.startsWith('price:')).map(m => [m.id.slice(6), m.value]));
  const owned = why => (i => ({ key: `item:${i.id}`, name: itemName(i), note: [why(i), i.brand, i.size && `size ${i.size}`].filter(Boolean).join(', '), qty: 1, item: i }));
  const open = items.filter(i => !i.replaced);
  const replace = open.filter(i => i.condition === 'replace').map(owned(() => ''));
  const fit = open.filter(i => i.condition !== 'replace' && badFit(i)).map(owned(i => i.fit === 'tight' ? 'Too tight' : 'Too loose'));
  const basics = state.filter(b => !b.hidden && b.have < b.target)
    .map(b => ({ key: `basic:${b.id}`, name: b.name, qty: b.target - b.have, basic: b, note: `have ${b.have} of ${b.target}` }));
  for (const e of [...replace, ...fit, ...basics]) e.price = prices[e.key];
  const own = manual.sort((a, b) => a.created - b.created).map(m => ({ key: `own:${m.id}`, name: m.name, qty: 1, own: m, price: m.price }));
  return { replace, fit, own, basics };
}

async function setPrice(e, value) {
  const price = value === '' ? null : Math.max(0, Number(value)) || 0;
  if (e.own) await patch('shop', e.own.id, r => Object.assign(r, { price, updated: Date.now() }));
  else await setMeta(`price:${e.key}`, price);
  refresh();
}

async function bought(e) {
  if (e.item) {
    const old = e.item;
    const tickOff = () => patch('items', old.id, r => Object.assign(r, { replaced: true, updated: Date.now() }));
    const choice = await ask('Bought it', `Add the new one. What happens to the old “${itemName(old)}”?`, [
      ['swap', 'Add new, remove the old', 'primary'], ['keep', 'Add new, keep the old'], ['tick', 'Just tick it off', 'ghost']]);
    if (!choice) return;
    if (choice === 'tick') {
      await tickOff();
      refresh();
      return toast('Ticked off', async () => { await patch('items', old.id, r => { delete r.replaced; r.updated = Date.now(); }); refresh(); });
    }
    const saved = await addSheet({ category: old.category, colour: old.colour, basic: old.basic, wornAs: old.wornAs, brand: old.brand, size: old.size });
    if (!saved) return;
    if (choice === 'swap') await removeItem(old);
    else { await tickOff(); refresh(); }
  } else if (e.basic?.countOnly) {
    const before = e.basic.have;
    await saveBasic(e.basic, { count: e.basic.target });
    refresh();
    toast(`${e.name}: now ${e.basic.target}`, async () => { await saveBasic(e.basic, { count: before }); refresh(); });
  } else {
    const choice = await ask('Bought it', `Add ${e.basic ? 'it' : `“${e.name}”`} to your wardrobe?`,
      [['add', 'Add it now', 'primary'], ...(e.own ? [['tick', 'Just tick it off']] : []), [null, 'Not yet', 'ghost']]);
    if (choice === 'add') {
      const saved = await addSheet(e.basic ? { category: e.basic.category, basic: e.basic.id, wornAs: e.basic.wornAs }
        : { category: 'tops', name: e.name, price: e.price });
      if (saved && e.own) await del('shop', e.own.id);
    } else if (choice === 'tick') {
      await del('shop', e.own.id);
      toast('Ticked off', async () => { await put('shop', e.own); refresh(); });
    }
    refresh();
  }
}

function row(e) {
  return h('li', { class: 'shoprow' },
    h('input', { type: 'checkbox', class: 'tick', 'aria-label': `Bought ${e.name}`, 'data-key': `tick:${e.key}`, onchange: ev => { ev.target.checked = false; bought(e); } }),
    e.item && picture(e.item),
    h('div', { class: 'shoptext' }, h('strong', {}, e.name, e.qty > 1 && ` × ${e.qty}`), e.note && h('small', {}, e.note)),
    h('label', { class: 'price' }, h('span', {}, e.qty > 1 ? '$ ea' : '$'),
      h('input', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal', value: e.price ?? '', 'aria-label': `Price of ${e.name} in AUD`, 'data-key': `price:${e.key}`, onchange: ev => setPrice(e, ev.target.value) })),
    e.own && iconButton('close', `Remove ${e.name}`, async () => {
      await del('shop', e.own.id); refresh();
      toast(`Removed ${e.name}`, async () => { await put('shop', e.own); refresh(); });
    }, 'quiet'));
}

// Closed by default: thirty-odd lines at once is too much.
function missing(basics) {
  if (!basics.length) return null;
  const groups = [...new Set(basics.map(e => e.basic.category))];
  return h('section', {}, h('h2', {}, 'Missing basics'), h('p', { class: 'hint' }, 'Open a group. Don’t want something? Hide it on the Basics tab.'),
    groups.map(g => {
      const entries = basics.filter(e => e.basic.category === g);
      return h('details', { class: 'missing', 'data-group': g, open: openGroups.has(g), ontoggle: e => e.target.open ? openGroups.add(g) : openGroups.delete(g) },
        h('summary', { 'data-key': `group:${g}` }, h('span', {}, basicCategoryName(g)), h('span', { class: 'tally' }, String(entries.length))),
        h('ul', { class: 'rows' }, entries.map(row)));
    }));
}

export default async function shop() {
  const list = await shoppingList();
  const every = [...list.replace, ...list.fit, ...list.own, ...list.basics];
  const total = every.reduce((sum, e) => sum + (e.price || 0) * e.qty, 0);
  const unpriced = every.filter(e => e.price == null).length;
  const input = h('input', { type: 'text', name: 'new', maxLength: 80, placeholder: 'Add something…', 'aria-label': 'Add to shopping list', autocomplete: 'off', 'data-key': 'newshop' });
  const section = (title, entries, hint) => entries.length > 0 && h('section', {}, h('h2', {}, title), hint && h('p', { class: 'hint' }, hint), h('ul', { class: 'rows' }, entries.map(row)));
  return [
    h('div', { class: 'total' }, h('span', {}, 'Priced so far'), h('output', { id: 'total' }, money(total)),
      h('small', {}, every.length ? `${every.length} to get${unpriced ? `, ${unpriced} without a price` : ''}` : 'Nothing to get')),
    h('form', { class: 'addline', onsubmit: async e => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      await put('shop', { id: newId(), name, price: null, created: Date.now(), updated: Date.now() });
      input.value = '';
      refresh();
    } }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add')),
    !every.length && empty('All sorted', 'Items marked Replace and unmet basics show up here.'),
    section('Replace', list.replace),
    section('Consider replacing', list.fit, 'These don’t fit well.'),
    section('Your additions', list.own),
    missing(list.basics),
  ];
}
