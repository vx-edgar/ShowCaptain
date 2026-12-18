'use strict';
// Headless test for Devices ▸ Lighting consoles (grandMA2 / grandMA3 / ChamSys / Avolites), their steps, presets and Monitor checks:
//   xvfb-run -a npx electron --no-sandbox test/lighting.js --panel --sc-test
// Fake consoles run on 127.0.0.1: a grandMA2 Telnet server, an OSC sink (grandMA3 + ChamSys) and a Titan WebAPI.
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

const got = { ma2: [], osc: [], titan: [], onyx: [] };
// Obsidian ONYX Telnet: collects command lines ended by CR
const onyx = net.createServer((sock) => { let b = ''; sock.on('data', (d) => { b += d.toString('latin1'); let i; while ((i = b.indexOf('\r')) >= 0) { got.onyx.push(b.slice(0, i)); b = b.slice(i + 1); } }); });
// grandMA2 Telnet: greeting, "Login user pass", then command lines; unknown words give "Error #72"
const ma2 = net.createServer((sock) => {
  let buf = '', user = null;
  sock.write('\x1b[32mWelcome to grandMA2\x1b[0m\r\nPlease login !\r\n[Channel]>');
  sock.on('data', (d) => {
    buf += d.toString('latin1');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      const m = /^Login "([^"]*)" "([^"]*)"$/.exec(line);
      if (m) { if (m[1] === 'administrator' && m[2] === 'admin') { user = m[1]; sock.write('Logged in as User : administrator\r\n[Channel]>'); } else sock.write('Error #34: no login\r\n[Channel]>'); continue; }
      got.ma2.push({ user, line });
      sock.write(/^(Go|GoBack|Pause|Off|Goto|Executor|SpecialMaster|ClearAll)\b/.test(line) ? `\x1b[33m${line}\x1b[0m\r\n[Channel]>` : 'Error #72: COMMAND NOT EXECUTED\r\n[Channel]>');
    }
  });
});
// OSC sink: decode address + typed args
function oscDecode(b) {
  const str = (o) => { const e = b.indexOf(0, o); return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  let [addr, o] = str(0); let tags; [tags, o] = str(o);
  const args = [];
  for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(Math.round(b.readFloatBE(o) * 1000) / 1000); o += 4; } else if (t === 's') { let v; [v, o] = str(o); args.push(v); } }
  return { addr, tags, args };
}
const osc = dgram.createSocket('udp4'); osc.on('message', (m) => got.osc.push(oscDecode(m)));
const titan = http.createServer((req, res) => {
  got.titan.push(req.url);
  if (/SoftwareVersion/.test(req.url)) { res.setHeader('Content-Type', 'application/json'); return res.end('"17.0.1"'); }
  res.statusCode = /\/script\/2\/(CueLists|Playbacks|Masters|UserMacros)\//.test(req.url) ? 200 : 404; res.end('');
});

