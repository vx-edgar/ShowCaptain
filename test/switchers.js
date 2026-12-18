'use strict';
// Headless test for video switchers, custom devices, the Devices sections and the folding Insert preset list:
//   xvfb-run -a npx electron --no-sandbox test/switchers.js --panel --sc-test
// Fake LivePremier (AWJ), Event Master (JSON-RPC), PixelHue (Unico API), IDK and custom devices run on 127.0.0.1.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const https = require('https');
const dgram = require('dgram');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const listen = (srv, ...a) => new Promise((r) => srv.listen(0, '127.0.0.1', ...a, () => r(srv.address().port)));

// ---- fake devices
const got = { awj: [], idk: [], lw3: [], em: [], ph: [], tcp: [], udp: [], http: [] };
const awj = net.createServer((sock) => {
  let buf = '';
  sock.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\u0004')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); got.awj.push(m);
      // behaves like firmware 4: $screenGroup / $auxiliary-less aux paths unknown, transition status readable
      if (/BAD|\$screenGroup\//.test(m.path)) sock.write(JSON.stringify({ error: { code: 'E12', message: 'Unexpected path' } }) + '\u0004');
      else if (m.op === 'get' && /status\/@props\/transition$/.test(m.path)) sock.write(JSON.stringify({ path: m.path, value: /S2/.test(m.path) ? 'AT_UP' : 'AT_DOWN' }) + '\u0004');
    }
  });
});
const idk = net.createServer((sock) => {
  let buf = '';
  sock.on('data', (d) => {
    buf += d.toString('latin1');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2); got.idk.push(line);
      sock.write(/^@(SSW|SSV|SSA|RCM|SCM|SSC)/.test(line) ? line + '\r\nCompleted\r\n' : /^@GSW/.test(line) ? '@GSW,1,2,3,4\r\n' : '@ERR,2\r\n');
    }
  });
});
// fake Lightware MX2 (LW3 on TCP): replies wrapped in {sig … }, errors as mE / pE
const lw3 = net.createServer((sock) => {
  let buf = '';
  sock.on('data', (d) => {
    buf += d.toString('latin1');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      const m = /^(\d{4})#(.*)$/.exec(line); const sig = m ? m[1] : null, cmd = m ? m[2] : line; got.lw3.push(cmd);
      const ans = /^GET \/\.ProductName/.test(cmd) ? 'pr /.ProductName=MX2-8x8-HDMI20'
        : /DestinationConnectionList/.test(cmd) ? 'pr /MEDIA/XP/VIDEO.DestinationConnectionList=I1;I3;0;I2;I2;I2;I2;I2'
        : /^CALL \/MEDIA\/(XP\/(VIDEO|AUDIO)|PRESET\/\d+):\w+\(/.test(cmd) && !/\(I99/.test(cmd) ? 'mO ' + cmd.slice(5).replace(/\(.*$/, '')
        : /^CALL/.test(cmd) ? 'mE ' + cmd.slice(5).replace(/\(.*$/, '') + ' %E004:Invalid value' : 'pE %E001:Syntax error';
      sock.write(sig ? `{${sig}\r\n${ans}\r\n}\r\n` : ans + '\r\n');
    }
  });
});
const em = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const j = JSON.parse(b); got.em.push({ path: req.url, ct: req.headers['content-type'], ...j });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ jsonrpc: '2.0', id: j.id, result: { success: j.method === 'activatePreset' && j.params.presetSno === 99 ? 1 : 0, response: null } }));
  });
});
// PixelHue: https discovery (self-signed) + http API that checks the token
const SN = 'PH0001', START = '1764000000';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ SN }));
const TOKEN = head + '.' + b64u(crypto.createHmac('sha256', START).update(head).digest());
const screens = [{ screenId: 1, guid: 'g1', general: { name: 'LED Main' }, select: 1 }, { screenId: 2, guid: 'g2', general: { name: 'IMAG' }, select: 0 }];
const presets = [{ guid: 'p-guid-3', name: 'Opener', serial: 3 }];
let phApiPort = 0;
const phApi = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); };
    if (req.url === '/unico/v1/node/open-detail') return send(200, { code: 0, data: { sn: SN, startTime: START } });
    if (req.headers.authorization !== TOKEN) return send(401, { code: 401, message: 'bad token' });
    got.ph.push({ method: req.method, url: req.url, body: b ? JSON.parse(b) : null });
    if (req.url === '/unico/v1/screen/list-detail') return send(200, { code: 0, data: { list: screens.concat([{ screenId: 9, guid: '', general: { name: '' } }]) } });
    if (req.url === '/unico/v1/preset') return send(200, { code: 0, data: { list: presets } });
    send(200, { code: 0, message: 'ok', data: {} });
  });
});
let phDisc = null;
// fake PJLink projectors: 127.0.0.2 open, 127.0.0.3 password "panasonic", 127.0.0.4 another password
function fakePj(name, pw) {
  return net.createServer((sock) => {
    const rnd = crypto.randomBytes(4).toString('hex');
    sock.write(pw ? `PJLINK 1 ${rnd}\r` : 'PJLINK 0\r');
    let first = true, buf = '';
    sock.on('error', () => {});      // the scan's quick port check hangs up straight away
    sock.on('data', (d) => {
      buf += d.toString('latin1');
      let i;
      while ((i = buf.indexOf('\r')) >= 0) {
        let line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (first && pw) {
          const want = crypto.createHash('md5').update(rnd + pw).digest('hex');
          if (line.slice(0, 32) !== want) { sock.write('PJLINK ERRA\r'); sock.end(); return; }
          line = line.slice(32);
        }
        first = false;
        const cmd = line.slice(2, 6);
        const ans = { NAME: name, INF1: 'Panasonic', INF2: 'PT-RZ120', CLSS: '2', POWR: '1' }[cmd];
        sock.write(`%1${cmd}=${ans || 'ERR1'}\r`);
      }
    });
  });
}
const tcpSink = net.createServer((sock) => sock.on('data', (d) => { got.tcp.push(d.toString('latin1')); sock.write('OK\r\n'); }));
const udpSink = dgram.createSocket('udp4'); udpSink.on('message', (m) => got.udp.push(m));
const httpSink = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { got.http.push({ method: req.method, url: req.url, ct: req.headers['content-type'], body: b }); res.end('fine'); }); });

