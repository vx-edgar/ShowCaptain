'use strict';
// Help > About (version, creator, GitHub) and the bigger Keyboard shortcuts dialog
//   xvfb-run -a npx electron --no-sandbox test/about.js --panel --sc-test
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
  await run(`document.querySelector('[data-cmd="about"]').click()`); await sleep(400);
  const txt = await run(`(document.querySelector('.about-modal') || {}).innerText || ''`);
  const ver = require('../package.json').scLabel || require('../package.json').version;
  check('About shows the version from the app', txt.includes('Version ' + ver), txt.slice(0, 60));
  check('About says created by Edgar Pulido and shows the GitHub link', txt.includes('Edgar Pulido') && txt.includes('github.com/vx-edgar'));
  await run(`document.querySelector('.about-modal .modal-actions button').click()`); await sleep(150);
  check('Close works', await run(`!document.querySelector('.about-modal')`));
  await run(`document.querySelector('[data-cmd="keys"]').click()`); await sleep(300);
  const w = await run(`document.querySelector('.keys-modal').getBoundingClientRect().width`);
  check('Keyboard shortcuts dialog is bigger (over 900 px wide)', w > 900, w);
  console.log(failed ? '\nFAILED' : '\nall about checks passed');
  app.exit(failed ? 1 : 0);
});
