'use strict';
// Headless test for Devices ▸ Media servers ▸ Kommander (WebSocket), its steps, presets, toggle pairs and Monitor check:
//   xvfb-run -a npx electron --no-sandbox test/kommander.js --panel --sc-test
// A fake Kommander WebSocket server runs on 127.0.0.1 (login answer {"KommanderMsg":"KommanderMsg_Authentication","code":1}).
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const crypto = require('crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

const got = { msgs: [], origins: [], logins: 0 };
let rejectLogin = false;
function wsFrame(text) { const p = Buffer.from(text); return Buffer.concat([Buffer.from([0x81, p.length]), p]); }      // server frames are not masked (short messages only)
const server = net.createServer((sock) => {
  let buf = Buffer.alloc(0), shook = false;
  sock.on('error', () => {});
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    if (!shook) {
      const end = buf.indexOf('\r\n\r\n'); if (end < 0) return;
      const head = buf.slice(0, end).toString('latin1');
      const key = /Sec-WebSocket-Key: (.+)/i.exec(head)[1].trim();
      got.origins.push((/Origin: (.+)/i.exec(head) || [])[1]);
      sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
      shook = true; buf = buf.slice(end + 4);
    }
    for (;;) {      // client frames are masked
      if (buf.length < 2) return;
      let n = buf[1] & 0x7f, o = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
      if (buf.length < o + 4 + n) return;
      const m = buf.slice(o, o + 4), p = Buffer.alloc(n); for (let i = 0; i < n; i++) p[i] = buf[o + 4 + i] ^ m[i & 3];
      buf = buf.slice(o + 4 + n);
      const j = JSON.parse(p.toString('utf8'));
      if (j.KommanderMsg === 'KommanderMsg_Authentication') { got.logins++; got.auth = j; sock.write(wsFrame(JSON.stringify({ KommanderMsg: 'KommanderMsg_Authentication', code: rejectLogin ? 0 : 1, data: { isNotTimeLine: true } }))); }
      else got.msgs.push(j);
    }
  });
});

