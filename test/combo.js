'use strict';
// Long pick-lists (PJLink commands ...) have a fixed height and scroll
//   xvfb-run -a npx electron --no-sandbox test/combo.js --panel --sc-test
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
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(420, 900); win.show();
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:20px;bottom:30px;width:300px;z-index:99999';
    d.innerHTML = '<input id="tcombo" type="text" list="tlist" style="width:100%"><datalist id="tlist">' + Array.from({ length: 300 }, (_, i) => '<option value="INPT ' + i + '"></option>').join('') + '</datalist>'; document.body.appendChild(d); })()`);
  const r = await run(`(() => { const b = document.getElementById('tcombo').getBoundingClientRect(); return { x: Math.round(b.left + 40), y: Math.round(b.top + b.height / 2) }; })()`);
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y }); wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 }); wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await sleep(300);
  const m = await run(`(() => { const b = document.querySelector('.ccombo'); return b ? { n: b.querySelectorAll('[data-v]').length, sh: b.scrollHeight, ch: b.clientHeight, ov: getComputedStyle(b).overflowY, top: b.getBoundingClientRect().top } : null; })()`);
  check('the list opens', !!m && m.n === 300, m);
  check('it is shorter than its content and scrolls', !!m && m.ch < m.sh && /auto|scroll/.test(m.ov) && m.top >= 0, m);
  await run(`document.querySelector('.ccombo').scrollTop = 4000`);
  check('it can be scrolled to the end', await run(`document.querySelector('.ccombo').scrollTop > 1000`));
  await run(`document.querySelector('.ccombo').scrollTop = 0`);
  await run(`(() => { const row = document.querySelector('.ccombo [data-v="INPT 7"]'); row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); })()`);
  await sleep(100);
  check('picking an item fills the box and closes the list', await run(`document.getElementById('tcombo').value === 'INPT 7' && !document.querySelector('.ccombo')`));
  console.log(failed ? '\nFAILED' : '\nall combo checks passed');
  app.exit(failed ? 1 : 0);
});
