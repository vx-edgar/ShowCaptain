'use strict';
// Start screen: Schedule is a fourth "Start in" choice and opens the app straight into the Schedule view
//   xvfb-run -a npx electron --no-sandbox test/start-in.js --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsi-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3500);
  const L = BrowserWindow.getAllWindows().find((w) => /launcher/.test(w.webContents.getURL()));
  check('the start screen is open', !!L);
  if (!L) return app.exit(1);
  const run = (js) => L.webContents.executeJavaScript(js);
  const r = await run(`(() => { const c = document.querySelector('.card[data-mode=schedule]'); const cs = [...document.querySelectorAll('.card')].map((x) => Math.round(x.getBoundingClientRect().width)); return { has: !!c, name: c && c.querySelector('.name').textContent, key: c && c.querySelector('.key').textContent, widths: cs, overflow: [...document.querySelectorAll('.card')].some((x) => x.scrollWidth > x.clientWidth + 1) }; })()`);
  check('Schedule card (key 4) next to Surface, TC Cue, TC Timeline', r.has && r.name === 'Schedule' && r.key === '4' && r.widths.length === 4, r);
  check('the four cards fit', !r.overflow && r.widths.every((w) => w > 120), r);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await L.webContents.capturePage()).toPNG());
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }))`); await sleep(100);
  check('key 4 picks it, button says Open Schedule', await run(`document.querySelector('.card[data-mode=schedule]').classList.contains('sel') && document.querySelector('#open').textContent === 'Open Schedule'`));
  await run(`document.querySelector('#open').click()`); await sleep(4500);
  const W = BrowserWindow.getAllWindows().find((w) => /renderer\/index/.test(w.webContents.getURL()));
  check('the main window opens as Schedule', !!W, BrowserWindow.getAllWindows().map((w) => w.getTitle()));
  if (W) {
    check('and shows the Schedule view', await W.webContents.executeJavaScript(`document.body.dataset.page === 'sched' && !document.querySelector('#schedPanel').classList.contains('hidden')`));
    if (process.env.SHOT2) fs.writeFileSync(process.env.SHOT2, (await W.webContents.capturePage()).toPNG());
  }
  console.log(failed ? '\nFAILED' : '\nall start-in checks passed');
  app.exit(failed ? 1 : 0);
});
