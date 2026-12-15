'use strict';
// Selecting on the Surface highlights it in the Elements list; a collapsed folder pulses
//   xvfb-run -a npx electron --no-sandbox test/list-select.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc, S = sc.S; S.ui.fireEdit = true; for (let i = 0; i < 4; i++) sc.addFireItem('button'); const it = S.fire.items; it.forEach((x, i) => { x.label = 'B' + i; x.x = i * 3; x.y = 0; });
    S.fire.folders = [{ id: 'f1', page: sc.curPage(), name: 'Group', open: false }]; it[1].folder = 'f1'; it[2].folder = 'f1'; sc.renderFire(); })()`);
  await sleep(300);
  const ids = await run(`__sc.S.fire.items.map((i) => i.id)`);
  const press = (id, ctrl) => run(`(() => { const el = document.querySelector('#fireGrid .fitem[data-id="${id}"]'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: ${!!ctrl}, clientX: r.left + 5, clientY: r.top + 5 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await press(ids[0]); await sleep(200);
  check('selecting a loose element highlights its row', await run(`document.querySelector('#fireList .frow[data-id="${ids[0]}"]').classList.contains('sel')`));
  await press(ids[1]); await sleep(200);
  check('element in a collapsed folder: folder blinks', await run(`document.querySelector('#fireList .ffold[data-fid="f1"]').classList.contains('flash') && getComputedStyle(document.querySelector('#fireList .ffold[data-fid="f1"]')).animationName === 'fflash'`));
  check('the folder stays collapsed', await run(`!document.querySelector('#fireList .frow[data-id="${ids[1]}"]') && __sc.S.fire.folders[0].open === false`));
  check('the previous row is no longer highlighted', await run(`!document.querySelector('#fireList .frow[data-id="${ids[0]}"]').classList.contains('sel')`));
  await run(`(() => { __sc.S.fire.folders[0].open = true; __sc.renderFire(); })()`); await sleep(200);
  check('open folder: the row is highlighted', await run(`document.querySelector('#fireList .frow[data-id="${ids[1]}"]').classList.contains('sel')`));
  await run(`(() => { __sc.S.fire.folders[0].open = false; __sc.renderFire(); })()`);
  await press(ids[3]); await sleep(100); await press(ids[2], true); await sleep(200);
  check('multi-select: loose row highlighted and the folder blinks', await run(`document.querySelector('#fireList .frow[data-id="${ids[3]}"]').classList.contains('sel') && document.querySelector('#fireList .ffold[data-fid="f1"]').classList.contains('flash')`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall list-select checks passed');
  app.exit(failed ? 1 : 0);
});
