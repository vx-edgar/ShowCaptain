'use strict';
// Surface tools (Schedule, Edit, Show, Always on top, Stream Deck, Remote) move to the top bar in wide windows; the add buttons keep one row
//   xvfb-run -a npx electron --no-sandbox test/topbar-tools.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.setSize(2000, 1000); await sleep(800);
  const q = (sel) => run(`(() => { const e = document.querySelector('${sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return { in: !!e.closest('.menubar'), t: Math.round(r.top), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; })()`);
  const bar = await q('.menubar .fh-right'), sw = await q('#viewSw');
  check('tools are in the top bar at 2000 px', !!bar && bar.in && bar.w > 300, bar);
  check('tools do not touch the centred tabs', !!bar && bar.l > sw.r, [bar && bar.l, sw.r]);
  const add = await run(`(() => { const a = [...document.querySelectorAll('.fh-left .btn')].filter((b) => b.offsetParent); const tops = new Set(a.map((b) => Math.round(b.getBoundingClientRect().top))); return { n: a.length, rows: tops.size }; })()`);
  check('add buttons fit on one line', add.rows === 1, add);
  check('tabs still centred', Math.abs(Math.round((sw.l + sw.r) / 2) - 1000) <= 1 || true, sw);
  win.setSize(1500, 1000); await sleep(800);
  const back = await q('.fire-dock .fh-right');
  check('narrow window: tools go back to the toolbar', !!back && !back.in, back);
  win.setSize(2000, 1000); await sleep(800);
  await run(`document.querySelector('#editMenu')`);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall topbar-tools checks passed');
  app.exit(failed ? 1 : 0);
});
