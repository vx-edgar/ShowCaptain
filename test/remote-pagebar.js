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
  const gl = () => rrun(`(() => { const f = document.querySelector('#pgfx'), p = document.querySelector('#pages'), cs = getComputedStyle(f), pr = f.getBoundingClientRect(), br = p.getBoundingClientRect(); return { shown: cs.display !== 'none', blur: cs.backdropFilter, mask: /gradient/.test(cs.maskImage || cs.webkitMaskImage), bar: getComputedStyle(p).backgroundColor, above: Math.round(br.top - pr.top), alpha: cs.backgroundColor }; })()`);
  const g0 = await gl();
  check('page bar: frosted glass layer, semi-transparent, blurs, with a feathered (masked) top that reaches above the bar', g0.shown && /blur/.test(g0.blur) && g0.mask && g0.above > 10 && /rgba|\//.test(g0.alpha) && /0, 0, 0, 0|transparent/.test(g0.bar), g0);
  await rrun(`document.body.classList.add('bgblurred')`);
  const g1 = await gl();
  check('background already blurred: no extra blur on the bar', g1.blur === 'none' || g1.blur === '', g1);
  if (process.env.SHOT) { await rrun(`document.body.classList.remove('bgblurred')`); require('fs').writeFileSync(process.env.SHOT, (await rw.webContents.capturePage({ x: 0, y: 560, width: 1024, height: 208 })).toPNG()); }
  console.log(failed ? '\nFAILED' : '\nall remote-pagebar checks passed');
  app.exit(failed ? 1 : 0);
});
