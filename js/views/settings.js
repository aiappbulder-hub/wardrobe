import { all, getMeta, setMeta, persist, persisted } from '../store.js';
import { h, button, chips, ask, toast, refresh } from '../ui.js';
import { exportBackup, parseBackup, restore } from '../backup.js';

export function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

async function importFile(file) {
  let data;
  try { data = parseBackup(await file.text()); }
  catch (e) { return ask('Cannot import', e.message, [['ok', 'OK', 'primary']]); }
  const have = (await all('items')).length;
  const summary = `The backup has ${data.items.length} item(s), ${data.outfits.length} outfit(s) and ${data.lists.length} packing list(s). This device has ${have} item(s).`;
  let mode = await ask('Import backup', summary, [['merge', 'Merge with what’s here', 'primary'], ['replace', 'Replace everything'], [null, 'Cancel', 'ghost']]);
  if (mode === 'replace') mode = await ask('Replace everything?', 'Everything on this device is removed and the backup takes its place. This cannot be undone.',
    [['replace', 'Yes, replace', 'danger'], [null, 'Cancel', 'ghost']]);
  if (!mode) return;
  try { await restore(data, mode); }
  catch { return ask('Import failed', 'Nothing was changed. The device may be out of space.', [['ok', 'OK', 'primary']]); }
  await refresh();
  toast('Backup imported');
}

export default async function settings() {
  const [last, theme, safe, items, est] = await Promise.all([getMeta('lastBackup', 0), getMeta('theme', 'auto'), persisted(), all('items'),
    navigator.storage?.estimate?.() ?? {}]);
  return [
    h('section', { class: 'panel' }, h('h2', {}, 'Backup'),
      h('p', {}, 'Your wardrobe lives only on this device. Export a copy now and then and keep it somewhere else.'),
      h('p', { class: 'hint' }, last ? `Last backup: ${new Date(last).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Never backed up'),
      h('div', { class: 'actions wrap' },
        button('Export backup', async () => { await exportBackup(); await refresh(); toast('Backup saved to your downloads'); }, 'primary', { id: 'export' }),
        h('label', { class: 'btn' }, 'Import backup', h('input', { id: 'import', type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: e => {
          const file = e.target.files[0];
          e.target.value = '';
          if (file) importFile(file);
        } })))),
    h('section', { class: 'panel' }, h('h2', {}, 'Appearance'),
      chips('Theme', 'theme', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], theme, async v => { await setMeta('theme', v); applyTheme(v); })),
    h('section', { class: 'panel' }, h('h2', {}, 'Storage'),
      h('p', {}, `${items.length} item${items.length === 1 ? '' : 's'}${est.usage ? `, about ${(est.usage / 1048576).toFixed(1)} MB used` : ''}.`),
      h('p', { class: 'hint' }, safe ? 'The browser has agreed to keep this data.' : 'The browser may clear this data if the device runs very low on space. Installing to your home screen helps.'),
      !safe && button('Ask the browser to keep it', async () => { toast(await persist() ? 'Done' : 'The browser said no for now. Back up instead.'); refresh(); })),
    h('section', { class: 'panel' }, h('h2', {}, 'Privacy'),
      h('p', {}, 'No account, no tracking, nothing uploaded. Photos are resized on this device, which removes location details.')),
  ];
}
