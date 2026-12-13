'use strict';
// Kommander media server (WebSocket, default port 1702), used by the "kommander" command step (runs in the main process).
// Protocol source: the Bitfocus Companion module "companion-module-kommander-t3" (github.com/bitfocus/companion-module-kommander-t3).
// Not tried on a real Kommander yet. What we do, the same as that module:
//   1. open ws://<ip>:<port> with the header "Origin: streamDeck",
//   2. send {"KommanderMsg":"KommanderMsg_Authentication","identificationID":"10","params":{username,password:"streamDeck",ip,deviceId,connetType:5}}
//      (the module's built-in login; "connetType" is spelled like that in the module),
//   3. when the answer has "code":1, send commands as JSON text messages: {"KommanderMsg":"KommanderMsg_<Name>","params":{…}}.
// The link is kept open for a while so a run of presses does not log in every time, and closed after IDLE_MS without use.
const net = require('net');
const crypto = require('crypto');

const IDLE_MS = 30000;
const links = new Map();      // "host:port" -> { sock, ready: Promise, timer }

// one masked client text frame (clients must mask)
function frame(text, op = 0x1) {
  const p = Buffer.from(text, 'utf8'), m = crypto.randomBytes(4), n = p.length;
  const head = n < 126 ? Buffer.from([0x80 | op, 0x80 | n]) : n < 65536 ? Buffer.from([0x80 | op, 0x80 | 126, n >> 8, n & 255]) : null;
  if (!head) throw new Error('message too long');
  const body = Buffer.alloc(n); for (let i = 0; i < n; i++) body[i] = p[i] ^ m[i & 3];
  return Buffer.concat([head, m, body]);
}

// pulls complete frames off `buf`; returns [{op, data}] and the rest
function parseFrames(buf) {
  const out = [];
  for (;;) {
    if (buf.length < 2) break;
    let n = buf[1] & 0x7f, o = 2;
    if (n === 126) { if (buf.length < 4) break; n = buf.readUInt16BE(2); o = 4; }
    else if (n === 127) { if (buf.length < 10) break; n = Number(buf.readBigUInt64BE(2)); o = 10; }
    if (buf.length < o + n) break;
    out.push({ op: buf[0] & 0x0f, data: buf.slice(o, o + n) });      // servers do not mask
    buf = buf.slice(o + n);
  }
  return { frames: out, rest: buf };
}

function open(host, port, timeoutMs) {
  const key = `${host}:${port}`;
  const link = { sock: null, ready: null, timer: null };
  const drop = () => { clearTimeout(link.timer); if (links.get(key) === link) links.delete(key); try { link.sock.destroy(); } catch (_) { /* */ } };
  link.ready = new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    link.sock = sock;
    sock.setNoDelay(true);
    let buf = Buffer.alloc(0), stage = 'http';
    const fail = (e) => { clearTimeout(t); drop(); reject(e instanceof Error ? e : new Error(String(e))); };
    const t = setTimeout(() => fail(new Error(stage === 'http' ? `no answer on port ${port}` : 'Kommander did not accept the login')), timeoutMs);
    sock.on('error', (e) => fail(e.code === 'ECONNREFUSED' ? new Error(`port ${port} refused (Kommander not running or WebSocket port wrong)`) : e));
    sock.on('close', () => { fail(new Error('connection closed')); });
    sock.on('connect', () => {
      sock.write(`GET / HTTP/1.1\r\nHost: ${host}:${port}\r\nOrigin: streamDeck\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (stage === 'http') {
        const end = buf.indexOf('\r\n\r\n'); if (end < 0) { if (buf.length > 8192) fail(new Error('not a WebSocket server')); return; }
        if (!/^HTTP\/1\.1 101/.test(buf.slice(0, end).toString('latin1'))) return fail(new Error('port answered, but not as a WebSocket'));
        buf = buf.slice(end + 4); stage = 'auth';
        sock.write(frame(JSON.stringify({ KommanderMsg: 'KommanderMsg_Authentication', identificationID: '10',
          params: { username: 'streamDeck', password: 'streamDeck', ip: '192.168.0.129', deviceId: '103291', connetType: 5 } })));
      }
      const { frames, rest } = parseFrames(buf); buf = rest;
      for (const f of frames) {
        if (f.op === 0x9) { try { sock.write(frame(f.data.toString('latin1'), 0xA)); } catch (_) { /* */ } continue; }      // ping -> pong
        if (f.op === 0x8) return fail(new Error('Kommander closed the connection'));
        if (f.op !== 0x1) continue;
        let m = null; try { m = JSON.parse(f.data.toString('utf8')); } catch (_) { continue; }
        if (stage === 'auth' && m && m.KommanderMsg === 'KommanderMsg_Authentication') {
          if (m.code === 1) { stage = 'ready'; clearTimeout(t); resolve(link); }
          else fail(new Error('Kommander refused the login (code ' + m.code + ')'));
        }
      }
    });
  });
  link.ready.catch(() => {});
  links.set(key, link);
  return link;
}

// Send one message { KommanderMsg, params? } to host:port. Resolves { ok, info }.
async function send(host, port, msg, timeoutMs) {
  if (!host) throw new Error('no host');
  if (!msg || typeof msg.KommanderMsg !== 'string') throw new Error('no message');
  const key = `${host}:${port}`, ms = Math.max(1000, Number(timeoutMs) || 3000);
  let link = links.get(key) || open(host, port, ms);
  try { await link.ready; } catch (e) { if (links.get(key) === link) links.delete(key); throw e; }
  const write = () => link.sock.write(frame(JSON.stringify(msg)));
  try { write(); } catch (_) { link = open(host, port, ms); await link.ready; write(); }      // the old link had died: log in again once
  clearTimeout(link.timer); link.timer = setTimeout(() => { links.delete(key); try { link.sock.destroy(); } catch (_) { /* */ } }, IDLE_MS); link.timer.unref();
  return { ok: true, info: `${msg.KommanderMsg.replace(/^KommanderMsg_/, '')} sent to ${host}:${port}` };
}

// Log in only (used by Devices ▸ Test connection and the Monitor): resolves when Kommander accepted the login.
async function probe(host, port, timeoutMs) {
  const key = `${host}:${port}`, link = links.get(key) || open(host, port, Math.max(1000, Number(timeoutMs) || 3000));
  try { await link.ready; } catch (e) { if (links.get(key) === link) links.delete(key); throw e; }
  clearTimeout(link.timer); link.timer = setTimeout(() => { links.delete(key); try { link.sock.destroy(); } catch (_) { /* */ } }, IDLE_MS); link.timer.unref();
}

module.exports = { send, probe, _frame: frame, _parseFrames: parseFrames, closeAll: () => { for (const l of links.values()) { clearTimeout(l.timer); try { l.sock.destroy(); } catch (_) { /* */ } } links.clear(); } };
