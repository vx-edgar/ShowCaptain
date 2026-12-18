'use strict';
// Headless test for Devices ▸ Audio consoles (Yamaha RCP, DiGiCo OSC, Allen & Heath MIDI, Midas M32 OSC, Lawo Ember+), their steps, presets and Monitor checks:
//   xvfb-run -a npx electron --no-sandbox test/audio.js --panel --sc-test
// Fake consoles run on 127.0.0.1: a Yamaha RCP TCP server, an Allen & Heath MIDI TCP sink, an OSC sink (DiGiCo + Midas, answers /xinfo) and an Ember+ provider.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));

const got = { rcp: [], midi: [], osc: [], ember: [] };
// Yamaha RCP: lines ended by LF; "set"/"ssrecall" lines answer OK, anything else ERROR
const rcp = net.createServer((sock) => { let b = ''; sock.on('data', (d) => { b += d.toString('latin1'); let i; while ((i = b.indexOf('\n')) >= 0) { const line = b.slice(0, i); b = b.slice(i + 1); got.rcp.push(line); sock.write(/^(set|ssrecall_ex|ssrecallt_ex) /.test(line) ? `OK ${line}\n` : `ERROR ${line} UnknownCommand\n`); } }); });
// Allen & Heath MIDI over TCP: collects bytes of each connection as hex
const midi = net.createServer((sock) => { const bs = []; sock.on('data', (d) => bs.push(...d)); sock.on('close', () => got.midi.push(bs.map((x) => x.toString(16).padStart(2, '0')).join(' '))); });
function oscDecode(b) {
  const str = (o) => { const e = b.indexOf(0, o); return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  let [addr, o] = str(0); let tags; [tags, o] = str(o);
  const args = [];
  for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(Math.round(b.readFloatBE(o) * 10000) / 10000); o += 4; } else if (t === 's') { let v; [v, o] = str(o); args.push(v); } }
  return { addr, tags, args };
}
const osc = dgram.createSocket('udp4');
osc.on('message', (m, rinfo) => { const d = oscDecode(m); got.osc.push(d); if (d.addr === '/xinfo') osc.send(Buffer.concat([Buffer.from('/xinfo\0\0,ssss\0\0\0'), Buffer.from('192.168.1.5\0M32 FOH\0M32\0\x34\x30\x2e\x30\0'.padEnd(32, '\0'))]), rinfo.port, rinfo.address); });

