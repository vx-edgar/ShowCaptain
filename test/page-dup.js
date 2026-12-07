'use strict';
// Duplicate a Surface page with all its elements, folders and references
//   xvfb-run -a npx electron --no-sandbox test/page-dup.js --panel --sc-test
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
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc, S = sc.S; S.ui.fireEdit = true; for (let i = 0; i < 3; i++) sc.addFireItem('button'); const it = S.fire.items; it.forEach((x, i) => { x.label = 'B' + i; });
    S.fire.folders = [{ id: 'f1', page: sc.curPage(), name: 'Group', open: true }]; it[1].folder = 'f1'; sc.renderFire(); window.P1 = sc.curPage(); })()`);
  await sleep(300);
  check('Duplicate page button is there', await run(`!!document.querySelector('[data-pa="dup"]')`));
  await run(`document.querySelector('[data-pa="dup"]').click()`); await sleep(500);
  const r = await run(`(() => { const S = __sc.S, cur = __sc.curPage(), a = S.fire.items.filter((i) => i.page === P1), b = S.fire.items.filter((i) => i.page === cur);
    return { pages: S.fire.pages.map((p) => p.name), cur: cur !== P1, a: a.length, b: b.length, labels: b.map((i) => i.label), idsNew: b.every((i) => !a.some((x) => x.id === i.id)), folder: b.filter((i) => i.folder).map((i) => S.fire.folders.find((f) => f.id === i.folder).page === cur), folders: S.fire.folders.length }; })()`);
  check('a new page is added after the first and becomes current', r.pages.length === 2 && /copy/.test(r.pages[1]) && r.cur, r);
  check('every element is copied with its own id', r.a === 3 && r.b === 3 && r.idsNew && r.labels.join() === 'B0,B1,B2', r);
  check('the folder is copied and the element is in the copy of it', r.folders === 2 && r.folder.length === 1 && r.folder[0] === true, r);
  console.log(failed ? '\nFAILED' : '\nall page-dup checks passed');
  app.exit(failed ? 1 : 0);
});
