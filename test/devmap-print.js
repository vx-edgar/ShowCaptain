'use strict';
// Device map Print / Save PDF (1.7.21): landscape IP patch sheet + map diagram, notes per device, time stamp
//   xvfb-run -a npx electron --no-sandbox test/devmap-print.js --panel --sc-test      (SHOTS=dir saves pictures)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
process.env.SC_PRINT_OUT = path.join(tmp, 'out.pdf');
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  devices: {
    wo: { directors: [{ id: 'd1', name: 'Main', ip: '127.0.0.1', on: true }], nodes: [{ id: 'n1', name: 'Node 1', ip: '127.0.0.2', on: true }] }, res: { pcs: [] }, hive: { queens: [] }, mil: { pcs: [] },
    vmix: { port: 8099, pcs: [{ id: 'v1', name: 'vMix Main', ip: '127.0.0.1', on: true }] },
    pj: [{ id: 'p1', name: 'Projector left', ip: '127.0.0.1', port: 4352, password: '', on: true }],
    sw: [{ id: 's1', name: 'Aquilon', ip: '127.0.0.1', model: 'aq', port: 10606, on: true }], lx: [], custom: []
  },
  fire: { items: [] }
}));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 300) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1500, 900);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`document.querySelector('#viewMenu [data-cmd="devmap"]').click()`); await sleep(1500);
  check('Print and Save PDF buttons next to the close button', await run(`!!document.querySelector('#devMapPage .dmfhead [data-dm="print"]') && !!document.querySelector('#devMapPage .dmfhead [data-dm="pdf"]')`));
  // a note typed in the side pane is kept on the device and survives the pane repainting
  await run(`document.querySelector('#dmMain [data-dm="sel"][data-key="wodir:d1"]').click()`); await sleep(400);
  check('the Status pane has a Notes box', await run(`!!document.querySelector('#dmPane [data-dm="note"]')`));
  await run(`(() => { const i = document.querySelector('#dmPane [data-dm="note"]'); i.focus(); i.value = 'LED wall left'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('the note is saved on the device', (await run(`__sc.S.devices.wo.directors[0].note`)) === 'LED wall left');
  await sleep(2500);
  check('typing is not lost when the status repaints', await run(`(() => { const i = document.querySelector('#dmPane [data-dm="note"]'); return i && i.value === 'LED wall left' && document.activeElement === i; })()`));
  check('notes survive cleaning (saved in the project)', (await run(`__sc.cleanDevices(__sc.S.devices).wo.directors[0].note`)) === 'LED wall left');
  const d = await run(`__sc.dmPrintData(true)`);
  const names = d.data.groups.map((g) => g[0]);
  check('groups: inputs first, then the Devices sections', names.join('|') === 'Timecode and control in|Media servers|Video switchers|Projectors', names);
  const main = d.data.groups[1][1].find((x) => x.n === 'Main');
  check('a director row: type, protocol, address, port, note', main && main.t === 'WATCHOUT director' && /WATCHOUT/.test(main.sub) && main.ip === '127.0.0.1' && /^30(40|19)$/.test(main.p) && main.note === 'LED wall left', main);
  check('time stamp says Exported for a PDF, with the time zone', /^Exported .+\(UTC[+−]\d/.test(d.stamp), d.stamp);
  check('show details: file, saved, timecode, remote, content', d.data.show.details.map((x) => x[0]).join() === 'Show file,Saved,Timecode,Remote,Content');
  check('print says Printed', /^Printed /.test((await run(`__sc.dmPrintData(false)`)).stamp));
  const html = await run(`SCDevPrint.html(__sc.dmPrintData ? ${JSON.stringify(d.data)} : null)`);
  check('the page is landscape A4, map on its own page', /size: A4 landscape/.test(html) && /class="diagram"/.test(html) && /break-before: page/.test(html));
  check('every device and the note are on the sheet', ['Main', 'Node 1', 'vMix Main', 'Projector left', 'Aquilon', 'LED wall left', 'IP patch sheet', 'Device map diagram'].every((t) => html.includes(t)));
  // Save PDF: makes a real PDF file (the Save dialog is skipped in tests)
  await run(`document.querySelector('#devMapPage [data-dm="pdf"]').click()`);
  for (let i = 0; i < 40 && !fs.existsSync(process.env.SC_PRINT_OUT); i++) await sleep(250);
  await sleep(300);
  const pdf = fs.existsSync(process.env.SC_PRINT_OUT) ? fs.readFileSync(process.env.SC_PRINT_OUT) : Buffer.alloc(0);
  check('Save PDF writes a PDF', pdf.slice(0, 5).toString() === '%PDF-' && pdf.length > 5000, pdf.length);
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  check('two pages (sheet + map)', pages === 2, pages);
  check('status line says where it was saved', /Saved .*out\.pdf/.test(await run(`document.querySelector('#statusText') ? document.querySelector('#statusText').textContent : document.querySelector('.statusbar').textContent`)));
  if (process.env.SHOTS) {
    const pw = new BrowserWindow({ show: false, width: 1123, height: 794 });
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html.replace('<body>', '<body style="width:1080px;padding:20px">')));
    await sleep(400);
    fs.writeFileSync(path.join(process.env.SHOTS, 'devmap-print.png'), (await pw.webContents.capturePage()).toPNG());
    fs.copyFileSync(process.env.SC_PRINT_OUT, path.join(process.env.SHOTS, 'devmap-print.pdf'));
  }
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'devmap print test: FAILED' : 'devmap print test: all ok'); app.exit(failed ? 1 : 0);
});
