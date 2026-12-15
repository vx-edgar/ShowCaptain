'use strict';
// Headless test: TC Cue ▸ Audio file playlist (add several files, tick / untick, reorder, remove, play through the
// ticked ones, Stop keeps the place, older projects keep their one file, undo):
//   xvfb-run -a npx electron --no-sandbox test/playlist-cue.js --cue --sc-test
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-'));
app.setPath('userData', tmp);
// short WAV files (a quiet tone), lengths in seconds
function wav(file, sec) {
  const rate = 8000, n = Math.round(rate * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 300), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
}
const old = wav(path.join(tmp, 'old.wav'), 1);
const A = wav(path.join(tmp, 'A.wav'), 1.2), B = wav(path.join(tmp, 'B.wav'), 0.8), C = wav(path.join(tmp, 'C.wav'), 2.5);
// an older project: one audio file, no playlist
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25', mode: 'cue', out: { ltc: { on: false } }, manual: { mode: 'file', fileStart: '10:00:00:00', file: { path: old, name: 'old.wav' }, dur: 1 }, cues: [] }));
require('../main.js');
ipcMain.removeHandler('file:openAudios');
ipcMain.handle('file:openAudios', () => [A, B, C].map((p) => ({ path: p, name: path.basename(p) })));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };

app.whenReady().then(async () => {
  await sleep(1800);
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible()) || BrowserWindow.getAllWindows()[0];
  win.setSize(1300, 900);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2 && !/play\(\) request was interrupted/.test(msg)) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  const names = () => run(`[...document.querySelectorAll('#playlist .pl-row .pl-name')].map((e) => e.textContent).join(',')`);
  const saved = () => JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8'));
  await sleep(500);
  if (!(await run(`!!document.querySelector('#playlist')`))) { await run(`document.querySelector('.tab[data-mode="file"]').click()`); }

  check('older project: its file is the playlist', (await names()) === 'old.wav');
  check('its start time kept', await run(`document.querySelector('[data-bind="manual.fileStart"]').value`) === '10:00:00:00');
  await run(`document.querySelector('#btnPlAdd').click()`); await sleep(800);
  check('Add audio files: several at once', (await names()) === 'old.wav,A.wav,B.wav,C.wav');
  check('durations read', await run(`document.querySelectorAll('#playlist .pl-dur')[2].textContent`) === '0:00.80', await run(`document.querySelectorAll('#playlist .pl-dur')[2].textContent`));
  check('count says 4 of 4', /4 of 4/.test(await run(`document.querySelector('#plCount').textContent`)));

  // remove old.wav, untick B, move C up
  await run(`document.querySelector('#playlist .pl-row[data-k="0"] [data-pa="del"]').click()`); await sleep(100);
  await run(`(() => { const b = document.querySelector('#playlist .pl-row[data-k="1"] [data-pa="on"]'); b.checked = false; b.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(100);
  check('remove + untick', (await names()) === 'A.wav,B.wav,C.wav' && await run(`document.querySelector('#playlist .pl-row[data-k="1"]').classList.contains('off')`));
  await run(`document.querySelector('#playlist .pl-row[data-k="2"] [data-pa="up"]').click()`); await sleep(100);
  check('move up', (await names()) === 'A.wav,C.wav,B.wav');
  await run(`document.querySelector('#playlist .pl-row[data-k="1"]').click()`); await sleep(100);
  check('click selects a file; its start shows', await run(`document.querySelector('#playlist .pl-row.sel .pl-name').textContent`) === 'C.wav');
  await run(`(() => { const i = document.querySelector('[data-bind="manual.fileStart"]'); i.value = '11:00:00:00'; i.dispatchEvent(new Event('change', { bubbles: true })); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(150);
  check('“Selected file starts at” sets that file’s time', await run(`document.querySelector('#playlist .pl-row[data-k="1"] .pl-tc').textContent`) === '11:00:00:00');
  await run(`document.querySelector('#playlist .pl-row[data-k="0"]').click()`); await sleep(100);
  check('other files keep their own time', await run(`document.querySelector('[data-bind="manual.fileStart"]').value`) === '10:00:00:00');

  // play: A, then C (B is unticked), then stop
  await run(`document.querySelector('#btnPlay').click()`); await sleep(500);
  check('Play starts the selected file', /A\.wav \(1 of 2\)/.test(await run(`document.querySelector('#metaSource').textContent`)), await run(`document.querySelector('#metaSource').textContent`));
  check('it is marked as playing', await run(`document.querySelector('#playlist .pl-row.playing .pl-name').textContent`) === 'A.wav');
  await shot('playlist-cue.png');
  await sleep(1300);
  check('goes on to the next ticked file (skips the unticked one)', /C\.wav \(2 of 2\)/.test(await run(`document.querySelector('#metaSource').textContent`)), await run(`document.querySelector('#metaSource').textContent`));
  check('timecode jumps to that file’s start', (await run(`document.querySelector('#tcDisplay').textContent`)).startsWith('11:00:0'), await run(`document.querySelector('#tcDisplay').textContent`));
  await sleep(400);
  await run(`document.querySelector('#btnPause').click()`); await sleep(200);
  const tcStop = await run(`document.querySelector('#tcDisplay').textContent`);
  check('Stop: timecode stays where it stopped', tcStop > '11:00:00:05' && tcStop < '11:00:02:00', tcStop);
  check('Stop: the playing file stays selected', await run(`document.querySelector('#playlist .pl-row.sel .pl-name').textContent`) === 'C.wav');
  await run(`document.querySelector('#btnPlay').click()`); await sleep(300);
  check('Play goes on from there', (await run(`document.querySelector('#tcDisplay').textContent`)) >= tcStop, await run(`document.querySelector('#tcDisplay').textContent`));
  await sleep(2600);
  check('end of the playlist: stops, back to the first ticked file', await run(`document.body.dataset.state`) === 'stopped' && await run(`document.querySelector('#playlist .pl-row.sel .pl-name').textContent`) === 'A.wav', await run(`[document.body.dataset.state, document.querySelector('#status').textContent]`));

  // double-click plays that file (and ticks it)
  await run(`document.querySelector('#playlist .pl-row[data-k="2"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await sleep(400);
  check('double-click plays that file', /B\.wav/.test(await run(`document.querySelector('#metaSource').textContent`)));
  await run(`document.querySelector('#btnStop').click()`); await sleep(200);

  // undo the last playlist change (ticking B by double-click is not a separate step; remove a file and undo it)
  await run(`document.querySelector('#playlist .pl-row[data-k="0"] [data-pa="del"]').click()`); await sleep(700);
  check('removed', (await names()) === 'C.wav,B.wav');
  await run(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }))`); await sleep(300);
  check('Ctrl+Z brings it back', (await names()) === 'A.wav,C.wav,B.wav', await names());

  await sleep(700);
  const st = saved();
  check('saved: playlist with ticks and times', Array.isArray(st.manual.playlist) && st.manual.playlist.length === 3 && st.manual.playlist[1].start === '11:00:00:00');
  check('saved: file / fileStart = the selected one (TC Timeline reads these)', st.manual.file && st.manual.file.path === st.manual.playlist[st.manual.plIdx].path && st.manual.fileStart === st.manual.playlist[st.manual.plIdx].start);
  check('no errors in the console', errs.length === 0, errs.slice(0, 3));
  console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED');
  app.exit(failed ? 1 : 0);
});
