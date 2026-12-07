'use strict';
// Crash-safe saving (safefile.js):  node test/test-safefile.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const SF = require('../safefile.js');

let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-safe-'));
const f = path.join(dir, 'Gala.edg');

SF.writeSafe(f, '{"v":1}');
check('writes a new file', fs.readFileSync(f, 'utf8') === '{"v":1}');
SF.writeSafe(f, '{"v":2}', { backup: SF.backupPath(f) });
check('replaces it', fs.readFileSync(f, 'utf8') === '{"v":2}');
check('the replaced version is kept as "<name> (backup).edg"', fs.readFileSync(path.join(dir, 'Gala (backup).edg'), 'utf8') === '{"v":1}');
check('no temporary files left behind', fs.readdirSync(dir).sort().join('|') === 'Gala (backup).edg|Gala.edg', fs.readdirSync(dir));

// a process killed in the middle of writing a big file must leave the old file whole
const big = path.join(dir, 'Big.edg');
SF.writeSafe(big, JSON.stringify({ v: 'old' }));
const child = `const SF = require(${JSON.stringify(path.join(__dirname, '..', 'safefile.js'))}); const fs = require('fs');
  const real = fs.writeSync; fs.writeSync = (fd, buf) => { real(fd, buf.subarray(0, buf.length >> 1)); process.kill(process.pid, 'SIGKILL'); };
  SF.writeSafe(${JSON.stringify(big)}, JSON.stringify({ v: 'new', pad: 'x'.repeat(5e6) }));`;
spawnSync(process.execPath, ['-e', child]);
let whole = null; try { whole = JSON.parse(fs.readFileSync(big, 'utf8')); } catch (_) { /* damaged */ }
check('killed mid-save: the old project is still whole', whole && whole.v === 'old', whole);
SF.writeSafe(big, '{"v":"again"}');
check('the next save clears the cut-off temporary file', !fs.readdirSync(dir).some((n) => n.includes('.saving-')), fs.readdirSync(dir));

// settings: a damaged file falls back to the last good copy
const st = path.join(dir, 'settings.json');
fs.writeFileSync(st, '{"rateKey":"25","cues":[1]}');
check('start-up keeps a good copy', SF.keepGoodCopy(st) && fs.existsSync(st + '.bak'));
fs.writeFileSync(st, '{"rateKey":"25","cu');                 // half-written by an older version / a crash
const r = SF.readJsonSafe(st);
check('damaged settings: the last good copy is used', r.from === 'backup' && r.data.cues.length === 1, r);
check('damaged settings: start-up does not overwrite the good copy with it', SF.keepGoodCopy(st) === false && JSON.parse(fs.readFileSync(st + '.bak', 'utf8')).cues.length === 1);
check('nothing at all: null', SF.readJsonSafe(path.join(dir, 'none.json')).data === null);

// autosave names and the project part of a session
check('autosave next to the project', SF.autosavePath(f, 'Gala', '/docs') === path.join(dir, 'AutoSave_Gala.edg'));
check('autosave of an unsaved project goes to the projects folder', SF.autosavePath('', 'My: show', '/docs') === path.join('/docs', 'AutoSave_My_ show.edg'));
check('backup name for an older .tcproj', SF.backupPath(path.join(dir, 'Old.tcproj')) === path.join(dir, 'Old (backup).edg'));
const p = SF.projectFromSession({ rateKey: '25', cues: [], fire: { items: [] }, ui: { page: 'fire' }, themes: [], remote: { on: true }, project: { dirty: true } });
check('project part of a session leaves session-only settings out', JSON.stringify(Object.keys(p)) === JSON.stringify(['rateKey', 'cues', 'fire']), Object.keys(p));

fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? '\nFAILED' : '\nall safefile checks passed');
process.exit(failed ? 1 : 0);
