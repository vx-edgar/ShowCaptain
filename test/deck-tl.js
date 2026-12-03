'use strict';
// Headless test for Stream Deck timeline status + any-timeline presets:
//   xvfb-run -a npx electron --no-sandbox test/deck-tl.js --panel --sc-test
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

  await run(`(() => { const sc = __sc, S = sc.S;
    S.devices.wo.directors = [{ id: 'd1', name: 'Dir', ip: '10.0.0.5', on: true }];
    sc.addFireItem('button'); const b = S.fire.items[S.fire.items.length - 1];
    b.actions = [{ type: 'watchout', act: 'run', tl: 'Intro', on: true }]; b.label = 'Intro'; sc.addDeckItem('plus', '');
    const d = S.fire.items.find((i) => i.kind === 'deck'); d.dpages[0].keys[0].link = b.id;
    sc.WO.links['10.0.0.5'] = { ok: true, show: { tls: [{ id: '7', name: 'Main Timeline' }, { id: '9', name: 'Intro' }] }, state: { '9': { st: 'run', time: 0, at: 0 } } };
  })()`);
  // the live link is overwritten by the real watcher (no director here), so set the state and read the status in one go
  const st = (state, tl) => run(`(() => { const S = __sc.S, d = S.fire.items.find((i) => i.kind === 'deck'), b = S.fire.items.find((i) => i.kind === 'button');
    if (${JSON.stringify(tl)} !== null) b.actions[0] = { type: 'watchout', act: 'run', tl: ${JSON.stringify(tl)}, on: true };
    __sc.WO.links['10.0.0.5'] = { ok: true, show: { tls: [{ id: '7', name: 'Main Timeline' }, { id: '9', name: 'Intro' }] }, state: ${JSON.stringify(state)} };
    return __sc.keyView(d, 0).tl; })()`);
  check('playing timeline: green status', (await st({ 9: { st: 'run', time: 0, at: 0 } }, 'Intro')) === 'run');
  check('paused timeline: pause', (await st({ 9: { st: 'pause', time: 0, at: 0 } }, 'Intro')) === 'pause');
  check('stopped timeline (not in state): stop', (await st({}, 'Intro')) === 'stop');
  check('empty name = Main Timeline, stopped', (await st({ 9: { st: 'run', time: 0, at: 0 } }, '')) === 'stop');
  check('main timeline playing', (await st({ 7: { st: 'run', time: 0, at: 0 } }, '')) === 'run');
  check('name is case-insensitive', (await st({ 9: { st: 'pause', time: 0, at: 0 } }, 'intro')) === 'pause');
  await run(`__sc.S.fire.items.find((i) => i.kind === 'button').actions[0] = { type: 'osc', host: '1.1.1.1', port: 1, address: '/x', args: '' }`);
  check('a button without a timeline step shows no stripe', (await st({}, null)) === '');
  const names = await run(`(() => { const g = document.body.innerHTML; return 1; })()`);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall deck-tl checks passed');
  app.exit(failed ? 1 : 0);
});
