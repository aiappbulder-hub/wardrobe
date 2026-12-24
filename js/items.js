// Item model, add/edit form, delete and wear logging.
import { CATEGORIES, COLOURS, CONDITIONS, ABOUT_AGES, BASICS, catName } from './data.js';
import { del, get, write, patch, newId, persist } from './store.js';
import { h, button, chips, field, select, sheet, toast, icon, refresh, ask } from './ui.js';
import { shrink, picture, loadPhotos } from './photo.js';

const pad = n => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthsAgo = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return today(d).slice(0, 7); };

export function ageText(item) {
  if (!item.bought) return '';
  const [y, m] = item.bought.split('-').map(Number);
  const now = new Date();
  const months = Math.max(0, (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m);
  const text = months < 6 ? 'New' : months < 12 ? `${months} months` : `${Math.floor(months / 12)} yr${months < 24 ? '' : 's'}`;
  return item.approx && months >= 6 ? `about ${text}` : text;
}
export const itemName = i => i.name || [i.colour !== 'multi' && i.colour, i.brand, catName(i.category).toLowerCase()]
  .filter(Boolean).join(' ').replace(/^./, c => c.toUpperCase());
// Items never logged count from the day they were added.
export const FITS = [['tight', 'Too tight'], ['right', 'Just right'], ['loose', 'Too loose']];
export const badFit = item => item.fit === 'tight' || item.fit === 'loose';
export const stale = item => Date.now() - new Date(item.lastWorn ? `${item.lastWorn}T12:00` : item.created) > 182 * 864e5;

export async function wear(items) {
  const day = today();
  const fresh = items.filter(i => i.lastWorn !== day);
  if (!fresh.length) return toast('Already logged for today');
  for (const i of fresh) await patch('items', i.id, r => { r.lastWorn = day; r.wears = (r.wears || 0) + 1; r.updated = Date.now(); });
  await refresh();
  toast(fresh.length === 1 ? `Worn today: ${itemName(fresh[0])}` : `Logged ${fresh.length} items as worn today`, async () => {
    for (const i of fresh) await patch('items', i.id, r => { r.lastWorn = i.lastWorn ?? null; r.wears = i.wears || 0; r.updated = Date.now(); });
    refresh();
  });
}
export async function setWash(item, wash) {
  await patch('items', item.id, r => { r.wash = wash; r.updated = Date.now(); });
  await refresh();
  toast(wash ? `In the wash: ${itemName(item)}` : `Clean again: ${itemName(item)}`);
}

// What an open form holds, so a page update can put it back.
let draft = null;
export const openDraft = () => draft;

export async function removeItem(item) {
  const photo = await get('photos', item.id);
  await del('items', item.id);
  await del('photos', item.id);
  await refresh();
  // The photo record still names its stored file, so writing it back restores it.
  toast(`Deleted ${itemName(item)}`, async () => {
    await write({ items: [item], photos: photo ? [photo] : [] });
    await loadPhotos();
    refresh();
  });
}

// Opens the form. blob = new photo; preset = defaults. Resolves to the saved item, {rest, item} or null.
export function itemForm({ item, blob, preset = {}, queue, edits } = {}) {
  return new Promise(resolve => {
    let result = null;
    let newBlob = blob || null;
    let previewUrl = newBlob && URL.createObjectURL(newBlob);
    const original = { category: 'shoes', condition: 'good', colour: '', ...preset, ...item };
    const d = { ...original, ...edits };
    const id = item?.id || newId(); // fixed, so trying again never makes a second copy
    draft = { itemId: item?.id, d, photo: null, left: queue?.left || 0 };
    const keepPhoto = () => {
      if (!newBlob || !globalThis.claude?.hot) return;
      const r = new FileReader();
      r.onload = () => { if (draft?.d === d) draft.photo = r.result; };
      r.readAsDataURL(newBlob);
    };
    keepPhoto();

    const preview = h('div', { class: 'preview' });
    const showPreview = () => preview.replaceChildren(previewUrl ? h('img', { class: 'pic', src: previewUrl, alt: 'Photo of this item' })
      : picture(item || { category: d.category }, 'Item photo'));
    showPreview();
    const photoLabel = h('span', {}, previewUrl || item ? 'Change photo' : 'Add photo');
    const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      problem.textContent = '';
      try { newBlob = await shrink(f); } catch { problem.textContent = 'That photo could not be read. Try a JPEG or PNG.'; return; }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(newBlob);
      photoLabel.textContent = 'Change photo';
      keepPhoto();
      showPreview();
    } });

    const problem = h('p', { class: 'problem', role: 'alert' });
    const basicWrap = h('div');
    const wornWrap = h('div');
    const wornSelect = () => wornWrap.replaceChildren(...d.category === 'formal'
      ? [field('Worn as (for mix and match)', select([['', 'Neither'], ['top', 'Top'], ['bottom', 'Bottom'], ['layer', 'Layer']], d.wornAs, v => d.wornAs = v))] : []);
    const catChanged = () => {
      const options = BASICS.filter(x => x.category === d.category && !x.countOnly);
      if (!options.some(o => o.id === d.basic)) d.basic = '';
      basicWrap.replaceChildren(...options.length ? [field('Counts towards basic', select([['', 'Nothing in particular'], ...options.map(o => [o.id, o.name])], d.basic, v => {
        d.basic = v;
        const w = BASICS.find(x => x.id === v)?.wornAs;
        if (w) { d.wornAs = w; wornSelect(); }
      }, { name: 'basic' }))] : []);
      wornSelect();
      if (!previewUrl && !item) showPreview();
    };

    const monthInput = h('input', { type: 'month', name: 'bought', value: d.bought && !d.approx ? d.bought : '', max: today().slice(0, 7), onchange: e => {
      d.bought = e.target.value; d.approx = false;
      form.querySelectorAll('input[name=about]').forEach(r => r.checked = false);
    } });
    const text = (label, key, props = {}) => field(label, h('input', { type: 'text', name: key, value: d[key] ?? '', maxLength: 80, autocomplete: 'off', oninput: e => d[key] = e.target.value, ...props }));

    const form = h('form', { class: 'itemform', onsubmit: e => { e.preventDefault(); save(); } },
      h('div', { class: 'photorow' }, preview, h('label', { class: 'btn' }, icon('camera'), photoLabel, fileInput)),
      chips('Category', 'category', CATEGORIES, d.category, v => { d.category = v; catChanged(); }),
      chips('Colour', 'colour', COLOURS.map(([id, hex]) => [id, id, hex]), d.colour, v => d.colour = v, 'swatches'),
      chips('How old is it?', 'about', ABOUT_AGES, '', v => { d.bought = monthsAgo(Number(v) * 12); d.approx = true; monthInput.value = ''; }),
      field('Or the month you bought it', monthInput),
      item?.bought && h('p', { class: 'hint' }, `Currently: ${ageText(item)}`),
      chips('Condition', 'condition', CONDITIONS, d.condition, v => d.condition = v),
      chips('Fit', 'fit', FITS, d.fit, v => d.fit = v),
      basicWrap, wornWrap,
      h('details', { open: !!(d.name || d.brand || d.size || d.price || d.notes) }, h('summary', {}, 'Name, brand, size, price, notes'),
        text('Name', 'name'), text('Brand', 'brand'), text('Size', 'size'),
        text('Price paid (AUD)', 'price', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' }),
        field('Notes', h('textarea', { name: 'notes', rows: 3, maxLength: 500, value: d.notes ?? '', oninput: e => d.notes = e.target.value }))),
      problem,
      h('div', { class: 'actions savebar' },
        queue?.left > 0 && button(`Save all ${queue.left + 1} like this`, () => save(true)),
        h('button', { type: 'submit', class: 'btn primary' }, queue?.left > 0 ? 'Save, next photo' : 'Save')));
    catChanged();

    let saving = false;
    async function save(rest) {
      if (saving) return;
      saving = true;
      const rec = { ...d, id, created: item?.created || new Date().toISOString(), updated: Date.now() };
      rec.price = rec.price === '' || rec.price == null ? null : Math.max(0, Number(rec.price)) || 0;
      // Editing changes only the fields touched here, on top of whatever is saved now.
      const tidy = r => {
        if (rec.condition !== original.condition || rec.fit !== original.fit) delete r.replaced;
        return r;
      };
      const changed = Object.keys(rec).filter(k => rec[k] !== item?.[k]);
      problem.textContent = '';
      try {
        if (newBlob) await write({ photos: [{ id, blob: newBlob }] });
        if (item) await patch('items', id, r => { for (const k of changed) r[k] = rec[k]; tidy(r); }, tidy({ ...rec }));
        else await write({ items: [rec] });
      } catch {
        saving = false;
        problem.textContent = 'Couldn’t save, try again. What you entered is still here.';
        return;
      }
      persist();
      await loadPhotos();
      result = rest ? { rest: true, item: rec } : rec;
      s.close();
    }

    const title = item ? 'Edit item' : queue?.total > 1 ? `Photo ${queue.total - queue.left} of ${queue.total}` : 'New item';
    const s = sheet(title, form, { onclose: () => { draft = null; if (previewUrl) URL.revokeObjectURL(previewUrl); refresh(); resolve(result); } });
  });
}

