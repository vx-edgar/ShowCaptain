'use strict';
// Headless test for the NovaStar presets (H series, COEX MX series, NovaPro UHD Jr / VX):
//   xvfb-run -a npx electron --no-sandbox test/novastar.js --panel --sc-test
// Fake NovaStar devices run on 127.0.0.1 and record what Show Captain sends.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
const got = { nsh: [], coex: [], vx: [] };

// fake H series: JSON list on UDP, answers with the same cmd + ack
const nsh = dgram.createSocket('udp4');
nsh.on('message', (m, rinfo) => {
  const list = JSON.parse(m.toString('utf8')); got.nsh.push(...list);
  const c = list[0];
  const ans = c.cmd === 'R0400' ? [{ cmd: 'R0400', ack: 'Ok', screens: [{ screenId: 0, name: 'Main' }, { screenId: 1, name: 'Side' }] }]
    : [{ cmd: c.cmd, ack: c.screenId === 39 ? 'Fail' : 'Ok' }];
  nsh.send(Buffer.from(JSON.stringify(ans)), rinfo.port, rinfo.address);
});
// fake COEX: {code, message, data}
const coex = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    got.coex.push({ m: req.method, u: req.url, b: b ? JSON.parse(b) : null });
    res.setHeader('Content-Type', 'application/json');
    const ok = (data) => res.end(JSON.stringify({ code: 0, message: 'ok', data }));
    if (req.url === '/api/v1/screen') return ok({ screens: [{ screenID: '{abc-1}', screenName: 'Main wall' }, { screenID: '{abc-2}', screenName: 'IMAG' }] });
    if (req.url === '/api/v1/device/input/sources') return ok([{ name: 'HDMI 1', groupId: 7 }, { name: 'DP 1', groupId: 9 }]);
    if (req.url === '/api/v1/screen/colortemperature') return res.end(JSON.stringify({ code: 3, message: 'device locked' }));
    ok(null);
  });
});
// fake VX / NovaPro UHD Jr: binary frames on TCP, answers AA 55 <ack> …
const vx = net.createServer((sock) => sock.on('data', (d) => {
  got.vx.push(d.toString('hex').toUpperCase());
  const ack = d[18] === 0x99 ? 3 : 0;      // a preset byte of 0x99 (preset 154) is "not supported"
  sock.write(Buffer.from([0xAA, 0x55, ack, d[3], 0x00, 0xFE, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x55, 0x55]));
}));

