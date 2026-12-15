'use strict';
// Monitor pane ▸ WATCHOUT timelines:  xvfb-run -a npx electron --no-sandbox test/wo-timelines.js
// A fake WATCHOUT 7 director (HTTP API on 127.0.0.1) serves /v0/show, /v0/state, /v2/sse and play/pause/stop.
// Checks the PC pane (list, folders, flags, transport, eye -> timeline view) and the iPad remote (same drawing, transport).
// SHOTS=<dir> also saves screenshots.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const PORT = 18791, WOP = 13019;
process.env.SC_WO_PORT = String(WOP);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-wotl-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: '' },
  devices: { wo: { proto: 'http', directors: [{ id: 'd1', name: 'Director', ip: '127.0.0.1', on: true }], nodes: [] } },
  fire: { items: [
    { id: 'm1', kind: 'monitor', label: 'WATCHOUT', color: '#e0503c', x: 0, y: 0, w: 14, h: 6, mode: 'wo', woAll: true, woTls: [], fsz: 'M' },
    { id: 'm2', kind: 'monitor', label: 'Picked', color: '#8a8a96', x: 0, y: 6, w: 8, h: 3, mode: 'wo', woAll: false, woTls: ['3'], fsz: 'S' }
  ] }
}));
process.argv.push('--panel', '--sc-test');

// ---- fake WATCHOUT 7 director
const SHOW = {
  showName: 'Gala.watch', revision: 7,
  show: {
    compositions: { 0: { name: 'Intro comp' } },
    timelineFolders: { f1: { name: 'Main show', parent: null }, f2: { name: 'Loops', parent: 'f1' } },
    timelines: {
      0: { name: 'Venetian', duration: 5000000, alwaysOnTop: true, autoRun: false, folderId: 'f1', cues: {} },
      2: { name: 'ProjectionShow', duration: 614000, alwaysOnTop: false, autoRun: true, folderId: 'f1',
        layers: [{ id: 'L1', name: 'Layer 1' }, { id: 'L2', name: 'Layer 2' }, { id: 'L3', name: 'Layer 3' }, { id: 'L4', name: 'Layer 4' }, { id: 'L5', name: 'Layer 5' }, { id: 'L6', name: 'Layer 6' }],
        cues: {
          1: { name: 'Lines of life_v_1.mp4', start: 0, duration: 195000, layer: 'L5' },
          2: { name: 'Lines of life_1.mp4', start: 0, duration: 195000, layer: 'L4' },
          3: { name: 'Play', start: 0, state: 'run', layer: 'L3', type: 'control' },
          4: { name: 'MV', start: 0, layer: 'L2', type: 'marker' },
          5: { name: 'MV', start: 192000, layer: 'L2', type: 'marker' },
          6: { start: 0, state: 'stop', layer: 'L6', type: 'control' },
          7: { start: 195000, state: 'run', layer: 'L6', type: 'control' },
          8: { start: 195000, state: 'pause', layer: 'L5', type: 'control' }
        } },
      3: { name: 'Patterns', duration: 600000, folderId: 'f2', cues: {} },
      5: { name: 'Reset', duration: 200000, stackingOrder: 'Default', autoRun: false,    // shaped like a real WATCHOUT 7 show file
        layers: { 1: { name: null, order: 1 }, 0: { name: null, order: 0 } },
        cues: { 0: { start: 0, layer: '1', type: 'media', duration: 20000, mediaSource: { asset: 'aaaa-1111' } },
          1: { start: 25000, layer: '0', type: 'media', duration: 10000, mediaSource: { composition: '0' } } } }
    }
  }
};
const st = { 0: { playbackStatus: 'run', timelineTime: 241000 } };
const got = [];
const sse = new Set();
const push = () => { const msg = `data: ${JSON.stringify({ kind: 'playbackState', value: { clockTime: Date.now(), timelines: Object.entries(st).map(([id, v]) => Object.assign({ id }, v)) } })}\n\n`; for (const r of sse) r.write(msg); };
http.createServer((req, res) => {
  const send = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET' && req.url === '/v0/show') {      // keep WATCHOUT's order in the text (a JS object would sort the number keys)
    const T = SHOW.show.timelines, order = ['5', '0', '3', '2'];
    const tl = '{' + order.map((k) => JSON.stringify(k) + ':' + JSON.stringify(T[k])).join(',') + '}';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(Object.assign({}, SHOW, { show: Object.assign({}, SHOW.show, { timelines: '@TL@' }) })).replace('"@TL@"', tl));
  }
  if (req.method === 'GET' && req.url === '/v0/state') return send({ value: { timelines: Object.entries(st).map(([id, v]) => Object.assign({ id }, v)) }, clockTime: Date.now() });
  if (req.method === 'GET' && req.url === '/v2/sse') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); sse.add(res); push(); req.on('close', () => sse.delete(res)); return; }
  const j = /^\/v0\/jump-to-time\/(\d+)\?time=(\d+)&state=(play|pause)$/.exec(req.url);
  if (req.method === 'POST' && j) {
    got.push(`seek ${j[1]} ${j[2]} ${j[3]}`);
    st[j[1]] = { playbackStatus: j[3] === 'play' ? 'run' : 'pause', timelineTime: Number(j[2]) };
    setTimeout(push, 50); res.writeHead(200); return res.end('{}');
  }
  const m = /^\/v0\/(play|pause|stop)\/(\d+)$/.exec(req.url);
  if (req.method === 'POST' && m) {
    got.push(m[1] + ' ' + m[2]);
    const prev = st[m[2]] || { timelineTime: 0 };
    st[m[2]] = m[1] === 'stop' ? { playbackStatus: 'stop', timelineTime: 0 } : { playbackStatus: m[1] === 'play' ? 'run' : 'pause', timelineTime: prev.timelineTime || 0 };
    setTimeout(push, 50);
    res.writeHead(200); return res.end('{}');
  }
  res.writeHead(404); res.end();
}).listen(WOP, '127.0.0.1');

