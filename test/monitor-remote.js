'use strict';
// Monitor pane on the web remote + text size:  xvfb-run -a npx electron --no-sandbox test/monitor-remote.js
// Boots the app with a fake PJLink projector, connects like an iPad and checks the monitor shows and updates live,
// in TC Timeline, Surface and TC Cue.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');

const PORT = 18789, PJ = 14390;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-monrem-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: '' },
  devices: { pj: [{ id: 'p1', name: 'Projector L', ip: '127.0.0.1', port: PJ, password: '', on: true }, { id: 'p2', name: 'Projector R', ip: '127.0.0.1', port: PJ + 1, password: '', on: true }] },
  fire: { items: [
    { id: 'b1', kind: 'button', label: 'Go', color: '#3b8eea', x: 0, y: 0, w: 2, h: 2, actions: [] },
    { id: 'm1', kind: 'monitor', label: 'Projectors', color: '#8a8a96', x: 2, y: 0, w: 6, h: 3, all: true, devs: [], every: 2, detail: true, fsz: 'L' }
  ] }
}));
process.argv.push('--panel', '--sc-test');
let pjHits = 0;
net.createServer((c) => { pjHits++; c.write('PJLINK 0\r'); c.on('data', () => c.write('%1POWR=1\r')); }).listen(PJ, '127.0.0.1');

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
function events(ms) {      // collect SSE events for a while, like an iPad
  return new Promise((resolve) => {
    const out = [];
    const r = http.get({ host: '127.0.0.1', port: PORT, path: '/api/events' }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; let m; while ((m = /event: (\w+)\ndata: (.*)\n\n/.exec(d))) { out.push({ ev: m[1], data: JSON.parse(m[2]) }); d = d.slice(m.index + m[0].length); } });
    });
    r.on('error', () => resolve(out));
    setTimeout(() => { r.destroy(); resolve(out); }, ms);
  });
}
function post(p, body) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: 'POST', headers: { 'Content-Type': 'application/json', 'x-sc': '1' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.on('error', () => resolve(0)); r.end(JSON.stringify(body));
  });
}
const mainWin = () => BrowserWindow.getAllWindows().find((w) => w.isVisible() && !/choose mode/.test(w.getTitle()));
const run = (js) => mainWin().webContents.executeJavaScript(js);
const monOf = (evs) => { const h = evs.filter((e) => e.ev === 'hello' || e.ev === 'layout').pop(); return h && h.data.layout && h.data.layout.items.find((i) => i.id === 'm1'); };
const lastMon = (evs) => evs.filter((e) => e.ev === 'monitor' && e.data.id === 'm1').pop();

app.whenReady().then(async () => {
  await sleep(4000);
  const errs = [];
  mainWin().webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });

  // ---- Surface
  let evs = await events(3500);
  const m = monOf(evs);
  check('remote layout includes the monitor', !!m && m.kind === 'monitor' && m.fsz === 1.65, m && { kind: m.kind, fsz: m.fsz });
  check('monitor carries its device rows', !!m && m.mon.rows.length === 2 && m.mon.rows[0].name === 'Projector L', m && m.mon.rows.map((r) => r.name));
  const lm = lastMon(evs);
  check('live monitor updates reach the remote', !!lm && lm.data.mon.rows[0].cls === 'ok' && lm.data.mon.rows[0].text === 'Ready', lm && lm.data.mon.rows[0]);
  check('PC: monitor text size Large', await run(`getComputedStyle(document.querySelector('.fmon')).fontSize`) !== await run(`getComputedStyle(document.documentElement).fontSize`));
  const fsL = parseFloat(await run(`getComputedStyle(document.querySelector('.fmon .mname')).fontSize`));
  await run(`(() => { __sc.S.fire.items[1].fsz = 'S'; __sc.renderFire(); })()`);
  const fsS = parseFloat(await run(`getComputedStyle(document.querySelector('.fmon .mname')).fontSize`));
  check('text size option changes the PC pane', fsL > fsS * 1.4, { fsL, fsS });
  await run(`(() => { __sc.S.fire.items[1].fsz = 'XL'; __sc.S.fire.items[1].every = 60; __sc.renderFire(); })()`);
  evs = await events(800);
  check('text size reaches the remote', monOf(evs) && monOf(evs).fsz === 2.1, monOf(evs) && monOf(evs).fsz);
  const before = pjHits;
  const evP = events(2500); await sleep(300);
  await post('/api/press', { id: 'm1', phase: 'down' });
  evs = await evP;
  check('tapping the monitor on the iPad checks again', pjHits > before && !!lastMon(evs), { before, after: pjHits });

  if (process.env.SHOTS) {          // what an iPad sees
    const ipad = new BrowserWindow({ width: 1180, height: 820, show: true });
    await ipad.loadURL(`http://127.0.0.1:${PORT}/`); await sleep(2500);
    fs.writeFileSync(path.join(process.env.SHOTS, 'monitor-ipad.png'), (await ipad.webContents.capturePage()).toPNG());
    check('remote page draws the monitor rows', (await ipad.webContents.executeJavaScript(`document.querySelectorAll('.fmon .mrow').length`)) === 2);
    ipad.destroy();
    fs.writeFileSync(path.join(process.env.SHOTS, 'monitor-pc.png'), (await mainWin().webContents.capturePage()).toPNG());
  }
  // ---- TC Timeline (same window, Surface hidden): the remote still gets updates
  await run(`(() => { __sc.S.fire.items[1].every = 2; __sc.setPage('main'); })()`);
  await post('/api/press', { id: 'm1', phase: 'down' });            // restart the timer at the new interval
  await sleep(300);
  evs = await events(5000);
  check('Timeline: monitor still updates on the remote', !!lastMon(evs));

  // ---- TC Cue (hidden Surface engine serves the remote)
  await run('document.querySelector(\'#viewSw [data-v="cue"]\').click()'); await sleep(4500);
  evs = await events(5500);
  check('TC Cue: remote layout includes the monitor', !!monOf(evs));
  check('TC Cue: monitor still updates on the remote', !!lastMon(evs));

  // ---- the remote page itself draws it
  const page = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: PORT, path: '/' }, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve(d)); }));
  check('remote page knows how to draw a monitor', /function monHtml/.test(page) && /addEventListener\('monitor'/.test(page));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall monitor-remote checks passed');
  app.exit(failed ? 1 : 0);
});
