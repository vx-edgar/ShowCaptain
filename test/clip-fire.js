'use strict';
// Headless test for copy / cut / paste of Surface elements:
//   xvfb-run -a npx electron --no-sandbox test/clip-fire.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
ipcMain.on('mini:config', (_e, c) => miniCfgs.push(c && c.auto));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  await run(`(() => { const sc = __sc, S = sc.S; sc.addFireItem('button'); sc.addFireItem('button'); sc.addFireItem('macro');
    const [a, b, m] = S.fire.items; a.label = 'A'; b.label = 'B'; m.label = 'M'; a.x = 0; a.y = 0; b.x = 4; b.y = 2; m.targets = [{ id: a.id, on: true }, { id: b.id, on: true }];
    S.fire.folders = [{ id: 'f1', page: sc.curPage(), name: 'Group', open: true }]; a.folder = 'f1'; b.folder = 'f1'; sc.renderFire(); })()`);
  const key = (k, extra) => run(`document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: ${JSON.stringify(k)}, ctrlKey: true, bubbles: true, cancelable: true }, ${JSON.stringify(extra || {})})))`);
  const ev = (id, mods) => run(`(() => { const el = document.querySelector('#fireGrid .fitem[data-id="${id}"]'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5, ${mods} })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  const ids = await run(`__sc.S.fire.items.map((i) => i.id)`);
  await ev(ids[0], ''); await ev(ids[1], 'ctrlKey: true'); await ev(ids[2], 'ctrlKey: true');
  await key('c'); await sleep(300);
  const clip = await run(`window.native.clipRead()`);
  check('clipboard holds a Show Captain payload with 3 elements', /showcaptain-clip/.test(clip) && JSON.parse(clip).data.items.length === 3);
  await key('v'); await sleep(400);
  const n = await run(`__sc.S.fire.items.length`);
  check('paste adds 3 elements', n === 6, n);
  const info = await run(`(() => { const it = __sc.S.fire.items; const a = it[0], b = it[1], a2 = it[3], b2 = it[4], m2 = it[5]; return { dx: a2.x - a.x, dy: a2.y - a.y, rel: (b2.x - a2.x) === (b.x - a.x) && (b2.y - a2.y) === (b.y - a.y), fold: a2.folder === 'f1' && b2.folder === 'f1', ids: new Set(it.map((i) => i.id)).size, macro: m2.targets.map((t) => t.id).join() === a2.id + ',' + b2.id, sel: __sc.S.fire.items.slice(3).length }; })()`);
  check('pasted a little offset', info.dx > 0 && info.dy > 0, info);
  check('relative positions kept', info.rel);
  check('same folder reused', info.fold && (await run(`__sc.S.fire.folders.length`)) === 1);
  check('new ids, all unique', info.ids === 6);
  check('macro points at the pasted buttons', info.macro);
  await key('v'); await sleep(300);
  check('second paste offsets further', (await run(`__sc.S.fire.items[6].x - __sc.S.fire.items[3].x`)) > 0);
  await key('d'); await sleep(300);
  check('Ctrl+D duplicates the selection', (await run(`__sc.S.fire.items.length`)) === 12, await run(`__sc.S.fire.items.length`));
  await key('x'); await sleep(300);
  check('Ctrl+X removes them and keeps them on the clipboard', (await run(`__sc.S.fire.items.length`)) === 9 && /showcaptain-clip/.test(await run(`window.native.clipRead()`)));
  await run(`window.native.clipWrite('just some text')`);
  const before = await run(`__sc.S.fire.items.length`);
  await key('v'); await sleep(300);
  check('other text on the clipboard pastes nothing', (await run(`__sc.S.fire.items.length`)) === before);
  // typing in a text box must not trigger
  await run(`(() => { const i = document.createElement('input'); i.id = 'tmpIn'; document.body.appendChild(i); i.focus(); })()`);
  await run(`window.native.clipWrite(JSON.stringify({ app: 'showcaptain-clip', v: 1, kind: 'fire', data: { items: [{ kind: 'button', label: 'Z', x: 0, y: 0, w: 2, h: 2, color: '#3b8eea', actions: [] }], folders: {}, media: {} } }))`);
  await run(`document.getElementById('tmpIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true, cancelable: true }))`); await sleep(300);
  check('Ctrl+V inside a text box does not paste elements', (await run(`__sc.S.fire.items.length`)) === before);
  await run(`document.getElementById('tmpIn').remove()`);
  await run(`document.body.focus()`);
  await key('v'); await sleep(300);
  check('a minimal element from another project pastes', (await run(`__sc.S.fire.items.length`)) === before + 1);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall clip-fire checks passed');
  app.exit(failed ? 1 : 0);
});
