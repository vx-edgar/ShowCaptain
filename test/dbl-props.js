'use strict';
// Headless test: Double-clicking an element in Surface Edit brings the hidden Properties panel back
//   xvfb-run -a npx electron --no-sandbox test/dbl-props.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860); await sleep(300);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.addFireItem('button'); __sc.addFireItem('button'); const [a, b] = __sc.S.fire.items; b.x = a.x + 4; __sc.S.ui.fireEdit = true; __sc.fireSel = a.id; __sc.renderFire(); })()`); await sleep(400);
  await run(`document.querySelector('#fireRHide').click()`); await sleep(300);
  check('Properties can be hidden', await run(`document.querySelector('#pageFire').classList.contains('roff')`));
  const p = await run(`(() => { const b = __sc.S.fire.items[1]; const r = document.querySelector('.fitem[data-id="' + b.id + '"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), id: b.id }; })()`);
  for (const c of [1, 2]) { win.webContents.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: c }); win.webContents.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: c }); await sleep(60); }
  await sleep(400);
  check('double-click shows Properties again', !(await run(`document.querySelector('#pageFire').classList.contains('roff')`)));
  check('…with the double-clicked element in it', (await run(`__sc.fireSel`)) === p.id);
  check('the element did not move', await run(`__sc.S.fire.items[1].x === __sc.S.fire.items[0].x + 4`));
  console.log(failed ? '\nFAILED' : '\nall dbl-props checks passed');
  app.exit(failed ? 1 : 0);
});
