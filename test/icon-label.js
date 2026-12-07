'use strict';
//   xvfb-run -a npx electron --no-sandbox test/icon-label.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1400, 860);
  const run = (js) => win.webContents.executeJavaScript(js);
  await run(`(() => { __sc.S.ui.fireEdit = true; __sc.addFireItem('icon'); const it = __sc.S.fire.items.slice(-1)[0]; it.icon = Object.keys(window.SCIcons.list ? window.SCIcons.list : {})[0] || it.icon; __sc.fireSel = it.id; __sc.fireMulti = new Set([it.id]); __sc.renderFire(); })()`);
  await sleep(400);
  await run(`(() => { const i = document.querySelector('#fireInsp [data-ff="label"]'); i.value = 'Hello'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(500);
  const r = await run(`(() => { const e = document.querySelector('#fireGrid .ficonel'); const l = e.querySelector('.flabel'); return { has: !!l, text: l && l.textContent, vis: l && l.getBoundingClientRect().height > 5 }; })()`);
  let ok = r.has && r.text === 'Hello' && r.vis;
  console.log((ok ? '  ok  ' : 'FAIL  ') + 'typing a label on an Icon shows it at once', JSON.stringify(r));
  await run(`(() => { const i = document.querySelector('#fireInsp [data-ff="label"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
  const g = await run(`!document.querySelector('#fireGrid .ficonel .flabel')`);
  console.log((g ? '  ok  ' : 'FAIL  ') + 'clearing the label removes it'); ok = ok && g;
  app.exit(ok ? 0 : 1);
});
