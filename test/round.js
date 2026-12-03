'use strict';
// Roundness in Edit > Defaults: slider + number field, 0 = square; the Surface and the remote layout follow
//   xvfb-run -a npx electron --no-sandbox test/round.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trd-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.addFireItem('button'); __sc.renderFire(); __sc.openDefaults && 0; })()`);
  await sleep(400);
  const rad = () => run(`getComputedStyle(document.querySelector('.fitem'), '::before').borderTopLeftRadius`);
  const r0 = parseFloat(await rad());
  check('default look is rounded', r0 > 0, r0);
  await run(`__sc.openDefaults()`); await sleep(200);
  const ui = await run(`(() => { const s = document.querySelector('.dflback [data-d=round]'), n = document.querySelector('.dflback [data-dr]'); return { slider: !!s, num: !!n, v: s && s.value, nv: n && n.value }; })()`);
  check('Defaults has a Roundness slider and a number field', ui.slider && ui.num && ui.v === '20' && ui.nv === '20', ui);
  await run(`(() => { const s = document.querySelector('.dflback [data-d=round]'); s.value = 0; s.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(200);
  check('0 = square 90° corners on the Surface at once, number field follows', parseFloat(await rad()) === 0 && await run(`document.querySelector('.dflback [data-dr]').value === '0'`));
  check('the remote layout carries it', await run(`__sc.remoteLayoutPayload().layout.round === 0`));
  await run(`(() => { const n = document.querySelector('.dflback [data-dr]'); n.value = 100; n.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(200);
  const full = parseFloat(await rad()), box = await run(`(() => { const r = document.querySelector('.fitem').getBoundingClientRect(); return Math.min(r.width, r.height) - 8; })()`);
  check('100 = fully round ends (half the shorter side), slider follows', Math.abs(full - box / 2) < 1 && await run(`document.querySelector('.dflback [data-d=round]').value === '100'`), { full, box });
  check('saved in the defaults', await run(`__sc.S.defaults.round === 100`));
  console.log(failed ? '\nFAILED' : '\ndone');
  app.exit(failed ? 1 : 0);
});
