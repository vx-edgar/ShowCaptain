'use strict';
// Packaged-build check for the macOS look (runs in npm test, so the build stops if any part is missing):
// mac.css is shipped and linked in every window, both renderers know the macOS presets and pick them by default on a Mac,
// the "already moved to the macOS look" flag is saved (a dropped flag let an old project theme win), and main.js gives the Mac
// window its traffic-light title bar.
const fs = require('fs'), path = require('path'), a = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const pkg = JSON.parse(R('package.json')), files = pkg.build.files;
a.ok(files.includes('renderer/**/*') && files.includes('renderer-basic/**/*') && files.includes('preload.js') && files.includes('popkeys.js'), 'mac.css / preload.js / popkeys.js are packaged');
a.ok(fs.existsSync(path.join(__dirname, '..', 'renderer', 'mac.css')), 'renderer/mac.css exists');
for (const f of ['renderer/index.html', 'renderer-basic/index.html', 'launcher/index.html']) a.ok(/mac\.css/.test(R(f)), f + ' links mac.css');
for (const f of ['renderer/app.js', 'renderer-basic/app.js']) {
  const s = R(f);
  a.ok(s.includes("'macOS Dark'") && s.includes("'macOS Light'"), f + ' has the macOS presets');
  a.ok(/mac: 'macOS'/.test(s), f + ' lists the macOS look');
  a.ok(/IS_MAC && !S\.ui\.macdefault/.test(s), f + ' picks the macOS look on a Mac');
  a.ok(/macdefault: false/.test(s), f + ' saves the macdefault flag');
  a.ok(/function platformTheme/.test(s), f + ' maps a stock Windows 11 project theme to macOS on a Mac');
  a.ok(/dataset\.flavor = 'mac'/.test(s), f + ' sets data-flavor="mac"');
}
for (const f of ['renderer/index.html', 'renderer-basic/index.html']) a.ok(/mackeys\.js/.test(R(f)), f + ' loads mackeys.js (Ctrl shortcuts work with Cmd on a Mac)');
a.ok(/macui\.js/.test(R('renderer/index.html')), 'renderer loads macui.js (one-row Mac title bar)');
const m = R('main.js');
a.ok(/titleBarStyle: 'hiddenInset'/.test(m), 'Mac window has the traffic lights in our top bar');
a.ok(/setSimpleFullScreen/.test(m) && /accelerator: 'Cmd\+F'/.test(m) && /accelerator: 'Cmd\+W'/.test(m), 'Mac Cmd+F / Cmd+W menu items');
a.ok(/buildMacMenu\(\[\]\)/.test(m) && /Menu\.setApplicationMenu\(Menu\.buildFromTemplate/.test(m), 'Mac menu bar is set at start');
// setVisibleOnAllWorkspaces without skipTransformProcessType makes the app a background app on macOS: its menu bar never shows (Finder's stays)
for (const c of m.match(/setVisibleOnAllWorkspaces\([^)]*\)/g) || []) a.ok(/skipTransformProcessType: true/.test(c), 'keeps the Mac menu bar: ' + c);
a.ok(!/app\.dock\.hide|setActivationPolicy\('accessory'\)/.test(m), 'the app is never hidden from the Dock / menu bar');
console.log('PASS mac-package');
