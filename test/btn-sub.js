'use strict';
// "Show what it runs": the small line under a button's label is off by default, a Properties tick turns it on (PC + remote layout).
//   xvfb-run -a npx electron --no-sandbox test/btn-sub.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-sub-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible()), run = (js) => win.webContents.executeJavaScript(js);
  await run(`__sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.addFireItem('button'); __sc.addFireItem('macro'); 0`); await sleep(300);
  const ids = await run(`__sc.S.fire.items.slice(-2).map((i) => i.id)`);
  const subs = () => run(`(() => { const L = __sc.remoteLayoutPayload().layout, it = L.pages.flatMap((p) => p.items || []).concat(L.items || []); return ${JSON.stringify(ids)}.map((id) => [!!document.querySelector('.fitem[data-id="' + id + '"] .fsub'), ((JSON.stringify(L).match(new RegExp('"id":"' + id + '"[^}]*"sub":"([^"]*)"')) || [])[1]) || '']); })()`);
  let s = await subs();
  check('new button and macro: no "what it runs" line, on the PC or the remote', s.every(([pc, r]) => !pc && !r), s);
  check('Design and Function start folded on a new element', await run(`(() => { __sc.fireSel = '${ids[0]}'; __sc.renderFire(); const d = [...document.querySelectorAll('#fireInsp details.isec')]; return d.length === 2 && d.every((x) => !x.open); })()`));
  for (const id of ids) { await run(`(() => { __sc.fireSel = '${id}'; __sc.renderFire(); const c = document.querySelector('#fireInsp [data-ff=showSub]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(150); }
  s = await subs();
  check('ticking "Show what it runs" shows it on both', s.every(([pc, r]) => pc && r), s);
  check('the setting is kept in the project', await run(`__sc.S.fire.items.slice(-2).every((i) => i.showSub === true)`));
  console.log(failed ? 'FAILED' : 'PASS btn-sub'); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
