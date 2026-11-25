'use strict';
// Network command engine used by timeline markers (runs in the main process).
// Step types: udp, tcp, osc, http, pjlink.  (wait/delay is handled by the sequence runner in the renderer;
// WATCHOUT / Resolume / Hive steps are expanded into these by the renderer, one per target machine.)
const net = require('net');
const dgram = require('dgram');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const TC = require('./tc.js');

const EOL = { none: '', cr: '\r', lf: '\n', crlf: '\r\n' };

function unescapeText(s) {
  return String(s).replace(/\\(r|n|t|0|\\|x[0-9a-fA-F]{2})/g, (_m, c) => {
    if (c === 'r') return '\r'; if (c === 'n') return '\n'; if (c === 't') return '\t'; if (c === '0') return '\0'; if (c === '\\') return '\\';
    return String.fromCharCode(parseInt(c.slice(1), 16));
  });
}
// payload text -> Buffer.  fmt 'text' understands \r \n \t \0 \xHH;  fmt 'hex' takes "AA BB 0x0D …".
function buildPayload(text, fmt, eol) {
  if (fmt === 'hex') {
    const toks = String(text).replace(/0x/gi, ' ').split(/[^0-9a-fA-F]+/).filter(Boolean);
    for (const t of toks) if (t.length % 2) throw new Error('Hex bytes must be pairs of digits (got "' + t + '")');
    return Buffer.from(toks.join(''), 'hex');
  }
  return Buffer.concat([Buffer.from(unescapeText(text), 'latin1'), Buffer.from(EOL[eol] || '', 'latin1')]);
}

// "1, 0.5, hello, \"two words\", i:7, f:3, s:42"  ->  [{t:'i',v:1},{t:'f',v:0.5},{t:'s',v:'hello'},...]
function parseOscArgs(str) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|([^\s,]+)/g;
  let m;
  const src = String(str || '');
  while ((m = re.exec(src))) {
    if (m[1] !== undefined || m[2] !== undefined) { out.push({ t: 's', v: m[1] !== undefined ? m[1] : m[2] }); continue; }
    const tok = m[3];
    const typed = /^([ifs]):(.*)$/.exec(tok);
    if (typed) {
      if (typed[1] === 's') out.push({ t: 's', v: typed[2] });
      else if (Number.isFinite(Number(typed[2]))) out.push({ t: typed[1], v: Number(typed[2]) });
      else throw new Error('OSC argument "' + tok + '" is not a number');
    } else if (/^[+-]?\d+$/.test(tok)) out.push({ t: 'i', v: parseInt(tok, 10) });
    else if (Number.isFinite(Number(tok))) out.push({ t: 'f', v: Number(tok) });
    else out.push({ t: 's', v: tok });
  }
  return out;
}

function needHost(s) { if (!s.host || !String(s.host).trim()) throw new Error('Host is empty'); }
function needPort(s, dflt) { const p = Number(s.port || dflt); if (!(p > 0 && p < 65536)) throw new Error('Port must be 1–65535'); return p; }

function sendUdp(host, port, buf) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket(net.isIPv6(host) ? 'udp6' : 'udp4');
    sock.once('error', (e) => { try { sock.close(); } catch (_) { /* */ } reject(e); });
    sock.bind(0, () => {
      try { sock.setBroadcast(true); } catch (_) { /* */ }
      sock.send(buf, port, host, (err) => { try { sock.close(); } catch (_) { /* */ } err ? reject(err) : resolve(); });
    });
  });
}

// Open a TCP connection, optionally run `onConnect(sock, readAll)` and resolve with the received text.
function tcpTalk(host, port, timeoutMs, work) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    let done = false;
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(t); try { sock.destroy(); } catch (_) { /* */ } err ? reject(err) : resolve(val); };
    const t = setTimeout(() => finish(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
    sock.on('error', (e) => finish(e));
    sock.on('connect', () => { Promise.resolve(work(sock)).then((v) => finish(null, v), (e) => finish(e)); });
  });
}
function readChunk(sock, ms, until) {      // collect data until `until(text)` is true, or `ms` of silence/overall elapses
  return new Promise((resolve) => {
    let buf = '';
    const end = () => { sock.removeListener('data', onData); clearTimeout(timer); resolve(buf); };
    const timer = setTimeout(end, ms);
    const onData = (d) => { buf += d.toString('latin1'); if (until && until(buf)) end(); };
    sock.on('data', onData);
  });
}

