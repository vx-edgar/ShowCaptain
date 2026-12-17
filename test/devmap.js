'use strict';
// Device map: the page, the side pane (Status / Settings tabs, same editing handlers as Devices), shrink-to-the-left, and the iPad view
//   xvfb-run -a npx electron --no-sandbox test/devmap.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http');
const PORT = 18795;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: '' },
  devices: {
    wo: { directors: [], nodes: [] }, res: { pcs: [] }, hive: { queens: [] }, mil: { pcs: [{ id: 'm1', name: 'Millumin 1', ip: '127.0.0.1', on: true }] },
    vmix: { port: 8099, pcs: [{ id: 'v1', name: 'vMix Main', ip: '127.0.0.1', on: true }] },
    pj: [{ id: 'p1', name: 'Projector left', ip: '127.0.0.1', port: 4352, password: '', on: true }],
    sw: [{ id: 's1', name: 'Aquilon', ip: '127.0.0.1', model: 'aq', port: 10606, on: true }], lx: [], custom: []
  },
  fire: { items: [] }
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
const get = (p) => new Promise((res) => http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', () => res({ status: 0, body: '' })));
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1700, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  check('no Device map tab in the title bar (it opens from Devices and the View menu)', await run(`!document.querySelector('#viewSw [data-v="devmap"]')`));
  await run(`document.querySelector('#viewMenu [data-cmd="devmap"]').click()`); await sleep(1800);
  check('it floats over the current view (not a mode), with a close button top right', await run(`(() => { const p = document.querySelector('#devMapPage'), cs = getComputedStyle(p), r = p.getBoundingClientRect(), x = p.querySelector('.dmfx').getBoundingClientRect(); const view = document.body.dataset.page; return !p.classList.contains('hidden') && cs.position === 'fixed' && (view === 'main' || view === 'fire') && !document.querySelector(view === 'main' ? '#pageMain' : '#pageFire').classList.contains('hidden') && x.right > r.right - 60 && x.top < r.top + 50; })()`));
  const nOut = await run(`document.querySelectorAll('#dmMain .dml.out').length`);
  check('every device from Devices is on the map (4)', nOut === 4, nOut);
  check('the list has a row per device plus the inputs', (await run(`document.querySelectorAll('#dmMain .dmrow:not(.dmh)').length`)) >= 5);
  check('the centre box carries the timecode', /\d\d:\d\d:\d\d:\d\d/.test(await run(`document.querySelector('#dmMain .dmtc').textContent`)));
  await sleep(2500);
  const st = await run(`[...document.querySelectorAll('#dmMain .dmrow .dmst')].map((e) => e.textContent)`);
  check('checks ran (nothing left on Checking…)', st.length > 0 && !st.some((t) => /Checking/.test(t)), st);
  // select -> pane opens, map and list shrink to the left
  const w0 = await run(`document.querySelector('#dmMain .dmmap').getBoundingClientRect().width`);
  await run(`document.querySelector('#dmMain .dmrow[data-key^="vmix:"]').click()`); await sleep(700);
  const w1 = await run(`document.querySelector('#dmMain .dmmap').getBoundingClientRect().width`);
  check('side pane opens', await run(`document.querySelector('#dmPane').classList.contains('open') && document.querySelector('#dmPane').getBoundingClientRect().width > 300`));
  check('map shrinks to the left (and still fits)', w1 < w0 - 250 && await run(`(() => { const m = document.querySelector('#dmMain'); return m.scrollWidth <= m.clientWidth + 1; })()`), [w0, w1]);
  check('pane shows Status with the three checks', (await run(`document.querySelectorAll('#dmPane .dmchk').length`)) === 3);
  check('selected device is highlighted in map and list', await run(`!!document.querySelector('#dmMain .dml.sel') && !!document.querySelector('#dmMain .dmrow.sel')`));
  // Test connection
  await run(`document.querySelector('#dmPane [data-dm="test"]').click()`); await sleep(3500);
  check('Test connection reports a result', /Test/.test(await run(`document.querySelector('#dmPane').textContent`)));
  // Settings tab: the real Devices rows, same handlers
  await run(`document.querySelector('#dmPane [data-dm="tab"][data-v="settings"]').click()`); await sleep(300);
  check('Settings tab shows name, IP and port fields', await run(`!!document.querySelector('#dmPane .dv-name') && !!document.querySelector('#dmPane .dv-ip')`));
  await run(`(() => { const i = document.querySelector('#dmPane .dv-ip'); i.value = '10.1.2.3'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
  check('typing there changes the real Devices setting', (await run(`__sc.S.devices.vmix.pcs[0].ip`)) === '10.1.2.3');
  check('the map list follows the new address', (await run(`document.querySelector('#dmMain .dmrow.sel .dmip').textContent`)) === '10.1.2.3');
  await run(`(() => { const i = document.querySelector('#dmPane .dv-name'); i.value = 'vMix Stage'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
  check('renaming updates the map', (await run(`document.querySelector('#dmMain .dml.sel span').textContent`)) === 'vMix Stage');
  check('typing did not close or rebuild the pane', await run(`document.querySelector('#dmPane').classList.contains('open') && !!document.querySelector('#dmPane .dv-name')`));
  // model dropdown re-renders (switcher): pane stays
  await run(`document.querySelector('#dmMain .dmrow[data-key^="sw:"]').click()`); await sleep(300);
  await run(`document.querySelector('#dmPane [data-dm="tab"][data-v="settings"]').click()`); await sleep(300);
  check('switcher settings include the type select', await run(`!!document.querySelector('#dmPane select[data-dv="model"]')`));
  await run(`(() => { const s = document.querySelector('#dmPane select[data-dv="model"]'); s.value = 'em'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(400);
  check('changing the type works from the pane', (await run(`__sc.S.devices.sw[0].model`)) === 'em' && await run(`!!document.querySelector('#dmPane select[data-dv="model"]')`));
  // remove
  await run(`document.querySelector('#dmPane [data-dva="del"]').click()`); await sleep(400);
  check('removing the device closes the pane and drops it from the map', !(await run(`document.querySelector('#dmPane').classList.contains('open')`)) && (await run(`document.querySelectorAll('#dmMain .dml.out').length`)) === 3);
  // filter
  await run(`document.querySelector('#dmMain [data-dm="filter"][data-v="problems"]').click()`); await sleep(200);
  check('Problems filter shows only faults', await run(`[...document.querySelectorAll('#dmMain .dmrow:not(.dmh) .dmst')].every((e) => !e.classList.contains('ok'))`));
  await run(`document.querySelector('#devMapPage .dmfx').click()`); await sleep(300);
  check('the close button hides it', await run(`document.querySelector('#devMapPage').classList.contains('hidden') && !__sc.E.devMap`));
  await run(`document.querySelector('#viewMenu [data-cmd="devmap"]').click()`); await sleep(800);
  // leaving the page
  await run(`document.querySelector('#viewSw [data-v="timeline"]').click()`); await sleep(500);
  check('leaving hides the map page', await run(`document.querySelector('#devMapPage').classList.contains('hidden') && !__sc.E.devMap`));
  // the Devices drawer still works with the shared handlers
  await run(`__sc.openDevices()`); await sleep(300);
  await run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind="milpc"] .dv-ip'); i.value = '10.9.9.9'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(200);
  check('Devices drawer editing still works', (await run(`__sc.S.devices.mil.pcs[0].ip`)) === '10.9.9.9');
  // the iPad / browser remote
  const js = await get('/devmap.js'), css = await get('/devmap.css');
  check('remote serves devmap.js and devmap.css', js.status === 200 && /root\.DM/.test(js.body) && css.status === 200 && /\.dmmap/.test(css.body));
  const rw = new BrowserWindow({ show: false, width: 1400, height: 800 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rr = (j) => rw.webContents.executeJavaScript(j);
  check('remote has a Devices button', await rr(`!!document.querySelector('#dmBtn')`));
  await rr(`document.querySelector('#dmBtn').click()`); await sleep(3500);
  check('remote map shows the devices (view only)', (await rr(`document.querySelectorAll('#dmMain .dml').length`)) >= 3 && !(await rr(`!!document.querySelector('#dmPane .dv-ip')`)));
  await rr(`document.querySelector('#dmMain .dmrow:not(.dmh)').click()`); await sleep(500);
  check('remote: tapping a device opens its details', await rr(`document.querySelector('#dmPane').classList.contains('open') && /View only/.test(document.querySelector('#dmPane').textContent)`));
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall device-map checks passed');
  app.exit(failed ? 1 : 0);
});
