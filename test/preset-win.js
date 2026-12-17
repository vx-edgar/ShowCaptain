'use strict';
// Headless test: Insert preset opens a window in the middle; type to search; remembers place, open group and last preset
//   xvfb-run -a npx electron --no-sandbox test/preset-win.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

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
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) { errs.push(msg); console.log('CONSOLE', msg); } });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`(() => { __sc.addFireItem('button'); const b = __sc.S.fire.items[0]; __sc.S.ui.fireEdit = true; __sc.fireSel = b.id; __sc.renderFire(); })()`); await sleep(400);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`); await sleep(300);
  check('a window opens in the middle', await run(`(() => { const w = document.querySelector('.pwback .pwin'); const r = w.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 4 && Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 40; })()`));
  const cat = await run(`(() => { const n = [...document.querySelectorAll('.pwback .pcnav button')].map((b) => b.dataset.pcat); const vis = [...document.querySelectorAll('.pwback .pgrp')].filter((d) => getComputedStyle(d).display !== 'none').map((d) => d.dataset.cat); return { n, vis }; })()`);
  check('categories by hardware on the left', cat.n.includes('Media servers') && cat.n.includes('Lighting consoles') && cat.n.includes('Projectors'), cat.n);
  check('one category shown at a time', cat.vis.length > 0 && new Set(cat.vis).size === 1, cat.vis);
  check('the search box has the focus', await run(`document.activeElement === document.querySelector('.pwback [data-role=pfind]')`));
  await run(`document.querySelector('.pwback .pwin h2').focus && document.querySelector('.pwback .pwin').setAttribute('tabindex', '-1'); document.querySelector('.pwback .pwin').focus()`);
  for (const k of ['p', 'i', 'x']) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); win.webContents.sendInputEvent({ type: 'char', keyCode: k }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); await sleep(40); }
  await sleep(200);
  check('typing without clicking the search filters the list', (await run(`document.querySelector('.pwback [data-role=pfind]').value`)) === 'pix', await run(`document.querySelector('.pwback [data-role=pfind]').value`));
  const name = await run(`(() => { const b = [...document.querySelectorAll('.pwback .pitem')].find((x) => !x.classList.contains('hidden') && !x.closest('.pgrp.hidden')); const n = b.textContent; b.click(); return n; })()`); await sleep(300);
  check('clicking a preset adds it and closes the window', !(await run(`!!document.querySelector('.pwback')`)) && (await run(`__sc.S.fire.items[0].actions.length`)) > 0, name);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`); await sleep(300);
  const st = await run(`(() => { const l = document.querySelector('.pwback .pitem.last'); const list = document.querySelector('.pwback .ppick-list').getBoundingClientRect(); const r = l && l.getBoundingClientRect(); return { search: document.querySelector('.pwback [data-role=pfind]').value, last: l && l.textContent, open: l && l.closest('.pgrp').open, seen: !!r && r.top >= list.top - 1 && r.bottom <= list.bottom + 1 }; })()`);
  check('reopened: search is empty', st.search === '', st);
  check('reopened: last preset is highlighted, its group open and in view', st.last === name && st.open && st.seen, st);
  // drag by the title bar, close, reopen: same place
  const h = await run(`(() => { const r = document.querySelector('.pwback .devwin-head').getBoundingClientRect(); return { x: Math.round(r.left + 60), y: Math.round(r.top + 15) }; })()`);
  win.webContents.sendInputEvent({ type: 'mouseDown', x: h.x, y: h.y, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 5; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: h.x - i * 20, y: h.y - i * 10, button: 'left' }); await sleep(30); }
  win.webContents.sendInputEvent({ type: 'mouseUp', x: h.x - 100, y: h.y - 50, button: 'left', clickCount: 1 }); await sleep(100);
  const p1 = await run(`(() => { const r = document.querySelector('.pwback .pwin').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })()`);
  await run(`document.querySelector('.pwback [data-pw=close]').click()`); await sleep(100);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`); await sleep(300);
  const p2 = await run(`(() => { const r = document.querySelector('.pwback .pwin').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })()`);
  check('the window can be moved and reopens where it was left', p1[0] === p2[0] && p1[1] === p2[1] && p1[0] < h.x - 60, { p1, p2 });
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall preset-win checks passed');
  app.exit(failed ? 1 : 0);
});
