'use strict';
// Network timecode from its own thread (renderer/tcsend.js + renderer/tcsend-worker.js): Art-Net, OSC and UDP frames keep
// coming on time while the window is busy, and still follow play / pause / stop and the send offset.
//   xvfb-run -a npx electron --no-sandbox test/tc-sender.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), dgram = require('dgram');
const CUE = process.argv.includes('--cue');
const ART = 16611, OSC = 16612, UDP = 16613;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', manual: { mode: 'native', start: '01:00:00:00' },
  out: { artnet: { on: true, host: '127.0.0.1', port: ART }, osc: { on: true, host: '127.0.0.1', port: OSC, fmt: 'ints', address: '/tc' }, udp: { on: true, host: '127.0.0.1', port: UDP, fmt: 'json' } } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
// listeners in this (main) process: they only record, the app's own sending is what is timed
const got = { art: [], osc: [], udp: [] };
const listen = (port, key, parse) => { const s = dgram.createSocket('udp4'); s.on('message', (b) => got[key].push([Date.now(), parse(b)])); s.bind(port, '127.0.0.1'); return s; };
const artFrame = (b) => ((b[17] * 60 + b[16]) * 60 + b[15]) * 25 + b[14];
listen(ART, 'art', artFrame);
listen(OSC, 'osc', (b) => { const i = b.indexOf(',iiii'); const o = i + 8; return [0, 1, 2, 3].map((k) => b.readInt32BE(o + k * 4)); });
listen(UDP, 'udp', (b) => JSON.parse(b.toString()));
const since = (k, t) => got[k].filter((x) => x[0] >= t);
const gaps = (list) => { let m = 0; for (let i = 1; i < list.length; i++) m = Math.max(m, list[i][0] - list[i - 1][0]); return m; };
app.whenReady().then(async () => {
  let win; for (let i = 0; i < 80 && !(win = BrowserWindow.getAllWindows().find((w) => w.isVisible())); i++) await sleep(100);
  const run = (js) => win.webContents.executeJavaScript(js);
  await sleep(2500);
  check((CUE ? 'TC Cue: ' : 'TC Timeline: ') + 'the timecode sender worker has its line to the main process', await run(`SCTcSend.on`));
  await run(`document.getElementById('btnPlay').click(); 0`); await sleep(1500);
  let t = Date.now(); await sleep(2000);
  const a = since('art', t);
  check('Art-Net frames come every 40 ms (25 fps)', a.length >= 45 && a.length <= 55, a.length);
  check('…one frame after the other, none missing or repeated', a.every((x, i) => !i || x[1] - a[i - 1][1] === 1));
  const o = since('osc', t).pop(), u = since('udp', t).pop(), la = a[a.length - 1][1];
  check('OSC (h m s f numbers) and UDP (JSON) carry the same timecode', !!o && !!u && u[1].fps === 25 && u[1].dropFrame === false && Math.abs(((o[1][0] * 60 + o[1][1]) * 60 + o[1][2]) * 25 + o[1][3] - la) <= 2 && Math.abs(u[1].frame - la) <= 2, { osc: o && o[1], udp: u && u[1].timecode });
  check('it starts at 01:00:00:00', a[0][1] >= 90000 && a[0][1] < 90000 + 25 * 6, a[0][1]);
  // the window is busy for 400 ms (a stand-in for a big redraw): frames must not wait for it
  t = Date.now();
  await run(`(() => { const e = performance.now() + 400; while (performance.now() < e) { /* busy */ } 0 })()`);
  await sleep(300);
  const b = got.art.filter((x) => x[0] >= t - 100);      // from just before, so a hold-up at the start shows too
  check('while the window is busy for 0.4 s, frames still come on time', gaps(b) < 80 && b.every((x, i) => !i || x[1] - b[i - 1][1] === 1), { worstGapMs: gaps(b), frames: b.length });
  // pause: no frames
  await run(`document.getElementById('btnPause').click(); 0`); await sleep(150);
  t = Date.now(); await sleep(600);
  check('paused: no frames', since('art', t).length === 0, since('art', t).length);
  await run(`document.getElementById('btnPlay').click(); 0`); await sleep(400);
  if (!CUE) {          // TC Cue has no test hooks: the send offset is checked in TC Timeline
    // send offset +00:00:10:00
    await run(`(() => { __sc.S.out.offset = { sign: '+', tc: '00:00:10:00' }; 0 })()`); await sleep(400);
    const off = await run(`(() => { const E = __sc.E, p = E.clock.p0 + (performance.now() - E.clock.t0) / 1000; return Math.floor(p * 25); })()`), lastOff = got.art[got.art.length - 1][1];
    check('the send offset moves what is sent (+10 s = 250 frames)', Math.abs(lastOff - off - 250) <= 3, { shown: off, sent: lastOff });
    await run(`__sc.S.out.offset = { sign: '+', tc: '' }; 0`); await sleep(200);
  }
  // stop: nothing more
  await run(`document.getElementById('btnStop').click(); 0`); await sleep(150);
  t = Date.now(); await sleep(600);
  check('stopped: no frames', since('art', t).length === 0 && since('osc', t).length === 0 && since('udp', t).length === 0);
  // a reload (TC Cue <-> TC Timeline switches reload the window): the new page gets a new line
  win.webContents.reload(); await sleep(3500);
  check('after a reload the sender worker is back', await run(`SCTcSend.on`));
  await run(`document.getElementById('btnPlay').click(); 0`); await sleep(800);
  t = Date.now(); await sleep(1000);
  check('…and sends again', since('art', t).length >= 20, since('art', t).length);
  console.log(failed ? '\nFAILED' : '\nall tc-sender checks passed');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
