'use strict';
// Surface Edit resize: Shift keeps the aspect ratio, Alt resizes from the centre, Shift + Alt does both
//   xvfb-run -a npx electron --no-sandbox test/resize-mods.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.page = 'fire'; sc.S.ui.fireEdit = true; sc.setPage('fire'); sc.addFireItem('button'); const it = sc.S.fire.items[0]; it.x = 54; it.y = 54; it.w = 4; it.h = 2; sc.renderFire(); })()`); await sleep(500);
  const box = () => run(`(() => { const i = __sc.S.fire.items[0]; return { x: i.x, y: i.y, w: i.w, h: i.h }; })()`);
  const resize = async (mods, dxCells, dyCells) => {
    await run(`(() => { const i = __sc.S.fire.items[0]; i.x = 54; i.y = 54; i.w = 4; i.h = 2; __sc.renderFire(); })()`); await sleep(250);
    const r = await run(`(() => { const b = document.querySelector('.fitem .rz').getBoundingClientRect(), cell = parseFloat(document.querySelector('#fireGrid').style.getPropertyValue('--fcell')); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), cell }; })()`);
    wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y }); wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(r.x + dxCells * r.cell * i / 6), y: Math.round(r.y + dyCells * r.cell * i / 6), modifiers: ['leftButtonDown'].concat(mods) }); await sleep(30); }
    wc.sendInputEvent({ type: 'mouseUp', x: Math.round(r.x + dxCells * r.cell), y: Math.round(r.y + dyCells * r.cell), button: 'left', clickCount: 1 }); await sleep(250);
    return box();
  };
  const plain = await resize([], 4, 1);
  check('plain: width and height follow the mouse, position stays', plain.w === 8 && plain.h === 3 && plain.x === 54 && plain.y === 54, plain);
  const sh = await resize(['shift'], 4, 0);
  check('Shift: keeps the aspect ratio (2:1)', sh.w === 8 && sh.h === 4 && sh.x === 54 && sh.y === 54, sh);
  const al = await resize(['alt'], 2, 1);
  check('Alt: grows from the centre (both sides)', al.w === 8 && al.h === 4 && al.x === 52 && al.y === 53, al);
  const both = await resize(['shift', 'alt'], 2, 0);
  check('Shift + Alt: aspect kept and centred', both.w === 8 && both.h === 4 && both.x === 52 && both.y === 53, both);
  const sc2 = await resize(['shift', 'control'], 2, 0);
  check('Shift + Ctrl does the same', sc2.w === 8 && sc2.h === 4 && sc2.x === 52, sc2);
  console.log(failed ? '\nFAILED' : '\nall resize-mods checks passed');
  app.exit(failed ? 1 : 0);
});
