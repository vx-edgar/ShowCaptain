'use strict';
// Headless test for the mini window: drag it by its body, double-click it to go back to the main window,
// and the paused blink's dim half:
//   xvfb-run -a npx electron --no-sandbox test/mini-window.js --timeline --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', out: { ltc: { on: false } } }));
const shows = [];
ipcMain.on('mini:action', (_e, a) => { if (a === 'show') shows.push(a); });
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1800);
  const main = BrowserWindow.getAllWindows()[0];
  await main.webContents.executeJavaScript(`window.native.miniOpen()`);
  await sleep(1500);
  const mini = BrowserWindow.getAllWindows().find((w) => w !== main && /mini/.test(w.getTitle()));
  check('mini window opened', !!mini);
  const run = (js) => mini.webContents.executeJavaScript(js);
  check('body is not a CSS drag region', await run(`getComputedStyle(document.querySelector('#shell')).webkitAppRegion !== 'drag'`));
  const [x0, y0] = mini.getPosition();
  await run(`(() => { const s = document.querySelector('#shell'), o = { bubbles: true, button: 0, pointerId: 1 };
    s.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ screenX: 100, screenY: 100 }, o)));
    setTimeout(() => s.dispatchEvent(new PointerEvent('pointermove', Object.assign({ screenX: 160, screenY: 130 }, o))), 50);
    setTimeout(() => s.dispatchEvent(new PointerEvent('pointerup', Object.assign({ screenX: 160, screenY: 130 }, o))), 120); })()`);
  await sleep(500);
  const [x1, y1] = mini.getPosition();
  check('dragging the body moves the window', x1 - x0 === 60 && y1 - y0 === 30, [x1 - x0, y1 - y0]);
  main.minimize(); await sleep(400);
  await run(`document.querySelector('#tc').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  await sleep(500);
  check('double-click asks for the main window', shows.length === 1);
  check('main window is back (not minimised)', !main.isMinimized());
  await run(`document.querySelector('#pause').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  await sleep(300);
  check('double-click on a button does not', shows.length === 1);
  const dim = await run(`(() => { for (const sh of document.styleSheets) for (const r of sh.cssRules) if (r.name === 'blink') return r.cssRules[0].style.opacity; })()`);
  check('paused blink dim half is .22', Number(dim) === 0.22, dim);
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED');
  app.exit(failed ? 1 : 0);
});
