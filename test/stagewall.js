'use strict';
// Headless test for Devices ▸ Media servers ▸ StageWall Production: steps, presets, toggle, fader, Monitor check.
//   xvfb-run -a npx electron --no-sandbox test/stagewall.js --panel --sc-test
// An OSC sink and a fake StageWall web port (GET /status) run on 127.0.0.1.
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

const got = { osc: [] };
function oscDecode(b) {
  const str = (o) => { const e = b.indexOf(0, o); return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  let [addr, o] = str(0); let tags; [tags, o] = str(o);
  const args = [];
  for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(Math.round(b.readFloatBE(o) * 1000) / 1000); o += 4; } else if (t === 's') { let v; [v, o] = str(o); args.push(v); } }
  return { addr, tags, args };
}
const osc = dgram.createSocket('udp4'); osc.on('message', (m) => got.osc.push(oscDecode(m)));
const fmt = (m) => (m.addr + ' ' + m.tags + ' ' + m.args.join(' ')).trim();
const web = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ scenario: 2, playing: true })); });

app.whenReady().then(async () => {
  const P = {};
  await new Promise((r) => osc.bind(0, '127.0.0.1', r)); P.osc = osc.address().port;
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); P.web = web.address().port;
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);

  // ---- Devices
  await run(`__sc.presetAll = true; 0`);
  await run(`__sc.openDevices()`);
  await run(`(() => { document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]').click(); const s = [...document.querySelectorAll('#devBody .devgrp[data-grp=media] select[data-dv=model]')].pop(); s.value = 'stwpc'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(150);
  check('StageWall is in the type list', await run(`!![...document.querySelectorAll('#devBody select[data-dv=model] option')].find((o) => o.value === 'stwpc' && /StageWall/.test(o.textContent))`));
  check('first one is named Main', (await run(`__sc.S.devices.stw.pcs.length + ',' + __sc.S.devices.stw.pcs[0].name`)) === '1,Main');
  const typeIn = (k, v) => run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind=stwpc] [data-dv=${k}]'); i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const typePort = (k, v) => run(`(() => { const i = document.querySelector('#devBody [data-dvs="${k}"]'); i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn('name', 'StageWall Control'); await typeIn('ip', '127.0.0.1'); await typePort('stw.port', P.osc); await typePort('stw.webPort', P.web);
  check('ports saved', (await run(`__sc.S.devices.stw.port + ',' + __sc.S.devices.stw.webPort`)) === `${P.osc},${P.web}`);
  check('hint says not tried on real StageWall', await run(`/ot tried on a real StageWall/.test(document.querySelector('#devBody .devgrp[data-grp=media]').textContent)`));
  check('default ports are 47816 / 47815', await run(`(() => { const d = __sc.cleanDevices({ stw: { pcs: [] } }); return d.stw.port === 47816 && d.stw.webPort === 47815; })()`));

  // ---- steps
  const sw = (o) => run(`__sc.execStep(Object.assign({ type: 'stagewall', on: true, act: 'go', target: '1', display: 1, value: 1, fade: 0, from: '', address: '/stagewall/', args: '' }, ${JSON.stringify(o)}))`);
  const steps = [{ act: 'go', target: '3' }, { act: 'go', target: 'Intro' }, { act: 'next' }, { act: 'prev' }, { act: 'play' }, { act: 'pause' }, { act: 'toggle' },
    { act: 'volume', value: 0.8 }, { act: 'dvolume', display: 2, value: 0.6 }, { act: 'custom', address: '/stagewall/go', args: 'i:5' }];
  got.osc.length = 0;
  for (const o of steps) { const r = await sw(o); if (!r.ok) check('StageWall step ok', false, [o, r]); }
  await sleep(250);
  const want = ['/stagewall/go ,i 3', '/stagewall/go ,s Intro', '/stagewall/next ,', '/stagewall/prev ,', '/stagewall/play ,', '/stagewall/pause ,', '/stagewall/toggle ,',
    '/stagewall/volume ,f 0.8', '/stagewall/display/2/volume ,f 0.6', '/stagewall/go ,i 5'];
  check('StageWall OSC messages are right', JSON.stringify(got.osc.map(fmt)) === JSON.stringify(want), got.osc.map(fmt));
  check('go without a scenario is refused', (await sw({ act: 'go', target: '' })).ok === false);
  check('display volume without a display is refused', (await sw({ act: 'dvolume', display: 0 })).ok === false);
  got.osc.length = 0;
  await sw({ act: 'volume', value: 1 }); await sw({ act: 'volume', value: 0, fade: 400 }); await sleep(250);
  const fv = got.osc.filter((m) => m.addr === '/stagewall/volume').map((m) => m.args[0]);
  check('volume fade sends in-between values', fv.length >= 5 && fv[1] < 1 && fv[fv.length - 1] === 0, fv);

  // ---- presets
  const pfails = await run(`__sc.mediaPresetErrors()`);
  check('every StageWall preset makes a valid command', pfails.length === 0, pfails);

  // ---- toggle buttons
  const tw = (st, val) => run(`__sc.withToggleValue([${JSON.stringify(Object.assign({ type: 'stagewall', display: 1, value: 1 }, st))}], ${val})[0]`);
  check('toggle OFF turns Play into Pause', (await tw({ act: 'play' }, 0)).act === 'pause');
  check('toggle value goes into volume', (await tw({ act: 'volume', value: 1 }, 0)).value === 0);
  check('Go scenario has no toggle', await run(`!__sc.toggleSuited({ type: 'stagewall', act: 'go' })`));

  // ---- fader
  await run(`(() => { __sc.addFireItem('slider'); __sc.renderFire(); })()`);
  const fid = await run(`__sc.S.fire.items[__sc.S.fire.items.length - 1].id`);
  const setFF = (k, v) => run(`(() => { const e = document.querySelector('#fireInsp [data-ff=${k}]'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
  const F = `__sc.S.fire.items.find((x) => x.id === '${fid}')`;
  check('fader target list has StageWall', await run(`[...document.querySelectorAll('#fireInsp [data-ff=target] option')].some((o) => /^StageWall/.test(o.textContent))`));
  await setFF('target', 'stw'); await sleep(100);
  check('StageWall fader starts as production volume 0–1', (await run(`[${F}.stwAct, ${F}.min, ${F}.max, ${F}.label].join()`)) === 'volume,0,1,StageWall volume', await run(`[${F}.stwAct, ${F}.min, ${F}.max, ${F}.label].join()`));
  got.osc.length = 0;
  await run(`(() => { const it = ${F}; it.value = 0.25; __sc.sliderSend(it, false); it.value = 0.5; __sc.sliderSend(it, true); })()`); await sleep(300);
  check('fader sends /stagewall/volume', got.osc.map(fmt).join(' | ') === '/stagewall/volume ,f 0.25 | /stagewall/volume ,f 0.5', got.osc.map(fmt));
  await setFF('stwAct', 'dvolume'); await sleep(100);
  await setFF('stwDisplay', '2');
  got.osc.length = 0;
  await run(`(() => { const it = ${F}; it.value = 1; __sc.sliderSend(it, true); })()`); await sleep(300);
  check('display volume fader sends /stagewall/display/2/volume', got.osc.map(fmt).join() === '/stagewall/display/2/volume ,f 1', got.osc.map(fmt));
  const kept = await run(`JSON.stringify(JSON.parse(JSON.stringify(__sc.S.fire)).items.find((x) => x.id === '${fid}'))`);
  check('fader target is saved', /"target":"stw"/.test(kept) && /"stwDisplay":"2"/.test(kept), kept);

  // ---- Monitor
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor shows StageWall and says it is ready', mon.some((x) => /StageWall Control.*Ready/.test(x)), mon);

  const saved = await run(`JSON.stringify(__sc.S.devices.stw)`);
  check('StageWall is saved in the project', /"name":"StageWall Control"/.test(saved), saved);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'stagewall test: FAILED' : 'stagewall test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
