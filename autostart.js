'use strict';
// Start Show Captain with Windows (offered when the Schedule is used: a schedule only runs while the app is open).
// Pure logic with the Electron `app` handed in, so it can be tested without Windows (test/test-autostart.js).
//
// The portable .exe unpacks itself into a temporary folder, so process.execPath is NOT the file the user started:
// Windows must be pointed at PORTABLE_EXECUTABLE_FILE (the real .exe). If that .exe is moved or renamed, the Windows
// entry points at nothing; the next time Show Captain is started from its new place `heal()` rewrites the entry.
//
// What is remembered (in the session, settings.json): autoStart (the user's choice), autoStartAsked (the question was
// answered, never ask again), autoStartPath (the .exe we registered, to tell when the .exe has moved).
module.exports = function makeAutoStart({ app, platform = process.platform, env = process.env, execPath = process.execPath, getSession, setSession, exists = () => true }) {
  const exe = () => env.PORTABLE_EXECUTABLE_FILE || execPath;
  const supported = () => platform === 'win32' && (app.isPackaged || !!env.SC_AUTOSTART_TEST);
  const ses = () => { const s = getSession(); return s && typeof s === 'object' ? s : {}; };
  const put = (o) => setSession(Object.assign({}, ses(), o));
  const registered = (p) => { try { return !!app.getLoginItemSettings({ path: p }).openAtLogin; } catch (_) { return false; } };
  const write = (on, p) => app.setLoginItemSettings({ openAtLogin: !!on, path: p });

  function state() {
    const s = ses(), p = exe();
    return { supported: supported(), on: supported() && s.autoStart === true && registered(p), asked: s.autoStartAsked === true, path: p, portable: !!env.PORTABLE_EXECUTABLE_FILE, moved: s.autoStart === true && !!s.autoStartPath && s.autoStartPath !== p };
  }
  function set(on) {
    if (!supported()) return state();
    const p = exe(); on = !!on;
    try { write(on, p); } catch (_) { return Object.assign(state(), { error: true }); }
    put({ autoStart: on, autoStartAsked: true, autoStartPath: on ? p : undefined });
    return state();
  }
  function neverAsk() { put({ autoStartAsked: true }); return state(); }
  // At every start: the user wants it, but this .exe is not what Windows will start (moved, renamed, copied elsewhere).
  function heal() {
    const s = ses();
    if (!supported() || s.autoStart !== true) return false;
    const p = exe();
    if (registered(p)) { if (s.autoStartPath !== p) put({ autoStartPath: p }); return false; }
    if (s.autoStartPath && s.autoStartPath !== p && registered(s.autoStartPath) && exists(s.autoStartPath)) return false;   // another copy is still in place: leave it
    try { write(true, p); put({ autoStartPath: p }); return true; } catch (_) { return false; }
  }
  return { state, set, neverAsk, heal, exe, supported };
};
