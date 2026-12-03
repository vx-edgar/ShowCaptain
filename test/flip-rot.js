'use strict';
// Graphic and Icon: rotate 90° both ways, flip H / V. PC and the real remote page.
//   xvfb-run -a npx electron --no-sandbox test/flip-rot.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18795;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const base = (id, kind, x, y, w, h, extra) => Object.assign({ id, kind, label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1' }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { media: { m1: { name: 'a.png', type: 'image/png', w: 40, h: 20, data: PNG } }, items: [
    base('g1', 'image', 0, 0, 6, 3, { label: 'G', media: 'm1', fit: 'contain', opacity: 100, rot: 90, flipH: true }),
    base('i1', 'icon', 8, 0, 2, 2, { label: '', icon: 'play', color: '#e8e8ee', mode: 'momentary', actions: [], rot: 270, flipV: true })
  ] }
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const probe = `(() => { const q = (s) => document.querySelector(s); const g = q('.fimg > img'), box = q('.fimg'), ic = q('.ficonel .ficon svg');
  const m = (e) => (e ? getComputedStyle(e).transform : null), rb = box.getBoundingClientRect(), ri = g.getBoundingClientRect();
  return { img: m(g), icon: m(ic), fill: Math.abs(ri.width - rb.width) < 2 && Math.abs(ri.height - rb.height) < 2 }; })()`;
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(400);
  const a = await run(probe);
  check('PC: picture is turned and mirrored', a.img && a.img !== 'none' && a.icon && a.icon !== 'none', a);
  check('PC: a quarter-turned picture still fills its box', a.fill, a);
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); const el = document.querySelector('#fireGrid .fimg'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 30, clientY: 30 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(300);
  check('Properties has the four turn / mirror buttons', await run(`['rotl', 'rotr', 'fliph', 'flipv'].every((k) => !!document.querySelector('#fireInsp [data-fa="' + k + '"]'))`));
  await run(`document.querySelector('#fireInsp [data-fa="rotr"]').click()`); await sleep(150);
  check('rotate right: 90 -> 180', await run(`__sc.S.fire.items[0].rot === 180`));
  await run(`document.querySelector('#fireInsp [data-fa="rotl"]').click()`); await run(`document.querySelector('#fireInsp [data-fa="rotl"]').click()`); await sleep(150);
  check('rotate left twice: 180 -> 0 (cleared)', await run(`!__sc.S.fire.items[0].rot`));
  await run(`document.querySelector('#fireInsp [data-fa="flipv"]').click()`); await sleep(150);
  check('flip V sets it', await run(`__sc.S.fire.items[0].flipV === true && __sc.S.fire.items[0].flipH === true`));
  await run(`(() => { const it = __sc.S.fire.items[0]; it.rot = 90; it.flipH = true; delete it.flipV; __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(500);
  const rw = new BrowserWindow({ show: false, width: 1200, height: 700 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const b = await rw.webContents.executeJavaScript(probe);
  check('remote: picture and icon drawn turned and mirrored', b.img && b.img !== 'none' && b.icon && b.icon !== 'none', b);
  check('remote: quarter-turned picture fills its box', b.fill, b);
  // a Stretch graphic over the whole screen frame is drawn by the remote as the page background: it must turn / mirror too
  // (without a frame the remote view is the elements plus a screen margin, so a graphic never covers it: see KNOWN_ISSUES)
  await run(`(() => { __sc.setFrameRatio('16:9'); const it = __sc.S.fire.items[0], f = __sc.S.fire.frame; it.x = f.x; it.y = f.y; it.w = f.w; it.h = f.h; it.fit = 'stretch'; it.rot = 0; it.flipH = true; delete it.flipV; __sc.renderFire(); })()`); await sleep(800);
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const bg = await rw.webContents.executeJavaScript(`(() => { const e = document.querySelector('#bgl'); return { on: document.body.classList.contains('hasbg'), t: getComputedStyle(e).transform }; })()`);
  check('remote: Stretch background graphic honours flip', bg.on && bg.t && bg.t !== 'none', bg);
  console.log(failed ? '\nFAILED' : '\nall flip-rot checks passed');
  app.exit(failed ? 1 : 0);
});
