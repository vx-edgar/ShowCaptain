'use strict';
// Surface Edit: Ctrl+A selects all; Elements list: Ctrl+click toggles, Shift+click / Ctrl+Shift+click takes a range (both directions)
//   xvfb-run -a npx electron --no-sandbox test/select-all-list.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; for (let i = 0; i < 6; i++) sc.addFireItem('button'); const it = sc.S.fire.items; it.forEach((x, i) => { x.label = 'B' + i; x.x = 54 + (i % 3) * 3; x.y = 56 + Math.floor(i / 3) * 3; x.w = 2; x.h = 2; }); it[2].locked = true; sc.S.fire.items[5].hidden = true; sc.renderFire(); window.T = it.map((x) => x.id); })()`);
  await sleep(500);
  // Ctrl+A
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'a', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'a', modifiers: ['control'] }); await sleep(300);
  const all = await run(`[...__sc.fireMulti].sort()`);
  const want = await run(`T.filter((id, i) => i !== 5).sort()`);
  check('Ctrl+A selects every shown element (locked included, hidden left out)', JSON.stringify(all) === JSON.stringify(want), all.length);
  // list rows, in the order the list shows them
  const rowIds = await run(`[...document.querySelectorAll('#fireList .frow')].map((r) => r.dataset.id)`);
  const click = async (id, mods) => { const p = await run(`(() => { const r = document.querySelector('#fireList .frow[data-id="${id}"] .fname, #fireList .frow[data-id="${id}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.55), y: Math.round(r.top + r.height / 2) }; })()`); wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y }); wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers: mods || [] }); await sleep(30); wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers: mods || [] }); await sleep(250); };
  const sel = () => run(`[...__sc.fireMulti].sort()`);
  const set = (a) => JSON.stringify(a.slice().sort());
  await click(rowIds[4]);
  await click(rowIds[1], ['shift', 'control']);                     // Ctrl+Shift+click up the list
  check('Ctrl+Shift+click up the list selects everything in between', set(await sel()) === set(rowIds.slice(1, 5)), (await sel()).length);
  await click(rowIds[0]);
  await click(rowIds[3], ['shift']);                                // Shift+click down the list
  check('Shift+click down the list selects the range', set(await sel()) === set(rowIds.slice(0, 4)), (await sel()).length);
  await click(rowIds[5], ['control']);                              // Ctrl+click adds one
  check('Ctrl+click adds a single element', set(await sel()) === set(rowIds.slice(0, 4).concat([rowIds[5]])), (await sel()).length);
  await click(rowIds[1], ['control']);                              // Ctrl+click again removes it
  check('Ctrl+click on a selected element removes just that one', !(await sel()).includes(rowIds[1]) && (await sel()).length === 4, (await sel()).length);
  console.log(failed ? '\nFAILED' : '\nall select-all-list checks passed');
  app.exit(failed ? 1 : 0);
});
