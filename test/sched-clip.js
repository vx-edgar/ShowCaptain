'use strict';
// Headless test for Schedule copy / cut / paste / duplicate and the right-click menu:
//   xvfb-run -a npx electron --no-sandbox test/sched-clip.js --panel --sc-test
const { app, BrowserWindow, clipboard } = require('electron');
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
  win.setSize(1400, 860); win.focus();
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  const items = () => run(`JSON.parse(JSON.stringify(__sc.S.fire.schedule.items))`);
  const key = async (k, modifiers) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: modifiers || [] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: modifiers || [] }); await sleep(250); };
  const blur = () => run(`document.activeElement && document.activeElement.blur()`);

  await run(`__sc.openSchedule()`); await sleep(300);
  await run(`document.querySelector('#schedPanel [data-sx=col]').click()`);
  const a = await run(`__sc.schedNew(600).id`);
  await run(`(() => { const e = __sc.S.fire.schedule.items[0]; e.name = 'Doors'; e.date = ''; e.days = [1,2,3,4,5]; e.kind = 'cmds'; e.actions = [{ type: 'wait', on: true, ms: 500 }]; __sc.renderSchedule(); })()`);
  await blur();
  await key('c', ['control']);
  const clipTxt = String(await run(`window.native.clipRead()`));
  check('Ctrl+C puts the time on the system clipboard', clipTxt.includes('showcaptain-schedule') && clipTxt.includes('Doors'));
  // paste on another day, at a clicked spot
  await run(`document.querySelector('#schedPanel [data-sx=next]').click()`); await sleep(100);
  await run(`(() => { __sc.E.schedClickMin = 780; __sc.E.schedClickAt = Date.now(); __sc.E.schedClickDay = __sc.SV.day; })()`);
  await blur(); await key('v', ['control']);
  let it = await items();
  check('Ctrl+V pastes a copy at the clicked spot (13:00)', it.length === 2 && it[1].time === '13:00:00', it.map((x) => x.time));
  check('the copy keeps its repeat and commands, named "copy"', it[1].name === 'Doors copy' && it[1].days.join() === '1,2,3,4,5' && it[1].kind === 'cmds' && it[1].actions.length === 1 && it[1].id !== a);
  check('the pasted one is selected', JSON.stringify(await run(`__sc.selIds()`)) === JSON.stringify([it[1].id]));
  await key('z', ['control']);
  check('Ctrl+Z undoes the paste', (await items()).length === 1);
  // one-time time pasted onto the day shown
  await run(`(() => { __sc.SV.day = null; __sc.renderSchedule(); })()`);
  const b = await run(`__sc.schedNew(900).id`);
  await blur(); await key('d', ['control']);
  it = await items();
  check('Ctrl+D duplicates in place, named "copy"', it.length === 3 && it[2].time === '15:00:00' && it[2].name === 'New copy' && it[2].date === it[1].date);
  await run(`(() => { __sc.SV.sels = [__sc.S.fire.schedule.items[1].id, __sc.S.fire.schedule.items[2].id]; __sc.SV.sel = __sc.SV.sels[1]; __sc.renderSchedule(); })()`);
  await blur(); await key('x', ['control']);
  check('Ctrl+X cuts several (no question asked)', (await items()).length === 1 && !(await run(`!!document.querySelector('.modal-back')`)));
  await run(`document.querySelector('#schedPanel [data-sx=next]').click()`); await sleep(100);
  await run(`(() => { __sc.E.schedClickMin = 480; __sc.E.schedClickAt = Date.now(); __sc.E.schedClickDay = __sc.SV.day; })()`);
  await blur(); await key('v', ['control']);
  it = await items();
  const tomorrow = await run(`(() => { const d = new Date(__sc.SV.day); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()`);
  check('pasting several keeps their spacing and lands on the day shown', it.length === 3 && it[1].time === '08:00:00' && it[2].time === '08:00:00' && it[1].date === tomorrow, it.map((x) => [x.time, x.date]));
  // right-click menu
  const r = await run(`(() => { const c = document.getElementById('schedCal').getBoundingClientRect(); return [c.left + 300, c.top + 200]; })()`);
  await run(`(() => { const el = document.elementFromPoint(${r[0]}, ${r[1]}); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${r[0]}, clientY: ${r[1]}, button: 2 })); })()`); await sleep(150);
  check('right-click shows a menu with Copy / Cut / Paste / Duplicate / Delete', await run(`(() => { const m = document.querySelector('.sctx'); return !!m && ['copy','cut','paste','dup','new','del'].every((k) => m.querySelector('[data-ctx=' + k + ']')); })()`));
  await shot('sched-ctx.png');
  const n0 = (await items()).length;
  await run(`document.querySelector('.sctx [data-ctx=paste]').click()`); await sleep(300);
  check('Paste from the menu adds the copies there', (await items()).length === n0 + 2 && !(await run(`!!document.querySelector('.sctx')`)));
  // typing in a box: Ctrl+V stays a normal paste
  await run(`document.querySelector('#schedSide [data-se=time]') && document.querySelector('#schedSide input[type=number]').focus()`);
  const n1 = (await items()).length; await key('v', ['control']);
  check('Ctrl+V while typing in a box does not paste times', (await items()).length === n1);
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'SCHED CLIP TEST FAILED' : 'SCHED CLIP TEST PASSED');
  app.exit(failed ? 1 : 0);
});
