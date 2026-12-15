'use strict';
// MX Master 4 haptics in the app: which moments ask main for a tap (the plugin connection itself is test/mx-haptic.js)
//   xvfb-run -a npx electron --no-sandbox test/mx-haptic-e2e.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18811;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' }, ui: { page: 'fire', fireEdit: true },
  fire: { org: 2, items: [
    { id: 'b1', kind: 'button', label: 'B', color: '#3b8eea', x: 54, y: 56, w: 4, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false },
    { id: 'b2', kind: 'button', label: 'C', color: '#3b8eea', x: 60, y: 56, w: 4, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false },
    { id: 's1', kind: 'slider', label: 'S', color: '#3b8eea', x: 54, y: 62, w: 12, h: 3, enabled: true, hidden: false, page: 'p1', actions: [], min: 0, max: 100, value: 0, type: 'i' }] } }));
require('../main.js');
const taps = [];
ipcMain.on('mxh:tap', (_e, k) => taps.push(String(k)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const clear = () => { taps.length = 0; };
app.whenReady().then(async () => {
  await sleep(3500);
  const main = BrowserWindow.getAllWindows().find((w) => /renderer[\\/]index\.html/.test(w.webContents.getURL()) && !/engine=1/.test(w.webContents.getURL()));
  if (!main) { console.log('FAIL  no main window'); app.exit(1); return; }
  const wc = main.webContents, run = (js) => wc.executeJavaScript(js);
  const click = async (w, sel) => { const r = await w.executeJavaScript(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`); if (!r) return false; w.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await sleep(40); w.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await sleep(200); return true; };

  // the setting: Edit ▸ Mouse haptics
  check('Edit menu has Mouse haptics', await run(`!!document.querySelector('#editMenu [data-cmd="haptics"]')`));
  await run(`document.querySelector('#editMenu [data-cmd="haptics"]').click()`); await sleep(300);
  check('the dialog opens, switched on by default, says the plugin is not found here', await run(`(() => { const m = document.querySelector('.hap-modal'); return !!m && m.querySelector('[data-h="on"]').checked && /not found|Looking/.test(m.querySelector('[data-h="st"]').textContent); })()`), await run(`(document.querySelector('.hap-modal [data-h="st"]') || {}).textContent`));
  clear(); await run(`document.querySelector('.hap-modal [data-h="test"]').click()`); await sleep(100);
  check('Test tap asks for a test tap', taps.includes('test'), taps);
  await run(`(() => { const c = document.querySelector('.hap-modal [data-h="on"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('switching it off is saved', saved.mxHaptic === false, saved.mxHaptic);
  await run(`(() => { const c = document.querySelector('.hap-modal [data-h="on"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  await run(`document.querySelector('.hap-modal [data-h="close"]').click()`); await sleep(100);

  // snapping to a guide while dragging in Edit
  clear();
  await run(`(() => { const S = window.__sc.S, b1 = S.fire.items.find((i) => i.id === 'b1'), b2 = S.fire.items.find((i) => i.id === 'b2'); const cell = 20; window.__sc.paintGuides([Object.assign({}, b2, { x: 7.3, y: 13.7 })], cell); window.__sc.paintGuides([b2], cell); window.__sc.paintGuides([b2], cell); window.__sc.clearGuides(); })()`);
  check('lining up with another element taps once (not again while it stays lined up)', taps.filter((k) => k === 'snap').length === 1, taps);

  // GO on the TC Timeline toolbar and ▶ Fire now in the Surface inspector
  clear(); await run(`(() => { const b = document.querySelector('.tbtn.go'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); })()`);
  check('GO taps', taps.includes('go'), taps);
  clear(); await run(`(() => { const b = document.createElement('button'); b.className = 'btn gocue'; b.dataset.fa = 'test'; document.body.appendChild(b); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); b.remove(); })()`);
  check('▶ Fire now / Test taps', taps.includes('go'), taps);

  // ▶ Show: a mode change; it opens the Show window, where presses and slider moves tap
  clear(); await click(wc, '#fireMode [data-mode="show"]'); await sleep(3000);
  check('clicking ▶ Show taps', taps.includes('mode'), taps);
  const pop = BrowserWindow.getAllWindows().find((w) => /pop=1/.test(w.webContents.getURL()));
  check('the Show window opened', !!pop);
  if (pop) {
    const pw = pop.webContents;
    clear(); await click(pw, '.fbtn');
    check('Show window: a button press taps the mouse', taps.includes('tap'), taps);
    check('Show window: the tablet Haptics switch is hidden (the mouse follows the app setting)', await pw.executeJavaScript(`getComputedStyle(document.querySelector('#hapBtn')).display === 'none'`));
    const s = await pw.executeJavaScript(`(() => { const r = document.querySelector('.fslider').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
    const y = Math.round(s.t + s.h / 2), x0 = Math.round(s.l + s.w * 0.1), x1 = Math.round(s.l + s.w * 0.9);
    clear();
    pw.sendInputEvent({ type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1 });
    for (let i = 0; i <= 20; i++) { pw.sendInputEvent({ type: 'mouseMove', x: Math.round(x0 + (x1 - x0) * i / 20), y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(60); }
    pw.sendInputEvent({ type: 'mouseUp', x: x1, y, button: 'left', clickCount: 1 }); await sleep(200);
    check('Show window: a slider taps on touch and release and ticks while it moves', taps.filter((k) => k === 'tick').length >= 5 && taps.filter((k) => k === 'tap').length >= 2, taps);
  }
  console.log(failed ? '\nFAILED' : '\nall mx-haptic-e2e checks passed');
  app.exit(failed ? 1 : 0);
});
