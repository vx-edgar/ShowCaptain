'use strict';
// Headless test for copy / cut / paste of TC Cue cues:
//   xvfb-run -a npx electron --no-sandbox test/clip-cue.js --cue --sc-test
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

process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  const n0 = await run(`document.querySelectorAll('#cueBody tr[data-i]').length`);
  const key = (k) => run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, ctrlKey: true, bubbles: true, cancelable: true }))`);
  await run(`document.querySelectorAll('#cueBody tr[data-i]')[0].click()`); await sleep(200);
  await key('c'); await sleep(300);
  check('copy puts a cue on the clipboard', /showcaptain-clip/.test(await run(`window.native.clipRead()`)));
  await key('v'); await sleep(400);
  check('paste adds a cue', (await run(`document.querySelectorAll('#cueBody tr[data-i]').length`)) === n0 + 1);
  await key('d'); await sleep(300);
  check('Ctrl+D duplicates', (await run(`document.querySelectorAll('#cueBody tr[data-i]').length`)) === n0 + 2);
  await key('x'); await sleep(300);
  check('Ctrl+X removes', (await run(`document.querySelectorAll('#cueBody tr[data-i]').length`)) === n0 + 1);
  await run(`document.querySelectorAll('#cueBody tr[data-i]')[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }))`); await sleep(200);
  check('right-click shows the menu', await run(`!!document.querySelector('.ctxmenu') && document.querySelectorAll('.ctxmenu button').length === 5`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall clip-cue checks passed');
  app.exit(failed ? 1 : 0);
});
