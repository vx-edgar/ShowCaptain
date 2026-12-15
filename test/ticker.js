'use strict';
// Headless test: a long name scrolls like a ticker, a short name stays still
//   xvfb-run -a npx electron --no-sandbox test/ticker.js --panel --sc-test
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
  await run(`(() => { const sc = __sc; sc.addFireItem('slider'); sc.addFireItem('slider'); const [a, b] = sc.S.fire.items; a.label = 'WATCHOUT variable with a very very long name indeed'; b.label = 'Short'; a.w = 4; b.w = 4; b.y = 3; sc.renderFire(); })()`);
  await sleep(500);
  const r = await run(`(() => { const l = [...document.querySelectorAll('#fireGrid .fslider .flabel')]; return l.map((e) => ({ tk: e.classList.contains('tk'), anim: !!(e.querySelector('.tk-in') && getComputedStyle(e.querySelector('.tk-in')).animationName.indexOf('sctk') === 0) })); })()`);
  check('long slider name scrolls', r[0] && r[0].tk && r[0].anim, r);
  check('short name stays still', r[1] && !r[1].tk, r);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall ticker checks passed');
  app.exit(failed ? 1 : 0);
});
