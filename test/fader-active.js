'use strict';
// A fader in use: only a very faint border, no ring or glow
//   xvfb-run -a npx electron --no-sandbox test/fader-active.js --panel --sc-test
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
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.addFireItem('slider'); __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`);
  await sleep(300);
  const read = () => run(`(() => { const cs = getComputedStyle(document.querySelector('#fireGrid .fslider'), '::before'); return { bc: cs.borderTopColor, sh: cs.boxShadow }; })()`);
  const idle = await read();
  await run(`document.querySelector('#fireGrid .fslider').classList.add('active')`); await sleep(300);
  const act = await read();
  const num = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const dist = (a, b) => Math.hypot(...num(a).map((v, i) => v - num(b)[i]));
  check('no ring or glow while in use', act.sh === 'none', act);
  check('border barely changes while in use', dist(idle.bc, act.bc) < 40, [idle.bc, act.bc, dist(idle.bc, act.bc)]);
  console.log(failed ? '\nFAILED' : '\nall fader-active checks passed');
  app.exit(failed ? 1 : 0);
});
