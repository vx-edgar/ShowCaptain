'use strict';
// Remote haptics (Android tablets): a buzz on button press, ticks while a slider moves, a header switch to turn it off
//   xvfb-run -a npx electron --no-sandbox test/remote-haptic.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18798;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const pre = path.join(tmp, 'pre.js');
fs.writeFileSync(pre, "window.__buzz = []; Object.defineProperty(navigator, 'vibrate', { value: (ms) => { window.__buzz.push(ms); return true; }, configurable: true });");
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { org: 2, items: [
    { id: 'b1', kind: 'button', label: 'B', color: '#3b8eea', x: 54, y: 56, w: 4, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false },
    { id: 's1', kind: 'slider', label: 'S', color: '#3b8eea', x: 54, y: 62, w: 12, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], min: 0, max: 100, value: 0, type: 'i' }] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const rw = new BrowserWindow({ show: true, width: 1200, height: 700, webPreferences: { preload: pre, contextIsolation: false } });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const wc = rw.webContents, run = (js) => wc.executeJavaScript(js);
  const rect = (sel) => run(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
  const tap = async (x, y) => { wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }); await sleep(40); wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }); await sleep(150); };
  check('the Haptics switch shows when the device can vibrate', await run(`getComputedStyle(document.querySelector('#hapBtn')).display !== 'none'`));
  const b = await rect('.fbtn'); await run('window.__buzz.length = 0');
  await tap(Math.round(b.l + b.w / 2), Math.round(b.t + b.h / 2));
  check('button press buzzes', (await run('window.__buzz.length')) >= 1, await run('window.__buzz'));
  const s = await rect('.fslider, [data-kind="slider"], .fsl'); await run('window.__buzz.length = 0');
  const y = Math.round(s.t + s.h / 2), x0 = Math.round(s.l + s.w * 0.1), x1 = Math.round(s.l + s.w * 0.9);
  wc.sendInputEvent({ type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1 });
  for (let i = 0; i <= 20; i++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x0 + (x1 - x0) * i / 20), y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(60); }
  wc.sendInputEvent({ type: 'mouseUp', x: x1, y, button: 'left', clickCount: 1 }); await sleep(150);
  const n = await run('window.__buzz.length');
  check('moving a slider: buzz on touch, about every tenth while moving, buzz on release (all 12 ms like a button)', n >= 8 && (await run('window.__buzz')).every((x) => x === 12), [n, await run('window.__buzz'), await run("document.querySelector('.fslider').innerText")]);
  await run(`document.querySelector('#hapBtn').click()`); await sleep(100); await run('window.__buzz.length = 0');
  await tap(Math.round(b.l + b.w / 2), Math.round(b.t + b.h / 2));
  check('switched off: no more buzzing', (await run('window.__buzz.length')) === 0 && /off/i.test(await run(`document.querySelector('#hapBtn').textContent`)));
  console.log(failed ? '\nFAILED' : '\nall remote-haptic checks passed');
  app.exit(failed ? 1 : 0);
});
