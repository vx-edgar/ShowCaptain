'use strict';
//   xvfb-run -a npx electron --no-sandbox test/text-seg-size.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.addFireItem('text'); __sc.S.ui.fireEdit = true; __sc.renderFire(); document.documentElement.dataset.ui = 'win11'; })()`);
  await sleep(400);
  const sz = await run(`[...document.querySelectorAll('#fireInsp .tseg button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })`);
  if (process.env.SHOT) { const r = await run(`(() => { const b = document.querySelector('#fireInsp .tseg').getBoundingClientRect(); return { x: Math.round(b.left) - 10, y: Math.round(b.top) - 30, width: 420, height: 100 }; })()`); fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage(r)).toPNG()); }
  const ok = sz.length === 8 && sz.every((q) => q[0] >= 40 && q[1] >= 36);
  console.log((ok ? '  ok  ' : 'FAIL  ') + 'text style buttons are at least 40x36', JSON.stringify(sz));
  app.exit(ok ? 0 : 1);
});
