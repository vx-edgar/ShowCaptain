'use strict';
// Headless test for Devices ▸ Companion modules inside the real app: a module built on @companion-module/base 1.15 (test/fixtures/companion-mod)
// is added, a connection made, its settings form drawn and edited, its action run as a step, its presets offered, and the saved data kept.
//   xvfb-run -a npx electron --no-sandbox test/companion-app.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
const modDir = path.join(tmp, 'mod'), outFile = path.join(tmp, 'out.txt');
fs.cpSync(path.join(__dirname, 'fixtures', 'companion-mod'), modDir, { recursive: true });
fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(modDir, 'node_modules'), 'junction');
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (!ok && extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows().find((w) => /renderer\/index\.html\?view=panel&test=1/.test(w.webContents.getURL())) || BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const until = async (js, what, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await run(js)) return true; await sleep(100); } check('waited for ' + what, false); return false; };

  await run(`(() => { const D = __sc.S.devices.comp; D.mods.push({ id: 'test-module', name: 'Test module', manufacturer: 'Show Captain tests', version: '1.0.0', dir: ${JSON.stringify(modDir)}, supported: true, why: '' });
    D.conns.push({ id: 'c1', label: 'Fake 1', mod: 'test-module', on: true, config: {}, secrets: {} }); return __sc.compSyncNow(); })()`);
  check('connection starts', await until(`__sc.COMP.st.c1 && __sc.COMP.st.c1.state === 'running' && __sc.COMP.st.c1.fields.length === 2`, 'module running with its fields'));
  check('module asks for its settings (bad_config)', await run(`__sc.COMP.st.c1.status.status`) === 'bad_config');
  check('module defaults saved into the connection', JSON.stringify(await run(`__sc.S.devices.comp.conns[0].config`)) === '{"out":"","label":"one"}');
  check('actions listed', await run(`__sc.COMP.st.c1.actions.map((a) => a.name).join()`) === 'Say');

  // the Devices window: section, card, settings form
  await run(`__sc.openDevices()`);
  await run(`document.querySelector('[data-dvsec="companion"]').click()`);
  check('Devices shows the Companion section', await run(`!!document.querySelector('#devBody .g-companion.dvsel') || !!document.querySelector('#devBody .devgrp.dvsel .ccon')`));
  check('connection card with two settings fields', await run(`document.querySelectorAll('#devBody .ccon [data-cf]').length`) === 2);
  check('module listed', /Test module/.test(await run(`document.querySelector('#devBody .compmods').textContent`)));
  check('status shown', /check the settings/.test(await run(`document.querySelector('#devBody [data-compst="c1"]').textContent`)));

  // type the output file into the form: reaches the module without a restart
  await run(`(() => { const i = document.querySelector('#devBody [data-cf="out"]'); i.value = ${JSON.stringify(outFile)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('status turns OK after the setting is typed', await until(`__sc.COMP.st.c1.status.status === 'ok'`, 'status ok'));
  check('setting kept in the connection', await run(`__sc.S.devices.comp.conns[0].config.out`) === outFile);
  check('status line counts actions and presets', /1 actions · 2 presets/.test(await run(`document.querySelector('#devBody [data-compst="c1"]').textContent`)));
  check('status text follows', /OK/.test(await run(`document.querySelector('#devBody [data-compst="c1"]').textContent`)));

  // a step runs the module's action
  const step = { type: 'companion', on: true, conn: 'c1', act: 'say', opts: { text: 'hello from a button', n: 3 } };
  let r = await run(`__sc.execStep(${JSON.stringify(step)})`);
  check('step runs', r.ok === true, r);
  check('module did the action', fs.existsSync(outFile) && JSON.parse(fs.readFileSync(outFile, 'utf8').trim().split('\n')[0]).text === 'hello from a button');
  r = await run(`__sc.execStep(${JSON.stringify(Object.assign({}, step, { opts: { text: 'fail' } }))})`);
  check('a failing action is reported', r.ok === false && /boom/.test(r.info), r);
  r = await run(`__sc.execStep(${JSON.stringify(Object.assign({}, step, { conn: 'nope' }))})`);
  check('a missing connection is reported', r.ok === false && /Choose a Companion connection/.test(r.info), r);

  // the step editor draws the module's own option fields
  const html = await run(`__sc.stepFieldsHtml(${JSON.stringify(step)}, {})`);
  check('step editor: connection, action and option fields', /data-sf="conn"/.test(html) && /data-sf="act"/.test(html) && /data-so="text"/.test(html) && /data-so="n"/.test(html), html.slice(0, 400));
  check('step keeps its options when cleaned', JSON.stringify(await run(`__sc.cleanStep(${JSON.stringify(step)}).opts`)) === JSON.stringify(step.opts));

  // presets
  const groups = await run(`__sc.compPresetGroups()`);
  check('module preset offered as Insert preset group', groups.length === 1 && groups[0].items.length === 2 && groups[0].group === 'Companion · Fake 1' && groups[0].items[0].name === 'Say hello' && groups[0].items[0].sec === 'Greetings', groups);
  check('preset steps use the connection', JSON.stringify(groups[0].items[0].steps) === JSON.stringify([{ type: 'companion', conn: 'c1', act: 'say', opts: { text: 'hello', n: 2 } }]));

  // saved data survives a round trip
  const again = await run(`JSON.stringify(__sc.cleanDevices(JSON.parse(JSON.stringify(__sc.S.devices))).comp)`);
  check('devices data keeps modules and connections', JSON.parse(again).conns[0].config.out === outFile && JSON.parse(again).mods[0].id === 'test-module');

  // switched off -> module process stopped
  await run(`(() => { __sc.S.devices.comp.conns[0].on = false; return __sc.compSyncNow(); })()`);
  check('connection switched off', await until(`!__sc.COMP.st.c1`, 'state dropped'));
  r = await run(`__sc.execStep(${JSON.stringify(step)})`);
  check('step refuses a switched-off connection', r.ok === false && /switched off/.test(r.info), r);

  check('no console errors', errs.length === 0, errs.slice(0, 5));
  console.log(failed ? 'FAILED' : 'companion app: all checks passed');
  app.exit(failed ? 1 : 0);
});
setTimeout(() => { console.log('TIMEOUT'); app.exit(2); }, 120000);