app.whenReady().then(async () => {
  const P = { ma2: await listen(ma2), titan: await listen(titan), onyx: await listen(onyx) };
  await new Promise((r) => osc.bind(0, '127.0.0.1', r)); P.osc = osc.address().port;
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  // ---- Devices ▸ Lighting consoles
  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`__sc.openDevices()`);
  check('Devices has a “Lighting consoles” section', await run(`[...document.querySelectorAll('#devBody .devgrp summary span')].map((x) => x.textContent).includes('Lighting consoles')`));
  check('it sits between Video switchers and Projectors', /,switchers,lighting,(audio,)?projectors,/.test(',' + (await run(`[...document.querySelectorAll('#devBody .devgrp')].map((d) => d.dataset.grp).join()`)) + ','));   // other groups (e.g. Find devices) may come before or after
  for (let n = 0; n < 4; n++) await run(`document.querySelector('#devBody [data-dva=add][data-kind=lx]').click()`);
  check('＋ Add console adds a grandMA3 first', (await run(`__sc.S.devices.lx.map((d) => d.model + ':' + d.port).join()`)) === 'ma3:8000,ma3:8000,ma3:8000,ma3:8000');
  const setModel = (n, v) => run(`(() => { const s = document.querySelectorAll('#devBody .devrow.sub[data-kind=lx] select[data-dv=model]')[${n}]; s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await setModel(0, 'ma2'); await setModel(2, 'mq'); await setModel(3, 'titan');
  check('changing the type sets that console’s port', (await run(`__sc.S.devices.lx.map((d) => d.model + ':' + d.port).join()`)) === 'ma2:30000,ma3:8000,mq:8000,titan:4430');
  check('grandMA2 row has user + password, grandMA3 row has a prefix', await run(`(() => { const r = document.querySelectorAll('#devBody .devrow.sub[data-kind=lx]'); return !!r[0].querySelector('[data-dv=user]') && !!r[0].querySelector('[data-dv=pass]') && !!r[1].querySelector('[data-dv=prefix]') && !r[2].querySelector('[data-dv=user]'); })()`));
  check('hint says not tried on a real console', await run(`/not tried on a real console/.test(document.querySelector('#devBody .g-lighting .hint').textContent)`));
  const typeIn = (n, k, v) => run(`(() => { const i = document.querySelectorAll('#devBody .devrow[data-kind=lx] [data-dv=${k}]')[${n}]; i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const names = ['MA2 FOH', 'MA3 FOH', 'MagicQ', 'Titan'], ports = [P.ma2, P.osc, P.osc, P.titan];
  for (let n = 0; n < 4; n++) { await typeIn(n, 'name', names[n]); await typeIn(n, 'ip', '127.0.0.1'); await typeIn(n, 'port', ports[n]); }
  await run(`__sc.openDevices()`);
  await shot('lighting-devices.png');
  await run(`document.querySelector('#devBody [data-dva=test][data-kind=lx]').click()`);
  await sleep(3500);
  const tres = await run(`document.querySelector('#devBody .devres[data-res=lx]').textContent`);
  check('Test: grandMA2 logs in', /MA2 FOH[^:]*: grandMA2 · logged in as administrator/.test(tres), tres);
  check('Test: Titan answers with its version', /Titan[^:]*: Avolites Titan answering · v17\.0\.1/.test(tres), tres);
  // OSC never answers: with ping (a real network) it says “can’t be confirmed”; without ping (this test box) “not on the network”
  check('Test: OSC consoles are listed', /MA3 FOH[^:]*: (.*can’t be confirmed|not on the network)/.test(tres) && /MagicQ[^:]*: (.*can’t be confirmed|not on the network)/.test(tres), tres);

  // ---- steps
  const ex = (o) => run(`__sc.execStep(Object.assign({ type: 'console', on: true, model: 'ma3', dev: '*', act: 'go', page: 1, num: 1, cue: '1', lvl: 100, toggle: '1', cmd: '' }, ${JSON.stringify(o)}))`);
  let r = await ex({ model: 'ma2', act: 'go', page: 1, num: 3 });
  check('grandMA2 GO logs in and sends “Go Executor 1.3”', r.ok && got.ma2.length === 1 && got.ma2[0].user === 'administrator' && got.ma2[0].line === 'Go Executor 1.3', [r, got.ma2]);
  r = await ex({ model: 'ma2', act: 'gotocue', page: 2, num: 1, cue: '5.5' }); check('grandMA2 go to cue', r.ok && got.ma2.slice(-1)[0].line === 'Goto Cue 5.5 Executor 2.1', got.ma2);
  r = await ex({ model: 'ma2', act: 'fader', page: 1, num: 1, lvl: 40 }); check('grandMA2 fader level', r.ok && got.ma2.slice(-1)[0].line === 'Executor 1.1 At 40', got.ma2);
  r = await ex({ model: 'ma2', act: 'gm', lvl: 0 }); check('grandMA2 grand master', r.ok && got.ma2.slice(-1)[0].line === 'SpecialMaster "grandmaster"."Grand" At 0', got.ma2);
  r = await ex({ model: 'ma2', act: 'custom', cmd: 'Blorp 1' }); check('grandMA2 refused command shows the console error', !r.ok && /Error #72/.test(r.info), r);
  await run(`__sc.S.devices.lx[0].pass = 'nope'`);
  r = await ex({ model: 'ma2', act: 'go' }); check('grandMA2 wrong password is reported', !r.ok && /login refused/.test(r.info), r);
  await run(`__sc.S.devices.lx[0].pass = 'admin'`);

  got.osc.length = 0;
  r = await ex({ model: 'ma3', act: 'go', num: 4 }); await sleep(100);
  check('grandMA3 GO = OSC /cmd "Go+ Sequence 4"', r.ok && got.osc[0] && got.osc[0].addr === '/cmd' && got.osc[0].args[0] === 'Go+ Sequence 4', got.osc);
  await run(`__sc.S.devices.lx[1].prefix = 'gma3'`);
  r = await ex({ model: 'ma3', act: 'fader', page: 1, num: 201, lvl: 75 }); await sleep(100);
  check('grandMA3 prefix + fader', got.osc[1] && got.osc[1].addr === '/gma3/cmd' && got.osc[1].args[0] === 'FaderMaster Page 1.201 At 75', got.osc);
  r = await ex({ model: 'ma3', act: 'custom', cmd: 'Go+ Sequence "Intro" Cue 3' }); await sleep(100);
  check('grandMA3 custom keeps quotes as typed', got.osc[2] && got.osc[2].args[0] === 'Go+ Sequence "Intro" Cue 3', got.osc);
  got.osc.length = 0;
  for (const o of [{ act: 'go', num: 2 }, { act: 'fader', num: 1, lvl: 50 }, { act: 'gotocue', num: 1, cue: '3' }, { act: 'exec', page: 2, num: 7, lvl: 50 }, { act: 'dbo', toggle: '1' }, { act: 'custom', cmd: '1,50L' }, { act: 'custom', cmd: '/pb/3/flash 1' }]) await ex(Object.assign({ model: 'mq' }, o));
  await sleep(150);
  const mq = got.osc.map((m) => m.addr + ' ' + m.tags + ' ' + m.args.join(' ')).join(' | ');
  check('ChamSys OSC messages', mq === '/pb/2/go ,  | /pb/1 ,i 50 | /pb/1/3 ,  | /exec/2/7 ,f 0.5 | /dbo ,i 1 | /rpc ,s 1,50L | /pb/3/flash ,i 1', mq);
  r = await ex({ model: 'mq', act: 'go', num: 11 }); check('ChamSys playback 11 refused (OSC reaches 1–10)', !r.ok && /1–10/.test(r.info), r);

  got.titan.length = 0;
  for (const o of [{ act: 'go', num: 3 }, { act: 'gotocue', num: 1, cue: 5 }, { act: 'fader', num: 2, lvl: 50 }, { act: 'dbo', toggle: '0' }, { act: 'gm', lvl: 80 }, { act: 'offall' }]) { r = await ex(Object.assign({ model: 'titan' }, o)); if (!r.ok) check('titan step ok', false, r); }
  const tt = got.titan.join(' | ');
  check('Avolites WebAPI calls', tt === '/titan/script/2/CueLists/Play?handle_userNumber=3 | /titan/script/2/CueLists/SetNextCue?handle_userNumber=1&stepNumber=5 | /titan/script/2/CueLists/Play?handle_userNumber=1 | /titan/script/2/Playbacks/FirePlaybackAtLevel?handle_userNumber=2&level_level=0.5&alwaysRefire=true | /titan/script/2/Masters/BlackOutDesk?deskBlackOutState=false | /titan/script/2/Masters/SetGrandMasterFaderLevel?oldValue=&value=80 | /titan/script/2/Playbacks/ReleaseAllPlaybacks?fadeTime=0&useMasterReleaseTime=true', tt);
  await run(`__sc.S.devices.lx[3].on = false`);
  r = await ex({ model: 'titan', act: 'go' }); check('a console switched off in Devices gets nothing', !r.ok && /No Avolites console set/.test(r.info), r);
  await run(`__sc.S.devices.lx[3].on = true`);

  // ---- Obsidian ONYX (Telnet)
  await run(`__sc.S.devices.lx.push({ id: 'onyx1', name: 'NX2', ip: '127.0.0.1', port: ${P.onyx}, on: true, model: 'onyx', user: '', pass: '', prefix: '' })`);
  for (const o of [{ act: 'go', num: 14 }, { act: 'pause', num: 4 }, { act: 'off', num: 14 }, { act: 'gotocue', num: 14, cue: '4.1' }, { act: 'fader', num: 12, lvl: 100 }, { act: 'fader', num: 12, lvl: 50 }, { act: 'clear' }, { act: 'relall' }, { act: 'reldf' }, { act: 'relallo' }, { act: 'relov' }, { act: 'custom', cmd: 'GQL 2' }]) { r = await ex(Object.assign({ model: 'onyx' }, o)); if (!r.ok) check('onyx step ok', false, r); }
  await sleep(200);
  check('ONYX Telnet commands', got.onyx.join('|') === 'GQL 14|PQL 4|RQL 14|GTQ 14,4.1|SQL 12,255|SQL 12,128|CLRCLR|RAQL|RAQLDF|RAQLO|RAO|GQL 2', got.onyx);
  r = await ex({ model: 'onyx', act: 'go', num: 0 }); check('ONYX cue list 0 refused', !r.ok, r);
  // ---- Insert preset groups on a Surface button
  await run(`document.querySelector('#devClose').click()`);
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  for (const g of ['grandMA2', 'grandMA3', 'ChamSys MagicQ', 'Avolites Titan', 'Obsidian NX2']) check(`preset group “${g}”`, groups.some((x) => x.startsWith(g)), groups);
  check('lighting groups come after the video switchers', groups.findIndex((x) => /^grandMA2/.test(x)) > groups.findIndex((x) => /^NovaStar/.test(x)) && groups.findIndex((x) => /^Avolites/.test(x)) < groups.findIndex((x) => /^PJLink/.test(x)), groups);
  check('lighting groups say they are untested', await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => /grandMA|ChamSys|Avolites|Obsidian/.test(d.querySelector('summary').textContent)).every((d) => /Not tried on a real console/.test(d.querySelector('.pnote').textContent))`));
  // every lighting preset turns into a step that expands without error
  const bad = await run(`(() => { const out = []; for (const b of [...document.querySelectorAll('.pwback .pgrp')].filter((d) => /grandMA|ChamSys|Avolites|Obsidian/.test(d.querySelector('summary').textContent))) for (const it of b.querySelectorAll('.pitem')) out.push(it.textContent); return out.length; })()`);
  check('lighting presets listed (50+)', bad >= 50, bad);
  const pfails = await run(`__sc.lightingPresetErrors()`);
  check('every lighting preset makes a valid command', pfails.length === 0, pfails);
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /^grandMA3/.test(s.textContent)).click()`);
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'GO · sequence 1').click()`);
  await sleep(150);
  const st = await run(`__sc.S.fire.items[0].actions.map((s) => s.type + ':' + s.model + ':' + s.act + ':' + s.num).join()`);
  check('inserting “grandMA3 · GO sequence 1” adds the step', st === 'console:ma3:go:1', st);
  check('the step says where it goes', await run(`/MA3 FOH.*OSC · UDP · Go\\+ Sequence 1/.test(document.querySelector('#fireInsp .sdev').textContent)`), await run(`document.querySelector('#fireInsp .sdev').textContent`));
  await shot('lighting-step.png');
  // pressing the Surface button sends it
  got.osc.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items[0])`); await sleep(400);
  check('pressing the Surface button sends the console command', got.osc.some((m) => m.args[0] === 'Go+ Sequence 1'), got.osc);

  // ---- Monitor pane (also sent to the web remote) lists the consoles
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor shows the four consoles', ['MA2 FOH', 'MA3 FOH', 'MagicQ', 'Titan'].every((n) => mon.some((x) => x.includes(n))), mon);
  check('Monitor: grandMA2 + Titan ready', mon.some((x) => /MA2 FOH.*Ready/.test(x)) && mon.some((x) => /Titan.*Ready/.test(x)), mon);
  const remoteMon = await run(`JSON.stringify(__sc.remoteLayoutPayload())`);
  check('web remote gets the same monitor rows', /MA2 FOH/.test(remoteMon) && /MagicQ/.test(remoteMon), remoteMon.slice(0, 300));
  await shot('lighting-monitor.png');

  const saved = await run(`JSON.stringify(__sc.S.devices.lx)`);
  check('consoles are saved in the project', /"model":"ma2".*"user":"administrator"/.test(saved) && /"prefix":"gma3"/.test(saved), saved);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'lighting test: FAILED' : 'lighting test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
