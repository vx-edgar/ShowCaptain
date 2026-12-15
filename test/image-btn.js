'use strict';
// Headless test: a Graphic that "Acts as button"
//   xvfb-run -a npx electron --no-sandbox test/image-btn.js --panel --sc-test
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
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await run(`(() => { const sc = __sc, S = sc.S; S.fire.media.m1 = { name: 't.png', type: 'image/png', w: 1, h: 1, data: ${JSON.stringify(PNG)} }; sc.addFireItem('image', 'm1'); sc.S.ui.fireEdit = false; sc.renderFire(); })()`);
  await sleep(300);
  check('plain graphic is not clickable', await run(`!!document.querySelector('#fireGrid .fimg') && !document.querySelector('#fireGrid .fimg').classList.contains('fpress')`));
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); const el = document.querySelector('#fireGrid .fimg'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(200);
  check('inspector has Acts as button', await run(`!!document.querySelector('#fireInsp [data-ff="btn"]')`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="btn"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(200);
  check('ticking turns it into a button', await run(`__sc.S.fire.items[0].btn === true && !!document.querySelector('#fireInsp [data-bmode]')`));
  await run(`(() => { const it = __sc.S.fire.items[0]; it.actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: ${PORT}, payload: 'IMG', fmt: 'text', eol: 'none' }]; __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`);
  await sleep(200);
  check('in Show mode it is clickable', await run(`document.querySelector('#fireGrid .fimg').classList.contains('fpress')`));
  await run(`(() => { const el = document.querySelector('#fireGrid .fimg'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); })()`);
  await sleep(40);
  check('press state while held', await run(`document.querySelector('#fireGrid .fimg').classList.contains('down')`));
  await run(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`); await sleep(500);
  check('click sent the command', got.includes('IMG'), got);
  const pl = await run(`__sc.remoteLayoutPayload().layout.items.find((i) => i.kind === 'image')`);
  check('remote layout marks it pressable', pl && pl.press === true, pl && pl.press);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall image-btn checks passed');
  app.exit(failed ? 1 : 0);
});
