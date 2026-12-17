'use strict';
// Remote across views:  xvfb-run -a npx electron --no-sandbox test/remote-views.js
// The iPad / browser remote must keep firing the Surface's buttons in TC Timeline, Surface and TC Cue (same session).
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const dgram = require('dgram');

const PORT = 18788, UDP = 19555;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-remote-'));
app.setPath('userData', tmp);
const udp = (id, payload) => ({ type: 'udp', on: true, host: '127.0.0.1', port: UDP, payload, fmt: 'text', eol: 'none' });
const btn = (id, x, actions, extra) => Object.assign({ id, kind: 'button', label: id, color: '#3b8eea', x, y: 0, w: 1, h: 1, mode: 'push', actions }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  cues: [{ id: 'c1', name: 'Intro', start: '01:00:00:00', end: '' }],
  remote: { on: true, port: PORT, pin: '' },
  fire: { items: [
    btn('b1', 0, [udp('b1', 'HIT')]),
    btn('t1', 1, [udp('t1', '')], { mode: 'toggle', tOn: 'ON', tOff: 'OFF', state: false }),
    btn('g1', 2, [{ type: 'cue', on: true, cueId: 'c1' }])
  ] }
}));
process.argv.push('--timeline');

const got = [];
const sock = dgram.createSocket('udp4');
sock.on('message', (m) => got.push(m.toString()));
sock.bind(UDP, '127.0.0.1');

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) failed = true; };
function req(method, p, body) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { 'Content-Type': 'application/json', 'x-sc': '1' } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ code: res.statusCode, body: d }));
    });
    r.on('error', (e) => resolve({ code: 0, body: e.message }));
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}
const press = async (id) => { await req('POST', '/api/press', { id, phase: 'down' }); await sleep(600); };
function hello() {     // first SSE event: the snapshot an iPad gets on connect
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: '/api/events' }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; const m = d.match(/event: hello\ndata: (.*)\n/); if (m) { r.destroy(); resolve(JSON.parse(m[1])); } });
    });
    r.on('error', () => resolve(null));
  });
}
const mainWin = () => BrowserWindow.getAllWindows().find((w) => w.isVisible() && !/choose mode/.test(w.getTitle()));
const hidden = () => BrowserWindow.getAllWindows().filter((w) => !w.isVisible());
const run = (js) => mainWin().webContents.executeJavaScript(js);
const settings = () => JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
const toggleState = () => settings().fire.items.find((i) => i.id === 't1').state;

app.whenReady().then(async () => {
  await sleep(3000);
  check('TC Timeline open', /\/renderer\/index\.html/.test(mainWin().webContents.getURL()));
  await press('b1');
  check('Timeline: remote button fires', got.includes('HIT'), JSON.stringify(got));

  // Timeline -> Surface -> Timeline (same window)
  await run('document.querySelector(\'#viewSw [data-v="panel"]\').click()'); await sleep(800);
  got.length = 0; await press('b1');
  check('Surface: remote button fires', got.includes('HIT'));
  await run('document.querySelector(\'#viewSw [data-v="timeline"]\').click()'); await sleep(800);
  got.length = 0; await press('b1');
  check('back in Timeline: remote button fires', got.includes('HIT'));

  // -> TC Cue (window reload into the other page)
  await run('document.querySelector(\'#viewSw [data-v="cue"]\').click()'); await sleep(3500);
  check('TC Cue open', /\/renderer-basic\/index\.html/.test(mainWin().webContents.getURL()));
  check('one hidden Surface engine', hidden().length === 1, hidden().length);
  const h = await hello();
  check('TC Cue: remote still serves the Surface layout', !!(h && h.layout && h.layout.items.length === 3), h && h.layout && h.layout.items.length);
  got.length = 0; await press('b1');
  check('TC Cue: remote button fires', got.includes('HIT'), JSON.stringify(got));
  got.length = 0; await press('t1');
  check('TC Cue: toggle fires ON', got.includes('ON'), JSON.stringify(got));
  check('TC Cue: toggle state saved', toggleState() === true);
  await press('g1'); await sleep(800);
  check('TC Cue: GO cue button plays the cue in TC Cue', (await run('document.body.dataset.state')) === 'running', await run('document.body.dataset.state'));
  const h2 = await hello();
  check('TC Cue: remote shows TC Cue clock', !!(h2 && h2.run && h2.run.activeCueId === 'c1' && /^01:00:0/.test(h2.run.tc)), h2 && JSON.stringify(h2.run));
  await run('document.getElementById("btnStop") && document.getElementById("btnStop").click()'); await sleep(300);
  // TC Cue saving its session must not undo the Surface state the remote changed
  await run('document.querySelector(\'#viewSw [data-v="timeline"]\').click()'); await sleep(3500);
  check('back to TC Timeline', /\/renderer\/index\.html/.test(mainWin().webContents.getURL()));
  check('engine gone', hidden().length === 0, hidden().length);
  check('toggle state kept after TC Cue', toggleState() === true);
  got.length = 0; await press('t1');
  check('Timeline: toggle continues (OFF)', got.includes('OFF'), JSON.stringify(got));
  got.length = 0; await press('b1');
  check('Timeline again: remote button fires', got.includes('HIT'));

  // closing TC Cue only hides it (tray, 1.7.21); Exit (app.quit) must quit the app (the hidden engine must not keep it alive)
  await run('document.querySelector(\'#viewSw [data-v="cue"]\').click()'); await sleep(3500);
  check('engine up again in TC Cue', hidden().length === 1);
  const quit = new Promise((r) => app.once('will-quit', () => r(true)));
  const mw = mainWin(); mw.close(); await sleep(400);
  check('closing TC Cue hides it (still in the tray)', !mw.isDestroyed() && !mw.isVisible());
  app.quit();
  const q = await Promise.race([quit, sleep(4000).then(() => false)]);
  check('Exit quits the app', q);
  console.log(failed ? '\nFAILED' : '\nall remote-view checks passed');
  sock.close();
  app.exit(failed ? 1 : 0);
});
