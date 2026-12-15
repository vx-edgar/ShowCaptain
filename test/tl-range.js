'use strict';
// TC Timeline length fits the cues:  xvfb-run -a npx electron --no-sandbox test/tl-range.js --timeline --sc-test
// A cue ending at 40 min = a 40 min timeline (can't zoom out or scroll past it); the zoom − / + are the big ones.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-tl-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  cues: [{ id: 'c1', name: 'Intro', start: '01:00:00:00', end: '01:10:00:00' }, { id: 'c2', name: 'Show', start: '01:10:00:00', end: '01:40:00:00' }],
  ui: { page: 'main' }
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2000);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860); await sleep(400);
  const run = (js) => win.webContents.executeJavaScript(js);
  const view = () => run(`(() => { const W = __sc.trackW(); return { t0: __sc.TL.t0, t1: __sc.TL.t0 + W / __sc.TL.pps }; })()`);
  for (let i = 0; i < 30; i++) await run(`__sc.zoomAt(1 / 1.6)`);
  let v = await view();
  check('zooming out stops at the cues (01:00 to 01:40, about 40 min)', v.t0 >= 3600 - 90 && v.t1 <= 6000 + 90 && v.t1 - v.t0 > 2300, v);
  await run(`__sc.zoomAt(8)`); await run(`__sc.TL.t0 = 99999; __sc.renderTimeline()`);
  v = await view();
  check('scrolling right stops at the last cue end', v.t1 <= 6000 + 90 && v.t1 >= 6000, v);
  await run(`__sc.TL.t0 = -5; __sc.renderTimeline()`);
  v = await view();
  check('scrolling left stops at the first cue', v.t0 >= 3600 - 90, v);
  await run(`(() => { __sc.S.cues[1].end = '01:20:00:00'; __sc.renderTimeline(); })()`);
  for (let i = 0; i < 10; i++) await run(`__sc.zoomAt(1 / 1.6)`);
  v = await view();
  check('shorter cues: shorter timeline (20 min)', v.t1 <= 4800 + 60, v);
  await run(`(() => { __sc.S.cues[1].end = ''; __sc.renderTimeline(); })()`);
  const r = await run(`__sc.tlRange()`);
  check('open cue, not playing: no endless timeline', r.hi <= 4200 + 31, r);
  check('zoom − / + are twice as big', await run(`(() => { const a = document.querySelector('#tlZoomIn').getBoundingClientRect(), b = document.querySelector('#tlFit').getBoundingClientRect(); return a.height >= b.height * 1.35; })()`));
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nall checks passed');
  app.exit(failed ? 1 : 0);
});
setTimeout(() => { console.log('timeout'); app.exit(2); }, 40000);
