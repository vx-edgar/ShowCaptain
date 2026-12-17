'use strict';
// Remote control surface: serves the Fire page to any browser on the network (iPad, phone, laptop).
// Plain HTTP + Server-Sent Events (works on every browser, no extra packages).
//   GET  /                 the touch page
//   GET  /api/events       live stream: hello, layout, run, value, busy, result
//   POST /api/press        {id}                      -> asks the app to fire that button
//   POST /api/slider       {id, value, final}        -> asks the app to move a slider
// Optional PIN (query ?k= for the stream, header x-pin for requests). POSTs also need header x-sc: 1,
// which browsers will not send cross-site without a CORS preflight (we never answer one) — so other web pages can't fire buttons.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PAGE = path.join(__dirname, 'remote', 'index.html');
const DEVMAP = path.join(__dirname, 'renderer', 'devmap.js'), DEVMAPCSS = path.join(__dirname, 'renderer', 'devmap.css');       // Device map drawing, shared with the Surface
const WOTL = path.join(__dirname, 'renderer', 'wo-tl.js');        // WATCHOUT timeline monitor drawing, shared with the Surface
const W11CSS = path.join(__dirname, 'remote', 'win11-remote.css');   // Windows 11 look of the remote page
const ICONS = path.join(__dirname, 'renderer', 'icons.js');       // AV icon set shared with the Surface
const PTRANS = path.join(__dirname, 'renderer', 'ptrans.js');   // Surface page transitions, shared with the Surface
const TICKER = path.join(__dirname, 'renderer', 'ticker.js');   // scrolling long names, shared with the Surface
const LOCK = path.join(__dirname, 'renderer', 'lock.js');         // lock cover with slide to unlock, shared with the Surface

function lanUrls(port) {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family === 'IPv4' && !n.internal) out.push({ name, url: `http://${n.address}:${port}/` });
    }
  }
  return out;
}
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

class RemoteServer {
  constructor(handlers) {
    this.h = handlers || {};              // { press(id) , slider(id, value, final) }
    this.server = null;
    this.clients = new Set();
    this.snap = { layout: null, theme: null, run: null, sticky: {} };
    this.media = new Map();
    this.pin = '';
    this.port = 0;
    this.local = null;                     // second listener on 127.0.0.1 only, for the pop-out Show window on this PC
    this.localPort = 0;
    this.localKey = '';
  }
  // the pop-out Show window loads the remote page from here: this PC only, a random key instead of the PIN,
  // and it works whether or not the network remote is on
  startLocal() {
    return new Promise((resolve) => {
      if (this.local) return resolve({ ok: true, port: this.localPort, key: this.localKey });
      this.localKey = crypto.randomBytes(18).toString('hex');
      const srv = http.createServer((q, r) => this._handle(q, r, true));
      srv.on('error', (err) => { this.local = null; resolve({ ok: false, error: err.message }); });
      srv.listen(0, '127.0.0.1', () => { this.local = srv; this.localPort = srv.address().port; resolve({ ok: true, port: this.localPort, key: this.localKey }); });
    });
  }
  start(port, pin) {
    return new Promise((resolve) => {
      if (this.server) return resolve({ ok: true, port: this.port, urls: lanUrls(this.port) });
      this.pin = pin ? String(pin) : '';
      const srv = http.createServer((q, r) => this._handle(q, r));
      srv.on('error', (err) => { this.server = null; resolve({ ok: false, error: err.code === 'EADDRINUSE' ? `Port ${port} is already in use — pick another port.` : err.message }); });
      srv.listen(port, '0.0.0.0', () => { this.server = srv; this.port = srv.address().port; resolve({ ok: true, port: this.port, urls: lanUrls(this.port) }); });
    });
  }
  stop() {
    return new Promise((resolve) => {
      for (const c of [...this.clients]) { if (c._scLocal) continue; try { c.end(); } catch (_) { /* */ } this.clients.delete(c); }
      if (!this.server) return resolve();
      const s = this.server; this.server = null;
      s.close(() => resolve());
      if (s.closeAllConnections) s.closeAllConnections();
    });
  }
  count() { let n = 0; for (const c of this.clients) if (!c._scLocal) n++; return n; }

