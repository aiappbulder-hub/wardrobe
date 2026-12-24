import { all } from './store.js';
import { h, icon } from './ui.js';

const MAX = 1000;
// Decodes with EXIF orientation applied; drawing to a canvas and re-encoding drops all metadata.
export async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const canvas = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Could not encode')), 'image/jpeg', 0.82));
}

const urls = new Map(); // item id -> {size, url}
export async function loadPhotos() {
  const seen = new Set();
  for (const { id, blob } of await all('photos')) {
    seen.add(id);
    const old = urls.get(id);
    if (old?.size === blob.size) continue;
    if (old) URL.revokeObjectURL(old.url);
    urls.set(id, { url: URL.createObjectURL(blob), size: blob.size });
  }
  for (const [id, v] of urls) if (!seen.has(id)) { URL.revokeObjectURL(v.url); urls.delete(id); }
}
export const forgetPhotos = () => { urls.forEach(v => URL.revokeObjectURL(v.url)); urls.clear(); };
export function picture(item, alt = '') {
  const url = item && urls.get(item.id)?.url;
  return url ? h('img', { class: 'pic', src: url, alt })
    : h('span', { class: 'pic placeholder', role: alt ? 'img' : null, 'aria-label': alt || null }, icon(item?.category || 'stuff'));
}
