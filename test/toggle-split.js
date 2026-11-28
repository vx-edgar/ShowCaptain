'use strict';
// Headless test: a Toggle button with separate ON / OFF commands
//   xvfb-run -a npx electron --no-sandbox test/toggle-split.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const dgram = require('dgram');
const sock = dgram.createSocket('udp4'); const got = [];
sock.on('message', (m) => got.push(m.toString()));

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
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) { errs.push(msg); console.log('CONSOLE', msg); } });
  await new Promise((r) => sock.bind(0, '127.0.0.1', r));
  const PORT = sock.address().port;
  const run = (js) => win.webContents.executeJavaScript(js);
  const udp = (p) => `{ type: 'udp', on: true, host: '127.0.0.1', port: ${PORT}, payload: '${p}', fmt: 'text', eol: 'none' }`;
  await run(`(() => { const sc = __sc; sc.addFireItem('button'); const b = sc.S.fire.items.find((i) => i.kind === 'button'); b.label = 'Freeze'; b.mode = 'toggle'; b.split = true; b.actions = [${udp('FREEZE')}]; b.offActions = [${udp('UNFREEZE')}]; b.state = false; sc.S.ui.fireEdit = true; sc.fireSel = b.id; sc.renderFire(); })()`);
  await sleep(500);
  const txt = await run(`document.querySelector('#fireInsp').textContent`);
  check('Properties show the ON and the OFF command lists', /When switched ON/.test(txt) && /When switched OFF/.test(txt));
  check('the two lists have their own preset menus', (await run(`document.querySelectorAll('#fireInsp .stepsec').length`)) === 2);
  // adding a step in the OFF list goes to offActions only
  await run(`(() => { const secs = document.querySelectorAll('#fireInsp .stepsec'); secs[1].querySelector('[data-ma="addstep"]').click(); })()`);
  await sleep(300);
  check('adding a step in the OFF list lands in the OFF list', await run(`(() => { const b = __sc.S.fire.items.find((i) => i.kind === 'button'); return b.offActions.length === 2 && b.actions.length === 1; })()`));
  await run(`(() => { const b = __sc.S.fire.items.find((i) => i.kind === 'button'); b.offActions.pop(); __sc.renderFire(); })()`);
  await run(`__sc.S.ui.fireEdit = false; __sc.renderFire()`);
  got.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items.find((i) => i.kind === 'button'))`); await sleep(500);
  check('first press runs the ON commands', got.join() === 'FREEZE', got);
  check('the button now says ON', (await run(`document.querySelector('.fitem.fbtn .fmode').textContent`)) === 'ON');
  got.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items.find((i) => i.kind === 'button'))`); await sleep(500);
  check('second press runs the OFF commands', got.join() === 'UNFREEZE', got);
  check('the button now says OFF', (await run(`document.querySelector('.fitem.fbtn .fmode').textContent`)) === 'OFF');
  const saved = await run(`JSON.stringify(__sc.S.fire.items.find((i) => i.kind === 'button').offActions.length)`);
  check('the OFF list is kept', saved === '1', saved);
  // the Set: On / Off of an action follows the button (no separate commands needed)
  const mapped = await run(`(() => {
    const sc = __sc, b = sc.S.fire.items.find((i) => i.kind === 'button');
    b.split = false; b.actions = [{ type: 'switcher', on: true, model: 'phue', dev: '*', act: 'freeze', screens: '*', toggle: '1' }]; b.state = false; sc.fireSel = b.id; sc.S.ui.fireEdit = true; sc.renderFire();
    const follows = /follows the button/.test(document.querySelector('#fireInsp').textContent);
    return { follows };
  })()`);
  check('Properties say the Set follows the button', mapped.follows, mapped);
  const m = await run(`(() => {
    const W = __sc.withToggleValue, T = __sc.toggleSuited;
    const one = (st, v) => W([st], v)[0];
    const ph = { type: 'switcher', on: true, model: 'phue', dev: '*', act: 'freeze', screens: '*', toggle: '1' };
    const lw = { type: 'switcher', on: true, model: 'lwmx2', dev: '*', act: 'mute', out: 1 };
    const wo = { type: 'watchout', on: true, act: 'run', tl: '' };
    const pj = { type: 'pjlink', on: true, dev: '*', command: 'AVMT 31' };
    const lx = { type: 'console', on: true, model: 'mq', dev: '*', act: 'dbo', toggle: '0' };
    return {
      phOn: one(ph, '1').toggle, phOff: one(ph, '0').toggle, phSuited: T(ph),
      woOn: one(wo, '1').act, woOff: one(wo, '0').act, woSuited: T(wo),
      pjOn: one(pj, '1').command, pjOff: one(pj, '0').command,
      lwOn: one(lw, '1').act, lwOff: one(lw, '0').act, lwSuited: T(lw),
      lxOn: one(lx, '1').toggle, lxOff: one(lx, '0').toggle, lxSuited: T(lx),
    };
  })()`);
  check('PixelHue Freeze: ON sends Set On, OFF sends Set Off', m.phOn === '1' && m.phOff === '0' && m.phSuited, m);
  check('WATCHOUT: ON = Run, OFF = Halt', m.woOn === 'run' && m.woOff === 'halt' && m.woSuited, m);
  check('PJLink AV mute: ON = AVMT 31, OFF = AVMT 30', m.pjOn === 'AVMT 31' && m.pjOff === 'AVMT 30', m);
  check('Lightware: ON = Mute, OFF = Unmute', m.lwOn === 'mute' && m.lwOff === 'unmute' && m.lwSuited, m);
  check('console blackout follows the button', m.lxOn === '1' && m.lxOff === '0' && m.lxSuited, m);
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall toggle-split checks passed');
  app.exit(failed ? 1 : 0);
});
