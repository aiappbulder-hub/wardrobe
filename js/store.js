// The only module that touches storage. Swap it for a synced store by keeping this async API.
const NAME = 'wardrobe';
export const STORES = ['items', 'photos', 'outfits', 'lists', 'templates', 'shop', 'basics', 'meta'];

let dbp;
function db() {
  return dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => STORES.forEach(s => req.result.createObjectStore(s, { keyPath: 'id' }));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
  });
}
// Runs fn inside one transaction; resolves once it has committed.
async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out?.result);
    t.onerror = t.onabort = () => reject(t.error);
    out = fn(t);
  });
}

export const all = store => tx(store, 'readonly', t => t.objectStore(store).getAll());
export const get = (store, id) => tx(store, 'readonly', t => t.objectStore(store).get(id));
export const put = (store, record) => tx(store, 'readwrite', t => { t.objectStore(store).put(record); });
export const del = (store, id) => tx(store, 'readwrite', t => { t.objectStore(store).delete(id); });
// Writes {store: [records]} in one go; clear:true empties every store first, so it is all or nothing.
export const write = (data, { clear = false } = {}) => tx(STORES, 'readwrite', t => {
  if (clear) STORES.forEach(s => t.objectStore(s).clear());
  for (const [s, records] of Object.entries(data)) records.forEach(r => t.objectStore(s).put(r));
});
export const persist = () => navigator.storage?.persist?.().catch(() => false) ?? Promise.resolve(false);
export const persisted = () => navigator.storage?.persisted?.().catch(() => false) ?? Promise.resolve(false);

export const newId = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(36)).join('');
export const getMeta = async (id, fallback) => (await get('meta', id))?.value ?? fallback;
export const setMeta = (id, value) => put('meta', { id, value });
