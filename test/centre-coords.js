'use strict';
// Surface coordinates: 0,0 is the centre. Old files are moved to the centre without changing the layout, the frame sits on 0,0,
// new elements start near 0,0, and the iPad / web remote keeps 0,0 in the middle of its screen and scales to fit.
//   xvfb-run -a npx electron --no-sandbox test/centre-coords.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18796;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const base = (id, x, y, w, h) => ({ id, kind: 'button', label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { items: [base('a', 2, 3, 4, 2), base('b', 10, 3, 4, 2), base('c', 2, 12, 4, 2)] } }));   // old file: top-left coordinates, no "org" mark
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const run = (js) => win.webContents.executeJavaScript(js);
  const it = await run(`__sc.S.fire.items.map((i) => [i.id, i.x, i.y])`);
  const A = it.find((q) => q[0] === 'a'), B = it.find((q) => q[0] === 'b'), C = it.find((q) => q[0] === 'c');
  check('old file: elements keep their distances', B[1] - A[1] === 8 && C[2] - A[2] === 9, it);
  const mid = ((Math.min(...it.map((q) => q[1])) + Math.max(...it.map((q) => q[1] + 4))) / 2);
  check('old file: the layout is now centred on 0,0 (board centre = 60)', Math.abs(mid - 60) <= 1 && await run(`__sc.S.fire.org === 2`), mid);
  await run(`(() => { __sc.addFireItem('button'); })()`); await sleep(300);
  const nw = await run(`(() => { const i = __sc.S.fire.items.slice(-1)[0]; return [i.x, i.y]; })()`);
  check('a new element starts near 0,0', Math.abs(nw[0] - 60) <= 12 && Math.abs(nw[1] - 60) <= 12, nw);
  // frame: anchored on 0,0
  await run(`__sc.setFrameRatio('16:9')`); await sleep(200);
  const f = await run(`(() => { const f = __sc.S.fire.frame; return { cx: f.x + f.w / 2, cy: f.y + f.h / 2 }; })()`);
  check('the Screen frame sits on 0,0', f.cx === 60 && f.cy === 60, f);
  // remote: no frame -> zoom to fit all elements
  await run(`(() => { __sc.S.fire.frame.ratio = 'off'; __sc.S.fire.items.length = 0; __sc.S.fire.items.push(${JSON.stringify(base('r1', 58, 58, 4, 4))}, ${JSON.stringify(base('r2', 100, 58, 4, 4))}); __sc.renderFire(); })()`); await sleep(800);
  const rw = new BrowserWindow({ show: false, width: 1200, height: 700 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const probe = `(() => { const g = document.querySelector('#grid').getBoundingClientRect(); const r = [...document.querySelectorAll('#grid .fitem')].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }); return { gl: g.left, gr: g.right, items: r, vw: innerWidth }; })()`;
  const a = await rw.webContents.executeJavaScript(probe);
  const mid1 = (a.gl + a.gr) / 2, c1 = (a.items[0][0] + a.items[0][1]) / 2;
  check('remote: a far element on the right still fits on screen', a.items.length === 2 && a.items.every((q) => q[0] >= a.gl - 1 && q[1] <= a.gr + 1) && a.gr <= a.vw + 1, a);
  // since 1.7.10+ (Edgar): no frame = zoom to fit all elements, centred on them (not on 0,0)
  { const L = Math.min(...a.items.map((q) => q[0])), R = Math.max(...a.items.map((q) => q[1])); check('remote: no frame fits the elements and centres them', Math.abs((L + R) / 2 - mid1) < 3 && (R - L) / (a.gr - a.gl) > 0.85, [L, R, a.gl, a.gr]); }
  console.log(failed ? '\nFAILED' : '\nall centre-coords checks passed');
  app.exit(failed ? 1 : 0);
});
