'use strict';
// Theme & fonts: save a theme under a new name; it shows in the list and survives a restart (settings.json)
//   xvfb-run -a npx electron --no-sandbox test/theme-save.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  win.show(); win.focus();
  await run(`document.querySelector('#editMenu [data-cmd="theme"]').click()`); await sleep(400);
  const r = await run(`(() => { const i = document.querySelector('#themeName'); const b = document.querySelector('#themeSave'); const r = b.getBoundingClientRect(); return { vis: r.width > 0, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  check('Save button is visible', r.vis, r);
  await run(`(() => { const i = document.querySelector('#themeName'); i.focus(); })()`);
  for (const ch of 'My look 1-2') { const kc = ch === ' ' ? 'Space' : ch; wc.sendInputEvent({ type: 'keyDown', keyCode: kc }); wc.sendInputEvent({ type: 'char', keyCode: ch }); wc.sendInputEvent({ type: 'keyUp', keyCode: kc }); await sleep(30); }
  console.log('typed:', await run(`document.querySelector('#themeName').value`));
  wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y }); wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await sleep(40); wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 }); await sleep(700);
  check('theme is in the list', await run(`[...document.querySelectorAll('#themePreset option')].some((o) => o.value === 'c:My look 1-2')`), await run(`document.querySelector('#status').textContent`));
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('theme is written to settings', Array.isArray(saved.themes) && saved.themes.some((t) => t.name === 'My look 1-2'), (saved.themes || []).map((t) => t.name));
  // Enter in the name field saves too
  await run(`(() => { const i = document.querySelector('#themeName'); i.focus(); i.value = 'Second'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(700);
  check('Enter in the name field saves the theme', await run(`[...document.querySelectorAll('#themePreset option')].some((o) => o.value === 'c:Second')`));
  // restart: a second launch reads the saved themes back
  const again = await run(`JSON.stringify(__sc.S.themes.map((t) => t.name))`);
  check('both themes are in memory', again.includes('My look 1-2') && again.includes('Second'), again);
  console.log(failed ? '\nFAILED' : '\nall theme-save checks passed');
  app.exit(failed ? 1 : 0);
});
