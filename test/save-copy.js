'use strict';
// "Save a copy": dated name, project stays as it is:  xvfb-run -a npx electron --no-sandbox test/save-copy.js
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-copy-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
let offered = null;
dialog.showSaveDialog = async (_w, o) => { offered = o; return { canceled: false, filePath: o.defaultPath }; };   // accept the suggested name
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  const run = (js) => win.webContents.executeJavaScript(js);
  const proj = path.join(tmp, 'MyShow.edg');
  fs.writeFileSync(proj, '{"orig":1}');
  const r = await run(`window.native.projectSave({ path: ${JSON.stringify(proj)}, name: 'MyShow', copy: true, json: '{"copy":1}' })`);
  const stamp = /^MyShow_\d{4}-\d{2}-\d{2}_\d{4}\.edg$/;
  check('suggested name is the file name plus date and time', offered && stamp.test(path.basename(offered.defaultPath)), offered && path.basename(offered.defaultPath));
  check('it is offered next to the project', offered && path.dirname(offered.defaultPath) === tmp);
  check('copy written with the new content', r && r.copy && fs.readFileSync(r.path, 'utf8') === '{"copy":1}', r && path.basename(r.path));
  check('original untouched', fs.readFileSync(proj, 'utf8') === '{"orig":1}');
  const r2 = await run(`window.native.projectSave({ path: ${JSON.stringify(r.path)}, name: 'x', copy: true, json: '{}' })`);
  check('copying a copy does not stack stamps', stamp.test(path.basename(offered.defaultPath)), path.basename(offered.defaultPath));
  const r3 = await run(`window.native.projectSave({ path: '', name: 'New Show', copy: true, json: '{}' })`);
  check('an unsaved project works too', r3 && /^New Show_\d{4}-\d{2}-\d{2}_\d{4}\.edg$/.test(path.basename(r3.path)), r3 && path.basename(r3.path));
  const before = await run(`__sc.S.project.path || ''`);
  await run(`document.querySelector('[data-p="copy"]') && document.querySelector('[data-p="copy"]').click()`);
  await sleep(800);
  check('File menu item keeps the open project unchanged', (await run(`__sc.S.project.path || ''`)) === before);
  console.log(failed ? '\nFAILED' : '\nall save-copy checks passed');
  app.exit(failed ? 1 : 0);
});
