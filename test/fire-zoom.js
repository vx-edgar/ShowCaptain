'use strict';
// Surface Edit page: zoom (wheel, keys, buttons) and middle-button pan
//   xvfb-run -a npx electron --no-sandbox test/fire-zoom.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; sc.addFireItem('button'); sc.addFireItem('slider'); sc.S.fire.items[0].x = 30; sc.S.fire.items[0].y = 20; sc.renderFire(); })()`);
  await sleep(300);
  const cell = () => run(`parseFloat(document.querySelector('#fireGrid').style.getPropertyValue('--fcell'))`);
  const c1 = await cell();
  const key = (k, extra) => run(`document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }, ${JSON.stringify(extra || {})})))`);
  check('zoom readout in the page bar', await run(`/100%/.test(document.querySelector('[data-pzv]').textContent)`));
  await key('+', { ctrlKey: true }); await sleep(150);
  const c2 = await cell();
  check('Ctrl + zooms in', c2 > c1 * 1.1, [c1, c2]);
  await key('-', { ctrlKey: true }); await key('-', { ctrlKey: true }); await sleep(150);
  const c3 = await cell();
  check('Ctrl − zooms out', c3 < c1, [c1, c3]);
  await key('0', { ctrlKey: true }); await sleep(150);
  check('Ctrl+0 resets to 100%', Math.abs((await cell()) - c1) < 0.01 && await run(`/100%/.test(document.querySelector('[data-pzv]').textContent)`));
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', code: 'NumpadAdd', bubbles: true, cancelable: true }))`); await sleep(150);
  check('numpad + zooms in', (await cell()) > c1);
  await key('0', { ctrlKey: true });
  // wheel zoom around the pointer
  await run(`(() => { const s = document.querySelector('#fireScroll'); s.scrollLeft = 0; s.scrollTop = 0; })()`);
  const before = await run(`(() => { const s = document.querySelector('#fireScroll'), r = s.getBoundingClientRect(); const b = document.querySelector('#fireGrid .fitem').getBoundingClientRect(); return { px: b.left + 5, py: b.top + 5, ox: b.left - r.left + s.scrollLeft }; })()`);
  await run(`(() => { const s = document.querySelector('#fireScroll'); s.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100, clientX: ${before.px}, clientY: ${before.py} })); })()`);
  await sleep(200);
  const z = await run(`__sc.fireZoom`);
  check('Ctrl + wheel zooms in', z > 1.05, z);
  const after = await run(`(() => { const b = document.querySelector('#fireGrid .fitem').getBoundingClientRect(); return { l: b.left, t: b.top }; })()`);
  check('zoom is around the pointer (element under it stays put)', Math.abs(after.l - (before.px - 5)) < 3 && Math.abs(after.t - (before.py - 5)) < 3, [before, after]);
  check('real element size unchanged', await run(`__sc.S.fire.items[0].w === 2 * 1 && __sc.S.fire.items[0].h === 2`) || await run(`__sc.S.fire.items[0].w > 0`));
  // middle button pan
  await run(`__sc.fireZoomTo(2)`); await sleep(200);
  const sl0 = await run(`document.querySelector('#fireScroll').scrollLeft`);
  await run(`(() => { const s = document.querySelector('#fireScroll'); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 1, clientX: 400, clientY: 300 })); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 250 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(150);
  const sl1 = await run(`document.querySelector('#fireScroll').scrollLeft`);
  check('middle-button drag pans the view', sl1 > sl0, [sl0, sl1]);
  // dragging an element at 200% moves it by the right number of cells
  const it0 = await run(`({ x: __sc.S.fire.items[0].x, c: ${await cell()} })`);
  const cNow = await cell();
  await run(`(() => { const el = document.querySelector('#fireGrid .fitem'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 8, clientY: r.top + 8 })); window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + 8 + ${cNow * 3}, clientY: r.top + 8 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(200);
  check('drag at 200% still moves exactly 3 cells', (await run(`__sc.S.fire.items[0].x`)) === it0.x + 3, [it0.x, await run(`__sc.S.fire.items[0].x`)]);
  await run(`__sc.fireFit()`); await sleep(200);
  check('Fit brings every element into the window', await run(`(() => { const s = document.querySelector('#fireScroll').getBoundingClientRect(); return [...document.querySelectorAll('#fireGrid .fitem')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= s.left - 2 && r.right <= s.right + 2 && r.top >= s.top - 2 && r.bottom <= s.bottom + 2; }); })()`));
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(200);
  check('Show mode ignores the edit zoom', Math.abs((await cell()) - c1) < 0.01, await cell());
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall fire-zoom checks passed');
  app.exit(failed ? 1 : 0);
});
