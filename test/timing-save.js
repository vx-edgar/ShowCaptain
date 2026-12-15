'use strict';
// Timecode steadiness while the app saves a big show: Art-Net timecode frames are timed by a separate process
// (so a busy app cannot hide its own delays) while a Surface toggle is pressed every second in a project that
// carries a large picture, so the whole session is saved again and again.
//   xvfb-run -a npx electron --no-sandbox test/timing-save.js --timeline --sc-test
// Prints the frame spacing (25 fps = 40 ms) with and without the saves. Fails if a frame is ever 2 frames late.
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');
const PORT = 16477;
const MB = Number(process.env.SC_PIC_MB || 20);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-timing-'));
app.setPath('userData', tmp);
// the big picture is in the project from the start (a Graphic on the Surface uses it)
const PIC = 'data:image/png;base64,' + 'A'.repeat(MB * 1024 * 1024);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', manual: { mode: 'native', start: '01:00:00:00' },
  out: { artnet: { on: true, host: '127.0.0.1', port: PORT } },
  fire: { media: { big: { name: 'big.png', type: 'image/png', w: 4000, h: 3000, data: PIC } }, items: [
    { id: 'g1', page: 'p1', kind: 'image', label: 'Pic', color: '#8a8a96', x: 50, y: 52, w: 4, h: 3, media: 'big', fit: 'contain', opacity: 100 },
    { id: 't1', page: 'p1', kind: 'button', label: 'Toggle', color: '#3b8eea', x: 56, y: 52, w: 2, h: 2, mode: 'toggle', actions: [{ type: 'udp', on: true, host: '127.0.0.1', port: 9, payload: 'x', fmt: 'text', eol: 'none' }] }
  ] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
// a plain Node process that timestamps every Art-Net packet it receives
function listen(secs) {
  const src = `const d = require('dgram').createSocket('udp4'), t = []; d.on('message', () => t.push(Number(process.hrtime.bigint() / 1000n)));
    d.bind(${PORT}, '127.0.0.1'); setTimeout(() => { process.stdout.write(JSON.stringify(t)); process.exit(0); }, ${secs * 1000});`;
  return new Promise((resolve) => { const p = spawn(process.env.NODE_BIN || 'node', ['-e', src]); let o = ''; p.stdout.on('data', (b) => { o += b; }); p.on('exit', () => resolve(JSON.parse(o || '[]'))); });
}
function stats(t) {
  const d = []; for (let i = 1; i < t.length; i++) d.push((t[i] - t[i - 1]) / 1000);
  const s = d.slice().sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0;
  return { frames: t.length, median: +q(0.5).toFixed(1), p99: +q(0.99).toFixed(1), max: +(s[s.length - 1] || 0).toFixed(1), late60: d.filter((x) => x > 60).length, late80: d.filter((x) => x > 80).length };
}
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`document.getElementById('btnPlay').click()`); await sleep(1000);
  const base = stats(await listen(8));
  console.log('  info  no saving:', JSON.stringify(base));
  // the toggle button is pressed every second: every press saves the whole session (picture included)
  await run(`(() => { const b = __sc.S.fire.items.find((i) => i.id === 't1'); window.__tg = setInterval(() => __sc.fireButton(b), 1000); })()`);
  await sleep(1500);
  const size = fs.statSync(path.join(tmp, 'settings.json')).size, msize = fs.statSync(path.join(tmp, 'settings-media.json')).size;
  const busy = stats(await listen(10));
  await run(`clearInterval(window.__tg)`);
  console.log('  info  pressing a toggle every second in a show with a ' + MB + ' MB picture:', JSON.stringify(busy));
  check('the big picture is saved with the session (in settings-media.json)', msize > MB * 1024 * 1024, msize);
  check('…and a toggle press writes only a small settings.json', size < 200 * 1024, size);
  check('frames keep coming while saving', busy.frames > 200, busy.frames);
  check('no frame is ever 2 frames late (80 ms) while saving', busy.late80 === 0, busy);
  console.log(failed ? '\nFAILED' : '\nall timing-save checks passed');
  app.exit(failed ? 1 : 0);
});
