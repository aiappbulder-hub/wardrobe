import { all, put } from '../store.js';
import { BASICS, basicCategoryName } from '../data.js';
import { h, button, iconButton, sheet, refresh, icon, toast } from '../ui.js';
import { picture } from '../photo.js';
import { addSheet, itemName } from '../items.js';

// Every basic with this person's target, visibility and how many they have.
export async function basicsState() {
  const [saved, items] = await Promise.all([all('basics'), all('items')]);
  const byId = new Map(saved.map(r => [r.id, r]));
  return BASICS.map(b => {
    const s = byId.get(b.id) || {};
    const linked = items.filter(i => i.basic === b.id);
    return { ...b, target: s.target ?? b.target, hidden: !!s.hidden, linked, have: b.countOnly ? s.count || 0 : linked.length };
  });
}
export const saveBasic = (b, changes) =>
  put('basics', { id: b.id, target: b.target, hidden: b.hidden, count: b.countOnly ? b.have : 0, updated: Date.now(), ...changes });

const stepper = (label, value, onset, key) => h('div', { class: 'stepper', role: 'group', 'aria-label': label },
  iconButton('minus', `Less: ${label}`, () => onset(Math.max(0, value - 1)), '', { disabled: value <= 0, 'data-key': `${key}-` }),
  h('output', {}, String(value)),
  iconButton('plus', `More: ${label}`, () => onset(Math.min(99, value + 1)), '', { 'data-key': `${key}+` }));

async function manage(b) {
  const items = await all('items');
  const change = async c => { await saveBasic(b, c); Object.assign(b, c); };
  const linkable = items.filter(i => i.category === b.category && i.basic !== b.id);
  const link = async (item, basic) => { await put('items', { ...item, basic, ...(basic && b.wornAs ? { wornAs: b.wornAs } : {}), updated: Date.now() }); s.close(); };
  const row = (i, text, fn) => h('li', {}, picture(i), h('span', {}, itemName(i)), button(text, fn, 'small', { 'aria-label': `${text} ${itemName(i)}` }));
  const target = h('div');
  const drawTarget = () => target.replaceChildren(stepper('Target', b.target, async v => { await change({ target: v }); drawTarget(); }, 'target'));
  drawTarget();
  const s = sheet(b.name, [
    h('div', { class: 'line' }, h('span', {}, 'How many you want'), target),
    !b.countOnly && [
      b.linked.length > 0 && [h('h3', {}, 'Counting these'), h('ul', { class: 'minilist' }, b.linked.map(i => row(i, 'Unlink', () => link(i, ''))))],
      linkable.length > 0 && [h('h3', {}, 'Already own it? Link it'), h('ul', { class: 'minilist' }, linkable.map(i => row(i, 'Link', () => link(i, b.id))))],
      h('div', { class: 'actions stack' }, button([icon('camera'), 'Add a new one'], () => { s.close(); addSheet({ category: b.category, basic: b.id, wornAs: b.wornAs }); }, 'primary')),
    ],
    h('div', { class: 'actions stack' }, button('Not for me', async () => {
      await change({ hidden: true });
      s.close();
      toast(`Hidden: ${b.name}`, async () => { await change({ hidden: false }); refresh(); });
    }, 'ghost')),
  ], { onclose: refresh });
}

export default async function basics() {
  const state = await basicsState();
  const shown = state.filter(b => !b.hidden);
  const hidden = state.filter(b => b.hidden);
  const met = shown.filter(b => b.have >= b.target).length;
  const groups = [...new Set(BASICS.map(b => b.category))];
  return [
    h('div', { class: 'summary' }, h('p', {}, h('strong', {}, `${met} of ${shown.length}`), ' basics covered'),
      h('progress', { max: shown.length || 1, value: met, 'aria-label': 'Basics covered' }),
      h('p', { class: 'hint' }, 'A starting point, not rules. Tap a line to change the number, link what you own or hide it.')),
    groups.map(g => {
      const list = shown.filter(b => b.category === g);
      return list.length > 0 && h('section', {}, h('h2', {}, basicCategoryName(g)), h('ul', { class: 'rows' }, list.map(b => {
        const tally = h('span', { class: `tally ${b.have >= b.target ? 'done' : ''}`, 'data-basic': b.id }, `${b.have} / ${b.target}`);
        const main = h('button', { type: 'button', class: 'rowmain', onclick: () => manage(b), 'data-key': `basic:${b.id}` }, h('span', {}, b.name), tally);
        return b.countOnly ? h('li', { class: 'countrow' }, main,
          stepper(`${b.name} you have`, b.have, async v => { await saveBasic(b, { count: v }); refresh(); }, b.id)) : h('li', {}, main);
      })));
    }),
    hidden.length > 0 && h('details', {}, h('summary', {}, `Not for me (${hidden.length})`),
      h('ul', { class: 'rows' }, hidden.map(b => h('li', { class: 'countrow' }, h('span', {}, b.name),
        button('Bring back', async () => { await saveBasic(b, { hidden: false }); refresh(); }, 'small'))))),
  ];
}
