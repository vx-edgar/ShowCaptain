'use strict';
// Headless test: in TC Cue the hidden Panel engine starts so the Schedule still fires.
//   xvfb-run -a npx electron --no-sandbox test/schedule-cue.js --cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
const d = new Date(Date.now() + 6000), p = (n) => String(n).padStart(2, '0');
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', fire: {
  items: [{ id: 'b1', kind: 'button', label: 'Doors', x: 0, y: 0, w: 2, h: 2, actions: [{ type: 'wait', on: true, ms: 10 }] }],
  schedule: { on: true, items: [{ id: 's1', on: true, time: `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`, days: [0, 1, 2, 3, 4, 5, 6], target: 'b1' }] } } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const eng = BrowserWindow.getAllWindows().find((w) => !w.isVisible() && /engine=1/.test(w.webContents.getURL()));
  check('TC Cue starts the hidden Panel for the Schedule (remote off)', !!eng);
  if (eng) {
    await sleep(6000);
    const log = await eng.webContents.executeJavaScript(`(window.__sc && __sc.schedLog) || 'no hooks'`).catch((e) => String(e));
    check('scheduled button pressed while in TC Cue', Array.isArray(log) && log.length === 1 && log[0].ok, log);
  }
  console.log(failed ? 'SCHEDULE CUE TEST FAILED' : 'SCHEDULE CUE TEST PASSED');
  app.exit(failed ? 1 : 0);
});
