'use strict';
const { app, BrowserWindow, ipcMain, MessageChannelMain, dialog, session, Menu, screen, nativeTheme, systemPreferences, clipboard, shell, net, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');
const { pathToFileURL } = require('url');

// Only one Show Captain at a time (two would both send timecode and commands, and both write the same session).
// Starting it again while it runs opens nothing new: the running one comes to the front instead.
if (!app.requestSingleInstanceLock()) { app.quit(); return; }      // eslint-disable-line no-unreachable

// Timecode must keep running with the window hidden/minimised and without a user gesture.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// The app used to be called "Timecode Station": carry its saved settings over to the new data folder once.
try {
  const ud = app.getPath('userData');
  const old = path.join(path.dirname(ud), 'Timecode Station');
  if (old !== ud && !fs.existsSync(path.join(ud, 'settings.json')) && fs.existsSync(path.join(old, 'settings.json'))) {
    fs.mkdirSync(ud, { recursive: true });
    fs.copyFileSync(path.join(old, 'settings.json'), path.join(ud, 'settings.json'));
  }
} catch (_) { /* first run, or nothing to migrate */ }

let win = null;
let mini = null;
let miniAuto = false;                 // opened automatically because the main window was minimised
const miniCfg = { auto: true };
// ---------------------------------------------------------------- start-up mode
// Three views of ONE show: TC Cue (the simple cue-list screen, renderer-basic), TC Timeline (renderer, main page) and
// Surface (renderer, Fire page). They share one session file and the same project files, so cues, markers, devices and
// Fire buttons made in one view are there in the others. TC Timeline <-> Surface switch inside the same window
// (timecode keeps running); TC Cue <-> the others reload the window.
const TBO = process.platform === 'win32' || process.env.SC_TBO === '1';      // title bar overlay on the main window
const MODES = {
  cue: { dir: 'renderer-basic', view: '', title: 'Show Captain — TC Cue' },
  timeline: { dir: 'renderer', view: 'timeline', title: 'Show Captain — TC Timeline' },
  panel: { dir: 'renderer', view: 'panel', title: 'Show Captain — Surface' },
  schedule: { dir: 'renderer', view: 'schedule', title: 'Show Captain — Schedule' }      // opens the Schedule view of the Surface renderer
};
const OLD_MODE = { basic: 'cue', advanced: 'timeline' };     // names used by 1.5 / 1.6
// One-view test builds (build-panel.js / build-cue.js / build-timeline.js stamp "scBuild": "panel" | "cue" | "timeline"
// into the packaged package.json): the app always opens in that view and the other views are switched off.
// Full builds ("build all") don't have the stamp.
const ONLY = (() => { try { const b = require('./package.json').scBuild; return MODES[b] ? b : null; } catch (_) { return null; } })();
const normMode = (m) => { const n = MODES[m] ? m : OLD_MODE[m] || null; return ONLY && n ? ONLY : n; };
let mode = 'timeline';
let launcher = null;
const modeFile = () => path.join(app.getPath('userData'), 'mode.json');
function readModePref() {
  try {
    const m = JSON.parse(fs.readFileSync(modeFile(), 'utf8'));
    return { last: normMode(m.last) || 'timeline', remember: !!m.remember };
  } catch (_) { return { last: 'timeline', remember: false }; }
}
function writeModePref(p) {
  try { fs.mkdirSync(path.dirname(modeFile()), { recursive: true }); fs.writeFileSync(modeFile(), JSON.stringify(p)); } catch (_) { /* ignore */ }
}
// Shortcut switches: --cue / --timeline / --panel open that view directly (--basic / --advanced still work), --choose shows the picker.
function cliMode() {
  const a = process.argv.slice(1).map((x) => String(x).toLowerCase());
  if (a.includes('--choose')) return 'choose';
  for (const k of ['cue', 'timeline', 'panel', 'schedule', 'basic', 'advanced']) if (a.includes('--' + k)) return normMode(k);
  return null;
}
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
// 1.5 / 1.6 kept TC Cue's session separately: bring it over once if it is all there is.
try {
  const ud = app.getPath('userData'), b = path.join(ud, 'settings-basic.json');
  if (fs.existsSync(b) && !fs.existsSync(path.join(ud, 'settings.json'))) fs.copyFileSync(b, path.join(ud, 'settings.json'));
} catch (_) { /* nothing to migrate */ }

// ---------------------------------------------------------------- safe files, error log, warnings
// settings.json and projects are written crash-safe (safefile.js). settings.json.bak is the last copy that could be read,
// refreshed once at start-up; if settings.json is ever damaged, the session comes back from it.
const SF = require('./safefile.js');
const logDir = () => path.join(app.getPath('userData'), 'logs');
const logFile = () => path.join(logDir(), 'show-captain.log');
// One line per event in <userData>/logs/show-captain.log (kept under ~1 MB: the older half moves to show-captain.old.log).
function logLine(kind, msg) {
  try {
    fs.mkdirSync(logDir(), { recursive: true });
    try { if (fs.statSync(logFile()).size > 1024 * 1024) fs.renameSync(logFile(), path.join(logDir(), 'show-captain.old.log')); } catch (_) { /* no log yet */ }
    const v = (() => { try { const pk = require('./package.json'); return pk.scLabel || pk.version; } catch (_) { return '?'; } })();
    fs.appendFileSync(logFile(), `${new Date().toISOString()} [${v}] ${kind}: ${String(msg).replace(/\s+/g, ' ').slice(0, 2000)}\n`);
  } catch (_) { /* logging must never break the app */ }
}
// A problem the operator should know about: logged, and shown in the status bar of the open view (at most every 30 s per kind).
const warnedAt = new Map();
function warnUser(kind, msg) {
  logLine(kind, msg);
  const now = Date.now();
  if (now - (warnedAt.get(kind) || 0) < 30000) return;
  warnedAt.set(kind, now);
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('app:warn', msg);
}
// The session is kept in memory and written in the background, so saving never holds up timecode or device commands.
// Surface pictures go in settings-media.json, written only when the pictures change: pressing a toggle in a show with
// big pictures writes a small settings.json. (Up to 1.7.13 the pictures were inside settings.json; that still loads.)
const mediaPath = () => path.join(app.getPath('userData'), 'settings-media.json');
const mediaKey = (m) => (m && typeof m === 'object' ? Object.keys(m).sort().map((k) => k + ':' + String((m[k] && m[k].data) || '').length).join('|') : '');
let SES;                                   // the whole session, pictures included (undefined = not read yet)
let mediaOnDisk = null;                    // mediaKey() of what settings-media.json holds
function loadSession() {
  const r = SF.readJsonSafe(settingsPath());
  if (r.from === 'backup') warnUser('settings', 'The saved session was damaged; Show Captain restored the last good copy');
  const ses = r.data;
  if (ses && ses.fire && typeof ses.fire === 'object' && ses.fire.mediaFile) {
    delete ses.fire.mediaFile;
    ses.fire.media = SF.readJsonSafe(mediaPath()).data || {};
    mediaOnDisk = mediaKey(ses.fire.media);
  }
  return ses;
}
function getSession() { if (SES === undefined || SES === null) SES = loadSession(); return SES; }
function readSettingsSafe() { return getSession(); }
try { SF.keepGoodCopy(settingsPath()); SF.keepGoodCopy(mediaPath()); } catch (_) { /* first start */ }

let latestJob = null, pendingJob = null, writing = false;
function sessionJob(ses) {
  const fire = ses && ses.fire && typeof ses.fire === 'object' && !Array.isArray(ses.fire) ? ses.fire : null;
  if (!fire) return { settings: JSON.stringify(ses), media: null, mk: null };
  const mk = mediaKey(fire.media);
  return {
    settings: JSON.stringify(Object.assign({}, ses, { fire: Object.assign({}, fire, { media: undefined, mediaFile: true }) })),
    media: mk !== mediaOnDisk ? JSON.stringify(fire.media || {}) : null, mk
  };
}
function storeSession(ses) {
  SES = ses;
  const job = sessionJob(ses);
  if (!job.media && pendingJob && pendingJob.media && pendingJob.mk === job.mk) { job.media = pendingJob.media; }
  latestJob = pendingJob = job;
  if (!writing) pumpWrites();
}
async function pumpWrites() {
  writing = true;
  while (pendingJob) {
    const j = pendingJob; pendingJob = null;
    try {
      if (j.media !== null && j.mk !== mediaOnDisk) { await SF.writeSafeAsync(mediaPath(), j.media); mediaOnDisk = j.mk; }
      await SF.writeSafeAsync(settingsPath(), j.settings);
    } catch (err) { warnUser('save', 'Could not save the session: ' + err.message); }
  }
  writing = false;
}
// On the way out, whatever is not on the disk yet is written straight away.
function flushSession() {
  const j = latestJob; if (!j || (!writing && !pendingJob)) return;
  pendingJob = null;
  try {
    if (j.mk !== null && j.mk !== mediaOnDisk && SES && SES.fire) { SF.writeSafe(mediaPath(), JSON.stringify(SES.fire.media || {})); mediaOnDisk = j.mk; }
    SF.writeSafe(settingsPath(), j.settings);
  } catch (err) { logLine('save', 'Could not save the session on exit: ' + err.message); }
}
app.on('will-quit', flushSession);

// Errors in the main process go to the log instead of a pop-up box in the middle of a show.
process.on('uncaughtException', (err) => warnUser('error', 'Internal error (written to the log): ' + ((err && err.stack) || err)));
process.on('unhandledRejection', (err) => logLine('error', 'Unhandled: ' + ((err && err.stack) || err)));

// ---------------------------------------------------------------- show safety: second start, sleep, crashed windows
app.on('second-instance', () => {
  const w = [win, launcher].find((x) => x && !x.isDestroyed());
  if (!w) return;
  if (w.isMinimized()) w.restore();
  w.show(); w.focus();
  logLine('start', 'A second start was ignored (Show Captain is already running)');
});

// Windows must not sleep or turn the screen off while timecode runs or the network remote is on.
const runStates = new Map();                       // webContents id -> 'running' | 'paused' | 'stopped'
let sleepBlock = null;
function updateSleepBlock() {
  const busy = [...runStates.values()].includes('running') || !!(remote && remote.server);
  const { powerSaveBlocker } = require('electron');
  if (busy && sleepBlock === null) { sleepBlock = powerSaveBlocker.start('prevent-display-sleep'); logLine('power', 'Sleep blocked while the show runs'); }
  else if (!busy && sleepBlock !== null) { powerSaveBlocker.stop(sleepBlock); sleepBlock = null; logLine('power', 'Sleep allowed again'); }
}
ipcMain.on('app:runState', (e, st) => {
  const id = e.sender.id;
  if (!runStates.has(id)) e.sender.once('destroyed', () => { runStates.delete(id); updateSleepBlock(); });
  runStates.set(id, String(st));
  updateSleepBlock();
});
app.whenReady().then(() => setInterval(updateSleepBlock, 5000));        // also follows the remote being switched on / off
const sleepBlocked = () => sleepBlock !== null;

// A window whose page crashes (out of memory, graphics driver, a bug) reloads itself and says so, instead of staying blank.
// The session is saved continuously, so it comes back as it was; timecode is stopped and has to be started again.
// After 3 crashes in a minute it stops trying, so a page that cannot start does not loop.
function guardWindow(bw, name, reloadFn) {
  const hits = [];
  bw.webContents.on('render-process-gone', (_e, d) => {
    const reason = d && d.reason;
    if (reason === 'clean-exit') return;
    logLine('crash', `${name} window stopped (${reason}, exit code ${d && d.exitCode})`);
    runStates.delete(bw.webContents.id); updateSleepBlock();
    const now = Date.now(); hits.push(now); while (hits.length && now - hits[0] > 60000) hits.shift();
    if (hits.length > 3) { warnUser('crash', `The ${name} window keeps stopping (${reason}); restart Show Captain`); return; }
    setTimeout(() => {
      if (bw.isDestroyed()) return;
      bw.webContents.once('did-finish-load', () => setTimeout(() => { if (!bw.isDestroyed()) bw.webContents.send('app:warn', `The ${name} window stopped unexpectedly and was reopened. Timecode was stopped: start it again if needed.`); }, 1500));
      try { reloadFn ? reloadFn() : bw.webContents.reload(); } catch (err) { logLine('crash', 'Reload failed: ' + err.message); }
    }, 500);
  });
  bw.webContents.on('unresponsive', () => logLine('hang', `${name} window not responding`));
  bw.webContents.on('responsive', () => logLine('hang', `${name} window responding again`));
}

function showHeld(w) { if (w && !w.isDestroyed() && w.__held) { w.__held = false; clearTimeout(w.__showTimer); w.show(); } }
// The main window keeps its state (maximized, size, position) across view switches and restarts
const winStatePath = () => path.join(app.getPath('userData'), 'window.json');
function readWinState() { try { return JSON.parse(fs.readFileSync(winStatePath(), 'utf8')) || {}; } catch (_) { return {}; } }
function writeWinState(w) {
  if (!w || w.isDestroyed() || w.isMinimized() || w.isFullScreen()) return;
  try { fs.writeFileSync(winStatePath(), JSON.stringify({ max: w.isMaximized(), bounds: w.getNormalBounds() })); } catch (_) { /* */ }
}
const WIN_ICON = process.platform === 'win32' ? { icon: path.join(__dirname, 'assets', 'icon-256.png') } : {};     // taskbar / title icon on Windows (Mac uses the .icns in the app bundle)
function createWindow(m) {
  mode = normMode(m) || 'timeline';
  const ws = readWinState(), wb = ws.bounds;
  const wbOk = wb && wb.width >= 600 && wb.height >= 400 && screen.getAllDisplays().some((d) => { const a = d.workArea; return wb.x < a.x + a.width - 60 && wb.x + wb.width > a.x + 60 && wb.y >= a.y - 10 && wb.y < a.y + a.height - 60; });
  win = new BrowserWindow({
    ...WIN_ICON,
    width: wbOk ? wb.width : 1440,
    height: wbOk ? wb.height : 920,
    ...(wbOk ? { x: wb.x, y: wb.y } : {}),
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#0d0f12',
    show: false,                           // shown once the page has applied its look (look:set below), so the old UI never flashes
    title: MODES[mode].title,
    autoHideMenuBar: true,
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 21 } } : {}),      // Mac: traffic lights inside our top bar
    ...(TBO ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#e6e9ee', height: 40 } } : {}),     // our top bar is the title bar; Windows draws min / max / close on it (AOT sits left of them)
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  const query = {};
  if (MODES[mode].view) query.view = MODES[mode].view;
  if (process.argv.includes('--sc-test')) query.test = '1';
  if (ONLY) query.only = ONLY;
  win.loadFile(path.join(__dirname, MODES[mode].dir, 'index.html'), { query });
  guardWindow(win, 'main');
  win.webContents.setVisualZoomLevelLimits(1, 1);          // Ctrl +/- and pinch zoom the timeline, never the whole window
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
  });
  win.on('minimize', () => {
    if (miniCfg.auto && !(mini && !mini.isDestroyed())) { miniAuto = true; openMini(); }   // like Teams / Zoom
  });
  const restored = () => { if (miniAuto) { miniAuto = false; closeMini('auto'); } };
  win.on('restore', restored);
  win.on('focus', restored);
  if (ws.max) win.maximize();
  const w0 = win; let wst = null;
  const seen = () => { if (!w0.isDestroyed()) w0.webContents.send('win:seen', w0.isVisible() && !w0.isMinimized()); };      // the page pauses its background video while nobody can see it
  for (const ev of ['hide', 'show', 'minimize', 'restore']) w0.on(ev, seen);
  const keepState = () => { clearTimeout(wst); wst = setTimeout(() => writeWinState(w0), 300); };
  w0.on('resize', keepState); w0.on('move', keepState); w0.on('maximize', keepState); w0.on('unmaximize', keepState);
  w0.on('close', () => { clearTimeout(wst); writeWinState(w0); });
  const me = win;
  me.__held = true;
  me.__waitUi = MODES[mode].dir === 'renderer';      // the Timeline / Surface page tells us when its first page is drawn (ui:ready)
  me.__showTimer = setTimeout(() => showHeld(me), 4000);      // safety: never stay hidden if the page fails to report its look
  me.on('close', (e) => { if (trayOn() && !quitting) { e.preventDefault(); me.hide(); trayHint(); } });      // closing the window hides it: timecode, Show window and remote keep running (see "tray" below)
  me.on('session-end', () => { quitting = true; });      // Windows log-off / shutdown must not be blocked by the hide above
  me.on('closed', () => { clearTimeout(me.__showTimer); if (win === me) { win = null; stopEngine(); closePop(); } closeMini('app'); });
  syncEngine();
}

