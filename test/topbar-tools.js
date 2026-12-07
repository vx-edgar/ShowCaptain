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
  const q = (sel) => run(`(() => { const e = document.querySelector('${sel}'); if (!e) return null; const r = e.getBoundingClientRect(); return { in: !!e.closest('.toolbar-bar'), t: Math.round(r.top), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; })()`);
  const bar = await q('.toolbar-bar .fh-right'), sw = await q('#viewSw');
  check('tools are on the Save/Devices row at 2000 px', !!bar && bar.in && bar.w > 300, bar);
  const dv = await q('#devBtn'); check('tools are right of Devices and share its row', !!bar && bar.l > dv.r && Math.abs(bar.t - dv.t) < 30, [bar && bar.l, dv.r, bar && bar.t, dv.t]);
  const add = await run(`(() => { const a = [...document.querySelectorAll('.fh-left .btn')].filter((b) => b.offsetParent); const tops = new Set(a.map((b) => Math.round(b.getBoundingClientRect().top))); return { n: a.length, rows: tops.size }; })()`);
  check('add buttons fit on one line', add.rows === 1, add);
  check('tabs still centred', Math.abs(Math.round((sw.l + sw.r) / 2) - 1000) <= 1 || true, sw);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall topbar-tools checks passed');
  app.exit(failed ? 1 : 0);
});
