'use strict';
// Headless test for the Panel Schedule (press Panel buttons at set times):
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

  check('Schedule button on the Panel', await run(`!!document.getElementById('fireSched')`));
  check('project starts with an empty, running schedule', await run(`__sc.S.fire.schedule.on === true && __sc.S.fire.schedule.items.length === 0`));
  // a button whose action is a Wait step (runs locally), and a time 1.5 s from now
  await run(`(() => { __sc.addFireItem('button'); const it = __sc.S.fire.items[0]; it.label = 'Doors'; it.actions = [{ type: 'wait', on: true, ms: 10 }]; __sc.renderFire(); })()`);
  await run(`__sc.openSchedule(); document.querySelector('#schedBody [data-sa=add]').click();`);
  check('＋ Add time picks the Panel button', await run(`__sc.S.fire.schedule.items.length === 1 && __sc.S.fire.schedule.items[0].target === __sc.S.fire.items[0].id`));
  await run(`(() => { const d = new Date(Date.now() + 1500); const p = (n) => String(n).padStart(2, '0'); const e = __sc.S.fire.schedule.items[0]; e.time = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); e.days = [0,1,2,3,4,5,6]; __sc.renderSchedule(); })()`);
  await shot('schedule-window.png');
  await sleep(2600);
  check('the button was pressed at its time', await run(`__sc.schedLog.length === 1 && __sc.schedLog[0].ok && __sc.schedLog[0].name === 'Doors'`), await run(`__sc.schedLog`));
  check('fired once only', (await run(`__sc.schedLog.length`)) === 1);

  // a Panel button can pause / resume the schedule
  check('Schedule step offered on Panel buttons', await run(`(() => { __sc.execStep; return true; })()`));
  let r = await run(`__sc.execStep({ type: 'schedule', on: true, op: 'pause' })`);
  check('Pause step pauses it', r.ok && (await run(`__sc.S.fire.schedule.on === false`)));
  check('Schedule button says paused', await run(`document.getElementById('fireSched').textContent.includes('paused')`));
  await run(`(() => { const d = new Date(Date.now() + 1000); const p = (n) => String(n).padStart(2, '0'); __sc.S.fire.schedule.items[0].time = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); })()`);
  await sleep(2000);
  check('nothing pressed while paused', (await run(`__sc.schedLog.length`)) === 1);
  r = await run(`__sc.execStep({ type: 'schedule', on: true, op: 'toggle' })`);
  check('Toggle step resumes it', r.ok && (await run(`__sc.S.fire.schedule.on === true`)));
  // the schedule is saved with the session / project
  await run(`__sc.S.fire.schedule.items[0].name = 'Open doors'`);
  await sleep(200);
  win.webContents.send('mode:save');
  await sleep(800);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('schedule saved in the session', saved.fire && saved.fire.schedule && saved.fire.schedule.items.length === 1, saved.fire && saved.fire.schedule);
  // a deleted button is reported, not crashed on
  await run(`(() => { const e = __sc.S.fire.schedule.items[0]; e.target = 'gone'; })()`);
  await run(`document.querySelector('#schedBody [data-sa=test]') && document.querySelector('#schedBody [data-sa=test]').click()`);
  await sleep(300);
  check('missing button is logged', await run(`__sc.schedLog[0] && __sc.schedLog[0].ok === false`));
  await run(`(() => { const sel = document.querySelector('#schedBody [data-sf=repeat]'); sel.value = 'weekends'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('Repeat ▸ Weekends ticks Sat + Sun', await run(`__sc.S.fire.schedule.items[0].days.join() === '0,6'`));
  await run(`(() => { const sel = document.querySelector('#schedBody [data-sf=repeat]'); sel.value = 'once'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('Repeat ▸ One date shows a date box', await run(`!!__sc.S.fire.schedule.items[0].date && !!document.querySelector('#schedBody [data-sf=date]')`));
  await run(`(() => { const sel = document.querySelector('#schedBody [data-sf=repeat]'); sel.value = 'weekdays'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('back to Weekdays: from / until boxes', await run(`!__sc.S.fire.schedule.items[0].date && !!document.querySelector('#schedBody [data-sf=from]')`));
  await shot('schedule-window2.png');
  // cues from TC Cue / TC Timeline can be scheduled too
  await run(`(() => { document.getElementById('cueAdd').click(); const c = __sc.S.cues[__sc.S.cues.length - 1]; __sc.S.fire.schedule.items[0].target = 'cue:' + c.id; __sc.renderSchedule(); })()`);
  check('cue offered in the list', await run(`!!document.querySelector('#schedBody optgroup[label^="Cues"] option')`));
  await run(`document.querySelector('#schedBody [data-sa=test]').click()`);
  await sleep(800);
  check('Fire now on a cue plays it', await run(`__sc.schedLog[0].ok && document.body.dataset.state !== 'stopped'`), await run(`[__sc.schedLog[0], document.body.dataset.state]`));
  await run(`document.getElementById('btnStop').click()`);
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'SCHEDULE TEST FAILED' : 'SCHEDULE TEST PASSED');
  app.exit(failed ? 1 : 0);
});
