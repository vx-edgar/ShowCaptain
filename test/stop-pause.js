'use strict';
// Stop vs Pause, and the clock not stuttering past the end:  xvfb-run -a npx electron --no-sandbox test/stop-pause.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-sp-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', cues: [{ id: 'c1', name: 'Open', start: '01:00:00:00', end: '' }], ui: { page: 'main', follow: true } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2000);
  const win = BrowserWindow.getAllWindows()[0];
  const run = (js) => win.webContents.executeJavaScript(js);
  const tc = () => run(`document.querySelector('#tcDisplay').textContent`);
  const st = () => run(`document.body.dataset.state`);
  await run(`__sc.cueAction ? 0 : 0`);
  await run(`document.querySelector('#btnPlay').click()`); await sleep(1500);
  check('running', (await st()) === 'running');
  await run(`document.querySelector('#btnPause').click()`); await sleep(300);
  const held = await tc(); await sleep(500);
  check('Pause: state paused and time held', (await st()) === 'paused' && (await tc()) === held, held);
  await run(`document.querySelector('#btnPlay').click()`); await sleep(500);
  check('Resume continues from the held time', (await st()) === 'running' && (await tc()) >= held);
  await run(`document.querySelector('#btnStop').click()`); await sleep(300);
  check('Stop: ends the run and goes back to the start', (await st()) === 'stopped' && (await tc()) === '01:00:00:00', await tc());
  // past the end: the timeline must not redraw on every tick
  await run(`(() => { window.__draws = 0; const o = __sc.renderTimeline; })()`);
  await run(`document.querySelector('#btnPlay').click()`); await sleep(800);
  await run(`(() => { __sc.E.clock.p0 += 600; window.__n = 0; const d = document.querySelector('#tlLanes'); new MutationObserver((m) => { window.__n++; }).observe(d, { childList: true }); })()`);
  await sleep(3000);
  const n = await run(`window.__n`);
  check('playing far past the last cue: timeline redrawn only now and then (' + n + ' in 3 s)', n <= 3, n);
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nall checks passed');
  app.exit(failed ? 1 : 0);
});
setTimeout(() => { console.log('timeout'); app.exit(2); }, 40000);
