'use strict';
// Screen frame: the first frame set on one page goes on every page (same size, whatever the Edit zoom is), new pages start
// with it, and each page can still be changed on its own afterwards.
//   xvfb-run -a npx electron --no-sandbox test/frame-all-pages.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-frall-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible()) || BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.setSize(1300, 850);
  await run(`__sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.renderFire(); __sc.firePageAct('add'); __sc.firePageAct('add'); 0`); await sleep(300);
  const P = await run(`__sc.S.fire.pages.map((p) => p.id)`);
  const frames = () => run(`__sc.S.fire.pages.map((p) => p.frame ? [p.frame.ratio, p.frame.w, p.frame.h, p.frame.x, p.frame.y] : null)`);
  // size at 100 % zoom, on a fresh copy of the same Surface
  await run(`__sc.goPage('${P[0]}'); __sc.fireZoomTo(1); __sc.setFrameRatio('16:9'); 0`); await sleep(200);
  const at1 = (await frames())[0];
  await run(`for (const p of __sc.S.fire.pages) p.frame = { ratio: 'off', x: 0, y: 0, w: 16, h: 9 }; __sc.fireZoomTo(2.5); __sc.goPage('${P[1]}'); __sc.renderFire(); __sc.setFrameRatio('16:9'); 0`); await sleep(200);
  const F = await frames();
  check('the frame does not depend on the zoom of the moment', JSON.stringify(F[1]) === JSON.stringify(at1), { at1, zoomed: F[1] });
  check('every page gets the same frame', F.every((f) => JSON.stringify(f) === JSON.stringify(F[1])), F);
  await run(`__sc.firePageAct('add'); 0`); await sleep(200);
  const F2 = await frames();
  check('a new page starts with the same frame', F2.length === 4 && JSON.stringify(F2[2]) === JSON.stringify(F[1]), F2);
  await run(`__sc.goPage('${P[2]}'); __sc.setFrameRatio('4:3'); 0`); await sleep(200);
  const F3 = await frames(), i2 = (await run(`__sc.S.fire.pages.map((p) => p.id)`)).indexOf(P[2]);
  check('changing one page later leaves the others alone', F3[i2][0] === '4:3' && F3.filter((f) => f[0] === '16:9').length === 3, F3);
  await run(`__sc.goPage('${P[0]}'); __sc.setFrameRatio('off'); __sc.goPage('${P[1]}'); __sc.setFrameRatio('off'); 0`); await sleep(100);
  const F4 = await frames();
  check('turning a frame off on one page does not turn the others off', F4.filter((f) => f[0] !== 'off').length === 2, F4);
  await run(`__sc.goPage('${P[0]}'); __sc.setFrameRatio('16:10'); 0`); await sleep(100);
  const F5 = await frames();
  check('turning it on again copies the size of a frame still on another page', F5[0][1] === F4.find((f) => f[0] === '16:9')[1], F5);
  console.log(failed ? 'FAILED' : 'PASS frame-all-pages'); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
