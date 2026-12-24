// One-file export and validated import, photos included.
import { all, write, get, setMeta, photoBlob, downloader, remote, STORES } from './store.js';
import { CATEGORIES } from './data.js';
import { forgetPhotos, loadPhotos } from './photo.js';
import { today } from './items.js';
import { toast } from './ui.js';

const LOCAL_META = ['lastBackup', 'snooze']; // about this copy, not part of the file
const toDataURL = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

export async function makeBackup() {
  const data = {};
  for (const s of STORES) data[s] = await all(s);
  data.meta = data.meta.filter(m => !LOCAL_META.includes(m.id));
  const photos = [];
  for (const p of data.photos) photos.push({ id: p.id, data: await toDataURL(await photoBlob(p)) });
  data.photos = photos;
  return new Blob([JSON.stringify({ app: 'wardrobe', version: 1, exported: new Date().toISOString(), data })], { type: 'application/json' });
}

export const canExport = () => !remote || !!downloader();
// Resolves true once the file has been handed over, false if the person said no.
export async function exportBackup() {
  try {
    const blob = await makeBackup();
    const filename = `wardrobe-backup-${today()}.json`;
    if (remote) await downloader().save({ filename, data: blob });
    else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (e) {
    if (e?.code !== 'declined') toast(e?.code === 'host_unavailable' ? 'This app can’t save files. Open the page in a browser.' : 'Couldn’t export, try again');
    return false;
  }
  await setMeta('lastBackup', Date.now());
  return true;
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fail = why => { throw new Error(why); };

// Returns records ready to write, or throws with a reason. Nothing is written here.
export function parseBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { fail('That file is not a wardrobe backup (it is not readable).'); }
  if (file?.app !== 'wardrobe' || !isObj(file.data)) fail('That file is not a wardrobe backup.');
  if (file.version !== 1) fail('That backup is from a newer version of the app. Update the app first.');
  const data = {};
  for (const s of STORES) {
    const list = file.data[s] ?? [];
    if (!Array.isArray(list) || !list.every(r => isObj(r) && typeof r.id === 'string' && r.id)) fail(`The backup is damaged (${s}).`);
    data[s] = list;
  }
  const cats = new Set(CATEGORIES.map(c => c[0]));
  if (!data.items.every(i => cats.has(i.category) && typeof i.created === 'string')) fail('The backup is damaged (items).');
  if (![...data.lists, ...data.templates].every(l => Array.isArray(l.lines))) fail('The backup is damaged (packing lists).');
  if (!data.outfits.every(o => isObj(o.slots))) fail('The backup is damaged (outfits).');
  data.photos = data.photos.map(p => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(p.data);
    if (!m) fail('The backup is damaged (a photo).');
    let bin;
    try { bin = atob(m[2]); } catch { fail('The backup is damaged (a photo).'); }
    return { id: p.id, blob: new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: m[1] }) };
  });
  data.meta = data.meta.filter(m => !LOCAL_META.includes(m.id));
  return data;
}

// mode 'replace' swaps everything; 'merge' adds, keeping whichever copy of a record is newer.
export async function restore(data, mode) {
  if (mode === 'replace') {
    const keep = [];
    for (const id of LOCAL_META) {
      const record = await get('meta', id);
      if (record) keep.push(record);
    }
    await write({ ...data, meta: [...data.meta, ...keep] }, { clear: true });
  } else {
    const out = {};
    const skipped = new Set(); // items where this device's copy is kept, photo included
    for (const s of STORES) {
      const mine = new Map((await all(s)).map(r => [r.id, r]));
      out[s] = data[s].filter(r => {
        const have = mine.get(r.id);
        if (s === 'photos') return !skipped.has(r.id);
        if (!have) return true;
        const newer = (r.updated || 0) > (have.updated || 0);
        if (s === 'items' && !newer) skipped.add(r.id);
        return newer;
      });
    }
    await write(out);
  }
  forgetPhotos();
  await loadPhotos();
}
