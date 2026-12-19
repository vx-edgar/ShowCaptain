'use strict';
// Headless test for the TC Timeline / TC Cue editing additions (Ctrl+E, Ctrl+8 / numpad *, send offset,
// markers kept inside their cue, Esc deselect, Time of day toggle):
//   xvfb-run -a npx electron --no-sandbox test/tc-edit.js --timeline --sc-test
//   xvfb-run -a npx electron --no-sandbox test/tc-edit.js --cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const CUE = process.argv.includes('--cue');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  out: { ltc: { on: false }, udp: { on: true, host: '127.0.0.1', port: 16631, fmt: 'json' } },
  cues: [
    { id: 'a', name: 'A', mode: 'native', start: '01:00:00:00', end: '01:01:00:00', onEnd: 'stop', markers: [
      { id: 'm1', name: 'M1', offset: 10, steps: [] }, { id: 'm2', name: 'M2', offset: 30, steps: [] }, { id: 'm3', name: 'M3', offset: 50, steps: [] }] },
    { id: 'b', name: 'B', mode: 'native', start: '01:02:00:00', end: '01:03:00:00', onEnd: 'stop', markers: [{ id: 'm4', name: 'M4', offset: 5, steps: [] }] }
  ]
}));
const sent = [];
// timecode frames come from the sender worker (renderer/tcsend-worker.js), not through 'udp:send': listen on the network
{ const sock = require('dgram').createSocket('udp4'); sock.on('message', (b) => { try { sent.push(JSON.parse(b.toString())); } catch (_) { /* ignore */ } }); sock.bind(16631, '127.0.0.1'); }