// ---------------------------------------------------------------- Surface engine (remote keeps working in TC Cue)
// TC Cue is a different page that has no Surface. So while it is on screen, a hidden copy of the Surface page
// (renderer/index.html?engine=1) runs the Fire buttons for the iPad / browser remote. The remote server itself lives
// here in main and simply keeps running across view switches.
let engine = null;
let engineFire = null;                 // latest Surface state from the engine (JSON string)
let engineKnown = new Set();           // Surface states TC Cue may still hold: saving one of these is not a change
let engineDevices = null;
const engineCalls = new Map();
let engineCallId = 0;
function readSettings() { return readSettingsSafe(); }
function stopEngine() {
  const e = engine; engine = null; engineFire = null; engineKnown = new Set(); engineDevices = null;
  for (const done of engineCalls.values()) done({ ok: false, info: 'TC Cue closed' });
  engineCalls.clear();
  if (e && !e.isDestroyed()) e.destroy();
}
function startEngine() {
  stopEngine();                        // a fresh page (not reload) so the old one's last save can't overwrite the new project
  const st = readSettings() || {};
  engineFire = JSON.stringify(st.fire === undefined ? null : st.fire);
  engineKnown = new Set([engineFire]);
  engineDevices = JSON.stringify(st.devices === undefined ? null : st.devices);
  engine = new BrowserWindow({
    show: false, width: 1280, height: 800, title: 'Show Captain — Surface engine', skipTaskbar: true, focusable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  engine.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: Object.assign({ view: 'panel', engine: '1' }, process.argv.includes('--sc-test') ? { test: '1' } : {}) });
  const me = engine;
  me.on('closed', () => { if (engine === me) engine = null; });
  guardWindow(me, 'Surface engine', () => { if (engine === me) startEngine(); });
}
// The engine also runs the Surface's Schedule in TC Cue, so scheduled Surface buttons still fire there.
function schedNeeded(st) {
  const sc = st && st.fire && st.fire.schedule;
  return !!sc && sc.on !== false && Array.isArray(sc.items) && sc.items.some((e) => e && e.on !== false && (e.kind === 'cmds' ? Array.isArray(e.actions) && e.actions.length > 0 : !!e.target));
}
async function syncEngine() {
  if (mode !== 'cue') { stopEngine(); return; }
  const st = readSettings() || {};
  const r = st.remote && typeof st.remote === 'object' ? st.remote : {};
  let remoteOk = false;
  if (r.on) remoteOk = !!(await remote.start(Number(r.port) || 8088, r.pin)).ok;
  else await remote.stop();
  if (!remoteOk && !schedNeeded(st)) { stopEngine(); return; }
  if (mode === 'cue' && win && !win.isDestroyed()) startEngine();
}
const engineAlive = () => !!(engine && !engine.isDestroyed());
// Surface state changed in the engine (toggle ON / OFF, slider value from the iPad): keep it and tell TC Cue,
// so TC Cue's own saves and project files carry it.
ipcMain.on('engine:fire', (e, json) => {
  if (!engineAlive() || e.sender !== engine.webContents || typeof json !== 'string') return;
  engineFire = json; engineKnown.add(json);
  while (engineKnown.size > 20) engineKnown.delete(engineKnown.values().next().value);   // Panels can carry pictures: keep only recent states
  try {
    const cur = getSession();
    if (cur && typeof cur === 'object') { cur.fire = JSON.parse(json); storeSession(cur); }
  } catch (err) { warnUser('save', 'Could not save the session: ' + err.message); }
  if (win && !win.isDestroyed()) win.webContents.send('fire:sync', json);
});
// GO cue / transport actions on a Fire button: TC Cue plays the show, so it runs them.
ipcMain.handle('engine:cue', (e, step) => new Promise((resolve) => {
  if (!engineAlive() || e.sender !== engine.webContents || !win || win.isDestroyed()) return resolve({ ok: false, info: 'TC Cue is not open' });
  const id = ++engineCallId;
  const t = setTimeout(() => { engineCalls.delete(id); resolve({ ok: false, info: 'TC Cue did not answer' }); }, 5000);
  engineCalls.set(id, (r) => { clearTimeout(t); resolve(r); });
  win.webContents.send('engine:cue', { id, step });
}));
ipcMain.on('engine:cueDone', (_e, p) => {
  const done = p && engineCalls.get(p.id);
  if (!done) return;
  engineCalls.delete(p.id);
  done({ ok: !!p.ok, info: String(p.info || '') });
});

