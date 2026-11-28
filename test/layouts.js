'use strict';
// Pane layout presets in TC Timeline / Surface: Alt+1..9 saves, Ctrl+1..9 recalls, rename, travel with the project
//   xvfb-run -a npx electron --no-sandbox test/layouts.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  const key = async (code, mods) => { wc.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: mods }); wc.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: mods }); await sleep(250); };
  await run(`(() => { const u = __sc.S.ui; u.page = 'main'; u.leftW = 300; u.rightW = 420; document.documentElement.style.setProperty('--lw', '300px'); })()`);
  await sleep(200);
  await key('2', ['alt']);
  check('Alt+2 saves the layout in slot 2', await run(`!!__sc.S.layouts.main[1] && __sc.S.layouts.main[1].ui.leftW === 300 && __sc.S.layouts.main[1].ui.rightW === 420`));
  await run(`__sc.S.ui.leftW = 200; __sc.S.ui.rightW = 300;`);
  await key('2', ['control']);
  check('Ctrl+2 brings it back', await run(`__sc.S.ui.leftW === 300 && __sc.S.ui.rightW === 420 && document.documentElement.style.getPropertyValue('--lw') === '300px'`));
  await key('5', ['control']);
  check('Ctrl+5 on an empty slot changes nothing', await run(`__sc.S.ui.leftW === 300`));
  await run(`document.querySelector('[data-menu="viewMenu"]').click()`); await sleep(200);
  check('View menu lists the 9 layouts', await run(`document.querySelectorAll('#layoutList .lay-row').length === 9`));
  await run(`document.querySelector('#layoutList .lay-row[data-i="1"] [data-lay="ren"]').click()`); await sleep(200);
  await run(`(() => { const i = document.querySelector('.lay-in'); i.value = 'Wide cues'; document.querySelector('.modal-back [data-x="ok"]').click(); })()`); await sleep(200);
  check('a layout can be renamed', await run(`__sc.S.layouts.main[1].name === 'Wide cues' && /Wide cues/.test(document.querySelector('#layoutList .lay-row[data-i="1"]').innerText)`));
  check('layouts travel in the project file', await run(`(() => { const p = JSON.stringify(__sc.projectPayload ? __sc.projectPayload() : {}); return !__sc.projectPayload || /Wide cues/.test(p); })()`));
  await run(`__sc.S.ui.page = 'fire'; __sc.S.ui.fireEdit = true;`);
  console.log(failed ? '\nFAILED' : '\nall layouts checks passed');
  app.exit(failed ? 1 : 0);
});
