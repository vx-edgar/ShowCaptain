'use strict';
// Edit > Defaults: new buttons start with the saved label position / sizes; old ones stay as they were
//   xvfb-run -a npx electron --no-sandbox test/defaults.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', defaults: { lpos: 'top', lsz: 20, isz: 40, lpd: 6, bw: 3, bh: 2, lposO: 'bottom', col: '#ff8800', trans: 50, bmode: 'toggle', fw: 7, fh: 2, tsz: 40, tbold: true, talign: 'left', sv: false } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  check('Edit menu has Defaults', await run(`!!document.querySelector('#editMenu [data-cmd="defaults"]')`));
  const it = await run(`(() => { const n0 = __sc.S.fire.items.length; __sc.addFireItem('button'); const it = __sc.S.fire.items[n0]; return { lpos: it.lpos, lsz: it.lsz, isz: it.isz, lpd: it.lpd, w: it.w / (__sc.S.fire.grid || 1), kind: it.kind }; })()`);
  check('new button copies the saved defaults', it.lpos === 'top' && it.lsz === 20 && it.isz === 40 && it.lpd === 6, it);
  const o = await run(`(() => { const n0 = __sc.S.fire.items.length; ['slider', 'knob', 'icon', 'text'].forEach((k) => __sc.addFireItem(k)); const a = __sc.S.fire.items.slice(n0), b = __sc.S.fire.items[n0 - 1]; return { b: { color: b.color, trans: b.trans, mode: b.mode }, sl: { lpos: a[0].lpos, w: a[0].w, h: a[0].h, sv: a[0].showValue, color: a[0].color }, kn: { lpos: a[1].lpos }, ic: { lpos: a[2].lpos }, tx: { size: a[3].size, bold: a[3].bold, align: a[3].align } }; })()`);
  check('other defaults reach new elements', o.b.color === '#ff8800' && o.b.trans === 50 && o.b.mode === 'toggle' && o.sl.lpos === 'bottom' && o.sl.sv === false && o.kn.lpos === 'bottom' && o.ic.lpos === 'bottom' && o.tx.size === 40 && o.tx.bold === true && o.tx.align === 'left', o);
  await sleep(200);
  const gap = await run(`(() => { const f = document.querySelector('.fslider.lbl-bot'), k = document.querySelector('.fknob.lbl-bot'); if (!f || !k) return null; const r = (e) => { const b = e.getBoundingClientRect(), l = e.querySelector('.flabel').getBoundingClientRect(); return l.top - b.bottom; }; return { f: r(f), k: r(k) }; })()`);
  check('fader and knob labels sit below their box', !!gap && gap.f >= 0 && gap.k >= 0, gap);
  await run(`document.querySelector('#editMenu [data-cmd="defaults"]').click()`); await sleep(300);
  check('Defaults window opens', await run(`!!document.querySelector('.dflback [data-d="lsz"]')`));
  await run(`(() => { const e = document.querySelector('.dflback [data-d="lsz"]'); e.value = 12; e.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.dflback [data-x="ok"]').click(); })()`); await sleep(200);
  check('the first button keeps its own size, the setting changed', (await run(`__sc.S.fire.items[0].lsz`)) === 20 && (await run(`__sc.S.defaults.lsz`)) === 12);
  await run(`document.querySelector('#editMenu [data-cmd="defaults"]').click()`); await sleep(400);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall defaults checks passed');
  app.exit(failed ? 1 : 0);
});
