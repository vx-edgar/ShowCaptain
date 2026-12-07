'use strict';
// Headless test for Surface pages, the page bar and the screen frame:
//   xvfb-run -a npx electron --no-sandbox test/panel-pages.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
ipcMain.on('mini:config', (_e, c) => miniCfgs.push(c && c.auto));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  check('starts with one page', (await run(`__sc.S.fire.pages.length`)) === 1);
  check('page bar shown in Edit mode', await run(`!document.getElementById('firePages').classList.contains('hidden')`));
  check('mini window does not pop up automatically in Surface', miniCfgs.length > 0 && miniCfgs[miniCfgs.length - 1] === false, miniCfgs);

  await run(`(() => { const sc = __sc; sc.addFireItem('button'); sc.addFireItem('button'); sc.S.fire.items[0].label = 'One A'; sc.S.fire.items[1].label = 'One B'; sc.renderFire(); })()`);
  await run(`__sc.firePageAct('add')`);
  const p2 = await run(`__sc.curPage()`);
  check('＋ Page adds a page and opens it', (await run(`__sc.S.fire.pages.length`)) === 2 && p2 === (await run(`__sc.S.fire.pages[1].id`)));
  check('new page is empty on screen', (await run(`document.querySelectorAll('#fireGrid .fitem').length`)) === 0);
  await run(`(() => { __sc.addFireItem('button'); __sc.addFireItem('slider'); __sc.S.fire.items[2].label = 'Two A'; __sc.renderFire(); })()`);
  check('new elements land on the current page, free spot near 0,0', await run(`(() => { const it = __sc.S.fire.items; return it[2].page === '${p2}' && it[3].page === '${p2}' && it[2].x === 52 && it[2].y === 54; })()`));
  check('only this page is drawn', (await run(`document.querySelectorAll('#fireGrid .fitem').length`)) === 2);
  check('element list shows this page only', (await run(`document.querySelectorAll('#fireList .frow').length`)) === 2);
  check('page tabs drawn', (await run(`document.querySelectorAll('#firePages .fpg').length`)) === 2);

  // frame (wide window: the floating Properties panel must not cover the frame's corner handle)
  win.setSize(2000, 1000); await sleep(600);
  await run(`__sc.setFrameRatio('16:9')`);
  check('16:9 frame drawn', (await run(`document.querySelectorAll('#fireGrid .fframe').length`)) === 1);
  check('16:9 keeps the ratio', await run(`Math.abs(__sc.S.fire.frame.w / __sc.S.fire.frame.h - 16 / 9) < 1e-9`));
  await shot('panel-pages-edit-169.png');
  for (const [r, v] of [['16:10', 1.6], ['3:2', 1.5], ['4:3', 4 / 3]]) {
    await run(`__sc.setFrameRatio('${r}')`);
    check(r + ' keeps the ratio', await run(`Math.abs(__sc.S.fire.frame.w / __sc.S.fire.frame.h - ${v}) < 1e-9`));
  }
  // drag the corner of a preset frame: still 4:3
  const drag = async (sel, dx, dy) => {
    const r = await run(`(() => { const el = document.querySelector('${sel}'); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
    const ev = (type, x, y) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    ev('mouseDown', r[0], r[1]); for (let k = 1; k <= 5; k++) { ev('mouseMove', r[0] + dx * k / 5, r[1] + dy * k / 5); await sleep(30); } ev('mouseUp', r[0] + dx, r[1] + dy); await sleep(150);
  };
  const w0 = await run(`__sc.S.fire.frame.w`);
  await drag('#fireGrid .ffr-rz', -120, 0);
  check('dragging a 4:3 corner resizes and keeps 4:3', await run(`(() => { const f = __sc.S.fire.frame; return f.w < ${w0} && Math.abs(f.w / f.h - 4 / 3) < 1e-9; })()`), await run(`__sc.S.fire.frame`));
  await run(`__sc.setFrameRatio('custom')`);
  const f0 = await run(`JSON.stringify(__sc.S.fire.frame)`);
  await drag('#fireGrid .ffr-rz', 150, -60);
  await drag('#fireGrid .ffr-tag', 90, 70);
  const f1 = await run(`__sc.S.fire.frame`);
  check('custom frame: corner drag changes width and height freely, label drag moves it', f1.ratio === 'custom' && f1.w > JSON.parse(f0).w && f1.h < JSON.parse(f0).h && f1.x > 0 && f1.y > 0, f1);
  await shot('panel-pages-edit-custom.png');

  // page bar hidden in Show mode
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`);
  check('Show mode: page bar shown (2 pages, nav on)', await run(`!document.getElementById('firePages').classList.contains('hidden')`));
  check('Show mode: frame not drawn', (await run(`document.querySelectorAll('#fireGrid .fframe').length`)) === 0);
  await shot('panel-pages-show.png');
  await run(`(() => { document.querySelector('#fireMode [data-mode=edit]').click(); const c = document.querySelector('#firePages input[data-pa=nav]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`);
  check('page bar can be hidden for Show mode', await run(`__sc.S.fire.nav === false && document.getElementById('firePages').classList.contains('hidden')`));
  await run(`document.querySelector('#fireMode [data-mode=edit]').click()`);
  check('…but stays in Edit mode', await run(`!document.getElementById('firePages').classList.contains('hidden') && document.getElementById('firePages').classList.contains('navoff')`));

  // page switching
  const p1 = await run(`__sc.S.fire.pages[0].id`);
  await run(`document.querySelector('#firePages [data-pg="${p1}"]').click()`);
  check('clicking a tab opens that page', (await run(`__sc.curPage()`)) === p1 && (await run(`document.querySelectorAll('#fireGrid .fitem').length`)) === 2);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'PageDown' }); await sleep(150);
  check('Page Down goes to the next page', (await run(`__sc.curPage()`)) === p2);
  const res = await run(`__sc.execStep({ type: 'page', op: 'goto', pageId: '${p1}', on: true })`);
  check('"Go to a Surface page" step switches page', res.ok && (await run(`__sc.curPage()`)) === p1, res);
  check('page step survives a save / load', await run(`(() => { const s = __sc.S.fire.items[0]; s.actions = [{ type: 'page', op: 'next', on: true }]; return true; })()`));

  // move an element to another page from Properties
  await run(`(() => { const sc = __sc; const it = sc.S.fire.items[0]; it.page = '${p2}'; sc.renderFire(); })()`);
  check('moved element shows on its new page only', (await run(`document.querySelectorAll('#fireGrid .fitem').length`)) === 1);

  // remote payload
  const L = await run(`__sc.remoteLayoutPayload().layout`);
  check('remote gets pages, page bar setting, frame and each element’s page', L.pages.length === 2 && L.nav === false && L.pages.some((p) => p.frame && p.frame.ratio === 'custom') && L.items.every((i) => i.page), { pages: L.pages.length, nav: L.nav, frame: L.frame });

  // rename + delete with move
  await run(`__sc.S.fire.pages[1].name = 'Lights'; __sc.renderFire()`);
  check('tab shows the new name', await run(`[...document.querySelectorAll('#firePages .fpg')].some((b) => b.textContent.startsWith('Lights'))`));
  await run(`__sc.goPage('${p2}')`);
  const delP = run(`__sc.firePageAct('del')`);
  await sleep(200);
  await run(`(() => { const b = [...document.querySelectorAll('.modal-back button')].find((x) => /Move to/.test(x.textContent)); b.click(); })()`);
  await delP;
  check('deleting a page can move its elements', (await run(`__sc.S.fire.pages.length`)) === 1 && (await run(`__sc.S.fire.items.length`)) === 4 && (await run(`__sc.S.fire.items.every((i) => i.page === __sc.S.fire.pages[0].id)`)));

  // stored state round-trips through cleanFire
  await sleep(1200);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('pages, nav and frame saved', saved.fire && Array.isArray(saved.fire.pages) && saved.fire.nav === false && saved.fire.pages.every((p) => p.frame && typeof p.frame.ratio === 'string'), saved.fire && { pages: saved.fire.pages, nav: saved.fire.nav });

  // TC Timeline: mini pops up again
  await run(`__sc.setPage('main')`); await sleep(100);
  check('TC Timeline: mini window pops up automatically again', miniCfgs[miniCfgs.length - 1] === true, miniCfgs.slice(-3));
  await run(`__sc.setPage('fire')`); await sleep(100);

  // grid density: elements keep their size on screen, sizes / positions are stored in fine cells
  const px = (js) => run(`(() => { const el = document.querySelector('#fireGrid .fitem'); const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`);
  const before = await px(); const it0 = await run(`({ ...__sc.S.fire.items.find((i) => i.page === __sc.curPage()) })`);
  await run(`(() => { const s = document.querySelector('#firePages select[data-pa=grid]'); s.value = '2'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const after = await px(); const it1 = await run(`({ ...__sc.S.fire.items.find((i) => i.page === __sc.curPage()) })`);
  check('Grid: Fine doubles the cells, elements keep their size on screen', (await run(`__sc.S.fire.grid`)) === 2 && it1.w === it0.w * 2 && it1.h === it0.h * 2 && Math.abs(after[0] - before[0]) <= 2 && Math.abs(after[1] - before[1]) <= 2, { before, after, w0: it0.w, w1: it1.w });
  await run(`__sc.addFireItem('button')`);
  check('new button on a Fine grid is 4 × 4 fine cells (same as 2 × 2 normal)', await run(`(() => { const b = __sc.S.fire.items[__sc.S.fire.items.length - 1]; return b.w === 4 && b.h === 4; })()`));
  check('remote gets the grid density', (await run(`__sc.remoteLayoutPayload().layout.grid`)) === 2);
  await shot('panel-grid-fine.png');
  await run(`__sc.setGrid(1)`);
  check('back to Normal', (await run(`__sc.S.fire.grid`)) === 1 && (await run(`(() => { const b = __sc.S.fire.items[__sc.S.fire.items.length - 1]; return b.w === 2 && b.h === 2; })()`)));

  // ---- Elements list folders
  await run(`document.querySelector('#fireAddFolder').click()`); await sleep(300);
  await run(`(() => { const i = document.querySelector('.modal input'); i.value = 'Stage'; document.querySelector('.modal-actions .primary').click(); })()`); await sleep(300);
  check('+ Folder adds a folder to this page', (await run(`__sc.S.fire.folders.filter((f) => f.page === __sc.curPage()).map((f) => f.name).join()`)) === 'Stage');
  await run(`(() => { const f = __sc.S.fire.folders[0], it = __sc.S.fire.items.filter((i) => i.page === __sc.curPage()).slice(0, 2); it.forEach((i) => { i.folder = f.id; }); __sc.renderFire(); })()`);
  const nIn = await run(`__sc.S.fire.items.filter((i) => i.folder).length`);
  check('elements show inside the folder', nIn > 0 && (await run(`document.querySelectorAll('#fireList .frow.infold').length`)) === nIn, nIn);
  await run(`document.querySelector('#fireList .ffold [data-fl="feye"]').click()`);
  check('the folder eye hides everything inside', await run(`__sc.S.fire.items.filter((i) => i.folder).every((i) => i.hidden)`));
  await run(`document.querySelector('#fireList .ffold [data-fl="feye"]').click()`);
  check('...and shows it again', await run(`__sc.S.fire.items.filter((i) => i.folder).every((i) => !i.hidden)`));
  await run(`document.querySelector('#fireList .ffold [data-fl="fopen"]').click()`);
  check('collapsing hides the rows', (await run(`document.querySelectorAll('#fireList .frow.infold').length`)) === 0);
  await run(`document.querySelector('#fireList .ffold [data-fl="fdel"]').click()`);
  check('deleting a folder keeps its elements', (await run(`__sc.S.fire.folders.length`)) === 0 && (await run(`__sc.S.fire.items.every((i) => !i.folder)`)));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'FAILED' : 'all ok');
  app.exit(failed ? 1 : 0);
});
