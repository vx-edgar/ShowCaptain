'use strict';
// Headless test: a Text element that "Acts as button"
//   xvfb-run -a npx electron --no-sandbox test/text-btn.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
const dgram = require('dgram');
const sock = dgram.createSocket('udp4'); const got = [];
sock.on('message', (m) => got.push(m.toString()));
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
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) { errs.push(msg); console.log('CONSOLE', msg); } });
  await new Promise((r) => sock.bind(0, '127.0.0.1', r));
  const PORT = sock.address().port;
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.addFireItem('text'); const it = sc.S.fire.items[0]; it.text = 'Hello'; sc.renderFire(); })()`);
  check('plain text is not clickable', await run(`!document.querySelector('#fireGrid .ftext').classList.contains('fpress')`));
  // tick "Acts as button" in the inspector
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; sc.renderFire(); const it = sc.S.fire.items[0]; document.querySelector('#fireGrid .ftext').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(200);
  check('inspector has the Acts as button box', await run(`!!document.querySelector('#fireInsp [data-ff="btn"]')`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="btn"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  const on = await run(`__sc.S.fire.items[0].btn === true`);
  check('ticking it turns the text into a button', on);
  check('button sections now show', await run(`!!document.querySelector('#fireInsp [data-bmode]') && !!document.querySelector('#fireInsp [data-role="quickcue"]')`));
  await run(`(() => { const it = __sc.S.fire.items[0]; it.actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: ${PORT}, payload: 'TXT', fmt: 'text', eol: 'none' }]; __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`);
  await sleep(200);
  check('in Show mode the text is clickable', await run(`document.querySelector('#fireGrid .ftext').classList.contains('fpress')`));
  await run(`(() => { const el = document.querySelector('#fireGrid .ftext'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(600);
  check('clicking it sent the command', got.includes('TXT'), got);
  const keep = await run(`(() => { const x = JSON.parse(JSON.stringify(__sc.S.fire.items[0])); return x.btn && x.actions.length === 1; })()`);
  check('actions kept', keep);
  const pl = await run(`__sc.remoteLayoutPayload().layout.items.find((i) => i.kind === 'text')`);
  check('remote layout marks it as pressable', pl && pl.press === true, pl);
  await run(`__sc.firePressRemote ? 0 : 0`);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall text-btn checks passed');
  app.exit(failed ? 1 : 0);
});
