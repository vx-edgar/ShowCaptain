'use strict';
// Mac Cmd+F path: the app menu sends 'menu:key' to the page; in Surface Edit that opens the Show window full screen (as Ctrl+F does)
//   xvfb-run -a npx electron --no-sandbox test/mac-menukey.js --panel --sc-test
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
  win.show(); win.focus();
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); document.activeElement && document.activeElement.blur && document.activeElement.blur(); })()`); await sleep(300);
  win.webContents.send('menu:key', 'f'); await sleep(2500);
  const pops = BrowserWindow.getAllWindows().filter((w) => w !== win && !w.isDestroyed() && w.isVisible());
  check('Cmd+F from the menu opens the Show window', pops.length === 1, BrowserWindow.getAllWindows().map((w) => w.getTitle()));
  check('…full screen (kiosk)', pops[0] && pops[0].isKiosk());
  console.log(failed ? 'FAILED' : 'PASS mac-menukey'); app.exit(failed ? 1 : 0);
});
