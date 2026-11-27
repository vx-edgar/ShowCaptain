'use strict';
// WATCHOUT Hardware status: opens under the director's own line in the DEVICES monitor when clicked (PC and the real remote page)
//   xvfb-run -a npx electron --no-sandbox test/wo-hw.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const assert = require('assert');
const PORT = 18797, WOP = 13029;
process.env.SC_WO_PORT = String(WOP);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-hw-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25', remote: { on: true, port: PORT, pin: '' },
  devices: { wo: { proto: 'http', directors: [{ id: 'd1', name: 'Director 1', ip: '127.0.0.1', on: true }], nodes: [] } },
  fire: { items: [
    { id: 'dm', kind: 'monitor', label: 'Devices', color: '#8a8a96', x: 0, y: 0, w: 12, h: 8, enabled: true, hidden: false, page: 'p1', all: true, devs: [], every: 5, detail: true, fsz: 'M', mode: 'dev', density: 'cozy' },
    { id: 'tm', kind: 'monitor', label: 'Timelines', color: '#8a8a96', x: 13, y: 0, w: 12, h: 8, enabled: true, hidden: false, page: 'p1', mode: 'wo', woAll: true, woTls: [], fsz: 'M' }
  ] }
}));
process.argv.push('--panel', '--sc-test');
const SHOW = { showName: 'T', show: { timelines: {}, hosts: { director: 'PC-A', asset_manager: 'PC-A' }, nodesCache: { 1: { machineId: 'm1', mac: 'aa:bb', lastKnownAddress: '10.0.0.5' } }, displays: { 0: { address: 'PC-A', colorSpace: 'Rec. 2020' }, 1: { address: '10.0.0.5' } } } };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0]; r.setHeader('Content-Type', 'application/json');
  if (u === '/v0/show') r.end(JSON.stringify(SHOW)); else if (u === '/v0/state') r.end(JSON.stringify({ timelines: [] })); else if (u === '/info') r.end(JSON.stringify({ name: 'PC-A', version: '7.8.6' })); else { r.statusCode = 404; r.end('{}'); }
}).listen(WOP, '127.0.0.1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
require('../main.js');
app.whenReady().then(async () => {
  await sleep(3500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1800, 900);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(1500);
  const pane = (w) => w.webContents.executeJavaScript(`(() => { const m = document.querySelector('.fmon[data-id="dm"]'); const r = m && m.querySelector('.mrow.mx'); const d = r && r.nextElementSibling && r.nextElementSibling.classList.contains('mhw') ? r.nextElementSibling : null;
    return { row: !!r, open: !!d, rows: d ? d.querySelectorAll('.whw').length : 0, txt: d ? d.textContent : '', oldPane: !!document.querySelector('.whwrap'), timelines: !!document.querySelector('.fmon[data-id="tm"] .mhw') }; })()`);
  let p = await pane(win);
  check('PC: the WATCHOUT director line can be opened, and it is closed at first', p.row && !p.open && !p.oldPane, p);
  await run(`(() => { const r = document.querySelector('.fmon[data-id="dm"] .mrow.mx'); r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`); await sleep(400);
  p = await pane(win);
  check('PC: a click opens the hardware right under that line (director, version, computer, displays)', p.open && p.rows >= 4 && /v7\.8\.6/.test(p.txt) && /10\.0\.0\.5/.test(p.txt) && /Display 1/.test(p.txt), p);
  await run(`(() => { const r = document.querySelector('.fmon[data-id="dm"] .mrow.mx'); r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`); await sleep(300);
  check('PC: a second click closes it', !(await pane(win)).open);
  const rw = new BrowserWindow({ show: false, width: 1800, height: 900 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(3500);
  let q = await pane(rw);
  check('remote: same closed line, no separate pane', q.row && !q.open && !q.oldPane, q);
  await rw.webContents.executeJavaScript(`document.querySelector('.fmon[data-id="dm"] .mrow.mx').click()`); await sleep(300);
  q = await pane(rw);
  check('remote: a tap opens the same hardware under the line', q.open && q.rows >= 4 && /v7\.8\.6/.test(q.txt), q);
  srv.close();
  console.log(failed ? '\nFAILED' : '\nall wo-hw checks passed');
  app.exit(failed ? 1 : 0);
});
