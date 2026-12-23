'use strict';
// Runs every app test (the ones that start the real app in Electron), one after another, and prints a summary.
//   node test/run-all.js              all app tests
//   node test/run-all.js 2/4          only the 2nd quarter (the build machine runs 4 quarters side by side)
//   node test/run-all.js panel-pages  only tests whose file name contains "panel-pages"
// Each test file names its own start flags in its header line ("electron --no-sandbox test/x.js --panel --sc-test").
// On Linux without a screen the tests run under xvfb-run. Tests run one at a time because many use fixed local ports.
// The quick tests (npm test) are plain Node scripts and are not run here.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const DIR = __dirname;
const TIMEOUT_MS = 150000;
const arg = process.argv[2] || '';
const shard = /^(\d+)\/(\d+)$/.exec(arg);

const all = fs.readdirSync(DIR).filter((f) => f.endsWith('.js') && f !== 'run-all.js' && !f.startsWith('_')).sort()
  .filter((f) => /require\(['"]electron['"]\)/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
let list = all;
if (shard) { const k = Number(shard[1]) - 1, n = Number(shard[2]); list = all.filter((_, i) => i % n === k); }
else if (arg) list = all.filter((f) => f.includes(arg));

function flagsOf(file) {
  const src = fs.readFileSync(path.join(DIR, file), 'utf8');
  const m = new RegExp('electron --no-sandbox test/' + file.replace(/[.]/g, '\\.') + '((?:[ \\t]+--[\\w-]+)*)').exec(src);
  return m ? m[1].trim().split(/\s+/).filter(Boolean) : [];
}

const electron = require('electron');            // path to the Electron binary when required from Node
const useXvfb = process.platform === 'linux' && !process.env.DISPLAY;

function runOne(file) {
  return new Promise((resolve) => {
    const args = ['--no-sandbox', path.join('test', file), ...flagsOf(file)];
    const cmd = useXvfb ? 'xvfb-run' : electron;
    const cargs = useXvfb ? ['-a', electron, ...args] : args;
    const t0 = Date.now();
    const p = spawn(cmd, cargs, { cwd: path.join(DIR, '..'), env: Object.assign({}, process.env, { ELECTRON_ENABLE_LOGGING: '' }), detached: process.platform !== 'win32' });      // own process group, so a stuck test can be killed with everything it started
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    let done = false;
    const finish = (code) => {
      if (done) return; done = true;
      clearTimeout(timer);
      const fails = out.split('\n').filter((l) => /^FAIL\b/.test(l));
      const ok = code === 0 && !fails.length;
      resolve({ file, ok, code, secs: Math.round((Date.now() - t0) / 1000), fails, out });
    };
    // a stuck test: kill the whole group (xvfb-run, Xvfb, electron) and do not wait for the pipes to close (an orphan holding them hung a whole build for 30 minutes)
    const timer = setTimeout(() => { out += '\n(stopped: no result after ' + TIMEOUT_MS / 1000 + ' s)'; try { process.kill(process.platform === 'win32' ? p.pid : -p.pid, 'SIGKILL'); } catch (_) { try { p.kill('SIGKILL'); } catch (__) {} } setTimeout(() => finish(1), 3000); }, TIMEOUT_MS);
    p.on('close', (code) => finish(code));
  });
}

(async () => {
  console.log(`Running ${list.length} of ${all.length} app tests${shard ? ' (part ' + arg + ')' : ''}\n`);
  const res = [];
  for (const f of list) {
    let r = await runOne(f);
    for (let t = 2; !r.ok && t <= 3; t++) {          // the build machine is slow to start Electron the first few times: try up to 3 times
      const again = await runOne(f);
      if (again.ok) { console.log(`PASS  ${f}  (${again.secs} s, passed on try ${t}; earlier: ${(r.fails[0] || 'exit ' + r.code).trim()})`); res.push(again); r = null; break; }
      r = again;
    }
    if (!r) continue;
    res.push(r);
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${f}  (${r.secs} s)`);
    if (!r.ok) {
      for (const l of r.fails.slice(0, 10)) console.log('      ' + l);
      if (!r.fails.length) console.log(r.out.split('\n').filter((l) => !/dbus|NODE_OPTION|ALSA|deprecated/.test(l)).slice(-12).map((l) => '      ' + l).join('\n'));
    }
  }
  const bad = res.filter((r) => !r.ok);
  console.log(`\n${res.length - bad.length} of ${res.length} app tests passed` + (bad.length ? `; failed: ${bad.map((r) => r.file).join(', ')}` : ''));
  process.exit(bad.length ? 1 : 0);
})();
