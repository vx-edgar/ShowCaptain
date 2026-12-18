'use strict';
// Page transitions: the copy of the old page (the "ghost") must look exactly like the page it covers, so nothing jumps
// or tiles when a Crossfade / Wipe starts. Compares a screenshot of the page with a screenshot of its ghost laid over it,
// on the PC (Show mode, page background picture, with and without a screen frame) and on the remote.
//   xvfb-run -a npx electron --no-sandbox test/page-trans-match.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18796;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ptm-')); app.setPath('userData', tmp);
// a 4x2 picture with four colours, so a tiled or shifted copy shows up
const zlib = require('zlib');
const png = (w, h, px) => { const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px(x, y).forEach((v, i) => { raw[y * (w * 3 + 1) + 1 + x * 3 + i] = v; });
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]).toString('base64'); };
const PIC = png(64, 32, (x, y) => [x < 32 ? 220 : 30, y < 16 ? 200 : 40, 90]);
const base = (id, kind, x, y, w, h, extra) => Object.assign({ id, kind, label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1' }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { media: { m1: { name: 'a.png', type: 'image/png', w: 640, h: 320, data: PIC } }, ptrans: { type: 'crossfade', ms: 3000 },
    pages: [{ id: 'p1', name: 'One', bg: { media: 'm1', fit: 'stretch' } }, { id: 'p2', name: 'Two' }],
    items: [base('b1', 'button', 2, 2, 3, 2, { actions: [], mode: 'momentary', state: false }), base('t1', 'text', 6, 5, 6, 2, { text: 'Hello', size: 20, align: 'center', valign: 'middle', color: '#ffffff' }),
      base('b2', 'button', 1, 1, 3, 2, { page: 'p2', actions: [], mode: 'momentary', state: false })] } }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
const OUT = process.env.PT_SHOTS;      // folder for the screenshots, to look at by hand
// share of pixels that differ by more than a little
async function diff(wc, before, label) {
  const a = before.toBitmap(), b = (await wc.capturePage()).toBitmap();
  if (OUT) { fs.writeFileSync(path.join(OUT, label + '-a.png'), before.toPNG()); }
  let n = 0; const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
  if (OUT) fs.writeFileSync(path.join(OUT, label + '-b.png'), (await wc.capturePage()).toPNG());
  return +(n / (len / 4) * 100).toFixed(2);
}
// lay the ghost over the page without animating it (what the first frame of a Crossfade shows)
const GHOST = (els, box) => `(() => { const g = SCPageTrans.snap(${els}, ${box}, ''); document.body.appendChild(g); for (const [c, y, x] of g._scroll || []) { c.scrollTop = y; c.scrollLeft = x; } window.__g = g; 0 })()`;
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible()) || BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.setSize(1300, 850);
  await run(`__sc.setPage('fire'); __sc.S.ui.fireEdit = false; __sc.goPage('p1'); __sc.renderFire(); 0`); await sleep(800);
  for (const fr of ['off', '16:9']) {
    await run(`__sc.S.fire.frame.ratio = '${fr}'; __sc.renderFire(); document.querySelector('#fireScroll').scrollTop = 7; document.querySelector('#fireScroll').scrollLeft = 5; 0`); await sleep(600);
    const shot = await win.webContents.capturePage();
    await run(GHOST(`[document.querySelector('#fireScroll')]`, `document.querySelector('#fireScroll')`)); await sleep(400);
    const d = await diff(win.webContents, shot, 'pc-' + fr.replace(':', 'x'));
    check(`PC, frame ${fr}: the copy of the page matches the page`, d < 0.5, d + '% of pixels differ');
    await run(`window.__g.remove(); 0`);
  }
  const rw = new BrowserWindow({ show: true, width: 1024, height: 768 });
  await rw.loadURL(`http://127.0.0.1:${PORT}/`); await sleep(3000);
  const rr = (js) => rw.webContents.executeJavaScript(js);
  for (const fr of ['off', '16:9']) {
    await run(`__sc.S.fire.frame.ratio = '${fr}'; __sc.renderFire(); __sc.saveNow && __sc.saveNow(); 0`); await sleep(1500);
    const shot = await rw.webContents.capturePage();
    await rr(GHOST(`[document.querySelector('#bgl'), document.querySelector('#bgvl'), document.querySelector('#bgblur'), document.querySelector('#main')]`, 'null')); await sleep(400);
    const d = await diff(rw.webContents, shot, 'remote-' + fr.replace(':', 'x'));
    check(`remote, frame ${fr}: the copy of the page matches the page`, d < 0.5, d + '% of pixels differ');
    await rr(`window.__g.remove(); 0`);
  }
  console.log(failed ? 'FAILED' : 'PASS page-trans-match'); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
