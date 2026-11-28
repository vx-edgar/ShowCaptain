'use strict';
// Headless test for the Surface Schedule (press Surface buttons at set times):
//   xvfb-run -a npx electron --no-sandbox test/schedule.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const SC = require('../renderer/schedule.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

// ---- timing maths (no window needed)
const at = (y, mo, d, h, mi, s) => new Date(y, mo - 1, d, h, mi, s || 0).getTime();
const wed = at(2026, 11, 25, 18, 0);              // a Wednesday
const e1 = SC.cleanEntry({ id: 'a', time: '18:30', days: [3], target: 'b1' });
check('time is kept as HH:MM:SS', e1.time === '18:30:00');
check('next due: same day 18:30', SC.nextDue(e1, wed) === at(2026, 11, 25, 18, 30));
check('next due after it passed: next Wednesday', SC.nextDue(e1, at(2026, 11, 25, 18, 31)) === at(2026, 12, 2, 18, 30));
check('weekday filter', SC.dueTimes(SC.cleanEntry({ time: '09:00', days: [1, 2, 3, 4, 5] }), at(2026, 11, 28, 0, 0), at(2026, 11, 30, 23, 0)).length === 1);   // Sat–Mon: only Monday
check('one date only', SC.nextDue(SC.cleanEntry({ time: '20:00', date: '2026-12-31' }), wed) === at(2026, 12, 31, 20, 0));
check('a date that passed is never due', SC.nextDue(SC.cleanEntry({ time: '20:00', date: '2026-01-01' }), wed) === null);
const sch = SC.clean({ items: [e1] });
check('fires when the check crosses the time', SC.check(sch, at(2026, 11, 25, 18, 29, 59.5), at(2026, 11, 25, 18, 30, 0.2)).fire.length === 1);
check('no fire between checks without the time', SC.check(sch, at(2026, 11, 25, 18, 30, 1), at(2026, 11, 25, 18, 30, 2)).fire.length === 0);
check('just started: nothing fires (late 0)', SC.check(sch, null, at(2026, 11, 25, 18, 30, 1)).fire.length === 0);
const late = SC.clean({ items: [Object.assign({}, e1, { late: 10 })] });
check('just started within the late time: fires', SC.check(late, null, at(2026, 11, 25, 18, 35)).fire.length === 1);
check('PC slept past the late time: missed, not fired', (() => { const r = SC.check(late, at(2026, 11, 25, 18, 0), at(2026, 11, 25, 19, 0)); return r.fire.length === 0 && r.missed.length === 1; })());
check('paused schedule never fires', SC.check(SC.clean({ on: false, items: [e1] }), at(2026, 11, 25, 18, 29), at(2026, 11, 25, 18, 31)).fire.length === 0);
const rng = SC.cleanEntry({ time: '09:00', days: [0,1,2,3,4,5,6], from: '2026-12-01', until: '2026-12-03' });
check('from / until: only those days', SC.dueTimes(rng, at(2026, 11, 25, 0, 0), at(2026, 12, 10, 0, 0)).length === 3);
check('from in the future: next due is the first day', SC.nextDue(rng, wed) === at(2026, 12, 1, 9, 0));
check('after until: never due', SC.nextDue(rng, at(2026, 12, 4, 0, 0)) === null);
check('repeat names', SC.repeatOf(SC.cleanEntry({ days: [1,2,3,4,5] })) === 'weekdays' && SC.repeatOf(SC.cleanEntry({ days: [0,6] })) === 'weekends' && SC.repeatOf(SC.cleanEntry({ date: '2026-12-31' })) === 'once' && SC.repeatOf(SC.cleanEntry({ days: [2] })) === 'days');
check('describe', SC.describe(SC.cleanEntry({ time: '07:15', days: [1, 2, 3, 4, 5] })) === 'weekdays at 07:15', SC.describe(SC.cleanEntry({ time: '07:15', days: [1, 2, 3, 4, 5] })));

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };

  const sel = (q) => `document.querySelector('#schedPanel ${q}')`;
  const setv = (q, v) => run(`(() => { const el = ${sel(q)}; el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const click = (q) => run(`${sel(q)}.click()`);
  check('Schedule tab has a status dot (green = running)', await run(`!!document.querySelector('#viewSw [data-v="schedule"] .sdot.on')`));
  check('the old Schedule button is gone', await run(`!document.getElementById('fireSched')`));
  check('project starts with an empty, running schedule', await run(`__sc.S.fire.schedule.on === true && __sc.S.fire.schedule.items.length === 0`));
  await run(`(() => { __sc.addFireItem('button'); const it = __sc.S.fire.items[0]; it.label = 'Doors'; it.actions = [{ type: 'wait', on: true, ms: 10 }]; __sc.renderFire(); })()`);
  await run(`__sc.openSchedule()`);
  check('Day view opens in Column view', await run(`!!${sel('.scald.col')}`));
  // double-click the calendar: a new one-time entry at that spot
  const pt = await run(`(() => { const r = ${sel('.scald')}.getBoundingClientRect(); const cal = ${sel('#schedCal')}; cal.scrollTop = 0; const px = 26 / 15; return [r.left + 300, ${sel('.scald')}.getBoundingClientRect().top + 600 * px + 3]; })()`);
  await run(`(() => { const el = document.elementFromPoint(${pt[0]}, ${pt[1]}) || ${sel('.scald')}; el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${pt[0]}, clientY: ${pt[1]} })); })()`);
  check('double-click makes a time there (10:00, one time, named New, nothing chosen)', await run(`(() => { const e = __sc.S.fire.schedule.items[0]; return !!e && e.time === '10:00:00' && !!e.date && e.name === 'New' && e.target === ''; })()`), await run(`__sc.S.fire.schedule.items[0]`));
  check('block drawn, one-time look', await run(`!!${sel('.sblk.once')}`));
  check('editor open for it', await run(`!!${sel('[data-se=time]')}`));
  // set it 1.5 s from now: it runs
  await setv('[data-se=target]', await run(`__sc.S.fire.items[0].id`));
  check('choose the button', await run(`__sc.S.fire.schedule.items[0].target === __sc.S.fire.items[0].id`));
  await run(`__sc.S.fire.schedule.items[0].name = ''`);
  await run(`(() => { const d = new Date(Date.now() + 1500); const p = (n) => String(n).padStart(2, '0'); const e = __sc.S.fire.schedule.items[0]; e.time = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); e.date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); __sc.renderSchedule(); })()`);
  await sleep(2600);
  check('the button was pressed at its time', await run(`__sc.schedLog.length === 1 && __sc.schedLog[0].ok && __sc.schedLog[0].name === 'Doors'`), await run(`__sc.schedLog`));
  // repeat: weekly on chosen days, ends never / on a date; repeated look
  await setv('[data-se=repeat]', 'days');
  check('Weekly on chosen days: day chips + Starts / Ends', await run(`!__sc.S.fire.schedule.items[0].date && !!${sel('.sdays .sday')} && !!${sel('[data-se=ends]')}`));
  check('repeated look (↻ striped)', await run(`!!${sel('.sblk.rep')}`));
  await setv('[data-se=ends]', 'on');
  check('Ends on a date sets an end date', await run(`!!__sc.S.fire.schedule.items[0].until && !!${sel('[data-se=until]')}`));
  await setv('[data-se=ends]', 'never');
  check('Ends never clears it', await run(`__sc.S.fire.schedule.items[0].until === ''`));
  await setv('[data-se=repeat]', 'weekends');
  check('Weekends ticks Sat + Sun', await run(`__sc.S.fire.schedule.items[0].days.join() === '0,6'`));
  await setv('[data-se=repeat]', 'daily');
  // own commands
  await setv('[data-se=what]', 'cmds');
  check('Own commands: steps editor shown', await run(`!!${sel('[data-role=addType]')}`));
  await run(`(() => { const s = ${sel('[data-role=addType]')}; s.value = 'wait'; ${sel('[data-ma=addstep]')}.click(); })()`);
  check('a command step was added', await run(`__sc.S.fire.schedule.items[0].actions.length === 1 && __sc.S.fire.schedule.items[0].actions[0].type === 'wait'`), await run(`__sc.S.fire.schedule.items[0].actions`));
  await click('[data-sx=test]');
  await sleep(1600);
  check('Fire now runs its own commands', await run(`__sc.schedLog[0].ok && __sc.schedLog[0].info === 'commands sent'`), await run(`__sc.schedLog[0]`));
  // drag a block to move its time
  await run(`(() => { const e = __sc.S.fire.schedule.items[0]; e.time = '12:00:00'; __sc.renderSchedule(); ${sel('#schedCal')}.scrollTop = 12 * 60 * 26 / 15 - 100; })()`);
  const b = await run(`(() => { const r = ${sel('.sblk')}.getBoundingClientRect(); return [r.left + 20, r.top + 8]; })()`);
  const ev = (type, x, y) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  ev('mouseDown', b[0], b[1]); for (let k = 1; k <= 6; k++) { ev('mouseMove', b[0], b[1] + 26 * 2 * k / 6); await sleep(30); } ev('mouseUp', b[0], b[1] + 52); await sleep(300);
  check('drag down two steps: 12:30', await run(`__sc.S.fire.schedule.items[0].time === '12:30:00'`), await run(`__sc.S.fire.schedule.items[0].time`));
  const top0 = await run(`${sel('#schedCal')}.scrollTop`);
  const b2 = await run(`(() => { const r = ${sel('.sblk')}.getBoundingClientRect(); return [r.left + 20, r.top + 8]; })()`);
  ev('mouseDown', b2[0], b2[1]); ev('mouseUp', b2[0], b2[1]); await sleep(300);
  check('clicking a block keeps the view where it was (no jump to 00:00)', top0 > 500 && (await run(`${sel('#schedCal')}.scrollTop`)) === top0, [top0, await run(`${sel('#schedCal')}.scrollTop`)]);
  await shot('day-column.png');
  // Row view, resolution
  await click('[data-sx=row]');
  check('Row view: one row per action', await run(`!!${sel('.scald.row')} && document.querySelectorAll('#schedPanel .srow-n').length === 1`));
  await setv('[data-sx=res]', '60');
  check('resolution 1 hour saved', await run(`__sc.S.ui.schedRes === 60`));
  const rpt = await run(`(() => { ${sel('.srow-scroll')}.scrollLeft = 14 * 56 - 50; const r = ${sel('.srow-in')}.getBoundingClientRect(); return [r.left + 15 * 56 + 5, r.top + 30 + 20]; })()`);
  await run(`(() => { const el = document.elementFromPoint(${rpt[0]}, ${rpt[1]}); el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${rpt[0]}, clientY: ${rpt[1]} })); })()`);
  check('double-click in Row view makes a time (15:00)', await run(`__sc.S.fire.schedule.items.length === 2 && __sc.S.fire.schedule.items[1].time === '15:00:00'`), await run(`__sc.S.fire.schedule.items.map((e) => e.time)`));
  await shot('day-row.png');
  await click('[data-sx=col]'); await setv('[data-sx=res]', '15');
  await click('[data-sx=zin]');
  check('+ button zooms in (15 → 5 min)', await run(`__sc.S.ui.schedRes === 5`));
  await click('[data-sx=zout]');
  check('− button zooms out (5 → 15 min)', await run(`__sc.S.ui.schedRes === 15`));
  await run(`${sel('#schedCal')}.focus && document.activeElement.blur()`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'numsub' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'numsub' }); await sleep(150);
  check('numpad − zooms out (15 → 30)', await run(`__sc.S.ui.schedRes === 30`), await run(`__sc.S.ui.schedRes`));
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '=', modifiers: ['control'] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: '=', modifiers: ['control'] }); await sleep(150);
  check('Ctrl + zooms in (30 → 15)', await run(`__sc.S.ui.schedRes === 15`), await run(`__sc.S.ui.schedRes`));
  check('page itself not zoomed', win.webContents.getZoomFactor() === 1);
  await run(`(() => { __sc.SV.sel = __sc.S.fire.schedule.items[0].id; __sc.S.fire.schedule.items[0].time = '12:30:00'; __sc.renderSchedule(); document.activeElement && document.activeElement.blur(); })()`);
  const key = async (k) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); await sleep(120); };
  await key('Down');
  check('↓ moves the selected time one step (15 min) later', await run(`__sc.S.fire.schedule.items[0].time === '12:45:00'`), await run(`__sc.S.fire.schedule.items[0].time`));
  await key('Left');
  check('← moves it one step earlier', await run(`__sc.S.fire.schedule.items[0].time === '12:30:00'`));
  await setv('[data-sx=res]', '1');
  await key('Right');
  check('1 min step: → adds one minute', await run(`__sc.S.ui.schedRes === 1 && __sc.S.fire.schedule.items[0].time === '12:31:00'`), await run(`__sc.S.fire.schedule.items[0].time`));
  await setv('[data-sx=res]', '15');
  // Ctrl+8 / numpad * jump to now
  const isToday = () => run(`(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return __sc.SV.day === d.getTime(); })()`);
  const nowSeen = () => run(`(() => { const c = document.getElementById('schedCal'), n = c && c.querySelector('.snow'); if (!n) return false; const a = c.getBoundingClientRect(), b = n.getBoundingClientRect(); return b.top >= a.top && b.bottom <= a.bottom && b.left >= a.left && b.right <= a.right + 1; })()`);
  await click('[data-sx=next]'); await run(`document.getElementById('schedCal').scrollTop = 0; document.activeElement && document.activeElement.blur()`);
  await key('nummult');
  check('numpad * goes back to today with the now line in view (Column)', (await isToday()) && (await nowSeen()));
  await click('[data-sx=row]'); await click('[data-sx=next]');
  await run(`(() => { const s = document.querySelector('#schedCal .srow-scroll'); if (s) s.scrollLeft = 0; document.activeElement && document.activeElement.blur(); })()`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '8', modifiers: ['control'] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: '8', modifiers: ['control'] }); await sleep(150);
  check('Ctrl+8 goes back to today with the now line in view (Row)', (await isToday()) && (await nowSeen()), await nowSeen());
  await run(`document.querySelector('#schedPanel [data-sx=day]').focus()`); await click('[data-sx=next]');
  await run(`document.querySelector('.sdate').focus()`); await key('nummult');
  check('numpad * while typing in a box does nothing', !(await isToday()));
  await click('[data-sx=today]'); await click('[data-sx=col]');
  // pause / resume
  let r = await run(`__sc.execStep({ type: 'schedule', on: true, op: 'pause' })`);
  check('Pause step pauses it', r.ok && (await run(`__sc.S.fire.schedule.on === false && !${sel('[data-sh=on]')}.checked`)));
  r = await run(`__sc.execStep({ type: 'schedule', on: true, op: 'toggle' })`);
  check('Toggle step resumes it', r.ok && (await run(`__sc.S.fire.schedule.on === true`)));
  // cues
  await run(`(() => { document.getElementById('cueAdd').click(); __sc.SV.sel = __sc.S.fire.schedule.items[1].id; __sc.renderSchedule(); })()`);
  await setv('[data-se=what]', 'cue');
  await setv('[data-se=target]', await run(`'cue:' + __sc.S.cues[0].id`));
  check('cue chosen', await run(`__sc.S.fire.schedule.items[1].target === 'cue:' + __sc.S.cues[0].id`));
  await click('[data-sx=test]');
  await sleep(800);
  check('Fire now on a cue plays it', await run(`__sc.schedLog[0].ok && document.body.dataset.state !== 'stopped'`), await run(`[__sc.schedLog[0], document.body.dataset.state]`));
  await run(`document.getElementById('btnStop').click()`);
  // saved (own commands survive the clean-up)
  win.webContents.send('mode:save');
  await sleep(800);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('schedule saved with its own commands', saved.fire.schedule.items.length === 2 && saved.fire.schedule.items[0].kind === 'cmds' && saved.fire.schedule.items[0].actions.length === 1, saved.fire.schedule);
  await click('[data-sx=del]');
  check('Delete removes the selected time', await run(`__sc.S.fire.schedule.items.length === 1`));
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'SCHEDULE TEST FAILED' : 'SCHEDULE TEST PASSED');
  app.exit(failed ? 1 : 0);
});
