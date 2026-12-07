'use strict';
// A Stream Deck on the Surface is drawn in the remote / Show window (and hidden when "On Surface" is off)
//   xvfb-run -a npx electron --no-sandbox test/remote-deck.js --panel --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const PORT = 18797;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', remote: { on: true, port: PORT, pin: '' } }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
process.on('unhandledRejection', (e) => { console.log('FAIL  exception: ' + (e && e.message)); app.exit(1); });
app.whenReady().then(async () => {
  await sleep(2500);
  const main = BrowserWindow.getAllWindows()[0], mrun = (js) => main.webContents.executeJavaScript(js);
  const model = await mrun(`[...__sc.DECK_MODELS.keys()][0]`);
  await mrun(`__sc.addDeckItem('${model}', '')`); await sleep(500);
  const rw = new BrowserWindow({ show: true, width: 1400, height: 800 });
  await rw.loadURL('http://127.0.0.1:' + PORT + '/'); await sleep(2500);
  const rrun = (js) => rw.webContents.executeJavaScript(js);
  check('the deck is drawn in the remote with its keys', (await rrun(`document.querySelectorAll('.fdeck .dkey').length`)) > 0, await rrun(`document.querySelectorAll('.fdeck .dkey').length`));
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await rw.webContents.capturePage()).toPNG());
  // virtual deck: a key pressed in the remote fires its linked button although no hardware is connected
  await mrun(`(() => { __sc.addFireItem('button',''); const b = __sc.S.fire.items.filter((i) => i.kind === 'button').pop(); b.mode = 'toggle'; b.state = false; b.actions = [{ type: 'udp', on: true, host: '127.0.0.1', port: 9, payload: 'X', fmt: 'text', eol: 'none' }]; window.__tb = b; const d = __sc.S.fire.items.find((i) => i.kind === 'deck'); d.dpages[0].keys[0].link = b.id; __sc.renderFire(); })()`); await sleep(1500);
  const pr = await rrun(`(() => { const k = document.querySelector('.fdeck .dkey[data-sub="k0"]'); if (!k) return 'nokey'; const o = { bubbles: true, pointerId: 1, pointerType: 'touch' }; k.dispatchEvent(new PointerEvent('pointerdown', o)); window.dispatchEvent(new PointerEvent('pointerup', o)); return 'ok'; })()`); await sleep(1200);
  check('virtual key press in the remote toggles the linked button', pr === 'ok' && (await mrun(`window.__tb.state`)) === true, pr);
  await mrun(`__sc.S.fire.items.find((i) => i.kind === 'deck').hidden = true; __sc.renderFire()`); await sleep(1200);
  check('On Surface off: the deck is not drawn in the remote', (await rrun(`document.querySelectorAll('.fdeck').length`)) === 0);
  console.log(failed ? '\nFAILED' : '\nall remote-deck checks passed');
  app.exit(failed ? 1 : 0);
});
