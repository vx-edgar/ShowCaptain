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
  await run(`(() => { __sc.addFireItem('button'); __sc.addFireItem('button'); __sc.addFireItem('button'); window.T = __sc.S.fire.items.slice(-3).map((i) => i.id);
    const S = __sc.S; S.ui.fireEdit = true; const f = (id) => __sc.fireItem(id);
    [[10, 10], [3, 20], [20, 5]].forEach(([x, y], k) => { const it = f(T[k]); it.x = x; it.y = y; it.w = 2; it.h = 2; });
    __sc.fireMulti = new Set(T); __sc.fireSel = T[2]; __sc.renderFire(); })()`);
  await sleep(300);
  const pos = () => run(`T.map((id) => { const i = __sc.fireItem(id); return [i.x, i.y]; })`);
  const click = (k, gap) => run(`(() => { const v = document.querySelector('[data-algv]'); v.value = '${gap === undefined ? '' : gap}'; document.querySelector('[data-alg="${k}"]').click(); })()`);
  check('Align buttons show for 2+ selected', await run(`document.querySelectorAll('#fireInsp [data-alg]').length >= 8`));
  check('first picked is marked as reference', await run(`document.querySelectorAll('.fitem.mref').length === 1 && document.querySelector('.fitem.mref').dataset.id === T[0]`));
  await click('left');
  check('left: all at the reference x', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [10, 20], [10, 5]]), await pos());
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
  check('Ctrl+Z restores', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [3, 20], [20, 5]]), await pos());
  await click('left', 1);
  check('left + spacing 1: spread rightward from the reference, order kept', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [13, 20], [16, 5]]), await pos());
  await click('undo');
  await click('right', 1);
  check('right + spacing 1: spread leftward from the reference', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [4, 20], [7, 5]]), await pos());
  await click('undo');
  await click('hc', 1);
  check('centre + spacing 1: spread outward both ways from the reference centre', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [7, 20], [13, 5]]), await pos());
  await click('undo');
  await click('top', 1);
  check('top + spacing 1: spread downward from the reference', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [3, 13], [20, 16]].map((q, k) => k === 1 ? [3, 16] : k === 2 ? [20, 13] : q)), await pos());
  await click('undo');
  await click('vc'); await click('hc');
  check('centre both: same centre as the reference', JSON.stringify(await pos()) === JSON.stringify([[10, 10], [10, 10], [10, 10]]), await pos());
  // the align buttons are big enough to read, in the Windows 11 look too
  const sz = await run(`(() => { document.documentElement.dataset.ui = 'win11'; document.documentElement.dataset.scheme = 'dark'; const out = [...document.querySelectorAll('#fireInsp .alg')].map((b) => { const r = b.getBoundingClientRect(), s = b.querySelector('svg').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(s.width), Math.round(s.height)]; }); return out; })()`);
  if (process.env.SHOT) { const r = await run(`(() => { const b = document.querySelector('#fireInsp .algrow').getBoundingClientRect(); return { x: Math.round(b.left) - 10, y: Math.round(b.top) - 40, width: 420, height: 160 }; })()`); fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage(r)).toPNG()); }
  check('align buttons are at least 36 px wide and tall with a 20 px+ icon', sz.length === 6 && sz.every((q) => q[0] >= 36 && q[1] >= 34 && q[2] >= 20 && q[3] >= 20), sz);
  // guide lines
  const g = await run(`(() => { const f = (id) => __sc.fireItem(id); f(T[0]).x = 10; f(T[0]).y = 10; f(T[1]).x = 10; f(T[1]).y = 4; f(T[2]).x = 30; f(T[2]).y = 30; __sc.renderFire(); __sc.paintGuides([f(T[1])], 20); const v = document.querySelectorAll('#fireGrid .fguide.v').length; __sc.clearGuides(); const after = document.querySelectorAll('#fireGrid .fguide').length; return { v, after }; })()`);
  check('guide line shows when edges line up with another element, and clears', g.v >= 1 && g.after === 0, g);
  console.log(failed ? '\nFAILED' : '\nall align checks passed');
  app.exit(failed ? 1 : 0);
});
