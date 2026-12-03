'use strict';
//   xvfb-run -a npx electron --no-sandbox test/bug-btn.js --panel|--cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tbb-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 860); await sleep(300);
  const run = (js) => win.webContents.executeJavaScript(js);
  const r = await run(`(() => { const b = document.querySelector('#bugBtn'), q = document.querySelector('#helpBtn'), s = document.querySelector('.statusbar').getBoundingClientRect(); if (!b || !q) return null; const rb = b.getBoundingClientRect(), rq = q.getBoundingClientRect(); return { text: b.textContent, gap: Math.round(rq.left - rb.right), rightGap: Math.round(s.right - rq.right), inBar: rb.top >= s.top && rb.bottom <= s.bottom }; })()`);
  check('Report a bug sits in the status bar just left of ?', r && r.text === 'Report a bug' && r.gap >= 0 && r.gap < 20 && r.inBar, r);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage({ x: 700, y: 820, width: 800, height: 40 })).toPNG());
  console.log(failed ? '\nFAILED' : '\nall bug-btn checks passed');
  app.exit(failed ? 1 : 0);
});
