'use strict';
// Headless test for timeline zoom keys:
//   xvfb-run -a npx electron --no-sandbox test/tl-keys.js --timeline --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
ipcMain.on('mini:config', (_e, c) => miniCfgs.push(c && c.auto));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  await sleep(500);
  const key = (init) => run(`document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})))`);
  const w = () => run(`__sc.trackW() / ((__sc.TL.view1 !== undefined ? (__sc.TL.view1 - __sc.TL.view0) : 1) || 1)`);
  const span = () => run(`JSON.stringify(Object.keys(__sc.TL).filter((k) => typeof __sc.TL[k] === 'number').reduce((o, k) => (o[k] = __sc.TL[k], o), {}))`);
  const s0 = await span();
  await key({ key: '+', code: 'Equal', ctrlKey: true });
  const s1 = await span();
  check('Ctrl + zooms in', s1 !== s0, [s0, s1]);
  await key({ key: '-', code: 'Minus', ctrlKey: true });
  const s2 = await span();
  check('Ctrl − zooms back out', s2 !== s1, [s1, s2]);
  await key({ key: '+', code: 'NumpadAdd' });
  const s3 = await span();
  check('numpad + zooms in', s3 !== s2, [s2, s3]);
  await key({ key: '-', code: 'NumpadSubtract' });
  const s4 = await span();
  check('numpad − zooms out', s4 !== s3);
  await key({ key: '=', code: 'Equal', ctrlKey: true });
  check('Ctrl = (the + key without Shift) zooms in too', (await span()) !== s4);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall tl-keys checks passed');
  app.exit(failed ? 1 : 0);
});
