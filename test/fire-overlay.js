'use strict';
// Surface Edit: Elements list and Properties float over the Surface and can be hidden (the Surface never resizes)
//   xvfb-run -a npx electron --no-sandbox test/fire-overlay.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show();
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const sc = __sc; sc.S.ui.page = 'fire'; sc.S.ui.fireEdit = true; sc.setPage('fire'); sc.addFireItem('button'); sc.renderFire(); })()`); await sleep(500);
  const sw = () => run(`document.querySelector('#fireScroll').getBoundingClientRect().width`);
  const w0 = await sw();
  check('Elements and Properties float over the Surface (they are positioned on top)', await run(`getComputedStyle(document.querySelector('#fireListDock')).position === 'absolute' && getComputedStyle(document.querySelector('#fireInspDock')).position === 'absolute'`));
  await run(`document.querySelector('#fireLHide').click()`); await sleep(250);
  check('hiding the Elements list does not resize the Surface', Math.abs((await sw()) - w0) < 1 && await run(`getComputedStyle(document.querySelector('#fireListDock')).display === 'none' && getComputedStyle(document.querySelector('#fireLTab')).display !== 'none'`), [w0, await sw()]);
  await run(`document.querySelector('#fireRHide').click()`); await sleep(250);
  check('hiding Properties does not resize it either', Math.abs((await sw()) - w0) < 1 && await run(`getComputedStyle(document.querySelector('#fireInspDock')).display === 'none'`));
  await run(`document.querySelector('#fireLTab').click(); document.querySelector('#fireRTab').click()`); await sleep(250);
  check('the edge tabs bring them back', await run(`getComputedStyle(document.querySelector('#fireListDock')).display !== 'none' && getComputedStyle(document.querySelector('#fireInspDock')).display !== 'none'`) && Math.abs((await sw()) - w0) < 1);
  if (process.env.SHOT) require('fs').writeFileSync(process.env.SHOT, (await win.webContents.capturePage()).toPNG());
  console.log(failed ? '\nFAILED' : '\nall fire-overlay checks passed');
  app.exit(failed ? 1 : 0);
});
