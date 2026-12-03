'use strict';
// Pop-out Show window + Lock:  xvfb-run -a npx electron --no-sandbox test/popout-lock.js
// ▶ Show opens the Surface in its own window (the remote page from 127.0.0.1, network remote OFF); presses there fire the
// Surface's buttons; "Always on top" switches the window and the glow; Lock covers the window until the slide is done.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');

const UDP = 19557;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-pop-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: false, port: 18790, pin: '1234' },
  ui: { page: 'fire', fireEdit: true },
  fire: { media: { m1: { name: 'bg.png', type: 'image/png', w: 2, h: 2, data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8Dwn4GBgYGJAQoAAP//AwBOHwP9kEYH4QAAAABJRU5ErkJggg==' } },
    pages: [{ id: 'p1', name: 'Main', bg: { media: 'm1', fit: 'stretch', blur: 12 } }],
    items: [
    { id: 'g1', page: 'p1', kind: 'image', label: 'Pic', color: '#8a8a96', x: 4, y: 0, w: 2, h: 2, media: 'm1', fit: 'contain', opacity: 100, blur: 6 },
    { id: 'b1', page: 'p1', kind: 'button', label: 'Hit', color: '#3b8eea', x: 0, y: 0, w: 2, h: 2, mode: 'momentary', actions: [{ type: 'udp', on: true, host: '127.0.0.1', port: UDP, payload: 'HIT', fmt: 'text', eol: 'none' }] }
  ] }
}));
process.argv.push('--panel', '--sc-test');   // __sc test hooks are used below
const got = [];
const sock = dgram.createSocket('udp4');
sock.on('message', (m) => got.push(m.toString()));
sock.bind(UDP, '127.0.0.1');

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) failed = true; };
const wins = () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
let MAIN = null;
const mainWin = () => MAIN;
const popWin = () => wins().find((w) => /— Show$/.test(w.getTitle()) || /127\.0\.0\.1/.test(w.webContents.getURL()));
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (_) { /* */ } await sleep(100); } return false; };

