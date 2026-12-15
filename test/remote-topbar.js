'use strict';
// The remote's page bar is 4.8 % of the screen height at any size; the top bar keeps its own size
//   xvfb-run -a npx electron --no-sandbox test/remote-topbar.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18799;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const main = BrowserWindow.getAllWindows()[0], mrun = (js) => main.webContents.executeJavaScript(js);
  await mrun(`__sc.firePageAct('add')`); await sleep(400);
  const rw = new BrowserWindow({ show: true, width: 1024, height: 768, useContentSize: true });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  const m = async () => rrun(`(() => ({ vh: innerHeight, h: document.querySelector('header').getBoundingClientRect().height, p: document.querySelector('#pages').getBoundingClientRect().height, tc: parseFloat(getComputedStyle(document.querySelector('#tc')).fontSize) }))()`);
  const a = await m();
  check('top bar has its own size (not scaled with the screen)', a.h > 30 && a.h < 70, a);
  check('page bar is about 4.8 % of the screen too', Math.abs(a.p / a.vh - 0.048) < 0.006, a);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await rw.webContents.capturePage()).toPNG());
  rw.setContentSize(1600, 1200); await sleep(800);
  const b = await m();
  check('bigger screen: the top bar stays the same, the page bar keeps its 4.8 %', Math.abs(b.h - a.h) < 2 && b.tc === a.tc && Math.abs(b.p / b.vh - 0.048) < 0.006, b);
  const top = () => rrun(`(() => { const h = document.querySelector('header'), cs = getComputedStyle(h), v = (q) => getComputedStyle(document.querySelector(q)).display !== 'none'; return { bg: cs.backgroundColor, line: cs.borderBottomWidth, dev: v('#dmBtn'), tc: v('#tc'), pill: v('#pill'), lbl: v('#lbl'), brand: v('header .brand'), lock: v('#lockBtn') }; })()`);
  const t1 = await top();
  check('no grey top bar and no Devices button; the timecode shows by default', t1.bg === 'rgba(0, 0, 0, 0)' && t1.line === '0px' && !t1.dev && t1.tc && t1.pill && t1.lock, t1);
  await mrun(`(() => { const c = document.querySelector('#firePages [data-pa=tcbar]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); 0 })()`); await sleep(1200);
  const t2 = await top();
  check('"Timecode in Show window and remote" off: name, timecode, state and status hide; Lock stays', !t2.tc && !t2.pill && !t2.lbl && !t2.brand && t2.lock, t2);
  check('the setting is saved with the project', await mrun(`__sc.S.fire.tcbar === false`));
  console.log(failed ? '\nFAILED' : '\nall remote-topbar checks passed');
  app.exit(failed ? 1 : 0);
});
