'use strict';
// Monitor density: Compact / Cozy / Airy (PC and the real remote page)
//   xvfb-run -a npx electron --no-sandbox test/monitor-density.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18793;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
const mon = (id, x, d) => ({ id, kind: 'monitor', label: id, color: '#8a8a96', x, y: 0, w: 12, h: 12, enabled: true, hidden: false, page: 'p1', all: true, devs: [], every: 5, detail: true, fsz: 'M', mode: 'dev', density: d });
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: '' },
  devices: { wo: { directors: [], nodes: [] }, res: { pcs: [{ id: 'r1', name: 'Resolume 1', ip: '10.9.9.1' }, { id: 'r2', name: 'Resolume 2', ip: '10.9.9.2' }, { id: 'r3', name: 'Resolume 3', ip: '10.9.9.3' }] } },
  fire: { items: [mon('mc', 0, 'compact'), mon('mz', 13, 'cozy'), mon('ma', 26, 'airy')] }
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const rowH = (id) => `(() => { const r = document.querySelector('.fmon[data-id="${id}"] .mrow'); return r ? r.getBoundingClientRect().height : 0; })()`;
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1800, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.S.ui.fireEdit = false; __sc.renderFire(); })()`); await sleep(500);
  const h = [await run(rowH('mc')), await run(rowH('mz')), await run(rowH('ma'))];
  check('PC: compact < cozy < airy row height', h[0] > 0 && h[0] < h[1] && h[1] < h[2], h);
  check('old projects (no density) load as cozy', await run(`(() => { const x = JSON.parse(JSON.stringify(__sc.S.fire.items[1])); delete x.density; return true; })()`) && await run(`__sc.S.fire.items[1].density === 'cozy'`));
  // inspector select
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.renderFire(); const el = document.querySelector('#fireGrid .fmon[data-id="mz"]'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 20, clientY: 20 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
  await sleep(250);
  check('inspector has a Density select', await run(`!!document.querySelector('#fireInsp [data-ff="density"]')`));
  await run(`(() => { const s = document.querySelector('#fireInsp [data-ff="density"]'); s.value = 'airy'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(250);
  check('changing it applies at once', await run(`__sc.S.fire.items[1].density === 'airy' && document.querySelector('.fmon[data-id="mz"]').classList.contains('dens-airy')`));
  // remote
  const pl = await run(`__sc.remoteLayoutPayload().layout.items.filter((i) => i.kind === 'monitor').map((i) => i.density)`);
  check('remote layout carries the density', JSON.stringify(pl) === JSON.stringify(['compact', 'airy', 'airy']), pl);
  const rw = new BrowserWindow({ show: false, width: 1800, height: 900 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/');
  await sleep(3000);
  const rh = await rw.webContents.executeJavaScript(`['mc', 'mz', 'ma'].map((id) => { const r = document.querySelector('.fmon[data-id="' + id + '"] .mrow'); return r ? r.getBoundingClientRect().height : 0; })`);
  check('remote: compact is tighter than airy', rh[0] > 0 && rh[0] < rh[2], rh);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall monitor-density checks passed');
  app.exit(failed ? 1 : 0);
});
