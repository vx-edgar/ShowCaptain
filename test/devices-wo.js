'use strict';
// Headless test for Devices: WATCHOUT protocol check boxes:
//   xvfb-run -a npx electron --no-sandbox test/devices-wo.js --panel --sc-test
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

  await run(`__sc.openDevices()`); await sleep(400);
  const q = (s) => run(`!!document.querySelector(${JSON.stringify(s)})`);
  check('section is called WATCHOUT', await run(`[...document.querySelectorAll('#devBody h4')].some((h) => h.textContent.trim() === 'WATCHOUT')`));
  check('no protocol drop-down any more', !(await q('select[data-dvs="wo.proto"]')));
  check('two check boxes', (await q('input[data-dvs="wo.wo6"]')) && (await q('input[data-dvs="wo.http"]')));
  const st = () => run(`(() => { const w = __sc.S.devices.wo; return [w.wo6, w.http, w.proto].join(); })()`);
  check('default: WO6 ticked, HTTP not', (await st()) === 'true,false,wo6', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.http"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('tick HTTP too: both on, commands stay WO6', (await st()) === 'true,true,wo6', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.wo6"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('untick WO6: HTTP only, commands use HTTP', (await st()) === 'false,true,http', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.http"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('the last tick cannot be removed', (await st()) === 'false,true,http', await st());
  const old = await run(`(() => { const o = []; for (const p of ['wo6', 'http']) { const d = { wo: { proto: p, directors: [], nodes: [] } }; const c = JSON.parse(JSON.stringify(__sc.S.devices)); c.wo = d.wo; o.push(c); } return o.length; })()`);
  console.log(failed ? '\nFAILED' : '\nall devices-wo checks passed');
  app.exit(failed ? 1 : 0);
});
