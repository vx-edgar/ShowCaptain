'use strict';
// Headless test: drag a page tab to reorder pages
//   xvfb-run -a npx electron --no-sandbox test/page-drag.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; sc.firePageAct('add'); sc.firePageAct('add'); sc.renderFire(); })()`);
  await sleep(300);
  const order = () => run(`__sc.S.fire.pages.map((p) => p.name)`);
  const o0 = await order();
  check('three pages, tabs draggable', o0.length === 3 && await run(`[...document.querySelectorAll('#firePages .fpg')].every((t) => t.draggable)`), o0);
  const ids = await run(`__sc.S.fire.pages.map((p) => p.id)`);
  const drag = (from, to, after) => run(`(() => { const bar = document.querySelector('#firePages'); const a = bar.querySelector('[data-pg="${from}"]'), b = bar.querySelector('[data-pg="${to}"]'); const dt = new DataTransfer(); a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); const r = b.getBoundingClientRect(); const x = r.left + r.width * ${after ? 0.8 : 0.2}; b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, dataTransfer: dt })); const mark = b.classList.contains('${after ? 'pg-dr' : 'pg-dl'}'); b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, dataTransfer: dt })); return mark; })()`);
  const mk = await drag(ids[0], ids[2], true); await sleep(200);
  const o1 = await run(`__sc.S.fire.pages.map((p) => p.id)`);
  check('drop marker shown on the landing side', mk === true);
  check('first page dragged after the last', JSON.stringify(o1) === JSON.stringify([ids[1], ids[2], ids[0]]), o1);
  await drag(ids[0], ids[1], false); await sleep(200);
  const o2 = await run(`__sc.S.fire.pages.map((p) => p.id)`);
  check('dragged before the first', JSON.stringify(o2) === JSON.stringify([ids[0], ids[1], ids[2]]), o2);
  check('remote layout has the same order', JSON.stringify(await run(`__sc.remoteLayoutPayload().layout.pages.map((p) => p.id)`)) === JSON.stringify(o2));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall page-drag checks passed');
  app.exit(failed ? 1 : 0);
});
