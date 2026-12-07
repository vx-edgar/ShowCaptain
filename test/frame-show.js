'use strict';
// Show mode with a frame: elements fully outside the frame are not drawn; in Edit they are
//   xvfb-run -a npx electron --no-sandbox test/frame-show.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const b = (id, x, y) => ({ id, kind: 'button', label: id, color: '#3b8eea', x, y, w: 4, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', fire: { org: 2, items: [b('IN', 60, 60), b('OUT', 200, 200)], frame: { ratio: 'custom', x: 56, y: 56, w: 32, h: 18 } } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  const ids = () => run(`[...document.querySelectorAll('#fireGrid .fitem.fbtn')].map((e) => e.dataset.id).sort().join(',')`);
  await run(`__sc.S.ui.fireEdit = true; __sc.renderFire()`); await sleep(300);
  check('Edit shows both', (await ids()) === 'IN,OUT', await ids());
  await run(`__sc.S.ui.fireEdit = false; __sc.renderFire()`); await sleep(500);
  check('Show mode draws only the one inside the frame', (await ids()) === 'IN', await ids());
  console.log(failed ? '\nFAILED' : '\nall frame-show checks passed');
  app.exit(failed ? 1 : 0);
});
