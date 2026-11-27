'use strict';
// Headless test for timecode hidden when no TC view is in use:
//   xvfb-run -a npx electron --no-sandbox test/tc-hidden.js --panel --sc-test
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

  const vis = (sel) => run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && getComputedStyle(e).display !== 'none'; })()`);
  await run(`__sc.setPage('fire')`); await sleep(300);
  check('Surface, idle: clock hidden', !(await vis('#tbTc')));
  check('Surface, idle: frame rate hidden', !(await vis('.toolbar-bar label.inline')));
  await run(`__sc.setPage('main')`); await sleep(300);
  check('TC Timeline: big clock shown', await vis('#tcDisplay'));
  check('TC Timeline: frame rate shown', await vis('.toolbar-bar label.inline'));
  await run(`__sc.setPage('fire')`); await sleep(200);
  check('back to Surface: hidden again', !(await vis('#tbTc')));
  console.log(failed ? '\nFAILED' : '\nall tc-hidden checks passed');
  app.exit(failed ? 1 : 0);
});
