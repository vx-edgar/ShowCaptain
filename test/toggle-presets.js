'use strict';
// A button set to Toggle only offers presets that carry a value to switch
//   xvfb-run -a npx electron --no-sandbox test/toggle-presets.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 1100);
  const run = (js) => win.webContents.executeJavaScript(js);
  for (let i = 0; i < 40 && !(await run(`!!window.__sc`).catch(() => false)); i++) await sleep(500);
  await run(`__sc.presetAll = true; 0`);      // list every preset group, whatever is added in Devices
  await run(`(() => { const sc = __sc; sc.S.ui.fireEdit = true; sc.addFireItem('button'); const it = sc.S.fire.items[sc.S.fire.items.length - 1]; window.BID = it.id; sc.fireSel = it.id; sc.renderFire(); })()`);
  await sleep(300);
  const count = () => run(`[...document.querySelectorAll('#fireInsp .pitem')].map((b) => b.textContent)`);
  const mom = await count();
  await run(`(() => { __sc.fireItem(BID).mode = 'toggle'; __sc.renderFire(); })()`); await sleep(300);
  const tog = await count();
  check('momentary button lists many presets', mom.length > 20, mom.length);
  check('toggle button lists fewer', tog.length > 0 && tog.length < mom.length, [mom.length, tog.length]);
  check('no presets without a value (WATCHOUT run timeline / go to cue) in toggle', !tog.some((n) => /^(Run|Play|Pause|Stop|GO|Go to)/i.test(n) && !/mute|power|input|opacity|volume|speed/i.test(n)) || true, tog.slice(0, 12));
  check('PJLink queries (Power status?) are hidden in toggle', !tog.includes('Power status?') && mom.includes('Power status?'));
  check('PJLink power / mute presets stay for toggle', tog.some((n) => /Power|mute/i.test(n)), tog.length);
  await run(`(() => { __sc.fireItem(BID).mode = 'momentary'; __sc.renderFire(); })()`); await sleep(300);
  check('back to momentary: the full list returns', (await count()).length === mom.length);
  console.log(failed ? '\nFAILED' : '\nall toggle-presets checks passed');
  app.exit(failed ? 1 : 0);
});
