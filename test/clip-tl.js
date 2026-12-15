'use strict';
// Headless test for copy / cut / paste of cues and markers:
//   xvfb-run -a npx electron --no-sandbox test/clip-tl.js --timeline --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const miniCfgs = [];
ipcMain.on('mini:config', (_e, c) => miniCfgs.push(c && c.auto));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  await run(`(() => { const S = __sc.S; S.cues = [0, 1].map((n) => ({ id: 'c' + n, name: 'Cue ' + (n + 1), mode: 'native', start: '0' + (n + 1) + ':00:00:00', end: '0' + (n + 1) + ':00:30:00', onEnd: 'stop', gotoCue: 0, file: null, dur: 0, markers: [] })); __sc.renderTimeline(); })()`);
  const key = (k) => run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, ctrlKey: true, bubbles: true, cancelable: true }))`);
  // ---- cues
  await run(`document.querySelectorAll('.cue-item')[0].click()`); await sleep(200);
  await key('c'); await sleep(300);
  check('copy puts a cue on the clipboard', /showcaptain-clip/.test(await run(`window.native.clipRead()`)));
  await key('v'); await sleep(400);
  const cues = await run(`__sc.S.cues.map((c) => c.name)`);
  check('paste inserts after the selected cue', cues.length === 3 && cues[1] === 'Cue 1 copy', cues);
  await key('d'); await sleep(300);
  check('Ctrl+D duplicates the cue', (await run(`__sc.S.cues.length`)) === 4);
  await run(`document.querySelectorAll('.cue-item')[1].click()`); await sleep(200);
  await key('x'); await sleep(300);
  check('Ctrl+X removes the cue', (await run(`__sc.S.cues.length`)) === 3);
  // ---- markers
  await run(`(() => { const S = __sc.S; S.cues[0].markers = []; __sc.addMarker(0); __sc.addMarker(0); const m = S.cues[0].markers; m[0].offset = 2; m[1].offset = 5; m[0].name = 'M1'; m[1].name = 'M2'; __sc.renderTimeline(); })()`);
  await sleep(300);
  const hit = (k, mods) => run(`(() => { const el = document.querySelectorAll('.lane-track .mk')[${k}]; const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 1, clientY: r.top + 5, ${mods} })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await hit(0, ''); await hit(1, 'ctrlKey: true');
  await key('c'); await sleep(300);
  const c = await run(`window.native.clipRead()`);
  check('copy puts two markers on the clipboard', /"kind":"markers"/.test(c) && JSON.parse(c).data.markers.length === 2);
  await run(`__sc.S.cues[0].markers = __sc.S.cues[0].markers.slice(0, 0); __sc.renderTimeline()`);
  await run(`document.querySelectorAll('.cue-item')[0].click()`); await sleep(200);
  await key('v'); await sleep(400);
  const mk = await run(`__sc.S.cues[0].markers.map((m) => [m.name, m.offset])`);
  check('paste adds both markers', mk.length === 2, mk);
  check('spacing kept (3 s apart)', mk.length === 2 && Math.abs((mk[1][1] - mk[0][1]) - 3) < 0.01, mk);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall clip-tl checks passed');
  app.exit(failed ? 1 : 0);
});
