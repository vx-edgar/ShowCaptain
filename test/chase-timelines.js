'use strict';
// External TC follows the OPEN timeline (not only the first one):
//   xvfb-run -a npx electron --no-sandbox test/chase-timelines.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
const st = [{ type: 'wait', ms: 1, on: true }];
const A = { id: 'a', name: 'A', mode: 'native', start: '01:00:00:00', end: '01:00:10:00', onEnd: 'stop', markers: [{ id: 'ma', name: 'MA', offset: 1, steps: st }] };
const X = { id: 'x', name: 'X', mode: 'native', start: '02:00:00:00', end: '02:00:10:00', onEnd: 'stop', markers: [{ id: 'mx', name: 'MX', offset: 1, steps: st }] };
const T2 = process.env.OPEN_T2 === '1';          // 1: the app was closed with the second timeline open (as the app saves it)
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', out: { ltc: { on: false }, chase: { src: 'artnet' } }, manual: { mode: 'ext' },
  timelines: T2 ? [{ id: 't1', name: 'First', cues: [A] }, { id: 't2', name: 'Second' }] : [{ id: 't1', name: 'First' }, { id: 't2', name: 'Second', cues: [X] }],
  tlActive: T2 ? 't2' : 't1', cues: [T2 ? X : A]
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows()[0];
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await sleep(400);
  // feed timecode like a source would: 25 readings a second from h:m:s:f
  const feed = (h, m, s, ms) => run(`new Promise((res) => { let f = 0; const t0 = performance.now(); const id = setInterval(() => { const fr = ${s} * 25 + f++; __sc.chaseIn({ h: ${h}, m: ${m}, s: Math.floor(fr / 25), f: fr % 25 }, 0, 25); if (performance.now() - t0 > ${ms}) { clearInterval(id); res(); } }, 40); })`);
  const log = () => run(`__sc.E.cmdLog.map((l) => l.text).join('|')`);

  if (T2) await run(`__sc.tlOpen('t1')`);
  await feed(1, 0, 0, 1800);
  check('first timeline: follows cue A', await run(`__sc.E.active && __sc.E.active.chase && __sc.S.cues[__sc.E.active.index].name`) === 'A');
  check('first timeline: marker MA fired', /MA/.test(await log()), await log());

  // open the second timeline while External TC keeps coming
  await run(`__sc.tlOpen('t2')`); await sleep(100);
  await feed(2, 0, 0, 1800);
  check('second timeline open: follows its cue X', await run(`__sc.E.active && __sc.E.active.chase && __sc.E.active.kind === 'cue' && __sc.S.cues[__sc.E.active.index].name`) === 'X', await run(`[__sc.E.active && __sc.E.active.kind, __sc.E.active && __sc.E.active.index, __sc.E.active && __sc.E.active.label]`));
  check('second timeline: marker MX fired', /MX/.test(await log()), await log());
  check('timecode shows the incoming time', /^02:00:0[12]/.test(await run(`document.querySelector('#tcDisplay').textContent`)), await run(`document.querySelector('#tcDisplay').textContent`));

  // signal stops, then open the second timeline from the start (app restarted on it)
  await sleep(600);
  await run(`__sc.tlOpen('t1')`); await sleep(100);
  await run(`__sc.tlOpen('t2')`); await sleep(100);
  await run(`__sc.E.cmdLog.length = 0`);
  await feed(2, 0, 0, 1800);
  check('after a dropout, the open timeline still follows', /MX/.test(await log()), await log());
  // two timelines whose first cue sits at the same time (a copied cue list): switching while the signal runs must use the new cue
  await run(`(() => { const S = __sc.S; const t = S.timelines.find((x) => x.id === 't1'); const c = JSON.parse(JSON.stringify(S.cues[0])); c.id = 'y'; c.name = 'Y'; c.start = '02:00:00:00'; c.end = '02:00:10:00'; c.markers[0].id = 'my'; c.markers[0].name = 'MY'; c.markers[0].offset = 6; t.cues.length = 0; t.cues.push(c); })()`);
  await run(`__sc.E.cmdLog.length = 0`);
  const run2 = feed(2, 0, 4, 2600);                                  // 02:00:04 .. 02:00:06.6 on timeline Second
  await sleep(700);
  await run(`__sc.tlOpen('t1')`);                                     // switch to First (cue Y, marker MY at 6 s) while it runs
  await run2;
  check('switching timelines mid-signal: the new timeline’s cue is the playing one', await run(`__sc.E.active && __sc.E.active.cueId`) === 'y', await run(`__sc.E.active && __sc.E.active.label`));
  check('and its marker fires', /MY/.test(await log()) && !/MX/.test(await log()), await log());
  // a cue moved / deleted under the playhead while following
  await run(`__sc.cueAction(0, 'dup')`); await sleep(100);
  await run(`__sc.cueAction(0, 'del')`); await sleep(400);
  check('delete the playing cue: follows the next one under the playhead', await run(`__sc.E.active && __sc.S.cues[__sc.E.active.index] && __sc.S.cues[__sc.E.active.index].id === __sc.E.active.cueId`));
  check('no errors in the console', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED');
  app.exit(failed ? 1 : 0);
});
