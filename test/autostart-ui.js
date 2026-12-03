'use strict';
// Start with Windows question in the Schedule (pretend Windows entry):
//   SC_AUTOSTART_TEST=1 xvfb-run -a npx electron --no-sandbox test/autostart-ui.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
process.env.SC_AUTOSTART_TEST = '1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const reg = () => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'fake-login-items.json'), 'utf8')); } catch (_) { return []; } };
const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8')); } catch (_) { return {}; } };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  const dlg = () => run(`!!document.querySelector('.modal-back h3#asT')`);
  const click = (v) => run(`document.querySelector('.modal-back [data-v="${v}"]').click()`);
  await run(`__sc.openSchedule()`); await sleep(400);
  check('Start with Windows tick box shown in the Schedule', await run(`!!document.querySelector('#schedPanel [data-sh="auto"]')`));
  check('not asked just by opening the Schedule', !(await dlg()));
  await run(`__sc.schedNew()`); await sleep(400);
  check('first time entry added: the question appears', await dlg());
  check('it names the .exe that will start', await run(`document.querySelector('.modal').textContent.includes(${JSON.stringify(process.execPath)})`));
  await click('later'); await sleep(300);
  check('"Not now": nothing registered, dialog closed', !(await dlg()) && reg().length === 0);
  await run(`__sc.schedNew()`); await sleep(300);
  check('not asked again in the same run', !(await dlg()));
  await run(`__sc.E.autoOffered = false; __sc.schedSetOn(false); document.querySelector('#schedPanel [data-sh="on"]').checked = true; document.querySelector('#schedPanel [data-sh="on"]').dispatchEvent(new Event('change', { bubbles: true }))`); await sleep(400);
  check('ticking "Schedule running" asks too', await dlg());
  await click('yes'); await sleep(500);
  check('"Start with Windows": registered', reg().length === 1 && reg()[0] === process.execPath, reg());
  check('tick box now ticked', await run(`document.querySelector('#schedPanel [data-sh="auto"]').checked`));
  await sleep(800);
  check('choice saved in the session', saved().autoStart === true && saved().autoStartAsked === true, saved().autoStart);
  await run(`(() => { const c = document.querySelector('#schedPanel [data-sh="auto"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500);
  check('unticking removes it', reg().length === 0);
  await run(`__sc.E.autoOffered = false; __sc.schedSetOn(true); document.querySelector('#schedPanel [data-sh="on"]').dispatchEvent(new Event('change', { bubbles: true }))`); await sleep(400);
  check('answered once: never asked again', !(await dlg()));
  console.log(failed ? 'FAILED' : 'all autostart-ui checks passed');
  app.exit(failed ? 1 : 0);
});
