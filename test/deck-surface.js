'use strict';
// Stream Deck: "On Surface" checkbox on Add and per device; hidden deck is not drawn in Show mode
//   xvfb-run -a npx electron --no-sandbox test/deck-surface.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  check('Add layout has an On Surface checkbox', await run(`!!document.querySelector('#deckPop #dkAddVis')`));
  const model = await run(`[...__sc.DECK_MODELS.keys()][0]`);
  await run(`(() => { const c = document.querySelector('#dkAddVis'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await run(`__sc.addDeckItem('${model}', '')`); await sleep(300);
  check('a deck added with the box off starts hidden', await run(`__sc.S.fire.items.find((i) => i.kind === 'deck').hidden === true`));
  await run(`__sc.fireSel = __sc.S.fire.items.find((i) => i.kind === 'deck').id; __sc.renderFire()`); await sleep(300);
  check('deck Properties has Show on the Surface (unticked)', await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="visible"]'); return !!c && !c.checked; })()`));
  await run(`(() => { const c = document.querySelector('#fireInsp [data-ff="visible"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  check('ticking it shows the deck again', await run(`!__sc.S.fire.items.find((i) => i.kind === 'deck').hidden`));
  console.log(failed ? '\nFAILED' : '\nall deck-surface checks passed');
  app.exit(failed ? 1 : 0);
});
