'use strict';
// Help > Check for updates: up to date, update found (installed copy and download-page-only), no connection
//   xvfb-run -a npx electron --no-sandbox test/update-ui.js --panel --sc-test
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
  const open = async (reply) => {
    process.env.SC_UPDATE_FAKE = JSON.stringify(reply); await run(`document.querySelector('[data-cmd="update"]').click()`); await sleep(400);
    return run(`(document.querySelector('.update-modal') || {}).innerText || ''`);
  };
  const close = async () => { await run(`document.querySelector('.update-modal') && document.querySelector('.update-modal').parentNode.remove()`); };
  check('Help has Check for updates', await run(`!!document.querySelector('[data-cmd="update"]')`));
  let t = await open({ status: 'current' }); check('up to date message', /up to date/i.test(t), t); await close();
  t = await open({ status: 'error', message: 'offline' }); check('no connection message', /Could not reach GitHub/.test(t), t); await close();
  t = await open({ status: 'new', version: '9.9.9', run: 5, canInstall: false }); check('portable/Mac: only a download page button', /9\.9\.9/.test(t) && /Download page/.test(t) && !/Download and install/.test(t), t);
  await run(`[...document.querySelectorAll('.update-modal button')].find((b) => /Download page/.test(b.textContent)).click()`); await sleep(100);
  check('Download page button closes the box', await run(`!document.querySelector('.update-modal')`));
  t = await open({ status: 'new', version: '9.9.9', run: 5, canInstall: true, size: 3145728 }); check('installed copy: offers download and install, settings stay', /Download and install/.test(t) && /3 MB/.test(t) && /settings and projects stay/.test(t), t);
  await run(`document.querySelector('.update-modal').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(100);
  check('Escape closes it', await run(`!document.querySelector('.update-modal')`));
  console.log(failed ? 'FAILED' : 'ALL OK'); app.exit(failed ? 1 : 0);
});
