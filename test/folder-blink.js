'use strict';
// A REAL mouse click on a Surface element inside a closed folder makes that folder row pulse (and keep pulsing through re-draws)
//   xvfb-run -a npx electron --no-sandbox test/folder-blink.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc, S = sc.S; S.ui.fireEdit = true; for (let i = 0; i < 4; i++) sc.addFireItem('button'); const it = S.fire.items; it.forEach((x, i) => { x.label = 'B' + i; x.x = 54 + i * 3; x.y = 58; });
    S.fire.folders = [{ id: 'f1', page: sc.curPage(), name: 'Group', open: false }, { id: 'f2', page: sc.curPage(), name: 'Other', open: false }]; it[1].folder = 'f1'; it[2].folder = 'f1'; it[3].folder = 'f2'; sc.renderFire(); })()`);
  await sleep(400);
  const ids = await run(`__sc.S.fire.items.map((i) => i.id)`);
  const centre = (id) => run(`(() => { const r = document.querySelector('#fireGrid .fitem[data-id="${id}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  const click = async (id) => { const p = await centre(id); const wc = win.webContents; wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y }); wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await sleep(40); wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 }); };
  const pulsing = (fid) => run(`(() => { const f = document.querySelector('#fireList .ffold[data-fid="${fid}"]'); return !!f && f.classList.contains('flash') && getComputedStyle(f).animationName === 'fflash'; })()`);
  await run(`window.RD = 0; new MutationObserver(() => { window.RD++; }).observe(document.querySelector('#fireList'), { childList: true })`);
  await click(ids[1]); await sleep(250);
  check('real click on an element in a closed folder: the folder pulses', await pulsing('f1'));
  await run(`__sc.renderFire()`); await sleep(100);
  check('still pulsing after the list is drawn again', await pulsing('f1'));
  await click(ids[0]); await sleep(250);
  await click(ids[3]); await sleep(250);
  check('another closed folder pulses too', await pulsing('f2'));
  await click(ids[0]); await sleep(250);
  await click(ids[1]); await sleep(250);
  check('selecting the same element again later pulses again', await pulsing('f1'));
  console.log(failed ? '\nFAILED' : '\nall folder-blink checks passed');
  app.exit(failed ? 1 : 0);
});