// Several photos make several items. Resolves to the number saved.
export async function addFromFiles(files, preset) {
  const list = [...files];
  let saved = 0, failed = 0;
  for (let i = 0; i < list.length; i++) {
    let blob;
    try { blob = await shrink(list[i]); } catch { toast(`Skipped a photo that could not be read (${i + 1} of ${list.length})`); continue; }
    const out = await itemForm({ blob, preset, queue: { left: list.length - i - 1, total: list.length } });
    if (!out) {
      if (i < list.length - 1 && await ask('Stop adding?', 'The remaining photos have not been saved.', [['stop', 'Stop'], ['go', 'Carry on', 'primary']]) === 'go') continue;
      break;
    }
    saved++;
    if (out.rest) {
      const { id, name, notes, ...shared } = out.item;
      for (const file of list.slice(i + 1)) {
        try {
          const b = await shrink(file);
          const rid = newId();
          await write({ items: [{ ...shared, id: rid, created: new Date().toISOString(), updated: Date.now() }], photos: [{ id: rid, blob: b }] });
          saved++;
        } catch {
          failed++;
        }
      }
      await loadPhotos();
      await refresh();
      break;
    }
    preset = { ...preset, category: out.category };
  }
  if (failed) await ask('Some photos were not saved', `Saved ${saved}. ${failed} could not be saved: add ${failed === 1 ? 'that photo' : 'those photos'} again.`, [['ok', 'OK', 'primary']]);
  else if (saved) toast(saved === 1 ? 'Saved' : `Saved ${saved} items`);
  return saved;
}

export function addSheet(preset = {}) {
  return new Promise(resolve => {
    let next = null;
    const pick = (label, ic, props) => h('label', { class: 'btn big' }, icon(ic), label,
      h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', ...props, onchange: e => {
        const files = [...e.target.files];
        if (!files.length) return;
        next = () => addFromFiles(files, preset);
        s.close();
      } }));
    const s = sheet('Add to your wardrobe', h('div', { class: 'actions stack' },
      pick('Take a photo', 'camera', { capture: 'environment', id: 'takePhoto' }),
      pick('Choose photos', 'image', { multiple: true, id: 'choosePhotos' }),
      button('Add without a photo', () => { next = async () => (await itemForm({ preset })) ? 1 : 0; s.close(); }, 'big ghost')),
      { onclose: async () => resolve(next ? await next() : 0) });
  });
}
