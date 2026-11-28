'use strict';
// Logitech MX Master 4 haptics (the little motor in the mouse).
// Windows apps can't reach the motor directly: only Logi Options+ plugins can. This talks to the free "Haptic Web Plugin"
// (Logi Marketplace, open source, by Jasper M-W). It runs a tiny server on this PC only (127.0.0.1, port 41443, HTTPS with a
// certificate for local.jmw.nz). We keep one WebSocket open to it and send one byte per tap: the number of the tap style.
// We connect to 127.0.0.1 directly (with local.jmw.nz as the TLS name), so it works on a show network with no internet.
const tls = require('tls');
const crypto = require('crypto');

const HOST = '127.0.0.1', NAME = 'local.jmw.nz';
let PORT = 41443, CA = null;              // CA: tests only (their own certificate)
// The plugin's tap styles (its index table): 0 sharp_collision, 1 sharp_state_change, 2 knock, 3 damp_collision, 6 subtle_collision,
// 7 completed, 9 damp_state_change. Each Show Captain moment gets the one that feels closest to the Android tablet buzz.
const WAVE = {
  tap: 0,      // a Surface button press / release, a knob centre push
  tick: 6,     // one step of a slider or knob (rate limited below)
  go: 2,       // GO, and the Fire / Test buttons
  mode: 9,     // switching views, Edit / Show
  snap: 1,     // a Surface element lines up with an alignment guide while dragging
  test: 7      // the "Test tap" button in Settings
};
const GAP = { tick: 45, snap: 80 };          // ms between two taps of the same kind, so a fast slide never turns into a buzz

let on = false, sock = null, ready = false, connecting = false, retryAt = 0, insecure = false;
let status = 'off';                          // 'off' | 'connecting' | 'ok' | 'missing' (plugin not found)
const lastAt = {};
let onStatus = () => {};

function setStatus(s) { if (s !== status) { status = s; try { onStatus(s); } catch (_) { /* */ } } }

function drop() {
  ready = false; connecting = false;
  if (sock) { try { sock.destroy(); } catch (_) { /* */ } sock = null; }
}

function connect() {
  if (!on || sock || connecting || Date.now() < retryAt) return;
  connecting = true; setStatus('connecting');
  const key = crypto.randomBytes(16).toString('base64');
  let buf = Buffer.alloc(0), shook = false;
  const s = tls.connect({ host: HOST, port: PORT, servername: NAME, rejectUnauthorized: !insecure, timeout: 3000, ca: CA || undefined });
  sock = s;
  const fail = (err) => {
    if (sock !== s) return;
    // The plugin's certificate is checked normally. If it ever expires, the server still only listens on this PC (127.0.0.1)
    // and we only send it one byte, so try again once without the check rather than lose the taps.
    if (!shook && !insecure && err && /certificate|CERT_|self.signed|unable to verify/i.test(String(err.code || err.message))) insecure = true;
    drop(); retryAt = Date.now() + (status === 'ok' ? 1000 : 5000); setStatus(on ? 'missing' : 'off');
  };
  s.setNoDelay(true);
  s.on('secureConnect', () => {
    s.write(`GET /ws HTTP/1.1\r\nHost: ${NAME}:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
  });
  s.on('data', (d) => {
    if (shook) return;                         // the plugin sends nothing back after a tap; ignore anything else
    buf = Buffer.concat([buf, d]);
    const end = buf.indexOf('\r\n\r\n'); if (end < 0) { if (buf.length > 8192) fail(new Error('bad reply')); return; }
    const head = buf.slice(0, end).toString('latin1');
    if (!/^HTTP\/1\.1 101/.test(head)) { fail(new Error('no websocket')); return; }
    shook = true; ready = true; connecting = false; s.setTimeout(0); setStatus('ok');
  });
  s.on('timeout', () => fail(new Error('timeout')));
  s.on('error', fail);
  s.on('close', () => { if (sock === s) { drop(); retryAt = Date.now() + 1000; if (on) setStatus('missing'); } });
}

// One WebSocket frame: binary, final, masked (clients must mask), 1 byte of payload.
function frame(b) {
  const m = crypto.randomBytes(4);
  return Buffer.from([0x82, 0x81, m[0], m[1], m[2], m[3], (b & 0xff) ^ m[0]]);
}

function tap(kind) {
  if (!on) return false;
  const k = Object.prototype.hasOwnProperty.call(WAVE, kind) ? kind : 'tap';
  const now = Date.now(), gap = GAP[k] || 25;
  if (now - (lastAt[k] || 0) < gap) return false;
  lastAt[k] = now;
  if (!ready) { connect(); return false; }
  try { sock.write(frame(WAVE[k])); return true; } catch (_) { drop(); return false; }
}

function setEnabled(v) {
  on = !!v;
  if (on) { retryAt = 0; connect(); } else { drop(); setStatus('off'); }
}

// Keep trying in the background while it's on (Options+ can start after Show Captain), so the first tap isn't lost.
setInterval(() => { if (on && !sock) connect(); }, 5000).unref();

module.exports = {
  setEnabled, tap,
  status: () => ({ on, status }),
  onStatus: (cb) => { onStatus = typeof cb === 'function' ? cb : () => {}; },
  _wave: WAVE, _frame: frame,
  _test: (o) => { if (o.port) PORT = o.port; if (o.ca) CA = o.ca; }
};
