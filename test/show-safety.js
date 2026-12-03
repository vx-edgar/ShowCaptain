'use strict';
// Show safety: only one Show Captain at a time, Windows kept awake while timecode runs, a crashed window reopens itself,
// main-process errors go to the log instead of a pop-up.
//   xvfb-run -a npx electron --no-sandbox test/show-safety.js --timeline --sc-test
const electron = require('electron');
const { app, BrowserWindow } = electron;
const path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-safety-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', manual: { mode: 'native', start: '01:00:00:00' } }));
// record what main asks of the power-save blocker
const psb = electron.powerSaveBlocker, blocks = new Set(), seen = [];
const realStart = psb.start.bind(psb), realStop = psb.stop.bind(psb);
psb.start = (t) => { const id = realStart(t); blocks.add(id); seen.push(t); return id; };
psb.stop = (id) => { blocks.delete(id); return realStop(id); };
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
const log = () => { try { return fs.readFileSync(path.join(tmp, 'logs', 'show-captain.log'), 'utf8'); } catch (_) { return ''; } };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (_) { /* */ } await sleep(100); } return false; };
let second = 0;
app.on('second-instance', () => { second++; });

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  const run = (js) => win.webContents.executeJavaScript(js);

  // 1. sleep is blocked only while timecode runs
  check('Windows may sleep while nothing runs', blocks.size === 0);
  await run(`document.getElementById('btnPlay').click()`);
  check('timecode running: display sleep blocked', await until(() => blocks.size === 1 && seen[0] === 'prevent-display-sleep'), seen);
  await run(`document.getElementById('btnStop').click()`);
  check('timecode stopped: sleep allowed again', await until(() => blocks.size === 0));

  // 2. a second start is ignored and leaves the running one alone
  const child = path.join(tmp, 'second.js');
  fs.writeFileSync(child, `const { app } = require('electron'); app.setPath('userData', ${JSON.stringify(tmp)}); require(${JSON.stringify(path.join(__dirname, '..', 'main.js'))});`);
  const t0 = Date.now();
  const code = await new Promise((resolve) => {
    const p = spawn(process.execPath, ['--no-sandbox', child, '--timeline'], { env: process.env, stdio: 'ignore' });
    const k = setTimeout(() => { p.kill('SIGKILL'); resolve('still running'); }, 20000);
    p.on('exit', (c) => { clearTimeout(k); resolve(c); });
  });
  check('a second start quits by itself', code === 0, { code, secs: Math.round((Date.now() - t0) / 1000) });
  check('…the running one is told and comes to the front', await until(() => second === 1) && /second start was ignored/.test(log()));
  check('…and still has one main window', BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length === 1);

  // 3. the main window crashes: it reopens itself, says so, and it is logged
  win.webContents.forcefullyCrashRenderer();
  check('crash is written in the log', await until(() => /crash: main window stopped/.test(log())));
  check('the window reopens with the app in it', await until(async () => !win.webContents.isLoading() && await run(`!!document.getElementById('btnPlay')`)));
  check('…and tells the operator', await until(() => run(`/stopped unexpectedly and was reopened/.test(document.body.innerText)`), 6000));

  // 4. an error in the main process goes to the log, no pop-up box
  setTimeout(() => { throw new Error('test fault'); }, 0);
  check('main-process error written in the log', await until(() => /error: Internal error .*test fault/.test(log())));
  check('…and the app keeps running', await run(`1 + 1`) === 2);

  console.log(failed ? '\nFAILED' : '\nall show-safety checks passed');
  app.exit(failed ? 1 : 0);
});