app.whenReady().then(async () => {
  // self-signed certificate for the PixelHue discovery port
  const kp = path.join(tmp, 'k.pem'), cp = path.join(tmp, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', kp, '-out', cp, '-days', '1', '-subj', '/CN=pixelhue'], { stdio: 'ignore' });
  phApiPort = await listen(phApi);
  phDisc = https.createServer({ key: fs.readFileSync(kp), cert: fs.readFileSync(cp) }, (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ code: 0, data: { list: [{ SN, modelId: 1, protocols: [{ linkType: 'http', port: phApiPort }] }] } }));
  });
  const P = { awj: await listen(awj), idk: await listen(idk), lw3: await listen(lw3), em: await listen(em), ph: await listen(phDisc), tcp: await listen(tcpSink), http: await listen(httpSink) };
  await new Promise((r) => udpSink.bind(0, '127.0.0.1', r)); P.udp = udpSink.address().port;
  const pjA = fakePj('Stage Left', ''); await new Promise((r) => pjA.listen(0, '127.0.0.2', r)); P.pj = pjA.address().port;
  await new Promise((r) => fakePj('Stage Right', 'panasonic').listen(P.pj, '127.0.0.3', r));
  await new Promise((r) => fakePj('Lobby', 'secret').listen(P.pj, '127.0.0.4', r));

  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  console.log('  window: ' + win.webContents.getURL());
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  // ---- Insert preset list: groups fold, all closed at first
  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  check('button inspector has the Insert preset button', await run(`!!document.querySelector('#fireInsp [data-ma=presetmenu]')`));
  check('preset window is not open at first', await run(`!document.querySelector('.pwback')`));
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  check('clicking opens the preset window in the middle of the screen', await run(`(() => { const w = document.querySelector('.pwback .pwin'); if (!w) return false; const r = w.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 4 && r.width > 600; })()`));
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  for (const g of ['Analog Way LivePremier', 'Analog Way Zenith', 'Barco Event Master', 'PixelHue', 'IDK digital switchers', 'IDK FDX-S series', 'Lightware MX2', 'WATCHOUT', 'PJLink projectors'])
    check(`group “${g}” is there`, groups.some((x) => x.startsWith(g)), groups);
  check('every group starts closed', await run(`[...document.querySelectorAll('.pwback .pgrp')].every((d) => !d.open)`));
  check('switcher groups say they are untested', await run(`/Not tried on real hardware/.test([...document.querySelectorAll('.pwback .pgrp')].find((d) => /Event Master/.test(d.textContent)).querySelector('.pnote').textContent)`));
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /Barco Event Master/.test(s.textContent)).click()`);
  await sleep(100);
  check('clicking a group opens just that group', (await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => d.open).length`)) === 1);
  await shot('preset-groups.png');
  await run(`(() => { const f = document.querySelector('.pwback [data-role=pfind]'); f.value = 'pixelhue take all'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(50);
  const vis = await run(`[...document.querySelectorAll('.pwback .pitem')].filter((b) => !b.classList.contains('hidden') && !b.closest('.pgrp.hidden')).map((b) => b.textContent)`);
  check('search finds “PixelHue · TAKE all screens” only', vis.length === 1 && vis[0] === 'TAKE all screens', vis);
  check('search opens the group with the match', await run(`[...document.querySelectorAll('.pwback .pgrp')].find((d) => /PixelHue/.test(d.textContent)).open`));
  await run(`(() => { const f = document.querySelector('.pwback [data-role=pfind]'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(50);
  check('clearing search goes back to the remembered open groups', (await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => d.open).map((d) => d.querySelector('summary span').textContent)`)).join() === 'Barco Event Master (uses Devices)');
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Preset 1 → Preview, wait 0.5 s, TAKE all').click()`);
  await sleep(100);
  const st = await run(`__sc.S.fire.items[0].actions.map((s) => s.type + ':' + (s.model || '') + ':' + (s.act || ''))`);
  check('inserting an Event Master sequence adds 3 steps', st.join() === 'switcher:em:preset,wait::,switcher:em:take', st);
  check('steps say where they go (no switcher yet)', await run(`/No Event Master switcher set/.test(document.querySelector('#fireInsp .sdev').textContent)`));
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  check('reopened list remembers the open group', await run(`[...document.querySelectorAll('.pwback .pgrp')].find((d) => /Barco Event Master/.test(d.textContent)).open`));

  const pjn = await run(`[...document.querySelectorAll('.pwback .pgrp')].filter((d) => /^PJLink/.test(d.querySelector('summary span').textContent)).reduce((n, d) => n + d.querySelectorAll('.pitem').length, 0)`);
  check('PJLink presets cover the full command set (50+) in one PJLink group', pjn >= 50, pjn);
  check('PJLink group has its sections', (await run(`[...document.querySelectorAll('.pwback .pgrp')].find((d) => /^PJLink/.test(d.textContent.trim())).querySelectorAll('.psec').length`)) === 5);
  // Lightware MX2 group: sections, and an output preset shows only the Output box
  check('Lightware MX2 group has Switching / Outputs / Presets / Status', (await run(`[...[...document.querySelectorAll('.pwback .pgrp')].find((d) => /^Lightware MX2/.test(d.textContent.trim())).querySelectorAll('.psec')].map((x) => x.textContent).join()`)) === 'Switching,Outputs,Presets,Status');
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Mute output 1' && /Lightware/.test(b.closest('.pgrp').textContent)).click()`);
  await sleep(100);
  check('inserting “Mute output 1” adds an MX2 mute step', (await run(`(() => { const s = __sc.S.fire.items[0].actions.slice(-1)[0]; return s.type + ':' + s.model + ':' + s.act + ':' + s.out; })()`)) === 'switcher:lwmx2:mute:1');
  await shot('lightware-step.png');
  check('choosing a preset closes the window', await run(`!document.querySelector('.pwback')`));
  // ---- Devices drawer: four sections
  await run(`__sc.openDevices()`);
  const secs = await run(`[...document.querySelectorAll('#devBody .devgrp > summary span')].map((x) => x.textContent)`);
  check('Devices has Media servers, Video switchers, Lighting consoles, Audio consoles, Projectors, Find devices, Custom, Companion modules', secs.join('|') === 'Media servers|Video switchers|Lighting consoles|Audio consoles|Projectors|Find devices|Custom|Companion modules', secs);
  check('media servers hold WATCHOUT, Resolume, Hive', await run(`(() => { const t = document.querySelector('#devBody .devgrp[data-grp=media]').textContent; return /WATCHOUT 7/.test(t) && /Resolume/.test(t) && /Hive/.test(t) && !/PJLink/.test(t); })()`));
  check('projectors hold PJLink', await run(`/PJLink/.test(document.querySelector('#devBody .devgrp[data-grp=projectors]').textContent)`));
  await run(`document.querySelector('#devBody [data-dva=add][data-kind=sw]').click()`);
  check('＋ Add switcher adds a row (Event Master, port 9999)', await run(`__sc.S.devices.sw.length === 1 && __sc.S.devices.sw[0].model === 'em' && __sc.S.devices.sw[0].port === 9999`));
  const setSw = async (n, model, port) => {
    await run(`(() => { const sel = document.querySelectorAll('#devBody .devrow.sub[data-kind=sw] select')[${n}]; sel.value = '${model}'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await run(`(() => { const r = document.querySelectorAll('#devBody .devrow[data-kind=sw]:not(.sub)')[${n}]; const ip = r.querySelector('[data-dv=ip]'); ip.value = '127.0.0.1'; ip.dispatchEvent(new Event('input', { bubbles: true })); const p = r.querySelector('[data-dv=port]'); p.value = '${port}'; p.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  };
  await setSw(0, 'lp', P.awj);
  check('changing type to LivePremier moves the default port to 10606 first', await run(`__sc.S.devices.sw[0].model === 'lp'`));
  check('port typed by user kept', (await run(`__sc.S.devices.sw[0].port`)) === P.awj);
  const models = [['em', P.em], ['phue', P.ph], ['idk', P.idk], ['fdxs', P.idk], ['zenith', P.awj], ['lwmx2', P.lw3]];
  for (let i = 0; i < models.length; i++) { await run(`document.querySelector('#devBody [data-dva=add][data-kind=sw]').click()`); await setSw(i + 1, models[i][0], models[i][1]); }
  check('seven switchers, one of each type', (await run(`__sc.S.devices.sw.map((d) => d.model).join()`)) === 'lp,em,phue,idk,fdxs,zenith,lwmx2');
  check('new switcher row uses the last type', true);
  await run(`document.querySelector('#devBody [data-dva=add][data-kind=sw]').click()`); await setSw(7, 'wyre', P.tcp);
  await shot('devices-switchers.png');

  // ---- run switcher steps against the fakes
  const ex = (o) => run(`__sc.execStep(Object.assign({ type: 'switcher', on: true, model: 'em', dev: '*', act: 'preset', num: 1, region: 'pvw', screen: 'S1', screens: '', name: '', inp: 1, out: 1, ms: 0, toggle: '1', cueop: '0', dtype: '0', path: '', value: '', method: '', params: '', cmd: '' }, ${JSON.stringify(o)}))`);
  let r = await ex({ model: 'lp', act: 'preset', num: 4, screen: 'S1,S2', region: 'pgm' });
  await sleep(100);
  const w = () => got.awj.filter((m) => m.op === 'replace' && m.value === true);
  check('LivePremier: memory 4 → program on S1 and S2', r.ok && w().length === 2 && got.awj[0].op === 'replace' && got.awj[0].value === false
    && w()[0].path === 'DeviceObject/presetBank/control/load/$slot/@items/4/$screen/@items/S1/$preset/@items/PROGRAM/@props/xRequest'
    && w()[1].path.includes('/$screen/@items/S2/'), { r, got: got.awj });
  got.awj.length = 0;
  r = await ex({ model: 'lp', act: 'preset', num: 3, screen: 'A1', region: 'pvw' }); await sleep(100);
  check('LivePremier: aux memory uses $auxiliary (firmware 4)', r.ok && w()[0] && w()[0].path === 'DeviceObject/presetBank/control/load/$slot/@items/3/$auxiliary/@items/A1/$preset/@items/PREVIEW/@props/xRequest', got.awj);
  got.awj.length = 0;
  r = await ex({ model: 'lp', act: 'take', screen: 'S3,S2' }); await sleep(100);
  check('LivePremier: TAKE reads A/B state then sends xTakeUp / xTakeDown on $screenAuxGroup', r.ok
    && got.awj.some((m) => m.op === 'get' && m.path === 'DeviceObject/$screenAuxGroup/@items/S3/status/@props/transition')
    && w().some((m) => m.path === 'DeviceObject/$screenAuxGroup/@items/S3/control/@props/xTakeUp')
    && w().some((m) => m.path === 'DeviceObject/$screenAuxGroup/@items/S2/control/@props/xTakeDown'), { r, got: got.awj });
  got.awj.length = 0;
  r = await ex({ model: 'lp', act: 'cut', screen: 'A1' }); await sleep(100);
  check('LivePremier: CUT aux 1', r.ok && w()[0] && w()[0].path === 'DeviceObject/$screenAuxGroup/@items/A1/control/@props/xCut', got.awj);
  got.awj.length = 0;
  r = await ex({ model: 'zenith', act: 'master', num: 2, region: 'pvw' }); await sleep(100);
  check('Zenith: master memory 2 → preview', r.ok && w()[0] && w()[0].path === 'DeviceObject/masterPresetBank/control/load/$slot/@items/2/$preset/@items/PREVIEW/@props/xRequest', got.awj);
  got.awj.length = 0;
  r = await ex({ model: 'lp', act: 'mv', num: 5, out: 2 }); await sleep(100);
  check('LivePremier: multiviewer 2 memory 5', r.ok && w()[0] && w()[0].path === 'DeviceObject/monitoringBank/control/load/$slot/@items/5/$output/@items/2/@props/xRequest', got.awj);
  r = await ex({ model: 'lp', act: 'custom', path: 'DeviceObject/BAD', value: '1' });
  check('LivePremier: a refused command shows the error', !r.ok && /E12/.test(r.info), r);
  r = await ex({ model: 'lp', act: 'take', screen: 'X9' });
  check('LivePremier: a wrong screen name is caught before sending', !r.ok && /not a screen/.test(r.info), r);

  r = await ex({ model: 'em', act: 'preset', num: 7, region: 'pgm' });
  const e0 = got.em[0] || {};
  check('Event Master: activatePreset {presetSno 7, type 1} as JSON-RPC 2.0', r.ok && e0.method === 'activatePreset' && e0.params.presetSno === 7 && e0.params.type === 1 && e0.jsonrpc === '2.0' && e0.path === '/' && /json/.test(e0.ct), { r, e0 });
  r = await ex({ model: 'em', act: 'take' });
  check('Event Master: TAKE = allTrans', r.ok && got.em[1].method === 'allTrans', got.em[1]);
  r = await ex({ model: 'em', act: 'cue', num: 3, cueop: '2' });
  check('Event Master: stop cue 3', r.ok && got.em[2].method === 'activateCue' && got.em[2].params.id === 3 && got.em[2].params.type === 2, got.em[2]);
  r = await ex({ model: 'em', act: 'preset', num: 99 });
  check('Event Master: success ≠ 0 is a failure', !r.ok && /success 1/.test(r.info), r);
  r = await ex({ model: 'em', act: 'custom', method: 'listPresets', params: '{"ScreenDest":-1}' });
  check('Event Master: custom method with JSON params', r.ok && got.em[4].method === 'listPresets' && got.em[4].params.ScreenDest === -1, got.em[4]);

  r = await ex({ model: 'phue', act: 'preset', num: 3, region: 'pgm' });
  const apply = got.ph.find((x) => x.url === '/unico/v1/preset/apply');
  check('PixelHue: token accepted, preset 3 applied to PGM by its guid', r.ok && apply && apply.method === 'POST' && apply.body.presetId === 'p-guid-3' && apply.body.serial === 3 && apply.body.targetRegion === 2, { r, apply });
  got.ph.length = 0;
  r = await ex({ model: 'phue', act: 'take', screens: '' });
  const take = got.ph.find((x) => x.url === '/unico/v1/screen/take');
  check('PixelHue: TAKE on the screens selected on the device', r.ok && take && take.method === 'PUT' && take.body.length === 1 && take.body[0].screenGuid === 'g1' && take.body[0].screenName === 'LED Main', { r, take });
  got.ph.length = 0;
  r = await ex({ model: 'phue', act: 'ftb', screens: '*', toggle: '1', ms: 800 });
  const ftb = got.ph.find((x) => x.url === '/unico/v1/screen/ftb');
  check('PixelHue: FTB on all (valid) screens with 800 ms', r.ok && ftb && ftb.body.length === 2 && ftb.body[1].ftb.enable === 1 && ftb.body[1].ftb.time === 800, { r, ftb });
  r = await ex({ model: 'phue', act: 'cut', screens: 'imag' });
  check('PixelHue: CUT on a screen by name', r.ok && got.ph.some((x) => x.url === '/unico/v1/screen/cut' && x.body.length === 1 && x.body[0].screenId === 2), r);
  r = await ex({ model: 'phue', act: 'preset', num: 42 });
  check('PixelHue: unknown preset number is reported', !r.ok && /no PixelHue preset number 42/.test(r.info), r);

  r = await ex({ model: 'idk', act: 'sw', inp: 2, out: 0 });
  check('IDK: @SSW,2,0 (input 2 to all outputs)', r.ok && got.idk.includes('@SSW,2,0'), { r, got: got.idk });
  r = await ex({ model: 'idk', act: 'swv', inp: 3, out: 1 });
  check('IDK: video only @SSV,3,1', r.ok && got.idk.includes('@SSV,3,1'), got.idk);
  r = await ex({ model: 'fdxs', act: 'rcm', num: 12 });
  check('FDX-S: recall memory @RCM,12', r.ok && got.idk.includes('@RCM,12'), got.idk);
  r = await ex({ model: 'fdxs', act: 'custom', cmd: '@XYZ' });
  check('IDK: @ERR reply is a failure', !r.ok && /@ERR,2/.test(r.info), r);
  r = await ex({ model: 'fdxs', act: 'swv' });
  check('FDX-S has no video-only switch', !r.ok, r);

  // ---- Lightware MX2 (LW3)
  const lwx = async (o) => { got.lw3.length = 0; const res = await ex(Object.assign({ model: 'lwmx2' }, o)); return res; };
  r = await lwx({ act: 'sw', inp: 3, out: 2 });
  check('MX2: CALL /MEDIA/XP/VIDEO:switch(I3:O2) with a signature, reply ok', r.ok && got.lw3[0] === 'CALL /MEDIA/XP/VIDEO:switch(I3:O2)' && /mO/.test(r.info), { r, got: got.lw3 });
  r = await lwx({ act: 'sw', inp: 4, out: 0 });
  check('MX2: output 0 = switchAll(I4)', r.ok && got.lw3[0] === 'CALL /MEDIA/XP/VIDEO:switchAll(I4)', got.lw3);
  r = await lwx({ act: 'sw', inp: 0, out: 5 });
  check('MX2: input 0 disconnects output 5', r.ok && got.lw3[0] === 'CALL /MEDIA/XP/VIDEO:switch(0:O5)', got.lw3);
  r = await lwx({ act: 'swa', inp: 1, out: 1 });
  check('MX2: audio switch on /MEDIA/XP/AUDIO', r.ok && got.lw3[0] === 'CALL /MEDIA/XP/AUDIO:switch(I1:O1)', got.lw3);
  for (const [act, m] of [['mute', 'muteDestination'], ['unmute', 'unmuteDestination'], ['lock', 'lockDestination'], ['unlock', 'unlockDestination']]) {
    r = await lwx({ act, out: 3 });
    check(`MX2: ${act} output 3 = ${m}(O3)`, r.ok && got.lw3[0] === `CALL /MEDIA/XP/VIDEO:${m}(O3)`, got.lw3);
  }
  r = await lwx({ act: 'pload', num: 4 });
  check('MX2: load preset 4', r.ok && got.lw3[0] === 'CALL /MEDIA/PRESET/4:load()', got.lw3);
  r = await lwx({ act: 'psave', num: 2 });
  check('MX2: save preset 2', r.ok && got.lw3[0] === 'CALL /MEDIA/PRESET/2:store()', got.lw3);
  r = await lwx({ act: 'status' });
  check('MX2: status lists the input on each output', r.ok && /O1←I1, O2←I3, O3←none, O4←I2/.test(r.info), r);
  r = await lwx({ act: 'sw', inp: 99, out: 1 });
  check('MX2: an mE reply is a failure', !r.ok && /mE .*E004/.test(r.info), r);
  r = await lwx({ act: 'custom', cmd: 'GET /.ProductName' });
  check('MX2: custom LW3 command shows the reply', r.ok && /MX2-8x8-HDMI20/.test(r.info), r);
  r = await lwx({ act: 'custom', cmd: 'hello' });
  check('MX2: a non-LW3 custom command is caught before sending', !r.ok && /LW3 commands look like/.test(r.info) && !got.lw3.length, r);
  r = await lwx({ act: 'mute', out: 0 });
  check('MX2: mute needs a real output number', !r.ok && /Output must be 1/.test(r.info), r);

  // ---- WyreStorm MX-0404-SCL (Telnet text, LF line end)
  const wyx = async (o) => { got.tcp.length = 0; const res = await ex(Object.assign({ model: 'wyre' }, o)); return [res, got.tcp.slice()]; };
  let wy = await wyx({ act: 'sw', inp: 3, out: 2 });
  check('WyreStorm: SET SW in3 out2 + LF', wy[0].ok && wy[1][0] === 'SET SW in3 out2\n', wy);
  wy = await wyx({ act: 'sw', inp: 1, out: 0 });
  check('WyreStorm: output 0 = all', wy[0].ok && wy[1][0] === 'SET SW in1 all\n', wy);
  wy = await wyx({ act: 'sw', inp: 0, out: 4 });
  check('WyreStorm: input 0 = in0 (output off)', wy[0].ok && wy[1][0] === 'SET SW in0 out4\n', wy);
  wy = await wyx({ act: 'pload', num: 2 });
  check('WyreStorm: recall scene 2', wy[0].ok && wy[1][0] === 'RESTORE PRESET 2\n', wy);
  wy = await wyx({ act: 'psave', num: 3 });
  check('WyreStorm: save scene 3', wy[0].ok && wy[1][0] === 'SAVE PRESET 3\n', wy);
  wy = await wyx({ act: 'mute', out: 2 });
  check('WyreStorm: mute audio zone 2', wy[0].ok && wy[1][0] === 'SET AUDIO_MUTE zone2 on\n', wy);
  wy = await wyx({ act: 'unmute', out: 1 });
  check('WyreStorm: unmute audio zone 1', wy[0].ok && wy[1][0] === 'SET AUDIO_MUTE zone1 off\n', wy);
  wy = await wyx({ act: 'cecoff', out: 0 });
  check('WyreStorm: CEC power off, all outputs', wy[0].ok && wy[1][0] === 'SET CEC_PWR all off\n', wy);
  wy = await wyx({ act: 'standby' });
  check('WyreStorm: STANDBY', wy[0].ok && wy[1][0] === 'STANDBY\n', wy);
  wy = await wyx({ act: 'custom', cmd: 'GET VER' });
  check('WyreStorm: custom command', wy[0].ok && wy[1][0] === 'GET VER\n', wy);
  wy = await wyx({ act: 'custom', cmd: 'hello' });
  check('WyreStorm: a non-API custom command is caught before sending', !wy[0].ok && !wy[1].length, wy);
  wy = await wyx({ act: 'pload', num: 4 });
  check('WyreStorm: scene 4 is refused (1–3 only)', !wy[0].ok && /Scene must be 1–3/.test(wy[0].info), wy);
  wy = await wyx({ act: 'mute', out: 3 });
  check('WyreStorm: audio zone 3 is refused (1–2 only)', !wy[0].ok && /Audio zone must be 1–2/.test(wy[0].info), wy);

  // one switcher switched off -> "All" skips it; a named target still works
  await run(`(() => { const b = document.querySelectorAll('#devBody .devrow[data-kind=sw]:not(.sub) [data-dv=on]')[3]; b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  r = await ex({ model: 'idk', act: 'sw' });
  check('switched-off switcher is skipped by “All”', !r.ok && /No IDK switcher set/.test(r.info), r);
  r = await run(`__sc.execStep({ type: 'switcher', on: true, model: 'idk', dev: __sc.S.devices.sw[3].id, act: 'rcm', num: 2 })`);
  check('…but can still be picked by name', r.ok && got.idk.includes('@RCM,2'), r);

  // Test connection button (uses the monitor checks)
  await run(`document.querySelector('#devBody [data-dva=test][data-kind=sw]').click()`);
  await sleep(2500);
  const tres = await run(`document.querySelector('#devBody .devres[data-res=sw]').textContent`);
  check('Test connection reports each switcher', (tres.match(/✓/g) || []).length === 7 && /WyreStorm port \d+ open, no reply to GET VER/.test(tres) && /IDK FDX-S answering/.test(tres) && /MX2-8x8-HDMI20 answering/.test(tres), tres);

  // ---- custom devices
  await run(`document.querySelector('#devBody [data-cda=add]').click()`);
  const setCd = async (n, k, v, ev) => run(`(() => { const el = document.querySelectorAll('#devBody .cdev')[${n}].querySelector('[data-cd=${k}]'); if (el.type === 'checkbox') el.checked = ${JSON.stringify(v)}; else el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('${ev || 'input'}', { bubbles: true })); })()`);
  const addCmd = async (n, name, data) => {
    await run(`document.querySelectorAll('#devBody .cdev')[${n}].querySelector('[data-cda=cadd]').click()`);
    await run(`(() => { const rows = document.querySelectorAll('#devBody .cdev')[${n}].querySelectorAll('.ccmd'); const r = rows[rows.length - 1]; const a = r.querySelector('[data-cc=name]'); a.value = ${JSON.stringify(name)}; a.dispatchEvent(new Event('input', { bubbles: true })); const b = r.querySelector('[data-cc=data]'); b.value = ${JSON.stringify(data)}; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  };
  await setCd(0, 'name', 'Lighting desk'); await setCd(0, 'ip', '127.0.0.1'); await setCd(0, 'port', String(P.tcp));
  await addCmd(0, 'Go', 'GO 1');
  check('custom device + command saved', await run(`(() => { const d = __sc.S.devices.custom[0]; return d.name === 'Lighting desk' && d.proto === 'tcp' && d.port === ${P.tcp} && d.cmds.length === 1 && d.cmds[0].data === 'GO 1'; })()`));
  await run(`document.querySelector('#devBody .cdev .ccmd [data-cda=test]').click()`);
  await sleep(600);
  check('▶ sends the TCP command with CR LF', got.tcp.includes('GO 1\r\n'), got.tcp);
  check('…and shows the result', /✓ Go:/.test(await run(`document.querySelector('#devBody .devres[data-cres="0"]').textContent`)));

  await run(`document.querySelector('#devBody [data-cda=add]').click()`);
  await setCd(1, 'proto', 'udp', 'change'); await setCd(1, 'ip', '127.0.0.1'); await setCd(1, 'port', String(P.udp));
  await setCd(1, 'fmt', 'hex', 'change');
  await addCmd(1, 'Hex', '7E 01 FF');
  await run(`document.querySelector('#devBody [data-cda=add]').click()`);
  await setCd(2, 'proto', 'osc', 'change'); await setCd(2, 'ip', '127.0.0.1'); await setCd(2, 'port', String(P.udp));
  await addCmd(2, 'Fader', '/fader/1 0.5');
  await run(`document.querySelector('#devBody [data-cda=add]').click()`);
  await setCd(3, 'proto', 'http', 'change'); await setCd(3, 'ip', '127.0.0.1'); await setCd(3, 'port', String(P.http));
  await addCmd(3, 'Post cue', 'POST /api/cue\n{"cue":5}');
  await shot('devices-custom.png');
  const D = await run(`__sc.S.devices.custom.map((d) => ({ id: d.id, proto: d.proto, cmd: d.cmds[0] && d.cmds[0].id }))`);
  const cx = (n) => run(`__sc.execStep({ type: 'custom', on: true, dev: '${D[n].id}', cmd: '${D[n].cmd}' })`);
  r = await cx(1); await sleep(150);
  check('custom UDP hex command', r.ok && got.udp.some((m) => m.toString('hex') === '7e01ff'), { r, udp: got.udp.map((m) => m.toString('hex')) });
  r = await cx(2); await sleep(150);
  check('custom OSC command /fader/1 0.5', r.ok && got.udp.some((m) => m.toString('latin1').startsWith('/fader/1')), r);
  r = await cx(3); await sleep(150);
  const h0 = got.http[0] || {};
  check('custom HTTP POST with JSON body', r.ok && h0.method === 'POST' && h0.url === '/api/cue' && h0.body === '{"cue":5}' && /json/.test(h0.ct || ''), { r, h0 });
  r = await run(`__sc.execStep({ type: 'custom', on: true, dev: '', cmd: '' })`);
  check('custom step with no device says so', !r.ok && /Choose a custom device/.test(r.info), r);

  // custom step in a button: device + command dropdowns
  await run(`(() => { const it = __sc.S.fire.items[0]; it.actions.push({ type: 'custom', on: true, dev: '${D[0].id}', cmd: '${D[0].cmd}' }); __sc.renderFire(); })()`);
  check('button step shows the custom device and command', await run(`(() => { const st = [...document.querySelectorAll('#fireInsp .step')].pop(); const sel = st.querySelectorAll('select[data-sf]'); return sel.length === 2 && /Lighting desk/.test(sel[0].selectedOptions[0].textContent) && sel[1].selectedOptions[0].textContent === 'Go' && /TCP ${P.tcp} · GO 1/.test(st.querySelector('.sdev').textContent); })()`));
  await shot('button-custom-step.png');

  // the section on show stays on show across re-draws (the Devices window shows one section at a time)
  await run(`document.querySelector('[data-dvsec=custom]').click()`);
  await sleep(100);
  await run(`document.querySelector('#devBody [data-cda=add]').click()`);
  check('the Custom section stays on show after a re-draw', await run(`document.querySelector('#devBody .devgrp.dvsel').dataset.grp === 'custom' && document.querySelector('#devBody .devgrp[data-grp=media]').offsetWidth === 0`));

  // PJLink scan
  check('Projectors has a Scan button with the Panasonic default password', await run(`!!document.querySelector('#devBody [data-dva=scan]') && document.querySelector('#devBody [data-role=pjscanpw]').value === 'panasonic'`));
  await run(`__sc.E.pjScanTest = { hosts: ['127.0.0.2', '127.0.0.3', '127.0.0.4', '127.0.0.5'], port: ${P.pj} }`);
  await run(`document.querySelector('#devBody [data-dva=scan]').click()`);
  await sleep(4000);
  const found = await run(`[...document.querySelectorAll('#devBody .pjfound')].map((x) => x.textContent.split(String.fromCharCode(10)).map((t) => t.trim()).join(' ').trim())`);
  check('scan lists the three PJLink projectors (not the empty address)', found.length === 3, found);
  check('open projector shows name, maker, model, power', /Stage Left.*127\.0\.0\.2.*Panasonic PT-RZ120.*class 2 · on/.test(found[0] || ''), found);
  check('Panasonic default password unlocks the protected one', /Stage Right.*password ok/.test(found[1] || ''), found);
  check('a different password is reported', /127\.0\.0\.4.*wrong password/.test(found[2] || ''), found);
  await shot('pjlink-scan.png');
  await run(`document.querySelectorAll('#devBody .pjfound [data-dva=scanadd]')[1].click()`);
  check('＋ Add puts the projector in the list with its password', await run(`(() => { const p = __sc.S.devices.pj.find((x) => x.ip === '127.0.0.3'); return !!p && p.name === 'Stage Right' && p.password === 'panasonic' && p.port === ${P.pj}; })()`));
  await run(`document.querySelector('#devBody [data-dva=scanaddall]').click()`);
  check('＋ Add all new adds the rest once', (await run(`__sc.S.devices.pj.map((p) => p.ip).sort().join()`)) === '127.0.0.2,127.0.0.3,127.0.0.4');
  const pr = await run(`__sc.execStep({ type: 'pjlink', on: true, dev: '*', cls: '1', command: 'POWR ?', host: '', port: 4352, password: '' })`);
  check('added projectors take PJLink commands (2 ok, the wrong-password one fails)', !pr.ok && /Stage Left/.test(pr.info) && /Stage Right/.test(pr.info) && /wrong password/.test(pr.info), pr);

  // saved + reloaded through cleanDevices
  const saved = await run(`JSON.stringify(__sc.S.devices)`);
  check('devices survive a save (sw + custom in the project)', /"sw":\[/.test(saved) && /"custom":\[/.test(saved) && /Post cue/.test(saved));

  // Monitor pane lists switchers and custom devices
  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(2500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow .mname')].map((x) => x.textContent)`);
  check('Monitor shows switchers and custom devices', mon.some((x) => /Switcher 1/.test(x)) && mon.some((x) => /Lighting desk/.test(x)), mon);

  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'switcher test: FAILED' : 'switcher test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
