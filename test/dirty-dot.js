'use strict';
// Headless test: orange unsaved dot at the top of the window, no project name in the menu bar
//   xvfb-run -a npx electron --no-sandbox test/dirty-dot.js --panel --sc-test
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
  const dot = () => run(`(() => { const d = document.querySelector('#projDirty'); const r = d.getBoundingClientRect(); return { shown: r.width > 0, bg: getComputedStyle(d).color, top: r.top, title: document.title }; })()`);
  const clean = await dot();
  check('no dot while saved', !clean.shown, clean);
  await run(`__sc.addFireItem('button')`); await sleep(300);
  const d = await dot();
  check('orange dot in the project bar when unsaved', d.shown && d.top < 110 && (([r, g, b]) => r > 230 && g > 80 && g < 180 && b < 60)(d.bg.match(/\d+/g).map(Number)), d);
  check('window title still has its dot', /^● /.test(d.title), d.title);
  check('project name not shown in the menu bar (it is in the project bar)', await run(`(() => { const t = document.querySelector('.menubar .doc-title'); return !t || getComputedStyle(t).display === 'none'; })()`));
  console.log(failed ? '\nFAILED' : '\nall dirty-dot checks passed');
  app.exit(failed ? 1 : 0);
});
