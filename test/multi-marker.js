'use strict';
// Headless test for multi-select (Surface elements, timeline markers):
//   xvfb-run -a npx electron --no-sandbox test/multi-marker.js --timeline --sc-test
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

  await run(`(() => { const sc = __sc; sc.S.cues[0].markers = []; sc.addMarker(0); sc.addMarker(0); sc.addMarker(0); })()`);
  await sleep(300);
  const n = await run(`document.querySelectorAll('.lane-track .mk').length`);
  check('three markers on the timeline', n === 3, n);
  const hit = (k, mods) => run(`(() => { const el = document.querySelectorAll('.lane-track .mk')[${k}]; const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 1, clientY: r.top + 5, ${mods} })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await hit(0, '');
  check('click selects one marker', (await run(`document.querySelectorAll('.lane-track .mk.sel').length`)) === 1);
  await hit(1, 'ctrlKey: true');
  check('ctrl+click adds another', (await run(`document.querySelectorAll('.lane-track .mk.sel').length`)) === 2);
  check('marker pane shows the shared window', await run(`/2 markers selected/.test(document.getElementById('pMarker').textContent)`));
  await run(`document.querySelector('#pMarker [data-mmkcol="#f2555a"]').click()`);
  check('colour applies to both', await run(`__sc.S.cues[0].markers.filter((m) => m.color === '#f2555a').length === 2 && __sc.S.cues[0].markers[2].color === ''`), await run(`__sc.S.cues[0].markers.map((m) => m.color)`));
  await run(`(() => { const c = document.querySelector('#pMarker [data-mmk="on"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('Enabled off for the two', await run(`__sc.S.cues[0].markers.filter((m) => !m.on).length === 2`));
  await run(`document.querySelector('#pMarker [data-mmkact="del"]').click()`);
  check('Remove deletes both', (await run(`__sc.S.cues[0].markers.length`)) === 1);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall multi-marker checks passed');
  app.exit(failed ? 1 : 0);
});
