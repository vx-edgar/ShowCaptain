'use strict';
// macOS look: Devices cards (Edit shows the device's own fields; editing still saves), page tools pop-up, knob arc
//   xvfb-run -a npx electron --no-sandbox test/mac-devcards.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.show(); win.setSize(1400, 900);
  await run(`document.querySelector('#editMenu [data-cmd="theme"]').click()`); await sleep(300);
  await run(`(() => { const s = document.querySelector('#themePreset'); s.value = 'p:macOS Dark'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(200);
  // knob arc
  await run(`(() => { __sc.addFireItem('knob'); __sc.S.ui.fireEdit = true; __sc.renderFire(); })()`); await sleep(300);
  check('knob draws a solid arc in the macOS look', await run(`(() => { const a = document.querySelector('.fknob .kn .karc-t'); return !!a && getComputedStyle(a).display !== 'none' && getComputedStyle(document.querySelector('.fknob .kn .koff')).display === 'none'; })()`));
  // page tools pop-up
  check('page tools are hidden behind a button', await run(`(() => { const t = document.querySelector('#firePages .fpg-tools'), b = document.querySelector('#firePages .mac-pgt'); return !!b && getComputedStyle(t).display === 'none'; })()`));
  await run(`document.querySelector('#firePages .mac-pgt').click()`); await sleep(150);
  check('Page tools opens them', await run(`getComputedStyle(document.querySelector('#firePages .fpg-tools')).display !== 'none'`));
  // devices cards
  await run(`(() => { __sc.S.devices.wo.directors.push({ id: 'a', name: 'Main', ip: '10.0.0.5', on: true }); __sc.openDevices(); })()`); await sleep(500);
  check('director shows as a card', await run(`(() => { const c = document.querySelector('#devBody .mdcard[data-mk="wodir:0"]'); return !!c && /Main/.test(c.textContent) && /10\\.0\\.0\\.5/.test(c.textContent); })()`));
  check('its fields are tucked away', await run(`getComputedStyle(document.querySelector('#devBody .devrow[data-kind="wodir"]')).display === 'none'`));
  await run(`document.querySelector('#devBody .mdcard[data-mk="wodir:0"] [data-mdedit]').click()`); await sleep(200);
  check('Edit shows them under "SELECTED"', await run(`(() => { const r = document.querySelector('#devBody .devrow[data-kind="wodir"]'); return getComputedStyle(r).display !== 'none' && /SELECTED/.test(r.dataset.mdsel); })()`));
  await run(`(() => { const i = document.querySelector('#devBody .devrow[data-kind="wodir"] [data-dv="ip"]'); i.value = '10.0.0.9'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(400);
  check('editing still changes the device', await run(`__sc.S.devices.wo.directors[0].ip`) === '10.0.0.9', await run(`__sc.S.devices.wo.directors[0].ip`));
  check('WATCHOUT protocol ticks sit in the director card', await run(`!!document.querySelector('#devBody .devrow.sub[data-kind="wodir"] [data-dvs="wo.wo6"]')`));
  // a switcher / console has two rows of fields but is one device: one card, and its SELECTED panel shows both rows
  await run(`(() => { const D = __sc.S.devices; D.sw.push({ id: 's1', name: 'Switcher 1', ip: '', on: true, model: 'barco', port: 9999 }); D.lx.push({ id: 'l1', name: 'Console 1', ip: '', on: true }); Object.assign(D, __sc.cleanDevices(D)); __sc.openDevices(); })()`); await sleep(500);
  check('one switcher = one card', await run(`document.querySelectorAll('#devBody .mdcard[data-mk^="sw:"]').length`) === 1);
  check('one console = one card', await run(`document.querySelectorAll('#devBody .mdcard[data-mk^="lx:"]').length`) === 1);
  await run(`document.querySelector('#devBody .mdcard[data-mk^="sw:"]').click()`); await sleep(200);
  check('Edit opens both of its rows', await run(`document.querySelectorAll('#devBody .devrow[data-kind="sw"].mdopen').length`) === 2);
  console.log(failed ? 'FAILED' : 'PASS mac-devcards'); app.exit(failed ? 1 : 0);
});
