#!/usr/bin/env node
// Builds docs/licenses.html: Show Captain's own licence (LICENSE) plus the licence of every third-party package that
// goes into the app (Electron and the npm packages under "dependencies", with everything they pull in).
// Run it after `npm ci` (the Windows build does this before every build, so the page always matches what is shipped):
//   node tools/make-licenses.js           writes docs/licenses.html
//   node tools/make-licenses.js --check   also fails if docs/licenses.html is out of date
// Both stop with an error if a shipped package has no licence text, or a licence not on the OK list below.
// Chromium / Node.js (inside Electron) have their own long list, LICENSES.chromium.html, which Electron puts next to
// the app; the build also copies it next to the .exe. The page links to it.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'licenses.html');
const CHECK = process.argv.includes('--check');
// Licences that are fine to ship in a free app with just the notice (all "permissive"). Anything else stops the build
// so a person looks at it first (for example GPL, which would change what Show Captain must share).
const OK = new Set(['MIT', 'X11', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Apache-2.0', 'Zlib', 'IJG']);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const readIf = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').trim(); } catch (_) { return null; } };
function licenceFiles(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  return names.filter((n) => /^(licen[cs]e|copying|notice)/i.test(n)).sort();
}
// node-hid offers its bundled hidapi under a choice of licences; Show Captain takes the BSD one.
const PICK = { 'node-hid': ['LICENSE-bsd.txt'] };

