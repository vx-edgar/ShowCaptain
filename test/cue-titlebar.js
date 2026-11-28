'use strict';
// TC Cue: the title bar has only the name, the mode tabs and AOT; the rest is in the toolbar row below
//   xvfb-run -a npx electron --no-sandbox test/cue-titlebar.js --cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.env.SC_TBO = '1';
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); await sleep(400);
  const run = (js) => win.webContents.executeJavaScript(js);
  const t = await run(`(() => { const h = document.querySelector('header.topbar'); return { kids: [...h.children].map((c) => c.className || c.tagName), proj: !!h.querySelector('#projBtn'), mini: !!h.querySelector('#miniBtn'), rate: !!h.querySelector('#rate'), aot: !!h.querySelector('#aotBtn'), below: !!document.querySelector('.toolbar2 #projBtn') && !!document.querySelector('.toolbar2 #miniBtn') && !!document.querySelector('.topbar #statePill'), right: Math.round(h.getBoundingClientRect().right - h.querySelector('#aotBtn').getBoundingClientRect().right) }; })()`);
  check('title bar: name, mode tabs and AOT only', !t.proj && !t.mini && !t.rate && t.aot, t);
  check('Project, Save, View, Mini window, Theme, Frame rate are in the row below (STOPPED stays up, like the Surface)', t.below, t);
  check('AOT sits just left of the window buttons', t.right >= 140 && t.right < 200, t);
  await run(`document.querySelector('#aotBtn').click()`); await sleep(300);
  check('AOT keeps the window on top', win.isAlwaysOnTop() && await run(`document.querySelector('#aotBtn').classList.contains('on')`));
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage({ x: 0, y: 0, width: 1500, height: 160 })).toPNG());
  await run(`document.querySelector('#projBtn').click()`); await sleep(200);
  check('the Project menu still opens', await run(`!document.querySelector('#projMenu').classList.contains('hidden')`));
  console.log(failed ? '\nFAILED' : '\nall cue-titlebar checks passed');
  app.exit(failed ? 1 : 0);
});