function openLauncher(switching) {
  if (launcher && !launcher.isDestroyed()) { launcher.focus(); return; }
  const parent = switching && win && !win.isDestroyed() ? win : null;
  // the start screen takes 60 % of the screen it opens on (never smaller than the layout needs)
  const wa = screen.getDisplayNearestPoint(parent ? parent.getBounds() : screen.getCursorScreenPoint()).workArea;
  const LW = Math.max(980, Math.min(wa.width, Math.round(wa.width * 0.6))), LH = Math.max(560, Math.min(wa.height, Math.round(wa.height * 0.6)));
  launcher = new BrowserWindow({
    ...WIN_ICON,
    width: LW, height: LH, useContentSize: true,
    resizable: false, maximizable: false, minimizable: !parent, fullscreenable: false,
    parent: parent || undefined, modal: !!parent, show: false,
    backgroundColor: '#0d0f12', title: 'Show Captain — choose mode', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  launcher.loadFile(path.join(__dirname, 'launcher', 'index.html'));
  // text size follows Windows display scaling by itself (no extra zoom): it looks like any other Windows app
  launcher.once('ready-to-show', () => { if (launcher && !launcher.isDestroyed()) launcher.show(); });
  const me = launcher;
  me.on('closed', () => { if (launcher === me) launcher = null; });
}

function startUp() {
  if (ONLY) { createWindow(ONLY); return; }
  const cli = cliMode();
  const pref = readModePref();
  if (cli && cli !== 'choose') createWindow(cli);
  else if (cli !== 'choose' && pref.remember) createWindow(pref.last);
  else openLauncher(false);
}

let pendingOpen = null;                 // a project picked on the start screen: '' = ask with the Open dialog, else a file path
ipcMain.handle('launch:recent', () => {      // recent projects (kept in the saved session), only files that still exist
  const st = readSettings() || {};
  return (Array.isArray(st.recent) ? st.recent : []).filter((r) => r && typeof r.path === 'string' && fs.existsSync(r.path)).slice(0, 10).map((r) => ({ path: r.path, name: String(r.name || path.basename(r.path)) }));
});
ipcMain.handle('launch:changelog', () => {     // the Version history table of the README: the same text for every build
  try {
    const rows = fs.readFileSync(path.join(__dirname, 'README.md'), 'utf8').split(/\r?\n/).filter((l) => /^\|\s*\d/.test(l)).map((l) => { const c = l.split('|'); return { v: (c[1] || '').trim(), text: c.slice(2, -1).join('|').trim() }; });
    return rows.reverse();
  } catch (_) { return []; }
});
ipcMain.handle('launch:takeOpen', () => { const p = pendingOpen; pendingOpen = null; return p; });
const docWins = {};
// The user guide (docs/manual.html) and the licences page (docs/licenses.html), each in a window of its own
const DOCS = { manual: { file: 'manual.html', title: 'User guide' }, licenses: { file: 'licenses.html', title: 'Licences' } };
// Chromium / Node.js licences: Electron puts LICENSES.chromium.html next to the app's .exe (inside the portable .exe too)
function chromiumLicenses() {
  const c = [path.join(path.dirname(process.execPath), 'LICENSES.chromium.html'), path.join(__dirname, 'node_modules', 'electron', 'dist', 'LICENSES.chromium.html')];
  return c.find((f) => fs.existsSync(f)) || null;
}
function openDoc(kind) {
  const d = DOCS[kind] || DOCS.manual;
  const cur = docWins[kind];
  if (cur && !cur.isDestroyed()) { if (cur.isMinimized()) cur.restore(); cur.focus(); return; }
  const f = path.join(__dirname, 'docs', d.file);
  if (!fs.existsSync(f)) { dialog.showErrorBox(d.title, 'The ' + d.title.toLowerCase() + ' file was not found next to the app.'); return; }
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const me = new BrowserWindow({
    width: Math.min(1100, Math.round(wa.width * 0.7)), height: Math.round(wa.height * 0.85), minWidth: 560, minHeight: 400,
    backgroundColor: '#ffffff', title: 'Show Captain — ' + d.title, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  docWins[kind] = me;
  me.setMenuBarVisibility(false);
  me.loadFile(f);
  me.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {}); return { action: 'deny' }; });
  me.webContents.on('will-navigate', (e, url) => {
    if (/\/chromium-licenses\.html$/i.test(url)) {      // the link on the licences page
      e.preventDefault();
      const c = chromiumLicenses();
      if (c) me.loadFile(c); else dialog.showErrorBox('Licences', 'LICENSES.chromium.html was not found next to the app.');
      return;
    }
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {}); }
  });
  me.on('closed', () => { if (docWins[kind] === me) delete docWins[kind]; });
}
const openManual = () => openDoc('manual');
ipcMain.on('app:manual', () => openManual());
ipcMain.on('app:licenses', () => openDoc('licenses'));
ipcMain.handle('app:about', () => { const pk = require('./package.json'); return { version: (pk.scLabel || pk.version) + (pk.scBuild ? ' · build ' + String(pk.scBuild).slice(0, 40) : '') }; });      // scBuild: run number + commit, stamped by the build workflow, so a test copy can be told apart
ipcMain.on('app:github', () => { shell.openExternal('https://github.com/vx-edgar').catch(() => {}); });      // only this one address
ipcMain.on('app:mail', () => { const pk = require('./package.json'), v = String(pk.scLabel || pk.version).replace(/[^\w .\-]/g, '').slice(0, 40); shell.openExternal('mailto:ednalla.92988@gmail.com?subject=' + encodeURIComponent('Show Captain bug (version ' + v + ')') + '&body=' + encodeURIComponent('Show Captain version: ' + v + '\n\nWhat happened:\n')).catch(() => {}); });      // bug reports: only this one address

// Update check (updater.js): looks at the GitHub Releases page for a newer full build. Installed Windows copy: downloads the Setup
// file and starts it (after the user said yes); portable .exe and Mac: only open the download page. No token, public repo only.
let upd = null, updFile = null, updBusy = false;
const updCanInstall = () => process.platform === 'win32' && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
async function updCheck() {
  if (ONLY) return { status: 'off' };      // one-view test builds never update
  if (process.argv.includes('--sc-test') && process.env.SC_UPDATE_FAKE) return JSON.parse(process.env.SC_UPDATE_FAKE);      // tests only
  try {
    const pk = require('./package.json'), U = require('./updater.js');
    upd = U.pickNewer(await U.fetchReleases((u, o) => net.fetch(u, o)), { version: pk.scLabel || pk.version, run: parseInt(String(pk.scBuild || ''), 10) || 0 });
    updFile = null;
    return upd ? { status: 'new', version: upd.version, run: upd.run, canInstall: updCanInstall() && !!upd.setup, size: upd.setup ? upd.setup.size : 0 } : { status: 'current' };
  } catch (err) { logLine('update', 'Check failed: ' + err.message); return { status: 'error', message: String(err.message || err) }; }
}
ipcMain.handle('update:check', () => updCheck());
ipcMain.handle('update:download', async (e) => {
  if (!upd || !upd.setup || !updCanInstall()) return { ok: false, message: 'No update to install' };
  if (updBusy) return { ok: false, message: 'Already downloading' };
  updBusy = true;
  try {
    updFile = await require('./updater.js').download((u, o) => net.fetch(u, o), upd.setup, path.join(app.getPath('temp'), 'show-captain-update'), (f) => { if (!e.sender.isDestroyed()) e.sender.send('update:progress', f); });
    return { ok: true };
  } catch (err) { logLine('update', 'Download failed: ' + err.message); return { ok: false, message: String(err.message || err) }; }
  finally { updBusy = false; }
});
ipcMain.handle('update:run', () => {
  if (!updFile || !fs.existsSync(updFile)) return { ok: false, message: 'Download first' };
  if ([...runStates.values()].includes('running')) return { ok: false, message: 'Timecode is running. Stop it first, then install.' };
  try { require('child_process').spawn(updFile, [], { detached: true, stdio: 'ignore' }).unref(); } catch (err) { return { ok: false, message: String(err.message || err) }; }
  logLine('update', 'Installer started: ' + updFile);
  setTimeout(() => app.quit(), 600);
  return { ok: true };
});
ipcMain.on('update:page', () => { if (upd && upd.page) shell.openExternal(upd.page).catch(() => {}); });
app.whenReady().then(() => !process.argv.includes('--sc-test') && setTimeout(async () => {      // quiet check shortly after start: only a status-bar line, never a pop-up
  const r = await updCheck();
  if (r.status === 'new' && win && !win.isDestroyed()) win.webContents.send('update:found', r);
}, 20000));
ipcMain.handle('mode:info', () => {
  const pref = readModePref();
  const st = readSettings() || {}, th = st.theme && typeof st.theme === 'object' ? st.theme : null;     // the start screen follows the saved theme / look
  return { current: win && !win.isDestroyed() ? mode : null, last: pref.last, remember: pref.remember, version: require('./package.json').scLabel || require('./package.json').version,
    theme: th, backdrop: st.ui && st.ui.backdrop === 'acrylic' ? 'acrylic' : 'mica' };
});
ipcMain.on('mode:change', () => { if (!ONLY) openLauncher(true); });          // "Start screen": the picker, over the current window
ipcMain.on('mode:cancel', () => { if (launcher && !launcher.isDestroyed()) launcher.close(); });
function goMode(m) {
  const old = win && !win.isDestroyed() ? win : null;
  if (old && MODES[mode].dir === MODES[m].dir) {                 // TC Timeline <-> Surface: same window, the renderer flips the page
    mode = m;
    old.setTitle(MODES[m].title);
    if (MODES[m].view) old.webContents.send('mode:view', MODES[m].view);
    return;
  }
  // The iPad / browser remote keeps running across views: in TC Cue a hidden Surface engine answers it (see syncEngine).
  // Stream Decks are let go with the Surface window; in TC Cue the engine (when the remote is on) takes them back.
  if (old && MODES[mode].dir === 'renderer') decks.setEnabled(false);
  writeWinState(old);                                             // the new window opens just like this one (maximized stays maximized)
  createWindow(m);                                                // new window first, so the app never has zero windows
  if (old) old.destroy();
}
// From the TC Cue / TC Timeline / Surface switch in the window (the renderer has saved its session first)
ipcMain.on('mode:go', (_e, m) => {
  m = normMode(m); if (!m) return;
  const pref = readModePref();
  writeModePref({ last: m, remember: pref.remember });
  goMode(m);
});
// From the start screen
ipcMain.on('mode:pick', (_e, o) => {
  const m = normMode(o && o.mode);
  if (!m) return;
  writeModePref({ last: m, remember: !!o.remember });
  pendingOpen = o && typeof o.open === 'string' ? o.open : null;
  const pick = launcher;
  const old = win && !win.isDestroyed() ? win : null;
  if (!old || mode !== m) {
    if (old && MODES[mode].dir !== MODES[m].dir) {                // reload into the other renderer: let it save its session first
      old.webContents.send('mode:save');
      setTimeout(() => { goMode(m); if (pick && !pick.isDestroyed()) pick.close(); if (win && !win.isDestroyed()) win.focus(); }, 250);
      return;
    }
    goMode(m);
  }
  if (pick && !pick.isDestroyed()) pick.close();
  if (win && !win.isDestroyed()) win.focus();
});

