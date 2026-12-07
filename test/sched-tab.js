'use strict';
// Headless test for the Schedule tab in the view switch:
//   xvfb-run -a npx electron --no-sandbox test/sched-tab.js --panel --sc-test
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

  const open = () => run(`(() => { const el = document.getElementById('schedPanel'); return !!el && !el.classList.contains('hidden'); })()`);
  const on = (v) => run(`document.querySelector('#viewSw [data-v="${v}"]').classList.contains('on')`);
  check('Schedule tab exists next to TC Timeline', await run(`!!document.querySelector('#viewSw [data-v="schedule"]')`));
  check('not shown at first', !(await open()));
  await run(`document.querySelector('#viewSw [data-v="schedule"]').click()`);
  await sleep(300);
  check('tab opens the Schedule as its own view', await open());
  check('Schedule tab is marked as the current view', await on('schedule'));
  check('Surface is no longer the current view', !(await on('panel')));
  check('Surface page is hidden', await run(`document.getElementById('pageFire').classList.contains('hidden') && document.getElementById('pageMain').classList.contains('hidden')`));
  await shot('sched-view.png');
  await run(`document.querySelector('#viewSw [data-v="schedule"]').click()`);
  await sleep(300);
  check('clicking Schedule again keeps it open', await open());
  await run(`document.querySelector('#viewSw [data-v="panel"]').click()`);
  await sleep(400);
  check('Surface tab goes back to the Surface', !(await open()) && (await on('panel')) && !(await on('schedule')));
  check('scheduler keeps running in Surface', await run(`!!(window.__sc && window.__sc.schedTick)`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall sched-tab checks passed');
  app.exit(failed ? 1 : 0);
});
