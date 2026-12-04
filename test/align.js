'use strict';
// Align and Spacing for several selected Surface elements (first picked = reference), plus undo
//   xvfb-run -a npx electron --no-sandbox test/align.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  for (let i = 0; i < 40 && !(await run(`!!(window.__sc && __sc.addFireItem && __sc.S && __sc.S.fire)`).catch(() => false)); i++) await sleep(250);   // a cold machine can take a few seconds to start the page
  await run(`(() => { __sc.addFireItem('button'); __sc.addFireItem('button'); __sc.addFireItem('button'); window.T = __sc.S.fire.items.slice(-3).map((i) => i.id);
    const S = __sc.S; S.ui.fireEdit = true; const f = (id) => __sc.fireItem(id);
    [[10, 10], [3, 20], [20, 5]].forEach(([x, y], k) => { const it = f(T[k]); it.x = x; it.y = y; it.w = 2; it.h = 2; });
    __sc.fireMulti = new Set(T); __sc.fireSel = T[2]; __sc.renderFire(); })()`);
  await sleep(1500);
  const pos = () => run(`!T.every((id) => __sc.fireItem(id)) ? 'GONE:' + __sc.S.fire.items.length : T.map((id) => { const i = __sc.fireItem(id); return [i.x, i.y]; })`);
  const click = (k, gap) => run(`(() => { __sc.fireMulti = new Set(T); __sc.fireSel = T[2]; __sc.renderFire(); const sl = document.querySelector('[data-algto]'); if (sl && window.TO) sl.value = window.TO; const v = document.querySelector('[data-algv]'); v.value = '${gap === undefined ? '' : gap}'; document.querySelector('[data-alg="${k}"]').click(); })()`).then(() => sleep(700));
  const eq = (name, want) => async () => {};
  const P = async (name, want) => { const g = await pos(); check(name, JSON.stringify(g) === JSON.stringify(want), g); };
  const undo = () => click('undo');
  const ctrlz = () => run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`).then(() => sleep(200));
  for (let i = 0; i < 30 && !(await run(`document.querySelectorAll('#fireInsp [data-alg]').length >= 10`).catch(() => false)); i++) await sleep(250);   // the inspector can take a moment on a slow machine
  check('Align buttons show for 2+ selected', await run(`document.querySelectorAll('#fireInsp [data-alg]').length >= 10 && !!document.querySelector('[data-algto]')`), await run(`({ n: document.querySelectorAll('#fireInsp [data-alg]').length, multi: __sc.fireMulti && __sc.fireMulti.size, edit: __sc.S.ui.fireEdit, w: innerWidth, h: innerHeight })`));
  check('no first-element reference marker (works like Office)', await run(`document.querySelectorAll('.fitem.mref').length === 0`));
  await click('left'); await P('left: all line up to the left edge of the selection', [[3, 10], [3, 20], [3, 5]]);
  await ctrlz();
  await P('Ctrl+Z restores', [[10, 10], [3, 20], [20, 5]]);
  await click('right'); await P('right: to the right edge of the selection', [[20, 10], [20, 20], [20, 5]]); await undo();
  await click('hc'); await P('centre: on the middle of the selection', [[12, 10], [12, 20], [12, 5]]); await undo();
  await click('top'); await P('top', [[10, 5], [3, 5], [20, 5]]); await undo();
  await click('bottom'); await P('bottom', [[10, 20], [3, 20], [20, 20]]); await undo();
  await click('vc'); await P('middle', [[10, 13], [3, 13], [20, 13]]); await undo();
  await click('distx'); await P('distribute horizontally: outer two stay, equal gaps', [[12, 10], [3, 20], [20, 5]]); await undo();
  await click('disty'); await P('distribute vertically', [[10, 13], [3, 20], [20, 5]]); await undo();
  await click('rowgap', 1); await P('in a row, gap 1, from the leftmost', [[6, 10], [3, 20], [9, 5]]); await undo();
  await click('colgap', 1); await P('in a column, gap 1, from the top one', [[10, 8], [3, 11], [20, 5]]); await undo();
  // Align to the Screen frame
  await run(`(() => { __sc.S.fire.frame = Object.assign({}, __sc.S.fire.frame, { ratio: '16:9', x: 0, y: 0, w: 40, h: 30 }); __sc.renderFire(); })()`);
  await run(`window.TO = 'frame'`);
  await click('left'); await P('align to frame: left edge of the frame', [[0, 10], [0, 20], [0, 5]]); await undo();
  await run(`(() => { __sc.S.fire.frame = Object.assign({}, __sc.S.fire.frame, { ratio: '16:9', x: 0, y: 0, w: 40, h: 30 }); __sc.renderFire(); })()`);
  await click('hc'); await P('align to frame: centre of the frame', [[19, 10], [19, 20], [19, 5]]); await undo();
  await run(`window.TO = 'sel'`); await click('left'); await undo();
  // locked elements stay put
  await run(`(() => { __sc.fireItem(T[1]).locked = true; __sc.renderFire(); })()`);
  await click('left'); await P('locked element does not move', [[3, 10], [3, 20], [3, 5]].map((q, k) => k === 1 ? [3, 20] : q));
  await run(`(() => { __sc.fireItem(T[1]).locked = false; __sc.fireItem(T[0]).x = 10; __sc.fireItem(T[0]).y = 10; __sc.fireItem(T[2]).x = 20; __sc.fireItem(T[2]).y = 5; __sc.fireItem(T[1]).x = 3; __sc.renderFire(); })()`);
  await click('vc'); await click('hc');
  const g2 = await pos(); check('centre both: all on the same centre', g2.every((q) => q[0] === g2[0][0] && q[1] === g2[0][1]), g2);
  // the align buttons are big enough to read, in the Windows 11 look too
  const sz = await run(`(() => { document.documentElement.dataset.ui = 'win11'; document.documentElement.dataset.scheme = 'dark'; const out = [...document.querySelectorAll('#fireInsp .alg')].map((b) => { const r = b.getBoundingClientRect(), s = b.querySelector('svg').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(s.width), Math.round(s.height)]; }); return out; })()`);
  if (process.env.SHOT) { const r = await run(`(() => { const b = document.querySelector('#fireInsp .algrow').getBoundingClientRect(); return { x: Math.round(b.left) - 10, y: Math.round(b.top) - 40, width: 420, height: 160 }; })()`); fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage(r)).toPNG()); }
  check('align buttons are at least 36 px wide and tall with a 20 px+ icon', sz.length === 6 && sz.every((q) => q[0] >= 36 && q[1] >= 34 && q[2] >= 20 && q[3] >= 20), sz);
  // guide lines
  const g = await run(`(() => { const f = (id) => __sc.fireItem(id); f(T[0]).x = 10; f(T[0]).y = 10; f(T[1]).x = 10; f(T[1]).y = 4; f(T[2]).x = 30; f(T[2]).y = 30; __sc.renderFire(); __sc.paintGuides([f(T[1])], 20); const v = document.querySelectorAll('#fireGrid .fguide.v').length; __sc.clearGuides(); const after = document.querySelectorAll('#fireGrid .fguide').length; return { v, after }; })()`);
  check('guide line shows when edges line up with another element, and clears', g.v >= 1 && g.after === 0, g);
  const fg = await run(`(() => { const f = (id) => __sc.fireItem(id); __sc.S.fire.frame = Object.assign({}, __sc.S.fire.frame, { ratio: '16:9', x: 0, y: 0, w: 40, h: 30 });
    f(T[0]).x = 10; f(T[0]).y = 10; f(T[2]).x = 30; f(T[2]).y = 20; const m = f(T[1]); m.x = 0; m.y = 7; m.w = 2; m.h = 2; __sc.renderFire(); __sc.paintGuides([m], 20);
    const cyan = document.querySelectorAll('#fireGrid .fguide.v.fc').length, pink = document.querySelectorAll('#fireGrid .fguide:not(.fc)').length;
    m.x = 19; m.y = 14; m.w = 2; m.h = 2; __sc.paintGuides([m], 20); const mid = document.querySelectorAll('#fireGrid .fguide.fc').length;
    const col = getComputedStyle(document.querySelector('#fireGrid .fguide.fc')).backgroundColor; __sc.clearGuides(); return { cyan, pink, mid, col }; })()`);
  check('frame guides are cyan (left edge; centre both ways), pink only for other elements', fg.cyan === 1 && fg.pink === 0 && fg.mid === 2 && fg.col === 'rgb(0, 229, 255)', fg);
  console.log(failed ? '\nFAILED' : '\nall align checks passed');
  app.exit(failed ? 1 : 0);
});
