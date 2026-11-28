'use strict';
// Headless test for several timelines in TC Timeline (Timelines list = folders of cues, only the open one runs,
// copy / paste cues and markers between timelines, old projects become one timeline, undo):
//   xvfb-run -a npx electron --no-sandbox test/timelines.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
// an older project: no timelines yet
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', out: { ltc: { on: false } },
  cues: [
    { id: 'a', name: 'A', mode: 'native', start: '01:00:00:00', end: '01:01:00:00', onEnd: 'stop', markers: [{ id: 'm1', name: 'M1', offset: 10, steps: [] }] },
    { id: 'b', name: 'B', mode: 'native', start: '01:02:00:00', end: '01:03:00:00', onEnd: 'stop', markers: [] }
  ]
}));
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
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(400); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  const names = () => run(`__sc.S.cues.map((c) => c.name).join(',')`);
  await sleep(500);

  check('old project becomes one timeline', await run(`__sc.S.timelines.length === 1 && __sc.S.timelines[0].name === 'Timeline 1' && __sc.S.tlActive === __sc.S.timelines[0].id`));
  check('its cues are the old cue list', (await names()) === 'A,B');
  check('list shows a folder with OPEN badge', await run(`document.querySelectorAll('#cueList .tl-folder').length === 1 && !!document.querySelector('#cueList .tl-folder.cur .tlbadge') && document.querySelectorAll('#cueList .cue-item[data-i]').length === 2`));
  check('dock is called Timelines', await run(`document.querySelector('.dock-left h2').textContent === 'Timelines'`));

  // new timeline: empty, becomes the open one
  await run(`document.querySelector('#tlNew').click()`); await sleep(200);
  check('New timeline: 2 timelines, new one open and empty', await run(`__sc.S.timelines.length === 2 && __sc.S.tlActive === __sc.S.timelines[1].id && __sc.S.cues.length === 0`));
  check('first timeline keeps its cues', await run(`__sc.S.timelines[0].cues.map((c) => c.name).join(',') === 'A,B'`));
  check('header shows the open timeline name', await run(`document.querySelector('#tlName').textContent === 'Timeline 2'`));
  check('list: closed folder folded, open one has the empty hint', await run(`document.querySelectorAll('#cueList .tl-folder').length === 2 && !document.querySelector('#cueList .tl-folder:not(.cur)').classList.contains('open')`));

  // unfold the closed one and click its cue B: opens Timeline 1 with B selected
  await run(`document.querySelector('#cueList .tl-folder:not(.cur) .tw').click()`); await sleep(100);
  check('unfolded closed timeline shows its cues dimmed', await run(`document.querySelectorAll('#cueList .cue-item.other').length === 2 && !document.querySelector('#cueList .cue-item.other .gobtn')`));
  await run(`document.querySelector('#cueList .cue-item.other[data-j="1"]').click()`); await sleep(200);
  check('clicking a cue in a closed timeline opens it and selects the cue', await run(`__sc.S.tlActive === __sc.S.timelines[0].id && __sc.selected === 1`), await names());

  // copy cue B, open Timeline 2, paste
  await run(`__sc.cueCopy(false)`); await sleep(150);
  await run(`__sc.tlOpen(__sc.S.timelines[1].id)`); await sleep(150);
  await run(`__sc.cuePaste(false)`); await sleep(250);
  check('cue copied from Timeline 1 pasted into Timeline 2', (await names()) === 'B');
  check('pasted cue has a new id', await run(`__sc.S.cues[0].id !== 'b'`));

  // only the open timeline runs: GO plays a cue of Timeline 2; opening Timeline 1 stops it
  await run(`__sc.cueAction(0, 'go')`); await sleep(400);
  check('GO plays the cue of the open timeline', await run(`!!__sc.E.active && __sc.E.active.kind === 'cue' && __sc.E.clock.running`));
  await run(`__sc.tlOpen(__sc.S.timelines[0].id)`); await sleep(200);
  check('opening another timeline stops what was playing', await run(`!__sc.E.clock.running`));

  // markers: copy M1 from cue A (Timeline 1) and paste into cue B of Timeline 2 (playhead not in that cue: same place)
  await run(`__sc.selectMarker ? 0 : 0`);
  await run(`(() => { const S = __sc.S; window.__mkSel = true; })()`);
  await run(`document.querySelector('#cueList .cue-item[data-i="0"]').click()`);
  await run(`(() => { const el = document.querySelector('#tlLanes .mk[data-mk="m1"]'); if (el) { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: el.getBoundingClientRect().left })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); } })()`); await sleep(150);
  if (!(await run(`!!__sc.selMk`))) { await run(`__sc.TL.pps = 4; __sc.TL.t0 = 3595; __sc.renderTimeline()`); await run(`(() => { const el = document.querySelector('#tlLanes .mk[data-mk="m1"]'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: el.getBoundingClientRect().left })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`); await sleep(150); }
  check('marker M1 selected', await run(`!!__sc.selMk && __sc.selMk.id === 'm1'`));
  await run(`__sc.markerCopy(false)`); await sleep(150);
  await run(`__sc.tlOpen(__sc.S.timelines[1].id, 0)`); await sleep(200);
  await run(`__sc.cuePaste(false)`); await sleep(300);     // Ctrl+V with a cue selected and markers copied → markers go into the cue
  check('marker pasted into a cue of the other timeline', await run(`__sc.S.cues[0].markers.length === 1 && __sc.S.cues[0].markers[0].name === 'M1' && __sc.S.cues[0].markers[0].id !== 'm1'`));
  // the playhead stayed where B stopped (0.4 s into B), so the marker lands at the playhead
  check('pasted marker lands at the playhead inside the cue', await run(`(() => { const m = __sc.S.cues[0].markers[0]; return m.offset > 0.1 && m.offset < 1.5 && m.on; })()`), await run(`__sc.S.cues[0].markers[0]`));
  await run(`__sc.markerPaste(true)`); await sleep(250);
  check('Duplicate marker: a second one 1 s later', await run(`__sc.S.cues[0].markers.length === 2 && Math.abs(__sc.S.cues[0].markers[1].offset - __sc.S.cues[0].markers[0].offset - 1) < 0.01`));
  await run(`__sc.S.manual.start = '00:50:00:00'`);      // playhead far away from cue B
  await run(`__sc.markerPaste(false)`); await sleep(250);
  check('playhead not in the cue: pasted marker keeps its place inside the cue (10 s)', await run(`__sc.S.cues[0].markers.length === 3 && Math.abs(__sc.S.cues[0].markers[2].offset - 10) < 0.01`));

  // Copy to timeline (right-click entry)
  await run(`__sc.cueCopyTo(__sc.S.timelines[0].id)`); await sleep(150);
  check('Copy to timeline puts the cue at the end of the other timeline', await run(`__sc.S.timelines[0].cues.length === 3 && __sc.S.timelines[0].cues[2].markers.length === 3`));

  // duplicate, move, delete, undo
  await run(`__sc.tlDuplicate(__sc.S.tlActive)`); await sleep(150);
  check('Duplicate timeline', await run(`__sc.S.timelines.length === 3 && __sc.S.timelines[2].name === 'Timeline 2 copy' && __sc.S.timelines[2].cues.length === 1`));
  await run(`__sc.tlMove(__sc.S.timelines[2].id, -1)`); await sleep(100);
  check('Move timeline up', await run(`__sc.S.timelines[1].name === 'Timeline 2 copy'`));
  await run(`__sc.HIST && __sc.HIST.commit && __sc.HIST.commit()`); await sleep(600);
  const openId = await run(`__sc.S.tlActive`);
  await run(`__sc.tlDelete(__sc.S.tlActive)`); await sleep(200);
  check('Delete the open timeline: a neighbour opens', await run(`__sc.S.timelines.length === 2 && __sc.S.tlActive !== ${JSON.stringify(openId)}`));
  await sleep(700);
  await run(`__sc.doUndo(false)`); await sleep(300);
  check('Undo brings the timeline back, open, with its cues', await run(`__sc.S.timelines.length === 3 && __sc.S.tlActive === ${JSON.stringify(openId)} && __sc.S.cues.length === 1 && __sc.S.cues[0].markers.length === 3`), await run(`[__sc.S.timelines.length, __sc.S.cues.length]`));

  // saved: "cues" is the open one, timelines hold the others
  await sleep(700);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('saved file: timelines + open one', Array.isArray(saved.timelines) && saved.timelines.length === 3 && saved.tlActive === openId && !saved.timelines.find((t) => t.id === openId).cues && saved.cues.length === 1);
  check('saved file: closed timelines keep their cues', saved.timelines[0].cues.length === 3);
  await shot('timelines.png');
  await run(`__sc.S.timelines.forEach((t) => 0); (() => { for (let k = 0; k < 3; k++) { const b = [...document.querySelectorAll('#cueList .tl-folder:not(.cur):not(.open) .tw')][0]; if (b) b.click(); } })()`);
  await shot('timelines-open.png');

  check('no errors in the console', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED');
  app.exit(failed ? 1 : 0);
});