app.whenReady().then(async () => {
  await new Promise((r) => nsh.bind(0, '127.0.0.1', r));
  const P = { nsh: nsh.address().port, coex: await listen(coex), vx: await listen(vx) };
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /view=panel/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  // ---- Insert preset groups
  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  for (const g of ['NovaStar H series', 'NovaStar MX series', 'NovaStar NovaPro UHD Jr / VX / J6'])
    check(`preset group “${g}” is there`, groups.some((x) => x.startsWith(g)), groups);
  const secs = (g) => run(`[...[...document.querySelectorAll('.pwback .pgrp')].find((d) => d.querySelector('summary span').textContent.startsWith(${JSON.stringify(g)})).querySelectorAll('.psec')].map((x) => x.textContent).join()`);
  check('H series group has Presets / Screen / Custom', (await secs('NovaStar H series')) === 'Presets,Screen,Custom');
  check('MX group has Presets & inputs / Display / Test patterns / Custom', (await secs('NovaStar MX series')) === 'Presets & inputs,Display,Test patterns,Custom');
  check('NovaStar groups say they are untested', await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => /NovaStar/.test(d.textContent)).every((d) => /Not tried on real hardware/.test(d.querySelector('.pnote').textContent))`));
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /NovaStar H series/.test(s.textContent)).click()`);
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Screen 1 · brightness 50 %').click()`);
  await sleep(150);
  check('inserting “Screen 1 · brightness 50 %” adds an H-series step', (await run(`(() => { const s = __sc.S.fire.items[0].actions.slice(-1)[0]; return [s.type, s.model, s.act, s.scr, s.lvl].join(); })()`)) === 'switcher,nsh,bright,1,50');
  const labels = await run(`[...[...document.querySelectorAll('#fireInsp .step')].pop().querySelectorAll('label.sf')].map((l) => l.firstChild.textContent.trim())`);
  check('the step shows Screen number + Brightness, not Preview / Program', labels.includes('Screen number (1 = first screen)') && labels.includes('Brightness (0–100 %)') && !labels.includes('Load to'), labels);
  await shot('novastar-step.png');

  // ---- devices (one of each), set straight in the project
  await run(`(() => { __sc.S.devices.sw = [
    { id: 'h1', name: 'H15', ip: '127.0.0.1', port: ${P.nsh}, on: true, model: 'nsh' },
    { id: 'm1', name: 'MX40', ip: '127.0.0.1', port: ${P.coex}, on: true, model: 'nsmx' },
    { id: 'v1', name: 'UHD Jr', ip: '127.0.0.1', port: ${P.vx}, on: true, model: 'nsvx' }]; })()`);
  const base = { type: 'switcher', on: true, dev: '*', num: 1, region: 'pvw', screen: 'S1', screens: '', name: '', inp: 1, out: 1, ms: 0, toggle: '1', cueop: '0', dtype: '0', path: '', value: '', method: '', params: '', cmd: '', scr: 1, lvl: 100, dmode: '0', pat: '', kelvin: 6500, verb: 'GET', scrname: '' };
  const ex = (o) => run(`__sc.execStep(${JSON.stringify(Object.assign({}, base, o))})`);
  let r;

  // ---- H series
  const hx = async (o) => { got.nsh.length = 0; const res = await ex(Object.assign({ model: 'nsh' }, o)); return res; };
  r = await hx({ act: 'preset', scr: 2, num: 3 });
  check('H: screen 2 preset 3 → W0605 screenId 1 presetId 2, ack Ok', r.ok && JSON.stringify(got.nsh[0]) === '{"screenId":1,"presetId":2,"cmd":"W0605","deviceId":0}' && /W0605 ok/.test(r.info), { r, got: got.nsh });
  r = await hx({ act: 'pgroup', num: 1 });
  check('H: preset group 1 → W0625 presetCollectionId 0', r.ok && got.nsh[0].cmd === 'W0625' && got.nsh[0].presetCollectionId === 0, got.nsh);
  r = await hx({ act: 'bright', lvl: 40 });
  check('H: brightness 40 → W0410', r.ok && got.nsh[0].cmd === 'W0410' && got.nsh[0].brightness === 40 && got.nsh[0].screenId === 0, got.nsh);
  r = await hx({ act: 'ftb', toggle: '1' }); const f1 = got.nsh[0];
  r = await hx({ act: 'ftb', toggle: '0' }); const f0 = got.nsh[0];
  check('H: FTB on = W0409 type 0, off = type 1', f1.cmd === 'W0409' && f1.type === 0 && f0.type === 1, [f1, f0]);
  r = await hx({ act: 'freeze', toggle: '1' });
  check('H: freeze → W040A enable 1', r.ok && got.nsh[0].cmd === 'W040A' && got.nsh[0].enable === 1, got.nsh);
  r = await hx({ act: 'tpat', toggle: '0' });
  check('H: test pattern off → W0303 enable 0', r.ok && got.nsh[0].cmd === 'W0303' && got.nsh[0].enable === 0, got.nsh);
  r = await hx({ act: 'take' });
  check('H: take → W0412', r.ok && got.nsh[0].cmd === 'W0412' && got.nsh[0].manualPlay === 1, got.nsh);
  r = await hx({ act: 'bright', scr: 40, lvl: 10 });
  check('H: a refused command (ack not Ok) is a failure', !r.ok && /ack Fail/.test(r.info), r);
  r = await hx({ act: 'custom', cmd: '[{"cmd":"W041A","screenId":0,"enable":0}]' });
  check('H: custom JSON command is sent with deviceId', r.ok && got.nsh[0].cmd === 'W041A' && got.nsh[0].deviceId === 0, got.nsh);
  r = await hx({ act: 'custom', cmd: 'freeze please' });
  check('H: non-JSON custom command is caught before sending', !r.ok && /JSON/.test(r.info) && !got.nsh.length, r);
  r = await hx({ act: 'bright', lvl: 150 });
  check('H: brightness over 100 is caught', !r.ok && /Brightness/.test(r.info), r);

  // ---- COEX MX
  const mx = async (o) => { got.coex.length = 0; const res = await ex(Object.assign({ model: 'nsmx' }, o)); return res; };
  r = await mx({ act: 'preset', num: 2 });
  check('MX: preset 2 → reads screens, POST current/update on the first screen', r.ok && got.coex[1].u === '/api/v1/preset/current/update' && got.coex[1].m === 'POST' && got.coex[1].b.screenID === '{abc-1}' && got.coex[1].b.sequenceNumber === 2, { r, got: got.coex });
  r = await mx({ act: 'preset', num: 1, scrname: 'imag' });
  check('MX: preset on a screen chosen by name', r.ok && got.coex[1].b.screenID === '{abc-2}', got.coex);
  r = await mx({ act: 'preset', num: 1, scrname: 'nope' });
  check('MX: unknown screen name is reported', !r.ok && /No screen called/.test(r.info), r);
  r = await mx({ act: 'input', name: 'hdmi 1' });
  check('MX: input by name → PUT layer/input groupId 7', r.ok && got.coex[1].u === '/api/v1/screen/layer/input' && got.coex[1].b.groupId === 7, got.coex);
  r = await mx({ act: 'bright', lvl: 50 });
  check('MX: brightness 50 % → 0.5 on all screens', r.ok && got.coex[0].u === '/api/v1/screen/brightness' && got.coex[0].b.brightness === 0.5 && got.coex[0].b.screenIdList.length === 0, got.coex);
  r = await mx({ act: 'mode', dmode: '1' });
  check('MX: blackout → displaymode value 1', r.ok && got.coex[0].u === '/api/v1/screen/output/displaymode' && got.coex[0].b.value === 1, got.coex);
  r = await mx({ act: 'tpat', pat: '20' });
  check('MX: grid test pattern → mode 20, state 1', r.ok && got.coex[0].b.mode === 20 && got.coex[0].b.parameters.state === 1, got.coex);
  r = await mx({ act: 'tpoff' });
  check('MX: test pattern off → state 0', r.ok && got.coex[0].b.parameters.state === 0, got.coex);
  r = await mx({ act: 'ctemp', kelvin: 6500 });
  check('MX: “device locked” reply is a failure that mentions VMP', !r.ok && /device locked/.test(r.info) && /VMP/.test(r.info), r);
  r = await mx({ act: 'custom', verb: 'GET', path: '/api/v1/screen' });
  check('MX: custom GET shows the answer', r.ok && /Main wall/.test(r.info), r);

  // ---- NovaPro UHD Jr / VX (binary)
  const vxx = async (o) => { got.vx.length = 0; const res = await ex(Object.assign({ model: 'nsvx' }, o)); await sleep(30); return res; };
  r = await vxx({ act: 'preset', num: 1 });
  check('VX: preset 1 frame (checksum BA 56, same as NovaStar’s own table)', r.ok && got.vx[0] === '55AA0000FE0000000000010000015113010000BA56', { r, got: got.vx });
  r = await vxx({ act: 'bright', lvl: 100 });
  check('VX: brightness 100 % frame (FF, checksum 54 5B)', r.ok && got.vx[0] === '55AA0000FEFF01FFFFFF0100010000020100FF545B', got.vx);
  r = await vxx({ act: 'mode', dmode: '2' });
  check('VX: black frame (05 00, checksum 72 56)', r.ok && got.vx[0] === '55AA0000FE0000000000010004000013020005007256', got.vx);
  r = await vxx({ act: 'tpat', pat: '00' });
  check('VX: test pattern off frame (checksum 57 59)', r.ok && got.vx[0] === '55AA0000FE0001FFFFFF010001010002010000' + '5759', got.vx);
  r = await vxx({ act: 'preset', num: 154 });
  check('VX: a non-zero ack is a failure', !r.ok && /ack code 3/.test(r.info), r);
  r = await vxx({ act: 'custom', cmd: '55 AA 00 00 FE 00 00 00 00 00 01 00 00 01 51 13 01 00 01 BB 56' });
  check('VX: custom hex frame is sent as written', r.ok && got.vx[0] === '55AA0000FE0000000000010000015113010001BB56', got.vx);
  r = await vxx({ act: 'custom', cmd: '12 34' });
  check('VX: custom hex must start 55 AA', !r.ok && /55 AA/.test(r.info), r);

  // ---- Test connection / monitor check
  const mon = await run(`window.native.monCheck({ devices: __sc.S.devices.sw.map((d) => ({ key: d.id, kind: 'sw', model: d.model, ip: d.ip, port: d.port })), timeout: 2000 })`);
  const m = Object.fromEntries(mon.map((x) => [x.key, x]));
  check('H series answers the UDP status check (2 screens)', m.h1 && m.h1.cmd && m.h1.fb && /2 screen/.test(m.h1.detail), m.h1);
  check('MX and Jr ports answer', m.m1 && m.m1.cmd && m.v1 && m.v1.cmd, mon);

  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'novastar test: FAILED' : 'novastar test: all ok');
  app.exit(failed ? 1 : 0);
});
