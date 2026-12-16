'use strict';
// Closing the main window hides it (tray mode): the page keeps running, Show window still opens, Quit really quits.
//   xvfb-run -a npx electron --no-sandbox test/tray.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
process.env.SC_TRAY_TEST = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 60 && !(w = BrowserWindow.getAllWindows().find((x) => x.isVisible())); i++) await sleep(500);
  await sleep(1500);
  await w.webContents.executeJavaScript(`window.__tick = 0; setInterval(() => window.__tick++, 20); 1`);
  w.close(); await sleep(300);
  check('close hides the window instead of destroying it', !w.isDestroyed() && !w.isVisible());
  check('app is still running', BrowserWindow.getAllWindows().length === 1);
  const t0 = await w.webContents.executeJavaScript(`window.__tick`); await sleep(1000);
  const t1 = await w.webContents.executeJavaScript(`window.__tick`);
  check('hidden page keeps running its timers', t1 - t0 > 30, t1 - t0);
  app.on('will-quit', () => { check('app.quit() really quits (close not blocked)', true); console.log(failed ? '\nFAILED' : '\nall tray checks passed'); process.exitCode = failed ? 1 : 0; });
  app.quit();
});
setTimeout(() => { console.log('FAIL  timeout'); app.exit(1); }, 90000);
