'use strict';
// Surface / TC Timeline / Schedule: the same project bar as TC Cue at the start of the toolbar (name, unsaved dot, ▾ menu, Save)
//   xvfb-run -a npx electron --no-sandbox test/proj-bar.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tpb-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const SH = process.env.SHOTDIR;
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 860); await sleep(300);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (n) => { if (SH) fs.writeFileSync(path.join(SH, n + '.png'), (await win.webContents.capturePage({ x: 0, y: 0, width: 1500, height: 120 })).toPNG()); };
  for (const [v, js] of [['surface', `__sc.setPage('fire')`], ['timeline', `__sc.setPage('main')`], ['schedule', `__sc.openSchedule()`]]) {
    await run(js); await sleep(400);
    const r = await run(`(() => { const p = document.querySelector('#projPick'), s = document.querySelector('#projSave'); const tb = document.querySelector('.toolbar-bar'); return { inBar: tb.contains(p) && tb.contains(s), shown: !!p.offsetWidth && !!s.offsetWidth, name: document.querySelector('#projPick #projName').textContent, first: tb.firstElementChild.className, titleName: !!document.querySelector('.menubar #projName, .menubar #projDirty') }; })()`);
    check(v + ': project bar (Project · name · ▾, Save) at the start of the toolbar', r.inBar && r.shown && r.first === 'tb-proj' && /Untitled/.test(r.name), r);
    check(v + ': the name and dot are no longer in the title bar', !r.titleName, r);
    await shot(v);
  }
  await run(`__sc.setPage('fire')`); await sleep(300);
  await run(`__sc.addFireItem('button')`); await sleep(400);
  check('unsaved changes show the orange dot', await run(`!document.querySelector('#projDirty').classList.contains('hidden') && !!document.querySelector('#projDirty').offsetWidth`));
  await run(`document.querySelector('#projPick').click()`); await sleep(200);
  const m = await run(`(() => { const m = document.querySelector('#projMenu'), r = m.getBoundingClientRect(), b = document.querySelector('#projPick').getBoundingClientRect(); return { open: !m.classList.contains('hidden'), dx: Math.round(r.left - b.left), dy: Math.round(r.top - b.bottom), items: m.querySelectorAll('[data-p]').length }; })()`);
  check('▾ opens the project menu right below the bar', m.open && Math.abs(m.dx) < 3 && m.dy >= 0 && m.dy < 12 && m.items >= 4, m);
  await shot('menu-open');
  await run(`document.body.click()`); await sleep(150);
  check('clicking elsewhere closes it', await run(`document.querySelector('#projMenu').classList.contains('hidden')`));
  await run(`document.querySelector('#projBtn').click()`); await sleep(150);
  const f = await run(`(() => { const m = document.querySelector('#projMenu'), r = m.getBoundingClientRect(), b = document.querySelector('#projBtn').getBoundingClientRect(); return { open: !m.classList.contains('hidden'), dx: Math.round(r.left - b.left), y: Math.round(r.top - b.bottom) }; })()`);
  check('File in the title bar still opens it under File', f.open && Math.abs(f.dx) < 3 && f.y >= 0 && f.y < 12, f);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall proj-bar checks passed');
  app.exit(failed ? 1 : 0);
});