// Mac menu bar: the app menu, then the page's own File / Cue / Edit / View / Help (sent by preload.js from the in-window menus; choosing
// an item clicks the same button in the page), the text-editing commands, Cmd+F (Show full screen) and the Window menu with Cmd+W.
let macMenuKeyFn = null;
function buildMacMenu(groups) {
  const page = (gi, ii) => () => { if (win && !win.isDestroyed()) win.webContents.send('mac:menuclick', [gi, ii]); };
  const accel = (k) => { const m = /^((?:Ctrl|Shift|Alt)\s*\+\s*)+[A-Z0-9]$/i.exec(String(k).trim()); return m ? String(k).replace(/\s+/g, '').replace(/Ctrl/gi, 'Cmd').replace(/Alt/gi, 'Option') : undefined; };
  const items = (g, gi) => g.items.map((it, ii) => (it.sep ? [{ type: 'separator' }].concat(it.label ? [{ label: it.label, enabled: false }] : []) : [{ label: it.label, enabled: !it.off, click: page(gi, ii), accelerator: accel(it.key), registerAccelerator: false }])).flat();
  const byLabel = (l) => groups.findIndex((g) => g.label === l);
  const tpl = [{ role: 'appMenu' }];
  groups.forEach((g, gi) => {
    if (g.label === 'Edit') tpl.push({ label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }].concat(items(g, gi)) });
    else if (g.label === 'View') tpl.push({ label: 'View', submenu: items(g, gi).concat([{ type: 'separator' }, { label: 'Show full screen', accelerator: 'Cmd+F', click: () => macMenuKeyFn && macMenuKeyFn('f') }]) });
    else if (g.label === 'Help') return;
    else tpl.push({ label: g.label, submenu: items(g, gi) });
  });
  if (byLabel('Edit') < 0) tpl.push({ role: 'editMenu' });
  if (byLabel('View') < 0) tpl.push({ label: 'View', submenu: [{ label: 'Show full screen', accelerator: 'Cmd+F', click: () => macMenuKeyFn && macMenuKeyFn('f') }] });
  tpl.push({ role: 'window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { label: 'Close Window', accelerator: 'Cmd+W', click: () => macMenuKeyFn && macMenuKeyFn('w') }, { type: 'separator' }, { role: 'front' }] });
  const h = byLabel('Help'); if (h >= 0) tpl.push({ role: 'help', label: 'Help', submenu: items(groups[h], h) });
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}
ipcMain.on('mac:menu', (e, groups) => { if (process.platform === 'darwin' && win && !win.isDestroyed() && e.sender === win.webContents && Array.isArray(groups)) buildMacMenu(groups.slice(0, 12)); });

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    // macOS needs an app menu for Cmd+Q / Cmd+H, and an Edit menu for Cmd+C / Cmd+V / Cmd+A in text fields
    // Cmd+F / Cmd+W are our own menu items: macOS hands key equivalents to the menu first, and after the Show window goes full screen
    // (its own Space) the keyboard can stay with the main window, so a key handler on the Show window alone never sees them.
    const macKey = (k) => {
      const fw = BrowserWindow.getFocusedWindow();
      const act = require('./popkeys').macMenuKey(k, { popAlive: popAlive(), popKiosk, focusedIsPop: popAlive() && fw === pop });
      if (act === 'pop-enter') popSetKiosk(true);
      else if (act === 'pop-exit') popSetKiosk(false);
      else if (act === 'pop-close') { if (popKiosk) { popFull(pop, false); popKiosk = false; writePop({ kiosk: false }); } pop.close(); }
      else if (act === 'page' && fw && !fw.isDestroyed()) fw.webContents.send('menu:key', k);       // the page does what Cmd+F did before (Surface Edit: open Show full screen)
      else if (act === 'close-focused' && fw && !fw.isDestroyed()) fw.close();
    };
    macMenuKeyFn = macKey; buildMacMenu([]);
  } else {
    Menu.setApplicationMenu(null);
  }
  const allowed = new Set(['media', 'midi', 'midiSysex', 'audioCapture', 'local-fonts']);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));
  startUp();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) startUp(); else showMain(); });
  setupTray();
});

// ---------------------------------------------------------------- tray (Windows) / menu bar (Mac)
// Closing the main window only hides it. The window's page keeps the clock, timecode, Surface logic and the remote running, so the
// Show window and the iPad / web remote carry on. Quit is in the tray menu (Mac: also Cmd+Q). Tests (--sc-test) keep the old
// "close = quit" unless SC_TRAY_TEST is set.
let tray = null, quitting = false, trayHinted = false;
const trayOn = () => !process.argv.includes('--sc-test') || !!process.env.SC_TRAY_TEST;
app.on('before-quit', () => { quitting = true; });
function showMain() {
  const w = [win, launcher].find((x) => x && !x.isDestroyed());
  if (!w) { startUp(); return; }
  if (w.isMinimized()) w.restore();
  w.show(); w.focus();
}
function trayHint() {
  if (trayHinted || !tray || process.platform !== 'win32') return;
  trayHinted = true;
  try { tray.displayBalloon({ title: 'Show Captain is still running', content: 'Timecode, the Show window and the remote keep running. Click the tray icon to open the main window, or choose Quit there.' }); } catch (_) { /* older Windows */ }
}
async function trayQuit() {
  if ([...runStates.values()].includes('running')) {
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['Quit', 'Keep running'], defaultId: 1, cancelId: 1, title: 'Show Captain', message: 'Timecode is running.', detail: 'Quit Show Captain and stop it?' });
    if (r.response !== 0) return;
  }
  quitting = true; app.quit();
}
// Right-click (Mac: click) on the tray icon: our own small menu, because native menus cannot show the active mode in bold.
// Four modes (the active one bold), a line, then Exit.
let trayMenu = null;
function closeTrayMenu() { if (trayMenu && !trayMenu.isDestroyed()) trayMenu.close(); trayMenu = null; }
function openTrayMenu(over) {
  closeTrayMenu();
  const o = Object.assign({ mac: process.platform === 'darwin', light: !nativeTheme.shouldUseDarkColors, cur: mode, remote: !!(remote && remote.server) }, over || {});
  const W = 220, H = 7 * 32 + 8 + 2 * 9 + 2;
  const tb = o.bounds || (tray ? tray.getBounds() : { x: 0, y: 0, width: 16, height: 16 });
  const wa = screen.getDisplayNearestPoint({ x: tb.x, y: tb.y }).workArea;
  const below = tb.y < wa.y + wa.height / 2;                    // Mac menu bar: menu drops down; Windows taskbar: it opens upwards
  const x = Math.round(Math.min(Math.max(tb.x + tb.width / 2 - W / 2, wa.x + 4), wa.x + wa.width - W - 4));
  const y = Math.round(below ? tb.y + tb.height + 2 : tb.y - H - 2);
  const me = trayMenu = new BrowserWindow({ x, y, width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: true, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'tray-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  me.setAlwaysOnTop(true, 'pop-up-menu');
  me.loadFile(path.join(__dirname, 'tray-menu.html'), { query: { cur: o.cur, remote: o.remote ? '1' : '0', mac: o.mac ? '1' : '0', light: o.light ? '1' : '0' } });
  me.once('ready-to-show', () => { if (!me.isDestroyed()) { me.show(); me.focus(); } });
  me.on('blur', () => { if (!process.env.SC_TRAY_KEEP && !me.isDestroyed()) me.close(); });
  me.on('closed', () => { if (trayMenu === me) trayMenu = null; });
  return me;
}
function switchMode(m) {
  m = normMode(m); if (!m) return;
  const old = win && !win.isDestroyed() ? win : null;
  showMain();
  if (!old || mode === m) return;
  writeModePref({ last: m, remember: readModePref().remember });
  if (MODES[mode].dir !== MODES[m].dir) { old.webContents.send('mode:save'); setTimeout(() => { goMode(m); if (win && !win.isDestroyed()) win.focus(); }, 250); }      // the page saves its session first
  else goMode(m);
}
// Device map: a floating panel of the Surface page (TC Timeline / Surface / Schedule). From TC Cue: switch to Surface first, then open it.
let trayDevmap = false;
function trayDeviceMap() {
  if (!win || win.isDestroyed()) { showMain(); return; }
  if (MODES[mode].dir === 'renderer') { showMain(); win.webContents.send('tray:cmd', { devmap: true }); return; }
  trayDevmap = true; switchMode('panel');
}
// Remote on / off: the Surface page owns the setting (port, PIN, its panel); in TC Cue main keeps it in the session and starts it itself.
async function trayRemote(on) {
  if (!win || win.isDestroyed()) return;
  if (MODES[mode].dir === 'renderer') { win.webContents.send('tray:cmd', { remote: on }); return; }
  const s = getSession() || {};
  storeSession(Object.assign({}, s, { remote: Object.assign({ port: 8088, pin: '' }, s.remote, { on }) }));
  await syncEngine(); updateSleepBlock();
  if (win && !win.isDestroyed()) win.webContents.send('tray:cmd', { remote: on && !!remote.server });
}
ipcMain.on('tray:pick', (e, id) => {
  if (!trayMenu || trayMenu.isDestroyed() || e.sender !== trayMenu.webContents) return;
  closeTrayMenu();
  if (id === 'exit') trayQuit();
  else if (id === 'devmap') trayDeviceMap();
  else if (id === 'remote') trayRemote(!remote.server);
  else if (id) switchMode(id);
});
function setupTray() {
  if (!trayOn() || tray) return;
  try {
    const sz = process.platform === 'darwin' ? 18 : 32;
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon-256.png')).resize({ width: sz, height: sz }));
  } catch (err) { logLine('tray', 'No tray icon: ' + err.message); return; }
  tray.setToolTip('Show Captain');
  tray.on('right-click', (_e, bounds) => openTrayMenu({ bounds }));
  if (process.platform === 'darwin') tray.on('click', (_e, bounds) => openTrayMenu({ bounds }));
  else tray.on('click', showMain);
  if (process.env.SC_TRAY_TEST) app.__scTray = { openTrayMenu, switchMode, get menu() { return trayMenu; } };      // tests only
}

app.on('window-all-closed', () => {
  for (const s of sockets.values()) { try { s.sock.close(); } catch (_) { /* ignore */ } }
  app.quit();
});

// ---------------------------------------------------------------- UDP (Art-Net / OSC / text)
const sockets = new Map(); // key -> { sock, ready }

function broadcastOf(addr, mask) {
  const a = addr.split('.').map(Number);
  const m = mask.split('.').map(Number);
  return a.map((v, i) => (v & m[i]) | (~m[i] & 255)).join('.');
}

ipcMain.handle('net:list', () => {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' || a.family === 4) {
        out.push({ name, address: a.address, netmask: a.netmask, internal: a.internal, broadcast: broadcastOf(a.address, a.netmask) });
      }
    }
  }
  return out;
});

