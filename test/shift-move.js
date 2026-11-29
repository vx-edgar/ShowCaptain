'use strict';
// Surface Edit: hold Shift while moving an element and it moves only across or only up / down
//   xvfb-run -a npx electron --no-sandbox test/shift-move.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tsm-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.setPage && sc.setPage('fire'); sc.S.ui.fireEdit = true; sc.addFireItem('button'); sc.renderFire(); })()`);
  await sleep(400);
  const drag = (ddx, ddy, shift) => run(`(() => { try { const sc = __sc, it = sc.fireItem(sc.fireSel), el = document.querySelector('.fitem.sel') || [...document.querySelectorAll('.fitem')].pop();
    const x0 = it.x, y0 = it.y, r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: cx, clientY: cy, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx + ${ddx}, clientY: cy + ${ddy}, shiftKey: ${shift}, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx + ${ddx}, clientY: cy + ${ddy}, pointerId: 1 }));
    const n = sc.fireItem(sc.fireSel); return { dx: n.x - x0, dy: n.y - y0 }; } catch (e) { return { err: e.message, sel: __sc.fireSel, n: document.querySelectorAll('.fitem').length }; } })()`);
  const a = await drag(200, 60, true); await sleep(150);
  check('Shift + mostly across: moves only across', a.dx > 0 && a.dy === 0, a);
  const b = await drag(50, 220, true); await sleep(150);
  check('Shift + mostly down: moves only down', b.dx === 0 && b.dy > 0, b);
  const c = await drag(120, 120, false); await sleep(150);
  check('without Shift: moves freely', c.dx > 0 && c.dy > 0, c);
  console.log(failed ? '\nFAILED' : '\nall shift-move checks passed');
  app.exit(failed ? 1 : 0);
});
