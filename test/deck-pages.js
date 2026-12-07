'use strict';
// Stream Deck pages (several pages per deck, page up / down / jump / number keys), on the Surface, the real-deck drawing path and the remote:
//   xvfb-run -a npx electron --no-sandbox test/deck-pages.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18821;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-dpg-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
require('../main.js');
const draws = []; ipcMain.on('deck:draw', (_e, p) => draws.push(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.stack)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const main = BrowserWindow.getAllWindows().find((w) => /Surface/.test(w.getTitle())) || BrowserWindow.getAllWindows()[0];
  const errs = []; main.webContents.on('console-message', (_e, l, m) => { if (l >= 2 && !/ResizeObserver/.test(m)) errs.push(m); });
  const run = (js) => main.webContents.executeJavaScript(js);
  let ready = false; for (let n = 0; n < 25 && !ready; n++) { ready = await run('document.body.dataset.page === "fire" && !!window.__sc'); if (!ready) await sleep(200); }
  check('Surface shown', ready);
  const D = `__sc.S.fire.items.find((i) => i.kind === 'deck')`;
  // a deck with a labelled key on page 1, then add pages
  await run(`(() => { const sc = __sc; sc.addDeckItem('original-mk2', ''); const d = ${D}; d.dpages[0].keys[0].label = 'One'; d.dpages[0].keys[0].actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: 9, payload: 'A', fmt: 'text', eol: 'none' }];
    d.dpages[0].keys[4].nav = 'up'; d.dpages[0].keys[3].nav = 'down'; d.dpages[0].keys[2].nav = 'num'; sc.S.ui.fireEdit = false; sc.renderFire(); })()`);
  await sleep(300);
  check('starts with one page', (await run(`${D}.dpages.length`)) === 1);
  await run(`__sc.deckPageOp(${D}, 'dpgadd')`); await sleep(200);
  await run(`__sc.deckPageOp(${D}, 'dpgadd')`); await sleep(200);
  check('two pages added (3 total), showing page 3', (await run(`${D}.dpages.length`)) === 3 && (await run(`__sc.dpgOf(${D})`)) === 2);
  check('new page is empty but keeps the page keys', await run(`(() => { const k = ${D}.dpages[2].keys; return k[0].label === '' && !k[0].actions.length && k[4].nav === 'up' && k[3].nav === 'down' && k[2].nav === 'num'; })()`));
  check('the picture shows "Page 3/3"? (edit arrows only in Edit mode) and the number key reads 3 / 3', await run(`document.querySelector('.fdeck .dkey[data-sub="k2"] span').textContent === '3 / 3'`));
  // page keys through the same path hardware / remote / click use
  const press = (k) => run(`(() => { const d = ${D}; const key = __sc.dkeys(d)[${k}]; __sc.deckKeyPress(key, 'down'); __sc.deckKeyPress(key, 'up'); return __sc.dpgOf(d); })()`);
  check('Page up past the last page wraps to page 1', (await press(4)) === 0);
  check('Page 1 shows its own key', (await run(`document.querySelector('.fdeck .dkey[data-sub="k0"] span').textContent`)) === 'One');
  check('Page down on page 1 wraps to the last page', (await press(3)) === 2);
  check('Page 3 key 1 is empty', await run(`document.querySelector('.fdeck .dkey[data-sub="k0"]').classList.contains('empty')`));
  await run(`(() => { const d = ${D}; d.dpages[2].keys[1].nav = 'jump'; d.dpages[2].keys[1].navTo = 1; d.dpages[0].keys[1].nav = 'jump'; d.dpages[0].keys[1].navTo = 3; })()`);
  check('Jump to page 1', (await press(1)) === 0);
  check('Jump key to another page is dim', await run(`(() => { __sc.renderFire(); return document.querySelector('.fdeck .dkey[data-sub="k1"]').classList.contains('dim'); })()`));
  check('Jump to page 3', (await press(1)) === 2);
  check('Jump key to the page showing is lit (not dim)', await run(`(() => { ${D}.dpages[2].keys[1].navTo = 3; __sc.renderFire(); return !document.querySelector('.fdeck .dkey[data-sub="k1"]').classList.contains('dim'); })()`));
  // saving and loading: pages survive, the showing page does not
  const re = await run(`(() => { const d = ${D}; const c = JSON.parse(JSON.stringify(d)); const e = __sc.cleanDeck(c, d.id); return { pages: e.dpages.length, nav: e.dpages[2].keys[4].nav, lab: e.dpages[0].keys[0].label, own: !('keys' in e) }; })()`);
  check('clean (save / load / undo) keeps all pages and page keys', re.pages === 3 && re.nav === 'up' && re.lab === 'One' && re.own, re);
  const old = await run(`(() => { const e = __sc.cleanDeck({ model: 'original-mk2', keys: [{ label: 'Old' }], dials: [] }, 'zz'); return { pages: e.dpages.length, lab: e.dpages[0].keys[0].label }; })()`);
  check('an older file (keys straight on the deck) becomes page 1', old.pages === 1 && old.lab === 'Old', old);
  // the real unit is redrawn on a page change: the drawing cache is cleared and key 0 follows the page
  await run(`__sc.E.deckSt = { enabled: true, available: true, devices: [{ serial: 'S1', model: 'original-mk2', name: 'MK.2' }] }; 0`); draws.length = 0;
  await run(`__sc.deckGoPage(${D}, 0)`); await sleep(120);
  const d1 = draws.filter((o) => o.serial === 'S1').flatMap((o) => o.ops).filter((p) => p.i === 0).length;
  check('the unit is redrawn after a page change', d1 > 0, d1);
  // remote: the picture comes with the showing page and its keys press on that page
  const rw = new BrowserWindow({ show: true, width: 1400, height: 800 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  await run(`__sc.renderFire(); __sc.queueRemoteLayout()`); await sleep(900);
  check('remote shows page 1 key "One"', (await rrun(`(document.querySelector('.fdeck .dkey[data-sub="k0"] span')||{}).textContent`)) === 'One');
  check('remote shows the page number key', (await rrun(`(document.querySelector('.fdeck .dkey[data-sub="k2"] span')||{}).textContent`)) === '1 / 3');
  await rrun(`(() => { const k = document.querySelector('.fdeck .dkey[data-sub="k4"]'); const o = { bubbles: true, pointerId: 1, pointerType: 'touch' }; k.dispatchEvent(new PointerEvent('pointerdown', o)); window.dispatchEvent(new PointerEvent('pointerup', o)); })()`); await sleep(1500);
  check('Page up pressed on the remote moves the deck to page 2', (await run(`__sc.dpgOf(${D})`)) === 1);
  check('…and the remote picture follows', (await rrun(`(document.querySelector('.fdeck .dkey[data-sub="k2"] span')||{}).textContent`)) === '2 / 3');
  // page management
  await run(`__sc.deckPageOp(${D}, 'dpgdup')`);
  check('Copy this page makes page 3 a copy', (await run(`${D}.dpages.length`)) === 4 && (await run(`__sc.dpgOf(${D})`)) === 2);
  await run(`__sc.deckPageOp(${D}, 'dpgdel')`);
  check('Delete page removes it', (await run(`${D}.dpages.length`)) === 3);
  await run(`(() => { const sc = __sc; sc.addDeckItem('original-mk2', ''); window.__d2 = sc.S.fire.items.filter((i) => i.kind === 'deck').pop(); window.__d2.dpages[0].keys[14].label = 'Mine'; window.__d2.dpages[0].keys[14].actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: 9, payload: 'A', fmt: 'text', eol: 'none' }]; sc.deckPageOp(window.__d2, 'dpgkeys'); })()`);
  check('Add page keys: makes a 2nd page, Page down / Page up on empty last keys, leaves a used key alone', await run(`(() => { const d = window.__d2; const a = d.dpages[0].keys, b = d.dpages[1].keys; return d.dpages.length === 2 && a[13].nav === 'down' && a[14].label === 'Mine' && !a[14].nav && b[13].nav === 'down' && b[14].nav === 'up'; })()`));
  // Deck page actions in a key's command list (next / previous / go to page N), also from the remote
  await run(`(() => { const d = window.__d2; const mk = (i, st) => { const k = d.dpages[0].keys[i]; k.actions = [Object.assign({ type: 'deckpage', on: true }, st)]; k.nav = ''; }; mk(0, { op: 'next', n: 1 }); mk(1, { op: 'prev', n: 1 }); mk(2, { op: 'goto', n: 2 }); d.dpages[1].keys[1].actions = [{ type: 'deckpage', on: true, op: 'goto', n: 1 }]; __sc.renderFire(); })()`);
  const kp = async (i) => { await run(`(async () => { const d = window.__d2; await __sc.fireButton(__sc.dkeys(d)[${i}]); })()`); return run(`__sc.dpgOf(window.__d2)`); };
  await run(`window.__d2 && (() => { window.__d2 && 0; })()`);
  await run(`__sc.deckGoPage(window.__d2, 0)`);
  check('Key action "Next page" goes to page 2', (await kp(0)) === 1);
  await run(`(() => { const d = window.__d2; d.dpages[1].keys[0].actions = [{ type: 'deckpage', on: true, op: 'next', n: 1 }]; })()`);
  check('Next page after the last wraps to page 1', (await kp(0)) === 0);
  check('Previous page on page 1 wraps to the last', (await kp(1)) === 1);
  check('Go to page number 1', (await run(`(async () => { await __sc.fireButton(__sc.dkeys(window.__d2)[1]); return __sc.dpgOf(window.__d2); })()`)) === 0);
  await run(`__sc.deckGoPage(window.__d2, 0)`);
  check('Go to page number 2', (await kp(2)) === 1);
  check('the add-command menu offers Deck page only for a deck key', await run(`(() => { try { const sc = __sc; sc.S.ui.fireEdit = true; sc.fireSel = window.__d2.id + '~k0'; sc.renderFire(); const on = /Stream Deck page \\(next/.test(document.querySelector('#fireInsp').innerHTML); const b = sc.S.fire.items.find((i) => i.kind === 'button'); if (!b) { sc.addFireItem('button'); } const bb = sc.S.fire.items.find((i) => i.kind === 'button'); sc.fireSel = bb.id; sc.renderFire(); const off = !/Stream Deck page \\(next/.test(document.querySelector('#fireInsp').innerHTML); return on && off; } catch (e) { return String(e.stack); } })()`));
  check('on a plain button the step says it only works on a deck key', await run(`(async () => { const r = await __sc.execStep({ type: 'deckpage', on: true, op: 'next', n: 1 }); return r.ok === false; })()`));
  check('no errors in the console', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nFAILED' : '\nall deck-pages checks passed');
  app.exit(failed ? 1 : 0);
});
