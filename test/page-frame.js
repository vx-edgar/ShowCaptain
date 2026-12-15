'use strict';
// Every Surface page has its own screen frame (PC and the iPad / web remote); an older file's single frame is copied to every page.
//   xvfb-run -a npx electron --no-sandbox test/page-frame.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18797;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
const base = (id, page, x, y) => ({ id, kind: 'button', label: id, color: '#3b8eea', x, y, w: 4, h: 2, enabled: true, hidden: false, page, actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  fire: { org: 2, pages: [{ id: 'p1', name: 'One', frame: { ratio: '16:9', x: 52, y: 55.5, w: 16, h: 9 } }, { id: 'p2', name: 'Two' }], frame: { ratio: '4:3', x: 0, y: 0, w: 12, h: 9 },
    items: [base('a', 'p1', 58, 58), base('b', 'p2', 58, 58)] } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const run = (js) => win.webContents.executeJavaScript(js);
  const pages = await run(`__sc.S.fire.pages.map((p) => ({ id: p.id, r: p.frame && p.frame.ratio }))`);
  check('a page keeps its own frame; a page without one gets the file\'s old single frame', pages[0].r === '16:9' && pages[1].r === '4:3', pages);
  await run(`__sc.goPage('p2')`); await sleep(200);
  check('the page being shown decides the frame', await run(`__sc.S.fire.frame.ratio === '4:3'`));
  await run(`__sc.setFrameRatio('off')`); await sleep(200);
  check('turning the frame off on page 2 leaves page 1 alone', await run(`__sc.S.fire.pages[0].frame.ratio === '16:9' && __sc.S.fire.pages[1].frame.ratio === 'off'`));
  await run(`__sc.goPage('p1')`); await sleep(200);
  check('back on page 1 its frame is there', await run(`__sc.S.fire.frame.ratio === '16:9'`));
  check('the frame is saved with its page', await run(`JSON.parse(JSON.stringify(__sc.S.fire)).pages.map((p) => p.frame.ratio).join()`) === '16:9,off');
  // remote: frame follows the remote's page
  await sleep(600);
  const rw = new BrowserWindow({ show: false, width: 1200, height: 700 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3000);
  const ov = () => rw.webContents.executeJavaScript(`document.querySelector('#grid').style.overflow`);
  check('remote page 1: frame on', await ov() === 'hidden');
  await rw.webContents.executeJavaScript(`document.querySelector('#pages [data-pg="p2"]').click()`); await sleep(400);
  check('remote page 2: no frame', await ov() === '');
  console.log(failed ? '\nFAILED' : '\nall page-frame checks passed');
  app.exit(failed ? 1 : 0);
});