function prodPackages() {
  let out;
  try { out = execSync('npm ls --omit=dev --all --json', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { out = e.stdout; }                 // npm ls exits non-zero on small tree warnings; the list is still there
  const tree = JSON.parse(out);
  const seen = new Map();
  const walk = (deps) => {
    for (const [name, d] of Object.entries(deps || {})) {
      const key = name + '@' + d.version;
      if (!seen.has(key)) seen.set(key, { name, version: d.version });
      walk(d.dependencies);
    }
  };
  walk(tree.dependencies);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function entry(name, dir, note) {
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lic = typeof pj.license === 'string' ? pj.license : (pj.license && pj.license.type) || (Array.isArray(pj.licenses) ? pj.licenses.map((l) => l.type).join(' OR ') : '');
  const files = PICK[name] || licenceFiles(dir);
  let text = files.map((f) => readIf(path.join(dir, f))).filter(Boolean).join('\n\n');
  // some packages ship no licence file: use the MIT text we keep in licenses/<name> (the package declares MIT in its package.json)
  if (!text) text = readIf(path.join(ROOT, 'licenses', name.replace(/^@/, '').replace('/', '-'), 'LICENSE')) || '';
  const home = typeof pj.repository === 'string' ? pj.repository : (pj.repository && pj.repository.url) || pj.homepage || '';
  return { name, version: pj.version, license: lic, text, home: home.replace(/^git\+/, '').replace(/\.git$/, ''), note };
}

const problems = [];
const items = [];
const el = path.join(ROOT, 'node_modules', 'electron');
if (fs.existsSync(el)) items.push(entry('electron', el, 'The app framework. It contains Chromium and Node.js, whose own licences are listed in the separate Chromium licences page (link above).'));
else problems.push('electron is not installed (run npm ci first)');
for (const p of prodPackages()) {
  const it = entry(p.name, path.join(ROOT, 'node_modules', p.name));
  if (p.name === 'node-hid') it.note = 'Includes hidapi, which offers a choice of licences; Show Captain uses it under the BSD licence below.';
  items.push(it);
  if (p.name === '@julusian/jpeg-turbo') {
    const lj = path.join(ROOT, 'licenses', 'libjpeg-turbo');
    items.push({ name: 'libjpeg-turbo', version: '(built into @julusian/jpeg-turbo)', license: 'IJG AND BSD-3-Clause AND Zlib', home: 'https://github.com/libjpeg-turbo/libjpeg-turbo',
      note: 'This software is based in part on the work of the Independent JPEG Group.',
      text: [readIf(path.join(lj, 'LICENSE.md')), readIf(path.join(lj, 'README.ijg-legal.txt'))].filter(Boolean).join('\n\n') });
  }
}
for (const it of items) {
  if (!it.text) problems.push(`${it.name} ${it.version}: no licence text found`);
  const parts = String(it.license).replace(/[()]/g, ' ').split(/\s+(?:OR|AND)\s+|\s+/).filter(Boolean);
  if (!parts.length || !parts.every((x) => OK.has(x))) problems.push(`${it.name} ${it.version}: licence "${it.license}" needs a look before shipping`);
}

const own = readIf(path.join(ROOT, 'LICENSE')) || '';
const version = (() => { const pj = require(path.join(ROOT, 'package.json')); return pj.scLabel || pj.version; })();
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Show Captain licences</title>
<!-- Made by tools/make-licenses.js. Do not edit by hand: run "node tools/make-licenses.js" again. -->
<style>
:root{--bg:#f6f7f9;--card:#fff;--fg:#1b1e23;--mut:#5b6370;--line:#dde1e7;--acc:#0a6cd6}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#121418;--card:#1b1e24;--fg:#e8eaee;--mut:#9aa3b0;--line:#2c313a;--acc:#5aa7ff}}
:root[data-theme="dark"]{--bg:#121418;--card:#1b1e24;--fg:#e8eaee;--mut:#9aa3b0;--line:#2c313a;--acc:#5aa7ff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 "Segoe UI Variable","Segoe UI",system-ui,sans-serif}
main{max-width:900px;margin:0 auto;padding:28px 16px 80px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 8px}h3{font-size:15px;margin:0}
.mut{color:var(--mut)}a{color:var(--acc)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px;margin:10px 0}
details summary{cursor:pointer;list-style:revert}
pre{white-space:pre-wrap;word-break:break-word;font:12.5px/1.45 Consolas,"Cascadia Mono",monospace;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:10px;margin:8px 0 0;max-height:none}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line)}
</style>
</head>
<body>
<main>
<h1>Show Captain licences</h1>
<p class="mut">Version ${esc(version)}</p>

<h2>Show Captain</h2>
<div class="card">
<p>Show Captain is made by Edgar Pulido and shared under the MIT License. In short: anyone may use, copy and share it for free, and it comes <b>with no warranty of any kind</b>. You use it at your own risk.</p>
<pre>${esc(own)}</pre>
</div>

<h2>Third-party software</h2>
<p>Show Captain is built with the open-source software below. Each part keeps its own licence, shown here as its authors ask.
Electron also contains Chromium and Node.js, which have their own long list of licences: <a href="chromium-licenses.html">open the Chromium licences</a>
(the same list is in the file <b>LICENSES.chromium.html</b> next to the app).</p>
<table><tr><th>Part</th><th>Version</th><th>Licence</th></tr>
${items.map((it) => `<tr><td><a href="#${esc(it.name.replace(/[^\w-]/g, '_'))}">${esc(it.name)}</a></td><td>${esc(it.version)}</td><td>${esc(it.license)}</td></tr>`).join('\n')}
</table>
${items.map((it) => `<div class="card" id="${esc(it.name.replace(/[^\w-]/g, '_'))}"><h3>${esc(it.name)} <span class="mut">${esc(it.version)} · ${esc(it.license)}</span></h3>
${it.home ? `<p class="mut">${esc(it.home)}</p>` : ''}${it.note ? `<p>${esc(it.note)}</p>` : ''}
<details><summary>Licence text</summary><pre>${esc(it.text || '(missing)')}</pre></details></div>`).join('\n')}

<h2>Thanks to</h2>
<div class="card"><ul>
<li><b>Electron, Chromium and Node.js</b>: the open-source base Show Captain runs on.</li>
<li><b>Julian Waller and the Stream Deck library contributors</b>: @elgato-stream-deck, used for Stream Deck support (MIT).</li>
<li><b>Bitfocus Companion and its module authors</b>: their free, open-source (MIT) modules showed how to talk to NovaStar, PixelHue, WATCHOUT 7, grandMA2, grandMA3, ChamSys MagicQ and Avolites Titan. No code from these modules is included in Show Captain; only the device facts (ports and command words) were used.</li>
<li><b>The novastar-coex library authors</b>: details of the NovaStar COEX (MX series) API (MIT). The library itself is not included.</li>
<li><b>Logitech</b>: the free Haptic Web Plugin, used for MX Master 4 haptics (installed separately in Logi Options+, not included).</li>
<li><b>Device makers who publish their control protocols</b>: Dataton, Resolume, Hive, Analog Way, Barco, PixelHue, IDK, Lightware, NovaStar, MA Lighting, ChamSys, Avolites, and JBMIA for PJLink.</li>
</ul></div>

<h2>Trademarks</h2>
<p>WATCHOUT is a trademark of Dataton; Resolume of Resolume; Hive of Hive; Stream Deck and Elgato of Corsair; Bitfocus Companion of Bitfocus;
PJLink of JBMIA; Logitech, Logi, MX Master and Logi Options+ of Logitech; NovaStar, Analog Way, Barco, PixelHue, IDK, Lightware, MA Lighting, ChamSys, Avolites
and other names of their owners; Windows of Microsoft; Electron of the OpenJS Foundation. Show Captain is not made, endorsed or supported by any of them.</p>
</main>
</body>
</html>
`;

if (problems.length) {
  console.error('Licence check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
if (!CHECK) { fs.writeFileSync(OUT, html); console.log(`Wrote ${path.relative(ROOT, OUT)} (${items.length} parts).`); }
else {
  const cur = readIf(OUT);
  if (cur !== html.trim()) { console.error('docs/licenses.html is out of date: run node tools/make-licenses.js'); process.exit(1); }
  console.log(`Licences OK (${items.length} parts).`);
}
