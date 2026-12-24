import { h, icon, onRefresh, toast } from './ui.js';
import { init, sync, get, persist, remote } from './store.js';
import { loadPhotos, shrink } from './photo.js';
import { openDraft, itemForm } from './items.js';
import stuff from './views/stuff.js';
import basics from './views/basics.js';
import shop from './views/shop.js';
import mix from './views/mix.js';
import pack from './views/pack.js';
import settings, { applyTheme, savedTheme } from './views/settings.js';

const VIEWS = { stuff: ['My stuff', 'Stuff', stuff], basics: ['Basics', 'Basics', basics], shop: ['Shopping list', 'Shop', shop],
  mix: ['Mix and match', 'Mix', mix], pack: ['Packing', 'Pack', pack], backup: ['Settings', null, settings] };
const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
document.getElementById('settingsLink').append(icon('settings'));
tabs.append(...Object.entries(VIEWS).filter(([, v]) => v[1]).map(([id, v]) => h('a', { href: `#${id}`, 'data-view': id }, icon(id), h('span', {}, v[1]))));
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });

let current, seq = 0;
// Text typed but not yet submitted survives a redraw.
const fields = () => main.querySelectorAll('input[data-key]:not([type=checkbox]):not([type=radio]), select[data-key]');
const typing = () => Object.fromEntries([...fields()].filter(el => el.value !== el.dataset.initial).map(el => [el.dataset.key, el.value]));
const putBack = typed => { for (const el of fields()) if (el.dataset.key in typed) el.value = typed[el.dataset.key]; };
async function render() {
  const [route, arg] = location.hash.slice(1).split('-');
  const id = VIEWS[route] ? route : 'stuff';
  const [title, , view] = VIEWS[id];
  const mine = ++seq;
  const key = document.activeElement?.closest?.('#main') && document.activeElement.dataset.key;
  await loadPhotos();
  const nodes = await view(arg);
  if (mine !== seq) return;
  const typed = current === location.hash ? typing() : {};
  const moved = current !== location.hash;
  current = location.hash;
  const y = scrollY;
  main.replaceChildren(...[nodes].flat(9).filter(Boolean));
  main.dataset.view = id;
  document.getElementById('title').textContent = title;
  document.title = `${title} · Wardrobe`;
  for (const a of document.querySelectorAll('#tabs a, #settingsLink')) {
    if (a.hash === `#${id}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  scrollTo(0, moved ? 0 : y);
  for (const el of fields()) el.dataset.initial = el.value;
  putBack(typed);
  if (key) main.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
onRefresh(render);

// Changes from elsewhere arrive in bursts; redraw once.
let due;
const soon = () => { clearTimeout(due); due = setTimeout(render, 80); };

let synced = 0;
async function catchUp() {
  if (document.visibilityState !== 'visible' || Date.now() - synced < 2000) return;
  synced = Date.now();
  try { await sync(); } catch { return; }
  soon();
}

const note = text => main.replaceChildren(h('p', { class: 'empty' }, text));

// A page update reloads the frame: carry over typed text and an open form.
function keepThroughUpdates(start) {
  const hot = globalThis.claude?.hot;
  if (!hot) return start({});
  hot.snapshot?.(() => {
    const d = openDraft();
    return { hash: location.hash, typed: typing(), form: d && { ...d } };
  });
  if (hot.ready) hot.ready(start); else start(hot.data ?? {});
}
async function restoreState({ hash, typed, form } = {}) {
  if (hash && hash !== location.hash) location.hash = hash;
  await render();
  if (typed) putBack(typed);
  if (!form) return;
  if (form.left) toast(`${form.left} photo(s) still to add were not kept. Choose them again.`);
  let blob;
  if (form.photo) {
    const bytes = atob(form.photo.split(',')[1]);
    blob = await shrink(new Blob([Uint8Array.from(bytes, c => c.charCodeAt(0))], { type: 'image/jpeg' }));
  }
  const item = form.itemId ? await get('items', form.itemId) : undefined;
  itemForm({ item, blob, edits: form.d });
}

(async () => {
  if (!remote) {
    // Only outside the artifact: the host page sets its own policy, and has no manifest or worker.
    document.head.append(
      h('meta', { 'http-equiv': 'Content-Security-Policy', content: "default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'" }),
      h('link', { rel: 'manifest', href: 'manifest.webmanifest' }), h('link', { rel: 'icon', href: 'icons/icon-192.png' }),
      h('link', { rel: 'apple-touch-icon', href: 'icons/apple-touch-icon.png' }));
  }
  addEventListener('unhandledrejection', e => {
    if (e.reason?.name !== 'SaveError') return;
    e.preventDefault();
    toast(e.reason.message);
    render();
  });
  applyTheme(savedTheme());
  note('Opening your wardrobe…');
  try {
    const ready = await init(() => { if (current != null) soon(); },
      () => toast('Lost the connection to your saved wardrobe. Reload the page.'));
    addEventListener('hashchange', render);
    keepThroughUpdates(async state => {
      await restoreState(state);
      if (ready === false) toast('Still loading your wardrobe. It may look incomplete for a moment.');
    });
    document.addEventListener('visibilitychange', catchUp);
    addEventListener('focus', catchUp);
    persist();
  } catch (err) {
    if (err.message !== 'no-db') console.error(err);
    note(remote ? 'Your saved wardrobe can’t be reached from here. Sign in to Claude and open this page again.' : 'Storage is not available. Private browsing may be blocking it.');
  }
  if (!remote && 'serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    if (had) navigator.serviceWorker.addEventListener('controllerchange', () => toast('Updated. Reopen the app to use the new version.'));
  }
})();