// the Asset Manager's media names (port 3023), where the show file only has asset IDs
http.createServer((req, res) => {
  if (req.url === '/asset_infos') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ infos: { 'aaaa-1111': { key: 'aaaa-1111', orig_name: 'video.mp4', kind: 'video', path: [] } } })); }
  res.writeHead(404); res.end();
}).listen(3023, '127.0.0.1');
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
function events(ms) {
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
let MW = null;
const mainWin = () => MW || (MW = BrowserWindow.getAllWindows().find((w) => w.isVisible() && !/choose mode/.test(w.getTitle())));
const run = (js) => mainWin().webContents.executeJavaScript(js);
const q = (sel) => run(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const click = (sel) => run(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; const r = b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 2, clientY: r.top + 2, button: 0, pointerId: 1 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return true; })()`);

app.whenReady().then(async () => {
  await sleep(4500);
  const errs = [];
  mainWin().webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(300);
  // ---- PC list
  check('list shows all 4 timelines', await q('.fmon[data-id="m1"] .wrow') === 4, await q('.fmon[data-id="m1"] .wrow'));
  const folders = await run(`[...document.querySelectorAll('.fmon[data-id="m1"] .wfold span')].map((e) => e.textContent)`);
  check('folders from WATCHOUT: Main show ▸ Loops', JSON.stringify(folders) === JSON.stringify(['Main show', 'Loops']), folders);
  const order = await run(`[...document.querySelectorAll('.fmon[data-id="m1"] .wrow .wname')].map((e) => e.firstChild.textContent)`);
  check('order as in WATCHOUT, folders kept together', JSON.stringify(order) === JSON.stringify(['Reset', 'Venetian', 'Patterns', 'ProjectionShow']), order);
  const ids = () => run(`[...document.querySelectorAll('.fmon[data-id="m1"] .wrow')].map((e) => e.dataset.tl)`);
  await run(`(() => { __sc.S.fire.items[0].woSort = 'id'; __sc.renderFire(); })()`); await sleep(200);
  const byId = await ids();
  check('By ID: one flat list 0, 2, 3, 5', JSON.stringify(byId) === JSON.stringify(['0', '2', '3', '5']) && await q('.fmon[data-id="m1"] .wfold') === 0, byId);
  await run(`(() => { __sc.S.fire.items[0].woSort = 'wo'; __sc.renderFire(); })()`); await sleep(200);
  check('Venetian shows playing', await run(`document.querySelector('.fmon[data-id="m1"] .wrow[data-tl="0"]').dataset.st`) === 'run');
  const t1 = await run(`document.querySelector('.fmon[data-id="m1"] [data-wcur="0"]').textContent`);
  await sleep(1200);
  const t2 = await run(`document.querySelector('.fmon[data-id="m1"] [data-wcur="0"]').textContent`);
  check('current time runs while playing', t1 !== t2 && /^0?4:0\d$/.test(t2), { t1, t2 });
  check('always on top flag lit for Venetian', await q('.fmon[data-id="m1"] .wrow[data-tl="0"] .wflag.y') === 1);
  check('autorun flag lit for ProjectionShow', await run(`document.querySelector('.fmon[data-id="m1"] .wrow[data-tl="2"] .wflag[title^="Autorun"]').classList.contains('y')`));
  check('eye icon before each name', await q('.fmon[data-id="m1"] .wrow > .weye:first-child') === 4);
  check('picked monitor shows only Patterns', await q('.fmon[data-id="m2"] .wrow') === 1 && await run(`document.querySelector('.fmon[data-id="m2"] .wrow').dataset.tl`) === '3');
  // transport
  await click('.fmon[data-id="m1"] .wrow[data-tl="2"] .wpp'); await sleep(500);
  check('▶ sends play to WATCHOUT', got.includes('play 2'), got);
  check('row turns to playing', await run(`document.querySelector('.fmon[data-id="m1"] .wrow[data-tl="2"]').dataset.st`) === 'run');
  await click('.fmon[data-id="m1"] .wrow[data-tl="0"] .wpp'); await sleep(500);
  check('❚❚ on a playing timeline sends pause', got.includes('pause 0'), got);
  await click('.fmon[data-id="m1"] .wrow[data-tl="0"] .wstop'); await sleep(500);
  check('■ sends stop', got.includes('stop 0'), got);
  check('stopped shows --:--', await run(`document.querySelector('.fmon[data-id="m1"] [data-wcur="0"]').textContent`) === '--:--');
  // fold a folder
  await click('.fmon[data-id="m1"] .wfold[data-fk="Main show/Loops"]'); await sleep(200);
  check('folding a folder hides its timelines', await q('.fmon[data-id="m1"] .wrow') === 3);
  await click('.fmon[data-id="m1"] .wfold[data-fk="Main show/Loops"]'); await sleep(200);
  if (process.env.SHOTS) { await mainWin().setSize(1500, 900); await sleep(400); fs.writeFileSync(path.join(process.env.SHOTS, 'wo-list-pc.png'), (await mainWin().webContents.capturePage()).toPNG()); }
  // eye -> timeline view
  await click('.fmon[data-id="m1"] .wrow[data-tl="2"] .weye'); await sleep(300);
  check('eye opens the timeline view', await q('.fmon[data-id="m1"] .wtv[data-tl="2"]') === 1);
  check('view has 6 layers, Layer 6 on top', await q('.fmon[data-id="m1"] .wtvlay .wlname:not(.wrulsp)') === 6 && await run(`document.querySelector('.fmon[data-id="m1"] .wtvlay .wlname:not(.wrulsp)').textContent`) === 'Layer 6');
  check('media cues drawn as bars', await q('.fmon[data-id="m1"] .wcue.media') === 2);
  check('control cues: play / pause / stop', await q('.fmon[data-id="m1"] .wcue.ctl.run') === 2 && await q('.fmon[data-id="m1"] .wcue.ctl.pause') === 1 && await q('.fmon[data-id="m1"] .wcue.ctl.stop') === 1);
  check('markers drawn', await q('.fmon[data-id="m1"] .wcue.mark') === 2);
  const p1 = await run(`parseFloat(document.querySelector('.fmon[data-id="m1"] .wph').style.left)`);
  await sleep(1500);
  const p2 = await run(`parseFloat(document.querySelector('.fmon[data-id="m1"] .wph').style.left)`);
  check('playhead moves', p2 > p1, { p1, p2 });
  await click('.fmon[data-id="m1"] [data-wa="zin"]'); await sleep(200);
  check('zoom in widens the timeline', await run(`document.querySelector('.fmon[data-id="m1"] .wtvcanvas').style.width`) === '200%');
  await click('.fmon[data-id="m1"] .wtvhead .wpp'); await sleep(500);
  check('pause from the timeline view', got.filter((g) => g === 'pause 2').length === 1, got);
  // drag on the ruler: jump WATCHOUT to that time (ProjectionShow is paused, so it stays paused)
  await run(`(() => { __sc.renderFire(); })()`); await sleep(200);
  await run(`(() => { const r = document.querySelector('.fmon[data-id="m1"] .wruler'), b = r.getBoundingClientRect(), cv = document.querySelector('.fmon[data-id="m1"] .wtvcanvas').getBoundingClientRect();
    const span = Number(document.querySelector('.fmon[data-id="m1"] .wph').dataset.span), x = cv.left + cv.width * (120000 / span);
    r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: b.top + 3, button: 0, pointerId: 1 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 2, clientY: b.top + 3 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: b.top + 3 })); })()`);
  await sleep(700);
  const sk = got.filter((g) => g.startsWith('seek 2 ')).pop();
  check('dragging the playhead jumps WATCHOUT (stays paused)', !!sk && Math.abs(Number(sk.split(' ')[2]) - 120000) < 3000 && / pause$/.test(sk), got.slice(-3));
  check('time shows the new position', /^0?2:0\d$/.test(await run(`document.querySelector('.fmon[data-id="m1"] .wtvtime [data-wcur]').textContent`)), await run(`document.querySelector('.fmon[data-id="m1"] .wtvtime [data-wcur]').textContent`));
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'wo-view-pc.png'), (await mainWin().webContents.capturePage()).toPNG());
  await click('.fmon[data-id="m1"] [data-wa="back"]'); await sleep(200);
  check('back returns to the list', await q('.fmon[data-id="m1"] .wrow') === 4);
  // ---- Timeline inspector: a separate element; the eye in the list now fills it
  await run(`(() => { __sc.S.fire.items.push({ id: 'ti1', kind: 'tlinsp', label: 'Timeline inspector', color: '#e0503c', x: 8, y: 6, w: 10, h: 4, woDir: '', tl: '', fsz: 'M', hidden: false, enabled: true, page: __sc.S.fire.items[0].page }); __sc.renderFire(); })()`); await sleep(300);
  check('inspector waits for an eye click', await q('.fmon[data-id="ti1"] .wtv') === 0 && /eye/.test(await run(`document.querySelector('.fmon[data-id="ti1"]').textContent`)));
  await click('.fmon[data-id="m1"] .wrow[data-tl="2"] .weye'); await sleep(400);
  check('eye shows the timeline in the Timeline inspector', await q('.fmon[data-id="ti1"] .wtv[data-tl="2"]') === 1);
  check('the list stays a list', await q('.fmon[data-id="m1"] .wtv') === 0 && await q('.fmon[data-id="m1"] .wrow') === 4);
  check('inspector has no back button', await q('.fmon[data-id="ti1"] [data-wa="back"]') === 0);
  const names = await run(`[...document.querySelectorAll('.fmon[data-id="ti1"] .wcue.media span')].map((e) => e.textContent)`);
  check('cues show their names (video file)', names.includes('Lines of life_v_1.mp4') && names.includes('Lines of life_1.mp4'), names);
  await click('.fmon[data-id="ti1"] .wtvhead .wpp'); await sleep(500);
  check('play from the Timeline inspector', got.filter((g) => g === 'play 2').length === 2, got.slice(-3));
  check('inspector remembers its timeline', await run(`__sc.S.fire.items.find((i) => i.id === 'ti1').tl`) === '2');
  await click('.fmon[data-id="m1"] .wrow[data-tl="5"] .weye'); await sleep(400);
  const n5 = await run(`[...document.querySelectorAll('.fmon[data-id="ti1"] .wcue.media span')].map((e) => e.textContent)`);
  check('real show format: asset cue named from the Asset Manager, composition cue by its name', n5.includes('video.mp4') && n5.includes('Intro comp'), n5);
  check('real show format: layers in their order', await run(`[...document.querySelectorAll('.fmon[data-id="ti1"] .wtvlay .wlname:not(.wrulsp)')].map((e) => e.textContent).join(',')`) === 'Layer 2,Layer 1');
  await click('.fmon[data-id="m1"] .wrow[data-tl="2"] .weye'); await sleep(400);
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'wo-inspector-pc.png'), (await mainWin().webContents.capturePage()).toPNG());
  // edit mode: inspector
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`); await sleep(200);
  await click('.fmon[data-id="m1"]'); await sleep(300);
  check('inspector: Monitor mode is WATCHOUT timelines', await run(`document.querySelector('#fireInsp [data-ff="mmode"]').value`) === 'wo');
  check('inspector: connected to the director', /Connected to Director/.test(await run(`document.querySelector('#fireInsp').textContent`)));
  check('inspector: found folders, on top, autorun', /folders yes · always on top yes · autorun yes/.test(await run(`document.querySelector('#fireInsp').textContent`)));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-ff="woall"]'); s.value = 'pick'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  check('inspector: timeline picker lists them by folder', await q('#fireInsp [data-wotl]') === 4);
  await run(`(() => { const c = document.querySelector('#fireInsp [data-wotl="5"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  check('unticking a timeline removes it from the pane', await q('.fmon[data-id="m1"] .wrow') === 3);
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'wo-edit-pc.png'), (await mainWin().webContents.capturePage()).toPNG());
  await run(`(() => { const s = document.querySelector('#fireInsp [data-ff="woall"]'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(300);

  // ---- iPad remote
  const evs = await events(1500);
  const hello = evs.find((e) => e.ev === 'hello');
  const lay = hello && hello.data.layout && hello.data.layout.items.find((i) => i.id === 'm1');
  check('remote layout: monitor in WATCHOUT mode', !!lay && lay.mode === 'wo' && lay.wo.host === '127.0.0.1', lay);
  const sticky = hello && Object.values(hello.data.sticky || {}).find((v) => v.type === 'woshow');
  check('remote gets the show on connect', !!sticky && sticky.data.show.tls.length === 4, sticky && Object.keys(sticky.data));
  await post('/api/press', { id: 'm1', phase: 'down', wo: { act: 'play', tl: '5' } }); await sleep(500);
  check('iPad ▶ plays the timeline', got.includes('play 5'), got);
  await post('/api/press', { id: 'm1', phase: 'down', wo: { act: 'seek', tl: '5', time: 30000 } }); await sleep(500);
  check('iPad playhead drag jumps a playing timeline and keeps it playing', got.includes('seek 5 30000 play'), got.slice(-3));
  await post('/api/press', { id: 'm2', phase: 'down', wo: { act: 'play', tl: '0' } }); await sleep(400);
  check('iPad cannot play a timeline its monitor does not show', !got.includes('play 0'), got);
  const ipad = new BrowserWindow({ width: 1180, height: 820, show: true });
  await ipad.loadURL(`http://127.0.0.1:${PORT}/`); await sleep(2500);
  const ix = (js) => ipad.webContents.executeJavaScript(js);
  check('iPad draws the timeline list', await ix(`document.querySelectorAll('.fmon[data-id="m1"] .wrow').length`) === 4);
  check('iPad draws the Timeline inspector', await ix(`document.querySelectorAll('.fmon[data-id="ti1"] .wtv[data-tl="2"] .wcue').length`) === 8);
  await ix(`document.querySelector('.fmon[data-id="m1"] .wrow[data-tl="3"] .weye').click()`); await sleep(900);
  check('iPad eye fills the Timeline inspector (PC and iPad)', await run(`__sc.S.fire.items.find((i) => i.id === 'ti1').tl`) === '3' && await ix(`document.querySelectorAll('.fmon[data-id="ti1"] .wtv[data-tl="3"]').length`) === 1);
  await run(`(() => { __sc.S.fire.items = __sc.S.fire.items.filter((i) => i.id !== 'ti1'); __sc.renderFire(); })()`); await sleep(900);
  await ix(`document.querySelector('.fmon[data-id="m1"] .wrow[data-tl="2"] .weye').click()`); await sleep(300);
  check('iPad eye opens the timeline view', await ix(`document.querySelectorAll('.fmon[data-id="m1"] .wtv .wcue').length`) === 8);
  check('PC keeps its own view', await q('.fmon[data-id="m1"] .wtv') === 0);
  await ix(`document.querySelector('.fmon[data-id="m1"] .wtvhead .wstop').click()`); await sleep(500);
  check('iPad ■ in timeline view stops it', got.includes('stop 2'), got);
  if (process.env.SHOTS) {
    await ix(`document.querySelector('.fmon[data-id="m1"] .wtvhead .wpp').click()`); await sleep(1200);
    fs.writeFileSync(path.join(process.env.SHOTS, 'wo-view-ipad.png'), (await ipad.webContents.capturePage()).toPNG());
  }
  ipad.destroy();
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall wo-timelines checks passed');
  app.exit(failed ? 1 : 0);
});