  setPin(pin) { this.pin = pin ? String(pin) : ''; }
  // ---- data pushed from the app
  setLayout(layout, theme) { this.snap.layout = layout; this.snap.theme = theme; this._send('layout', { layout, theme }); }
  // pictures used by the Surface (page backgrounds, Graphic elements): { id: dataURL }
  setMedia(map) {
    const out = new Map();
    for (const [id, data] of Object.entries(map || {})) {
      const m = typeof data === 'string' && /^data:(image\/(?:png|jpeg|webp|svg\+xml)|video\/(?:mp4|webm));base64,/.exec(data);
      if (m && /^[\w-]{1,24}$/.test(id)) out.set(id, { type: m[1], buf: Buffer.from(data.slice(m[0].length), 'base64') });
    }
    this.media = out;
  }
  setRun(run) { this.snap.run = run; this._send('run', run); }
  event(type, data) { this._send(type, data); }
  // latest value per key, replayed to iPads that connect later (WATCHOUT show / playback per director)
  sticky(type, key, data) {
    const k = type + '|' + key;
    if (data == null) delete this.snap.sticky[k]; else this.snap.sticky[k] = { type, data };
    if (data != null) this._send(type, data);
  }
  _send(event, data) {
    if (!this.clients.size) return;
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of this.clients) { try { c.write(msg); } catch (_) { this.clients.delete(c); } }
  }

  _authed(q, url, local) {
    if (local) { const k = q.headers['x-pin'] !== undefined ? q.headers['x-pin'] : url.searchParams.get('k'); return k != null && !!this.localKey && same(k, this.localKey); }
    if (!this.pin) return true;
    const k = q.headers['x-pin'] !== undefined ? q.headers['x-pin'] : url.searchParams.get('k');
    return k != null && same(k, this.pin);
  }
  _json(r, code, obj) { r.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(obj)); }

  _handle(q, r, local) {
    if (!local && !this.server) { r.writeHead(503); return r.end(); }     // the network remote is off: only the pop-out listener answers
    let url;
    try { url = new URL(q.url, 'http://x'); } catch (_) { r.writeHead(400); return r.end(); }
    if (q.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      fs.readFile(PAGE, (err, buf) => {
        if (err) { r.writeHead(500); return r.end('page missing'); }
        r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        r.end(buf);
      });
      return;
    }
    if (q.method === 'GET' && url.pathname === '/win11-remote.css') {
      fs.readFile(W11CSS, (err, buf) => {
        if (err) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
        r.end(buf);
      });
      return;
    }
    if (q.method === 'GET' && (url.pathname === '/devmap.js' || url.pathname === '/devmap.css')) {
      fs.readFile(url.pathname === '/devmap.js' ? DEVMAP : DEVMAPCSS, (err, buf) => {
        if (err) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'Content-Type': url.pathname === '/devmap.js' ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
        r.end(buf);
      });
      return;
    }
    if (q.method === 'GET' && (url.pathname === '/wo-tl.js' || url.pathname === '/lock.js' || url.pathname === '/icons.js' || url.pathname === '/ticker.js' || url.pathname === '/ptrans.js')) {
      fs.readFile(url.pathname === '/lock.js' ? LOCK : url.pathname === '/icons.js' ? ICONS : url.pathname === '/ticker.js' ? TICKER : url.pathname === '/ptrans.js' ? PTRANS : WOTL, (err, buf) => {
        if (err) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        r.end(buf);
      });
      return;
    }
    if (url.pathname === '/api/ping') return this._json(r, 200, { app: 'show-captain', pin: !!this.pin, ok: this._authed(q, url, local) });
    if (!this._authed(q, url, local)) return this._json(r, 401, { error: 'PIN required' });

    if (q.method === 'GET' && url.pathname === '/api/events') {
      r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      r.write('retry: 1500\n\n');
      r.write(`event: hello\ndata: ${JSON.stringify(this.snap)}\n\n`);
      if (local) r._scLocal = true;
      this.clients.add(r);
      const ka = setInterval(() => { try { r.write(': keep-alive\n\n'); } catch (_) { /* */ } }, 15000);
      q.on('close', () => { clearInterval(ka); this.clients.delete(r); });
      return;
    }
    if (q.method === 'GET' && url.pathname.startsWith('/media/')) {
      const m = this.media.get(decodeURIComponent(url.pathname.slice(7)));
      if (!m) { r.writeHead(404); return r.end(); }
      const hd = { 'Content-Type': m.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' };
      // byte ranges: Safari on the iPad only plays a video when the server answers "Range" requests (206)
      const rg = /^bytes=(\d*)-(\d*)$/.exec(String(q.headers.range || '').trim()), n = m.buf.length;
      if (rg && (rg[1] || rg[2])) {
        let a = rg[1] ? Number(rg[1]) : Math.max(0, n - Number(rg[2])), b = rg[1] && rg[2] ? Math.min(Number(rg[2]), n - 1) : n - 1;
        if (!(a <= b && a < n)) { r.writeHead(416, { 'Content-Range': `bytes */${n}` }); return r.end(); }
        r.writeHead(206, Object.assign(hd, { 'Content-Range': `bytes ${a}-${b}/${n}`, 'Content-Length': b - a + 1 }));
        return r.end(m.buf.subarray(a, b + 1));
      }
      r.writeHead(200, Object.assign(hd, { 'Content-Length': n }));
      return r.end(m.buf);
    }
    if (q.method === 'POST' && (url.pathname === '/api/press' || url.pathname === '/api/slider')) {
      if (q.headers['x-sc'] !== '1') return this._json(r, 403, { error: 'missing x-sc header' });
      let body = '';
      q.on('data', (d) => { body += d; if (body.length > 4096) q.destroy(); });
      q.on('end', () => {
        let j; try { j = JSON.parse(body || '{}'); } catch (_) { return this._json(r, 400, { error: 'bad json' }); }
        if (typeof j.id !== 'string') return this._json(r, 400, { error: 'id required' });
        try {
          const wo = j.wo && typeof j.wo === 'object' && ['play', 'pause', 'stop', 'seek', 'view'].includes(j.wo.act) ? { act: j.wo.act, tl: String(j.wo.tl ?? '').slice(0, 40), time: Math.max(0, Number(j.wo.time) || 0) } : null;
          if (url.pathname === '/api/press') this.h.press && this.h.press(j.id, j.phase, wo, Math.max(-20, Math.min(20, Math.round(Number(j.turn) || 0))));
          else this.h.slider && this.h.slider(j.id, Number(j.value), !!j.final);
          this._json(r, 202, { accepted: true });
        } catch (err) { this._json(r, 500, { error: String(err.message || err) }); }
      });
      return;
    }
    r.writeHead(404); r.end('not found');
  }
}

module.exports = { RemoteServer, lanUrls };
