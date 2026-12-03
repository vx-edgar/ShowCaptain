'use strict';
// Crash-safe saving in the real app: damaged session comes back from the last good copy, saving keeps
// "<name> (backup).edg", AutoSave_<name>.edg while there are unsaved changes, removed after saving; errors go to the log.
//   xvfb-run -a npx electron --no-sandbox test/safe-save.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-safe-'));
app.setPath('userData', tmp);
app.setPath('documents', tmp);
// the session file was cut off half-way (crash during an older version's save); the last good copy is there
const good = { rateKey: '25', fire: { items: [{ id: 'keep1', kind: 'button', label: 'Survivor', color: '#3b8eea', x: 54, y: 56, w: 2, h: 2, mode: 'momentary', actions: [] }] } };
fs.writeFileSync(path.join(tmp, 'settings.json.bak'), JSON.stringify(good));
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify(good).slice(0, 40));
process.env.SC_AUTOSAVE_MS = '1200';
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  const run = (js) => win.webContents.executeJavaScript(js);
  check('damaged session: the Surface comes back from the last good copy', await run(`__sc.S.fire.items.some((i) => i.label === 'Survivor')`));
  check('…and the good copy was not replaced by the damaged file', JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json.bak'), 'utf8')).fire.items[0].label === 'Survivor');
  check('…and it is written in the log', /settings: The saved session was damaged/.test(fs.readFileSync(path.join(tmp, 'logs', 'show-captain.log'), 'utf8')));
  await sleep(800);
  check('the session file is whole again after the next save', (() => { try { JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8')); return true; } catch (_) { return false; } })());

  // save a project twice: the first version is kept as "(backup)"
  const proj = path.join(tmp, 'Gala.edg');
  await run(`window.native.projectSave({ path: ${JSON.stringify(proj)}, name: 'Gala', json: '{"v":1}' })`);
  await run(`window.native.projectSave({ path: ${JSON.stringify(proj)}, name: 'Gala', json: '{"v":2}' })`);
  check('saved project has the new content', fs.readFileSync(proj, 'utf8') === '{"v":2}');
  check('the version it replaced is "Gala (backup).edg"', fs.readFileSync(path.join(tmp, 'Gala (backup).edg'), 'utf8') === '{"v":1}');
  check('no temporary files next to it', !fs.readdirSync(tmp).some((n) => n.includes('.saving-')), fs.readdirSync(tmp));

  // unsaved changes: AutoSave_Gala.edg appears after the AutoSave time, with the project (not the app settings) in it
  await run(`(() => { __sc.S.project = { name: 'Gala', path: ${JSON.stringify(proj)}, dirty: false }; __sc.addFireItem('button'); __sc.S.fire.items[__sc.S.fire.items.length - 1].label = 'New one'; __sc.renderFire(); })()`);
  check('an edit marks the project unsaved', await run(`__sc.S.project.dirty === true`));
  const auto = path.join(tmp, 'AutoSave_Gala.edg');
  let ok = false; for (let i = 0; i < 40 && !ok; i++) { await sleep(150); ok = fs.existsSync(auto); }
  check('AutoSave_Gala.edg is written next to the project', ok);
  let a = null; try { a = JSON.parse(fs.readFileSync(auto, 'utf8')); } catch (_) { /* */ }
  check('…it holds the unsaved Surface', a && a.fire && a.fire.items.some((i) => i.label === 'New one'));
  check('…and no app-only settings (window layout, remote, themes)', a && !('ui' in a) && !('remote' in a) && !('themes' in a), a && Object.keys(a));
  check('…and it opens like a project', !!(await run(`window.native.projectOpen(${JSON.stringify(auto)}).then((r) => r && r.json && JSON.parse(r.json).fire ? true : false)`)));
  await run(`window.native.projectSave({ path: ${JSON.stringify(proj)}, name: 'Gala', json: '{"v":3}' })`);
  check('saving removes the AutoSave file', !fs.existsSync(auto));

  // a session save that cannot be written is reported instead of being silently dropped
  const stp = path.join(tmp, 'settings.json');
  fs.rmSync(stp, { force: true }); fs.mkdirSync(stp);                        // a folder where the file should be: every write fails
  await run(`(() => { __sc.addFireItem('button'); })()`); await sleep(900);
  const status = await run(`(document.getElementById('status') || document.querySelector('.status') || {}).textContent || ''`);
  const log = fs.readFileSync(path.join(tmp, 'logs', 'show-captain.log'), 'utf8');
  check('a failed session save is written in the log', /save: Could not save the session/.test(log));
  check('…and shown in the status bar', /Could not save the session/.test(status), status);
  fs.rmSync(stp, { recursive: true, force: true });
  console.log(failed ? '\nFAILED' : '\nall safe-save checks passed');
  app.exit(failed ? 1 : 0);
});
