'use strict';
// Start with Windows logic (autostart.js) with a pretend Electron app and registry:  node test/test-autostart.js
const makeAutoStart = require('../autostart.js');
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

function rig(o = {}) {
  const reg = new Map();                                   // the pretend Windows "Run" entries: path -> true
  let ses = o.ses || {};
  const app = { isPackaged: true, getLoginItemSettings: ({ path }) => ({ openAtLogin: reg.has(path) }), setLoginItemSettings: ({ openAtLogin, path }) => { if (o.fail) throw new Error('denied'); reg.clear(); if (openAtLogin) reg.set(path, true); } };
  const a = makeAutoStart({ app, platform: o.platform || 'win32', env: o.env || { PORTABLE_EXECUTABLE_FILE: 'D:\\Show\\Show-Captain.exe' }, execPath: 'C:\\Temp\\unpacked\\Show Captain.exe', getSession: () => ses, setSession: (j) => { ses = j; }, exists: o.exists });
  return { a, reg, ses: () => ses };
}

let r = rig();
let st = r.a.state();
check('Windows packaged app: offered, not on, not asked', st.supported && !st.on && !st.asked);
check('portable: points at the real .exe, not the temporary copy', st.path === 'D:\\Show\\Show-Captain.exe' && st.portable);
st = r.a.set(true);
check('turning on registers the real .exe', st.on && r.reg.has('D:\\Show\\Show-Captain.exe') && r.reg.size === 1);
check('and remembers choice, question answered, path', r.ses().autoStart === true && r.ses().autoStartAsked === true && r.ses().autoStartPath === 'D:\\Show\\Show-Captain.exe');
st = r.a.set(false);
check('turning off removes it but never asks again', !st.on && r.reg.size === 0 && st.asked && r.ses().autoStart === false);

r = rig(); r.a.neverAsk();
check('"Don\'t ask again" asks no more and registers nothing', r.a.state().asked && !r.a.state().on && r.reg.size === 0);

r = rig({ platform: 'linux' });
check('other systems: not offered, set does nothing', !r.a.state().supported && r.a.set(true).on === false && r.reg.size === 0);
r = rig({ platform: 'darwin' }); check('Mac: not offered', !r.a.state().supported);
r = rig(); r.a.set(true); r.a.heal();
check('heal with nothing changed does nothing', r.reg.size === 1);

// the .exe was moved: Windows still has the old path; user starts it from the new folder
r = rig(); r.a.set(true);
const moved = makeAutoStart({ app: { isPackaged: true, getLoginItemSettings: ({ path }) => ({ openAtLogin: r.reg.has(path) }), setLoginItemSettings: ({ openAtLogin, path }) => { r.reg.clear(); if (openAtLogin) r.reg.set(path, true); } }, platform: 'win32', env: { PORTABLE_EXECUTABLE_FILE: 'E:\\Backup\\Show-Captain.exe' }, execPath: 'x', getSession: () => r.ses(), setSession: () => {}, exists: () => false });
check('moved .exe is noticed', moved.state().moved === true && moved.state().on === false);
check('moved .exe: heal rewrites the Windows entry to the new place', moved.heal() === true && r.reg.has('E:\\Backup\\Show-Captain.exe') && r.reg.size === 1);

// user said no: heal never switches it on by itself
r = rig(); r.a.set(false); check('heal leaves a "no" alone', r.a.heal() === false && r.reg.size === 0);
r = rig(); check('heal on a fresh install does nothing', r.a.heal() === false && r.reg.size === 0);
// Windows refuses
r = rig({ fail: true }); st = r.a.set(true);
check('Windows refusing is reported, nothing saved as on', st.error === true && r.ses().autoStart === undefined);
// not packaged (npm start)
const dev = makeAutoStart({ app: { isPackaged: false }, platform: 'win32', env: {}, execPath: 'electron.exe', getSession: () => ({}), setSession: () => {} });
check('development run (not packaged) is never registered', !dev.supported());
process.exit(failed ? 1 : 0);
