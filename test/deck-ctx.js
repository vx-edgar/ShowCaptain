'use strict';
// Right-click menu, Delete key and Ctrl+Z on Stream Deck elements in the Surface, driven with real mouse / key input:
//   xvfb-run -a npx electron --no-sandbox test/deck-ctx.js --panel --sc-test
// (SHOTS=<folder> also saves screenshots of the menus.)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18793;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-dctx-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.stack)); app.exit(1); });

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows().find((w) => /Surface/.test(w.getTitle())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900); win.show(); win.focus();
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  // real input, the way a mouse / keyboard reaches the page
  const mouse = async (x, y, button) => {
    x = Math.round(x); y = Math.round(y);
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 });
    await sleep(30);
    win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 });
    await sleep(250);
  };
  const press = async (keyCode, modifiers) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: modifiers || [] });
    if (keyCode.length === 1) win.webContents.sendInputEvent({ type: 'char', keyCode, modifiers: modifiers || [] });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: modifiers || [] });
    await sleep(350);
  };
  const rect = (sel) => run(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + Math.min(8, r.width / 2), y: r.top + Math.min(8, r.height / 2), cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; })()`);
  const menu = () => run(`[...document.querySelectorAll('.ctxmenu button')].map((b) => (b.disabled ? '-' : '+') + b.querySelector('span').textContent)`);
  const pick = async (label) => {
    const r = await run(`(() => { const b = [...document.querySelectorAll('.ctxmenu button')].find((b) => b.querySelector('span').textContent === ${JSON.stringify(label)}); if (!b || b.disabled) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!r) return false;
    await mouse(r.x, r.y, 'left'); return true;
  };
  const escape = () => press('Escape');
  const decks = () => run(`__sc.S.fire.items.filter((i) => i.kind === 'deck').length`);
  const items = () => run(`__sc.S.fire.items.length`);

  let ready = false;
  for (let n = 0; n < 25 && !ready; n++) { ready = await run('document.body.dataset.page === "fire" && !!window.__sc'); if (!ready) await sleep(200); }
  check('Surface shown', ready);

  // a button and a Stream Deck MK.2, Edit mode
  await run(`(() => { const sc = __sc; sc.addFireItem('button'); const b = sc.S.fire.items[0]; b.label = 'Lights'; b.x = 56; b.y = 61;
    sc.addDeckItem('original-mk2', ''); const d = sc.S.fire.items.find((i) => i.kind === 'deck'); d.x = 56; d.y = 56; d.serial = 'ABC123';
    d.dpages[0].keys[0].label = 'Go'; d.dpages[0].keys[0].color = '#e04848'; d.dpages[0].keys[1].link = b.id; sc.S.ui.fireEdit = true; sc.fireSel = null; sc.renderFire(); })()`);
  await sleep(400);
  const deckId = await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').id`);

  // ---- 1. right-click the Stream Deck frame (outside the keys)
  let r = await rect(`#fireGrid .fitem[data-id="${deckId}"]`);
  await mouse(r.x - 4, r.y - 4, 'right');      // top-left corner: the frame, not a key
  let m = await menu();
  if (!m.length) { r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dk-title, #fireGrid .fitem[data-id="${deckId}"]`); }
  check('right-click on the Stream Deck opens the menu', m.length > 0, m);
  await shot('deck-ctx-frame.png');
  check('Delete is available for the Stream Deck', m.includes('+Delete'), m);
  check('Copy / Cut / Duplicate / Rename are available', ['+Copy', '+Cut', '+Duplicate', '+Rename'].every((x) => m.includes(x)), m);
  await pick('Delete');
  check('right-click Delete removes the Stream Deck', (await decks()) === 0);
  await press('Z', ['control']);
  check('Ctrl+Z brings it back', (await decks()) === 1);
  check('…with its keys and unit', await run(`(() => { const d = __sc.S.fire.items.find((i) => i.kind === 'deck'); return d.dpages[0].keys[0].label === 'Go' && d.serial === 'ABC123' && d.page === __sc.curPage(); })()`));
  check('…and it is drawn again', !!(await rect(`#fireGrid .fitem[data-id="${deckId}"]`)));

  // ---- 2. right-click a key
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k0"]`);
  await mouse(r.cx, r.cy, 'right');
  m = await menu();
  await shot('deck-ctx-key.png');
  check('right-click on a key shows the key menu', ['+Rename key', '+Cut key', '+Copy key', '+Paste onto this key', '+Clear key', '+Delete Stream Deck'].every((x) => m.includes(x)), m);
  check('the key is selected', (await run(`__sc.fireSel`)) === deckId + '~k0');
  await pick('Copy key');
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k5"]`);
  await mouse(r.cx, r.cy, 'right');
  await pick('Paste onto this key'); await sleep(300);
  check('Paste onto another key copies it', await run(`(() => { const d = __sc.S.fire.items.find((i) => i.kind === 'deck'); return d.dpages[0].keys[5].label === 'Go' && d.dpages[0].keys[5].color === '#e04848' && d.dpages[0].keys[5].id === d.id + '~k5'; })()`));
  await press('Z', ['control']);
  check('Ctrl+Z undoes the paste', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[5].label`)) === '');
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k0"]`);
  await mouse(r.cx, r.cy, 'right');
  await pick('Clear key');
  check('Clear key empties the key, the deck stays', (await decks()) === 1 && (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[0].label`)) === '');
  await press('Z', ['control']);
  check('Ctrl+Z restores the key', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[0].label`)) === 'Go');
  // keyboard on a selected key
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k0"]`);
  await mouse(r.cx, r.cy, 'left');
  check('left-click selects the key', (await run(`__sc.fireSel`)) === deckId + '~k0');
  await press('Delete');
  check('Delete key on the keyboard clears the selected key', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[0].label`)) === '' && (await decks()) === 1);
  await press('Z', ['control']);
  check('Ctrl+Z restores it', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[0].label`)) === 'Go');
  await press('C', ['control']);
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k7"]`); await mouse(r.cx, r.cy, 'left');
  await press('V', ['control']); await sleep(300);
  check('Ctrl+C / Ctrl+V work key to key', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[7].label`)) === 'Go');
  // Delete Stream Deck from the key menu
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k3"]`);
  await mouse(r.cx, r.cy, 'right');
  await pick('Delete Stream Deck');
  check('“Delete Stream Deck” from a key removes the whole deck', (await decks()) === 0);
  await press('Z', ['control']);
  check('Ctrl+Z brings it back', (await decks()) === 1);

  // ---- 3. Rename key
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"] .dkey[data-sub="k2"]`);
  await mouse(r.cx, r.cy, 'right');
  await pick('Rename key'); await sleep(300);
  await run(`(() => { const i = document.querySelector('.modal-back input'); i.select(); })()`);
  win.webContents.insertText('Blackout'); await sleep(100);
  await press('Return');
  check('Rename key sets the key name', (await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').dpages[0].keys[2].label`)) === 'Blackout');

  // ---- 4. keyboard Delete on the whole deck, copy / paste / duplicate the deck
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"]`);
  await mouse(r.x - 4, r.y - 4, 'left');
  check('clicking the frame selects the Stream Deck', (await run(`__sc.fireSel`)) === deckId);
  await press('Delete');
  check('Delete key removes the selected Stream Deck', (await decks()) === 0);
  await press('Z', ['control']);
  check('Ctrl+Z brings it back', (await decks()) === 1);
  r = await rect(`#fireGrid .fitem[data-id="${deckId}"]`);
  await mouse(r.x - 4, r.y - 4, 'right');
  await pick('Duplicate'); await sleep(300);
  const dup = await run(`(() => { const D = __sc.S.fire.items.filter((i) => i.kind === 'deck'); const a = D[0], b = D[1]; if (!b) return null; return { two: D.length, newId: a.id !== b.id, keyIds: b.dpages[0].keys.every((k, i) => k.id === b.id + '~k' + i), keys: b.dpages[0].keys[0].label, serial: b.serial, page: b.page === __sc.curPage(), shown: !!document.querySelector('#fireGrid .fitem[data-id="' + b.id + '"]'), link: b.dpages[0].keys[1].link === a.dpages[0].keys[1].link }; })()`);
  check('Duplicate makes a second Stream Deck with new key ids', dup && dup.two === 2 && dup.newId && dup.keyIds && dup.keys === 'Go', dup);
  check('…not tied to the same unit, on this page and drawn', dup && dup.serial === '' && dup.page && dup.shown, dup);
  check('…keys that follow a Surface button still follow it', dup && dup.link, dup);
  await press('Z', ['control']);
  check('Ctrl+Z takes the duplicate away again', (await decks()) === 1);
  await run(`(() => { __sc.fireSel = ${JSON.stringify(deckId)}; __sc.fireMulti = new Set(); __sc.renderFire(); })()`);
  await press('D', ['control']); await sleep(300);
  check('Ctrl+D duplicates the Stream Deck too', (await decks()) === 2);
  // select the copy and cut / paste it
  await run(`(() => { const D = __sc.S.fire.items.filter((i) => i.kind === 'deck'); __sc.fireSel = D[D.length - 1].id; __sc.fireMulti = new Set(); __sc.renderFire(); })()`);
  const before = await decks();
  await press('X', ['control']);
  check('Ctrl+X cuts the Stream Deck', (await decks()) === before - 1);
  await press('V', ['control']); await sleep(400);
  check('Ctrl+V pastes it back', (await decks()) === before);
  await press('Delete');
  check('Delete removes the pasted one', (await decks()) === before - 1);

  // ---- 5. right-click Delete on a normal button and in the Elements list
  r = await rect(`#fireGrid .fitem[data-id="${await run(`__sc.S.fire.items[0].id`)}"]`);
  await mouse(r.cx, r.cy, 'right');
  m = await menu();
  check('button menu: Rename, Cut, Copy, Paste, Duplicate, Delete', ['+Rename', '+Cut', '+Copy', '+Paste', '+Duplicate', '+Delete'].every((x) => m.includes(x)), m);
  const nI = await items();
  await pick('Delete');
  check('right-click Delete removes a button', (await items()) === nI - 1);
  await press('Z', ['control']);
  check('Ctrl+Z brings the button back', (await items()) === nI && (await run(`__sc.S.fire.items.some((i) => i.label === 'Lights')`)));
  r = await rect(`#fireList .frow[data-id="${deckId}"]`);
  if (r) {
    await mouse(r.cx, r.cy, 'right');
    m = await menu();
    check('Elements list: right-click the Stream Deck row offers Delete', m.includes('+Delete'), m);
    await pick('Delete');
    check('…and it removes it', !(await run(`__sc.S.fire.items.some((i) => i.id === ${JSON.stringify(deckId)})`)));
    await press('Z', ['control']);
    check('…Ctrl+Z brings it back', await run(`__sc.S.fire.items.some((i) => i.id === ${JSON.stringify(deckId)})`));
  } else check('Elements list row for the Stream Deck found', false);
  // macro pointing at a deck key loses it when the deck goes
  await run(`(() => { __sc.addFireItem('macro'); const M = __sc.S.fire.items[__sc.S.fire.items.length - 1]; M.targets = [{ id: ${JSON.stringify(deckId + '~k0')}, on: true }]; __sc.fireSel = ${JSON.stringify(deckId)}; __sc.fireMulti = new Set(); __sc.renderFire(); })()`);
  await press('Delete');
  check('a macro forgets the keys of a deleted Stream Deck', await run(`__sc.S.fire.items.find((i) => i.kind === 'macro').targets.length === 0`));
  await press('Z', ['control']);
  check('…and gets them back with Ctrl+Z', await run(`__sc.S.fire.items.find((i) => i.kind === 'macro').targets.length === 1`));

  // ---- 6. the iPad / web remote follows (Stream Decks are hardware, the remote does not draw them)
  await sleep(500);
  const rw = new BrowserWindow({ show: false, width: 1100, height: 700, webPreferences: { sandbox: true } });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2000);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  const rIds = () => rrun(`[...document.querySelectorAll('#grid .fitem')].map((e) => e.dataset.id)`);
  let ids = await rIds();
  const btnId = await run(`__sc.S.fire.items.find((i) => i.label === 'Lights').id`);
  check('remote shows the button', ids.includes(btnId), ids);
  r = await rect(`#fireGrid .fitem[data-id="${btnId}"]`);
  await mouse(r.cx, r.cy, 'right'); await pick('Delete'); await sleep(1200);
  ids = await rIds();
  check('remote drops a button deleted with right-click', !ids.includes(btnId), ids);
  await press('Z', ['control']); await sleep(1200);
  ids = await rIds();
  check('remote shows it again after Ctrl+Z', ids.includes(btnId), ids);

  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall deck-ctx checks passed');
  app.exit(failed ? 1 : 0);
});
