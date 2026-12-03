'use strict';
// Stream Deck end-to-end test (no hardware needed):
//   xvfb-run -a npx electron --no-sandbox test/streamdeck-e2e.js --panel --sc-test
// Boots the real app on the Surface, puts a Stream Deck + on it, fakes a connected unit, and checks that
// key presses / knob turns / touch-strip taps send the right OSC, that key and strip images are drawn
// for the device, that a key can follow a Surface button, that Companion-style HTTP presses work, and
// that the deck survives a reload.
const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const dgram = require('dgram');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-deck-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ out: { ltc: { on: false } }, remote: { on: false, port: 18089, pin: '' } }));

const OSC_PORT = 18123;
const got = [];
const sock = dgram.createSocket('udp4');
sock.on('message', (m) => got.push(m));
sock.bind(OSC_PORT, '127.0.0.1');
const oscAddr = (b) => b.toString('latin1', 0, b.indexOf(0));
const oscFloat = (b) => { let i = b.indexOf(0); i = (i + 4) & ~3; const tt = b.toString('latin1', i, b.indexOf(0, i)); let j = (i + tt.length + 4) & ~3; return tt === ',f' ? b.readFloatBE(j) : tt === ',i' ? b.readInt32BE(j) : null; };

const draws = [];
ipcMain.on('deck:draw', (_e, p) => draws.push(p));

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) failed = true; };
const post = (port, p, body, headers) => new Promise((resolve) => {
  const data = JSON.stringify(body);
  const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers) }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); });
  rq.on('error', () => resolve(0));
  rq.end(data);
});

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows().find((w) => /Surface/.test(w.getTitle())) || BrowserWindow.getAllWindows()[0];
  const logs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) logs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);

  let onPanel = false;
  for (let n = 0; n < 25 && !onPanel; n++) { onPanel = await run('document.body.dataset.page === "fire" && !!window.__sc'); if (!onPanel) await sleep(200); }
  check('Surface page shown', onPanel, await run('document.body.dataset.page + " " + document.title'));
  const nModels = await run('window.__sc.DECK_MODELS.size');
  check('Stream Deck model table loaded', nModels >= 15, nModels);
  const st = await run('window.native.deckStatus()');
  check('USB driver (node-hid) loads inside Electron', st.available === true, JSON.stringify(st));
  check('USB on by default', st.enabled === true);

  // ---- add a Stream Deck + and look at the picture
  await run('window.__sc.addDeckItem("plus", "")');
  const deck = await run('(() => { const d = window.__sc.S.fire.items.find(i => i.kind === "deck"); return { id: d.id, keys: d.dpages[0].keys.length, dials: d.dpages[0].dials.length, w: d.w, h: d.h }; })()');
  check('deck item: 8 keys, 4 knobs', deck.keys === 8 && deck.dials === 4, JSON.stringify(deck));
  check('picture: 8 keys, 4 knobs, 1 touch strip with 4 zones', await run(`(() => { const b = document.querySelector('.fdeck[data-id="${deck.id}"]'); return b && b.querySelectorAll('.dkey').length === 8 && b.querySelectorAll('.ddial').length === 4 && b.querySelectorAll('.dlcd').length === 1 && b.querySelectorAll('.dzone').length === 4; })()`));
  check('inspector shows the deck', await run('/Stream Deck/.test(document.querySelector("#fireInsp .ihead").textContent)'));

  // ---- programme key 1 (OSC), knob 1 (OSC float), knob 2 push action; add a Surface button and link key 2 to it
  await run(`(() => {
    const S = window.__sc.S, d = S.fire.items.find(i => i.kind === 'deck');
    Object.assign(d.dpages[0].keys[0], { label: 'GO', color: '#f2555a', actions: [{ type: 'osc', on: true, host: '127.0.0.1', port: ${OSC_PORT}, address: '/deck/key1', args: 'i:1' }] });
    Object.assign(d.dpages[0].dials[0], { label: 'Level', host: '127.0.0.1', port: ${OSC_PORT}, address: '/deck/knob1', min: 0, max: 1, value: 0.5, def: 0.2, ticks: 10 });
    d.dpages[0].dials[1].actions = [{ type: 'osc', on: true, host: '127.0.0.1', port: ${OSC_PORT}, address: '/deck/push2', args: '' }];
    S.fire.items.push({ id: 'pbtn1', kind: 'button', label: 'Blackout', color: '#3b8eea', x: 0, y: 8, w: 2, h: 2, mode: 'toggle', tOn: '1', tOff: '0', state: false, actions: [{ type: 'osc', on: true, host: '127.0.0.1', port: ${OSC_PORT}, address: '/panel/blackout', args: '1' }] });
    d.dpages[0].keys[1].link = 'pbtn1';
    window.__sc.renderFire();
  })()`);
  check('linked key shows the Surface button label', await run(`document.querySelector('.fdeck [data-sub="k1"] span').textContent === 'Blackout'`));

  // ---- fake a connected Stream Deck + and drive it
  await run(`window.__sc.E.deckSt = { enabled: true, available: true, devices: [{ serial: 'FAKE1', model: 'plus', name: 'Stream Deck +', path: 'x' }] }; window.__sc.renderFire();`);
  check('deck binds to the connected unit', await run(`window.__sc.deckBindings().get('FAKE1') && window.__sc.deckBindings().get('FAKE1').kind === 'deck'`));
  await sleep(400);
  const keyOps = draws.filter((p) => p.serial === 'FAKE1').flatMap((p) => p.ops);
  const k0 = keyOps.find((o) => o.t === 'key' && o.i === 0);
  check('key image drawn at 120×120 RGB', k0 && k0.rgb.length === 120 * 120 * 3, k0 ? k0.rgb.length : 'none');
  if (k0) { const px = (x, y) => Array.from(k0.rgb.slice((y * 120 + x) * 3, (y * 120 + x) * 3 + 3)); check('key 1 background is its colour (#f2555a)', JSON.stringify(px(10, 60)) === JSON.stringify([242, 85, 90]), JSON.stringify(px(10, 60))); }
  // save what the device would show (keys 1-2 and the strip) for a visual check
  try {
    const k1 = keyOps.find((o) => o.t === 'key' && o.i === 1);
    const W = 800, H = 230, bgra = Buffer.alloc(W * H * 4);
    const blit = (rgb, w, h, ox, oy) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 3, d = ((oy + y) * W + ox + x) * 4; bgra[d] = rgb[s + 2]; bgra[d + 1] = rgb[s + 1]; bgra[d + 2] = rgb[s]; bgra[d + 3] = 255; } };
    if (k0) blit(k0.rgb, 120, 120, 0, 0);
    if (k1) blit(k1.rgb, 120, 120, 130, 0);
    for (const z of keyOps.filter((o) => o.t === 'lcd')) blit(z.rgb, z.w, z.h, z.x, 130);
    fs.writeFileSync(path.join(__dirname, 'streamdeck-device.png'), nativeImage.createFromBitmap(bgra, { width: W, height: H }).toPNG());
  } catch (err) { console.log('  info  could not save device image: ' + err.message); }
  check('empty keys are cleared', keyOps.some((o) => o.t === 'clearkey' && o.i === 7));
  const zones = keyOps.filter((o) => o.t === 'lcd');
  check('touch strip: 4 zones of 200×100', zones.length === 4 && zones.every((z) => z.w === 200 && z.h === 100 && z.rgb.length === 200 * 100 * 3), zones.map((z) => z.x).join(','));

  got.length = 0;
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'down', ctl: 'button', index: 0 })`);
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'up', ctl: 'button', index: 0 })`);
  await sleep(400);
  check('hardware key 1 → OSC /deck/key1', got.some((b) => oscAddr(b) === '/deck/key1'), got.map(oscAddr).join(' '));

  got.length = 0;
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'down', ctl: 'button', index: 1 })`);
  await sleep(400);
  check('linked key 2 fires the Surface button (toggle ON)', got.some((b) => oscAddr(b) === '/panel/blackout') && await run(`window.__sc.fireItem('pbtn1').state === true`));

  got.length = 0;
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'rotate', ctl: 'encoder', index: 0, amount: 2 })`);
  await sleep(500);
  const vals = got.filter((b) => oscAddr(b) === '/deck/knob1').map(oscFloat);
  check('knob 1 turned 2 clicks right → 0.7', vals.length > 0 && Math.abs(vals[vals.length - 1] - 0.7) < 1e-4, vals.join(','));
  draws.length = 0;
  await sleep(100);
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'rotate', ctl: 'encoder', index: 0, amount: -1 })`);
  await sleep(400);
  check('turning redraws its touch-strip zone', draws.flatMap((p) => p.ops).some((o) => o.t === 'lcd' && o.x === 0));

  got.length = 0;
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'down', ctl: 'encoder', index: 0 })`);
  await sleep(400);
  const back = got.filter((b) => oscAddr(b) === '/deck/knob1').map(oscFloat);
  check('push knob 1 → reset value 0.2', back.length && Math.abs(back[back.length - 1] - 0.2) < 1e-4, back.join(','));

  // ---- acceleration: slow clicks move 1 step, fast clicks up to 10×
  const acc = await run(`(async () => {
    const d = window.__sc.S.fire.items.find(i => i.kind === 'deck').dpages[0].dials[2];
    Object.assign(d, { min: 0, max: 1000, value: 500, def: 500, ticks: 1000, type: 'i', accel: 10, host: '127.0.0.1', port: ${OSC_PORT}, address: '/deck/knob3' });
    const turn = (a) => window.__sc.onDeckInput({ serial: 'FAKE1', type: 'rotate', ctl: 'encoder', index: 2, amount: a });
    const out = [];
    await new Promise(r => setTimeout(r, 300)); turn(1); out.push(d.value);
    await new Promise(r => setTimeout(r, 300)); turn(1); out.push(d.value);
    await new Promise(r => setTimeout(r, 10)); turn(1); out.push(d.value);
    await new Promise(r => setTimeout(r, 10)); turn(1); out.push(d.value);
    d.accel = 1;
    await new Promise(r => setTimeout(r, 10)); turn(1); out.push(d.value);
    return out.join(',');
  })()`);
  check('acceleration 10×: slow clicks +1, fast clicks +10, off = +1', acc === '501,502,512,522,523', acc);

  got.length = 0;
  await run(`window.__sc.onDeckInput({ serial: 'FAKE1', type: 'tap', ctl: 'lcd', index: 0, x: 300, y: 50 })`);
  await sleep(400);
  check('tap on the strip above knob 2 → its push command', got.some((b) => oscAddr(b) === '/deck/push2'), got.map(oscAddr).join(' '));

  // ---- Companion (Generic HTTP) presses Surface buttons by label and Stream Deck keys by id
  await run(`window.__sc.S.remote.on = true; document.getElementById('remOn').checked = true; document.getElementById('remOn').dispatchEvent(new Event('change'))`);
  await sleep(600);
  got.length = 0;
  const code = await post(18089, '/api/press', { id: 'Blackout' }, { 'x-sc': '1' });
  await sleep(400);
  check('Companion POST {"id":"Blackout"} → button fires', code === 202 && got.some((b) => oscAddr(b) === '/panel/blackout'), 'HTTP ' + code);
  got.length = 0;
  await post(18089, '/api/press', { id: deck.id + '~k0' }, { 'x-sc': '1' });
  await sleep(400);
  check('Companion POST deck key id → key fires', got.some((b) => oscAddr(b) === '/deck/key1'));

  // ---- edit mode: clicking a key selects it and shows the key inspector
  await run(`(() => { const el = document.querySelector('.fdeck [data-sub="k0"]'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); })()`);
  await sleep(200);
  check('clicking a key opens its inspector', await run(`/key 1/.test(document.querySelector('#fireInsp .ihead').textContent) && !!document.querySelector('#fireInsp [data-ff=link]')`));
  // ---- scaling: Size buttons and the corner handle
  await run(`(() => { window.__sc.renderFire(); const el = document.querySelector('.fdeck[data-id="${deck.id}"] .dk-head'); const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 })); window.dispatchEvent(new PointerEvent('pointerup', {})); })()`);
  await sleep(200);
  await run(`document.querySelector('#fireInsp [data-dscale="2"]').click()`);
  await sleep(200);
  const big = await run(`(() => { const d = window.__sc.fireItem('${deck.id}'); const b = document.querySelector('.fdeck[data-id="${deck.id}"]').getBoundingClientRect(); return { s: d.scale, w: d.w, h: d.h, px: Math.round(b.width) }; })()`);
  check('Size 2× doubles the Stream Deck + (8×10 cells)', big.s === 2 && big.w === 8 && big.h === 10, JSON.stringify(big));
  const drag = await run(`(async () => { const rz = document.querySelector('.fdeck[data-id="${deck.id}"] .rz'); if (!rz) return 'no handle'; const r = rz.getBoundingClientRect(), cell = parseFloat(getComputedStyle(document.getElementById('fireGrid')).getPropertyValue('--fcell')); rz.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 4, clientY: r.top + 4 })); window.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 4 - cell * 4, clientY: r.top + 4 - cell * 5 })); window.dispatchEvent(new PointerEvent('pointerup', {})); await new Promise(r => setTimeout(r, 50)); const d = window.__sc.fireItem('${deck.id}'); return d.scale + ':' + d.w + 'x' + d.h; })()`);
  check('dragging the corner scales it back to 1× (4×5)', drag === '1:4x5', drag);
  await run(`document.querySelector('#fireInsp [data-dscale="1.5"]').click()`);
  await sleep(200);
  fs.writeFileSync(path.join(__dirname, 'streamdeck-scaled.png'), (await win.webContents.capturePage()).toPNG());
  const shot1 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, 'streamdeck-screenshot.png'), shot1.toPNG());

  // ---- every model can be added and drawn
  const all = await run(`(() => { const out = []; for (const m of window.__sc.DECK_MODELS.values()) { window.__sc.addDeckItem(m.id, ''); const d = window.__sc.S.fire.items[window.__sc.S.fire.items.length - 1]; const b = document.querySelector('.fdeck[data-id="' + d.id + '"]'); out.push(m.id + ':' + (b ? b.querySelectorAll('.dkey').length + '/' + b.querySelectorAll('.ddial').length : 'none') + (d.dpages[0].keys.length === m.keys.length && d.dpages[0].dials.length === m.encoders.length ? '' : '!')); } return out; })()`);
  check('all models render', all.every((x) => !/none|!/.test(x)), all.join(' '));

  // ---- the deck is saved with the session
  await sleep(900);
  win.webContents.reload();
  await sleep(2500);
  const kept = await run(`(() => { const d = window.__sc.S.fire.items.find(i => i.kind === 'deck' && i.model === 'plus'); return d && d.dpages[0].keys[0].label === 'GO' && d.dpages[0].keys[1].link === 'pbtn1' && d.dpages[0].dials[0].ticks === 10 && d.dpages[0].dials[1].actions.length === 1 && d.scale === 1.5 && d.w === 6; })()`);
  check('deck programming survives a reload', kept);

  await run(`document.getElementById('deckBtn').click()`);
  await sleep(300);
  check('Stream Deck pop-up opens (no real unit here)', await run(`!document.getElementById('deckPop').classList.contains('hidden') && document.getElementById('dkList').textContent.includes('No Stream Deck found')`));
  fs.writeFileSync(path.join(__dirname, 'streamdeck-pop.png'), (await win.webContents.capturePage()).toPNG());

  if (logs.length) { console.log('  console errors/warnings:'); logs.forEach((l) => console.log('    ' + l)); }
  console.log(failed ? '\nSTREAM DECK TEST FAILED' : '\nSTREAM DECK TEST PASSED');
  sock.close();
  app.exit(failed ? 1 : 0);
});
