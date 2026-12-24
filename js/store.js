// The only module that touches storage. Two backends, one async API:
// inside a claude.ai artifact the db + assets capabilities (same data on every device),
// anywhere else IndexedDB on this device.
export const STORES = ['items', 'photos', 'outfits', 'lists', 'templates', 'shop', 'basics', 'meta'];
export const remote = !!globalThis.claude?.use;

export class SaveError extends Error {
  constructor(cause) { super('Couldn’t save, try again'); this.name = 'SaveError'; this.cause = cause; }
}
const guard = promise => promise.catch(e => { throw e instanceof SaveError ? e : new SaveError(e); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- IndexedDB ---------- */
let dbp;
function open() {
  return dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('wardrobe', 1);
    req.onupgradeneeded = () => STORES.forEach(s => req.result.createObjectStore(s, { keyPath: 'id' }));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
  });
}
// Runs fn inside one transaction; resolves once it has committed.
async function tx(stores, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out?.result);
    t.onerror = t.onabort = () => reject(t.error);
    out = fn(t);
  });
}
const local = {
  init: async () => { await open(); },
  sync: async () => {},
  all: store => tx(store, 'readonly', t => t.objectStore(store).getAll()),
  get: (store, id) => tx(store, 'readonly', t => t.objectStore(store).get(id)),
  fresh: (store, id) => local.get(store, id),
  put: (store, record) => tx(store, 'readwrite', t => { t.objectStore(store).put(record); }),
  del: (store, id) => tx(store, 'readwrite', t => { t.objectStore(store).delete(id); }),
  // clear:true empties every store first, in the same transaction, so it is all or nothing.
  write: (data, { clear = false } = {}) => tx(STORES, 'readwrite', t => {
    if (clear) STORES.forEach(s => t.objectStore(s).clear());
    for (const [s, records] of Object.entries(data)) records.forEach(r => t.objectStore(s).put(r));
  }),
  photoURL: () => null,
  photoBlob: async record => record.blob,
};

/* ---------- artifact capabilities ---------- */
let db, assets, downloads;
const cache = new Map(STORES.map(s => [s, new Map()]));
const uploaded = new Map(); // asset id -> url given by upload
const clone = v => JSON.parse(JSON.stringify(v));
const fill = (store, docs) => cache.set(store, new Map(docs.map(d => [d.id, { ...clone(d.data()), id: d.id }])));
const ref = (store, id) => db.collection(store).doc(id);

// One retry for transient trouble, a few for rate limits, and never wait for ever.
async function call(fn) {
  for (let attempt = 0; ; attempt++) {
    let timer;
    try {
      return await Promise.race([fn(), new Promise((_, rej) => { timer = setTimeout(() => rej({ code: 'timeout' }), 20000); })]);
    } catch (e) {
      const limited = e?.code === 'rate_limited' || e?.code === 'resource_exhausted';
      if ((limited && attempt < 5) || ((e?.code === 'unavailable' || e?.code === 'store_unavailable') && attempt < 1)) await sleep(400 * 2 ** attempt + Math.random() * 300);
      else throw e;
    } finally { clearTimeout(timer); }
  }
}
// Deleting an asset cannot be undone, so wait out the Undo button and skip it if the photo came back.
function dropAsset(asset, delay = 15000) {
  setTimeout(() => {
    if (![...cache.get('photos').values()].some(p => p.asset === asset)) assets?.delete(asset).catch(() => {});
  }, delay);
}

