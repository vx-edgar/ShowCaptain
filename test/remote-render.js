'use strict';
// Loads the real iPad / browser remote page in a browser window and checks how it is drawn
//   xvfb-run -a npx electron --no-sandbox test/remote-render.js --timeline --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18791;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-rr-'));
app.setPath('userData', tmp);
const base = (id, kind, x, y, w, h, extra) => Object.assign({ id, kind, label: id, color: '#3b8eea', x, y, w, h, enabled: true, hidden: false, page: 'p1' }, extra || {});
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: '' },
  fire: { items: [
    base('b1', 'button', 0, 0, 2, 2, { label: 'Solid', mode: 'momentary', actions: [], trans: 0 }),
    base('b2', 'button', 2, 0, 2, 2, { label: 'Half', mode: 'momentary', actions: [], trans: 50 }),
    base('s1', 'slider', 0, 3, 3, 1, { label: 'WATCHOUT variable with a very very long name indeed', min: 0, max: 1, value: 0.5, trans: 25 }),
    base('s2', 'slider', 0, 5, 5, 1, { label: 'Short', min: 0, max: 1, value: 0.5 }),
    base('i1', 'icon', 4, 0, 2, 2, { label: '', icon: 'play', color: '#e8e8ee', mode: 'momentary', actions: [], trans: 0 }),
    base('t1', 'text', 6, 0, 3, 1, { text: 'Tap me', color: '#ffffff', size: 28, align: 'center', valign: 'middle', btn: true, mode: 'momentary', actions: [] })
  ] }
}));
process.argv.push('--timeline');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const w = new BrowserWindow({ show: false, width: 1100, height: 700, webPreferences: { sandbox: true } });
  const errs = [];
  w.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  await w.loadURL('http://127.0.0.1:' + PORT + '/');
  await sleep(2500);
  const run = (js) => w.webContents.executeJavaScript(js);
  const info = await run(`(() => ({
    tickerLoaded: typeof window.SCTicker,
    items: [...document.querySelectorAll('#grid .fitem')].map((e) => e.className),
    beforeOp: [...document.querySelectorAll('#grid .fbtn')].map((e) => [e.textContent.trim().slice(0, 6), getComputedStyle(e, '::before').opacity, e.getAttribute('style').includes('--fo')]),
    sl: [...document.querySelectorAll('#grid .fslider .flabel')].map((e) => ({ cls: e.className, sw: e.scrollWidth, cw: e.clientWidth, anim: !!e.querySelector('.tk-in') && getComputedStyle(e.querySelector('.tk-in')).animationName.indexOf('sctk') === 0 })),
    icon: !!document.querySelector('#grid .ficonel svg'), iconLabel: !!document.querySelector('#grid .ficonel .flabel'),
    pressText: !!document.querySelector('#grid .ftext.fpress')
  }))()`);
  console.log(JSON.stringify(info, null, 1));
  check('ticker.js loaded on the remote page', info.tickerLoaded === 'object');
  check('half-transparent button drawn at 0.5', info.beforeOp.some((b) => b[0].indexOf('Half') === 0 && Math.abs(parseFloat(b[1]) - 0.5) < 0.02), info.beforeOp);
  check('long fader name scrolls', info.sl[0] && info.sl[0].anim === true, info.sl);
  check('short name still', info.sl[1] && !/tk/.test(info.sl[1].cls), info.sl);
  check('icon element drawn, no text', info.icon && !info.iconLabel);
  check('text button pressable', info.pressText);
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall remote-render checks passed');
  app.exit(failed ? 1 : 0);
});
