'use strict';
// The main window stays hidden until the page has applied its look (no flash of the old UI), and then shows
//   xvfb-run -a npx electron --no-sandbox test/no-flash.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', theme: { look: 'win11' } }));
const t0 = Date.now();
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(50);
  const win = BrowserWindow.getAllWindows()[0];
  const hiddenAtStart = !win.isVisible();
  let shownAt = 0;
  for (let i = 0; i < 60 && !shownAt; i++) { await sleep(100); if (win.isVisible()) shownAt = Date.now() - t0; }
  const ui = await win.webContents.executeJavaScript('document.documentElement.dataset.ui');
  const ok1 = hiddenAtStart, ok2 = shownAt > 0 && shownAt < 3900, ok3 = ui === 'win11';
  console.log((ok1 ? '  ok  ' : 'FAIL  ') + 'window starts hidden');
  console.log((ok2 ? '  ok  ' : 'FAIL  ') + 'then shows once the look is applied (not just the safety timer)', shownAt);
  console.log((ok3 ? '  ok  ' : 'FAIL  ') + 'look is win11 when it appears', ui);
  app.exit(ok1 && ok2 && ok3 ? 0 : 1);
});