app.whenReady().then(async () => {
  await sleep(1500);
  MAIN = BrowserWindow.getAllWindows()[0];
  await until(() => !MAIN.webContents.isLoading());
  await sleep(800);
  await MAIN.webContents.executeJavaScript(`(() => { const b = document.querySelector('#fireMode [data-mode="edit"]'); if (b) b.click(); })()`);
  const m = mainWin(), run = (js) => m.webContents.executeJavaScript(js);
  check('Lock button hidden in Edit', await run(`getComputedStyle(document.querySelector('#fireLock')).display === 'none'`));
  await run(`document.querySelector('#fireMode [data-mode="show"]').click()`);
  check('Show opens its own window; this window stays in Edit', await run(`getComputedStyle(document.querySelector('#fireLock')).display === 'none' && __sc.S.ui.fireEdit === true`));
  check('PC: page background blurred (Gaussian)', await run(`/blur\\(\\d/.test(getComputedStyle(document.querySelector('.fpgblur')).backdropFilter)`), await run(`document.querySelector('.fpgblur') && getComputedStyle(document.querySelector('.fpgblur')).backdropFilter`));
  check('PC: Graphic blurred', await run(`/blur\\(\\d/.test(getComputedStyle(document.querySelector('.fimg .fblur')).backdropFilter)`));
  check('Show opens the pop-out window', await until(() => popWin() && !popWin().webContents.isLoading()));
  const p = popWin(), prun = (js) => p.webContents.executeJavaScript(js);
  check('pop-out loads from this PC only', /^http:\/\/127\.0\.0\.1:\d+\/\?pop=1&k=[0-9a-f]+$/.test(p.webContents.getURL()), p.webContents.getURL());
  check('pop-out is live without the PIN (network remote off)', await until(() => prun(`document.body.classList.contains('live') && !!document.querySelector('.fbtn[data-id="b1"]')`)));
  check('pop-out is a normal window (resizable, maximizable, minimizable)', p.isResizable() && p.isMaximizable() && p.isMinimizable());
  check('pop-out: page background blurred', await until(() => prun(`/blur\\(\\d/.test(getComputedStyle(document.querySelector('#bgblur')).backdropFilter) && getComputedStyle(document.querySelector('#bgblur')).display === 'block'`)));
  check('pop-out: Graphic blurred', await prun(`!!document.querySelector('.fimg .bgblur')`));
  check('not on top at first, no glow', !p.isAlwaysOnTop() && !(await prun(`document.body.classList.contains('ontop')`)));
  await prun(`document.querySelector('#topsw').click()`);
  check('switch turns Always on top on', await until(() => p.isAlwaysOnTop()));
  check('no glow outline round the window (removed by request)', await until(() => prun(`document.body.classList.contains('ontop') && getComputedStyle(document.querySelector('#glow')).display === 'none'`)));
  // press in the pop-out fires the Surface button
  await prun(`(() => { const el = document.querySelector('.fbtn[data-id="b1"]'), r = el.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + 5, clientY: r.top + 5, pointerId: 1 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); window.dispatchEvent(new PointerEvent('pointerup', o)); })()`);
  check('press in the pop-out fires the button', await until(() => got.includes('HIT')), JSON.stringify(got));
  // lock in the pop-out
  await prun(`document.querySelector('#lockBtn').click()`);
  await sleep(100);
  await prun(`(() => { const i = document.querySelector('.sclk-ask input'); i.value = 'Operator on a break'; document.querySelector('.sclk-ask form').requestSubmit(); })()`);
  check('lock cover with the message', await until(() => prun(`!!document.querySelector('.sclk') && document.querySelector('.sclk-msg').textContent === 'Operator on a break'`)));
  got.length = 0;
  check('button is under the cover', await prun(`(() => { const el = document.querySelector('.fbtn[data-id="b1"]'), r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5).closest('.sclk') !== null; })()`));
  const slide = (frac) => `(() => { const k = document.querySelector('.sclk-knob'), t = document.querySelector('.sclk-track'), r = k.getBoundingClientRect(), max = t.clientWidth - k.offsetWidth - 10;
    const o = (x) => ({ bubbles: true, clientX: x, clientY: r.top + 5, pointerId: 7 });
    k.dispatchEvent(new PointerEvent('pointerdown', o(r.left + 5))); k.dispatchEvent(new PointerEvent('pointermove', o(r.left + 5 + max * ${frac}))); k.dispatchEvent(new PointerEvent('pointerup', o(r.left + 5 + max * ${frac}))); })()`;
  await prun(slide(0.5)); await sleep(400);
  check('half a slide stays locked', await prun(`!!document.querySelector('.sclk') && SCLock.locked()`));
  await prun(slide(1)); await sleep(400);
  check('full slide unlocks', await prun(`!SCLock.locked() && !document.querySelector('.sclk')`));
  await prun(`document.querySelector('#topsw').click()`);
  check('switch turns Always on top off', await until(() => !p.isAlwaysOnTop()));
  // lock on the PC Surface
  await run(`document.querySelector('#fireLock').click()`); await sleep(100);
  await run(`document.querySelector('.sclk-ask form').requestSubmit()`);
  check('PC lock covers the window (no message)', await until(() => run(`SCLock.locked() && document.querySelector('.sclk-msg').textContent === ''`)));
  check('PC: Edit tab is under the cover', await run(`(() => { const b = document.querySelector('#fireMode [data-mode="edit"]'), r = b.getBoundingClientRect(); return !!document.elementFromPoint(r.left + 3, r.top + 3).closest('.sclk'); })()`));
  await run(slide(1)); await sleep(400);
  check('PC full slide unlocks', await run(`!SCLock.locked()`));
  // full-screen kiosk
  check('kiosk: the Full screen button is there, window not in kiosk', await prun(`getComputedStyle(document.querySelector('#kioskBtn')).display !== 'none'`) && !p.isKiosk());
  await prun(`document.querySelector('#kioskBtn').click()`);
  check('kiosk: window goes full screen above everything (taskbar included)', await until(() => p.isKiosk() && p.isAlwaysOnTop()));
  check('kiosk: header hidden, window buttons tucked away', await until(() => prun(`document.body.classList.contains('kiosk') && getComputedStyle(document.querySelector('header')).display === 'none' && !document.querySelector('#kbar').classList.contains('show')`)));
  await prun(`document.querySelector('#kzone').dispatchEvent(new MouseEvent('mouseenter'))`); await sleep(300);
  check('kiosk: mouse in the top-right corner shows minimise / leave / close', await prun(`document.querySelector('#kbar').classList.contains('show') && ['kMin', 'kExit', 'kClose', 'kLock'].every((i) => !!document.querySelector('#' + i))`));
  await prun(`(() => { const z = document.querySelector('#kzone'), o = (y) => ({ bubbles: true, clientX: 5, clientY: y, pointerType: 'touch', pointerId: 9 }); document.querySelector('#kbar').classList.remove('show'); z.dispatchEvent(new PointerEvent('pointerdown', o(2))); window.dispatchEvent(new PointerEvent('pointermove', o(60))); })()`); await sleep(300);
  check('kiosk: touch (tap or swipe down from the corner) shows them too', await prun(`document.querySelector('#kbar').classList.contains('show')`));
  await prun(`document.querySelector('#kExit').click()`);
  check('kiosk: leave full screen goes back to a normal window', await until(() => !p.isKiosk() && !p.isAlwaysOnTop()) && await prun(`!document.body.classList.contains('kiosk')`));
  const pkey = (k) => { p.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: ['control'] }); p.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: ['control'] }); };
  p.focus(); pkey('f');
  check('kiosk: Ctrl+F goes full screen', await until(() => p.isKiosk()));
  pkey('w'); await sleep(400);
  check('kiosk: Ctrl+W leaves full screen but keeps the window', await until(() => !p.isKiosk()) && !p.isDestroyed());
  pkey('w');
  check('kiosk: a second Ctrl+W closes the Show window', await until(() => p.isDestroyed()));
  check('pop-out closes', await until(() => !popWin()));
  await run(`document.querySelector('#fireMode [data-mode="show"]').click()`);
  check('Show again reopens it, remembering Always on top off', await until(() => popWin() && !popWin().webContents.isLoading()) && !popWin().isAlwaysOnTop());
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nall checks passed');
  app.exit(failed ? 1 : 0);
});
setTimeout(() => { console.log('timeout'); app.exit(2); }, 60000);
