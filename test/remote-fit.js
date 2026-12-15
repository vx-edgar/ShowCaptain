'use strict';
// No screen frame: the remote / Show window zooms so all elements of the page fit, centred
//   xvfb-run -a npx electron --no-sandbox test/remote-fit.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18801;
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
  const rw = new BrowserWindow({ show: true, width: 1024, height: 768, useContentSize: true });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  await mrun(`(() => { const sc = __sc; for (let k = 0; k < 3; k++) sc.addFireItem('button'); const b = sc.S.fire.items.filter((i) => i.kind === 'button'); const O = sc.S.fire.org || 0; b[0].x = O + 10; b[0].y = O + 4; b[1].x = O + 30; b[1].y = O + 6; b[2].x = O + 20; b[2].y = O + 14; sc.renderFire(); })()`); await sleep(1500);
  const r = await rrun(`(() => { const m = document.querySelector('#main').getBoundingClientRect(); const els = [...document.querySelectorAll('#grid .fitem.fbtn')].map((e) => e.getBoundingClientRect()); const L = Math.min(...els.map((e) => e.left)), R = Math.max(...els.map((e) => e.right)), T = Math.min(...els.map((e) => e.top)), B = Math.max(...els.map((e) => e.bottom)); return { n: els.length, m: [m.left, m.top, m.right, m.bottom], b: [L, T, R, B] }; })()`);
  const inside = r.b[0] >= r.m[0] - 1 && r.b[1] >= r.m[1] - 1 && r.b[2] <= r.m[2] + 1 && r.b[3] <= r.m[3] + 1;
  const fill = Math.max((r.b[2] - r.b[0]) / (r.m[2] - r.m[0]), (r.b[3] - r.b[1]) / (r.m[3] - r.m[1]));
  check('all elements are on screen', r.n === 3 && inside, r);
  check('they fill the screen (zoomed to fit)', fill > 0.85, fill);
  { const vw = await rrun('innerWidth'), vh = await rrun('innerHeight'); const gx = Math.min(r.b[0] - r.m[0], r.m[2] - r.b[2]), gy = Math.min(r.b[1] - r.m[1], r.m[3] - r.b[3]); check('margin: at least 3 % of the width left / right and 2 % of the height from the bars', gx >= vw * 0.03 - 1 && gy >= vh * 0.02 - 1 && (Math.abs(gx - vw * 0.03) < 8 || Math.abs(gy - vh * 0.02) < 8), { gx, gy, vw, vh }); }
  const cx = ((r.b[0] + r.b[2]) / 2 - (r.m[0] + r.m[2]) / 2), cy = ((r.b[1] + r.b[3]) / 2 - (r.m[1] + r.m[3]) / 2);
  check('they are centred', Math.abs(cx) < 20 && Math.abs(cy) < 20, { cx, cy });
  rw.setContentSize(700, 1000); await sleep(800);
  const r2 = await rrun(`(() => { const m = document.querySelector('#main').getBoundingClientRect(); const els = [...document.querySelectorAll('#grid .fitem.fbtn')].map((e) => e.getBoundingClientRect()); return { m: [m.left, m.top, m.right, m.bottom], b: [Math.min(...els.map((e) => e.left)), Math.min(...els.map((e) => e.top)), Math.max(...els.map((e) => e.right)), Math.max(...els.map((e) => e.bottom))] }; })()`);
  check('after rotating to portrait they still all fit', r2.b[0] >= r2.m[0] - 1 && r2.b[2] <= r2.m[2] + 1 && r2.b[1] >= r2.m[1] - 1 && r2.b[3] <= r2.m[3] + 1, r2);
  console.log(failed ? '\nFAILED' : '\nall remote-fit checks passed');
  app.exit(failed ? 1 : 0);
});
