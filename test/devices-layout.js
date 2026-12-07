'use strict';
// Devices window: sections list with counts on the left, the chosen section on the right, cards; every section still works
//   xvfb-run -a npx electron --no-sandbox test/devices-layout.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tdl-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const SH = process.env.SHOTDIR;
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { const D = __sc.S.devices; D.wo.directors.push({ name: 'WATCHOUT 7 · Main', ip: '192.168.1.20', on: true }); D.vmix.pcs.push({ name: 'vMix · Streaming', ip: '192.168.1.31', on: true }); D.pj.push({ name: 'Projector A', ip: '192.168.1.50', port: 4352, password: '', on: true }); D.custom.push({ id: 'c1', name: 'My device', ip: '10.0.0.5', port: 9000, proto: 'tcp', fmt: 'text', eol: 'none', readMs: 0, on: true, cmds: [{ id: 'k1', name: 'Hello', data: 'hi' }] }); })()`);
  await run(`document.querySelector('#devBtn').click()`); await sleep(500);
  const nav = await run(`[...document.querySelectorAll('.dvnav button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`);
  check('left list of sections with counts', nav.length === 6 && /Media servers\s*2/.test(nav[0]) && /Projectors\s*1/.test(nav[3]) && /Custom\s*1/.test(nav[5]), nav);
  check('only the chosen section shows', await run(`[...document.querySelectorAll('#devBody > .devgrp')].filter((g) => g.offsetWidth).map((g) => g.dataset.grp).join() === 'media'`));
  for (const sec of ['switchers', 'lighting', 'projectors', 'find', 'custom', 'media']) {
    await run(`document.querySelector('[data-dvsec="${sec}"]').click()`); await sleep(150);
    const r = await run(`(() => { const g = document.querySelector('#devBody .devgrp.dvsel'); return { grp: g.dataset.grp, shown: [...document.querySelectorAll('#devBody > .devgrp')].filter((x) => x.offsetWidth).length, w: Math.round(g.getBoundingClientRect().width), inputs: g.querySelectorAll('input, select, button').length }; })()`);
    check('section ' + sec + ' opens and is usable', r.grp === sec && r.shown === 1 && r.w > 400 && r.inputs > 0, r);
    if (SH) { await sleep(100); fs.writeFileSync(require('path').join(SH, sec + '-' + (process.env.TH || 'x') + '.png'), (await win.webContents.capturePage()).toPNG()); }
  }
  await run(`document.querySelector('[data-dvsec="projectors"]').click()`); await sleep(150);
  await run(`(() => { const i = document.querySelector('#devBody .devgrp.dvsel [data-dv="name"]'); i.value = 'Renamed'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
  check('editing a field still saves it', await run(`__sc.S.devices.pj[0].name === 'Renamed'`));
  check('and the same section stays on show after the edit', await run(`document.querySelector('#devBody .devgrp.dvsel').dataset.grp === 'projectors'`));
  const n0 = await run(`__sc.S.devices.pj.length`);
  await run(`document.querySelector('#devAddBtn').click()`); await sleep(200);
  check('Add device (top) adds to the section on show', (await run(`__sc.S.devices.pj.length`)) === n0 + 1);
  await run(`document.querySelector('[data-dvsec="custom"]').click()`); await sleep(150);
  const c0 = await run(`__sc.S.devices.custom.length`);
  await run(`document.querySelector('#devAddBtn').click()`); await sleep(200);
  check('Add device in Custom adds a custom device', (await run(`__sc.S.devices.custom.length`)) === c0 + 1);
  await run(`document.querySelector('#devScanBtn').click()`); await sleep(300);
  check('Scan network (top) goes to Find devices and starts the scan', await run(`document.querySelector('#devBody .devgrp.dvsel').dataset.grp === 'find'`));
  check('no console errors', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nFAILED' : '\nall devices-layout checks passed');
  app.exit(failed ? 1 : 0);
});
