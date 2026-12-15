'use strict';
// Headless test for the Elements list as a layer stack:
//   xvfb-run -a npx electron --no-sandbox test/layer-list.js --panel --sc-test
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

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  await run(`(() => { const sc = __sc; ['A', 'B', 'C'].forEach((n) => { sc.addFireItem('button'); const it = sc.S.fire.items[sc.S.fire.items.length - 1]; it.label = n; }); sc.renderFire(); })()`);
  const names = () => run(`[...document.querySelectorAll('#fireList .frow .fname, #fireList .ffold .fname')].map((n) => n.textContent)`);
  const order = () => run(`__sc.S.fire.items.map((i) => i.label)`);
  check('top of the list is the front (last drawn)', JSON.stringify(await names()) === '["C","B","A"]', await names());
  const id = (n) => run(`__sc.S.fire.items.find((i) => i.label === '${n}').id`);
  const dnd = async (kind, sel, tsel, frac) => run(`(() => {
    const list = document.getElementById('fireList'), src = list.querySelector(${JSON.stringify(sel)}), tg = list.querySelector(${JSON.stringify(tsel)});
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    const r = tg.getBoundingClientRect(); const y = r.top + r.height * ${frac};
    tg.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
    tg.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
  })()`);
  const row = async (n) => `#fireList .frow[data-id="${await id(n)}"]`;
  await dnd('item', await row('A'), await row('C'), 0.2);        // A above C: A to the front
  check('dragging A above C brings A to the front', JSON.stringify(await order()) === '["B","C","A"]', await order());
  check('list shows A at the top', JSON.stringify(await names()) === '["A","C","B"]', await names());
  await dnd('item', await row('A'), await row('B'), 0.8);        // A below B: A to the back
  check('dragging A below B sends A to the back', JSON.stringify(await order()) === '["A","B","C"]', await order());
  // folder as a layer
  await run(`(() => { const sc = __sc; const f = { id: 'f1', page: sc.curPage(), name: 'Group', open: true }; sc.S.fire.folders = [f]; sc.S.fire.items.forEach((i) => { if (i.label !== 'C') i.folder = 'f1'; }); sc.renderFire(); })()`);
  check('folder block sits where its top member is', JSON.stringify(await names()) === '["C","Group","B","A"]', await names());
  await dnd('folder', '#fireList .ffold[data-fid="f1"]', await row('C'), 0.2);   // folder above C
  check('dragging the folder above C puts the group in front', JSON.stringify(await order()) === '["C","A","B"]', await order());
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall layer-list checks passed');
  app.exit(failed ? 1 : 0);
});