async function runTcp(s) {
  needHost(s); const port = needPort(s);
  const data = s.raw ? Buffer.from(String(s.payload || ''), 'utf8') : buildPayload(s.payload, s.fmt, s.eol);   // raw: sent exactly as given
  const wait = Math.max(0, Number(s.readMs) || 0);
  const res = await tcpTalk(s.host, port, Math.max(500, Number(s.timeout) || 3000) + wait, async (sock) => {
    sock.write(data);
    if (wait) return readChunk(sock, wait);
    await new Promise((r) => sock.end(r));
    return '';
  });
  // wo6: a WATCHOUT 6-protocol reply line starting with "Error" means the command was refused (e.g. unknown timeline)
  if (s.wo6 && /(^|\n)\s*(\[[^\]]*\]\s*)?Error/i.test(res || '')) return { ok: false, info: `${s.host}:${port} replied: ${res.trim().split(/\r?\n/).find((l) => /Error/i.test(l)).slice(0, 160)}` };
  return { ok: true, info: `sent ${data.length} B to ${s.host}:${port}` + (res ? ' · reply: ' + JSON.stringify(res.trim()).slice(0, 200) : '') };
}
async function runUdp(s) {
  needHost(s); const port = needPort(s);
  const data = buildPayload(s.payload, s.fmt, s.eol);
  await sendUdp(s.host, port, data);
  return { ok: true, info: `sent ${data.length} B to ${s.host}:${port}` };
}
async function runOsc(s) {
  needHost(s); const port = needPort(s);
  if (!s.address || s.address[0] !== '/') throw new Error('OSC address must start with "/"');
  const data = Buffer.from(TC.oscMessage(s.address, parseOscArgs(s.args)));
  await sendUdp(s.host, port, data);
  return { ok: true, info: `${s.address} ${s.args || ''} → ${s.host}:${port}`.replace(/\s+→/, ' →') };
}
function runHttp(s) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(String(s.url || '').trim()); } catch (_) { return reject(new Error('Not a valid URL (include http:// or https://)')); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('Only http:// and https:// URLs are supported'));
    const method = (s.method || 'GET').toUpperCase();
    const headers = {};
    for (const line of String(s.headers || '').split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    const body = s.body ? Buffer.from(String(s.body), 'utf8') : null;
    if (body && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-length')) headers['Content-Length'] = body.length;
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method, headers, timeout: Math.max(500, Number(s.timeout) || 5000), rejectUnauthorized: false }, (res) => {
      let txt = '';
      res.on('data', (d) => { if (txt.length < 400) txt += d.toString('utf8'); });
      res.on('end', () => resolve({ ok: res.statusCode < 400, info: `${method} ${u.host}${u.pathname} → ${res.statusCode}${txt.trim() ? ' · ' + txt.trim().replace(/\s+/g, ' ').slice(0, 120) : ''}` }));
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const PJ_ERR = { ERR1: 'undefined command', ERR2: 'parameter out of range', ERR3: 'projector unavailable (warming up / cooling down)', ERR4: 'projector failure', ERRA: 'wrong password' };
async function runPjlink(s) {
  needHost(s); const port = needPort(s, 4352);
  const cls = String(s.cls || '1') === '2' ? '2' : '1';
  const cmd = String(s.command || '').trim().replace(/^%\d/, '').replace(/\s+/, ' ');
  if (!/^[A-Z0-9]{4} .+$/i.test(cmd)) throw new Error('PJLink command looks like "POWR 1" or "POWR ?"');
  const text = await tcpTalk(s.host, port, Math.max(1000, Number(s.timeout) || 4000), async (sock) => {
    const greet = await readChunk(sock, 2500, (b) => /\r$/.test(b));
    const m = /^PJLINK (0|1)(?: ([0-9a-f]+))?/i.exec(greet.trim());
    if (!m) throw new Error('not a PJLink device (greeting: ' + JSON.stringify(greet.trim()).slice(0, 60) + ')');
    let prefix = '';
    if (m[1] === '1') {
      if (!s.password) throw new Error('projector requires a PJLink password');
      prefix = crypto.createHash('md5').update(m[2] + s.password).digest('hex');
    }
    sock.write(prefix + `%${cls}${cmd.slice(0, 4).toUpperCase()} ${cmd.slice(5)}\r`);
    return readChunk(sock, 2500, (b) => /\r$/.test(b));
  });
  const reply = text.trim();
  if (!reply) throw new Error('no reply from projector');
  if (/^PJLINK ERRA/i.test(reply)) throw new Error(PJ_ERR.ERRA);
  const body = reply.split('=').slice(1).join('=');
  if (PJ_ERR[body]) return { ok: false, info: `${cmd} → ${body} (${PJ_ERR[body]})` };
  return { ok: true, info: `${cmd} → ${body || reply}` };
}

async function runStep(step) {
  try {
    switch (step && step.type) {
      case 'udp': return await runUdp(step);
      case 'tcp': return await runTcp(step);
      case 'osc': return await runOsc(step);
      case 'http': return await runHttp(step);
      case 'pjlink': return await runPjlink(step);
      default: return { ok: false, info: 'unknown step type' };
    }
  } catch (err) {
    return { ok: false, info: String((err && err.message) || err) };
  }
}

module.exports = { runStep, buildPayload, parseOscArgs };
