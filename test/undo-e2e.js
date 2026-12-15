'use strict';
// Headless test: Ctrl+Z / Ctrl+Y across Surface, cue list + markers, Schedule, Devices (and the remote follows):
//   xvfb-run -a npx electron --no-sandbox test/undo-e2e.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const key = async (k, modifiers) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: modifiers || [] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: modifiers || [] }); await sleep(200); };
  const undo = () => key('z', ['control']), redo = () => key('y', ['control']);
  const step = () => run(`__sc.HIST.commit()`);          // like the next click: closes the step
  const n = () => run(`__sc.S.fire.items.length`);
  const status = () => run(`document.getElementById('status').textContent`);
  await run(`document.activeElement && document.activeElement.blur()`);

  check('fresh start: nothing to undo', !(await run(`__sc.HIST.canUndo()`)));
  await undo();
  check('…says so', /Nothing to undo/.test(await status()));

  // ---- Surface: add, move, delete, properties
  await run(`__sc.addFireItem('button')`); await step();
  await run(`__sc.addFireItem('slider')`); await step();
  check('two elements added', (await n()) === 2);
  const id = await run(`__sc.S.fire.items[0].id`);
  await run(`(() => { const it = __sc.fireItem('${id}'); it.x += 3; it.label = 'Moved'; it.color = '#ff0000'; __sc.renderFire(); })()`);
  await run(`__sc.HIST.note()`); await step();     // (in the app every edit calls scheduleSave(), which does this)
  await run(`__sc.deleteFireItem('${id}')`); await step();
  check('one deleted', (await n()) === 1);
  await undo();
  check('Ctrl+Z brings the deleted element back', (await n()) === 2 && (await run(`__sc.fireItem('${id}').label`)) === 'Moved');
  check('status bar names what was undone', /Undone: Surface/.test(await status()), await status());
  await undo();
  check('Ctrl+Z again undoes the move / colour', (await run(`__sc.fireItem('${id}').label`)) !== 'Moved');
  await undo();
  check('Ctrl+Z again removes the slider', (await n()) === 1);
  await redo();
  check('Ctrl+Y brings the slider back', (await n()) === 2);
  await key('z', ['control', 'shift']);
  check('Ctrl+Shift+Z also redoes', (await run(`__sc.fireItem('${id}').label`)) === 'Moved');
  await redo();
  check('redo the delete', (await n()) === 1);
  await undo();
  check('the element list on screen follows', (await run(`document.querySelectorAll('#fireList .frow').length`)) === 2);
  await sleep(400);
  check('the remote / iPad layout follows', (await run(`__sc.remoteLayoutPayload().layout.items.length`)) === 2);

  // ---- live values are not undo steps
  const sl = await run(`__sc.S.fire.items.find((i) => i.kind === 'slider').id`);
  const before = await run(`__sc.HIST.size.undo`);
  await run(`(() => { const it = __sc.fireItem('${sl}'); it.value = it.max; __sc.renderFire(); })()`);
  await run(`__sc.HIST.note()`); await step();
  check('moving a slider is not an undo step', (await run(`__sc.HIST.size.undo`)) === before);
  await run(`__sc.addFireItem('button')`); await step();
  await undo();
  check('undo keeps the slider where it is now', (await run(`(() => { const it = __sc.fireItem('${sl}'); return it.value === it.max; })()`)));

  // ---- quick separate actions stay separate (a click closes the step)
  await run(`__sc.addFireItem('button')`);
  win.webContents.sendInputEvent({ type: 'mouseDown', x: 5, y: 840, button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', x: 5, y: 840, button: 'left', clickCount: 1 }); await sleep(50);
  await run(`__sc.addFireItem('button')`);
  const k0 = await n();
  await undo();
  check('two quick adds with a click between = two undo steps', (await n()) === k0 - 1, [k0, await n()]);
  await undo();

  // ---- cue list and markers (TC Timeline)
  await run(`__sc.setPage('main')`); await sleep(200);
  await run(`document.activeElement && document.activeElement.blur()`);
  const c0 = await run(`__sc.S.cues.length`);
  await run(`__sc.addCue()`); await step();
  check('cue added', (await run(`__sc.S.cues.length`)) === c0 + 1);
  await run(`__sc.addMarker(0, 2)`); await step();
  const mk = await run(`__sc.S.cues[0].markers.length`);
  await run(`__sc.cueAction(0, 'del')`); await step();
  check('cue deleted', (await run(`__sc.S.cues.length`)) === c0);
  await undo();
  check('Ctrl+Z brings the cue back with its marker', (await run(`__sc.S.cues.length`)) === c0 + 1 && (await run(`__sc.S.cues[0].markers.length`)) === mk && mk >= 1);
  check('cue list on screen follows', (await run(`document.querySelectorAll('#cueList tr, #cueBody tr, .cuelist .crow, [data-i]').length`)) > 0);
  await undo();
  check('Ctrl+Z removes the marker', (await run(`__sc.S.cues[0].markers.length`)) === mk - 1);
  await undo();
  check('Ctrl+Z removes the added cue', (await run(`__sc.S.cues.length`)) === c0);
  // frame rate goes with the cue times
  const t0 = await run(`__sc.S.cues[0].start`);
  await run(`(() => { const r = document.getElementById('rate'); r.value = '30'; r.dispatchEvent(new Event('change', { bubbles: true })); })()`); await step();
  await undo();
  check('frame rate change undone, cue times as before', (await run(`__sc.S.rateKey`)) === '25' && (await run(`__sc.S.cues[0].start`)) === t0);

  // ---- typing in a text box keeps the box's own undo
  await run(`(() => { const i = document.createElement('input'); i.id = 'tbox'; document.body.appendChild(i); i.focus(); })()`);
  const u0 = await run(`__sc.HIST.size.undo`);
  await undo();
  check('Ctrl+Z inside a text box does not undo the show', (await run(`__sc.HIST.size.undo`)) === u0);
  await run(`document.getElementById('tbox').remove()`);

  // ---- Schedule
  await run(`__sc.openSchedule()`); await sleep(300);
  await run(`__sc.schedNew(600)`); await step();
  check('schedule time added', (await run(`__sc.S.fire.schedule.items.length`)) === 1);
  await run(`document.activeElement && document.activeElement.blur()`);
  await undo();
  check('Ctrl+Z in the Schedule removes it', (await run(`__sc.S.fire.schedule.items.length`)) === 0);
  await redo();
  check('Ctrl+Y puts it back', (await run(`__sc.S.fire.schedule.items.length`)) === 1);
  await run(`__sc.setPage('fire')`); await sleep(200);

  // ---- Devices
  await run(`(() => { __sc.S.devices.pj.push({ name: 'Proj 1', host: '10.0.0.5', port: 4352, pass: '', on: true }); __sc.devChanged(); })()`); await step();
  await undo();
  check('Ctrl+Z undoes a Devices change', (await run(`__sc.S.devices.pj.length`)) === 0);
  await redo();
  check('Ctrl+Y redoes it', (await run(`__sc.S.devices.pj.length`)) === 1);

  // ---- a dialog open: Ctrl+Z does nothing to the show
  await run(`(() => { const m = document.createElement('div'); m.className = 'modal-back'; m.id = 'fakemodal'; document.body.appendChild(m); })()`);
  const u1 = await run(`__sc.HIST.size.undo`);
  await undo();
  check('with a dialog open Ctrl+Z is ignored', (await run(`__sc.HIST.size.undo`)) === u1);
  await run(`document.getElementById('fakemodal').remove()`);

  await sleep(700);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('undo results are saved', saved.devices.pj.length === 1 && saved.fire.schedule.items.length === 1);
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'UNDO E2E TEST FAILED' : 'UNDO E2E TEST PASSED');
  app.exit(failed ? 1 : 0);
});
