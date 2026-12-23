'use strict';
// Headless test for the Schedule Week / Month / Year views:
//   xvfb-run -a npx electron --no-sandbox test/sched-views.js --panel --sc-test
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
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(250); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  const click = (q) => run(`document.querySelector('#schedPanel ${q}').click()`);
  const items = () => run(`JSON.parse(JSON.stringify(__sc.S.fire.schedule.items))`);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const plus = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };

  await run(`__sc.openSchedule()`); await sleep(300);
  await run(`(() => { const S = __sc.S, C = __sc.SCSched;
    S.fire.schedule.items = [
      C.newEntry({ name: 'Projectors on', time: '08:30', days: [1,2,3,4,5], kind: 'cmds', actions: [] }),
      C.newEntry({ name: 'Lobby loop', time: '09:00', days: [1,2,3,4,5] }),
      C.newEntry({ name: 'All off', time: '21:30', days: [0,1,2,3,4,5,6], kind: 'cmds' }),
      C.newEntry({ name: 'Show', time: '19:30', date: '${ymd(today)}' }),
      C.newEntry({ name: 'Rehearsal', time: '14:00', date: '${ymd(plus(1))}' })];
    __sc.renderSchedule(); })()`);

  // Week
  await run(`document.querySelector('#schedPanel [data-sx=span][data-v=week]').click()`); await sleep(200);
  check('Week view: 7 day columns', await run(`document.querySelectorAll('#schedCal .swk-col').length === 7`));
  check('Week view: "All off" shows on every day', await run(`[...document.querySelectorAll('#schedCal .sblk')].filter((b) => /All off/.test(b.textContent)).length === 7`));
  check('Week view: title is the week range, no Column / Row switch', await run(`/–/.test(document.querySelector('#schedPanel .sdaytxt').textContent) && !document.querySelector('#schedPanel [data-sx=row]')`));
  await shot('view-week.png');
  const w0 = await run(`document.querySelector('#schedCal .swk-col').dataset.day`);
  await click('[data-sx=next]');
  check('▶ moves one week', Number(await run(`document.querySelector('#schedCal .swk-col').dataset.day`)) - Number(w0) > 6 * 86400000 - 7200000);
  await click('[data-sx=today]');
  // double-click a column = new time on that day
  const colR = await run(`(() => { const c = document.querySelectorAll('#schedCal .swk-col')[2]; c.scrollIntoView({ block: 'nearest' }); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, Math.min(r.bottom, innerHeight) - 120, c.dataset.day]; })()`);
  await run(`(() => { const el = document.querySelectorAll('#schedCal .swk-col')[2]; el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${colR[0]}, clientY: ${colR[1]} })); })()`); await sleep(400);
  let it = await items();
  check('Week view: double-click a day adds a time on that day', it.length === 6 && it[5].date === ymd(new Date(Number(colR[2]))), [it.length, it[5] && it[5].date]);
  // drag the new one-time time to the next column
  const br = await run(`(() => { const b = document.querySelector('#schedCal .sblk.sel'); const r = b.getBoundingClientRect(); const n = document.querySelectorAll('#schedCal .swk-col')[3].getBoundingClientRect(); return [r.left + 10, r.top + r.height / 2, n.left + n.width / 2]; })()`);
  const ev = (type, x, y) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  ev('mouseDown', br[0], br[1]); await sleep(50); ev('mouseMove', br[0] + 30, br[1] + 2); await sleep(50); ev('mouseMove', br[2], br[1] + 3); await sleep(50); ev('mouseUp', br[2], br[1] + 3); await sleep(200);
  it = await items();
  const d3 = ymd(new Date(Number(await run(`document.querySelectorAll('#schedCal .swk-col')[3].dataset.day`))));
  check('Week view: drag a one-time time to another day moves it there', it[5].date === d3, [it[5].date, d3]);

  // Month
  await run(`document.querySelector('#schedPanel [data-sx=span][data-v=month]').click()`); await sleep(200);
  check('Month view: a grid of whole weeks', await run(`(() => { const n = document.querySelectorAll('#schedCal .smo-c').length; return n % 7 === 0 && n >= 28; })()`));
  check('Month view: busy days say "+N more"', await run(`!!document.querySelector('#schedCal .smo-more')`));
  check('Month view: today is marked', await run(`!!document.querySelector('#schedCal .smo-c.today')`));
  await shot('view-month.png');
  await run(`document.querySelector('#schedCal .smo-c.today').click()`); await sleep(100);
  check('Month view: clicking a day lists its times on the right', await run(`/Show/.test(document.getElementById('schedSide').textContent)`));
  await run(`document.querySelector('#schedCal .smo-c.today .sblk').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`); await sleep(100);
  check('Month view: clicking a time selects it for editing', await run(`__sc.selIds().length === 1 && !!document.querySelector('#schedSide [data-se=time]')`));
  await run(`document.activeElement && document.activeElement.blur()`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'c', modifiers: ['control'] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'c', modifiers: ['control'] }); await sleep(200);
  check('Month view: Ctrl+C works here too', /showcaptain-schedule/.test(String(await run(`window.native.clipRead()`))));
  const mm = await run(`document.querySelector('#schedPanel .sdaytxt').textContent`);
  await click('[data-sx=next]');
  check('▶ moves one month', (await run(`document.querySelector('#schedPanel .sdaytxt').textContent`)) !== mm);
  await click('[data-sx=today]');

  // Year
  await run(`document.querySelector('#schedPanel [data-sx=span][data-v=year]').click()`); await sleep(300);
  check('Year view: 12 months', await run(`document.querySelectorAll('#schedCal .syr-m').length === 12`));
  check('Year view: days with times are shaded', await run(`document.querySelectorAll('#schedCal .syr-d.l1, #schedCal .syr-d.l2, #schedCal .syr-d.l3').length > 200`));
  check('Year view: today is ringed', await run(`!!document.querySelector('#schedCal .syr-d.today')`));
  await shot('view-year.png');
  await run(`document.querySelector('#schedCal .syr-d.today').click()`); await sleep(200);
  check('Year view: clicking a day opens it in the Day view', await run(`__sc.S.ui.schedSpan === 'day' && !!document.querySelector('#schedCal .scald')`));
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'SCHED VIEWS TEST FAILED' : 'SCHED VIEWS TEST PASSED');
  app.exit(failed ? 1 : 0);
});
