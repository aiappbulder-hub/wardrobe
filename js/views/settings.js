import { all, getMeta, persist, persisted, remote } from '../store.js';
import { h, button, chips, ask, toast, refresh } from '../ui.js';
import { exportBackup, canExport, parseBackup, restore } from '../backup.js';

// The host page may set data-theme itself; "Match device" puts that back.
const hosted = document.documentElement.dataset.theme;
export const savedTheme = () => { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } };
export function applyTheme(theme) {
  try { localStorage.setItem('theme', theme); } catch { /* not remembered */ }
  const value = theme === 'light' || theme === 'dark' ? theme : hosted;
  if (value) document.documentElement.dataset.theme = value;
  else delete document.documentElement.dataset.theme;
}

async function importFile(file) {
  let data;
  try { data = parseBackup(await file.text()); }
  catch (e) { return ask('Cannot import', e.message, [['ok', 'OK', 'primary']]); }
  const have = (await all('items')).length;
  const summary = `The backup has ${data.items.length} item(s), ${data.outfits.length} outfit(s) and ${data.lists.length} packing list(s). Your wardrobe has ${have} item(s) now.`;
  let mode = await ask('Import backup', summary, [['merge', 'Merge with what’s here', 'primary'], ['replace', 'Replace everything'], [null, 'Cancel', 'ghost']]);
  if (mode === 'replace') mode = await ask('Replace everything?', 'Your whole wardrobe is removed and the backup takes its place. This cannot be undone.',
    [['replace', 'Yes, replace', 'danger'], [null, 'Cancel', 'ghost']]);
  if (!mode) return;
  toast('Importing…');
  try { await restore(data, mode); }
  catch {
    await refresh();
    return ask('Import didn’t finish', remote ? 'Couldn’t save, try again. Nothing you had was removed, but some of the backup may already be in.' : 'Nothing was changed. The device may be out of space.', [['ok', 'OK', 'primary']]);
  }
  await refresh();
  toast('Backup imported');
}

export default async function settings() {
  const [last, safe, items, est] = await Promise.all([getMeta('lastBackup', 0), persisted(), all('items'),
    (!remote && navigator.storage?.estimate?.()) || {}]);
  return [
    h('section', { class: 'panel' }, h('h2', {}, 'Backup'),
      h('p', {}, remote ? 'Your wardrobe is saved online with this page in your Claude account, so phone and laptop show the same things. Export a copy now and then so you have your own.'
        : 'Your wardrobe lives only on this device. Export a copy now and then and keep it somewhere else.'),
      h('p', { class: 'hint' }, last ? `Last backup: ${new Date(last).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Never backed up'),
      !canExport() && h('p', { class: 'hint' }, 'Exporting isn’t available in this view.'),
      h('div', { class: 'actions wrap' },
        canExport() && button('Export backup', async () => { if (await exportBackup()) { await refresh(); toast('Backup exported'); } }, 'primary', { id: 'export' }),
        h('label', { class: 'btn' }, 'Import backup', h('input', { id: 'import', type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: e => {
          const file = e.target.files[0];
          e.target.value = '';
          if (file) importFile(file);
        } })))),
    h('section', { class: 'panel' }, h('h2', {}, 'Appearance'),
      chips('Theme', 'theme', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], savedTheme(), applyTheme)),
    remote ? h('section', { class: 'panel' }, h('h2', {}, 'Privacy'),
      h('p', {}, `${items.length} item${items.length === 1 ? '' : 's'}. Only you can read your records. Photos are resized and stripped of location details before they are uploaded.`),
      h('p', { class: 'hint' }, 'Keep this page unshared to keep your wardrobe to yourself.'))
    : [h('section', { class: 'panel' }, h('h2', {}, 'Storage'),
      h('p', {}, `${items.length} item${items.length === 1 ? '' : 's'}${est.usage ? `, about ${(est.usage / 1048576).toFixed(1)} MB used` : ''}.`),
      h('p', { class: 'hint' }, safe ? 'The browser has agreed to keep this data.' : 'The browser may clear this data if the device runs very low on space. Installing to your home screen helps.'),
      !safe && button('Ask the browser to keep it', async () => { toast(await persist() ? 'Done' : 'The browser said no for now. Back up instead.'); refresh(); })),
    h('section', { class: 'panel' }, h('h2', {}, 'Privacy'),
      h('p', {}, 'No account, no tracking, nothing uploaded. Photos are resized on this device, which removes location details.'))],
  ];
}
