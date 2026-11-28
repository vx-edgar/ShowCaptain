'use strict';
// Remote buttons press with a very subtle shrink (and a small pop when the result comes back), like Text and Graphic elements
//   xvfb-run -a npx electron --no-sandbox test/btn-press.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18799;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { org: 2, items: [{ id: 'b1', kind: 'button', label: 'B', color: '#3b8eea', x: 58, y: 58, w: 3, h: 2, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false }] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const rw = new BrowserWindow({ show: false, width: 1200, height: 700 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const run = (js) => rw.webContents.executeJavaScript(js);
  const sc = (down) => run(`(() => { const e = document.querySelector('.fbtn'); e.style.transition = 'none'; ${down ? "e.classList.add('down');" : "e.classList.remove('down');"} const m = new DOMMatrix(getComputedStyle(e).transform); const b = getComputedStyle(e, '::before'); return { s: m.a, ring: b.boxShadow }; })()`);
  const up = await sc(false), dn = await sc(true);
  check('at rest: normal size', Math.abs(up.s - 1) < 0.001, up);
  check('pressed: shrinks only a little (about 3 %), no bright ring', dn.s < 0.99 && dn.s > 0.95 && !/255, 255, 255|ffffff/i.test(dn.ring), dn);
  console.log(failed ? '\nFAILED' : '\nall btn-press checks passed');
  app.exit(failed ? 1 : 0);
});
