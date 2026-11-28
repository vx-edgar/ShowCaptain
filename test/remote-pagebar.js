'use strict';
// The page bar is one full-width bar, flush with the bottom, the same height with and without a frame
//   xvfb-run -a npx electron --no-sandbox test/remote-pagebar.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18803;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const main = BrowserWindow.getAllWindows()[0], mrun = (js) => main.webContents.executeJavaScript(js);
  await mrun(`__sc.firePageAct('add')`); await sleep(400);
  const rw = new BrowserWindow({ show: true, width: 1024, height: 768, useContentSize: true });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  await mrun(`(() => { __sc.addFireItem('button'); __sc.firePageAct('add'); __sc.goPage(__sc.S.fire.pages[0].id); __sc.renderFire(); })()`); await sleep(1200);
  const m = () => rrun(`(() => { const p = document.querySelector('#pages').getBoundingClientRect(); return { b: Math.round(p.bottom), h: Math.round(p.height), l: p.left, w: Math.round(p.width), vh: innerHeight, vw: innerWidth, fbar: document.body.classList.contains('fbar') }; })()`);
  const a = await m();
  check('no frame: the bar is full width and flush with the bottom', a.b === a.vh && a.l === 0 && a.w === a.vw, a);
  await mrun(`__sc.setFrameRatio('16:9'); __sc.renderFire()`); await sleep(1200);
  const b = await m();
  check('with a frame: same place', b.fbar && b.b === b.vh && b.l === 0 && b.w === b.vw, b);
  check('the same height with and without a frame', a.h === b.h, { a: a.h, b: b.h });
  await mrun(`__sc.setFrameRatio('off'); __sc.renderFire()`); await sleep(1200);
  const c = await m();
  check('back to no frame: still the same height and place', c.h === a.h && c.b === c.vh, c);
  const ov = await rrun(`(() => { const p = document.querySelector('#pages').getBoundingClientRect(); return [...document.querySelectorAll('#grid .fitem')].every((e) => e.getBoundingClientRect().bottom <= p.top + 1); })()`);
  check('no element sits under the bar', ov);
  console.log(failed ? '\nFAILED' : '\nall remote-pagebar checks passed');
  app.exit(failed ? 1 : 0);
});
