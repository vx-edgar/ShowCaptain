'use strict';
// Headless test for multi-select (Surface elements, timeline markers):
//   xvfb-run -a npx electron --no-sandbox test/multi-select.js --panel --sc-test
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

  await run(`(() => { const sc = __sc; sc.addFireItem('button'); sc.addFireItem('button'); sc.addFireItem('slider'); sc.S.fire.items[0].color = '#3b8eea'; sc.S.fire.items[1].color = '#3b8eea'; sc.renderFire(); })()`);
  const ev = (id, mods) => run(`(() => { const el = document.querySelector('#fireGrid .fitem[data-id="${id}"]'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5, ${mods} })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  const ids = await run(`__sc.S.fire.items.map((i) => i.id)`);
  await ev(ids[0], '');
  check('click selects one', (await run(`document.querySelectorAll('#fireGrid .fitem.sel').length`)) === 1);
  await ev(ids[1], 'ctrlKey: true');
  check('ctrl+click adds a second', (await run(`document.querySelectorAll('#fireGrid .fitem.sel').length`)) === 2);
  check('properties show the shared window', await run(`/2 elements selected/.test(document.getElementById('fireInsp').textContent)`));
  check('colour is shown (both buttons)', await run(`!!document.querySelector('#fireInsp [data-mmcol]')`));
  await run(`(() => { const b = document.querySelector('#fireInsp [data-mmcol="#f2555a"]'); b.click(); })()`);
  check('swatch colours both', await run(`__sc.S.fire.items.slice(0, 2).every((i) => i.color === '#f2555a')`));
  check('the fader is untouched', await run(`__sc.S.fire.items[2].color !== '#f2555a'`));
  await run(`(() => { const i = document.querySelector('#fireInsp [data-mm="w"]'); i.value = '3'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('width applies to both', await run(`__sc.S.fire.items.slice(0, 2).every((i) => i.w === 3)`));
  await ev(ids[2], 'shiftKey: true');
  check('mixed kinds still list shared things', await run(`/3 elements selected/.test(document.getElementById('fireInsp').textContent) && !!document.querySelector('#fireInsp [data-mm="enabled"]')`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-mm="enabled"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('Enabled off for all three', await run(`__sc.S.fire.items.every((i) => i.enabled === false)`));
  await ev(ids[1], 'ctrlKey: true');
  check('ctrl+click again removes one', (await run(`document.querySelectorAll('#fireGrid .fitem.sel').length`)) === 2);
  await ev(ids[0], '');
  check('plain click goes back to one', (await run(`document.querySelectorAll('#fireGrid .fitem.sel').length`)) === 1 && !(await run(`/elements selected/.test(document.getElementById('fireInsp').textContent)`)));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall multi-select checks passed');
  app.exit(failed ? 1 : 0);
});
