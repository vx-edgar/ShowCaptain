'use strict';
// Surface Edit Elements list: the lock button sits right next to the eye, and still locks
//   xvfb-run -a npx electron --no-sandbox test/list-lock.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tll-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.setPage && sc.setPage('fire'); sc.S.ui.fireEdit = true; sc.addFireItem('button'); sc.renderFire(); })()`);
  await sleep(500);
  const r = await run(`(() => { const row = document.querySelector('#fireList .frow'); const k = [...row.children].map((c) => c.dataset.fl || c.className.split(' ')[0]); const e = row.querySelector('.eye').getBoundingClientRect(), l = row.querySelector('.lk').getBoundingClientRect(), h = [...document.querySelectorAll('.frow-head span')].map((s) => Math.round(s.getBoundingClientRect().left)), c = [...row.children].slice(0, 3).map((x) => Math.round(x.getBoundingClientRect().left)); return { k, gap: Math.round(l.left - e.right), h, c }; })()`);
  check('order: eye, lock, enabled, colour, name', r.k[0] === 'eye' && r.k[1] === 'lock' && r.k[2] === 'check', r);
  check('lock is right beside the eye', r.gap >= 0 && r.gap < 20, r);
  check('the Show / Lock / On headings line up with their columns', r.h.slice(0, 3).every((x, i) => Math.abs(x - r.c[i]) < 4), r);
  await run(`document.querySelector('#fireList .frow .lk').click()`); await sleep(200);
  check('clicking the lock still locks the element', await run(`__sc.S.fire.items.filter((i) => i.kind === 'button').pop().locked === true`));
  if (process.env.SHOT) { const b = await run(`(() => { const r = document.querySelector('#fireListDock').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: 200 }; })()`); fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage(b)).toPNG()); }
  console.log(failed ? '\nFAILED' : '\nall list-lock checks passed');
  app.exit(failed ? 1 : 0);
});
