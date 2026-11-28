'use strict';
// Edit > Defaults: new buttons start with the saved label position / sizes; old ones stay as they were
//   xvfb-run -a npx electron --no-sandbox test/defaults.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', defaults: { lpos: 'top', lsz: 20, isz: 40, lpd: 6, bw: 3, bh: 2 } }));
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
  await run(`document.querySelector('#editMenu [data-cmd="defaults"]').click()`); await sleep(300);
  check('Defaults window opens', await run(`!!document.querySelector('.modal [data-d="lsz"]')`));
  await run(`(() => { const e = document.querySelector('.modal [data-d="lsz"]'); e.value = 12; e.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.modal [data-x="ok"]').click(); })()`); await sleep(200);
  check('the first button keeps its own size, the setting changed', (await run(`__sc.S.fire.items[0].lsz`)) === 20 && (await run(`__sc.S.defaults.lsz`)) === 12);
  console.log(failed ? '\nFAILED' : '\nall defaults checks passed');
  app.exit(failed ? 1 : 0);
});
