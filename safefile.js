'use strict';
/* Show Captain — crash-safe file writing (main process).
 * A file is never overwritten in place: the new content goes to a temporary file next to it, is flushed to the disk,
 * and only then replaces the old file in one step. A crash or power cut during a save leaves either the old file or
 * the new one, never a half-written one.
 * Projects also keep the previous saved version as "<name> (backup).edg" (like SketchUp's .skb), and while a project
 * has unsaved changes an "AutoSave_<name>.edg" copy is written next to it every few minutes (like SketchUp's AutoSave
 * file). The autosave file is removed again once the project is saved.
 * No Electron here, so it can be tested on its own (test/test-safefile.js).
 */
const fs = require('fs');
const path = require('path');

// Windows: a virus scanner, OneDrive or the search indexer can hold a file for a moment; try the swap a few times.
function sleepMs(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (_) { /* */ } }
function renameRetry(from, to) {
  let last = null;
  for (let i = 0; i < 6; i++) {
    try { fs.renameSync(from, to); return; } catch (err) { last = err; if (!['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) break; sleepMs(40 * (i + 1)); }
  }
  throw last;
}

// Write `data` to `target` safely. With opts.backup (a path), the file that was there is first copied to that path.
function writeSafe(target, data, opts = {}) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + '.saving-' + process.pid;
  // a temporary file left by a save that was cut off (crash, power cut) is no longer needed
  try { const base = path.basename(target) + '.saving-'; for (const n of fs.readdirSync(path.dirname(target))) if (n.startsWith(base) && !n.startsWith(base + process.pid)) fs.unlinkSync(path.join(path.dirname(target), n)); } catch (_) { /* */ }
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
    try { fs.fsyncSync(fd); } catch (_) { /* some network drives cannot flush; the swap below still protects the old file */ }
  } finally { fs.closeSync(fd); }
  try {
    if (opts.backup && fs.existsSync(target)) {
      try { fs.copyFileSync(target, opts.backup); } catch (_) { /* a backup that cannot be made must not stop the save */ }
    }
    renameRetry(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (_) { /* */ }
    throw err;
  }
}

// The same, without holding up the program while the disk works (the writing happens in the background).
async function writeSafeAsync(target, data) {
  const fsp = fs.promises;
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const tmp = target + '.saving-' + process.pid + 'b';         // not the same temporary file as a writeSafe() at the same time
  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
    try { await fh.sync(); } catch (_) { /* see writeSafe */ }
  } finally { await fh.close(); }
  let last = null;
  for (let i = 0; i < 6; i++) {
    try { await fsp.rename(tmp, target); return; } catch (err) { last = err; if (!['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) break; await new Promise((r) => setTimeout(r, 40 * (i + 1))); }
  }
  try { await fsp.unlink(tmp); } catch (_) { /* */ }
  throw last;
}

// Read and parse a JSON file; if it is missing or damaged, use "<file>.bak" (the last good copy) instead.
// Returns { data, from } where from is 'file', 'backup' or null (neither could be read).
function readJsonSafe(file) {
  for (const [p, from] of [[file, 'file'], [file + '.bak', 'backup']]) {
    try { const data = JSON.parse(fs.readFileSync(p, 'utf8')); if (data !== null && typeof data === 'object') return { data, from }; } catch (_) { /* try the next */ }
  }
  return { data: null, from: null };
}

// Keep "<file>.bak" as the last copy that could be read (done once at start-up, so it costs nothing during a show).
function keepGoodCopy(file) {
  try { JSON.parse(fs.readFileSync(file, 'utf8')); fs.copyFileSync(file, file + '.bak'); return true; } catch (_) { return false; }
}

const PROJ_RE = /\.(edg|tcproj|json)$/i;
const cleanName = (n) => String(n || 'Untitled').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120) || 'Untitled';
// "C:\Shows\Gala.edg" -> "C:\Shows\Gala (backup).edg"
function backupPath(projPath) { return path.join(path.dirname(projPath), path.basename(projPath).replace(PROJ_RE, '') + ' (backup).edg'); }
// "C:\Shows\Gala.edg" -> "C:\Shows\AutoSave_Gala.edg"; a project never saved goes in the given folder as AutoSave_<name>.edg
function autosavePath(projPath, name, fallbackDir) {
  if (projPath) return path.join(path.dirname(projPath), 'AutoSave_' + path.basename(projPath).replace(PROJ_RE, '') + '.edg');
  return path.join(fallbackDir, 'AutoSave_' + cleanName(name) + '.edg');
}

// The parts of a session that make up a project file (same list as projectPayload() in the views).
const PROJECT_KEYS = ['rateKey', 'manual', 'fileDeviceId', 'fileDeviceLabel', 'fileVolume', 'fileTrimMs', 'out', 'cues', 'timelines', 'tlActive', 'theme', 'fire', 'devices', 'selected', 'layouts'];
function projectFromSession(session) {
  const p = {};
  for (const k of PROJECT_KEYS) if (session && session[k] !== undefined) p[k] = session[k];
  return p;
}

module.exports = { writeSafe, writeSafeAsync, readJsonSafe, keepGoodCopy, backupPath, autosavePath, projectFromSession, PROJECT_KEYS };
