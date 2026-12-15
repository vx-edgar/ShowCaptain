'use strict';
// Headless test for Schedule multi-select and delete (Ctrl / Shift + click, shared settings, Delete with "only this day"):
//   xvfb-run -a npx electron --no-sandbox test/sched-multi.js --panel --sc-test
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

// skip days (maths)
const sk = SC.cleanEntry({ time: '10:00', days: [0, 1, 2, 3, 4, 5, 6], skip: ['2026-11-28', 'nope'] });
check('skip keeps only real dates', sk.skip.length === 1 && sk.skip[0] === '2026-11-28');
check('a left-out day is not due', SC.dueTimes(sk, new Date(2026, 10, 27).getTime(), new Date(2026, 10, 30).getTime()).length === 2);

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
  const items = () => run(`JSON.parse(JSON.stringify(__sc.S.fire.schedule.items))`);
  const key = async (k, modifiers) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: modifiers || [] }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: modifiers || [] }); await sleep(150); };
  const clickBlock = async (id, modifiers) => {
    await run(`(() => { const b = document.querySelector('#schedCal .sblk[data-id="${id}"]'); b.scrollIntoView({ block: 'center', inline: 'center' }); })()`);
    const r = await run(`(() => { const b = document.querySelector('#schedCal .sblk[data-id="${id}"]').getBoundingClientRect(); return [b.left + 12, b.top + b.height / 2]; })()`);
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: Math.round(r[0]), y: Math.round(r[1]), button: 'left', clickCount: 1, modifiers: modifiers || [] });
    await sleep(150);
  };
  const ids = () => run(`__sc.selIds()`);

  await run(`__sc.openSchedule()`); await sleep(300);
  await click('[data-sx=col]');
  const a = await run(`__sc.schedNew(600).id`), b = await run(`__sc.schedNew(660).id`), c = await run(`__sc.schedNew(720).id`);
  await run(`(() => { const e = __sc.S.fire.schedule.items[1]; e.date = ''; e.days = [0,1,2,3,4,5,6]; e.late = 2; __sc.renderSchedule(); })()`);   // b repeats every day
  await clickBlock(a);
  check('click selects one', JSON.stringify(await ids()) === JSON.stringify([a]));
  await clickBlock(c, ['control']);
  check('Ctrl + click adds a second', (await ids()).length === 2 && (await ids()).includes(c));
  check('side panel says 2 times selected', await run(`/2 times selected/.test(document.getElementById('schedSide').textContent)`));
  await setv('[data-se=late]', '7');
  let it = await items();
  check('a change applies to all selected (late 7), not the others', it[0].late === 7 && it[2].late === 7 && it[1].late === 2, it.map((x) => x.late));
  await clickBlock(b, ['shift']);
  check('Shift + click selects everything between', (await ids()).length === 3);
  check('time differs: shown as "different"', await run(`!!document.querySelector('#schedSide .sdiff') && document.querySelector('#schedSide [data-se=time]').value === ''`));
  await shot('sched-multi.png');
  await clickBlock(c, ['control']);
  check('Ctrl + click on a selected one removes it', (await ids()).length === 2 && !(await ids()).includes(c));
  await clickBlock(a);
  check('plain click goes back to one', (await ids()).length === 1);

  // Delete key: one-time time, no question
  await run(`document.activeElement && document.activeElement.blur()`);
  await key('Delete');
  it = await items();
  check('Delete key deletes a one-time time right away', it.length === 2 && !it.some((x) => x.id === a) && !(await run(`!!document.querySelector('.modal-back')`)));
  await key('z', ['control']);
  check('Ctrl+Z brings it back', (await items()).length === 3);

  // several with a repeating one: asks; "only this day"
  await run(`document.activeElement && document.activeElement.blur()`);
  await key('a', ['control']);
  check('Ctrl+A selects every time on the day', (await ids()).length === 3);
  await key('Delete');
  check('repeating time in the selection: a warning with a choice', await run(`(() => { const m = document.querySelector('.modal-back'); return !!m && /repeat/.test(m.textContent) && /Only/.test(m.textContent) && /whole entry/.test(m.textContent); })()`));
  await shot('sched-delete-ask.png');
  await run(`[...document.querySelectorAll('.modal-back button')].find((x) => /^Only/.test(x.textContent)).click()`); await sleep(200);
  it = await items();
  const today = await run(`(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()`);
  check('"Only this day": one-time ones gone, the repeating one keeps going without today', it.length === 1 && it[0].id === b && it[0].skip.includes(today), it.map((x) => [x.id, x.skip]));
  check('…and it is no longer on today\'s calendar', !(await run(`!!document.querySelector('#schedCal .sblk')`)));
  await key('z', ['control']);
  check('undo restores all three, without the left-out day', (await items()).length === 3 && !(await items())[1].skip.length);

  // Cancel, then "whole entry"
  await clickBlock(b); await run(`document.activeElement && document.activeElement.blur()`);
  await key('Delete');
  await run(`[...document.querySelectorAll('.modal-back button')].find((x) => x.textContent === 'Cancel').click()`); await sleep(150);
  check('Cancel keeps it', (await items()).length === 3);
  await click('[data-sx=del]'); await sleep(150);
  await run(`[...document.querySelectorAll('.modal-back button')].find((x) => /whole entry/.test(x.textContent)).click()`); await sleep(200);
  check('"Delete the whole entry" removes it', (await items()).length === 2 && !(await items()).some((x) => x.id === b));

  // Row view: the names on the left
  await click('[data-sx=row]'); await sleep(150);
  await run(`document.querySelectorAll('#schedCal .srow-n[data-key]')[0].click()`); await sleep(100);
  check('Row view: clicking a name on the left selects its time', (await ids()).length === 1);
  await run(`document.querySelectorAll('#schedCal .srow-n[data-key]')[1].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`); await sleep(100);
  check('Row view: Ctrl + click on another name adds it', (await ids()).length === 2 && (await run(`document.querySelectorAll('#schedCal .srow-n.sel').length`)) === 2);
  await shot('sched-row-sel.png');
  await run(`document.querySelector('#schedCal .srow-n[data-key] .srow-del').click()`); await sleep(200);
  check('Row view: ✕ on a name deletes that one', (await items()).length === 1);
  await run(`document.activeElement && document.activeElement.blur()`); await key('a', ['control']); await key('Delete');
  check('Delete key in Row view deletes the rest', (await items()).length === 0);
  await click('[data-sx=col]');

  await sleep(700);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  check('saved', saved.fire.schedule.items.length === 0);
  check('no page errors', errs.length === 0, errs);
  console.log(failed ? 'SCHED MULTI TEST FAILED' : 'SCHED MULTI TEST PASSED');
  app.exit(failed ? 1 : 0);
});
