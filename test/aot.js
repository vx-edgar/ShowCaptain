'use strict';
// Headless test: AOT (always on top) sits in the title bar, left of Minimize; the top bar is the title bar on Windows
//   xvfb-run -a npx electron --no-sandbox test/aot.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.env.SC_TBO = '1';
const tops = [];
const { BrowserWindow: BW } = require('electron');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860); await sleep(300);
  const run = (js) => win.webContents.executeJavaScript(js);
  check('the page knows it is the title bar (no native one)', await run(`document.documentElement.classList.contains('tbo')`));
  check('the top bar can be dragged to move the window', (await run(`getComputedStyle(document.querySelector('.menubar')).webkitAppRegion || getComputedStyle(document.querySelector('.menubar')).getPropertyValue('-webkit-app-region')`)) === 'drag');
  const a = await run(`(() => { const b = document.querySelector('#aotBtn'), m = document.querySelector('.menubar'); const r = b.getBoundingClientRect(), mr = m.getBoundingClientRect(); return { vis: r.width > 0, text: b.textContent, right: Math.round(mr.right - r.right), last: b === m.querySelector('.menubar-right').lastElementChild, nodrag: getComputedStyle(b).webkitAppRegion }; })()`);
  check('AOT shows on the Surface, at the right end of the top bar (room left for min / max / close)', a.vis && a.text === 'AOT' && a.last && a.right >= 138 && a.right <= 300, a);   // room comes from the OS caption-button area (env titlebar-area), which differs per machine
  check('AOT can be clicked (not part of the drag area)', a.nodrag === 'no-drag', a);
  check('the old Always on top button in the toolbar is gone', await run(`!document.querySelector('#fireTop') || document.querySelector('#fireTop').getBoundingClientRect().width === 0`));
  await run(`document.querySelector('#aotBtn').click()`); await sleep(200);
  check('clicking AOT keeps the window on top and shows it as on', win.isAlwaysOnTop() && await run(`document.querySelector('#aotBtn').classList.contains('on') && document.querySelector('#aotBtn').getAttribute('aria-pressed') === 'true'`));
  await run(`document.querySelector('#aotBtn').click()`); await sleep(200);
  check('clicking again turns it off', !win.isAlwaysOnTop() && await run(`!document.querySelector('#aotBtn').classList.contains('on')`));
  console.log(failed ? '\nFAILED' : '\nall aot checks passed');
  app.exit(failed ? 1 : 0);
});
