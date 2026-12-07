'use strict';
// Two-way fader: Fader type "Two way" makes the range -X..+X with 0 in the middle, the fill grows from the centre, the remote gets it too
//   xvfb-run -a npx electron --no-sandbox test/fader-bipolar.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.show(); win.setSize(1400, 900);
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.addFireItem('slider'); const it = __sc.S.fire.items[__sc.S.fire.items.length - 1]; it.max = 10; __sc.fireSel = it.id; __sc.renderFire(); })()`); await sleep(300);
  await run(`(() => { const s = document.querySelector('[data-ff="bipolar"]'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  const it = () => run(`(() => { const i = __sc.S.fire.items[__sc.S.fire.items.length - 1]; return { min: i.min, max: i.max, def: i.def, value: i.value, bipolar: i.bipolar }; })()`);
  let v = await it();
  check('Two way: range is -10 to +10, rests at 0', v.bipolar === true && v.min === -10 && v.max === 10 && v.def === 0 && v.value === 0, v);
  check('Range ± field replaces Minimum / Maximum', await run(`!!document.querySelector('[data-ff="range"]') && !document.querySelector('[data-ff="min"]')`));
  await run(`(() => { const r = document.querySelector('[data-ff="range"]'); r.value = '50'; r.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  v = await it(); check('Range ± 50 sets -50..+50', v.min === -50 && v.max === 50, v);
  const fill = () => run(`(() => { const f = document.querySelector('.fslider.bip .ffill'); return f && f.style.cssText; })()`);
  check('at 0 the fill is empty and starts in the middle', /left: 50%; width: 0%/.test(await fill()), await fill());
  await run(`(() => { const i = __sc.S.fire.items[__sc.S.fire.items.length - 1]; i.value = -25; __sc.renderFire(); })()`); await sleep(200);
  check('-25 fills from 25% to the middle', /left: 25%; width: 25%/.test(await fill()), await fill());
  check('a centre mark shows 0', await run(`!!document.querySelector('.fslider.bip .fzero')`));
  const lay = await run(`JSON.stringify(__sc.remoteLayoutPayload())`);
  check('the remote gets bipolar', /"bipolar":true/.test(lay));
  // saved and loaded back (normalise keeps it two-way and symmetric)
  await run(`(() => { const s = document.querySelector('[data-ff="bipolar"]'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  v = await it(); check('One way again: 0 to 50', !v.bipolar && v.min === 0 && v.max === 50, v);
  console.log(failed ? 'FAILED' : 'PASS fader-bipolar'); app.exit(failed ? 1 : 0);
});
