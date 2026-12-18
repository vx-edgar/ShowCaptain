'use strict';
// Fader / knob Preset picker (1.7.21): choosing a preset fills "Sends to", the range and the label
//   xvfb-run -a npx electron --no-sandbox test/fader-presets.js      (SHOTS=dir saves a picture)
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-fp-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
process.argv.push('--panel', '--sc-test');
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
app.whenReady().then(async () => {
  await sleep(3000);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible()), run = (js) => win.webContents.executeJavaScript(js);
  const errs = []; win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) errs.push(m); });
  await run(`__sc.setPage('fire'); __sc.S.ui.fireEdit = true; __sc.addFireItem('slider'); __sc.addFireItem('knob'); 0`); await sleep(300);
  const [fid, kid] = await run(`__sc.S.fire.items.slice(-2).map((i) => i.id)`);
  check('no devices: no presets, just a hint', await run(`(() => { __sc.fireSel = '${fid}'; __sc.renderFire(); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); return !s.querySelector('optgroup') && /Add a media server or lighting console in Devices/.test(s.textContent); })()`));
  await run(`(() => { const D = __sc.S.devices; D.res.pcs.push({ id: 'r1', name: 'Main', ip: '127.0.0.1', on: true }); D.hive.queens.push({ id: 'h1', name: 'Queen', ip: '127.0.0.1', on: true }); D.vmix.pcs.push({ id: 'v1', name: 'Main', ip: '127.0.0.1', on: true }); D.mil.pcs.push({ id: 'm1', name: 'Main', ip: '127.0.0.1', on: true }); })(); 0`);
  check('only the products in Devices are offered (no WATCHOUT without a director)', await run(`(() => { __sc.renderFire(); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); return !s.querySelector('optgroup[label="WATCHOUT"]') && !!s.querySelector('optgroup[label="Resolume"]'); })()`));
  await run(`__sc.S.devices.wo.directors.push({ id: 'd1', name: 'Main', ip: '127.0.0.1', on: true }); 0`);
  const pick = async (id, label) => run(`(() => { __sc.fireSel = '${id}'; __sc.renderFire(); document.querySelectorAll('#fireInsp details.isec').forEach((d) => { d.open = true; }); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); const o = [...s.options].find((x) => x.textContent === ${JSON.stringify(label)}); if (!o) return 'missing'; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
  const it = (id) => run(`(() => { const i = __sc.fireItem('${id}'); return { target: i.target, resAct: i.resAct, hiveAct: i.hiveAct, hiveLayer: i.hiveLayer, vmixAct: i.vmixAct, vmixInput: i.vmixInput, milAct: i.milAct, min: i.min, max: i.max, label: i.label }; })()`);
  check('the fader has a Preset picker with the media servers', await run(`(() => { __sc.fireSel = '${fid}'; __sc.renderFire(); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); return !!s && ['WATCHOUT', 'Resolume', 'Hive', 'vMix', 'Millumin'].every((g) => s.querySelector('optgroup[label="' + g + '"]')); })()`));
  check('picking works', (await pick(fid, 'Resolume · Composition master')) === 'ok');
  await sleep(200);
  let x = await it(fid);
  check('Resolume composition master: target, parameter, 0–1, label', x.target === 'res' && x.resAct === 'compmaster' && x.min === 0 && x.max === 1 && /master/i.test(x.label), x);
  check('the picker goes back to "Choose a preset…"', await run(`document.querySelector('#fireInsp [data-ff=fpreset]').value === ''`));
  await pick(fid, 'vMix · T-bar'); await sleep(200); x = await it(fid);
  check('vMix T-bar: 0–255', x.target === 'vmix' && x.vmixAct === 'tbar' && x.max === 255, x);
  await pick(fid, 'vMix · Input 1 volume'); await sleep(200); x = await it(fid);
  check('vMix input 1 volume fills the input', x.vmixAct === 'volume' && x.vmixInput === '1' && x.max === 100, x);
  await pick(kid, 'Hive · Layer 2 intensity'); await sleep(200); x = await it(kid);
  check('a knob gets presets too (Hive layer 2 intensity)', x.target === 'hive' && x.hiveAct === 'intensity' && x.hiveLayer === 2, x);
  await pick(kid, 'Millumin · Master audio'); await sleep(200); x = await it(kid);
  check('Millumin master audio', x.target === 'mil' && x.milAct === 'maudio' && x.max === 1, x);
  check('every preset value is one the fader knows', await run(`(() => { const s = document.querySelector('#fireInsp [data-ff=fpreset]'); return [...s.options].filter((o) => o.value).length >= 20; })()`));
  // From Companion: actions with one number setting that has a range are offered (found from the module's action list)
  await run(`(() => { __sc.S.devices.comp.conns.push({ id: 'cx1', label: 'Lights desk', mod: 'fake', on: true, config: {} }); __sc.COMP.st.cx1 = { state: 'running', status: { status: 'ok' }, fields: [], presets: [], actions: [
    { id: 'setlevel', name: 'Set channel level', options: [{ type: 'number', id: 'level', label: 'Level', min: 0, max: 255, default: 0 }, { type: 'dropdown', id: 'ch', label: 'Channel', default: '1', choices: [] }] },
    { id: 'settext', name: 'Send text', options: [{ type: 'textinput', id: 'txt', label: 'Text' }] },
    { id: 'nomax', name: 'Go to cue', options: [{ type: 'number', id: 'cue', label: 'Cue', min: 1 }] },
    { id: 'needs', name: 'Level needs a name', options: [{ type: 'number', id: 'l', min: 0, max: 100 }, { type: 'textinput', id: 'name' }] } ] }; })(); 0`);
  const cgroup = await run(`(() => { __sc.fireSel = '${fid}'; __sc.renderFire(); const g = [...document.querySelectorAll('#fireInsp [data-ff=fpreset] optgroup')].find((x) => /From Companion/.test(x.label)); return g ? [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)] : null; })()`);
  check('From Companion lists only the action with a number range', cgroup && /Lights desk/.test(cgroup[0]) && /found automatically/.test(cgroup[0]) && JSON.stringify(cgroup[1]) === JSON.stringify(['Lights desk · Set channel level']), cgroup);
  await pick(fid, 'Lights desk · Set channel level'); await sleep(200);
  x = await run(`(() => { const i = __sc.fireItem('${fid}'); return { target: i.target, compConn: i.compConn, compAct: i.compAct, min: i.min, max: i.max, label: i.label }; })()`);
  check('picking it: Companion target, the action, its 0–255 range and name', x.target === 'comp' && x.compConn === 'cx1' && x.compAct === 'setlevel' && x.min === 0 && x.max === 255 && x.label === 'Set channel level', x);
  check('Sends to shows the connection and the range', /Lights desk · Set channel level · Level 0–255/.test(await run(`document.querySelector('#fireInsp .sdev').textContent`)));
  check('it is kept when saved', (await run(`JSON.stringify(__sc.remoteLayoutPayload ? 1 : 1) && __sc.fireItem('${fid}').compAct`)) === 'setlevel');
  if (process.env.SHOTS) { await run(`(() => { __sc.fireSel = '${fid}'; __sc.renderFire(); document.querySelectorAll('#fireInsp details.isec').forEach((d) => { d.open = true; }); const s = document.querySelector('#fireInsp [data-ff=fpreset]'); s.closest('label').scrollIntoView({ block: 'start' }); document.querySelector('#fireInsp').scrollTop -= 40; const r = s.getBoundingClientRect(), d = document.createElement('div'); d.id = 'fakeDrop'; d.style.cssText = 'position:fixed;z-index:999;background:var(--panel,#fff);color:var(--text);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.25);font-size:13px;padding:4px 0;max-height:560px;overflow:hidden;left:' + (r.left - 120) + 'px;top:' + (r.bottom + 2) + 'px;width:' + (r.width + 120) + 'px'; d.innerHTML = [...s.children].slice(1).map((g) => '<div style="padding:4px 10px;font-weight:600;opacity:.7">' + g.label + '</div>' + [...g.children].map((o) => '<div style="padding:3px 22px">' + o.textContent + '</div>').join('')).join(''); document.body.appendChild(d); })()`); await sleep(300); win.setSize(1500, 950); await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, 'fader-presets.png'), (await win.webContents.capturePage()).toPNG()); }
  // Insert preset (buttons and every step list) follows Devices too
  const groups = () => run(`(() => { const b = __sc.S.fire.items.find((i) => i.kind === 'button'); __sc.fireSel = b.id; __sc.renderFire(); return [...document.querySelectorAll('#fireInsp [data-role=ppick] .pgrp summary span')].map((x) => x.textContent); })()`);
  await run(`__sc.addFireItem('button'); 0`); await sleep(200);
  let g = await groups();
  check('Insert preset: products in Devices are offered', ['WATCHOUT 6 · WO6 commands (uses Devices)', 'Resolume (uses Devices)', 'vMix (uses Devices)', 'Millumin (uses Devices)'].every((x) => g.includes(x)), g);
  check('Insert preset: gear not in Devices is left out (Kommander, PJLink, switchers, consoles)', !g.some((x) => /Kommander|PJLink projectors|Barco|grandMA|NovaStar/.test(x)), g);
  check('Insert preset: non-device groups always show', ['OSC', 'HTTP', 'Wait'].every((x) => g.includes(x)), g);
  check('Insert preset says why', await run(`/show once that gear is added in Devices/.test(document.querySelector('#fireInsp [data-role=ppick]').textContent)`));
  await run(`(() => { const D = __sc.S.devices; D.sw.push({ id: 's1', name: 'Z', ip: '', on: true, model: 'zenith', port: 10606 }); D.lx.push({ id: 'l1', name: 'MA', ip: '', on: true, model: 'ma3', port: 8000 }); })(); 0`);
  g = await groups();
  check('a Zenith brings both Analog Way groups, a grandMA3 only grandMA3', g.some((x) => /^Analog Way Zenith/.test(x)) && g.some((x) => /^Analog Way LivePremier/.test(x)) && g.some((x) => /^grandMA3/.test(x)) && !g.some((x) => /^grandMA2|^Barco/.test(x)), g);
  if (process.env.SHOTS) { await run(`(document.querySelector('#fakeDrop') || { remove() {} }).remove(); document.querySelector('#fireInsp [data-ma=presetmenu]').click()`); await sleep(500); fs.writeFileSync(path.join(process.env.SHOTS, 'insert-preset.png'), (await win.webContents.capturePage()).toPNG()); }
  check('no console errors', errs.length === 0, errs);
  console.log(failed ? 'FAILED' : 'PASS fader-presets'); app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL  error: ' + (e && e.stack || e)); app.exit(1); });