const artifact = {
  // Resolves to false if the store has not answered within 10 s (listeners stay on).
  async init(onChange, onLost) {
    [db, assets, downloads] = await Promise.all(['db', 'assets', 'downloads'].map(n => claude.use(n)));
    if (!db) throw new Error('no-db');
    const first = STORES.map(store => new Promise(resolve => {
      db.collection(store).onSnapshot(snap => {
        fill(store, snap.docs);
        if (!snap.metadata.fromCache) resolve();
        if (!snap.metadata.hasPendingWrites) onChange();
      }, () => { onLost(); resolve(); });
    }));
    return Promise.race([Promise.all(first).then(() => true), sleep(10000).then(() => false)]);
  },
  async sync() {
    await Promise.all(STORES.map(async store => {
      const snap = await db.collection(store).get();
      if (!snap.metadata?.fromCache) fill(store, snap.docs);
    }));
  },
  all: async store => [...cache.get(store).values()].map(clone),
  get: async (store, id) => cache.get(store).has(id) ? clone(cache.get(store).get(id)) : undefined,
  // Straight from the server, for read-change-write.
  async fresh(store, id) {
    const snap = await call(() => ref(store, id).get());
    if (snap.exists) return { ...clone(snap.data()), id };
    if (snap.metadata?.fromCache) throw new Error('offline');
    return undefined;
  },
  async put(store, record) {
    let data = record, fresh = null, old = null;
    if (store === 'photos') {
      old = cache.get(store).get(record.id)?.asset;
      if (record.blob) {
        if (!assets) throw new Error('This view cannot upload photos');
        const up = await call(() => assets.upload(record.blob, { type: record.blob.type }));
        uploaded.set(up.id, up.url);
        fresh = up.id;
        data = { id: record.id, asset: up.id, type: record.blob.type };
      }
    }
    const body = clone(data);
    try { await call(() => ref(store, body.id).set(body)); } catch (e) {
      if (fresh) assets.delete(fresh).catch(() => {});
      throw e;
    }
    cache.get(store).set(body.id, body);
    if (old && old !== body.asset) dropAsset(old);
  },
  async del(store, id) {
    const old = store === 'photos' && cache.get(store).get(id)?.asset;
    await call(() => ref(store, id).delete());
    cache.get(store).delete(id);
    if (old) dropAsset(old);
  },
  // Photos go first so an item never points at nothing. With clear, the old extras are
  // removed only after everything new is saved, so a failure part way loses nothing.
  async write(data, { clear = false } = {}) {
    for (const s of ['photos', ...STORES.filter(x => x !== 'photos')]) {
      for (const record of data[s] || []) await artifact.put(s, record);
    }
    if (!clear) return;
    for (const s of STORES) {
      const keep = new Set((data[s] || []).map(r => r.id));
      for (const id of [...cache.get(s).keys()]) if (!keep.has(id)) await artifact.del(s, id);
    }
  },
  photoURL: record => uploaded.get(record.asset) || (record.asset ? `/_blob/${record.asset}` : null),
  async photoBlob(record) {
    const res = await fetch(artifact.photoURL(record));
    if (!res.ok) throw new Error('A photo could not be read');
    return res.blob();
  },
};

/* ---------- the API ---------- */
const backend = remote ? artifact : local;
export const init = (onChange = () => {}, onLost = () => {}) => backend.init(onChange, onLost);
export const sync = () => backend.sync();
export const all = store => backend.all(store);
export const get = (store, id) => backend.get(store, id);
export const photoURL = record => backend.photoURL(record);
export const photoBlob = record => backend.photoBlob(record);
export const downloader = () => downloads;

// Writes to one record queue behind each other.
const queues = new Map();
function queued(key, fn) {
  const next = (queues.get(key) || Promise.resolve()).catch(() => {}).then(fn);
  queues.set(key, next);
  return guard(next);
}
export const put = (store, record) => queued(`${store}/${record.id}`, () => backend.put(store, record));
export const del = (store, id) => queued(`${store}/${id}`, () => backend.del(store, id));
export const write = (data, options) => guard(backend.write(data, options));
// Change one record on top of its latest saved copy, so another device's edits survive.
// A missing record is left alone unless a fallback is given.
export const patch = (store, id, change, fallback) => queued(`${store}/${id}`, async () => {
  const record = await backend.fresh(store, id) ?? (fallback && { ...fallback });
  if (!record) return;
  change(record);
  await backend.put(store, record);
  return record;
});

export const persist = () => (!remote && navigator.storage?.persist?.().catch(() => false)) || Promise.resolve(false);
export const persisted = () => (!remote && navigator.storage?.persisted?.().catch(() => false)) || Promise.resolve(false);

export const newId = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(36)).join('');
export const getMeta = async (id, fallback) => (await get('meta', id))?.value ?? fallback;
export const setMeta = (id, value) => put('meta', { id, value });
