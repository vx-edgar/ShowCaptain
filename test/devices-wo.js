'use strict';
// Headless test for Devices: WATCHOUT protocol check boxes:
//   xvfb-run -a npx electron --no-sandbox test/devices-wo.js --panel --sc-test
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

  await run(`__sc.openDevices()`); await sleep(400);
  const addM = (k) => run(`(() => { document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]').click(); const s = [...document.querySelectorAll('#devBody .devgrp[data-grp=media] select[data-dv=model]')].pop(); if (s.value !== '${k}') { s.value = '${k}'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
  const q = (s) => run(`!!document.querySelector(${JSON.stringify(s)})`);
  await addM('wodir'); await sleep(200);
  check('a media server card can be a WATCHOUT director', await run(`document.querySelector('#devBody .devrow.sub[data-kind=wodir] select[data-dv=model]').value === 'wodir'`));
  check('no protocol drop-down any more', !(await q('select[data-dvs="wo.proto"]')));
  check('two check boxes', (await q('input[data-dvs="wo.wo6"]')) && (await q('input[data-dvs="wo.http"]')));
  const st = () => run(`(() => { const w = __sc.S.devices.wo; return [w.wo6, w.http, w.proto].join(); })()`);
  check('default: WO6 ticked, HTTP not', (await st()) === 'true,false,wo6', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.http"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('tick HTTP too: both on, commands stay WO6', (await st()) === 'true,true,wo6', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.wo6"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('untick WO6: HTTP only, commands use HTTP', (await st()) === 'false,true,http', await st());
  await run(`(() => { const c = document.querySelector('input[data-dvs="wo.http"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('the last tick cannot be removed', (await st()) === 'false,true,http', await st());
  // separate WATCHOUT 6 / 7 presets: each step carries its own protocol, whatever is ticked
  const exp = (st) => run(`(() => { try { const l = __sc.expandDeviceStep(${JSON.stringify(st)}, false); return l.map((x) => x.steps.map((s) => s.type + ':' + (s.port || '') + ':' + (s.url || s.payload || '')).join('|')).join(';'); } catch (e) { return 'ERR ' + e.message; } })()`);
  await run(`(() => { const w = __sc.S.devices.wo; w.wo6 = true; w.http = false; w.proto = 'wo6'; w.directors = [{ id: 'd1', name: 'Dir', ip: '10.0.0.5', on: true }]; })()`);
  const base = { type: 'watchout', on: true, act: 'run', tl: '7', time: '', state: 'pause', cue: '', key: '', value: 1, fade: 0, group: '', variant: '', path: '' };
  check('Devices on WO6: a WO7 step still goes to HTTP 3019 by ID', /^http::http:\/\/10\.0\.0\.5:3019\/v0\/play\/7$/.test(await exp({ ...base, proto: 'http' })), await exp({ ...base, proto: 'http' }));
  check('Devices on WO6: no protocol on the step = WO6 as before', /^tcp:3040:/.test(await exp({ ...base, proto: '' })));
  await run(`(() => { const w = __sc.S.devices.wo; w.wo6 = false; w.http = true; w.proto = 'http'; })()`);
  check('Devices on HTTP: a WO6 step still goes to TCP 3040', /^tcp:3040:authenticate 1\r\nrun "7"/.test(await exp({ ...base, proto: 'wo6' })), await exp({ ...base, proto: 'wo6' }));
  check('Devices on HTTP: no protocol on the step = HTTP as before', /^http::/.test(await exp({ ...base, proto: '' })));
  check('WO7 step without a timeline ID says so', /ID/.test(await exp({ ...base, proto: 'http', tl: '' })));
  check('WO7 has no Reset / Load show file', /needs the WO6/.test(await exp({ ...base, proto: 'http', act: 'reset' })));
  check('Devices has a Find devices group with a Scan network button', await run(`!!document.querySelector('#devBody .devgrp[data-grp=find] [data-dva=dscan]')`));
  const old = await run(`(() => { const o = []; for (const p of ['wo6', 'http']) { const d = { wo: { proto: p, directors: [], nodes: [] } }; const c = JSON.parse(JSON.stringify(__sc.S.devices)); c.wo = d.wo; o.push(c); } return o.length; })()`);
  console.log(failed ? '\nFAILED' : '\nall devices-wo checks passed');
  app.exit(failed ? 1 : 0);
});
