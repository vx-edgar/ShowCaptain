'use strict';
// Step picker: starts on "Choose command…" (no WATCHOUT default), and keeps the picked command when the button turns Toggle
//   xvfb-run -a npx electron --no-sandbox test/step-picker.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsp-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.S.ui.fireROff = 0; __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await sleep(500);
  const pick = () => run(`(() => { const p = document.querySelector('#fireInsp [data-role=addType]'); return p ? { v: p.value, t: p.options[p.selectedIndex].textContent } : null; })()`);
  const p0 = await pick();
  check('picker starts on "Choose command…"', p0 && p0.v === '' && /Choose command/.test(p0.t), p0);
  await run(`document.querySelector('#fireInsp [data-ma=addstep]').click()`); await sleep(200);
  check('Add step with nothing chosen adds nothing', await run(`__sc.S.fire.items.find((i) => i.kind === 'button').actions.length === 0`));
  await run(`(() => { const p = document.querySelector('#fireInsp [data-role=addType]'); p.value = 'pjlink'; p.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(100);
  const tg = await run(`(() => { const b = [...document.querySelectorAll('#fireInsp button, #fireInsp [data-f=mode] option')].find((x) => /^\\s*Toggle\\s*$/.test(x.textContent)); if (b && b.tagName === 'BUTTON') { b.click(); return 'btn'; } const it = __sc.S.fire.items.find((i) => i.kind === 'button'); it.mode = 'toggle'; __sc.renderFire(); return 'set'; })()`); await sleep(400);
  const p1 = await pick();
  check('after switching to Toggle the picker still shows the picked command', p1 && p1.v === 'pjlink', { p1, tg });
  await run(`document.querySelector('#fireInsp [data-ma=addstep]').click()`); await sleep(200);
  check('Add step adds that command', await run(`__sc.S.fire.items.find((i) => i.kind === 'button').actions.map((a) => a.type).join() === 'pjlink'`));
  console.log(failed ? '\nFAILED' : '\nall step-picker checks passed');
  app.exit(failed ? 1 : 0);
});
