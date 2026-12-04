'use strict';
// Device map: a button next to Close in the Devices window, and an entry under View; the Surface Edit grid is lines again
//   xvfb-run -a npx electron --no-sandbox test/devmap-entry.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tdm-')); app.setPath('userData', tmp);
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
  await run(`(() => { __sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`); await sleep(400);
  for (const ui of ['', 'win11']) {
    await run(`${ui ? "document.documentElement.dataset.ui = 'win11'" : 'delete document.documentElement.dataset.ui'}`); await sleep(150);
    const bg = await run(`getComputedStyle(document.querySelector('.fire-grid')).backgroundImage`);
    check(`${ui || 'classic'}: Surface Edit grid is lines again`, /linear-gradient/.test(bg) && !/radial-gradient/.test(bg), bg.slice(0, 60));
  }
  check('View menu has Device map', await run(`!!document.querySelector('#viewMenu [data-cmd=devmap]')`));
  await run(`document.querySelector('#devBtn').click()`); await sleep(400);
  const r = await run(`(() => { const m = document.querySelector('#devMapBtn'), c = document.querySelector('#devClose'), a = m.getBoundingClientRect(), b = c.getBoundingClientRect(); return { gap: Math.round(b.left - a.right), same: Math.round(a.top) === Math.round(b.top), vis: !!m.offsetWidth }; })()`);
  check('Devices window: Device map button right next to Close', r.vis && r.same && r.gap >= 0 && r.gap < 20, r);
  await run(`document.querySelector('#devMapBtn').click()`); await sleep(800);
  check('it closes Devices and opens the Device map', await run(`!document.querySelector('#devPanel').classList.contains('open') && !!document.querySelector('#devMapPage') && !document.querySelector('#devMapPage').classList.contains('hidden')`));
  await run(`document.querySelector('#viewSw [data-v=panel]').click()`); await sleep(500);
  await run(`document.querySelector('#viewMenu [data-cmd=devmap]').click()`); await sleep(600);
  check('View > Device map opens it too', await run(`!document.querySelector('#devMapPage').classList.contains('hidden')`));
  console.log(failed ? '\nFAILED' : '\nall devmap-entry checks passed');
  app.exit(failed ? 1 : 0);
});
