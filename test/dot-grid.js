'use strict';
//   xvfb-run -a npx electron --no-sandbox test/dot-grid.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tdg-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`); await sleep(500);
  for (const [ui, th] of [['', 'dark'], ['win11', 'dark'], ['win11', 'light']]) {
    await run(`document.documentElement.dataset.ui = ${JSON.stringify(ui)}; ${ui ? '' : 'delete document.documentElement.dataset.ui;'} document.documentElement.dataset.scheme = ${JSON.stringify(th)}`); await sleep(150);
    const bg = await run(`getComputedStyle(document.querySelector('.fire-grid')).backgroundImage`);
    check(`${ui || 'classic'}/${th}: dots, no lines`, /radial-gradient/.test(bg) && !/linear-gradient/.test(bg), bg.slice(0, 80));
  }
  await run(`__sc.setGrid && __sc.setGrid(2)`); await sleep(300);
  check('fine grid: main dots + minor dots', (await run(`getComputedStyle(document.querySelector('.fire-grid')).backgroundImage.match(/radial-gradient/g).length`)) === 2);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage({ x: 300, y: 200, width: 400, height: 260 })).toPNG());
  console.log(failed ? '\nFAILED' : '\nall dot-grid checks passed');
  app.exit(failed ? 1 : 0);
});
