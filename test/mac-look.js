'use strict';
// macOS look: choosing the "macOS Dark" theme sets the win11 layout + mac flavor and the system font stack
//   xvfb-run -a npx electron --no-sandbox test/mac-look.js --panel --sc-test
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
  win.show();
  await run(`document.querySelector('#editMenu [data-cmd="theme"]').click()`); await sleep(400);
  await run(`(() => { const s = document.querySelector('#themePreset'); s.value = 'p:macOS Dark'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500);
  const r = await run(`({ ui: document.documentElement.dataset.ui, fl: document.documentElement.dataset.flavor, sans: getComputedStyle(document.documentElement).getPropertyValue('--sans') })`);
  check('mac flavor on win11 layout', r.ui === 'win11' && r.fl === 'mac', r);
  check('system font stack, not quoted', /^system-ui, -apple-system/.test(r.sans.trim()), r.sans);
  await run(`(() => { const s = document.querySelector('#themePreset'); s.value = 'p:Windows 11 Dark'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500);
  check('Windows 11 look has no mac flavor', await run(`document.documentElement.dataset.flavor === undefined`));
  console.log(failed ? 'FAILED' : 'PASS mac-look'); app.exit(failed ? 1 : 0);
});
