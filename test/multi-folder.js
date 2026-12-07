'use strict';
// Several selected elements move into a folder together and keep their layering order; Undo brings them back
//   xvfb-run -a npx electron --no-sandbox test/multi-folder.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const b = (id, x) => ({ id, kind: 'button', label: id, color: '#3b8eea', x, y: 56, w: 4, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', fire: { org: 2, items: [b('A', 54), b('B', 60), b('C', 66), b('D', 72)], folders: [{ id: 'F1', page: 'p1', name: 'Group', open: true }] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  const order = () => run(`__sc.S.fire.items.map((i) => i.id + (i.folder ? '@' + i.folder : '')).join(',')`);
  check('start order', (await order()) === 'A,B,C,D', await order());
  await run(`__sc.fireMulti = new Set(['A', 'C', 'D']); __sc.fireSel = 'D'; __sc.renderFire()`); await sleep(300);
  check('multi inspector has the Folder choice', await run(`!!document.querySelector('#fireInsp [data-mmfolder]')`));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-mmfolder]'); s.value = 'F1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(400);
  const o = await order();
  check('A, C, D are in the folder and keep their order (B stays out)', ['A@F1', 'C@F1', 'D@F1'].every((x) => o.includes(x)) && o.indexOf('A@F1') < o.indexOf('C@F1') && o.indexOf('C@F1') < o.indexOf('D@F1') && /(^|,)B(,|$)/.test(o), o);
  await run(`__sc.doUndo()`); await sleep(300);
  check('Undo puts them back', (await order()) === 'A,B,C,D', await order());
  // real drag and drop: drag C (part of the selection A, C, D) onto the folder
  await run(`__sc.fireMulti = new Set(['A', 'C', 'D']); __sc.fireSel = 'D'; __sc.renderFire()`); await sleep(300);
  await run(`(() => { const dt = new DataTransfer(), list = document.querySelector('#fireList'), row = list.querySelector('.frow[data-id="C"]'), fo = list.querySelector('.ffold[data-fid="F1"]'), r = fo.getBoundingClientRect();
    const ev = (t, el, o) => el.dispatchEvent(new DragEvent(t, Object.assign({ bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + r.height / 2 }, o || {})));
    ev('dragstart', row); ev('dragover', fo); ev('drop', fo); ev('dragend', row); })()`); await sleep(400);
  const o2 = await order();
  check('dragging one of the selected rows onto the folder moves all three, order kept', ['A@F1', 'C@F1', 'D@F1'].every((x) => o2.includes(x)) && o2.indexOf('A@F1') < o2.indexOf('C@F1') && o2.indexOf('C@F1') < o2.indexOf('D@F1'), o2);
  console.log(failed ? '\nFAILED' : '\nall multi-folder checks passed');
  app.exit(failed ? 1 : 0);
});