function getSocket(kind, local) {
  const key = kind + '|' + (local || '');
  let entry = sockets.get(key);
  if (entry) return entry;
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  entry = { sock, ready: false };
  sockets.set(key, entry);
  const report = (msg) => { if (win && !win.isDestroyed()) win.webContents.send('udp:error', msg); };
  const ready = () => { try { sock.setBroadcast(true); } catch (_) { /* ignore */ } entry.ready = true; const q = entry.pending || []; entry.pending = []; for (const m of q) rawSend(entry, m); };
  sock.on('error', (err) => { report(`${kind} socket: ${err.message}`); });
  const portWanted = kind === 'artnet' ? 6454 : 0;
  const bindTo = (port) => {
    try {
      sock.bind(port, local || undefined, ready);
    } catch (err) { report(`${kind} bind: ${err.message}`); }
  };
  // Art-Net nodes expect source port 6454 – fall back to an ephemeral port if it is taken.
  sock.once('error', (err) => {
    if (portWanted && !entry.ready && err.code === 'EADDRINUSE') {
      sockets.delete(key);
      try { sock.close(); } catch (_) { /* ignore */ }
      const s2 = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      const e2 = { sock: s2, ready: false };
      sockets.set(key, e2);
      s2.on('error', (er) => report(`${kind} socket: ${er.message}`));
      s2.bind(0, local || undefined, () => { try { s2.setBroadcast(true); } catch (_) { /* ignore */ } e2.ready = true; });
    }
  });
  bindTo(portWanted);
  return entry;
}

