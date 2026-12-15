'use strict';
// The mode tabs are centred in the window title bar
//   xvfb-run -a npx electron --no-sandbox test/tabs-centre.js --panel --sc-test   (add --cue for TC Cue)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; let bad = false;
  for (const w of [1900, 1750]) {
    win.setSize(w, 800); await sleep(500);
    const r = await win.webContents.executeJavaScript(`(() => { const b = document.querySelector('#viewSw').getBoundingClientRect(); return { off: Math.round((b.left + b.right) / 2 - innerWidth / 2), w: innerWidth }; })()`);
    const ok = Math.abs(r.off) <= 1; if (!ok) bad = true; console.log((ok ? '  ok  ' : 'FAIL  ') + 'tabs centred at width ' + r.w, r);
  }
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage({ x: 0, y: 0, width: 1100, height: 70 })).toPNG());
  app.exit(bad ? 1 : 0);
});
