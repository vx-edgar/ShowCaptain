'use strict';
// Fader / knob → lighting console level (1.7.21): the console presets show only for consoles in Devices, a preset fills
// "Sends to", and moving the fader sends the console's own level command (grandMA3 OSC /cmd, ONYX Telnet SQL), last value always arriving.
//   xvfb-run -a npx electron --no-sandbox test/fader-lx.js      (SHOTS=dir saves a picture)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), net = require('net'), dgram = require('dgram');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-flx-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
// fake consoles: ONYX Telnet (lines) and grandMA3 OSC (the command text is in the packet)
const onyx = [], ma3 = [];
const tsrv = net.createServer((c) => { c.on('data', (d) => String(d).split(/\r\n?|\n/).filter(Boolean).forEach((l) => onyx.push(l))); c.on('error', () => {}); });
const usrv = dgram.createSocket('udp4'); usrv.on('message', (m) => { const t = m.toString('latin1').match(/FaderMaster[^\0]*|Master [^\0]*/); if (t) ma3.push(t[0]); });
app.whenReady().then(async () => {
  await new Promise((r) => tsrv.listen(0, '127.0.0.1', r)); await new Promise((r) => usrv.bind(0, '127.0.0.1', r));
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html/.test(w.webContents.getURL())), run = (js) => win.webContents.executeJavaScript(js);
  win.setSize(1300, 850);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  await run(`__sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.addFireItem('slider'); __sc.addFireItem('knob'); 0`); await sleep(300);
  const [fid, kid] = await run(`__sc.S.fire.items.slice(-2).map((i) => i.id)`);
  const groups = (id) => run(`(() => { __sc.fireSel = '${id}'; __sc.renderFire(); return [...document.querySelectorAll('#fireInsp [data-ff=fpreset] optgroup')].map((g) => g.label); })()`);
  check('no console in Devices: no console presets', !(await groups(fid)).some((g) => /grandMA|ChamSys|Avolites|Obsidian/.test(g)));
  await run(`(() => { const L = __sc.S.devices.lx; L.push({ id: 'ma31', name: 'MA3', ip: '127.0.0.1', port: ${usrv.address().port}, on: true, model: 'ma3', user: '', pass: '', prefix: '' }); L.push({ id: 'nx1', name: 'NX2', ip: '127.0.0.1', port: ${tsrv.address().port}, on: true, model: 'onyx', user: '', pass: '', prefix: '' }); 0 })()`);
  const G = await groups(fid);
  check('only the consoles in Devices are offered', G.includes('grandMA3') && G.includes('Obsidian') && !G.includes('grandMA2') && !G.includes('ChamSys') && !G.includes('Avolites'), G);
  const pick = (id, label) => run(`(() => { __sc.fireSel = '${id}'; __sc.renderFire(); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); const o = [...s.options].find((x) => x.textContent === ${JSON.stringify(label)}); if (!o) return 'missing'; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
  const it = (id) => run(`(() => { const i = __sc.fireItem('${id}'); return { target: i.target, lxModel: i.lxModel, lxAct: i.lxAct, lxPage: i.lxPage, lxNum: i.lxNum, min: i.min, max: i.max, label: i.label }; })()`);
  check('pick grandMA3 executor fader', (await pick(fid, 'grandMA3 · Executor 1.201 fader')) === 'ok'); await sleep(200);
  let x = await it(fid);
  check('fills target, console, level, page/number, 0–100, label', x.target === 'lx' && x.lxModel === 'ma3' && x.lxAct === 'fader' && x.lxPage === 1 && x.lxNum === 201 && x.min === 0 && x.max === 100 && x.label === 'grandMA3 executor fader', x);
  check('Sends to shows the console and its settings', await run(`(() => { const t = document.querySelector('#fireInsp').textContent; return /MA3/.test(document.querySelector('#fireInsp .sdev').textContent) && !!document.querySelector('#fireInsp [data-ff=lxNum]') && !!document.querySelector('#fireInsp [data-ff=lxPage]'); })()`));
  if (process.env.SHOTS) { await run(`(() => { const s = document.querySelector('#fireInsp [data-ff=lxAct]'); s.closest('details') && (s.closest('details').open = true); s.scrollIntoView({ block: 'center' }); 0 })()`); await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, 'fader-lx.png'), (await win.webContents.capturePage()).toPNG()); }
  // moving: many values quickly, the last one always arrives
  await run(`(() => { const i = __sc.fireItem('${fid}'); for (const v of [10, 20, 30, 40, 55.4]) { i.value = v; __sc.sliderSend(i, v === 55.4); } 0 })()`); await sleep(800);
  check('grandMA3: FaderMaster command, last value arrives', ma3.length >= 1 && ma3.length <= 5 && ma3[ma3.length - 1] === 'FaderMaster Page 1.201 At 55', ma3);
  await pick(kid, 'Obsidian · Cue list 1 fader'); await sleep(200);
  await run(`(() => { const i = __sc.fireItem('${kid}'); i.value = 100; __sc.sliderSend(i, true); 0 })()`); await sleep(800);
  check('a knob drives an ONYX cue list fader (0–255)', onyx[onyx.length - 1] === 'SQL 1,255', onyx);
  await pick(fid, 'grandMA3 · Grand master'); await sleep(200); x = await it(fid);
  check('grand master hides page / number', x.lxAct === 'gm' && await run(`!document.querySelector('#fireInsp [data-ff=lxNum]')`), x);
  ma3.length = 0; await run(`(() => { const i = __sc.fireItem('${fid}'); i.value = 70; __sc.sliderSend(i, true); 0 })()`); await sleep(600);
  check('grand master command', ma3[0] === 'Master 2.1 At 70', ma3);
  const saved = await run(`(() => { const c = __sc.cleanFire ? null : null; const i = __sc.fireItem('${kid}'); return i.target + ':' + i.lxModel + ':' + i.lxNum; })()`);
  check('kept on the element', saved === 'lx:onyx:1', saved);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'FAILED' : 'PASS fader-lx'); tsrv.close(); usrv.close(); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
