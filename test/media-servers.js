'use strict';
// Headless test for Devices ▸ Media servers ▸ vMix and Millumin, their steps, presets, toggle buttons and Monitor checks:
//   xvfb-run -a npx electron --no-sandbox test/media-servers.js --panel --sc-test
// A fake vMix TCP API and an OSC sink (Millumin) run on 127.0.0.1.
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

const got = { vmix: [], osc: [] };
// vMix TCP API: "VERSION OK" greeting, then "FUNCTION OK Completed" (or ER for an unknown function)
const vmix = net.createServer((sock) => {
  let buf = '';
  sock.on('error', () => {});      // the app may hang up before the reply when it does not wait for one
  sock.write('VERSION OK 27.0.0.49\r\n');
  sock.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      got.vmix.push(line);
      sock.write(/^FUNCTION Blorp/.test(line) ? 'FUNCTION ER Function not found\r\n' : 'FUNCTION OK Completed\r\n');
    }
  });
});
function oscDecode(b) {
  const str = (o) => { const e = b.indexOf(0, o); return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  let [addr, o] = str(0); let tags; [tags, o] = str(o);
  const args = [];
  for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(Math.round(b.readFloatBE(o) * 1000) / 1000); o += 4; } else if (t === 's') { let v; [v, o] = str(o); args.push(v); } }
  return { addr, tags, args };
}
const osc = dgram.createSocket('udp4'); osc.on('message', (m) => got.osc.push(oscDecode(m)));
const fmt = (m) => (m.addr + ' ' + m.tags + ' ' + m.args.join(' ')).trim();

