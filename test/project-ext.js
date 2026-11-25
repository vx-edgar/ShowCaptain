'use strict';
// Project files save as .edg; older .tcproj projects still open:  xvfb-run -a npx electron --no-sandbox test/project-ext.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ext-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  const run = (js) => win.webContents.executeJavaScript(js);
  const old = path.join(tmp, 'Old Show.tcproj');
  fs.writeFileSync(old, JSON.stringify({ rateKey: '25', cues: [] }));
  const o = await run(`window.native.projectOpen(${JSON.stringify(old)})`);
  check('an old .tcproj project opens', o && o.name === 'Old Show' && !!o.json, o && o.name);
  const s1 = await run(`window.native.projectSave({ path: ${JSON.stringify(old)}, name: 'Old Show', json: '{}' })`);
  check('saving it writes Old Show.edg next to it', s1 && s1.path === path.join(tmp, 'Old Show.edg') && s1.name === 'Old Show' && fs.existsSync(s1.path), s1);
  const s2 = await run(`window.native.projectSave({ path: ${JSON.stringify(path.join(tmp, 'Old Show.edg'))}, name: 'Old Show', json: '{"a":1}' })`);
  check('saving an .edg project keeps its file', s2.path === path.join(tmp, 'Old Show.edg') && fs.readFileSync(s2.path, 'utf8') === '{"a":1}');
  const o2 = await run(`window.native.projectOpen(${JSON.stringify(path.join(tmp, 'Old Show.edg'))})`);
  check('an .edg project opens', o2 && o2.name === 'Old Show');
  console.log(failed ? 'FAILED' : 'all project-ext checks passed');
  app.exit(failed ? 1 : 0);
});
