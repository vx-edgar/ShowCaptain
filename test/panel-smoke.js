'use strict';
// Headless Surface test (macro buttons, element list, hide / disable):
//   xvfb-run -a npx electron --no-sandbox test/panel-smoke.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));

const got = [];
const sock = dgram.createSocket('udp4');
sock.on('message', (m) => got.push(m.toString()));
sock.bind(19123, '127.0.0.1');

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? '  ' + extra : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const udp = (text) => `{ type: 'udp', host: '127.0.0.1', port: 19123, fmt: 'text', eol: 'none', payload: '${text}', on: true }`;

  check('Surface page open', await run(`!document.getElementById('pageFire').classList.contains('hidden')`));
  await run(`(() => {
    const sc = window.__sc, S = sc.S;
    sc.addFireItem('button'); sc.addFireItem('button'); sc.addFireItem('button'); sc.addFireItem('macro');
    const [a, b, c, m] = S.fire.items;
    a.label = 'A'; a.actions = [${udp('A')}];
    b.label = 'B'; b.actions = [${udp('B')}];
    c.label = 'C'; c.actions = [${udp('C')}];
    m.targets = [{ id: c.id, on: true }, { id: a.id, on: true }, { id: b.id, on: true }];
    sc.renderFire();
  })()`);
  check('new elements default to visible + enabled', await run(`__sc.S.fire.items.every((i) => i.enabled === true && i.hidden === false)`));
  check('element list shows every element', (await run(`document.querySelectorAll('#fireList .frow').length`)) === 4);
  check('list has an eye and an enable tick per row', (await run(`document.querySelectorAll('#fireList .frow .eye').length + document.querySelectorAll('#fireList .frow input[data-fl=en]').length`)) === 8);

  // macro runs its buttons in order
  await run(`__sc.fireMacro(__sc.S.fire.items[3])`);
  await sleep(300);
  check('macro presses C, A, B in order', got.join('') === 'CAB', got.join(''));

  // hide B via the eye (still fires from the macro), disable A via the tick (skipped)
  got.length = 0;
  await run(`(() => { const S = __sc.S; document.querySelector('#fireList .frow[data-id="' + S.fire.items[1].id + '"] .eye').click(); })()`);
  await run(`(() => { const S = __sc.S, cb = document.querySelector('#fireList .frow[data-id="' + S.fire.items[0].id + '"] input[data-fl=en]'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('eye hides the element', await run(`__sc.S.fire.items[1].hidden === true && __sc.S.fire.items[1].enabled === true`));
  check('tick disables the element', await run(`__sc.S.fire.items[0].enabled === false && __sc.S.fire.items[0].hidden === false`));
  await run(`__sc.fireMacro(__sc.S.fire.items[3])`);
  await sleep(300);
  check('macro skips disabled A, still runs hidden B', got.join('') === 'CB', got.join(''));

  // a disabled button ignores a direct press
  got.length = 0;
  const r = await run(`__sc.fireButton(__sc.S.fire.items[0])`);
  await sleep(200);
  check('disabled button does nothing', r === false && got.length === 0);

  // show mode: hidden element is not drawn, disabled one is greyed out
  await run(`document.querySelector('#fireMode [data-mode=show]').click()`);
  await sleep(100);
  check('Show mode: hidden element not drawn', (await run(`document.querySelectorAll('#fireGrid .fitem').length`)) === 3);
  check('Show mode: disabled element greyed', (await run(`document.querySelectorAll('#fireGrid .fitem.disabled').length`)) === 1);
  check('Show mode: element list hidden', await run(`document.getElementById('fireListDock').classList.contains('hidden')`));
  got.length = 0;
  await run(`(() => { const el = document.querySelector('#fireGrid .fmacro'), r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(300);
  check('pressing the macro on the Surface runs it', got.join('') === 'CB', got.join(''));

  // all at once
  got.length = 0;
  await run(`(() => { const m = __sc.S.fire.items[3]; m.run = 'all'; __sc.S.fire.items[0].enabled = true; return __sc.fireMacro(m); })()`);
  await sleep(300);
  check('"all at once" presses every button', got.slice().sort().join('') === 'ABC', got.join(''));

  // deleting a button removes it from macros; the flags survive a save / load
  await run(`document.querySelector('#fireMode [data-mode=edit]').click()`);
  const clean = await run(`JSON.stringify(__sc.S.fire.items.map((i) => [i.kind, i.hidden, i.enabled]))`);
  check('flags kept on the items', clean === JSON.stringify([['button', false, true], ['button', true, true], ['button', false, true], ['macro', false, true]]), clean);

  if (process.env.SHOT) {
    await run(`(() => { const S = __sc.S; window.__sc.renderFire(); document.querySelector('#fireList .frow[data-id="' + S.fire.items[3].id + '"]').click(); __sc.S.fire.items[2].enabled = false; __sc.renderFire(); })()`);
    await sleep(300);
    fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  }
  check('no console errors', errs.length === 0, errs.join(' | '));
  sock.close();
  app.exit(failed ? 1 : 0);
});
