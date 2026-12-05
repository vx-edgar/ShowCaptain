'use strict';
// Surface page background: Lightness slider (-100 darker .. 100 lighter), live on the Surface and in the remote layout
//   xvfb-run -a npx electron --no-sandbox test/bg-shade.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tbs-')); app.setPath('userData', tmp);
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
  await run(`(() => { const sc = __sc; sc.setPage('fire'); sc.S.ui.fireEdit = true; const id = 'bgt'; sc.S.fire.media[id] = { n: 't.png', name: 't.png', w: 40, h: 30, mime: 'image/png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }; sc.S.fire.pages[0].bg = { media: id, fit: 'stretch', blur: 0 }; sc.deselectAll && sc.deselectAll(); sc.fireSel = null; sc.renderFire(); })()`); await sleep(500);
  const sl = await run(`(() => { const s = document.querySelector('#fireInsp [data-pgbg=shade]'); return s ? { min: s.min, max: s.max, v: s.value } : null; })()`);
  check('Page properties have a Lightness slider, -100 to 100, starting at 0', sl && sl.min === '-100' && sl.max === '100' && sl.v === '0', sl);
  const bgOf = () => run(`(() => { const e = document.querySelector('#fireScroll'); return getComputedStyle(e).backgroundImage; })()`);
  const b0 = await bgOf();
  check('0 = the picture only', /url/.test(b0) && !/gradient/.test(b0), b0.slice(0, 60));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-pgbg=shade]'); s.value = -60; s.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(200);
  const b1 = await bgOf();
  check('-60 puts a dark veil over the picture at once', /gradient/.test(b1) && /rgba?\(0, 0, 0/.test(b1) && /url/.test(b1), b1.slice(0, 80));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-pgbg=shade]'); s.value = 50; s.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(200);
  check('+50 puts a light veil', /rgba?\(255, 255, 255/.test(await bgOf()));
  check('the remote layout carries it', await run(`__sc.remoteLayoutPayload().layout.pages[0].bg.shade === 50`));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-pgbg=shade]'); s.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()`); await sleep(200);
  check('double-click resets to 0', await run(`__sc.S.fire.pages[0].bg.shade === 0`) && !/gradient/.test(await bgOf()));
  console.log(failed ? '\nFAILED' : '\nall bg-shade checks passed');
  app.exit(failed ? 1 : 0);
});
