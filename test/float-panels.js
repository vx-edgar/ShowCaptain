'use strict';
// Floating Elements / Properties panels: start below the add-element row, and are not see-through
//   xvfb-run -a npx electron --no-sandbox test/float-panels.js --panel --sc-test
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
  for (const w of [2000, 1300]) {
    win.setSize(w, 900); await sleep(900);
    const r = await run(`(() => { const hd = document.querySelector('.fire-dock > .dock-head').getBoundingClientRect(), l = document.querySelector('#fireList').closest('.fire-list').getBoundingClientRect(), i = document.querySelector('.fire-insp').getBoundingClientRect(), sc = document.querySelector('#fireScroll').getBoundingClientRect(), pg = document.querySelector('#firePages'), c = getComputedStyle(document.querySelector('.fire-list')); return { listBottom: Math.round(l.bottom), inspBottom: Math.round(i.bottom), scrollBottom: Math.round(sc.bottom), headBottom: Math.round(hd.bottom), listTop: Math.round(l.top), inspTop: Math.round(i.top), bg: c.backgroundColor, blur: c.backdropFilter }; })()`);
    check('panels start below the add row at ' + w, r.listTop >= r.headBottom && r.inspTop >= r.headBottom, r);
    check('panels end inside the Surface editing area (not over the page bar / zoom buttons) at ' + w, r.listBottom <= r.scrollBottom && r.inspBottom <= r.scrollBottom, r);
    const m = /\/\s*([\d.]+)\s*\)/.exec(r.bg) || /rgba\([^)]*,\s*([\d.]+)\)/.exec(r.bg), a = m ? Number(m[1]) : 1;
    check('panel background is mostly solid, with blur', a >= 0.85 && /blur/.test(r.blur), [a, r.blur]);
  }
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall float-panels checks passed');
  app.exit(failed ? 1 : 0);
});
