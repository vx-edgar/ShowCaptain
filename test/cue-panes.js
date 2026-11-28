'use strict';
// TC Cue: panes can be resized with the splitters, layouts save (Alt+1) / recall (Ctrl+1) and are written into the project
//   xvfb-run -a npx electron --no-sandbox test/cue-panes.js --cue --sc-test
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
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900); win.show(); win.focus();
  const wc = win.webContents, run = (js) => wc.executeJavaScript(js);
  const W = () => run(`document.querySelector('.col-out').getBoundingClientRect().width`);
  const drag = async (sel, dx, dy) => {
    const r = await run(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
    wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y }); wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) { wc.sendInputEvent({ type: 'mouseMove', x: r.x + dx * i / 6, y: r.y + dy * i / 6, modifiers: ['leftButtonDown'] }); await sleep(30); }
    wc.sendInputEvent({ type: 'mouseUp', x: r.x + dx, y: r.y + dy, button: 'left', clickCount: 1 }); await sleep(300);
  };
  const key = async (code, mods) => { wc.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: mods }); wc.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: mods }); await sleep(250); };
  check('splitters are there', await run(`['#splitO', '#splitC', '#splitS'].every((s) => !!document.querySelector(s))`));
  const w0 = await W();
  await drag('#splitO', -120, 0);
  const w1 = await W();
  check('dragging the splitter left makes the outputs column wider', w1 > w0 + 80, [w0, w1]);
  const c0 = await run(`document.querySelector('.panel.clock').getBoundingClientRect().height`);
  await drag('#splitC', 0, 40);
  const c1 = await run(`document.querySelector('.panel.clock').getBoundingClientRect().height`);
  check('dragging the clock splitter down makes the clock pane taller', c1 > c0 + 25, [c0, c1]);
  await key('1', ['alt']);
  check('Alt+1 saves the layout', await run(`!!document.querySelector('#layoutList .lay-row[data-i="0"]:not(.empty)')`));
  await run(`document.querySelector('#splitO').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await sleep(300);
  const w2 = await W();
  check('double-click resets the width', Math.abs(w2 - w0) < 4, [w0, w2]);
  await key('1', ['control']);
  const w3 = await W();
  check('Ctrl+1 brings the saved layout back', Math.abs(w3 - w1) < 4, [w1, w3]);
  check('TC Cue also has the ? button (user guide) in the status bar', await run(`!!document.querySelector('.statusbar #helpBtn')`));
  console.log(failed ? '\nFAILED' : '\nall cue-panes checks passed');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await wc.capturePage()).toPNG());
  app.exit(failed ? 1 : 0);
});