app.whenReady().then(async () => {
  const port = await new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);

  await run(`__sc.presetAll = true; 0`);      // these checks look at every preset group, whatever is in Devices
  await run(`__sc.openDevices()`);
  const addM = (k) => run(`(() => { document.querySelector('#devBody .devgrp[data-grp=media] [data-dva=add]').click(); const s = [...document.querySelectorAll('#devBody .devgrp[data-grp=media] select[data-dv=model]')].pop(); if (s.value !== '${k}') { s.value = '${k}'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
  const heads = await run(`document.querySelector('#devBody .devgrp[data-grp=media]').textContent`);
  check('Media servers has Kommander', /Kommander/.test(heads), heads);
  check('default port is 1702', (await run(`__sc.S.devices.kom.port`)) === 1702);
  await addM('kompc'); await sleep(150);
  check('＋ Add names the first one Main', (await run(`__sc.S.devices.kom.pcs[0].name`)) === 'Main');
  const typeIn = (k, v) => run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind=kompc] [data-dv=${k}]'); i.value = ${JSON.stringify(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await typeIn('name', 'Kommander A'); await typeIn('ip', '127.0.0.1');
  await run(`(() => { const i = document.querySelector('#devBody [data-dvs="kom.port"]'); i.value = '${port}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('port saved', (await run(`__sc.S.devices.kom.port`)) === port);
  check('hint says not tried on real gear', await run(`/Kommander[^.]*\.[^<]*not tried on a real Kommander/.test([...document.querySelectorAll('#devBody .devgrp[data-grp=media] .hint')].map((x) => x.textContent).join(' '))`));
  await run(`document.querySelector('#devBody [data-dva=test][data-kind=kom]').click()`);
  await sleep(2500);
  const tres = await run(`document.querySelector('#devBody .devres[data-res=kom]').textContent`);
  check('Test connection: Kommander accepted the login', /Kommander A[^:]*: Kommander accepted the login/.test(tres), tres);
  check('login sent like the Companion module', got.auth && got.auth.params.username === 'streamDeck' && got.auth.params.connetType === 5 && got.origins[0] === 'streamDeck', [got.auth, got.origins]);

  const kx = (o) => run(`__sc.execStep(Object.assign({ type: 'kommander', on: true, act: 'plan', num: 1, status: 1, value: 100, group: '', plan: '', name: '', params: '' }, ${JSON.stringify(o)}))`);
  got.msgs.length = 0;
  const cases = [
    [{ act: 'plan', num: 3 }, 'IndexInvokePrePlan', { index: 2, onlySetReal: true }], [{ act: 'plannext' }, 'PrePlanNextOrPre', { next: true }], [{ act: 'planprev' }, 'PrePlanNextOrPre', { next: false }],
    [{ act: 'planname', group: 'Group 1', plan: 'Intro' }, 'ChangePlanGroupCallByName', { select: 'Group 1@@Intro' }],
    [{ act: 'group', num: 2 }, 'SwitchPlanPreGroup', { index: 1 }], [{ act: 'groupnext' }, 'SwitchPlanPreGroup', { type: 'next' }], [{ act: 'groupprev' }, 'SwitchPlanPreGroup', { type: 'pre' }],
    [{ act: 'play' }, 'Play', { onlySetReal: true }], [{ act: 'stop' }, 'Stop', { onlySetReal: true }], [{ act: 'timeline', num: 2, status: 3 }, 'CallTimeline', { index: 2, status: 3 }],
    [{ act: 'mute' }, 'Mute', undefined], [{ act: 'volup' }, 'Volume', { volume: -1 }], [{ act: 'volset', value: '40' }, 'Volume', { volume: 40 }],
    [{ act: 'pagedown' }, 'NextPage', { isGlobalTurnPage: true, onlySetReal: true }], [{ act: 'blackscreen' }, 'UpdateBlackScreen', undefined],
    [{ act: 'brightdown' }, 'SetScreenLight', { light: -102 }], [{ act: 'contrastset', value: '-20' }, 'SetScreenContrast', { contrast: -20 }],
    [{ act: 'outoff' }, 'EnableAllMonitor', { bOpen: false }], [{ act: 'master' }, 'RoleChange', { Switch: true }], [{ act: 'lock' }, 'SetKommanderLock', undefined],
    [{ act: 'custom', name: 'KommanderMsg_Foo', params: '{"a":1}' }, 'Foo', { a: 1 }]];
  for (const [o] of cases) { const r = await kx(o); if (!r.ok) check('Kommander step ok', false, [o, r]); }
  await sleep(300);
  const want = cases.map((c) => JSON.stringify({ KommanderMsg: 'KommanderMsg_' + c[1], ...(c[2] ? { params: c[2] } : {}) }));
  check('Kommander messages are right', JSON.stringify(got.msgs.map((m) => JSON.stringify(m))) === JSON.stringify(want), got.msgs);
  check('one login served the whole run (link kept open)', got.logins === 1, got.logins);
  let r = await kx({ act: 'plan', num: 99 });
  check('plan number out of range is reported', !r.ok && /Plan number must be 1–32/.test(r.info), r);
  r = await kx({ act: 'planname', group: '', plan: 'x' });
  check('missing group name is reported', !r.ok && /group name/.test(r.info), r);
  r = await kx({ act: 'custom', name: 'Foo', params: '{bad' });
  check('bad JSON is reported', !r.ok && /JSON/.test(r.info), r);

  const pfails = await run(`__sc.mediaPresetErrors()`);
  check('every Kommander preset makes a valid message', pfails.length === 0, pfails);
  await run(`document.querySelector('#devClose').click()`);
  await run(`(() => { __sc.addFireItem('button'); __sc.renderFire(); })()`);
  await run(`document.querySelector('#fireInsp [data-ma=presetmenu]').click()`);
  const groups = await run(`[...document.querySelectorAll('.pwback .pgrp summary span')].map((x) => x.textContent)`);
  check('Kommander preset group sits with the media servers', groups.findIndex((x) => /^Kommander/.test(x)) > groups.findIndex((x) => /^Millumin/.test(x)) && groups.findIndex((x) => /^Kommander/.test(x)) < groups.findIndex((x) => /^Analog Way/.test(x)), groups);
  await run(`[...document.querySelectorAll('.pwback .pgrp summary')].find((s) => /^Kommander/.test(s.textContent)).click()`);
  await run(`[...document.querySelectorAll('.pwback .pitem')].find((b) => b.textContent === 'Call plan 2').click()`);
  await sleep(150);
  check('the step says where it goes', await run(`/Kommander A.*WebSocket \\d+ · IndexInvokePrePlan/.test(document.querySelector('#fireInsp .sdev').textContent)`), await run(`document.querySelector('#fireInsp .sdev').textContent`));
  got.msgs.length = 0;
  await run(`__sc.fireButton(__sc.S.fire.items[0])`); await sleep(400);
  check('pressing the Surface button sends it', got.msgs.length === 1 && got.msgs[0].params.index === 1, got.msgs);

  const tw = (st, val) => run(`__sc.withToggleValue([${JSON.stringify(st)}], ${JSON.stringify(val)})[0]`);
  check('outputs on/off is toggle-suited, plan is not', (await run(`__sc.toggleSuited({ type: 'kommander', act: 'outon' })`)) && !(await run(`__sc.toggleSuited({ type: 'kommander', act: 'plan' })`)));
  check('toggle OFF turns outputs on into outputs off', (await tw({ type: 'kommander', act: 'outon' }, 0)).act === 'outoff');
  check('toggle ON turns play/pause pair around', (await tw({ type: 'kommander', act: 'pause' }, 1)).act === 'play');

  await run(`(() => { __sc.addFireItem('monitor'); __sc.renderFire(); })()`);
  await sleep(3500);
  const mon = await run(`[...document.querySelectorAll('#fireGrid .mrow')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`);
  check('Monitor: Kommander ready', mon.some((x) => /Kommander A.*Ready/.test(x)), mon);

  // a refused login is shown
  rejectLogin = true;
  await run(`__sc.S.devices.kom.pcs[0].ip = '127.0.0.1'`);
  server.getConnections((_e, n) => n);
  require('../kommander.js').closeAll();
  r = await kx({ act: 'play' });
  check('a refused login is reported', !r.ok && /refused the login/.test(r.info), r);
  rejectLogin = false;
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'kommander test: FAILED' : 'kommander test: all ok');
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
