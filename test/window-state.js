'use strict';
// The main window keeps its state (maximized / size) when you switch view (TC Cue <-> Surface / TC Timeline)
//   xvfb-run -a npx electron --no-sandbox test/window-state.js --panel --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
// no window manager under xvfb: fake maximise so the saved state can be checked
BrowserWindow.prototype.isMaximized = function () { return !!this.__max; };
BrowserWindow.prototype.maximize = function () { this.__max = true; };
BrowserWindow.prototype.unmaximize = function () { this.__max = false; };
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const main = () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible())[0];
app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !main(); i++) await sleep(500);
  await sleep(1500);
  let w = main(); w.maximize(); await sleep(600);
  check('window is maximized to start', w.isMaximized());
  await w.webContents.executeJavaScript(`window.native.modeGo('cue')`); await sleep(3500);
  let w2 = main();
  check('after switching to TC Cue it is a new window, still maximized', w2 !== w && w2.isMaximized(), { same: w2 === w });
  w2.unmaximize(); await sleep(400); w2.setSize(1200, 760); await sleep(700);
  await w2.webContents.executeJavaScript(`window.native.modeGo('panel')`); await sleep(3500);
  const w3 = main();
  check('back to Surface: not maximized, same size as before', !w3.isMaximized() && Math.abs(w3.getNormalBounds().width - 1200) < 4 && Math.abs(w3.getNormalBounds().height - 760) < 4, w3.getNormalBounds());
  console.log(failed ? '\nFAILED' : '\nall window-state checks passed');
  app.exit(failed ? 1 : 0);
});
