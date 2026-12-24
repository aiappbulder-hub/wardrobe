import { all, getMeta, setMeta, remote } from '../store.js';
import { CATEGORIES, CONDITIONS, COLOURS, catName, colour } from '../data.js';
import { h, button, iconButton, select, empty, sheet, refresh, icon } from '../ui.js';
import { picture } from '../photo.js';
import { addSheet, itemForm, itemName, ageText, wear, stale, removeItem, today, setWash, badFit, FITS } from '../items.js';
import { exportBackup } from '../backup.js';

const f = { cat: 'shoes', colour: '', condition: '', stale: false };
const date = s => new Date(`${s}T12:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

function details(item) {
  const rows = [['Category', catName(item.category)], ['Colour', colour(item.colour)?.[0].replace(/^./, c => c.toUpperCase())], ['Age', ageText(item)],
    ['Condition', CONDITIONS.find(x => x[0] === item.condition)?.[1]], ['Fit', FITS.find(x => x[0] === item.fit)?.[1]], ['In the wash', item.wash && 'Yes'], ['Brand', item.brand], ['Size', item.size],
    ['Price', item.price != null && `$${item.price}`], ['Worn', item.wears ? `${item.wears} time${item.wears > 1 ? 's' : ''}, last ${date(item.lastWorn)}` : 'Not logged yet'],
    ['Notes', item.notes]];
  const s = sheet(itemName(item), [
    h('div', { class: 'detailpic' }, picture(item, itemName(item))),
    h('dl', {}, rows.filter(r => r[1]).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('div', { class: 'actions wrap' },
      button('Wore it today', () => { s.close(); wear([item]); }, 'primary'),
      button(item.wash ? 'Clean again' : 'In the wash', () => { s.close(); setWash(item, !item.wash); }, '', { 'aria-pressed': String(!!item.wash) }),
      button('Edit', () => { s.close(); itemForm({ item }); }),
      button('Delete', () => { s.close(); removeItem(item); }, 'danger')),
  ]);
}

function card(item) {
  const worn = item.lastWorn === today();
  return h('li', { class: 'card' },
    h('button', { type: 'button', class: 'cardmain', onclick: () => details(item), 'data-key': `open:${item.id}` },
      h('span', { class: item.wash ? 'washed' : '' }, picture(item)),
      h('span', { class: 'badges' },
        item.condition !== 'good' && h('span', { class: `badge ${item.condition}` }, item.condition === 'replace' ? 'Replace' : 'Tired'),
        badFit(item) && h('span', { class: 'badge tired' }, item.fit === 'tight' ? 'Tight' : 'Loose'),
        item.wash && h('span', { class: 'badge' }, 'In the wash')),
      h('span', { class: 'cardtext' }, h('strong', {}, itemName(item)),
        h('small', {}, [ageText(item), item.wears ? `worn ${item.wears}×` : ''].filter(Boolean).join(' · ') || '\u00a0'))),
    iconButton('check', worn ? `${itemName(item)}: worn today` : `Wore ${itemName(item)} today`, () => wear([item]), `wore ${worn ? 'on' : ''}`, { 'data-key': `wore:${item.id}` }));
}

async function backupBanner(items) {
  if (!items.length) return null;
  const [last, snooze] = [await getMeta('lastBackup', 0), await getMeta('snooze', 0)];
  if (Date.now() - last < 30 * 864e5 || Date.now() < snooze) return null;
  return h('aside', { class: 'banner' },
    h('p', {}, h('strong', {}, last ? 'Your last backup is over a month old. ' : 'No backup yet. '), remote ? 'Export one so you have your own copy.' : 'This wardrobe only exists on this device.'),
    h('div', { class: 'actions' },
      button('Back up now', async () => { await exportBackup(); refresh(); }, 'small'),
      button('Later', async () => { await setMeta('snooze', Date.now() + 7 * 864e5); refresh(); }, 'small ghost')));
}

export default async function stuff() {
  const items = (await all('items')).sort((a, b) => b.created.localeCompare(a.created));
  const count = id => items.filter(i => i.category === id).length;
  const set = (k, v) => { f[k] = v; refresh(); };
  const shown = items.filter(i => (f.cat === 'all' || i.category === f.cat) && (!f.colour || i.colour === f.colour)
    && (!f.condition || i.condition === f.condition) && (!f.stale || stale(i)));
  const filtered = f.colour || f.condition || f.stale;
  const nav = h('div', { class: 'cats', role: 'group', 'aria-label': 'Category' },
    [...CATEGORIES, ['all', 'All']].map(([id, label]) => h('button', { type: 'button', class: 'cat', 'aria-pressed': String(f.cat === id), 'data-key': `cat:${id}`, onclick: () => set('cat', id) },
      label, h('span', { class: 'n' }, id === 'all' ? items.length : count(id)))));
  requestAnimationFrame(() => {
    const on = nav.querySelector('[aria-pressed=true]');
    if (on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - nav.clientWidth / 2 + on.clientWidth / 2;
  });
  const add = () => addSheet({ category: f.cat === 'all' ? 'shoes' : f.cat });
  const what = f.cat === 'all' ? 'clothes' : catName(f.cat).toLowerCase();
  const firstRun = f.cat === 'shoes' && !items.length;

  return [
    await backupBanner(items),
    nav,
    items.length > 0 && h('div', { class: 'filters' },
      select([['', 'Colour'], ...COLOURS.map(c => [c[0], c[0][0].toUpperCase() + c[0].slice(1)])], f.colour, v => set('colour', v), { 'aria-label': 'Filter by colour', 'data-key': 'fcolour' }),
      select([['', 'Condition'], ...CONDITIONS], f.condition, v => set('condition', v), { 'aria-label': 'Filter by condition', 'data-key': 'fcond' }),
      h('button', { type: 'button', class: 'toggle', 'aria-pressed': String(f.stale), 'data-key': 'fstale', onclick: () => set('stale', !f.stale) }, 'Not worn 6 mo.')),
    shown.length ? h('ul', { class: 'grid' }, shown.map(card))
      : filtered ? empty('Nothing matches', f.stale ? 'Nothing here has gone six months unworn. Items never logged count from the day you added them.' : 'Try loosening the filters.',
          button('Clear filters', () => { Object.assign(f, { colour: '', condition: '', stale: false }); refresh(); }))
      : empty(firstRun ? 'Start with your shoes' : `No ${what} yet`,
          firstRun ? 'Line them up, snap one photo per pair and note how old each is and what shape it’s in. Ten minutes, done.' : 'Take a photo of each one. Only the photo and category are needed.',
          button([icon('camera'), `Add ${f.cat === 'all' ? 'an item' : what}`], add, 'primary')),
    shown.length > 0 && h('button', { type: 'button', class: 'fab', onclick: add, 'aria-label': 'Add item', 'data-key': 'add' }, icon('plus'), 'Add'),
  ];
}