require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible()) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const key = (init) => run(`document.body.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})))`);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  await sleep(500);

  // ---- send offset (both views)
  const setField = (sel, v) => run(`(() => { const el = document.querySelector('${sel}'); el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('Send offset card is there', await run(`!!document.querySelector('[data-bind="out.offset.tc"]') && document.querySelector('[data-bind="out.offset.tc"]').value === '00:00:00:00'`));
  await setField('[data-bind="out.offset.tc"]', '00:00:10:00');
  await run(`document.querySelector('#btnPlay').click()`);
  await sleep(600);
  let last = sent[sent.length - 1];
  check('+10 s offset: sent time is 10 s ahead of the clock', last && /^01:00:1\d/.test(last.timecode), last && last.timecode);
  check('clock on screen keeps the real time', await run(`document.querySelector('#tcDisplay').textContent.startsWith('01:00:0')`), await run(`document.querySelector('#tcDisplay').textContent`));
  check('"Sending +00:00:10:00" shows under the clock', await run(`document.querySelector('#metaOffset').textContent`) === 'Sending +00:00:10:00');
  await setField('[data-bind="out.offset.sign"]', '-');
  await sleep(300);
  last = sent[sent.length - 1];
  check('− offset: sent time is 10 s behind', last && /^00:59:5/.test(last.timecode), last && last.timecode);
  await setField('[data-bind="out.offset.tc"]', '00:00:00:00');
  await sleep(300);
  last = sent[sent.length - 1];
  check('00:00:00:00 = sends the time as it is', last && /^01:00:0/.test(last.timecode), last && last.timecode);
  check('offset tag hidden at 00', await run(`document.querySelector('#metaOffset').classList.contains('hidden')`));
  await run(`document.querySelector('#btnStop').click()`);
  await sleep(200);

  // ---- Time of day toggle
  await run(`document.querySelector('#btnTod').click()`);
  await sleep(500);
  const d = new Date();
  const tc = await run(`document.querySelector('#tcDisplay').textContent`);
  check('Time of day: clock shows the time of day', tc.slice(0, 5) === `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, tc);
  check('label under the clock reads "Time of day"', (await run(`document.querySelector('#metaSource').textContent`)) === 'Time of day');
  check('pill says TIME OF DAY', (await run(`document.querySelector('#statePill').textContent`)) === 'TIME OF DAY');
  check('button shows ON', (await run(`document.querySelector('#btnTod').textContent`)).includes('ON') && await run(`document.body.classList.contains('tod')`));
  await shot(CUE ? 'cue-tod.png' : 'tl-tod.png');
  await run(`document.querySelector('#btnGo').click()`);
  await sleep(400);
  check('GO does not start a cue while Time of day runs', (await run(`document.querySelector('#metaSource').textContent`)) === 'Time of day');
  await run(`document.querySelector('#btnTod').click()`);
  await sleep(300);
  check('clicking again turns it off and stops', (await run(`document.body.dataset.state`)) === 'stopped' && !(await run(`document.body.classList.contains('tod')`)));

  // ---- Esc deselects
  if (CUE) {
    await run(`document.querySelector('#cueBody tr[data-i="1"] td').click()`);
    check('a cue is selected', await run(`!!document.querySelector('#cueBody tr.selected')`));
    await key({ key: 'Escape' });
    check('Esc: no cue selected', await run(`!document.querySelector('#cueBody tr.selected')`));
    await run(`document.querySelector('#btnGo').click()`);
    await sleep(400);
    check('GO after Esc plays the cue that was selected last', (await run(`document.querySelector('#metaSource').textContent`)).includes('B'), await run(`document.querySelector('#metaSource').textContent`));
    await key({ key: 'Escape' });
    await key({ key: 'Escape' });
    await sleep(200);
    check('Esc with nothing selected stops', (await run(`document.body.dataset.state`)) === 'stopped');
  } else {
    // markers to the right of the playhead
    await run(`(() => { const S = __sc.S; S.manual.start = '01:00:20:00'; })()`);
    await run(`__sc.renderTimeline()`);
    await key({ key: 'e', code: 'KeyE', ctrlKey: true });
    const ids = await run(`__sc.mkSet().map((x) => x.id).join(',')`);
    check('Ctrl+E selects the markers right of the playhead (all cues)', ids === 'm2,m3,m4', ids);
    await shot('tl-ctrl-e.png');
    // Esc
    await key({ key: 'Escape' });
    check('Esc: no marker and no cue selected', (await run(`__sc.selected`)) === -1 && !(await run(`__sc.selMk`)) && !(await run(`!!document.querySelector('#tlLanes .mk.sel, #cueList .cue-item.selected')`)));
    // Ctrl+8 / numpad *
    await run(`__sc.TL.pps = 40; __sc.TL.t0 = 3600 + 150; __sc.renderTimeline()`);
    const before = await run(`__sc.TL.t0`);
    await key({ key: '8', code: 'Digit8', ctrlKey: true });
    const after = await run(`__sc.TL.t0`);
    const mid = await run(`(3620 - __sc.TL.t0) * __sc.TL.pps / __sc.trackW()`);
    check('Ctrl+8 scrolls the timeline to the playhead', after !== before && Math.abs(mid - 0.5) < 0.05, { before, after, mid });
    await run(`__sc.TL.pps = 40; __sc.TL.t0 = 3600 + 150; __sc.renderTimeline()`);
    await key({ key: '*', code: 'NumpadMultiply' });
    check('numpad * does the same', (await run(`__sc.TL.t0`)) === after);
    await run(`__sc.TL.pps = 2; __sc.TL.t0 = 3590; __sc.renderTimeline()`);
    // markers inside the cue: shorten cue A to 40 s -> M3 (50 s) switches off; make it long again -> back on
    await run(`(() => { const c = __sc.S.cues[0]; c.end = '01:00:40:00'; __sc.renderTimeline(); })()`);
    const m3 = () => run(`JSON.stringify(__sc.S.cues[0].markers[2])`);
    let m = JSON.parse(await m3());
    check('shortened cue: the marker left outside is switched off', m.on === false && m.auto === true, m);
    check('…and drawn as outside', await run(`!!document.querySelector('#tlLanes .mk.outside[data-mk="m3"]')`));
    await shot('tl-outside.png');
    await run(`(() => { const c = __sc.S.cues[0]; c.end = '01:01:00:00'; __sc.renderTimeline(); })()`);
    m = JSON.parse(await m3());
    check('cue long again: the marker switches back on', m.on === true && !m.auto, m);
    // a marker the user switched off stays off
    await run(`(() => { const c = __sc.S.cues[0]; c.markers[2].on = false; c.end = '01:00:40:00'; __sc.renderTimeline(); c.end = '01:01:00:00'; __sc.renderTimeline(); })()`);
    m = JSON.parse(await m3());
    check('a marker switched off by hand stays off', m.on === false && !m.auto, m);
    await run(`__sc.S.cues[0].markers[2].on = true`);
    // adding a marker past the cue end lands at the end
    const mk = await run(`JSON.stringify(__sc.addMarker(0, 3600 + 500))`);
    check('a new marker can’t be placed past the cue end', JSON.parse(mk).offset === 60, mk);
    // dragging an outside marker back inside re-enables it
    await run(`(() => { const c = __sc.S.cues[0]; c.end = '01:00:40:00'; __sc.renderTimeline(); })()`);
    const el = await run(`(() => { const r = document.querySelector('#tlLanes .mk[data-mk="m3"]').getBoundingClientRect(); return JSON.stringify({ x: r.left + 3, y: r.top + r.height / 2 }); })()`);
    const p = JSON.parse(el);
    const wc = win.webContents;
    wc.sendInputEvent({ type: 'mouseDown', x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x - k * 30), y: Math.round(p.y), button: 'left' }); await sleep(30); }
    wc.sendInputEvent({ type: 'mouseUp', x: Math.round(p.x - 300), y: Math.round(p.y), button: 'left', clickCount: 1 });
    await sleep(200);
    m = JSON.parse(await m3());
    check('dragging it back inside the cue switches it on again', m.on === true && !m.auto && m.offset <= 40, m);
  }
  if (!CUE) {
    // long cue names: rolling ticker, resizable column, double-click = fit
    await run(`(() => { __sc.S.cues[1].name = 'Cue 4lf;ajd;lkd lkjsdf a very long cue name for the ticker'; __sc.renderTimeline(); })()`);
    await sleep(200);
    check('a long cue name in the timeline scrolls (ticker)', await run(`!!document.querySelector('#tlLanes .lane[data-i="1"] .nm.tk .tk-in')`));
    check('a short one stays still', await run(`!document.querySelector('#tlLanes .lane[data-i="0"] .nm.tk')`));
    await shot('tl-ticker.png');
    const w0 = await run(`document.querySelector('.ruler-head').getBoundingClientRect().width`);
    await run(`document.querySelector('#tlHeadGrip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(200);
    const w1 = await run(`document.querySelector('.ruler-head').getBoundingClientRect().width`);
    check('double-click the column edge: fits the longest name', w1 > w0 + 50 && await run(`!document.querySelector('#tlLanes .lane[data-i="1"] .nm.tk')`), { w0, w1 });
    await shot('tl-wide.png');
    const g = JSON.parse(await run(`(() => { const r = document.querySelector('#tlHeadGrip').getBoundingClientRect(); return JSON.stringify({ x: r.left + 3, y: r.top + 20 }); })()`));
    const wc = win.webContents;
    wc.sendInputEvent({ type: 'mouseDown', x: Math.round(g.x), y: Math.round(g.y), button: 'left', clickCount: 1 });
    for (let k = 1; k <= 5; k++) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(g.x - k * 30), y: Math.round(g.y), button: 'left' }); await sleep(30); }
    wc.sendInputEvent({ type: 'mouseUp', x: Math.round(g.x - 150), y: Math.round(g.y), button: 'left', clickCount: 1 });
    await sleep(200);
    const w2 = await run(`document.querySelector('.ruler-head').getBoundingClientRect().width`);
    check('dragging the column edge makes it narrower again', w2 < w1 - 100 && (await run(`__sc.S.ui.headW`)) > 0, { w1, w2 });
  }
  // system time display next to Time of day
  {
    const a = await run(`document.querySelector('#sysClockTc').textContent`);
    await sleep(300);
    const b = await run(`document.querySelector('#sysClockTc').textContent`);
    const nd = new Date();
    check('system time display shows this PC time as timecode, frames ticking', a !== b && b.slice(0, 5) === `${String(nd.getHours()).padStart(2, '0')}:${String(nd.getMinutes()).padStart(2, '0')}`, [a, b]);
    check('…with the frame rate', (await run(`document.querySelector('#sysClockFps').textContent`)) === '25 fps');
    await shot(CUE ? 'cue-sysclock.png' : 'tl-sysclock.png');
  }
  // mouse wheel: only Ctrl + wheel changes a field
  {
    const wheel = (sel, init) => run(`(() => { const el = document.querySelector('${sel}'); el.focus(); el.dispatchEvent(new WheelEvent('wheel', Object.assign({ bubbles: true, cancelable: true, deltaY: -100 }, ${JSON.stringify(init)}))); return el.value; })()`);
    await run(`document.querySelector('[data-bind="out.offset.tc"]').value = '00:00:05:00'`);
    const v0 = await wheel('[data-bind="out.offset.tc"]', {});
    check('plain wheel over a timecode field changes nothing', v0 === '00:00:05:00', v0);
    const v1 = await wheel('[data-bind="out.offset.tc"]', { ctrlKey: true });
    check('Ctrl + wheel changes it', v1 !== '00:00:05:00', v1);
    const n0 = await run(`document.querySelector('[data-bind="out.ltc.offsetFrames"]').value`);
    const n1 = await wheel('[data-bind="out.ltc.offsetFrames"]', {});
    check('plain wheel over a number box changes nothing', n1 === n0, [n0, n1]);
    const n2 = await wheel('[data-bind="out.ltc.offsetFrames"]', { ctrlKey: true });
    check('Ctrl + wheel steps it', Number(n2) === Number(n0) + 1, [n0, n2]);
    const s0 = await run(`document.querySelector('[data-bind="out.ltc.channel"]').value`);
    const s1 = await wheel('[data-bind="out.ltc.channel"]', { deltaY: 100 });
    check('plain wheel over a list changes nothing', s1 === s0, [s0, s1]);
    const s2 = await wheel('[data-bind="out.ltc.channel"]', { deltaY: 100, ctrlKey: true });
    check('Ctrl + wheel picks the next entry', s2 !== s0, [s0, s2]);
  }
  // Centre playhead: while running the playhead stays in the middle, even before the first cue
  if (!CUE) {
    await run(`document.querySelector('#btnStop').click()`);
    await run(`document.querySelector('#tlCentre').click()`);
    await run(`document.querySelector('#btnPlay').click()`);
    await sleep(1500);
    const mid = await run(`(__sc.E.clock.running ? (document.querySelector('#playhead').style.transform.match(/-?[\\d.]+/) || [0])[0] : -1) / __sc.trackW()`);
    const t0a = await run(`__sc.TL.t0`); await sleep(500); const t0b = await run(`__sc.TL.t0`);
    check('Centre playhead: playhead stays in the middle while the timeline scrolls', Math.abs(mid - 0.5) < 0.02 && t0b > t0a, { mid, t0a, t0b });
    await run(`document.querySelector('#btnStop').click()`);
    await run(`document.querySelector('#tlCentre').click()`);
  }
  // the playhead stays where a cue stopped / ended
  {
    await run(`document.querySelector('#btnStop').click()`);
    await run(`document.querySelector('#btnPlay').click()`);
    await sleep(1200);
    await run(`document.querySelector('#btnPause').click()`);
    await sleep(200);
    const shown = await run(`document.querySelector('#tcDisplay').textContent`), start = await run(`document.querySelector('[data-bind="manual.start"]').value`);
    check('Pause: the clock stays where it paused, not back at the start', shown !== '01:00:00:00' && shown > '01:00:00:20', { shown, start });
  }
  // paused = amber timecode
  {
    await run(`document.querySelector('#btnPlay').click()`);
    await sleep(500);
    await run(`document.querySelector('#btnPause').click()`);
    await sleep(200);
    const col = await run(`getComputedStyle(document.querySelector('#tcDisplay')).color`);
    check('paused: the timecode turns amber', col === 'rgb(255, 176, 0)', col);
    await run(`document.querySelector('#btnStop').click()`);
    await sleep(200);
    check('stopped: back to normal', (await run(`getComputedStyle(document.querySelector('#tcDisplay')).color`)) !== 'rgb(255, 176, 0)');
  }
  {
    await run(`(() => { const a = document.querySelector('[data-bind="out.offset.tc"]'); a.value = '00:00:07:00'; a.dispatchEvent(new Event('change', { bubbles: true })); const b = document.querySelector('[data-bind="out.offset.sign"]'); b.value = '-'; b.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await run(`document.querySelector('#btnOffReset').click()`);
    check('Send offset Reset goes back to + 00:00:00:00', (await run(`document.querySelector('[data-bind="out.offset.tc"]').value + document.querySelector('[data-bind="out.offset.sign"]').value`)) === '00:00:00:00+');
  }
  {
    const was = await run(`document.documentElement.dataset.ui || ''`);
    await run(`document.documentElement.dataset.ui = 'win11'; document.documentElement.style.setProperty('--glow', 'rgba(255,0,0,.5)'); document.querySelector('#btnPlay').click()`);
    await sleep(400);
    const ts = await run(`getComputedStyle(document.querySelector('#tcDisplay')).textShadow`);
    check('Windows 11 look: the timecode glow shows', ts && ts !== 'none', ts);
    await run(`document.querySelector('#btnStop').click(); document.documentElement.style.removeProperty('--glow'); document.documentElement.dataset.ui = ${JSON.stringify('')} || ''`);
    if (was) await run(`document.documentElement.dataset.ui = ${JSON.stringify(was)}`);
  }
  if (!CUE) {
    await run(`(() => { __sc.S.cues[0].name = 'A'; __sc.TL.pps = 20; __sc.TL.t0 = 3598; __sc.renderTimeline(); })()`);
    await sleep(200);
    const f = JSON.parse(await run(`(() => { const m = document.querySelector('#tlLanes .mk[data-mk="m1"]'), sp = m.querySelector('span'), ln = m.closest('.lane-track'); const a = m.getBoundingClientRect(), b = sp.getBoundingClientRect(), c = ln.getBoundingClientRect(); return JSON.stringify({ lineTop: a.top - c.top, flagMid: Math.abs((b.top + b.bottom) / 2 - (c.top + c.bottom) / 2), flagLeft: b.left - a.left, align: getComputedStyle(sp).textAlign }); })()`));
    check('marker flag: line from the top of the layer, flag in the middle, text left', f.lineTop <= 1 && f.flagMid < 3 && Math.abs(f.flagLeft) < 3 && f.align === 'left', f);
    await shot('tl-flags.png');
    // two markers on the same frame: one "+2" badge, clicking it fans both flags out
    await run(`(() => { const ms = __sc.S.cues[0].markers; ms[1].offset = ms[0].offset; __sc.renderTimeline(); })()`);
    check('two markers at the same time show one +2 badge', (await run(`document.querySelector('#tlLanes .mkgrp .mkplus') && document.querySelector('#tlLanes .mkgrp .mkplus').textContent`)) === '+2');
    await run(`document.querySelector('#tlLanes .mkplus').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
    await sleep(450);
    check('clicking it fans out both flags', await run(`(() => { const g = document.querySelector('#tlLanes .mkgrp'); return g.classList.contains('open') && [...g.querySelectorAll('.mkfan .mk')].every((m) => m.getBoundingClientRect().width > 10); })()`));
  }
  {
    check('Generator source: audio-file output row hidden', await run(`document.querySelector('#fileOutRow').classList.contains('hidden')`));
    await run(`document.querySelector('.tab[data-mode="file"]').click()`);
    check('Audio file source: the row shows', !(await run(`document.querySelector('#fileOutRow').classList.contains('hidden')`)));
    await run(`document.querySelector('.tab[data-mode="native"]').click()`);
  }
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall tc-edit checks passed');
  app.exit(failed ? 1 : 0);
});
