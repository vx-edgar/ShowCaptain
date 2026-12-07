'use strict';
// Headless test: the Icon element (acts as a button, press state)
//   xvfb-run -a npx electron --no-sandbox test/icon-el.js --panel --sc-test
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
  await run(`(() => { const sc = __sc; sc.addFireItem('icon'); sc.addFireItem('text'); const [ic, tx] = sc.S.fire.items; tx.text = 'Go'; tx.btn = true; tx.actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: ${PORT}, payload: 'TXT', fmt: 'text', eol: 'none' }]; tx.x = 4; ic.actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: ${PORT}, payload: 'ICO', fmt: 'text', eol: 'none' }]; ic.label = ''; sc.S.ui.fireEdit = false; sc.renderFire(); })()`);
  await sleep(300);
  check('icon element drawn with a picture', await run(`!!document.querySelector('#fireGrid .ficonel svg')`));
  check('blank name: no text at all', await run(`!document.querySelector('#fireGrid .ficonel .flabel')`));
  const press = (sel) => run(`(() => { const el = document.querySelector('${sel}'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); })()`);
  await press('#fireGrid .ficonel'); await sleep(50);
  const d = await run(`(() => { const el = document.querySelector('#fireGrid .ficonel'); const cs = getComputedStyle(el); return { down: el.classList.contains('down'), f: cs.filter, tr: cs.transform }; })()`);
  check('pressed look while held (dim + scale)', d.down && /brightness/.test(d.f) && d.tr !== 'none', d);
  await run(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`); await sleep(500);
  check('icon click sent its command', got.includes('ICO'), got);
  check('release clears the pressed look', await run(`!document.querySelector('#fireGrid .ficonel').classList.contains('down')`));
  await press('#fireGrid .ftext'); await sleep(50);
  check('text button shows the same pressed look', await run(`document.querySelector('#fireGrid .ftext').classList.contains('down') && /brightness/.test(getComputedStyle(document.querySelector('#fireGrid .ftext')).filter)`));
  await run(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`); await sleep(500);
  check('text click sent its command', got.includes('TXT'), got);
  await run(`(() => { __sc.S.fire.items[0].label = 'Play'; __sc.renderFire(); })()`); await sleep(200);
  check('with a name, the name shows', await run(`document.querySelector('#fireGrid .ficonel .flabel') && document.querySelector('#fireGrid .ficonel .flabel').textContent === 'Play'`));
  const pl = await run(`__sc.remoteLayoutPayload().layout.items.find((i) => i.kind === 'icon')`);
  check('remote layout carries the icon', pl && pl.icon && pl.label === 'Play' && pl.trans === 0, pl);
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireGrid .ficonel').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))`);
  await run(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`);
  const key = (k) => run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, ctrlKey: true, bubbles: true, cancelable: true }))`);
  await key('c'); await sleep(250); await key('v'); await sleep(350);
  const pa = await run(`__sc.S.fire.items.filter((i) => i.kind === 'icon').map((i) => [i.icon, i.label, i.actions.length, i.trans])`);
  check('copy / paste keeps the icon, name and actions', pa.length === 2 && pa[1][0] === pa[0][0] && pa[1][1] === 'Play' && pa[1][2] === 1, pa);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall icon-el checks passed');
  app.exit(failed ? 1 : 0);
});
