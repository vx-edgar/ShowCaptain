'use strict';
// Headless smoke test:  xvfb-run -a npx electron --no-sandbox test/smoke.js
// Runs in the TC Cue view (the start page would open otherwise).
// Boots the real app, runs the native generator, and checks what actually goes out on the wire.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  manual: { mode: 'native', start: '01:00:00:00' },
  out: {
    ltc: { on: true },
    artnet: { on: true, host: '127.0.0.1', port: 16454 },
    osc: { on: true, host: '127.0.0.1', port: 18000, address: '/timecode', fmt: 'string' },
    udp: { on: true, host: '127.0.0.1', port: 19000, fmt: 'text' }
  }
}));

process.argv.push('--cue');
const TC = require('../tc.js');
const got = { art: [], osc: [], udp: [] };
function listen(port, key) {
  const s = dgram.createSocket('udp4');
  s.on('message', (m) => got[key].push(m));
  s.bind(port, '127.0.0.1');
  return s;
}
const socks = [listen(16454, 'art'), listen(18000, 'osc'), listen(19000, 'udp')];

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? '  ' + extra : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  const logs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) logs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);

  check('window loaded', /Show Captain/.test(await run('document.title')));
  check('cue list rendered', (await run('document.querySelectorAll("#cueBody tr[data-i]").length')) === 2);
  check('frame-rate options', (await run('document.querySelectorAll("#rate option").length')) === 6);
  check('idle display shows start TC', (await run('document.getElementById("tcDisplay").textContent')) === '01:00:00:00');

  await run('document.getElementById("btnPlay").click()');
  await sleep(2500);
  const state = await run('document.body.dataset.state');
  const disp = await run('document.getElementById("tcDisplay").textContent');
  check('state is running', state === 'running', state);
  check('display advanced past start', /^01:00:0[1-3]:\d\d$/.test(disp), disp);

  check('Art-Net packets (~25 fps)', got.art.length >= 40 && got.art.length <= 80, 'count=' + got.art.length);
  check('OSC packets', got.osc.length >= 40, 'count=' + got.osc.length);
  check('UDP text packets', got.udp.length >= 40, 'count=' + got.udp.length);
  if (got.art.length) {
    const p = got.art[got.art.length - 1];
    check('Art-Net header + type EBU', p.length === 19 && p.toString('latin1', 0, 8) === 'Art-Net\0' && p[8] === 0 && p[9] === 0x97 && p[18] === 1);
    check('Art-Net hours/min', p[17] === 1 && p[16] === 0, `h=${p[17]} m=${p[16]} s=${p[15]} f=${p[14]}`);
  }
  if (got.udp.length) check('UDP text is a timecode', /^01:00:0\d:\d\d$/.test(got.udp[got.udp.length - 1].toString()));
  // consecutive frames, no gaps
  if (got.udp.length > 10) {
    const frames = got.udp.map((b) => TC.parseToFrames(b.toString(), TC.RATES['25']));
    let gaps = 0;
    for (let i = 1; i < frames.length; i++) if (frames[i] !== frames[i - 1] + 1) gaps++;
    check('no skipped/duplicated frames on the wire', gaps === 0, 'gaps=' + gaps);
  }

  await run('document.getElementById("btnPause").click()');
  await sleep(300);
  const n1 = got.udp.length;
  await sleep(600);
  check('pause halts output', got.udp.length === n1 && (await run('document.body.dataset.state')) === 'paused');

  await run('document.getElementById("btnPlay").click()'); // resume
  await sleep(500);
  check('resume continues', got.udp.length > n1);

  // cue GO
  await run('document.getElementById("btnStop").click()');
  await sleep(200);
  check('stop returns to idle', (await run('document.body.dataset.state')) === 'stopped');
  await run('document.querySelector("#cueBody tr[data-i=\\"0\\"] [data-act=go]").click()');
  await sleep(800);
  const cueDisp = await run('document.getElementById("tcDisplay").textContent');
  check('cue 1 starts at its start TC', /^00:59:5\d:\d\d$/.test(cueDisp), cueDisp);
  check('cue row highlighted active', await run('document.querySelector("#cueBody tr[data-i=\\"0\\"]").classList.contains("active")'));

  // LTC engine + devices
  const ltc = await run('(async()=>{const o=document.querySelectorAll("#ltcDevice option").length;return o})()');
  check('audio output list populated', ltc >= 1, 'options=' + ltc);
  const lamp = await run('document.querySelector("[data-lamp=ltc]").className');
  console.log('  info  LTC lamp class:', lamp);

  await run('document.getElementById("btnStop").click()');
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(tmp, 'smoke-screenshot.png'), img.toPNG());
  if (logs.length) { console.log('  console errors/warnings:'); logs.forEach((l) => console.log('    ' + l)); }
  console.log(failed ? '\nSMOKE FAILED' : '\nSMOKE PASSED');
  socks.forEach((s) => s.close());
  app.exit(failed ? 1 : 0);
});
