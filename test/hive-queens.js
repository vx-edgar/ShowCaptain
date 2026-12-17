'use strict';
// Headless test for several Hive queens in Devices ▸ Media servers: steps, presets, faders pick all queens or one,
// Test connection, Monitor pane + web remote, and older projects with one queen IP:
//   xvfb-run -a npx electron --no-sandbox test/hive-queens.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

// two "queens" on 127.0.0.2 and 127.0.0.3 (both loopback on Linux), each with its own OSC socket on the same port
function oscDecode(b) {
  const str = (o) => { const e = b.indexOf(0, o); return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  let [addr, o] = str(0); let tags; [tags, o] = str(o);
  const args = [];
  for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(Math.round(b.readFloatBE(o) * 1000) / 1000); o += 4; } }
  return { addr, args };
}
const got = { '127.0.0.2': [], '127.0.0.3': [] };
const socks = Object.keys(got).map((ip) => { const s = dgram.createSocket('udp4'); s.on('message', (m) => got[ip].push(oscDecode(m))); return [ip, s]; });

app.whenReady().then(async () => {
  await new Promise((r) => socks[0][1].bind(0, '127.0.0.2', r));
  const port = socks[0][1].address().port;
  await new Promise((r) => socks[1][1].bind(port, '127.0.0.3', r));
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  const clear = () => { for (const k of Object.keys(got)) got[k].length = 0; };

  // older project with a single queen IP keeps it as the first queen
  const old = await run(`JSON.stringify(__sc.cleanDevices({ hive: { queen: '192.168.1.80', port: 9000 } }).hive)`);
  check('an older project’s single queen becomes queen 1', /"queens":\[\{"id":"[^"]+","name":"Queen","ip":"192\.168\.1\.80","on":true\}\]/.test(old) && /"port":9000/.test(old), old);
  check('an older project with no queen has an empty list', (await run(`__sc.cleanDevices({ hive: { queen: '' } }).hive.queens.length`)) === 0);

  await run(`__sc.openDevices()`);
  const addM = (k) => run(`(() => { document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]').click(); const s = [...document.querySelectorAll('#devBody .devgrp[data-grp=media] select[data-dv=model]')].pop(); if (s.value !== '${k}') { s.value = '${k}'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
  check('Hive queen is a media server type', await run(`!!document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]')`));
  check('the old single “Queen IP” box is gone', !(await run(`!!document.querySelector('#devBody [data-dvs="hive.queen"]')`)));
  await addM('hivepc'); await sleep(100); await addM('hivepc'); await sleep(100);
  const typeIn = (n, k, v) => run(`(() => { const i = document.querySelectorAll('#devBody .devrow[data-kind=hivepc] [data-dv=${k}]')[${n}]; i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn(0, 'name', 'Stage queen'); await typeIn(0, 'ip', '127.0.0.2');
  await typeIn(1, 'name', 'Foyer queen'); await typeIn(1, 'ip', '127.0.0.3');
  await run(`(() => { const i = document.querySelector('#devBody [data-dvs="hive.port"]'); i.value = '${port}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('two queens saved with names, IPs and the port', (await run(`__sc.S.devices.hive.queens.map((q) => q.name + '@' + q.ip).join() + '|' + __sc.S.devices.hive.port`)) === `Stage queen@127.0.0.2,Foyer queen@127.0.0.3|${port}`);
  await run(`__sc.openDevices()`);
  await shot('hive-devices.png');

  // steps: all queens, or one
  const hv = (o) => run(`__sc.execStep(Object.assign({ type: 'hive', on: true, dev: '*', act: 'intensity', layer: 1, folder: 1, file: 1, mode: 'keep', blend: '0', ms: 1000, param: 'PositionX', value: 1, row: 0, toggle: '1', address: '/', args: '' }, ${JSON.stringify(o)}))`);
  clear(); let r = await hv({ value: 0.5 }); await sleep(200);
  check('“All Hive queens” sends to both', r.ok && got['127.0.0.2'].length === 1 && got['127.0.0.3'].length === 1 && got['127.0.0.3'][0].addr === '/Layer/1/Intensity', [r, got]);
  const foyer = await run(`__sc.S.devices.hive.queens[1].id`);
  clear(); r = await hv({ dev: foyer, value: 0.2 }); await sleep(200);
  check('picking one queen sends only to it', r.ok && got['127.0.0.2'].length === 0 && got['127.0.0.3'].length === 1, [r, got]);
  await run(`__sc.S.devices.hive.queens[1].on = false`);
  clear(); r = await hv({ value: 1 }); await sleep(200);
  check('a queen switched off in Devices is left out of “all”', r.ok && got['127.0.0.2'].length === 1 && got['127.0.0.3'].length === 0, [r, got]);
  r = await hv({ dev: foyer });
  check('sending to a switched-off queen says so', !r.ok && /switched off/.test(r.info), r);
  await run(`__sc.S.devices.hive.queens[1].on = true`);
  r = await hv({ dev: 'gone123' });
  check('a queen removed from Devices is reported', !r.ok && /no longer in Devices/.test(r.info), r);

  // Surface button with a Hive preset: Send to picker
  await run(`document.querySelector('#devClose').click()`);
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`(() => { const it = __sc.S.fire.items[0]; it.actions = [Object.assign({ type: 'hive', on: true }, { dev: '*', act: 'playmode', layer: 1, folder: 1, file: 1, mode: '2', blend: '0', ms: 1000, param: 'PositionX', value: 1, row: 0, toggle: '1', address: '/', args: '' })]; __sc.renderFire(); })()`);
  await sleep(150);
  const opts = await run(`(() => { const s = document.querySelector('#fireInsp [data-sf=dev]'); return s ? [...s.options].map((o) => o.textContent) : null; })()`);
  check('Hive step has a Send to list: all queens + each queen', JSON.stringify(opts) === JSON.stringify(['All Hive queens (2)', 'Stage queen', 'Foyer queen']), opts);
  await run(`(() => { const s = document.querySelector('#fireInsp [data-sf=dev]'); s.value = ${JSON.stringify(foyer)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(150);
  check('the step says it goes to that queen only', await run(`/Foyer queen/.test(document.querySelector('#fireInsp .sdev').textContent) && !/Stage queen/.test(document.querySelector('#fireInsp .sdev').textContent)`), await run(`document.querySelector('#fireInsp .sdev').textContent`));
  await shot('hive-step.png');
  clear(); await run(`__sc.fireButton(__sc.S.fire.items[0])`); await sleep(400);
  check('pressing the button sends to the foyer queen only', got['127.0.0.3'].length === 1 && got['127.0.0.2'].length === 0, got);

  // fader to one queen
  await run(`(() => { __sc.addFireItem('slider'); __sc.renderFire(); })()`);
  const fid = await run(`__sc.S.fire.items[__sc.S.fire.items.length - 1].id`);
  const F = `__sc.S.fire.items.find((x) => x.id === '${fid}')`;
  const setFF = (k, v) => run(`(() => { const e = document.querySelector('#fireInsp [data-ff=${k}]'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
  await setFF('target', 'hive'); await sleep(100);
  check('Hive fader starts on all queens', (await run(`${F}.hiveDev`)) === '*');
  await setFF('hiveDev', await run(`__sc.S.devices.hive.queens[0].id`)); await sleep(100);
  check('fader says it goes to the stage queen', await run(`/Stage queen/.test(document.querySelector('#fireInsp .sdev').textContent) && !/Foyer/.test(document.querySelector('#fireInsp .sdev').textContent)`));
  clear(); await run(`(() => { const it = ${F}; it.value = 0.7; __sc.sliderSend(it, true); })()`); await sleep(300);
  check('fader sends to the stage queen only', got['127.0.0.2'].length === 1 && got['127.0.0.3'].length === 0 && got['127.0.0.2'][0].args[0] === 0.7, got);
  await shot('hive-fader.png');

  // Monitor + remote
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor lists both queens', mon.some((x) => x.includes('Stage queen')) && mon.some((x) => x.includes('Foyer queen')), mon);
  const rem = await run(`JSON.stringify(__sc.remoteLayoutPayload())`);
  check('web remote gets both queens in the monitor', /Stage queen/.test(rem) && /Foyer queen/.test(rem));
  const saved = await run(`JSON.stringify(__sc.cleanDevices(JSON.parse(JSON.stringify(__sc.S.devices))).hive)`);
  check('queens survive save / load', /Stage queen/.test(saved) && /Foyer queen/.test(saved), saved);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'hive queens test: FAILED' : 'hive queens test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
