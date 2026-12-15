'use strict';
// Graphic "Background": drawn behind, clicks and the drag-box go through it in Edit mode; still selectable from the Elements list; same order on the remote.
//   xvfb-run -a npx electron --no-sandbox test/bg-graphic.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18798;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const base = (id, kind, x, y, w, h, extra) => Object.assign({ id, kind, label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1' }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { org: 2, media: { m1: { name: 'a.png', type: 'image/png', w: 40, h: 20, data: PNG } }, items: [
    base('btn1', 'button', 58, 58, 3, 2, { actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false }),
    base('bgimg', 'image', 52, 54, 16, 12, { media: 'm1', fit: 'stretch', opacity: 100, bg: true })] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`); await sleep(500);
  check('Background graphic is drawn first (behind) and ignores the mouse in Edit mode', await run(`(() => { const els = [...document.querySelectorAll('#fireGrid .fitem')]; const bg = document.querySelector('#fireGrid .fimg.fbgel'); return !!bg && els[0] === bg && getComputedStyle(bg).pointerEvents === 'none'; })()`));
  const g = await run(`(() => { const r = document.querySelector('#fireScroll').getBoundingClientRect(); const b = document.querySelector('#fireGrid .fbtn').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), bl: Math.round(b.left), bt: Math.round(b.top), br: Math.round(b.right), bb: Math.round(b.bottom) }; })()`);
  const mouse = async (steps) => { for (const s of steps) { wc.sendInputEvent(s); await sleep(25); } };
  // drag box starting on the picture selects the button on top
  const a = { x: g.bl - 20, y: g.bt - 20 }, b = { x: g.br + 20, y: g.bb + 20 };
  await mouse([{ type: 'mouseMove', x: a.x, y: a.y }, { type: 'mouseDown', x: a.x, y: a.y, button: 'left', clickCount: 1 }, { type: 'mouseMove', x: (a.x + b.x) / 2 | 0, y: (a.y + b.y) / 2 | 0 }, { type: 'mouseMove', x: b.x, y: b.y }, { type: 'mouseUp', x: b.x, y: b.y, button: 'left', clickCount: 1 }]); await sleep(300);
  check('a drag box that starts on the picture selects the button on top (not the picture)', await run(`[...__sc.fireMulti].length === 1 && __sc.fireMulti.has('btn1')`), await run(`[...__sc.fireMulti]`));
  // the Elements list still selects the picture and the Background tick shows
  await run(`document.querySelector('#fireList .frow[data-id="bgimg"]').click()`); await sleep(300);
  check('the Elements list still selects the Background graphic and shows the tick', await run(`__sc.fireSel === 'bgimg' && !!document.querySelector('#fireInsp [data-ff="bg"]:checked')`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="bg"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  check('unticking makes it a normal graphic again (catches clicks)', await run(`getComputedStyle(document.querySelector('#fireGrid .fimg')).pointerEvents !== 'none' && __sc.fireItem('bgimg').bg === false`));
  await run(`(() => { __sc.fireItem('bgimg').bg = true; __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(800);
  const rw = new BrowserWindow({ show: false, width: 1200, height: 700 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  check('remote: the Background graphic is drawn before the button', await rw.webContents.executeJavaScript(`(() => { const e = [...document.querySelectorAll('#grid .fitem')]; return e.length > 0 && e[0].classList.contains('fimg'); })()`) || await rw.webContents.executeJavaScript(`document.body.classList.contains('hasbg')`));
  console.log(failed ? '\nFAILED' : '\nall bg-graphic checks passed');
  app.exit(failed ? 1 : 0);
});
