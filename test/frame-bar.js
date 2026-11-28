'use strict';
// Screen frame keeps the bottom 4.8% for the page bar: drawn in the editor, and in the remote the page bar sits inside the frame
//   xvfb-run -a npx electron --no-sandbox test/frame-bar.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18796;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const b = (id, x, y, page) => ({ id, kind: 'button', label: id, color: '#3b8eea', x, y, w: 4, h: 3, enabled: true, hidden: false, page, actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { org: 2, nav: true, pages: [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }], frame: { ratio: '16:9', x: 44, y: 51, w: 32, h: 18 }, items: [b('A', 50, 55, 'p1')] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const main = BrowserWindow.getAllWindows()[0], mrun = (js) => main.webContents.executeJavaScript(js);
  await mrun(`__sc.S.ui.fireEdit = true; __sc.renderFire()`); await sleep(400);
  check('editor draws the page-bar strip inside the frame', await mrun(`!!document.querySelector('#fireGrid .fframe .ffr-bar')`));
  const rw = new BrowserWindow({ show: true, width: 1200, height: 800 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const r = await rw.webContents.executeJavaScript(`(() => { const g = document.querySelector('#grid').getBoundingClientRect(), p = document.querySelector('#pages').getBoundingClientRect(); return { gw: Math.round(g.width), gh: Math.round(g.height), gl: Math.round(g.left), gb: Math.round(g.bottom), pl: Math.round(p.left), pw: Math.round(p.width), pb: Math.round(p.bottom), ph: Math.round(p.height), fbar: document.body.classList.contains('fbar') }; })()`);
  check('remote: the frame is 16:9', Math.abs(r.gw / r.gh - 16 / 9) < 0.03, r);
  check('remote: the page bar sits inside the frame, on its bottom edge', r.fbar && Math.abs(r.pb - r.gb) <= 2 && Math.abs(r.pl - r.gl) <= 2 && Math.abs(r.pw - r.gw) <= 2, r);
  check('remote: the bar is about 4.8% of the frame height', Math.abs(r.ph / r.gh - 0.048) < 0.015, r.ph / r.gh);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await rw.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall frame-bar checks passed');
  app.exit(failed ? 1 : 0);
});
