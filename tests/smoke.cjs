// End to end check. Serves the app itself (from a sub-path) on port 8781, then drives it in Chromium.
//   NODE_PATH=$(npm root -g) node tests/smoke.cjs
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8781);
const BASE = `http://localhost:${PORT}/some/sub/path/`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// In-memory stand-in for the artifact's db, assets and downloads, shared by every "device".
const fake = { docs: new Map(), assets: new Map(), saved: [], fail: false, pages: new Set(), n: 0 };
const col = name => fake.docs.get(name) || fake.docs.set(name, new Map()).get(name);
async function fakeCall(source, op, name, id, body) {
  if (fake.fail && /set|delete|upload/.test(op)) return { error: 'invalid_argument' };
  if (op === 'list') return [...col(name)];
  if (op === 'get') return col(name).get(id) ?? null;
  if (op === 'upload') { const asset = `a${++fake.n}`; fake.assets.set(asset, body); return asset; }
  if (op === 'unasset') return fake.assets.delete(id);
  if (op === 'download') { fake.saved.push({ name, body }); return true; }
  if (op === 'set') col(name).set(id, body); else col(name).delete(id);
  for (const page of fake.pages) page.evaluate(c => window.__notify?.(c), name).catch(() => {});
  return true;
}
function fakeClaude() {
  const call = async (...args) => {
    const out = await window.__fake(...args);
    if (out?.error) throw { code: out.error };
    return out;
  };
  const listeners = new Map();
  const meta = { fromCache: false, hasPendingWrites: false };
  const snapshot = async name => ({ metadata: meta, docs: (await call('list', name)).map(([id, data]) => ({ id, data: () => data })) });
  window.__notify = name => listeners.get(name)?.(name);
  const db = { collection: name => ({
    get: () => snapshot(name),
    onSnapshot(next) { listeners.set(name, async () => next(await snapshot(name))); listeners.get(name)(); return () => {}; },
    doc: id => ({
      get: async () => { const data = await call('get', name, id); return { id, exists: !!data, data: () => data, metadata: meta }; },
      set: data => call('set', name, id, data),
      delete: () => call('delete', name, id),
    }),
  }) };
  const dataURL = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  const assets = {
    upload: async blob => { const id = await call('upload', null, null, await dataURL(blob)); return { id, url: `/_blob/${id}` }; },
    delete: id => call('unasset', null, id),
  };
  const downloads = { save: async ({ filename, data }) => { await call('download', filename, null, await data.text()); return { status: 'saved' }; } };
  const kept = sessionStorage.getItem('hot');
  sessionStorage.removeItem('hot');
  window.claude = {
    use: async name => ({ db, assets, downloads })[name] ?? null,
    hot: { snapshot: fn => { window.__snapshot = fn; }, ready: start => start(kept ? JSON.parse(kept) : {}) },
  };
}

