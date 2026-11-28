'use strict';
// Icon on a button/macro is 60% of the element height
//   xvfb-run -a npx electron --no-sandbox test/icon-size.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', fire: { org: 2, items: [
  { id: 'b1', kind: 'button', label: 'Go', icon: 'play', color: '#3b8eea', x: 54, y: 56, w: 5, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false },
  { id: 'b3', kind: 'button', label: 'Out', lpos: 'bottom', color: '#3b8eea', x: 70, y: 56, w: 5, h: 4, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false },
  { id: 'b2', kind: 'button', label: '', icon: 'play', color: '#3b8eea', x: 60, y: 56, w: 5, h: 6, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false }] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); await sleep(500);
  const r = await win.webContents.executeJavaScript(`[...document.querySelectorAll('.fbtn')].map((b) => { const i = b.querySelector('.ficon'); const l = b.querySelector('.flabel'); return i ? { r: i.getBoundingClientRect().height / b.getBoundingClientRect().height, f: l ? parseFloat(getComputedStyle(l).fontSize) / b.getBoundingClientRect().height : 0.15 } : null; })`);
  r.splice(1, 1);
  check('found 2 buttons with icons', r.length >= 2 && r.every(Boolean), r);
  check('icon is 60% of button height', r.every((x) => x && Math.abs(x.r - 0.6) < 0.03), r);
  check('label text is 15% of button height', r.every((x) => x && Math.abs(x.f - 0.15) < 0.01), r);
  const o = await win.webContents.executeJavaScript(`(() => { const b = document.querySelector('.fbtn.lbl-bot'); if (!b) return null; const r = b.getBoundingClientRect(), l = b.querySelector('.flabel').getBoundingClientRect(); return { gap: l.top - r.bottom, h: r.height }; })()`);
  check('label below the button sits outside it', !!o && o.gap >= 0 && o.gap < o.h * 0.2, o);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  app.exit(failed ? 1 : 0);
});
