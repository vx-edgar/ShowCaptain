'use strict';
// Lock Surface elements, and drag a rubber band on empty canvas to select the unlocked ones. Real mouse input.
//   xvfb-run -a npx electron --no-sandbox test/lock-marquee.js --panel --sc-test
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
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; for (let i = 0; i < 4; i++) sc.addFireItem('button'); const it = sc.S.fire.items; it.forEach((x, i) => { x.label = 'B' + i; x.x = 55 + i * 3; x.y = 58; x.w = 2; x.h = 2; }); window.T = it.map((x) => x.id); sc.fireSel = null; sc.renderFire(); })()`);
  await sleep(300);
  const centre = (i) => run(`(() => { const r = document.querySelector('#fireGrid .fitem[data-id="' + T[${i}] + '"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })()`);
  const mouse = async (steps) => { for (const s of steps) { wc.sendInputEvent(s); await sleep(25); } };
  const drag = (a, b) => mouse([{ type: 'mouseMove', x: a.x, y: a.y }, { type: 'mouseDown', x: a.x, y: a.y, button: 'left', clickCount: 1 }, { type: 'mouseMove', x: (a.x + b.x) / 2 | 0, y: (a.y + b.y) / 2 | 0 }, { type: 'mouseMove', x: b.x, y: b.y }, { type: 'mouseUp', x: b.x, y: b.y, button: 'left', clickCount: 1 }]);
  const c0 = await centre(0), c1 = await centre(1), c2 = await centre(2), c3 = await centre(3);
  // 1. lock element 1 from the Elements list
  await run(`document.querySelector('#fireList .frow[data-id="' + T[1] + '"] [data-fl="lock"]').click()`); await sleep(200);
  check('the list lock button locks the element', await run(`__sc.fireItem(T[1]).locked === true && !!document.querySelector('#fireGrid .fitem[data-id="' + T[1] + '"] .flk')`));
  // 2. a locked element does not move when dragged
  const before = await run(`[__sc.fireItem(T[1]).x, __sc.fireItem(T[1]).y]`);
  await drag({ x: c1.x, y: c1.y }, { x: c1.x + 90, y: c1.y + 60 }); await sleep(200);
  check('dragging a locked element moves nothing, but selects it', JSON.stringify(await run(`[__sc.fireItem(T[1]).x, __sc.fireItem(T[1]).y]`)) === JSON.stringify(before) && await run(`__sc.fireSel === T[1]`));
  // 3. an unlocked one still moves
  const bx = await run(`__sc.fireItem(T[0]).x`);
  await drag({ x: c0.x, y: c0.y }, { x: c0.x + 80, y: c0.y }); await sleep(200);
  check('an unlocked element still drags', (await run(`__sc.fireItem(T[0]).x`)) > bx);
  // 4. marquee over everything selects only the unlocked ones
  await run(`(() => { __sc.fireSel = null; __sc.fireMulti = new Set(); __sc.renderFire(); })()`); await sleep(200);
  // start the box right of the floating Elements panel, which lies over the Surface's left edge
  const g = await run(`(() => { const r = document.querySelector('#fireScroll').getBoundingClientRect(), fl = document.querySelector('#fireList').closest('.fire-list'), lr = fl && fl.offsetParent ? fl.getBoundingClientRect().right + 8 : 0; return { l: Math.round(Math.max(r.left, lr)), t: Math.round(r.top) }; })()`);
  const first = await centre(0);
  await drag({ x: g.l + 4, y: first.t - 20 }, { x: c3.r + 30, y: first.b + 30 }); await sleep(250);
  const sel = await run(`[...__sc.fireMulti]`);
  check('rubber band selects the unlocked elements and skips the locked one', sel.length === 3 && !(await run(`__sc.fireMulti.has(T[1])`)), sel.length);
  check('the rubber band box is gone afterwards', await run(`!document.querySelector('.fmarq')`));
  // 4b. direction: left-to-right needs the element fully inside, right-to-left only touching it
  const e0 = await centre(0);
  await run(`(() => { __sc.fireSel = null; __sc.fireMulti = new Set(); __sc.renderFire(); })()`); await sleep(200);
  await drag({ x: e0.l - 15, y: e0.t - 15 }, { x: e0.l + 6, y: e0.t + 6 }); await sleep(250);
  check('left-to-right box touching only part of an element selects nothing', (await run(`[...__sc.fireMulti]`)).length === 0);
  await drag({ x: e0.l + 6, y: e0.t - 15 }, { x: e0.l - 15, y: e0.t + 6 }); await sleep(250);
  check('right-to-left box touching part of an element selects it', await run(`__sc.fireMulti.has(T[0])`));
  await run(`(() => { __sc.fireSel = null; __sc.fireMulti = new Set(); __sc.renderFire(); })()`); await sleep(200);
  await drag({ x: e0.l - 15, y: e0.t - 15 }, { x: e0.r + 15, y: e0.b + 15 }); await sleep(250);
  check('left-to-right box around a whole element selects it', await run(`__sc.fireMulti.has(T[0])`));
  // 5. a plain click on empty canvas clears the selection
  const empty = { x: g.l + 6, y: g.t + 400 };
  await mouse([{ type: 'mouseMove', x: empty.x, y: empty.y }, { type: 'mouseDown', x: empty.x, y: empty.y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: empty.x, y: empty.y, button: 'left', clickCount: 1 }]); await sleep(200);
  check('a click on empty canvas clears the selection', await run(`__sc.fireSel === null`));
  // 6. Shift adds to the selection
  await run(`(() => { __sc.fireMulti = new Set([T[0]]); __sc.fireSel = T[0]; __sc.renderFire(); })()`); await sleep(150);
  const c2b = await centre(2), c3b = await centre(3);
  await mouse([{ type: 'mouseMove', x: c2b.l - 10, y: c2b.t - 20 }, { type: 'mouseDown', x: c2b.l - 10, y: c2b.t - 20, button: 'left', clickCount: 1, modifiers: ['shift'] }, { type: 'mouseMove', x: c3b.r + 20, y: c3b.b + 20, modifiers: ['shift'] }, { type: 'mouseUp', x: c3b.r + 20, y: c3b.b + 20, button: 'left', clickCount: 1, modifiers: ['shift'] }]); await sleep(250);
  check('Shift + drag adds to the current selection', (await run(`[...__sc.fireMulti]`)).length >= 3 && await run(`__sc.fireMulti.has(T[0])`));
  // 7. unlock from the context-menu logic and Properties
  await run(`(() => { __sc.fireMulti = new Set([T[1]]); __sc.fireSel = T[1]; __sc.renderFire(); })()`); await sleep(200);
  check('Properties has a Locked tick, ticked', await run(`!!document.querySelector('#fireInsp [data-ff="locked"]:checked')`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="locked"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('unticking unlocks it', await run(`__sc.fireItem(T[1]).locked === false`));
  console.log(failed ? '\nFAILED' : '\nall lock-marquee checks passed');
  app.exit(failed ? 1 : 0);
});