app.whenReady().then(async () => {
  const L = require('emberplus-connection'), { NumberedTreeNodeImpl, EmberNodeImpl, ParameterImpl, ParameterType, ParameterAccess } = Object.assign({}, L.Model, L.Types);
  const P = { rcp: await listen(rcp), midi: await listen(midi) };
  await new Promise((r) => osc.bind(0, '127.0.0.1', r)); P.osc = osc.address().port;
  const free = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const emb2 = new L.EmberServer(free, '127.0.0.1'); P.ember = free;
  emb2.onSetValue = async (n, v) => { got.ember.push(v); emb2.update(n, { value: v }); return true; };
  await emb2.init({ 1: new NumberedTreeNodeImpl(1, new EmberNodeImpl('Console', undefined, undefined, true), { 1: new NumberedTreeNodeImpl(1, new ParameterImpl(ParameterType.Real, 'Fader 1', undefined, 0, undefined, undefined, ParameterAccess.ReadWrite)) }) });
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  // ---- Devices ▸ Audio consoles
  await run(`__sc.presetAll = true; 0`);
  await run(`__sc.openDevices()`);
  check('Devices has an “Audio consoles” section', await run(`[...document.querySelectorAll('#devBody .devgrp summary span')].map((x) => x.textContent).includes('Audio consoles')`));
  check('it sits after Lighting consoles', /,lighting,audio,projectors,/.test(',' + (await run(`[...document.querySelectorAll('#devBody .devgrp')].map((d) => d.dataset.grp).join()`)) + ','));
  for (let n = 0; n < 7; n++) await run(`document.querySelector('#devBody [data-dva=add][data-kind=au]').click()`);
  check('＋ Add console adds a Yamaha CL first', (await run(`__sc.S.devices.au.map((d) => d.model + ':' + d.port).join()`)) === 'ycl:49280,ycl:49280,ycl:49280,ycl:49280,ycl:49280,ycl:49280,ycl:49280');
  check('default names say Mixer', (await run(`__sc.S.devices.au[0].name`)) === 'Mixer 1');
  const setModel = (n, v) => run(`(() => { const s = document.querySelectorAll('#devBody .devrow.sub[data-kind=au] select[data-dv=model]')[${n}]; s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const types = ['ycl', 'dsd', 'asq', 'adl', 'aav', 'm32', 'lmc'];
  for (let n = 1; n < 7; n++) await setModel(n, types[n]);
  check('changing the type sets that console’s port', (await run(`__sc.S.devices.au.map((d) => d.model + ':' + d.port).join()`)) === 'ycl:49280,dsd:7001,asq:51325,adl:51325,aav:51325,m32:10023,lmc:9000');
  check('the type list has every brand', await run(`(() => { const s = document.querySelector('#devBody .devrow.sub[data-kind=au] select[data-dv=model]'); return [...s.querySelectorAll('optgroup')].map((g) => g.label).join() + '|' + s.options.length; })()`) === 'Yamaha,DiGiCo,Allen & Heath,Midas,Lawo|17');
  check('only Allen & Heath rows have a MIDI channel', await run(`(() => { const r = document.querySelectorAll('#devBody .devrow.sub[data-kind=au]'); return [...r].map((x) => !!x.querySelector('[data-dv=midiCh]')).join(); })()`) === 'false,false,true,true,true,false,false');
  check('hint says not tried on a real console', await run(`/not tried on a real console/.test(document.querySelector('#devBody .g-audio .hint').textContent)`));
  const typeIn = (n, k, v) => run(`(() => { const i = document.querySelectorAll('#devBody .devrow[data-kind=au] [data-dv=${k}]')[${n}]; i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const names = ['CL5', 'SD12', 'SQ-7', 'dLive', 'Avantis', 'M32', 'Lawo'], ports = [P.rcp, P.osc, P.midi, P.midi, P.midi, P.osc, P.ember];
  for (let n = 0; n < 7; n++) { await typeIn(n, 'name', names[n]); await typeIn(n, 'ip', '127.0.0.1'); await typeIn(n, 'port', ports[n]); }
  await run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind=au] [data-dv=midiCh]'); i.value = '3'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);      // the first A&H row (SQ)
  check('MIDI channel is saved (1–16)', (await run(`__sc.S.devices.au[2].midiCh`)) === 3);
  await run(`__sc.openDevices()`);
  await run(`document.querySelector('[data-dvsec=audio]').click()`);
  await shot('audio-devices.png');
  await run(`document.querySelector('#devBody [data-dva=test][data-kind=au]').click()`);
  await sleep(4000);
  const tres = await run(`document.querySelector('#devBody .devres[data-res=au]').textContent`);
  check('Test: Yamaha port open', /CL5[^:]*: Yamaha RCP port \d+ open/.test(tres), tres);
  // OSC never answers: with ping (a real network) it says “can’t be confirmed”; without ping (this test box) “not on the network”
  check('Test: DiGiCo OSC is listed', /SD12[^:]*: (.*can’t be confirmed|not on the network)/.test(tres), tres);
  check('Test: A&H MIDI port open', /SQ-7[^:]*: A&H MIDI port \d+ open/.test(tres) && /Avantis[^:]*: A&H MIDI port \d+ open/.test(tres), tres);
  check('Test: M32 answers /xinfo', /M32[^:]*: Midas \/ X32 answering/.test(tres), tres);
  check('Test: Lawo Ember+ port open', /Lawo[^:]*: Lawo Ember\+ port \d+ open/.test(tres), tres);

  // ---- steps
  const ex = (o) => run(`__sc.execStep(Object.assign({ type: 'audio', on: true, model: 'ycl', dev: '*', act: 'scene', strip: 'InCh', num: 1, lvl: 0, scene: '1', bank: 'a', cmd: '', path: '', value: '' }, ${JSON.stringify(o)}))`);
  await run(`(() => { const D = __sc.S.devices.au; for (const m of ['ytf', 'ypm', 'ydm7', 'ydm3']) D.push({ id: 'y' + m, name: m, ip: '127.0.0.1', port: ${P.rcp}, on: true, model: m, midiCh: 1 }); })()`);
  // Yamaha RCP
  let r = await ex({ model: 'ycl', act: 'scene', scene: '5' }); await sleep(100);
  check('Yamaha CL scene recall', r.ok && got.rcp.slice(-1)[0] === 'ssrecall_ex MIXER:Lib/Scene 5', [r, got.rcp]);
  const yam = [[{ model: 'ycl', act: 'level', strip: 'InCh', num: 3, lvl: -10 }, 'set MIXER:Current/InCh/Fader/Level 2 0 -1000'], [{ model: 'ycl', act: 'level', strip: 'Mix', num: 1, lvl: -100 }, 'set MIXER:Current/Mix/Fader/Level 0 0 -32768'],
    [{ model: 'ycl', act: 'level', strip: 'DCA', num: 2, lvl: 10 }, 'set MIXER:Current/DCA/Fader/Level 1 0 1000'], [{ model: 'ycl', act: 'mute', strip: 'InCh', num: 1 }, 'set MIXER:Current/InCh/Fader/On 0 0 0'],
    [{ model: 'ycl', act: 'unmute', strip: 'InCh', num: 1 }, 'set MIXER:Current/InCh/Fader/On 0 0 1'], [{ model: 'ycl', act: 'mute', strip: 'mg', num: 2 }, 'set MIXER:Current/MuteMaster/On 1 0 1'],
    [{ model: 'ytf', act: 'scene', scene: '7', bank: 'b' }, 'ssrecall_ex scene_b 7'], [{ model: 'ypm', act: 'scene', scene: '5' }, 'ssrecallt_ex MIXER:Lib/Scene "5.00"'], [{ model: 'ydm7', act: 'scene', scene: '12.50' }, 'ssrecallt_ex scene_a "12.50"'],
    [{ model: 'ydm3', act: 'unmute', strip: 'mg', num: 1 }, 'set MIXER:Current/MuteGrpCtrl/On 0 0 0'], [{ model: 'ycl', act: 'custom', cmd: 'set MIXER:Current/St/Fader/On 0 0 1' }, 'set MIXER:Current/St/Fader/On 0 0 1']];
  for (const [o, line] of yam) { got.rcp.length = 0; r = await ex(o); await sleep(60); check(`Yamaha ${o.model} ${o.act}: ${line}`, r.ok && got.rcp.join('|') === line, [r, got.rcp]); }
  r = await ex({ model: 'ycl', act: 'custom', cmd: 'blorp' }); check('Yamaha refused line shows the console error', !r.ok && /ERROR/.test(r.info), r);
  r = await ex({ model: 'ycl', act: 'level', strip: 'InCh', num: 99 }); check('Yamaha channel out of range refused', !r.ok && /1–72/.test(r.info), r);
  r = await ex({ model: 'ytf', act: 'level', strip: 'InCh', num: 1, lvl: 20 }); check('Yamaha level above +10 dB refused', !r.ok && /\+10/.test(r.info), r);
  // DiGiCo OSC
  got.osc.length = 0;
  for (const o of [{ act: 'snapnext' }, { act: 'snapprev' }, { act: 'snaprecall', num: 4 }, { act: 'level', strip: 'Input_Channels', num: 5, lvl: -6 }, { act: 'level', strip: 'Aux_Outputs', num: 1, lvl: -100 }, { act: 'mute', strip: 'Input_Channels', num: 2 }, { act: 'unmute', strip: 'Control_Groups', num: 1 }, { act: 'macro', num: 3 }, { act: 'custom', cmd: '/Input_Channels/1/fader f:-20' }]) { r = await ex(Object.assign({ model: 'dsd' }, o)); if (!r.ok) check('DiGiCo ' + o.act, false, r); }
  await sleep(200);
  const dg = got.osc.map((m) => m.addr + ' ' + m.tags + ' ' + m.args.join(' ')).join(' | ');
  check('DiGiCo OSC messages', dg === '/Snapshots/Fire_Next_Snapshot ,  | /Snapshots/Fire_Prev_Snapshot ,  | /Snapshots/Recall_Snapshot/4 ,  | /Input_Channels/5/fader ,f -6 | /Aux_Outputs/1/fader ,f -150 | /Input_Channels/2/mute ,f 1 | /Control_Groups/1/mute ,f 0 | /Macros/Buttons/press ,i 3 | /Input_Channels/1/fader ,f -20', dg);
  // Midas M32
  got.osc.length = 0;
  for (const o of [{ act: 'scene', num: 3 }, { act: 'snippet', num: 1 }, { act: 'cue', num: 2 }, { act: 'level', strip: 'ch', num: 1, lvl: 0 }, { act: 'level', strip: 'bus', num: 3, lvl: -100 }, { act: 'level', strip: 'st', num: 1, lvl: 10 }, { act: 'mute', strip: 'ch', num: 12 }, { act: 'unmute', strip: 'dca', num: 2 }, { act: 'mute', strip: 'mg', num: 1 }, { act: 'level', strip: 'dca', num: 1, lvl: -20 }, { act: 'custom', cmd: '/ch/01/mix/fader 0.75' }]) { r = await ex(Object.assign({ model: 'm32' }, o)); if (!r.ok) check('M32 ' + o.act, false, r); }
  await sleep(200);
  const mm = got.osc.map((m) => m.addr + ' ' + m.tags + ' ' + m.args.join(' ')).join(' | ');
  check('Midas M32 OSC messages', mm === '/-action/goscene ,i 3 | /-action/gosnippet ,i 1 | /-action/gocue ,i 2 | /ch/01/mix/fader ,f 0.75 | /bus/03/mix/fader ,f 0 | /main/st/mix/fader ,f 1 | /ch/12/mix/on ,i 0 | /dca/2/on ,i 1 | /config/mute/1 ,i 1 | /dca/1/fader ,f 0.375 | /ch/01/mix/fader ,f 0.75', mm);
  // Allen & Heath MIDI (bytes arrive when the connection closes)
  got.midi.length = 0;
  const ahs = [[{ model: 'asq', act: 'scene', scene: '5' }, 'b2 00 00 c2 04'], [{ model: 'asq', act: 'scene', scene: '200' }, 'b2 00 01 c2 47'], [{ model: 'asq', act: 'mute', strip: 'inputChannel', num: 1 }, 'b2 63 00 b2 62 00 b2 06 00 b2 26 01'],
    [{ model: 'asq', act: 'unmute', strip: 'lr', num: 1 }, 'b2 63 00 b2 62 44 b2 06 00 b2 26 00'], [{ model: 'asq', act: 'mute', strip: 'dca', num: 2 }, 'b2 63 02 b2 62 01 b2 06 00 b2 26 01'], [{ model: 'asq', act: 'mute', strip: 'muteGroup', num: 3 }, 'b2 63 04 b2 62 02 b2 06 00 b2 26 01'],
    [{ model: 'adl', act: 'mute', strip: 'input', num: 5 }, '90 04 7f 04 00'], [{ model: 'adl', act: 'unmute', strip: 'dca', num: 1 }, '94 36 3f 36 00'], [{ model: 'adl', act: 'mute', strip: 'muteGroup', num: 2 }, '94 4f 7f 4f 00'],
    [{ model: 'adl', act: 'mute', strip: 'aux', num: 3 }, '92 02 7f 02 00'],
    [{ model: 'aav', act: 'scene', scene: '300' }, 'b0 00 02 c0 2b'], [{ model: 'aav', act: 'custom', cmd: 'B0 00 00 C0 04' }, 'b0 00 00 c0 04']];
  const midiDev = (m) => ({ asq: 2, adl: 3, aav: 4 })[m];
  for (const [o, hex] of ahs) { const before = got.midi.length; r = await ex(o); for (let i = 0; i < 30 && got.midi.length === before; i++) await sleep(50); check(`A&H ${o.model} ${o.act}${o.strip ? ' ' + o.strip : ''}: ${hex}`, r.ok && got.midi.length === before + 1 && got.midi[got.midi.length - 1] === hex, [r, got.midi.slice(-1)]); }
  await run(`__sc.S.devices.au[2].midiCh = 1`); r = await ex({ model: 'asq', act: 'scene', scene: '1' }); await sleep(150);
  check('MIDI channel 1 uses status bytes B0 / C0', got.midi.slice(-1)[0] === 'b0 00 00 c0 00', got.midi.slice(-1));
  r = await ex({ model: 'aqu', act: 'scene', scene: '101' }); check('Qu scene 101 refused (Qu has 100)', !r.ok && /1–100/.test(r.info), r);
  r = await ex({ model: 'aav', act: 'custom', cmd: 'B0 0' }); check('MIDI bytes must be pairs', !r.ok && /pairs/.test(r.info), r);
  // Lawo Ember+
  r = await ex({ model: 'lmc', act: 'set', path: '1.1', value: '-6.5' }); check('Lawo Ember+ set by number path', r.ok && got.ember.slice(-1)[0] === -6.5, [r, got.ember]);
  r = await ex({ model: 'lrb', act: 'set', path: 'Console.Fader 1', value: '3' }); check('Lawo Ember+ set by name path', r.ok && got.ember.slice(-1)[0] === 3, [r, got.ember]);
  r = await ex({ model: 'lmc', act: 'set', path: '1.9', value: '1' }); check('Lawo unknown path is reported', !r.ok && /find node|not found/.test(r.info), r);
  r = await ex({ model: 'lmc', act: 'set', path: '', value: '1' }); check('Lawo empty path refused', !r.ok && /path/i.test(r.info), r);
  // devices switched off / missing
  await run(`__sc.S.devices.au[0].on = false`);
  r = await ex({ model: 'yql', act: 'scene' }); check('a console switched off in Devices gets nothing (a QL uses the CL commands)', !r.ok && /No Yamaha console/.test(r.info), r);
  await run(`__sc.S.devices.au[0].on = true`);
  check('Ember+ parse: numbers, booleans, text', require('../ember.js').parseValue('-3.5') === -3.5 && require('../ember.js').parseValue('TRUE') === true && require('../ember.js').parseValue('abc') === 'abc');

  // ---- Insert preset groups on a Surface button
  await run(`document.querySelector('#devClose').click()`);
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  for (const g of ['Yamaha CL / QL', 'Yamaha RIVAGE PM', 'Yamaha TF', 'Yamaha DM3', 'Yamaha DM7', 'DiGiCo SD / Quantum', 'Allen & Heath SQ', 'Allen & Heath dLive', 'Allen & Heath Avantis', 'Midas M32', 'Lawo mc²']) check(`preset group “${g}”`, groups.some((x) => x.startsWith(g)), groups);
  check('audio groups come after the lighting consoles', groups.findIndex((x) => /^Yamaha CL/.test(x)) > groups.findIndex((x) => /^Obsidian/.test(x)), groups);
  check('audio groups say they are untested', await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => /^(Yamaha|DiGiCo|Allen|Midas|Lawo)/.test(d.querySelector('summary').textContent)).every((d) => /Not tried on a real console/.test(d.querySelector('.pnote, .note, p') ? d.querySelector('.pnote, .note, p').textContent : d.textContent))`));
  const pfails = await run(`__sc.audioPresetErrors()`);
  check('every audio preset makes a valid command (the empty Lawo one asks for a path)', pfails.length === 1 && /Lawo/.test(pfails[0]) && /Ember\+ path/.test(pfails[0]), pfails);
  const nPre = await run(`__sc.audioPresetErrors.length + [...document.querySelectorAll('.pwback .pgrp')].filter((d) => /^(Yamaha|DiGiCo|Allen|Midas|Lawo)/.test(d.querySelector('summary').textContent)).reduce((n, d) => n + d.querySelectorAll('.pitem').length, 0)`);
  check('audio presets listed (90+)', nPre >= 90, nPre);
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /^Yamaha CL/.test(s.textContent)).click()`);
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Recall scene 3').click()`);
  await sleep(150);
  const st = await run(`__sc.S.fire.items[0].actions.map((s) => s.type + ':' + s.model + ':' + s.act + ':' + s.scene).join()`);
  check('inserting “Yamaha CL · Recall scene 3” adds the step', st === 'audio:ycl:scene:3', st);
  check('the step says where it goes', await run(`/CL5.*Yamaha RCP · TCP · ssrecall_ex MIXER:Lib\\/Scene 3/.test(document.querySelector('#fireInsp .sdev').textContent)`), await run(`document.querySelector('#fireInsp .sdev').textContent`));
  await run(`(() => { const f = [...document.querySelectorAll('#fireInsp summary')].find((x) => /Function/.test(x.textContent)); if (f && !f.parentNode.open) f.click(); })()`);
  await shot('audio-step.png');
  got.rcp.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items[0])`); await sleep(500);
  check('pressing the Surface button sends the console command', got.rcp.includes('ssrecall_ex MIXER:Lib/Scene 3'), got.rcp);

  // ---- Toggle button: Mute = ON, Unmute = OFF
  const tg = await run(`(() => { const st = { type: 'audio', on: true, model: 'ycl', dev: '*', act: 'mute', strip: 'InCh', num: 1, lvl: 0, scene: '1', bank: 'a', cmd: '', path: '', value: '' }; return [__sc.withToggleValue([st], '1')[0].act, __sc.withToggleValue([st], '0')[0].act, __sc.withToggleValue([Object.assign({}, st, { act: 'level', lvl: -5 })], '0')[0].lvl].join(); })()`);
  check('Toggle: ON keeps Mute, OFF becomes Unmute, a level goes to off', tg === 'mute,unmute,-100', tg);

  // ---- Monitor pane + Device map list the consoles
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor shows the audio consoles', ['CL5', 'SD12', 'SQ-7', 'M32', 'Lawo'].every((n) => mon.some((x) => x.includes(n))), mon);
  check('Monitor: Yamaha, A&H and Lawo ready', mon.some((x) => /CL5.*Ready/.test(x)) && mon.some((x) => /SQ-7.*Ready/.test(x)) && mon.some((x) => /Lawo.*Ready/.test(x)), mon);
  const saved = await run(`JSON.stringify(__sc.S.devices.au)`);
  check('consoles are saved in the project', /"model":"asq".*"midiCh":1/.test(saved) && /"model":"lmc"/.test(saved), saved);
  const clean = await run(`JSON.stringify(__sc.cleanDevices({ au: [{ model: 'nope', port: 99999, midiCh: 40, ip: ' 1.2.3.4 ' }] }).au)`);
  check('bad saved values are cleaned (type, port, MIDI channel)', /"model":"ycl"/.test(clean) && /"port":65535/.test(clean) && /"midiCh":16/.test(clean) && /"ip":"1.2.3.4"/.test(clean), clean);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'audio test: FAILED' : 'audio test: all ok');
  emb2.discard();
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
