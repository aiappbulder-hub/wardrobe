import { all, put, del, newId } from '../store.js';
import { SLOTS, OCCASIONS, slotOf, colour } from '../data.js';
import { h, button, iconButton, chips, empty, toast, refresh, icon } from '../ui.js';
import { picture } from '../photo.js';
import { itemName, wear, addSheet } from '../items.js';

const pick = { top: null, bottom: null, shoes: null, layer: '' };
let tag = 'casual';
export const outfitName = o => `${OCCASIONS.find(x => x[0] === o.tag)?.[1] || 'Saved'} outfit`;

// Neutrals go with anything; two different brights clash; one bright is a fine accent.
export function score(items) {
  const brights = items.filter(i => i?.colour && !colour(i.colour)?.[2]).map(i => i.colour);
  const distinct = new Set(brights).size;
  return -(distinct > 1 ? (distinct - 1) * 10 : 0) - Math.max(0, brights.length - 1) * 3;
}
function shuffle(pools) {
  const any = list => list[Math.floor(Math.random() * list.length)];
  const now = JSON.stringify(pick);
  let best = [], top = -Infinity;
  for (let n = 0; n < 150; n++) {
    const c = { top: any(pools.top), bottom: any(pools.bottom), shoes: any(pools.shoes), layer: Math.random() < 0.5 ? any(pools.layer) : null };
    const ids = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v?.id || '']));
    if (JSON.stringify(ids) === now) continue;
    const s = score(Object.values(c));
    if (s > top) { top = s; best = [ids]; } else if (s === top) best.push(ids);
  }
  if (best.length) Object.assign(pick, any(best));
}

function slot([id, label], pool, byId) {
  const options = id === 'layer' ? ['', ...pool.map(i => i.id)] : pool.map(i => i.id);
  const at = Math.max(0, options.indexOf(pick[id]));
  const item = byId.get(pick[id]);
  const step = d => { pick[id] = options[(at + d + options.length) % options.length]; refresh(); };
  let x = null;
  return h('li', { class: 'slot', 'data-slot': id,
    ontouchstart: e => { x = e.touches[0].clientX; },
    ontouchend: e => { if (x == null) return; const d = e.changedTouches[0].clientX - x; x = null; if (Math.abs(d) > 40) step(d < 0 ? 1 : -1); } },
    iconButton('left', `Previous ${label.toLowerCase()}`, () => step(-1), '', { disabled: options.length < 2, 'data-key': `prev:${id}` }),
    h('figure', {}, item ? picture(item) : h('span', { class: 'pic placeholder' }, icon('jackets')),
      h('figcaption', {}, h('small', {}, label), h('strong', {}, item ? itemName(item) : 'No layer'))),
    iconButton('right', `Next ${label.toLowerCase()}`, () => step(1), '', { disabled: options.length < 2, 'data-key': `next:${id}` }));
}

export default async function mix() {
  const [items, outfits] = await Promise.all([all('items'), all('outfits')]);
  const byId = new Map(items.map(i => [i.id, i]));
  const pools = Object.fromEntries(SLOTS.map(([s]) => [s, items.filter(i => slotOf(i) === s && !i.wash)]));
  const washing = items.filter(i => i.wash && slotOf(i)).length;
  const missing = SLOTS.filter(([s]) => s !== 'layer' && !pools[s].length);
  for (const [s] of SLOTS) if (!pools[s].some(i => i.id === pick[s]) && !(s === 'layer' && pick[s] === '')) pick[s] = s === 'layer' ? '' : pools[s][0]?.id || null;

  const saved = outfits.sort((a, b) => b.created - a.created);
  const list = saved.length > 0 && h('section', {}, h('h2', {}, 'Saved outfits'), h('ul', { class: 'outfits' }, saved.map(o => {
    const parts = SLOTS.map(([s]) => byId.get(o.slots[s])).filter(Boolean);
    const name = outfitName(o);
    return h('li', {},
      h('button', { type: 'button', class: 'outfitpics', 'aria-label': `Show ${name}: ${parts.map(itemName).join(', ')}`, onclick: () => {
        for (const [s] of SLOTS) pick[s] = byId.has(o.slots[s]) ? o.slots[s] : s === 'layer' ? '' : pick[s];
        tag = o.tag; refresh(); scrollTo(0, 0);
      } }, parts.map(i => picture(i))),
      h('div', { class: 'line' }, h('strong', {}, name),
        h('span', { class: 'actions' },
          button('Wore it', () => wear(parts), 'small', { disabled: !parts.length }),
          iconButton('close', `Delete ${name}`, async () => { await del('outfits', o.id); refresh(); toast('Outfit deleted', async () => { await put('outfits', o); refresh(); }); }, 'quiet'))));
  })));

  if (missing.length) return [
    empty('Not quite enough to mix yet', `Add at least one top, one bottom and one pair of shoes. Still needed: ${missing.map(m => m[1].toLowerCase()).join(', ')}.${washing ? ` ${washing} in the wash.` : ''}`,
      missing.map(([s, l]) => button(`Add ${l.toLowerCase()}`, () => addSheet({ category: { top: 'tops', bottom: 'bottoms', shoes: 'shoes' }[s] }), 'primary'))),
    list,
  ];

  const current = SLOTS.map(([s]) => byId.get(pick[s])).filter(Boolean);
  const rating = score(current);
  return [
    h('div', { class: 'mixer' },
      h('ul', { class: 'slots' }, SLOTS.filter(([s]) => pools[s].length).map(s => slot(s, pools[s[0]], byId))),
      h('div', { class: 'mixside' },
        h('p', { class: 'verdict' }, rating < -5 ? 'Loud. Two strong colours are fighting.' : rating < 0 ? 'Bold, but it can work.' : 'Colours sit well together.'),
        washing > 0 && h('p', { class: 'hint' }, `${washing} in the wash, left out.`),
        chips('Occasion', 'occasion', OCCASIONS, tag, v => tag = v),
        h('div', { class: 'actions mixbar' },
          button([icon('mix'), 'Shuffle'], () => { shuffle(pools); refresh(); }, '', { 'data-key': 'shuffle' }),
          button('Save outfit', async () => {
            const slots = Object.fromEntries(SLOTS.map(([s]) => [s, pick[s] || '']));
            if (saved.some(o => o.tag === tag && SLOTS.every(([s]) => o.slots[s] === slots[s]))) return toast('Already saved');
            await put('outfits', { id: newId(), slots, tag, created: Date.now(), updated: Date.now() });
            await refresh(); toast('Outfit saved');
          }, 'primary', { 'data-key': 'save' })))),
    list,
  ];
}
