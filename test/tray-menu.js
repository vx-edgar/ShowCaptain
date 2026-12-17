'use strict';
// Tray menu: 4 modes (active one bold) + Exit; choosing a mode switches the window. Screenshots go to $SHOT_DIR when set.
//   xvfb-run -a npx electron --no-sandbox test/tray-menu.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
process.env.SC_TRAY_TEST = '1'; process.env.SC_TRAY_KEEP = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 60 && !(w = BrowserWindow.getAllWindows().find((x) => x.isVisible())); i++) await sleep(500);
  await sleep(1500);
  const T = app.__scTray, shot = process.env.SHOT_DIR;
  const modeNow = () => BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.getTitle().startsWith('Show Captain')).getTitle().replace('Show Captain — ', '');
  const bounds = { x: 1180, y: 740, width: 32, height: 32 };
  for (const [mac, light] of [[false, false], [false, true], [true, false], [true, true]]) {
    const m = T.openTrayMenu({ mac, light, cur: 'panel', bounds: mac ? { x: 1100, y: 0, width: 24, height: 24 } : bounds });
    await sleep(900);
    const txt = await m.webContents.executeJavaScript(`[...document.querySelectorAll('button')].map(b => b.textContent + (getComputedStyle(b).fontWeight >= 600 ? '*' : ''))`);
    check('menu ' + (mac ? 'mac ' : 'win ') + (light ? 'light' : 'dark'), JSON.stringify(txt) === JSON.stringify(['TC Cue', 'TC Timeline', 'Surface*', 'Schedule', mac ? 'Quit Show Captain' : 'Exit']), txt);
    if (shot) { fs.mkdirSync(shot, { recursive: true }); const img = await m.webContents.capturePage(); fs.writeFileSync(path.join(shot, `tray-menu-${mac ? 'mac' : 'win'}-${light ? 'light' : 'dark'}.png`), img.toPNG()); }
    m.close(); await sleep(200);
  }
  T.switchMode('timeline'); await sleep(1200);
  check('Timeline picked: main window shows timeline', modeNow() === 'TC Timeline', modeNow());
  T.switchMode('cue'); await sleep(3500);
  check('TC Cue picked (other page): window switched', BrowserWindow.getAllWindows().some((x) => !x.isDestroyed() && x.webContents.getURL().includes('renderer-basic')));
  console.log(failed ? '\nFAILED' : '\nall tray-menu checks passed'); app.exit(failed ? 1 : 0);
});
setTimeout(() => { console.log('FAIL  timeout'); app.exit(1); }, 90000);
