import { all, put, del, newId, getMeta, setMeta } from '../store.js';
import { h, button, iconButton, money, empty, ask, toast, refresh } from '../ui.js';
import { picture } from '../photo.js';
import { itemName, addSheet, removeItem } from '../items.js';
import { basicsState, saveBasic } from './basics.js';

export async function shoppingList() {
  const [items, state, manual, prices] = await Promise.all([all('items'), basicsState(), all('shop'), getMeta('prices', {})]);
  const replace = items.filter(i => i.condition === 'replace' && !i.replaced)
    .map(i => ({ key: `item:${i.id}`, name: itemName(i), note: [i.brand, i.size && `size ${i.size}`].filter(Boolean).join(', '), qty: 1, item: i }));
  const basics = state.filter(b => !b.hidden && b.have < b.target)
    .map(b => ({ key: `basic:${b.id}`, name: b.name, qty: b.target - b.have, basic: b, note: `have ${b.have} of ${b.target}` }));
  for (const e of [...replace, ...basics]) e.price = prices[e.key];
  const own = manual.sort((a, b) => a.created - b.created).map(m => ({ key: `own:${m.id}`, name: m.name, qty: 1, own: m, price: m.price }));
  return { replace, own, basics };
}

async function setPrice(e, value) {
  const price = value === '' ? null : Math.max(0, Number(value)) || 0;
  if (e.own) await put('shop', { ...e.own, price, updated: Date.now() });
  else await setMeta('prices', { ...await getMeta('prices', {}), [e.key]: price });
  refresh();
}

async function bought(e) {
  if (e.item) {
    const old = e.item;
    const tickOff = () => put('items', { ...old, replaced: true, updated: Date.now() });
    const choice = await ask('Bought it', `Add the new one. What happens to the old “${itemName(old)}”?`, [
      ['swap', 'Add new, remove the old', 'primary'], ['keep', 'Add new, keep the old'], ['tick', 'Just tick it off', 'ghost']]);
    if (!choice) return;
    if (choice === 'tick') {
      await tickOff();
      refresh();
      return toast('Ticked off', async () => { await put('items', old); refresh(); });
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

export default async function shop() {
  const list = await shoppingList();
  const every = [...list.replace, ...list.own, ...list.basics];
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
      input.value = '';
      await put('shop', { id: newId(), name, price: null, created: Date.now(), updated: Date.now() });
      refresh();
    } }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add')),
    !every.length && empty('All sorted', 'Items marked Replace and unmet basics show up here.'),
    section('Replace', list.replace),
    section('Your additions', list.own),
    section('Missing basics', list.basics, 'Don’t want one? Hide it on the Basics tab.'),
  ];
}
