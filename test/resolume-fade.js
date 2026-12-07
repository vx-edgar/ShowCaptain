'use strict';
// Resolume value steps with "Fade (ms)": Show Captain sends the in-between values itself
//   xvfb-run -a npx electron --no-sandbox test/resolume-fade.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), dgram = require('dgram');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const PORT = 47123, got = [];
const sock = dgram.createSocket('udp4'); sock.on('message', (b) => { const i = b.indexOf(0x2c); got.push(b.readFloatBE(Math.ceil((i + 2) / 4) * 4)); }); sock.bind(PORT, '127.0.0.1');
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const S = __sc.S; S.devices.res.pcs = [{ ip: '127.0.0.1', on: true, enabled: true }]; S.devices.res.port = ${PORT};
    __sc.addFireItem('button'); const it = S.fire.items.slice(-1)[0]; window.IT = it; it.mode = 'toggle'; it.tOn = '1'; it.tOff = '0';
    it.actions = [{ id: 'a', on: true, type: 'resolume', act: 'layopacity', layer: 1, clip: 1, column: 1, group: 1, deck: 1, value: 1, fade: 400, from: '0', toggle: '1', dir: '2', address: '', args: '' }]; })()`);
  await run(`__sc.fireButton(IT)`); await sleep(300);
  const up = got.splice(0);
  check('ON press: 0 -> 1 in several small steps over the fade', up.length >= 6 && up[0] > 0 && up[0] < 0.3 && Math.abs(up[up.length - 1] - 1) < 1e-6 && up.every((v, i) => !i || v >= up[i - 1]), up.length);
  await run(`IT.actions[0].from = ''`);
  await run(`__sc.fireButton(IT)`); await sleep(300);
  const dn = got.splice(0);
  check('OFF press: fades 1 -> 0 from the last value sent (no From)', dn.length >= 6 && dn[0] < 1 && dn[0] > 0.7 && Math.abs(dn[dn.length - 1]) < 1e-6 && dn.every((v, i) => !i || v <= dn[i - 1]), dn.length);
  await run(`IT.actions[0].fade = 0`); await run(`__sc.fireButton(IT)`); await sleep(200);
  const j = got.splice(0); check('Fade 0 just jumps (one value)', j.length === 1 && Math.abs(j[0] - 1) < 1e-6, j);
  console.log(failed ? '\nFAILED' : '\nall resolume-fade checks passed'); app.exit(failed ? 1 : 0);
});