app.whenReady().then(async () => {
  const P = { vmix: await listen(vmix) };
  await new Promise((r) => osc.bind(0, '127.0.0.1', r)); P.osc = osc.address().port;
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  // ---- Devices ▸ Media servers
  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`__sc.openDevices()`);
  const addM = (k) => run(`(() => { document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]').click(); const s = [...document.querySelectorAll('#devBody .devgrp[data-grp=media] select[data-dv=model]')].pop(); if (s.value !== '${k}') { s.value = '${k}'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
  const heads = await run(`document.querySelector('#devBody .devgrp[data-grp=media]').textContent`);
  check('Media servers has vMix and Millumin', /vMix/.test(heads) && /Millumin/.test(heads), heads);
  await addM('vmixpc'); await sleep(150); await addM('milpc'); await sleep(150);
  check('＋ Add names the first one Main', (await run(`__sc.S.devices.vmix.pcs[0].name + ',' + __sc.S.devices.mil.pcs[0].name`)) === 'Main,Main');
  const typeIn = (kind, k, v) => run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind=${kind}] [data-dv=${k}]'); i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const typePort = (k, v) => run(`(() => { const i = document.querySelector('#devBody [data-dvs="${k}"]'); i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn('vmixpc', 'name', 'vMix A'); await typeIn('vmixpc', 'ip', '127.0.0.1'); await typePort('vmix.port', P.vmix);
  await typeIn('milpc', 'name', 'Millumin Mac'); await typeIn('milpc', 'ip', '127.0.0.1'); await typePort('mil.port', P.osc);
  check('ports saved', (await run(`__sc.S.devices.vmix.port + ',' + __sc.S.devices.mil.port`)) === `${P.vmix},${P.osc}`);
  check('both hints say not tried on real gear', await run(`((h) => /not tried on a real vMix/.test(h) && /not tried on a real Millumin/.test(h))([...document.querySelectorAll('#devBody .devgrp[data-grp=media] .hint')].map((x) => x.textContent).join(' '))`));
  await shot('media-devices.png');
  await run(`document.querySelector('#devBody [data-dva=test][data-kind=vmix]').click()`);
  await sleep(3000);
  const tres = await run(`document.querySelector('#devBody .devres[data-res=vmix]').textContent`);
  check('Test connection: vMix answers with its version', /vMix A[^:]*: vMix 27\.0\.0\.49 answering/.test(tres), tres);

  // ---- vMix steps
  const vx = (o) => run(`__sc.execStep(Object.assign({ type: 'vmix', on: true, act: 'cut', input: '', ms: 1000, num: 1, ovl: 1, value: '', name: '', fn: '', params: '' }, ${JSON.stringify(o)}))`);
  got.vmix.length = 0;
  const cases = [
    [{ act: 'cut' }, 'FUNCTION Cut'], [{ act: 'fade', input: '2', ms: 1500 }, 'FUNCTION Fade Input=2&Duration=1500'], [{ act: 'stinger', num: 2 }, 'FUNCTION Stinger2'],
    [{ act: 'preview', input: 'Camera 1' }, 'FUNCTION PreviewInput Input=Camera%201'], [{ act: 'ovin', ovl: 2, input: '3' }, 'FUNCTION OverlayInput2In Input=3'], [{ act: 'ovout', ovl: 2 }, 'FUNCTION OverlayInput2Out'],
    [{ act: 'recstart' }, 'FUNCTION StartRecording'], [{ act: 'strstart', value: '1' }, 'FUNCTION StartStreaming Value=1'], [{ act: 'volume', input: '1', value: '150' }, 'FUNCTION SetVolume Input=1&Value=100'],
    [{ act: 'volfade', input: '1', value: '0', ms: 2000 }, 'FUNCTION SetVolumeFade Input=1&Value=0%2C2000'], [{ act: 'settext', input: '3', name: 'Headline.Text', value: 'Hi & welcome' }, 'FUNCTION SetText Input=3&SelectedName=Headline.Text&Value=Hi%20%26%20welcome'],
    [{ act: 'scriptstart', value: 'Script1' }, 'FUNCTION ScriptStart Value=Script1'], [{ act: 'tbar', value: '128' }, 'FUNCTION SetFader Value=128'], [{ act: 'custom', fn: 'SetZoom', params: 'Input=1&Value=2' }, 'FUNCTION SetZoom Input=1&Value=2']];
  let allOk = true;
  for (const [o] of cases) { const r = await vx(o); if (!r.ok) { allOk = false; check('vMix step ok', false, [o, r]); } }
  check('vMix steps all report done', allOk);
  const want = cases.map((c) => c[1]);
  check('vMix TCP lines are right', JSON.stringify(got.vmix) === JSON.stringify(want), got.vmix);
  let r = await vx({ act: 'custom', fn: 'Blorp' });
  check('a refused vMix function shows vMix’s reason', !r.ok && /vMix refused Blorp: Function not found/.test(r.info), r);
  r = await vx({ act: 'preview', input: '' });
  check('a missing input is reported', !r.ok && /Enter the vMix input/.test(r.info), r);

  // ---- Millumin steps
  const ml = (o) => run(`__sc.execStep(Object.assign({ type: 'millumin', on: true, act: 'col', target: '1', layer: '', time: '0', value: 1, fade: 0, from: '', path: '', address: '/action/', args: '' }, ${JSON.stringify(o)}))`);
  got.osc.length = 0;
  for (const o of [{ act: 'col', target: '3' }, { act: 'col', target: 'Intro Loop' }, { act: 'colnext' }, { act: 'play' }, { act: 'gototime', time: '00:01:00.000' }, { act: 'gototime', time: '-10' },
    { act: 'segment', target: 'Act 1' }, { act: 'mstart', target: '7' }, { act: 'mstart', target: '', layer: 'Screen L' }, { act: 'mstop', layer: '' }, { act: 'opacity', layer: 'Layer 1', value: 0.5 },
    { act: 'mvideo', value: 0 }, { act: 'tcon' }, { act: 'open', path: '/Users/show/My Show.millumin' }]) { r = await ml(o); if (!r.ok) check('Millumin step ok', false, [o, r]); }
  await sleep(200);
  const mm = got.osc.map(fmt);
  const mwant = ['/action/launchColumn ,i 3', '/action/launchColumn ,s Intro Loop', '/action/launchNextColumn ,', '/action/play ,', '/action/goToTime ,s 00:01:00.000', '/action/goToTime ,f -10',
    '/action/goToTimelineSegment ,s Act 1', '/selectedLayer/startMedia ,i 7', '/layer:Screen L/startMedia ,', '/selectedLayer/stopMedia ,', '/layer:Layer 1/opacity ,f 0.5', '/masterVideo ,f 0', '/action/displayTestCard ,', '/action/openProject ,s /Users/show/My Show.millumin'];
  check('Millumin OSC messages are right', JSON.stringify(mm) === JSON.stringify(mwant), mm);
  got.osc.length = 0;
  await ml({ act: 'mvideo', value: 1 }); r = await ml({ act: 'mvideo', value: 0, fade: 400 }); await sleep(200);
  const fv = got.osc.filter((m) => m.addr === '/masterVideo').map((m) => m.args[0]);
  check('Millumin master video fade sends the in-between values', fv.length >= 5 && fv[1] < 1 && fv[fv.length - 1] === 0, fv);

  // ---- presets
  const pfails = await run(`__sc.mediaPresetErrors()`);
  check('every vMix / Millumin preset makes a valid command', pfails.length === 0, pfails);
  await run(`document.querySelector('#devClose').click()`);
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  check('preset groups for vMix and Millumin', groups.some((x) => /^vMix/.test(x)) && groups.some((x) => /^Millumin/.test(x)), groups);
  check('they sit with the media servers, after Hive', groups.findIndex((x) => /^vMix/.test(x)) > groups.findIndex((x) => /^Hive/.test(x)) && groups.findIndex((x) => /^Millumin/.test(x)) < groups.findIndex((x) => /^Analog Way/.test(x)), groups);
  const cnt = await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => /^(vMix|Millumin)/.test(d.querySelector('summary').textContent)).map((d) => d.querySelectorAll('.pitem').length)`);
  check('lots of presets (vMix 50+, Millumin 35+)', cnt[0] >= 50 && cnt[1] >= 35, cnt);
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /^vMix/.test(s.textContent)).click()`);
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Fade 1 s (Preview → Output)').click()`);
  await sleep(150);
  check('the step says where it goes', await run(`/vMix A.*TCP \\d+ · FUNCTION Fade Duration=1000/.test(document.querySelector('#fireInsp .sdev').textContent)`), await run(`document.querySelector('#fireInsp .sdev').textContent`));
  await shot('media-step.png');
  got.vmix.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items[0])`); await sleep(400);
  check('pressing the Surface button sends it to vMix', got.vmix.includes('FUNCTION Fade Duration=1000'), got.vmix);

  // ---- toggle buttons: pairs swap, values follow ON / OFF
  const tw = (st, val) => run(`__sc.withToggleValue([${JSON.stringify(st)}], ${JSON.stringify(val)})[0]`);
  check('vMix Start recording is toggle-suited', await run(`__sc.toggleSuited({ type: 'vmix', act: 'recstart' })`));
  check('vMix Cut is not toggle-suited', !(await run(`__sc.toggleSuited({ type: 'vmix', act: 'cut' })`)));
  check('toggle OFF turns Start recording into Stop recording', (await tw({ type: 'vmix', act: 'recstart' }, 0)).act === 'recstop');
  check('toggle ON keeps Overlay in', (await tw({ type: 'vmix', act: 'ovin', ovl: 1, input: '3' }, 1)).act === 'ovin');
  check('toggle OFF turns Overlay in into Overlay out', (await tw({ type: 'vmix', act: 'ovin', ovl: 1, input: '3' }, 0)).act === 'ovout');
  check('toggle ON turns Stop streaming into Start streaming', (await tw({ type: 'vmix', act: 'strstop' }, 1)).act === 'strstart');
  check('toggle OFF turns Millumin Launch column into Stop column', (await tw({ type: 'millumin', act: 'col', target: '1' }, 0)).act === 'colstop');
  check('toggle OFF turns Millumin full screen off', (await tw({ type: 'millumin', act: 'fson' }, 0)).act === 'fsoff');
  check('toggle value goes into Millumin opacity', (await tw({ type: 'millumin', act: 'opacity', value: 1 }, 0)).value === 0);

  // ---- Surface faders / knobs driving vMix and Millumin
  await run(`(() => { __sc.addFireItem('slider'); __sc.renderFire(); })()`);
  const fid = await run(`__sc.S.fire.items[__sc.S.fire.items.length - 1].id`);
  const setFF = (k, v) => run(`(() => { const e = document.querySelector('#fireInsp [data-ff=${k}]'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
  const F = `__sc.S.fire.items.find((x) => x.id === '${fid}')`;
  const targets = await run(`[...document.querySelectorAll('#fireInsp [data-ff=target] option')].map((o) => o.textContent)`);
  check('fader target list has vMix and Millumin', targets.some((x) => /^vMix/.test(x)) && targets.some((x) => /^Millumin/.test(x)), targets);
  await setFF('target', 'vmix'); await sleep(100);
  check('vMix fader starts as master volume 0–100', (await run(`[${F}.vmixAct, ${F}.min, ${F}.max, ${F}.label].join()`)) === 'mastervol,0,100,vMix master volume', await run(`[${F}.vmixAct, ${F}.min, ${F}.max, ${F}.label].join()`));
  check('fader says where it goes', await run(`/vMix A.*TCP/.test(document.querySelector('#fireInsp .sdev').textContent)`));
  got.vmix.length = 0;
  await run(`(() => { const it = ${F}; it.value = 42; __sc.sliderSend(it, true); })()`); await sleep(500);
  check('master volume fader sends SetMasterVolume', got.vmix.includes('FUNCTION SetMasterVolume Value=42'), got.vmix);
  await setFF('vmixAct', 'volume'); await sleep(100);
  check('input volume asks for the input', await run(`!!document.querySelector('#fireInsp [data-ff=vmixInput]')`));
  await setFF('vmixInput', '2');
  await run(`(() => { const it = ${F}; it.value = 75; __sc.sliderSend(it, true); })()`); await sleep(500);
  check('input volume fader sends SetVolume for input 2', got.vmix.includes('FUNCTION SetVolume Input=2&Value=75'), got.vmix);
  await setFF('vmixAct', 'tbar'); await sleep(100);
  check('T-bar range is 0–255', (await run(`${F}.max`)) === 255);
  got.vmix.length = 0;
  await run(`(() => { const it = ${F}; for (let k = 1; k <= 10; k++) { it.value = k * 20; __sc.sliderSend(it, false); } it.value = 255; __sc.sliderSend(it, true); })()`); await sleep(600);
  check('dragging the T-bar is thinned out and ends on the final value', got.vmix.length >= 1 && got.vmix.length <= 4 && got.vmix[got.vmix.length - 1] === 'FUNCTION SetFader Value=255', got.vmix);
  await setFF('target', 'mil'); await sleep(100);
  check('switching target renames an automatic label', (await run(`${F}.label`)) === 'Millumin layer opacity', await run(`${F}.label`));
  check('Millumin fader starts as layer opacity 0–1', (await run(`[${F}.milAct, ${F}.min, ${F}.max].join()`)) === 'opacity,0,1');
  await setFF('milLayer', 'Screen L');
  got.osc.length = 0;
  await run(`(() => { const it = ${F}; it.value = 0.25; __sc.sliderSend(it, false); it.value = 0.5; __sc.sliderSend(it, true); })()`); await sleep(300);
  check('Millumin opacity fader sends /layer:Screen L/opacity', got.osc.map(fmt).join(' | ') === '/layer:Screen L/opacity ,f 0.25 | /layer:Screen L/opacity ,f 0.5', got.osc.map(fmt));
  await setFF('milAct', 'mvideo'); await sleep(100);
  check('master video hides the layer box', !(await run(`!!document.querySelector('#fireInsp [data-ff=milLayer]')`)));
  got.osc.length = 0;
  await run(`(() => { const it = ${F}; it.value = 1; __sc.sliderSend(it, true); })()`); await sleep(300);
  check('Millumin master video fader', got.osc.map(fmt).join() === '/masterVideo ,f 1', got.osc.map(fmt));
  await shot('media-fader.png');
  const kept = await run(`(() => { const d = JSON.parse(JSON.stringify(__sc.S.fire)); return JSON.stringify(d.items.find((x) => x.id === '${fid}')); })()`);
  check('fader target is saved', /"target":"mil"/.test(kept) && /"milLayer":"Screen L"/.test(kept) && /"vmixInput":"2"/.test(kept), kept);

  // ---- Monitor pane (and the web remote) list them
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor shows vMix and Millumin', mon.some((x) => x.includes('vMix A')) && mon.some((x) => x.includes('Millumin Mac')), mon);
  check('Monitor: vMix ready', mon.some((x) => /vMix A.*Ready/.test(x)), mon);
  const remoteMon = await run(`JSON.stringify(__sc.remoteLayoutPayload())`);
  check('web remote gets the same monitor rows', /vMix A/.test(remoteMon) && /Millumin Mac/.test(remoteMon), remoteMon.slice(0, 300));
  await shot('media-monitor.png');

  const saved = await run(`JSON.stringify({ v: __sc.S.devices.vmix, m: __sc.S.devices.mil })`);
  check('vMix and Millumin are saved in the project', /"name":"vMix A"/.test(saved) && /"name":"Millumin Mac"/.test(saved), saved);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'media servers test: FAILED' : 'media servers test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
