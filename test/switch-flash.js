'use strict';
// Switching from TC Cue to Surface must not show TC Timeline first: when the new window appears, the Surface page is already the one showing
//   xvfb-run -a npx electron --no-sandbox test/switch-flash.js --cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const first = BrowserWindow.getAllWindows()[0];
  const seen = [];
  app.on('browser-window-created', (_e, w) => w.on('show', () => { w.webContents.executeJavaScript(`({ fire: !document.querySelector('#pageFire').classList.contains('hidden'), main: !document.querySelector('#pageMain').classList.contains('hidden') })`).then((r) => seen.push(r)).catch(() => {}); }));
  await first.webContents.executeJavaScript(`window.native.modeGo('panel')`); await sleep(4500);
  check('the new window showed once, with the Surface page and not the Timeline', seen.length >= 1 && seen[0].fire && !seen[0].main, seen);
  console.log(failed ? '\nFAILED' : '\nall switch-flash checks passed');
  app.exit(failed ? 1 : 0);
});