const { runStep } = require('./commands.js');
const { checkDevices } = require('./monitor.js');
const { RemoteServer, lanUrls } = require('./remote.js');
const toRenderer = (ch, payload) => {
  const to = engineAlive() ? engine : win;          // in TC Cue the hidden Surface engine fires the buttons
  if (to && !to.isDestroyed()) to.webContents.send(ch, payload);
};
const remote = new RemoteServer({
  press: (id, phase, wo, turn) => toRenderer('remote:press', Object.assign({ id, phase: phase === 'up' ? 'up' : 'down' }, wo ? { wo } : {}, turn ? { turn } : {})),
  slider: (id, value, final) => toRenderer('remote:slider', { id, value, final })
});
ipcMain.handle('remote:start', async (_e, o) => {
  const port = Number(o && o.port) || 8088;
  if (remote.server && remote.port === port) { remote.setPin(o && o.pin); return { ok: true, port, urls: lanUrls(port) }; }   // already serving (view switch): iPads stay connected
  await remote.stop();
  return remote.start(port, o && o.pin);
});
ipcMain.handle('remote:stop', async () => { await remote.stop(); return true; });
ipcMain.handle('remote:status', () => ({ on: !!remote.server, port: remote.port, clients: remote.count() }));
// Layout and button feedback come from whichever page runs the Surface; the clock comes from the window on screen.
const fromPanel = (e) => (engineAlive() ? e.sender === engine.webContents : !!(win && !win.isDestroyed() && e.sender === win.webContents));
const fromWin = (e) => !!(win && !win.isDestroyed() && e.sender === win.webContents);
ipcMain.on('remote:layout', (e, p) => { if (p && fromPanel(e)) remote.setLayout(p.layout, p.theme); });
ipcMain.on('remote:media', (e, p) => { if (p && typeof p === 'object' && fromPanel(e)) remote.setMedia(p); });   // Surface pictures for /media/<id>
ipcMain.on('remote:run', (e, p) => { if (fromWin(e)) remote.setRun(p); });
ipcMain.on('remote:event', (e, p) => {
  if (fromPanel(e) && p && p.type === 'devmap') remote.sticky('devmap', '', p.data);        // Device map: the latest picture is replayed to an iPad that connects later
  else if (fromPanel(e) && p && ['busy', 'result', 'value', 'page', 'monitor'].includes(p.type)) remote.event(p.type, p.data);
});
// ---------------------------------------------------------------- Look: Windows 11 (Mica) + accent colour
// Mica = the Windows 11 backdrop that takes a soft tint from the desktop wallpaper (Windows 11 22H2, build 22621, or newer).
const micaOk = () => process.platform === 'win32' && Number((os.release().split('.')[2]) || 0) >= 22621;
function hexAccent() {
  try { const a = systemPreferences.getAccentColor && systemPreferences.getAccentColor(); return /^[0-9a-f]{6}/i.test(a || '') ? '#' + a.slice(0, 6).toLowerCase() : ''; } catch (_) { return ''; }
}
ipcMain.handle('look:accent', () => hexAccent());
if (process.platform === 'win32' || process.platform === 'darwin') {
  systemPreferences.on('accent-color-changed', () => { const c = hexAccent(); for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('look:accent', c); });
}
ipcMain.on('ui:ready', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && w.__held) setTimeout(() => showHeld(w), 60); if (w && w === win && trayDevmap) { trayDevmap = false; setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send('tray:cmd', { devmap: true }); }, 300); } });
ipcMain.handle('look:set', (e, o) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w.isDestroyed() || !o) return { mica: false };
  const win11 = o.look === 'win11' || o.look === 'mac', bg = /^#[0-9a-f]{6}$/i.test(o.bg || '') ? o.bg : '#0d0f12';
  nativeTheme.themeSource = win11 ? (o.dark ? 'dark' : 'light') : 'system';     // title bar follows the look
  const mica = win11 && micaOk() && typeof w.setBackgroundMaterial === 'function';
  try {
    // macOS: no window vibrancy. A transparent window over live blur left ghost text and flicker in the top / bottom bars, so the Mac look draws solid colours.
    if (process.platform === 'darwin') { try { w.setVibrancy(null); } catch (_) { /* ignore */ } w.setBackgroundColor(bg); if (w.__held && !w.__waitUi) setTimeout(() => showHeld(w), 120); return { mica: false }; }
    if (mica) { w.setBackgroundColor('#00000000'); w.setBackgroundMaterial(o.backdrop === 'acrylic' ? 'acrylic' : 'mica'); }
    else { if (process.platform === 'darwin' && typeof w.setVibrancy === 'function') w.setVibrancy(null); if (typeof w.setBackgroundMaterial === 'function' && process.platform === 'win32') w.setBackgroundMaterial('none'); w.setBackgroundColor(bg); }
  } catch (_) { showHeld(w); return { mica: false }; }
  if (w.__held && !w.__waitUi) setTimeout(() => showHeld(w), 120);       // let the page paint in the new look first (Surface / Timeline wait for ui:ready: the right page must be showing)
  return { mica };
});
// ---------------------------------------------------------------- Pop-out Show window (PC)
// ▶ Show on the Surface opens the Surface in a window of its own, beside the main app: a normal window (move, resize,
// maximise, minimise) with an "Always on top" switch. It is the remote page, served to this PC only (remote.startLocal),
// so it always shows exactly what an iPad shows and presses go through the same path.
let pop = null;
const popFile = () => path.join(app.getPath('userData'), 'popout.json');
function readPop() { try { return JSON.parse(fs.readFileSync(popFile(), 'utf8')) || {}; } catch (_) { return {}; } }
function writePop(o) { try { fs.writeFileSync(popFile(), JSON.stringify(Object.assign(readPop(), o))); } catch (_) { /* ignore */ } }
const popAlive = () => !!(pop && !pop.isDestroyed());
function tellPanel(ch, p) { const to = engineAlive() ? engine : win; if (to && !to.isDestroyed()) to.webContents.send(ch, p); }
const MAC = process.platform === 'darwin';
let popKioskAt = 0;
const popFull = (w, on) => (MAC ? w.setSimpleFullScreen(on) : w.setKiosk(on));      // Windows: kiosk covers the taskbar; Mac: simple full screen
let popKiosk = false;                   // full-screen kiosk: covers the Windows taskbar and every other window
function popSetKiosk(on) {
  if (!popAlive()) return;
  if (MAC) {      // macOS: simple full screen (instant, no Space animation; a native transition ignores a second key press and can lose focus)
    if (Date.now() - popKioskAt < 600 && !!on !== popKiosk) return;
    popKioskAt = Date.now();
  }
  popKiosk = !!on;
  if (popKiosk) { popFull(pop, true); pop.setAlwaysOnTop(true, MAC ? 'floating' : 'screen-saver'); pop.focus(); pop.webContents.focus(); }
  else { popFull(pop, false); pop.setAlwaysOnTop(!!readPop().top, 'floating'); if (MAC) { pop.focus(); pop.webContents.focus(); } }
  writePop({ kiosk: popKiosk });
  pop.webContents.send('pop:kiosk', popKiosk);
}
function popSetTop(on) {
  if (!popAlive()) return;
  if (popKiosk) { writePop({ top: !!on }); pop.webContents.send('pop:top', !!on); return; }      // kiosk is above everything anyway
  pop.setAlwaysOnTop(!!on, 'floating');
  writePop({ top: !!on });
  pop.webContents.send('pop:top', !!on);
}
async function openPop() {
  if (popAlive()) { if (pop.isMinimized()) pop.restore(); pop.show(); pop.focus(); return { ok: true }; }
  const srv = await remote.startLocal();
  if (!srv.ok) return srv;
  const saved = readPop(), b = saved.bounds;
  const onScreen = b && screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 && b.y >= a.y - 10 && b.y < a.y + a.height - 40; });
  pop = new BrowserWindow(Object.assign({ width: 1024, height: 680 }, onScreen ? { x: b.x, y: b.y, width: b.width, height: b.height } : {}, {
    minWidth: 360, minHeight: 260, backgroundColor: '#0d0f12', title: 'Show Captain — Show', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'pop-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  }));
  guardWindow(pop, 'Show');
  const me = pop;
  me.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  me.webContents.on('will-navigate', (e) => e.preventDefault());
  me.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') me.webContents.toggleDevTools();
    const pk = process.platform === 'darwin' ? null : require('./popkeys').popKey(input, process.platform);      // Mac: the app menu handles Cmd+F / Cmd+W (see app.whenReady)      // Ctrl+F / Cmd+F: full screen on / off; Ctrl+W / Cmd+W: leave full screen, again: close
    if (pk === 'fullscreen') { e.preventDefault(); popSetKiosk(!popKiosk); }
    if (pk === 'close') { e.preventDefault(); if (popKiosk) popSetKiosk(false); else me.close(); }
  });
  me.loadURL(`http://127.0.0.1:${srv.port}/?pop=1&k=${srv.key}`);
  me.once('ready-to-show', () => { if (!me.isDestroyed()) { if (saved.max) me.maximize(); me.show(); } });
  me.webContents.on('did-finish-load', () => { if (!me.isDestroyed()) { me.setAlwaysOnTop(!!readPop().top, 'floating'); me.webContents.send('pop:top', !!readPop().top); if (readPop().kiosk) popSetKiosk(true); else me.webContents.send('pop:kiosk', false); } });
  me.on('restore', () => { if (popKiosk && !me.isDestroyed()) { popFull(me, true); me.setAlwaysOnTop(true, 'screen-saver'); } });      // back from the taskbar: full screen again
  let t = null;
  const keep = () => { clearTimeout(t); t = setTimeout(() => { if (!me.isDestroyed() && !me.isMinimized()) writePop(me.isMaximized() ? { max: true } : { max: false, bounds: me.getBounds() }); }, 300); };
  me.on('move', keep); me.on('resize', keep); me.on('maximize', keep); me.on('unmaximize', keep);
  me.on('closed', () => { if (pop === me) { pop = null; popKiosk = false; tellPanel('pop:state', { on: false }); } });
  tellPanel('pop:state', { on: true });
  return { ok: true };
}
function closePop() { if (popAlive()) pop.close(); }
ipcMain.handle('pop:open', async (e, kiosk) => { if (!fromWin(e)) return { ok: false }; const r = await openPop(); if (r && r.ok && kiosk) popSetKiosk(true); return r; });
ipcMain.on('pop:close', (e) => { if (fromWin(e)) closePop(); });
ipcMain.handle('pop:status', () => ({ on: popAlive() }));
ipcMain.on('clip:write', (_e, s) => { try { clipboard.writeText(String(s).slice(0, 60 * 1024 * 1024)); } catch (_) { /* ignore */ } });   // copy / paste between Show Captain windows and projects
ipcMain.handle('clip:read', () => { try { return clipboard.readText(); } catch (_) { return ''; } });
ipcMain.on('win:tbo?', (e) => { e.returnValue = !!(TBO && win && !win.isDestroyed() && e.sender === win.webContents); });
ipcMain.on('win:tbo', (e, p) => {      // the page tells us its top bar's height and colours, so min / max / close match it
  if (!TBO || !win || win.isDestroyed() || e.sender !== win.webContents || !p) return;
  const hex = (v, d) => (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(v)) ? v : d);
  try { win.setTitleBarOverlay({ color: hex(p.color, '#00000000'), symbolColor: hex(p.sym, '#e6e9ee'), height: Math.max(28, Math.min(64, Math.round(Number(p.h) || 40))) }); } catch (_) { /* older Windows */ }
});
let winTopPref = null;      // AOT: null until set in this run; kept across mode switches (TC Cue / TC Timeline / Surface)
ipcMain.on('win:top', (e, on) => { if (win && !win.isDestroyed() && e.sender === win.webContents) { winTopPref = !!on; win.setAlwaysOnTop(!!on, 'floating'); } });
ipcMain.handle('win:top?', () => winTopPref);   // Surface window stays above other windows
ipcMain.on('pop:top', (e, on) => { if (popAlive() && e.sender === pop.webContents) popSetTop(on); });
ipcMain.on('pop:kiosk', (e, on) => { if (popAlive() && e.sender === pop.webContents) popSetKiosk(on); });
ipcMain.on('pop:winctl', (e, act) => {      // the corner buttons of the full-screen Show window
  if (!popAlive() || e.sender !== pop.webContents) return;
  if (act === 'close') pop.close();
  else if (act === 'min') { pop.setAlwaysOnTop(false); popFull(pop, false); pop.minimize(); }       // full-screen windows will not minimise on Windows: leave full screen first (restoring from the taskbar goes back to it)
});
// ---------------------------------------------------------------- Stream Deck (USB)
const { DeckManager, modelList } = require('./streamdeck.js');
const decks = new DeckManager(toRenderer);
ipcMain.handle('deck:models', () => modelList());
ipcMain.handle('deck:status', () => decks.status());
ipcMain.on('deck:enable', (_e, on) => { decks.setEnabled(!!on); });
ipcMain.on('deck:retry', () => { decks.retry(); });
ipcMain.on('deck:draw', (_e, p) => { if (p && typeof p.serial === 'string') decks.draw(p.serial, p.ops); });
ipcMain.on('deck:brightness', (_e, p) => { if (p) decks.brightness(p.serial || '', p.value); });
app.on('before-quit', () => { stopEngine(); remote.stop(); decks.setEnabled(false); });
const ntp = require('./ntp.js');
const { execFile } = require('child_process');
ipcMain.handle('ntp:sync', async (_e, preferred) => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try { const r = await ntp.syncAuto(preferred, tz); return Object.assign({ ok: true, tz }, r); }
  catch (err) { return { ok: false, tz, error: err.message }; }
});
// Windows only: ask the OS time service to resync (needs the app to be run as administrator).
ipcMain.handle('ntp:setsystem', (_e, server) => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve({ ok: false, error: 'Setting the system clock is only supported on Windows.' });
  const srv = /^[A-Za-z0-9.\-]+$/.test(server || '') ? server : 'time.windows.com';
  execFile('w32tm', ['/config', `/manualpeerlist:${srv}`, '/syncfromflags:manual', '/update'], { windowsHide: true }, (e1, o1, se1) => {
    execFile('w32tm', ['/resync', '/force'], { windowsHide: true }, (e2, o2, se2) => {
      const out = String(o2 || se2 || o1 || se1 || '').trim();
      if (e2 || e1) resolve({ ok: false, error: /0x80070005|denied|access/i.test(out + (e2 ? e2.message : '')) ? 'Windows refused: restart Show Captain with “Run as administrator”.' : (out || (e2 && e2.message) || 'w32tm failed') });
      else resolve({ ok: true, info: out.split(/\r?\n/).pop() });
    });
  });
}));
ipcMain.handle('cmd:run', (_e, step) => runStep(step));
// Devices ▸ Companion modules (companion.js): modules run as child processes of the main process
const companion = require('./companion.js');
companion.setEmitter((ev) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('comp:event', ev); });
ipcMain.handle('comp:pick', async (e, kind) => {
  const owner = BrowserWindow.fromWebContents(e.sender) || win;
  const r = await dialog.showOpenDialog(owner, kind === 'file'
    ? { title: 'Add a Companion module package', properties: ['openFile'], filters: [{ name: 'Companion module package', extensions: ['tgz', 'gz'] }] }
    : { title: 'Add a Companion module folder (the one that holds companion/manifest.json)', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  try { return await companion.install(r.filePaths[0], path.join(app.getPath('userData'), 'companion-modules')); } catch (err) { return { error: String(err.message || err) }; }
});
ipcMain.handle('comp:sync', (_e, list) => { companion.sync(Array.isArray(list) ? list.slice(0, 64) : []).catch(() => {}); return companion.snapshot(); });
ipcMain.handle('comp:snapshot', () => companion.snapshot());
ipcMain.handle('comp:log', (_e, id) => companion.logOf(String(id)));
app.on('before-quit', () => companion.stopAll());
// Surface ▸ Monitor pane ▸ WATCHOUT timelines: live show + playback from WATCHOUT 7 directors (wo7.js)
const { WoHub } = require('./wo7.js');
const woSubs = new Set();
const wo = new WoHub((ch, snap) => {
  if (ch === 'wo:gone') { remote.sticky('woshow', snap.host, null); remote.sticky('wostate', snap.host, null); return; }
  for (const wc of woSubs) { if (wc.isDestroyed()) woSubs.delete(wc); else wc.send(ch, snap); }
  remote.sticky(ch === 'wo:show' ? 'woshow' : 'wostate', snap.host, snap);      // iPads draw the same monitor
});
ipcMain.on('wo:watch', (e, hosts) => {
  if (!fromPanel(e) && !fromWin(e)) return;
  woSubs.add(e.sender);
  e.sender.once('destroyed', () => { woSubs.delete(e.sender); if (!woSubs.size) wo.watch([]); });
  wo.watch(hosts);
});
ipcMain.handle('wo:cmd', (_e, o) => wo.cmd(o && o.host, o && o.id, o && o.act, o && o.time).catch((err) => ({ ok: false, error: String(err.message || err) })));
ipcMain.handle('wo:raw', (_e, o) => wo.raw(o && o.host).catch((err) => ({ error: String(err.message || err) })));
app.on('before-quit', () => wo.stopAll());
ipcMain.handle('mon:check', (_e, o) => checkDevices(o && o.devices, o && o.timeout));   // Surface ▸ Monitor pane
const { scanPjlink } = require('./pjscan.js');
ipcMain.handle('pj:scan', (_e, o) => scanPjlink({ password: o && typeof o.password === 'string' ? o.password.slice(0, 64) : '', timeout: o && o.timeout, hosts: o && Array.isArray(o.hosts) && process.argv.includes('--sc-test') ? o.hosts : undefined, port: o && process.argv.includes('--sc-test') ? o.port : undefined }));   // Devices ▸ Projectors ▸ Scan
const { scanDevices } = require('./devscan.js');
ipcMain.handle('dev:scan', (_e, o) => { const t = process.argv.includes('--sc-test') && o; return scanDevices({ timeout: o && o.timeout, hosts: t && Array.isArray(o.hosts) ? o.hosts : undefined, ports: t ? o.ports : undefined, artPort: t ? o.artPort : undefined, artTo: t ? o.artTo : undefined }); });   // Devices ▸ Find devices
ipcMain.handle('file:read', (_e, p) => {
  const st = fs.statSync(p);
  if (!st.isFile() || st.size > 200 * 1024 * 1024) throw new Error('file too large to analyse');
  return fs.readFileSync(p);
});

function rawSend(entry, msg) {
  const { kind, host, port, data } = msg;
  entry.sock.send(Buffer.from(data), Number(port), host, (err) => {
    if (err && win && !win.isDestroyed()) win.webContents.send('udp:error', `${kind} → ${host}:${port}: ${err.message}`);
  });
}
function udpSendMsg(msg) {
  try {
    const { kind, local, host, port, data } = msg;
    const entry = getSocket(kind, local);
    if (!entry.ready) { (entry.pending = entry.pending || []).push(msg); if (entry.pending.length > 50) entry.pending.shift(); return; }
    rawSend(entry, msg);
  } catch (err) {
    if (win && !win.isDestroyed()) win.webContents.send('udp:error', String(err.message || err));
  }
}
ipcMain.on('udp:send', (_e, msg) => udpSendMsg(msg));
// A direct line for the page's timecode sender worker (renderer/tcsend.js): Art-Net / OSC / UDP timecode frames come
// through it from the worker's own thread, so drawing in the window never holds them up. One line per page load.
ipcMain.on('udp:port', (e) => {
  const { port1, port2 } = new MessageChannelMain();
  port1.on('message', (m) => { if (m && m.data && typeof m.data === 'object') udpSendMsg(m.data); });
  port1.start();
  const wc = e.sender, close = () => { try { port1.close(); } catch (_) { /* closed */ } };
  wc.once('destroyed', close); wc.once('did-navigate', close);
  wc.postMessage('udp:port', null, [port2]);
});

// Drop cached sockets when the user changes interface so a stale bind isn't reused.
ipcMain.on('udp:reset', () => {
  for (const s of sockets.values()) { try { s.sock.close(); } catch (_) { /* ignore */ } }
  sockets.clear();
});

// ---------------------------------------------------------------- external timecode in: Art-Net ArtTimeCode (UDP 6454)
let chaseSock = null;
ipcMain.on('chase:artnet', (e, on) => {
  if (chaseSock) { try { chaseSock.close(); } catch (_) { /* ignore */ } chaseSock = null; }
  if (!on) return;
  const wc = e.sender;
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  chaseSock = sock;
  sock.on('error', (err) => { if (!wc.isDestroyed()) wc.send('chase:error', 'Art-Net timecode input: ' + err.message); });
  sock.on('message', (b) => {
    // "Art-Net\0", OpCode 0x9700 (little endian), version, filler, frames, seconds, minutes, hours, type
    if (b.length < 19 || b.toString('latin1', 0, 8) !== 'Art-Net\0' || b[8] !== 0x00 || b[9] !== 0x97) return;
    if (!wc.isDestroyed()) wc.send('chase:tc', { src: 'artnet', f: b[14], s: b[15], m: b[16], h: b[17] & 31, type: b[18] });
  });
  try { sock.bind(6454); } catch (err) { if (!wc.isDestroyed()) wc.send('chase:error', 'Art-Net timecode input: ' + err.message); }
});

// ---------------------------------------------------------------- files, dialogs, settings
const AUDIO_EXT = ['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'aif', 'aiff', 'wma', 'webm'];

ipcMain.handle('file:openAudio', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose an audio file',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: AUDIO_EXT }, { name: 'All files', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), url: pathToFileURL(p).href };
});

ipcMain.handle('file:openAudios', async () => {      // TC Cue playlist: several files at once
  const r = await dialog.showOpenDialog(win, {
    title: 'Add audio files to the playlist',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: AUDIO_EXT }, { name: 'All files', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths.length) return [];
  return r.filePaths.slice(0, 200).map((p) => ({ path: p, name: path.basename(p), url: pathToFileURL(p).href }));
});

ipcMain.handle('file:info', (_e, p) => {
  try {
    if (!p || !fs.existsSync(p)) return { exists: false };
    return { exists: true, path: p, name: path.basename(p), url: pathToFileURL(p).href };
  } catch (_) { return { exists: false }; }
});

ipcMain.handle('src:read', (_e, rel) => {
  const allowed = ['tc.js', 'renderer/ltc-worklet.js', 'renderer/ltc-in-worklet.js', 'renderer/tcsend-worker.js'];
  if (!allowed.includes(rel)) throw new Error('not allowed');
  return fs.readFileSync(path.join(__dirname, rel), 'utf8');
});

// Export: Excel (.xlsx) or CSV to share with other departments, or JSON to import back into Show Captain.
// arg = { json, table: { header, rows, widths, sheet }, name }  (older callers pass the JSON string only)
ipcMain.handle('cues:export', async (_e, arg) => {
  const p = typeof arg === 'string' ? { json: arg } : (arg || {});
  const base = String(p.name || 'cuelist').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'cuelist';
  const filters = p.table
    ? [{ name: 'Excel workbook (.xlsx)', extensions: ['xlsx'] }, { name: 'CSV, for any spreadsheet (.csv)', extensions: ['csv'] }, { name: 'Show Captain cue list, to import again (.json)', extensions: ['json'] }]
    : [{ name: 'Cue list (JSON)', extensions: ['json'] }];
  const r = await dialog.showSaveDialog(win, { title: 'Export cue list', defaultPath: base + (p.table ? '.xlsx' : '.json'), filters });
  if (r.canceled || !r.filePath) return false;
  const ext = path.extname(r.filePath).toLowerCase();
  try {
    if (p.table && ext === '.xlsx') fs.writeFileSync(r.filePath, require('./sheet.js').toXlsx(p.table));
    else if (p.table && ext === '.csv') fs.writeFileSync(r.filePath, require('./sheet.js').toCsv(p.table), 'utf8');
    else fs.writeFileSync(r.filePath, p.json || '', 'utf8');
  } catch (err) { return { error: err.message }; }
  return { path: r.filePath, kind: p.table && (ext === '.xlsx' || ext === '.csv') ? ext.slice(1) : 'json' };
});

ipcMain.handle('cues:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Import cue list',
    properties: ['openFile'],
    filters: [{ name: 'Cue list (JSON)', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePaths.length) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});

ipcMain.handle('settings:load', () => readSettingsSafe());

ipcMain.on('settings:save', (e, json) => {
  try {
    // TC Cue only knows part of the session: keep whatever it does not send (Fire page settings, presets, remote, layout …)
    let cur = null, inc = null;
    cur = getSession();
    try { inc = JSON.parse(json); } catch (_) { return; }
    const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    // The Surface view leaves the pictures out when they have not changed since its last save ("mediaRef"): use ours.
    if (obj(inc) && obj(inc.fire) && inc.fire.mediaRef !== undefined) {
      const have = obj(cur) && obj(cur.fire) ? cur.fire.media : null;
      if (have && mediaKey(have) === inc.fire.mediaRef) inc.fire.media = have;
      else { e.sender.send('settings:resend'); return; }       // we do not have those pictures: ask for a full save
      delete inc.fire.mediaRef;
    }
    let reloadEngine = false;
    if (engineAlive() && obj(inc) && win && !win.isDestroyed() && e.sender === win.webContents) {
      // TC Cue saving while the Surface engine runs: a Surface it already knows keeps the engine's latest state;
      // a new Surface or new devices (TC Cue opened another project) restart the engine on that project.
      const f = JSON.stringify(inc.fire === undefined ? null : inc.fire), d = JSON.stringify(inc.devices === undefined ? null : inc.devices);
      if (engineKnown.has(f)) { if (engineFire !== f) inc.fire = JSON.parse(engineFire); }
      else reloadEngine = true;
      if ('devices' in inc && d !== engineDevices) reloadEngine = true;
    }
    let ses = inc;
    if (obj(cur) && obj(inc)) {
      ses = Object.assign({}, cur, inc);
      if (obj(cur.ui) && obj(inc.ui)) ses.ui = Object.assign({}, cur.ui, inc.ui);
    }
    storeSession(ses);
    autosaveNote(ses);
    if (reloadEngine) startEngine();
  } catch (err) { warnUser('save', 'Could not save the session: ' + err.message); }
});

// AutoSave (like SketchUp): while the project has unsaved changes, a copy goes to AutoSave_<name>.edg next to it
// (a project never saved: Documents\Show Captain) every few minutes. It is removed when the project is saved,
// or when Show Captain closes with nothing unsaved.
const AUTOSAVE_MS = process.argv.includes('--sc-test') && Number(process.env.SC_AUTOSAVE_MS) > 0 ? Number(process.env.SC_AUTOSAVE_MS) : 3 * 60 * 1000;   // tests may shorten it
let autosaveTimer = null, autosaveSes = null, autosaveLast = '';
function autosaveNote(ses) {
  const pr = ses && ses.project;
  if (!pr || !pr.dirty) { autosaveSes = null; clearTimeout(autosaveTimer); autosaveTimer = null; return; }
  autosaveSes = ses;
  if (!autosaveTimer) autosaveTimer = setTimeout(autosaveNow, AUTOSAVE_MS);
}
function autosaveNow() {
  autosaveTimer = null;
  const ses = autosaveSes; if (!ses || !ses.project) return;
  const target = SF.autosavePath(ses.project.path, ses.project.name, projectsDir());
  try { SF.writeSafe(target, JSON.stringify(SF.projectFromSession(ses))); autosaveLast = target; logLine('autosave', target); }
  catch (err) { warnUser('autosave', 'AutoSave failed: ' + err.message); }
}
function autosaveDrop(...files) {
  clearTimeout(autosaveTimer); autosaveTimer = null; autosaveSes = null;
  for (const f of new Set([...files, autosaveLast].filter(Boolean))) { try { fs.unlinkSync(f); } catch (_) { /* not there */ } }
  autosaveLast = '';
}
app.on('before-quit', () => {
  const st = getSession();
  if (st && st.project && !st.project.dirty) autosaveDrop(SF.autosavePath(st.project.path, st.project.name, projectsDir()));
});

// ---------------------------------------------------------------- MX Master 4 haptics (through the Haptic Web Plugin in Logi Options+)
// The on/off switch is one app-wide setting kept in settings.json as "mxHaptic" (on unless turned off), so TC Cue, TC Timeline,
// the Surface and the Show window all follow it. Taps come from every Show Captain window on this PC (not from the web remote:
// whoever holds the iPad isn't holding the mouse).
const mxh = require('./mxhaptic');
function mxhSaved() { const j = getSession(); return !(j && j.mxHaptic === false); }
function mxhSave(on) {
  try {
    const j = getSession() || {};
    j.mxHaptic = !!on;
    storeSession(j);
  } catch (err) { warnUser('save', 'Could not save the session: ' + err.message); }
}
mxh.onStatus(() => { const st = mxh.status(); for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('mxh:status', st); });
ipcMain.on('mxh:tap', (_e, kind) => { mxh.tap(String(kind || 'tap').slice(0, 12)); });
ipcMain.handle('mxh:status', () => mxh.status());
ipcMain.on('mxh:help', () => { shell.openExternal('https://marketplace.logi.com/plugin/HapticWeb/en').catch(() => {}); });   // only this one address
ipcMain.handle('mxh:set', (_e, on) => { mxhSave(!!on); mxh.setEnabled(!!on); if (on) setTimeout(() => mxh.tap('test'), 400); return mxh.status(); });
app.whenReady().then(() => mxh.setEnabled(mxhSaved()));

// Start with Windows (offered when the Schedule is used). Logic and notes in autostart.js; the choice is kept in the session.
const autoTest = process.argv.includes('--sc-test') && !!process.env.SC_AUTOSTART_TEST;      // tests: a pretend Windows entry kept in a file, the real one is never touched
const fakeRun = path.join(app.getPath('userData'), 'fake-login-items.json');
const fakeApp = { isPackaged: true, getLoginItemSettings: ({ path: p }) => { try { return { openAtLogin: JSON.parse(fs.readFileSync(fakeRun, 'utf8')).includes(p) }; } catch (_) { return { openAtLogin: false }; } }, setLoginItemSettings: ({ openAtLogin, path: p }) => fs.writeFileSync(fakeRun, JSON.stringify(openAtLogin ? [p] : [])) };
const autoStart = require('./autostart.js')({ app: autoTest ? fakeApp : app, platform: autoTest ? 'win32' : process.platform, getSession, setSession: (j) => { try { storeSession(j); } catch (err) { warnUser('save', 'Could not save the session: ' + err.message); } }, exists: (p) => fs.existsSync(p) });
ipcMain.handle('autostart:state', () => autoStart.state());
ipcMain.handle('autostart:set', (_e, on) => autoStart.set(!!on));
ipcMain.handle('autostart:never', () => autoStart.neverAsk());
app.whenReady().then(() => { try { if (autoStart.heal()) logLine('startup', 'Start with Windows: the entry was pointing at an old place and now points at ' + autoStart.exe()); } catch (_) { /* never stops the app */ } });

// ---------------------------------------------------------------- projects (.edg; older .tcproj still open) and generic JSON files
const projectsDir = () => path.join(app.getPath('documents'), 'Show Captain');
const stripExt = (p) => path.basename(p).replace(/\.(edg|tcproj|json)$/i, '');
const PROJ_EXT = '.edg';

// "Save a copy": a dated copy next to the project (name_2026-11-27_0752.edg). The open project stays as it is.
const stampNow = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`; };
const copyName = (p, name) => (p ? stripExt(p) : String(name || 'Untitled')).replace(/[\\/:*?"<>|]+/g, '_').replace(/_\d{4}-\d{2}-\d{2}_\d{4}$/, '') + '_' + stampNow() + PROJ_EXT;
ipcMain.handle('project:save', async (_e, { path: p, json, name, saveAs, copy }) => {
  if (copy) {
    try { fs.mkdirSync(projectsDir(), { recursive: true }); } catch (_) { /* ignore */ }
    const r = await dialog.showSaveDialog(win, {
      title: 'Save a copy',
      defaultPath: path.join(p ? path.dirname(p) : projectsDir(), copyName(p, name)),
      filters: [{ name: 'Show Captain project', extensions: ['edg'] }]
    });
    if (r.canceled || !r.filePath) return null;
    const out = /\.edg$/i.test(r.filePath) ? r.filePath : r.filePath.replace(/\.(tcproj|json)$/i, '') + PROJ_EXT;
    SF.writeSafe(out, json);
    return { path: out, name: stripExt(out), copy: true };
  }
  // projects are saved as .edg; an older .tcproj / .json project is saved next to it as <name>.edg
  let target = p && !/\.edg$/i.test(p) ? p.replace(/\.(tcproj|json)$/i, '') + PROJ_EXT : p;
  if (!target || saveAs) {
    try { fs.mkdirSync(projectsDir(), { recursive: true }); } catch (_) { /* ignore */ }
    const safe = String(name || 'Untitled').replace(/[\\/:*?"<>|]+/g, '_');
    const r = await dialog.showSaveDialog(win, {
      title: 'Save project',
      defaultPath: target && saveAs ? target : path.join(projectsDir(), safe + PROJ_EXT),
      filters: [{ name: 'Show Captain project', extensions: ['edg'] }]
    });
    if (r.canceled || !r.filePath) return null;
    target = /\.edg$/i.test(r.filePath) ? r.filePath : r.filePath.replace(/\.(tcproj|json)$/i, '') + PROJ_EXT;
  }
  SF.writeSafe(target, json, { backup: SF.backupPath(target) });      // the version it replaces stays as "<name> (backup).edg"
  autosaveDrop(SF.autosavePath(target, name, projectsDir()), p ? SF.autosavePath(p, name, projectsDir()) : SF.autosavePath('', name, projectsDir()));
  logLine('save', target);
  return { path: target, name: stripExt(target) };
});

ipcMain.handle('project:open', async (_e, p) => {
  let target = p;
  if (!target) {
    try { fs.mkdirSync(projectsDir(), { recursive: true }); } catch (_) { /* ignore */ }
    const r = await dialog.showOpenDialog(win, {
      title: 'Open project',
      defaultPath: projectsDir(),
      properties: ['openFile'],
      filters: [{ name: 'Show Captain project', extensions: ['edg', 'tcproj', 'json'] }]
    });
    if (r.canceled || !r.filePaths.length) return null;
    target = r.filePaths[0];
  }
  if (!fs.existsSync(target)) return { error: 'File not found: ' + target };
  return { path: target, name: stripExt(target), json: fs.readFileSync(target, 'utf8') };
});

// Device map Print / Save PDF: the renderer builds a whole HTML page (renderer/devprint.js); a hidden window prints it.
// Footer (time stamp, show name, page numbers) goes in the page margin through the print options.
ipcMain.handle('print:html', async (_e, { html, pdf, name, footer, title }) => {
  const tmp = path.join(os.tmpdir(), `sc-print-${process.pid}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true, javascript: false } });
  try {
    await pw.loadFile(tmp);
    if (pdf) {
      const clean = (t) => String(t || '').replace(/[&<>]/g, '');
      const foot = `<div style="font:8px Segoe UI, -apple-system, sans-serif;color:#5f6368;width:100%;padding:0 12mm;display:flex;justify-content:space-between"><b style="color:#1b1b1b">${clean(footer)}</b><span>${clean(title)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
      const buf = await pw.webContents.printToPDF({ pageSize: 'A4', landscape: true, preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: foot });
      let target = process.argv.includes('--sc-test') && process.env.SC_PRINT_OUT;     // tests: no Save dialog
      if (!target) {
        const r = await dialog.showSaveDialog(win, { title: 'Save Device map as PDF', defaultPath: (name || 'Device map') + ' - Device map.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
        if (r.canceled || !r.filePath) return { ok: false, canceled: true };
        target = r.filePath;
      }
      fs.writeFileSync(target, buf);
      return { ok: true, path: target };
    }
    return await new Promise((resolve) => pw.webContents.print({ printBackground: true, landscape: true, header: String(title || ''), footer: String(footer || '') }, (ok, why) => resolve({ ok, canceled: !ok && why === 'cancelled', error: ok ? '' : why })));
  } catch (err) { return { ok: false, error: err.message }; }
  finally { if (!pw.isDestroyed()) pw.destroy(); fs.rm(tmp, { force: true }, () => {}); }
});

ipcMain.handle('json:save', async (_e, { title, defaultName, json }) => {
  const r = await dialog.showSaveDialog(win, { title, defaultPath: defaultName, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, json, 'utf8');
  return true;
});

ipcMain.handle('json:open', async (_e, { title }) => {
  const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths.length) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});

// ---------------------------------------------------------------- floating mini window (always on top)
const MINI_W = 444, MINI_H = 112, MINI_MIN_W = 330, MINI_MIN_H = 84;
const miniBoundsFile = () => path.join(app.getPath('userData'), 'mini-bounds.json');

function miniStartPosition() {
  try {
    const b = JSON.parse(fs.readFileSync(miniBoundsFile(), 'utf8'));
    if (Number.isFinite(b.x) && Number.isFinite(b.y)) {
      const ok = screen.getAllDisplays().some((d) => {
        const w = d.workArea;
        return b.x + 60 > w.x && b.x < w.x + w.width - 60 && b.y + 30 > w.y && b.y < w.y + w.height - 30;
      });
      if (ok) return { x: b.x, y: b.y, w: Number.isFinite(b.w) ? Math.max(MINI_MIN_W, Math.min(1600, b.w)) : MINI_W, h: Number.isFinite(b.h) ? Math.max(MINI_MIN_H, Math.min(900, b.h)) : MINI_H };
    }
  } catch (_) { /* first run */ }
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - MINI_W - 24, y: wa.y + 24, w: MINI_W, h: MINI_H };
}

function tellMain(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function openMini() {
  if (mini && !mini.isDestroyed()) { mini.showInactive(); return; }
  const pos = miniStartPosition();
  mini = new BrowserWindow({
    width: pos.w, height: pos.h, x: pos.x, y: pos.y, minWidth: MINI_MIN_W, minHeight: MINI_MIN_H,
    frame: false, transparent: true, hasShadow: false,
    resizable: true, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false,
    title: 'Show Captain — mini',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false
    }
  });
  guardWindow(mini, 'mini');
  mini.setAlwaysOnTop(true, 'screen-saver');          // stays above other windows, incl. full-screen apps
  if (process.platform === 'darwin') mini.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });   // macOS Spaces; without skipTransformProcessType Electron turns the app into a background app for a moment and the Mac menu bar stays on Finder
  mini.loadFile(path.join(__dirname, 'renderer', 'mini.html'));
  mini.once('ready-to-show', () => { if (mini && !mini.isDestroyed()) mini.showInactive(); });   // don't steal focus
  let moveTimer = null;
  mini.on('resize', () => mini.emit('move'));
  mini.on('move', () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!mini || mini.isDestroyed()) return;
      const [x, y] = mini.getPosition(), [w, h] = mini.getSize();
      try { fs.writeFileSync(miniBoundsFile(), JSON.stringify({ x, y, w, h })); } catch (_) { /* ignore */ }
    }, 300);
  });
  let closedBy = 'user';
  mini.on('closed', () => { mini = null; tellMain('mini:status', { open: false, by: closedBy }); });
  mini.__setClosedBy = (by) => { closedBy = by; };
  tellMain('mini:status', { open: true });
}

function closeMini(by) {
  if (mini && !mini.isDestroyed()) { mini.__setClosedBy(by || 'user'); mini.close(); }
}

ipcMain.on('mini:open', () => { miniAuto = false; openMini(); });
ipcMain.on('mini:close', () => { miniAuto = false; closeMini('user'); });
ipcMain.on('mini:config', (_e, cfg) => { if (cfg && typeof cfg.auto === 'boolean') miniCfg.auto = cfg.auto; });
ipcMain.on('mini:state', (_e, p) => { if (mini && !mini.isDestroyed()) mini.webContents.send('mini:state', p); });
ipcMain.on('mini:theme', (_e, p) => { if (mini && !mini.isDestroyed()) mini.webContents.send('mini:theme', p); });
// the mini window is moved by the page (a CSS drag region would swallow the double-click that opens the main window)
let miniDragFrom = null;
ipcMain.on('mini:drag', (_e, p) => {
  if (!mini || mini.isDestroyed() || !p) return;
  if (p.start) { miniDragFrom = mini.getPosition(); return; }
  if (!miniDragFrom) return;
  const dx = Math.round(Number(p.dx) || 0), dy = Math.round(Number(p.dy) || 0);
  mini.setPosition(miniDragFrom[0] + dx, miniDragFrom[1] + dy);
});
ipcMain.on('mini:action', (_e, action) => {
  if (action === 'show') {
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    return;
  }
  if (action === 'close') { miniAuto = false; closeMini('user'); return; }
  tellMain('mini:cmd', action);                         // play / pause / stop / toggle / ready
});
