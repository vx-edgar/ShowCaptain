'use strict';
// Page transitions over a blurred video background: the ghost (copy of the old page) keeps the video moving and blurred,
// on the PC (Show mode) and on the remote / Show window. Compares the ghost with the page while the video is held still.
//   xvfb-run -a npx electron --no-sandbox test/page-trans-video.js      (PT_SHOTS=dir keeps the pictures)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18797;
const MP4 = fs.readFileSync(path.join(__dirname, 'bg-video.js'), 'utf8').match(/const MP4 = '([^']+)'/)[1];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ptv-')); app.setPath('userData', tmp);
const base = (id, kind, x, y, w, h, extra) => Object.assign({ id, kind, label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1' }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
const OUT = process.env.PT_SHOTS;
async function diff(wc, before, label) {
  const after = await wc.capturePage(), a = before.toBitmap(), b = after.toBitmap();
  if (OUT) { fs.writeFileSync(path.join(OUT, label + '-a.png'), before.toPNG()); fs.writeFileSync(path.join(OUT, label + '-b.png'), after.toPNG()); }
  let n = 0; const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++;
  return +(n / (len / 4) * 100).toFixed(2);
}
const GHOST = (els, box) => `(() => { const g = SCPageTrans.snap(${els}, ${box}, ''); document.body.appendChild(g); for (const [c, y, x] of g._scroll || []) { c.scrollTop = y; c.scrollLeft = x; } window.__g = g; 0 })()`;
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html/.test(w.webContents.getURL())), run = (js) => win.webContents.executeJavaScript(js);
  win.setSize(1300, 850);
  await run(`(() => { const F = __sc.S.fire; F.media.v1 = { name: 'loop.mp4', type: 'video/mp4', w: 160, h: 90, data: 'data:video/mp4;base64,${MP4}' };
    F.pages = [{ id: 'p1', name: 'One', bg: { media: 'v1', fit: 'stretch', blur: 20, shade: 0 } }, { id: 'p2', name: 'Two', bg: { media: 'v1', fit: 'stretch', blur: 20, shade: 0 } }];
    F.items.push(${JSON.stringify(base('b1', 'button', 2, 2, 3, 2, { actions: [], mode: 'momentary', state: false }))});
    F.ptrans = { type: 'crossfade', ms: 3000 }; __sc.setPage('fire'); __sc.S.ui.fireEdit = false; __sc.goPage('p1'); __sc.renderFire(); 0 })()`); await sleep(1500);
  const playing = (r) => r(`(() => { const v = document.querySelector('video'); return !!v && !v.paused && v.readyState >= 2; })()`);
  check('PC: the background video plays', await playing(run));
  for (const fr of ['off', '16:9']) {
    await run(`__sc.S.fire.frame.ratio = '${fr}'; __sc.renderFire(); 0`); await sleep(800);
    await run(`document.querySelector('video').pause(); 0`); await sleep(300);
    const shot = await win.webContents.capturePage();
    await run(GHOST(`[document.querySelector('#fireScroll')]`, `document.querySelector('#fireScroll')`)); await sleep(400);
    const d = await diff(win.webContents, shot, 'pcv-' + fr.replace(':', 'x'));
    check(`PC, frame ${fr}: the copy is as blurred as the page`, d < 1, d + '% of pixels differ');
    await run(`window.__g.remove(); document.querySelector('video').play(); 0`);
  }
  // a real page change: the video keeps running under the transition
  await run(`__sc.S.fire.frame.ratio = 'off'; __sc.renderFire(); 0`); await sleep(500);
  const t0 = await run(`document.querySelector('#fireScroll video').currentTime`);
  await run(`__sc.goPage('p2'); 0`); await sleep(300);
  const pl = await run(`(() => { const g = document.querySelector('.pgghost'); if (!g) return { ghost: false }; const k = g.querySelector('canvas'), b = [...g.querySelectorAll('*')].find((e) => /blur/.test(getComputedStyle(e).backdropFilter || '')); const px = () => { const c = document.createElement('canvas'); c.width = 32; c.height = 18; c.getContext('2d').drawImage(k, 0, 0, 32, 18); return Array.from(c.getContext('2d').getImageData(0, 0, 32, 18).data).join(); }; const p1 = k && px(); return new Promise((res) => setTimeout(() => res({ ghost: true, canvas: !!k, blur: b ? getComputedStyle(b).backdropFilter : '', moving: !!k && px() !== p1 }), 400)); })()`);
  check('PC: the copy keeps the video moving and blurred during the change', pl.ghost && pl.canvas && /blur\(/.test(pl.blur) && pl.moving, pl);
  const mid = await run(`(() => { const g = document.querySelector('.pgghost'), v = document.querySelector('#fireScroll video'); return { ghost: !!g, gvid: g ? g.querySelectorAll('video, canvas').length : -1, playing: !!v && !v.paused, t: v && v.currentTime }; })()`);
  check('PC: during the change the video keeps playing', mid.ghost && mid.playing && mid.t !== t0, { t0, mid });
  await sleep(2600);
  // remote
  const rw = new BrowserWindow({ show: true, width: 1024, height: 768 });
  await rw.loadURL(`http://127.0.0.1:${PORT}/`); await sleep(3500);
  const rr = (js) => rw.webContents.executeJavaScript(js);
  check('remote: the background video plays', await playing(rr));
  await rr(`document.querySelector('video').pause(); 0`); await sleep(300);
  const shot = await rw.webContents.capturePage();
  await rr(GHOST(`[document.querySelector('#bgl'), document.querySelector('#bgvl'), document.querySelector('#bgblur'), document.querySelector('#main')]`, 'null')); await sleep(400);
  const d = await diff(rw.webContents, shot, 'remotev');
  check('remote: the copy is as blurred as the page', d < 1, d + '% of pixels differ');
  await rr(`window.__g.remove(); document.querySelector('video').play(); 0`); await sleep(300);
  await rr(`document.querySelector('#pages [data-step="1"]').click(); 0`); await sleep(300);
  const rl = await rr(`(() => { const g = document.querySelector('.pgghost'); if (!g) return { ghost: false }; const k = g.querySelector('canvas'), b = [...g.querySelectorAll('*')].find((e) => /blur/.test(getComputedStyle(e).backdropFilter || '')); const px = () => { const c = document.createElement('canvas'); c.width = 32; c.height = 18; c.getContext('2d').drawImage(k, 0, 0, 32, 18); return Array.from(c.getContext('2d').getImageData(0, 0, 32, 18).data).join(); }; const p1 = k && px(); return new Promise((res) => setTimeout(() => res({ ghost: true, canvas: !!k, blur: b ? getComputedStyle(b).backdropFilter : '', moving: !!k && px() !== p1 }), 400)); })()`);
  check('remote: the copy keeps the video moving and blurred during the change', rl.ghost && rl.canvas && /blur\(/.test(rl.blur) && rl.moving, rl);
  console.log(failed ? 'FAILED' : 'PASS page-trans-video'); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
