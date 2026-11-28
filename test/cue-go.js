'use strict';
// TC Cue: GO selected cue is the same size as Pause / Stop; GO bold, SELECTED CUE in capitals and a little smaller
//   xvfb-run -a npx electron --no-sandbox test/cue-go.js --cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); await sleep(400);
  const run = (js) => win.webContents.executeJavaScript(js);
  for (const th of ['', 'win11']) {
    if (th) { await run(`document.documentElement.dataset.ui = ${JSON.stringify(th)}`); await sleep(200); }
    const m = await run(`(() => { const q = (s) => document.querySelector(location.pathname.includes('renderer-basic') ? s : s.replace('#btnGo small', '#btnGo small')); const f = (s) => { const e = document.querySelector(s), c = getComputedStyle(e), r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), fs: c.fontSize, fw: c.fontWeight }; };
      const sm = getComputedStyle(document.querySelector('#btnGo small'));
      return { go: f('#btnGo'), pause: f('#btnPause'), stop: f('#btnStop'), small: { fs: sm.fontSize, tt: sm.textTransform } }; })()`);
    check(`${th || 'default'}: GO same height and text size as Pause / Stop`, m.go.h === m.pause.h && m.go.fs === m.pause.fs, m);
    check(`${th || 'default'}: GO not much wider than its text needs`, m.go.w < m.pause.w * 1.9, m);
    check(`${th || 'default'}: GO bold`, Number(m.go.fw) >= 700, m.go);
    check(`${th || 'default'}: SELECTED CUE in capitals and smaller`, m.small.tt === 'uppercase' && parseFloat(m.small.fs) < parseFloat(m.go.fs), m.small);
  }
  if (process.env.SHOT) { const r = await run(`(() => { const r = document.querySelector('.transport').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) - 6, width: Math.round(r.width), height: Math.round(r.height) + 12 }; })()`); fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage(r)).toPNG()); }
  console.log(failed ? '\nFAILED' : '\nall cue-go checks passed');
  app.exit(failed ? 1 : 0);
});
