'use strict';
// Headless test: transparency slider on buttons, knobs and faders (snaps to 0 25 50 75 100)
//   xvfb-run -a npx electron --no-sandbox test/transparency.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; ['button', 'knob', 'slider', 'text'].forEach((k) => sc.addFireItem(k)); sc.S.fire.items.forEach((it, i) => { it.x = i * 4; it.y = 0; }); sc.renderFire(); })()`);
  const ids = await run(`__sc.S.fire.items.map((i) => i.id)`);
  check('old items default to solid (0)', await run(`__sc.S.fire.items.slice(0, 3).every((i) => i.trans === 0)`));
  check('text has no transparency setting', await run(`__sc.S.fire.items[3].trans === undefined`));
  const sel = (id) => run(`(() => { const el = document.querySelector('#fireGrid .fitem[data-id="${id}"]'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sel(ids[0]); await sleep(200);
  check('inspector shows the slider with 5 steps', await run(`(() => { const r = document.querySelector('#fireInsp [data-ff="trans"]'); return !!r && r.step === '25' && r.max === '100'; })()`));
  await run(`(() => { const r = document.querySelector('#fireInsp [data-ff="trans"]'); r.value = '60'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  const v = await run(`({ t: __sc.S.fire.items[0].trans, css: getComputedStyle(document.querySelector('#fireGrid .fitem[data-id="${ids[0]}"]'), '::before').opacity, lbl: document.querySelector('#fireInsp [data-ff="trans"]').nextElementSibling.textContent })`);
  check('value snaps to 50 and is shown', v.t === 50 && v.lbl === '50%', v);
  check('the box is drawn half see-through', Math.abs(parseFloat(v.css) - 0.5) < 0.02, v.css);
  const pl = await run(`__sc.remoteLayoutPayload().layout.items.map((i) => i.trans)`);
  check('remote layout carries the value', pl[0] === 50, pl);
  // multi-select
  await run(`(() => { const sc = __sc; sc.S.fire.items.slice(0, 3).forEach((it) => it.trans = 0); })()`);
  await sel(ids[0]);
  await run(`document.querySelectorAll('#fireGrid .fitem')[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: true, clientX: 1, clientY: 1 }))`);
  await run(`document.querySelectorAll('#fireGrid .fitem')[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: true, clientX: 1, clientY: 1 }))`);
  await sleep(250);
  check('multi-select offers Transparency', await run(`!!document.querySelector('#fireInsp [data-mm="trans"]')`));
  await run(`(() => { const i = document.querySelector('#fireInsp [data-mm="trans"]'); i.value = '80'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(250);
  check('applied to all three, snapped to 75', await run(`__sc.S.fire.items.slice(0, 3).every((i) => i.trans === 75)`), await run(`__sc.S.fire.items.slice(0, 3).map((i) => i.trans)`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall transparency checks passed');
  app.exit(failed ? 1 : 0);
});
