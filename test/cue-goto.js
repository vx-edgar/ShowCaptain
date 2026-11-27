'use strict';
// Headless test for cue At end: go to cue #:
//   xvfb-run -a npx electron --no-sandbox test/cue-goto.js --timeline --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
ipcMain.on('mini:config', (_e, c) => miniCfgs.push(c && c.auto));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  await run(`(() => { const S = __sc.S; S.cues = [0, 1, 2, 3].map((n) => ({ id: 'c' + n, name: 'Cue ' + (n + 1), mode: 'native', start: '0' + n + ':00:00:00', end: '0' + n + ':00:10:00', onEnd: 'stop', gotoCue: 0, file: null, dur: 0, markers: [] })); S.cues[0].onEnd = 'goto'; S.cues[0].gotoCue = 3; })()`);
  const idx = () => run(`__sc.E.active ? __sc.E.active.index : -1`);
  await run(`(async () => { __sc.E.active = __sc.cueSpec(0); await __sc.handleEnd(); })()`);
  await sleep(500);
  check('ending cue 1 with "go to cue 3" starts cue 3', (await idx()) === 2, await idx());
  await run(`(async () => { __sc.S.cues[2].onEnd = 'goto'; __sc.S.cues[2].gotoCue = 99; __sc.E.active = __sc.cueSpec(2); await __sc.handleEnd(); })()`);
  await sleep(500);
  check('a number that is not in the list just stops', (await idx()) === -1, await idx());
  const kept = await run(`(() => { const S = __sc.S; return S.cues[0].onEnd + ':' + S.cues[0].gotoCue; })()`);
  check('kept on the cue', kept === 'goto:3', kept);
  await run(`(() => { document.querySelectorAll('.cue-item')[1].click(); })()`);
  await sleep(300);
  await run(`(() => { const s = document.querySelector('#pCue [data-f="onEnd"]'); s.value = 'goto'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(300);
  check('choosing Go to cue # shows the number field, pre-filled', await run(`!!document.querySelector('#pCue [data-f="gotoCue"]') && __sc.S.cues[1].gotoCue >= 1`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall cue-goto checks passed');
  app.exit(failed ? 1 : 0);
});
