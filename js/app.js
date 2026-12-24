import { h, icon, onRefresh, toast } from './ui.js';
import { getMeta, persist } from './store.js';
import { loadPhotos } from './photo.js';
import stuff from './views/stuff.js';
import basics from './views/basics.js';
import shop from './views/shop.js';
import mix from './views/mix.js';
import pack from './views/pack.js';
import settings, { applyTheme } from './views/settings.js';

const VIEWS = { stuff: ['My stuff', 'Stuff', stuff], basics: ['Basics', 'Basics', basics], shop: ['Shopping list', 'Shop', shop],
  mix: ['Mix and match', 'Mix', mix], pack: ['Packing', 'Pack', pack], settings: ['Settings', null, settings] };
const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
document.getElementById('settingsLink').append(icon('settings'));
tabs.append(...Object.entries(VIEWS).filter(([, v]) => v[1]).map(([id, v]) => h('a', { href: `#${id}`, 'data-view': id }, icon(id), h('span', {}, v[1]))));
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });

let current, seq = 0;
async function render() {
  const [route, arg] = location.hash.slice(1).split('/');
  const id = VIEWS[route] ? route : 'stuff';
  const [title, , view] = VIEWS[id];
  const mine = ++seq;
  const key = document.activeElement?.closest?.('#main') && document.activeElement.dataset.key;
  const nodes = await view(arg);
  if (mine !== seq) return;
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
  if (key) main.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
onRefresh(render);

(async () => {
  try {
    applyTheme(await getMeta('theme', 'auto'));
    await loadPhotos();
    addEventListener('hashchange', render);
    await render();
    persist();
  } catch (err) {
    console.error(err);
    main.replaceChildren(h('p', { class: 'empty' }, 'Storage is not available. Private browsing may be blocking it.'));
  }
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    if (had) navigator.serviceWorker.addEventListener('controllerchange', () => toast('Updated. Reopen the app to use the new version.'));
  }
})();
