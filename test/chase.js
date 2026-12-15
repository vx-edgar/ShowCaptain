'use strict';
// Headless test for External TC (the timeline chases incoming Art-Net timecode, fires markers, holds on dropout):
//   xvfb-run -a npx electron --no-sandbox test/chase.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), dgram = require('dgram');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', out: { ltc: { on: false }, chase: { src: 'artnet' } },
  cues: [
    { id: 'a', name: 'A', mode: 'native', start: '01:00:00:00', end: '01:00:10:00', onEnd: 'stop', markers: [{ id: 'm1', name: 'M1', offset: 2, steps: [{ type: 'wait', ms: 1, on: true }] }, { id: 'm2', name: 'M2', offset: 8, steps: [{ type: 'wait', ms: 1, on: true }] }] },
    { id: 'b', name: 'B', mode: 'native', start: '01:00:20:00', end: '01:00:30:00', onEnd: 'stop', markers: [{ id: 'm3', name: 'M3', offset: 1, steps: [{ type: 'wait', ms: 1, on: true }] }] }
  ]
}));
require('../main.js');
const TC = require('../tc.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const sock = dgram.createSocket('udp4');
let sending = null;
function sendFrom(tcStr, ms) {
  const r = TC.RATES['25']; let fr = TC.parseToFrames(tcStr, r); const t0 = Date.now();
  clearInterval(sending);
  sending = setInterval(() => { sock.send(Buffer.from(TC.artTimeCode(TC.framesToTC(fr++, r), r)), 6454, '127.0.0.1'); if (Date.now() - t0 > ms) { clearInterval(sending); sending = null; } }, 40);
}
app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  await sleep(500);
  check('three sources: External TC, Generator, Audio file', (await run(`[...document.querySelectorAll('.source .tab')].map((t) => t.textContent).join('|')`)) === 'External TC|Generator|Audio file');
  await run(`document.querySelector('.tab[data-mode="ext"]').click()`);
  await sleep(300);
  sendFrom('01:00:01:00', 2500);
  await sleep(1500);
  check('the timeline follows the incoming time', /^01:00:0[12]/.test(await run(`document.querySelector('#tcDisplay').textContent`)), await run(`document.querySelector('#tcDisplay').textContent`));
  check('cue A is the playing cue', (await run(`__sc.E.active && __sc.E.active.index`)) === 0 && (await run(`document.querySelector('#statePill').textContent`)) === 'EXT TC');
  check('status shows it is receiving', (await run(`document.querySelector('#chaseStatus').textContent`)).startsWith('Receiving'), await run(`document.querySelector('#chaseStatus').textContent`));
  await shot('chase.png');
  await sleep(1400);
  const log = await run(`__sc.E.cmdLog.map((l) => l.text).join('|')`);
  check('marker M1 fired as the time passed it', log.includes('A · M1'), log);
  check('GO is off while following', await run(`(() => { document.querySelector('#btnGo').click(); return true; })()`) && (await run(`__sc.E.active.index`)) === 0);
  await sleep(600);
  check('timecode stopped: the playhead holds', (await run(`__sc.E.clock.running`)) === false && (await run(`document.querySelector('#statePill').textContent`)) === 'EXT · HOLD');
  // a jump into cue B: B plays, the markers in between (M2) do not fire
  sendFrom('01:00:20:12', 1500);
  await sleep(1300);
  const log2 = await run(`__sc.E.cmdLog.map((l) => l.text).join('|')`);
  check('a jump into cue B makes B the playing cue', (await run(`__sc.E.active && __sc.E.active.index`)) === 1);
  check('…without firing the marker that was jumped over', !log2.includes('A · M2'), log2);
  check('…and B’s marker fires', log2.includes('B · M3'), log2);
  // input offset
  await sleep(600);
  await run(`(() => { const a = document.querySelector('[data-bind="out.chase.offTc"]'); a.value = '00:00:10:00'; a.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  sendFrom('01:00:00:00', 1200);
  await sleep(900);
  check('input offset +10 s: incoming 01:00:00 shows as 01:00:10', /^01:00:10/.test(await run(`document.querySelector('#tcDisplay').textContent`)), await run(`document.querySelector('#tcDisplay').textContent`));
  await run(`document.querySelector('#btnChaseOffReset').click()`);
  check('input offset Reset', (await run(`document.querySelector('[data-bind="out.chase.offTc"]').value`)) === '00:00:00:00');
  await sleep(500);
  // MTC quarter frames (as a MIDI input delivers them): 01:00:25:00, 25 fps
  await run(`(() => { const t = { h: 1, m: 0, s: 25, f: 0 }, v = [t.f & 15, t.f >> 4, t.s & 15, t.s >> 4, t.m & 15, t.m >> 4, t.h & 15, (t.h >> 4) | (1 << 1)]; for (let p = 0; p < 8; p++) __sc.onMtcIn({ data: [0xF1, (p << 4) | v[p]] }); })()`);
  await sleep(100);
  check('MTC quarter frames are read (01:00:25:00 + 2 frames)', /^01:00:25:0[2-6]/.test(await run(`document.querySelector('#tcDisplay').textContent`)), await run(`document.querySelector('#tcDisplay').textContent`));
  // Smooth: one bad reading does not move the playhead; Continue: keeps running when the signal stops
  await run(`(() => { const a = document.querySelector('[data-bind="out.chase.mode"]'); a.value = 'smooth'; a.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  sendFrom('01:00:21:00', 1500);
  await sleep(700);
  sock.send(Buffer.from(TC.artTimeCode({ h: 5, m: 0, s: 0, f: 0 }, TC.RATES['25'])), 6454, '127.0.0.1');   // a glitch
  await sleep(150);
  check('Smooth: a single bad reading is ignored', /^01:00:2/.test(await run(`document.querySelector('#tcDisplay').textContent`)), await run(`document.querySelector('#tcDisplay').textContent`));
  await sleep(1300);
  check('Smooth: a short gap does not stop it', (await run(`__sc.E.clock.running`)) === true);
  await run(`(() => { const a = document.querySelector('[data-bind="out.chase.mode"]'); a.value = 'continue'; a.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  sendFrom('01:00:21:00', 600);
  await sleep(3200);
  check('Continue: the signal stopped 2.5 s ago and it keeps running', (await run(`__sc.E.clock.running`)) === true && /continuing/.test(await run(`document.querySelector('#chaseStatus').textContent`)), await run(`document.querySelector('#chaseStatus').textContent`));
  await run(`document.querySelector('.tab[data-mode="native"]').click()`);
  await sleep(300);
  check('back to Generator: following stops and Play works again', !(await run(`!!(__sc.E.active && __sc.E.active.chase)`)));
  check('no console errors', errs.length === 0, errs);
  sock.close();
  console.log(failed ? '\nFAILED' : '\nall chase checks passed');
  app.exit(failed ? 1 : 0);
});