async function artifactChecks(browser, errors, outside, step) {
  const device = async (viewport) => {
    const context = await browser.newContext({ viewport });
    await context.exposeBinding('__fake', fakeCall);
    await context.addInitScript(fakeClaude);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    fake.pages.add(page);
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    context.on('request', r => { if (!r.url().startsWith(`http://localhost:${PORT}/`) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
    await page.goto(`${BASE}#stuff`);
    await page.locator('#main[data-view=stuff]').waitFor();
    return page;
  };
  const phone = await device({ width: 390, height: 844 });
  const laptop = await device({ width: 1280, height: 800 });
  const sheet = page => page.locator('dialog.sheet').last();
  const closed = page => page.locator('dialog.sheet').waitFor({ state: 'detached' });
  const go = async (page, hash) => { await page.goto(BASE + hash); await page.locator(`#main[data-view=${hash.slice(1).split('-')[0]}]`).waitFor(); };

  await phone.getByRole('button', { name: 'Add shoes' }).click();
  await phone.locator('#choosePhotos').setInputFiles(await testPhoto(phone));
  await sheet(phone).locator('button[type=submit]').click();
  await closed(phone);
  await laptop.waitForFunction(() => document.querySelector('.card img.pic')?.naturalWidth > 0);
  assert.equal(fake.assets.size, 1);
  assert.equal([...col('photos').values()][0].asset, 'a1');
  assert.equal(await phone.evaluate(async () => (await indexedDB.databases()).length), 0);
  assert.equal(await phone.locator('link[rel=manifest], meta[http-equiv]').count(), 0);
  step('artifact: a shoe added on the phone appears on the laptop, photo stored as an asset');

  await phone.locator('.cardmain').click();
  await sheet(phone).getByRole('button', { name: 'Edit' }).click();
  await sheet(phone).locator('summary').click();
  await sheet(phone).locator('input[name=name]').fill('Best boots');
  await laptop.locator('.wore').click();
  await laptop.locator('.cardtext', { hasText: 'worn 1×' }).waitFor();
  await sheet(phone).locator('button[type=submit]').click();
  await closed(phone);
  await laptop.getByText('Best boots', { exact: true }).waitFor();
  assert.equal([...col('items').values()][0].wears, 1);
  step('artifact: edits on one device keep changes made on the other');

  await phone.locator('[data-key="cat:tops"]').click();
  await phone.locator('.empty button').click();
  await sheet(phone).getByRole('button', { name: 'Add without a photo' }).click();
  await sheet(phone).locator('summary').click();
  await sheet(phone).locator('input[name=name]').fill('Grey tee');
  fake.fail = true;
  await sheet(phone).locator('button[type=submit]').click();
  await sheet(phone).getByText('Couldn’t save, try again').waitFor();
  assert.equal(await sheet(phone).locator('input[name=name]').inputValue(), 'Grey tee');
  await go(laptop, '#shop');
  await laptop.getByLabel('Add to shopping list').fill('Laces');
  await laptop.getByRole('button', { name: 'Add', exact: true }).click();
  await laptop.locator('#toast', { hasText: 'Couldn’t save, try again' }).waitFor();
  assert.equal(await laptop.getByLabel('Add to shopping list').inputValue(), 'Laces');
  fake.fail = false;
  await sheet(phone).locator('button[type=submit]').click();
  await closed(phone);
  assert.equal(col('items').size, 2);
  step('artifact: failed writes say so and keep what was typed');

  await phone.locator('.fab').click();
  await sheet(phone).getByRole('button', { name: 'Add without a photo' }).click();
  await sheet(phone).locator('summary').click();
  await sheet(phone).locator('input[name=name]').fill('Half typed');
  await phone.evaluate(() => sessionStorage.setItem('hot', JSON.stringify(window.__snapshot())));
  await phone.reload();
  await phone.locator('dialog.sheet input[name=name]').waitFor();
  assert.equal(await phone.locator('dialog.sheet input[name=name]').inputValue(), 'Half typed');
  await phone.keyboard.press('Escape');
  step('artifact: an open form comes back after a page update');

  await go(phone, '#pack');
  await phone.locator('[data-template=weekend]').click();
  await phone.locator('.packrow').first().waitFor();
  const list = await phone.evaluate(() => location.hash);
  assert.match(list, /^#pack-[a-z0-9]+$/);
  await go(laptop, list);
  await phone.locator('.packrow[data-name=Jocks] input').check();
  await laptop.locator('.packrow[data-name=Socks] input').check();
  for (const page of [phone, laptop]) await page.getByText(/^2 of \d+ packed/).waitFor();
  step('artifact: ticks from two devices on one list both stick');

  await go(phone, '#backup');
  await phone.getByText('saved online').waitFor();
  assert.equal(await phone.getByRole('heading', { name: 'Storage' }).count(), 0);
  await phone.locator('#export').click();
  await phone.getByText('Backup exported').waitFor();
  const backup = fake.saved[0];
  assert.match(backup.name, /^wardrobe-backup-.*\.json$/);
  const items = JSON.stringify([...col('items')]);
  fake.docs.clear();
  fake.assets.clear();
  await phone.reload();
  await phone.locator('#import').setInputFiles({ name: backup.name, mimeType: 'application/json', buffer: Buffer.from(backup.body) });
  await sheet(phone).getByRole('button', { name: 'Replace everything' }).click();
  await sheet(phone).getByRole('button', { name: 'Yes, replace' }).click();
  await phone.getByText('Backup imported').waitFor();
  assert.equal(JSON.stringify([...col('items')]), items);
  assert.equal(fake.assets.size, 1);
  await go(phone, '#stuff');
  await phone.locator('[data-key="cat:shoes"]').click();
  await phone.waitForFunction(() => document.querySelector('.card img.pic')?.naturalWidth > 0);
  step('artifact: export and import through the downloads capability, photos included');
  for (const page of fake.pages) await page.context().close();
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/_blob/')) {
    const data = fake.assets.get(req.url.slice(7));
    if (!data) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    return res.end(Buffer.from(data.split(',')[1], 'base64'));
  }
  let rel = new URL(req.url, BASE).pathname.replace('/some/sub/path/', '') || 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// A wide JPEG carrying EXIF orientation 6 (rotate 90°) plus a fake location string.
async function testPhoto(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1600; c.height = 800;
    const g = c.getContext('2d');
    g.fillStyle = '#d9d2c4'; g.fillRect(0, 0, 1600, 800);
    g.fillStyle = '#6b4a33'; g.fillRect(300, 250, 1000, 300);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const jpg = Buffer.from(b64, 'base64');
  const tiff = Buffer.concat([Buffer.from('4d4d002a00000008' + '0001' + '011200030000000100060000' + '00000000', 'hex'), Buffer.from('SECRET-GPS')]);
  const body = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return { name: 'shoe.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpg.subarray(0, 2), head, body, jpg.subarray(2)]) };
}

const storedPhotos = page => page.evaluate(async () => {
  const store = await import(new URL('js/store.js', document.baseURI).href);
  return Promise.all((await store.all('photos')).map(async p => {
    const bmp = await createImageBitmap(p.blob);
    return { w: bmp.width, h: bmp.height, type: p.blob.type, leaked: /Exif|SECRET-GPS/.test(await p.blob.text()) };
  }));
});

(async () => {
  await new Promise((res, rej) => server.once('error', rej).listen(PORT, res));
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [], outside = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  context.on('request', r => { const u = r.url(); if (!u.startsWith(`http://localhost:${PORT}/`) && !/^(blob|data):/.test(u)) outside.push(u); });

  const step = msg => console.log('ok -', msg);
  const tab = async name => { await page.goto(`${BASE}#${name}`); await page.locator(`#main[data-view=${name}]`).waitFor(); };
  const sheet = () => page.locator('dialog.sheet').last();
  const chip = (group, value) => sheet().locator(`input[name=${group}][value="${value}"]`).check({ force: true });
  const save = async () => { await sheet().locator('button[type=submit]').click(); await page.locator('dialog.sheet').waitFor({ state: 'detached' }); };

  await tab('stuff');
  await page.getByRole('heading', { name: 'Start with your shoes' }).waitFor();
  await page.getByRole('button', { name: 'Add shoes' }).click();
  await page.locator('#choosePhotos').setInputFiles(await testPhoto(page));
  await chip('colour', 'brown');
  await chip('condition', 'replace');
  await chip('about', '2');
  await sheet().locator('select[name=basic]').selectOption('boots');
  await save();
  await page.reload();
  await page.getByText('Brown shoes', { exact: true }).waitFor();
  assert.match(await page.locator('.card small').innerText(), /about 2 yrs/);
  await page.waitForFunction(() => document.querySelector('.card img.pic')?.naturalWidth > 0);
  assert.deepEqual(await storedPhotos(page), [{ w: 500, h: 1000, type: 'image/jpeg', leaked: false }]);
  step('shoe saved with a resized, upright, metadata-free photo and survives reload');

  await tab('shop');
  await page.locator('.shoprow', { hasText: 'Brown shoes' }).waitFor();
  await page.getByLabel('Price of Brown shoes in AUD').fill('180');
  await page.getByLabel('Price of Brown shoes in AUD').press('Tab');
  await page.waitForFunction(() => document.querySelector('#total').textContent.includes('180'));
  step('Replace item is on the shopping list with a running total');

  await tab('basics');
  assert.equal(await page.locator('[data-basic=boots]').innerText(), '1 / 1');
  assert.equal(await page.locator('[data-basic=jocks]').innerText(), '0 / 10');
  await page.getByRole('button', { name: 'More: Jocks you have' }).click();
  await page.waitForFunction(() => document.querySelector('[data-basic=jocks]').textContent === '1 / 10');
  step('basics counts follow items and steppers');

  // A top and bottom without photos, one with a hostile name.
  const nasty = '<img src=x onerror="window.pwned=1">';
  for (const [cat, name] of [['tops', nasty], ['bottoms', 'Work chinos']]) {
    await tab('stuff');
    await page.locator(`[data-key="cat:${cat}"]`).click();
    await page.locator('.empty button').click();
    await sheet().getByRole('button', { name: 'Add without a photo' }).click();
    await sheet().locator('summary').click();
    await sheet().locator('input[name=name]').fill(name);
    await save();
    await page.getByText(name, { exact: true }).waitFor();
  }
  assert.equal(await page.evaluate(() => window.pwned), undefined);
  step('photo-less items save and entered text stays text');

  await page.getByRole('button', { name: 'Wore Work chinos today' }).click();
  await page.getByRole('button', { name: 'Work chinos: worn today' }).waitFor();
  await page.getByRole('button', { name: 'Work chinos: worn today' }).click();
  await page.locator('.cardtext', { hasText: 'worn 1×' }).waitFor();
  await page.getByRole('button', { name: 'Not worn 6 mo.' }).click();
  await page.getByRole('heading', { name: 'Nothing matches' }).waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('.cardmain').first().click();
  await sheet().getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('heading', { name: 'No pants & shorts yet' }).waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('Work chinos', { exact: true }).waitFor();
  step('wore today counts once a day, delete can be undone');

  await tab('stuff');
  await page.locator('[data-key="cat:accessories"]').click();
  await page.locator('.empty button').click();
  const photo = await testPhoto(page);
  await page.locator('#choosePhotos').setInputFiles([photo, photo, photo]);
  await sheet().getByText('Photo 1 of 3').waitFor();
  await chip('colour', 'black');
  await sheet().getByRole('button', { name: 'Save, next photo' }).click();
  await sheet().getByText('Photo 2 of 3').waitFor();
  await sheet().getByRole('button', { name: 'Save all 2 like this' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.card img.pic').length === 3);
  step('several photos make several items');

  await tab('shop');
  assert.equal(await page.locator('details.missing[open]').count(), 0);
  await page.locator('details.missing[data-group=shoes] summary').click();
  await page.locator('details.missing[open] .shoprow').first().waitFor();
  step('missing basics are grouped and start closed');

  await tab('stuff');
  await page.locator('[data-key="cat:bottoms"]').click();
  await page.getByText('Work chinos', { exact: true }).waitFor();
  await page.locator('.cardmain').click();
  await sheet().getByRole('button', { name: 'In the wash' }).click();
  await page.locator('.badge', { hasText: 'In the wash' }).waitFor();
  await tab('mix');
  await page.getByRole('heading', { name: 'Not quite enough to mix yet' }).waitFor();
  await tab('stuff');
  await page.locator('.cardmain').click();
  await sheet().getByRole('button', { name: 'Clean again' }).click();
  await page.locator('.badge', { hasText: 'In the wash' }).waitFor({ state: 'detached' });
  await page.locator('.cardmain').click();
  await sheet().getByRole('button', { name: 'Edit' }).click();
  await chip('fit', 'tight');
  await save();
  await tab('shop');
  await page.locator('section', { hasText: 'Consider replacing' }).locator('.shoprow', { hasText: 'Work chinos' }).waitFor();
  step('wash hides an item from Mix; a bad fit is suggested for replacing');

  await tab('mix');
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await page.getByRole('button', { name: 'Save outfit' }).click();
  await page.locator('.outfits li').waitFor();
  await page.reload();
  assert.equal(await page.locator('.outfits li').count(), 1);
  step('outfit saves');

  await tab('pack');
  await page.locator('[data-template=weekend]').click();
  const qty = name => page.locator(`.packrow[data-name="${name}"] output`).innerText();
  await page.locator('.packrow').first().waitFor();
  assert.deepEqual([await qty('Jocks'), await qty('Tops'), await qty('Phone charger')], ['3', '2', '1']);
  await page.locator('#nights').fill('5');
  await page.locator('#nights').press('Tab');
  await page.waitForFunction(() => document.querySelector('.packrow[data-name=Jocks] output').textContent === '6');
  assert.deepEqual([await qty('Tops'), await qty('Phone charger')], ['5', '1']);
  await page.locator('.packrow[data-name=Jocks] input').check();
  await page.getByText(/^1 of \d+ packed/).waitFor();
  await page.getByRole('button', { name: 'From my wardrobe' }).click();
  await sheet().locator('.picker label', { hasText: 'Work chinos' }).locator('input').check();
  await sheet().getByRole('button', { name: 'Add to list' }).click();
  await page.locator('.packrow[data-name="Work chinos"]').waitFor();
  step('packing list scales with nights and takes own items');

  await tab('backup');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wardrobe-')), 'backup.json');
  await download.saveAs(file);
  const snapshot = () => page.evaluate(async () => {
    const store = await import(new URL('js/store.js', document.baseURI).href);
    const out = {};
    for (const s of store.STORES.filter(s => s !== 'meta')) out[s] = s === 'photos'
      ? await Promise.all((await store.all(s)).map(async p => [p.id, Array.from(new Uint8Array(await p.blob.arrayBuffer())).join()]))
      : await store.all(s);
    return out;
  });
  const before = await snapshot();
  await page.evaluate(async () => (await import(new URL('js/store.js', document.baseURI).href)).write({}, { clear: true }));
  await page.reload();
  await tab('stuff');
  await page.getByRole('heading', { name: 'Start with your shoes' }).waitFor();
  await tab('backup');
  await page.locator('#import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') });
  await sheet().getByRole('button', { name: 'OK' }).click();
  await page.locator('#import').setInputFiles(file);
  await sheet().getByRole('button', { name: 'Replace everything' }).click();
  await sheet().getByRole('button', { name: 'Yes, replace' }).click();
  await page.getByText('Backup imported').waitFor();
  assert.deepEqual(await snapshot(), before);
  await page.locator('#import').setInputFiles(file);
  await sheet().getByRole('button', { name: 'Merge with what’s here' }).click();
  await page.locator('dialog.sheet').waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  assert.deepEqual(await snapshot(), before);
  fs.rmSync(path.dirname(file), { recursive: true });
  step('export, wipe, import restores everything; merging it again duplicates nothing');

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  server.closeAllConnections();
  await new Promise(res => server.close(res));
  await context.setOffline(true);
  await tab('stuff');
  await page.reload();
  await page.getByText('Brown shoes', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.card img.pic')?.naturalWidth > 0);
  await tab('pack');
  await page.getByText('Weekend away').first().waitFor();
  step('works offline after reload, from a sub-path');

  assert.deepEqual(errors, [], 'console errors');
  assert.deepEqual(outside, [], 'outside requests');
  step('no console errors, no outside requests');

  await new Promise(res => server.listen(PORT, res));
  errors.length = outside.length = 0;
  await artifactChecks(browser, errors, outside, step);
  // The two rejected writes are expected and caught by the app, so nothing should be logged.
  assert.deepEqual(errors, [], 'console errors (artifact)');
  assert.deepEqual(outside, [], 'outside requests (artifact)');
  step('artifact: no console errors, no outside requests');
  server.closeAllConnections();
  server.close();
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
