'use strict';
// Headless test: snap line while dragging a cue (TC Timeline), and the Excel / CSV / JSON cue export (both views):
//   xvfb-run -a npx electron --no-sandbox test/snap-export.js --timeline --sc-test
//   xvfb-run -a npx electron --no-sandbox test/snap-export.js --cue --sc-test
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const CUE = process.argv.includes('--cue');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', out: { ltc: { on: false } },
  timelines: [{ id: 't1', name: 'Main show' }, { id: 't2', name: 'Encore', cues: [{ id: 'c', name: 'Bows', mode: 'native', start: '02:00:00:00', end: '02:00:30:00', markers: [] }] }], tlActive: 't1',
  cues: [
    { id: 'a', name: 'A', mode: 'native', start: '01:00:00:00', end: '01:00:20:00', onEnd: 'stop', markers: [{ id: 'm1', name: 'Lights', offset: 5, steps: [{ type: 'osc', host: '10.0.0.9', port: 8000, address: '/go', args: '', on: true }] }] },
    { id: 'b', name: 'B', mode: 'native', start: '01:00:40:00', end: '01:01:00:00', onEnd: 'stop', markers: [] }
  ]
}));
let savePath = '';
dialog.showSaveDialog = async () => ({ canceled: false, filePath: savePath });
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible()) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  await sleep(500);

  if (!CUE) {
    // drag B left so its start comes near A's end (01:00:20:00): it snaps there and the snap line shows
    await run(`__sc.TL.pps = 40; __sc.TL.t0 = 3612; __sc.renderTimeline()`); await sleep(100);
    const pos = await run(`(() => { const c = document.querySelector('#tlLanes .clip[data-i="1"]'), r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pps: __sc.TL.pps }; })()`);
    const ev = (type, x) => run(`(() => { const t = document.elementFromPoint(${pos.x}, ${pos.y}); (${type === 'pointerdown' ? 't' : 'window'}).dispatchEvent(new PointerEvent('${type}', { bubbles: true, button: 0, clientX: ${x}, clientY: ${pos.y} })); })()`);
    await ev('pointerdown', pos.x);
    await ev('pointermove', pos.x - 10 * pos.pps);
    await ev('pointermove', pos.x - 19.9 * pos.pps);   // 19.7 s left: B start = 01:00:20:07, within the snap distance of A's end
    await sleep(100);
    check('B snapped to the end of A', await run(`__sc.S.cues[1].start`) === '01:00:20:00', await run(`__sc.S.cues[1].start`));
    check('snap line shows, saying what it lined up with', await run(`(() => { const g = document.querySelector('#tlGuide'); return !g.hidden && /A · end · 01:00:20:00/.test(g.textContent); })()`), await run(`document.querySelector('#tlGuide').textContent`));
    check('snap line sits on that time', await run(`(() => { const g = document.querySelector('#tlGuide'); return Math.abs(new DOMMatrix(getComputedStyle(g).transform).m41 - (3620 - __sc.TL.t0) * __sc.TL.pps) < 1; })()`));
    await shot('snap-line.png');
    await ev('pointermove', pos.x - 13.3 * pos.pps);   // far from anything but the grid: no line
    await sleep(50);
    check('no snap line away from other cues', await run(`document.querySelector('#tlGuide').hidden`));
    await ev('pointerup', pos.x - 13.3 * pos.pps);
    check('snap line gone after the drag', await run(`document.querySelector('#tlGuide').hidden`));
  }

  // export: Excel, CSV, JSON
  for (const ext of ['xlsx', 'csv', 'json']) {
    savePath = path.join(tmp, 'out.' + ext);
    await run(`document.querySelector('#cueExport').click()`); await sleep(600);
    check(`export .${ext} written`, fs.existsSync(savePath));
  }
  const xb = fs.readFileSync(path.join(tmp, 'out.xlsx'));
  check('xlsx is a zip', xb.readUInt32LE(0) === 0x04034b50);
  const csv = fs.readFileSync(path.join(tmp, 'out.csv'), 'utf8');
  check('CSV: cues and markers with commands', csv.includes('Cue,A,01:00:00:00') && csv.includes('Marker,Lights,01:00:05:00') && csv.includes('OSC 10.0.0.9:8000 /go'), csv.split('\n').slice(0, 4));
  check(CUE ? 'TC Cue: the open timeline only' : 'TC Timeline: every timeline', CUE ? !csv.includes('Bows') && csv.includes('Main show') : csv.includes('Encore,1,Cue,Bows'));
  const js = JSON.parse(fs.readFileSync(path.join(tmp, 'out.json'), 'utf8'));
  check('JSON is still the importable cue list', Array.isArray(js.cues) && js.cues.length === 2);
  check('status says what was saved', /exported/i.test(await run(`document.querySelector('#status').textContent`)));
  check('no errors in the console', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED');
  app.exit(failed ? 1 : 0);
});
