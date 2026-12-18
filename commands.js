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
const kommander = require('./kommander.js');
const ember = require('./ember.js');
const companion = require('./companion.js');

const IDK_ERR = { 1: 'wrong parameter format or value', 2: 'unknown command', 3: 'cannot be used right now', 4: 'EDID load failed' };
const NOVA_ACK = { 1: 'command failed / timed out', 2: 'checksum error', 3: 'command not supported', 4: 'wrong length' };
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

let lw3Sig = 0;
// Lightware LW3 reply: "{0042\r\nmO /MEDIA/XP/VIDEO:switch\r\n}". Errors start with pE / nE / mE / mF (property, node, method error, method failed).
function lw3Result(s, port, sig, res) {
  const txt = String(res || '');
  const m = new RegExp(`\\{${sig}\\s*([\\s\\S]*?)\\}`).exec(txt);
  const lines = (m ? m[1] : txt).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^CHG\s/.test(l));
  if (!lines.length) return { ok: true, info: `sent to ${s.host}:${port} (no reply)` };
  const err = lines.find((l) => /^([pnm]E|mF|-E)\b/.test(l));
  if (err) return { ok: false, info: `${s.host}:${port} refused: ${err.slice(0, 160)}` };
  const dcl = lines.map((l) => /DestinationConnectionList=(.*)$/.exec(l)).find(Boolean);
  if (dcl) {
    const map = dcl[1].split(';').map((x) => x.trim()).map((x, i) => `O${i + 1}←${x === '0' || x === '' ? 'none' : x}`);
    return { ok: true, info: `${s.host}:${port} · ${map.join(', ').slice(0, 300)}` };
  }
  return { ok: true, info: `${s.host}:${port} · ${lines.join(' · ').slice(0, 200)}` };
}
async function runTcp(s) {
  needHost(s); const port = needPort(s);
  // lw3: Lightware LW3 commands get a 4-digit signature ("0042#CALL …") so the reply comes back wrapped as {0042 … }
  const sig = s.lw3 ? String((lw3Sig = (lw3Sig % 9999) + 1)).padStart(4, '0') : '';
  const data = s.raw ? Buffer.from(String(s.payload || ''), 'utf8') : buildPayload(s.lw3 ? `${sig}#${String(s.payload || '').trim()}` : s.payload, s.fmt, s.eol);   // raw: sent exactly as given
  const wait = Math.max(0, Number(s.readMs) || 0);
  const res = await tcpTalk(s.host, port, Math.max(500, Number(s.timeout) || 3000) + wait, async (sock) => {
    sock.write(data);
    if (wait) return readChunk(sock, wait, s.lw3 ? (b) => new RegExp(`\\{${sig}[\\s\\S]*\\}`).test(b) : s.vmix ? (b) => /FUNCTION (OK|ER)[^\n]*\n/.test(b) : null);
    await new Promise((r) => sock.end(r));
    return '';
  });
  // wo6: a WATCHOUT 6-protocol reply line starting with "Error" means the command was refused (e.g. unknown timeline)
  if (s.wo6 && /(^|\n)\s*(\[[^\]]*\]\s*)?Error/i.test(res || '')) return { ok: false, info: `${s.host}:${port} replied: ${res.trim().split(/\r?\n/).find((l) => /Error/i.test(l)).slice(0, 160)}` };
  // yrcp: Yamaha RCP answers "OK …" or "ERROR …" to every line
  if (s.yrcp) { const m = /(^|\n)ERROR[^\r\n]*/.exec(res || ''); if (m) return { ok: false, info: `${s.host}:${port} replied: ${m[0].trim().slice(0, 160)}` }; }
  // idk: IDK switchers answer a refused command with "@ERR,n"
  if (s.idk) { const m = /@ERR,(\d)/.exec(res || ''); if (m) return { ok: false, info: `${s.host}:${port} replied @ERR,${m[1]} (${IDK_ERR[m[1]] || 'error'})` }; }
  if (s.lw3) return lw3Result(s, port, sig, res);
  // vmix: vMix TCP API greets with "VERSION OK 27…", then answers each command with "FUNCTION OK …" or "FUNCTION ER <reason>"
  if (s.vmix) {
    const fn = String(s.payload || '').trim().split(/\s+/)[1] || 'function';
    const m = /FUNCTION (OK|ER)\s*([^\r\n]*)/.exec(res || '');
    if (!m) return { ok: true, info: `${fn} sent to ${s.host}:${port} (no answer from vMix)` };
    if (m[1] === 'ER') return { ok: false, info: `vMix refused ${fn}: ${m[2].trim().slice(0, 160) || 'error'}` };
    return { ok: true, info: `${fn} · done` };
  }
  // nova: NovaStar binary protocol (VX / NovaPro / J6 / MCTRL). The answer frame starts AA 55, then an ack byte (0 = done).
  if (s.nova) {
    const i = String(res || '').indexOf('\xAA\x55');
    if (i < 0) return { ok: true, info: `sent ${data.length} B to ${s.host}:${port} (no reply)` };
    const ack = res.charCodeAt(i + 2);
    if (ack) return { ok: false, info: `${s.host}:${port} refused the command (NovaStar ack code ${ack}${NOVA_ACK[ack] ? ': ' + NOVA_ACK[ack] : ''})` };
    return { ok: true, info: `${s.host}:${port} · done` };
  }
  // awj: Analog Way LivePremier only answers a write when it is refused: {"error":{"code":"E12","message":…}}
  if (s.awj && /"error"\s*:/.test(res || '')) { let msg = res.trim(); try { const j = JSON.parse(msg.split('\u0004')[0]); msg = `${j.error.code} ${j.error.message || ''}`; } catch (_) { /* */ } return { ok: false, info: `${s.host}:${port} refused: ${String(msg).slice(0, 160)}` }; }
  if (s.awj) return { ok: true, info: `sent to ${s.host}:${port}` };
  return { ok: true, info: `sent ${data.length} B to ${s.host}:${port}` + (res ? ' · reply: ' + JSON.stringify(res.trim()).slice(0, 200) : '') };
}
// Analog Way LivePremier / Aquilon / Zenith (AWJ on TCP 10606). One connection, one command at a time, so we can read
// the switcher's answers. A write only gets an answer when it is refused: {"error":{"code":"E12",…}}.
// Firmware 4+ (latest Web RCS) uses $screenAuxGroup and takes with xTakeUp / xTakeDown (direction depends on which of
// preset A / B is on program, read from status/@props/transition: AT_DOWN = A on program, AT_UP = B on program).
// Older firmware (AWJ guide v2.4) uses $screenGroup and a plain xTake. We try the new paths first, then the old ones.
async function runAwj(s) {
  needHost(s); const port = needPort(s);
  const jobs = Array.isArray(s.jobs) ? s.jobs : [];
  if (!jobs.length) throw new Error('nothing to send');
  return tcpTalk(s.host, port, Math.max(3000, Number(s.timeout) || 0) + jobs.length * 1500, async (sock) => {
    let buf = '';
    const waiters = [];
    sock.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\u0004')) >= 0) {
        const txt = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        let m = null; try { m = JSON.parse(txt); } catch (_) { m = { raw: txt }; }
        const w = waiters.shift(); if (w) w(m);
      }
    });
    // send one message; wait up to `ms` for an answer (null = no answer, which for a write means accepted)
    const talk = (obj, ms) => new Promise((resolve) => {
      let done = false;
      const fin = (m) => { if (done) return; done = true; clearTimeout(t); const k = waiters.indexOf(fin); if (k >= 0) waiters.splice(k, 1); resolve(m); };
      const t = setTimeout(() => fin(null), ms);
      waiters.push(fin);
      sock.write(JSON.stringify(obj) + '\u0004');
    });
    const errOf = (m) => (m && m.error ? `${m.error.code || ''} ${m.error.message || ''}`.trim() : '');
    const isPathErr = (m) => !!(m && m.error && /E12/.test(m.error.code || ''));
    const write = async (path, value) => errOf(await talk({ op: 'replace', path, value }, 300));
    const get = async (path) => { const m = await talk({ op: 'get', path }, 800); if (!m) return { err: 'no answer' }; if (m.error) return { err: errOf(m), path: isPathErr(m) }; return { value: m.value }; };
    const done = [];
    for (const j of jobs) {
      if (j.take || j.cut) {
        const sc = String(j.take || j.cut);
        let ok = false; let lastErr = '';
        for (const grp of ['$screenAuxGroup', '$screenGroup']) {
          const base = `DeviceObject/${grp}/@items/${sc}`;
          if (j.cut) {
            const e = await write(`${base}/control/@props/xCut`, true);
            if (!e) { ok = true; done.push(`CUT ${sc}`); break; }
            lastErr = e; continue;
          }
          const st = await get(`${base}/status/@props/transition`);
          if (st.err) { lastErr = st.err; if (st.path) continue; break; }
          const v = String(st.value || '');
          if (v === 'AT_DOWN' || v === 'AT_UP') {
            const e = await write(`${base}/control/@props/${v === 'AT_DOWN' ? 'xTakeUp' : 'xTakeDown'}`, true);
            if (!e) { ok = true; done.push(`TAKE ${sc}`); break; }
            if (!/E12/.test(e)) { lastErr = e; break; }
            // very old firmware: plain xTake
            const e2 = await write(`${base}/control/@props/xTake`, true);
            if (!e2) { ok = true; done.push(`TAKE ${sc}`); break; }
            lastErr = e2; break;
          }
          lastErr = `screen ${sc} is in the middle of a transition (${v || 'unknown state'}), TAKE skipped`; break;
        }
        if (!ok) return { ok: false, info: `${s.host}:${port} refused ${j.take ? 'TAKE' : 'CUT'} ${sc}: ${String(lastErr).slice(0, 160)}` };
        continue;
      }
      // generic write: try each path in turn, moving on only when the switcher says the path is unknown (E12)
      const paths = Array.isArray(j.paths) ? j.paths : [j.path];
      let lastErr = '';
      let ok = false;
      for (const path of paths) {
        if (j.pulse) { const e0 = await write(path, false); if (/E12/.test(e0)) { lastErr = e0; continue; } }   // other answers to the reset are ignored
        const e = await write(path, j.value);
        if (!e) { ok = true; break; }
        lastErr = e; if (!/E12/.test(e)) break;
      }
      if (!ok) return { ok: false, info: `${s.host}:${port} refused: ${String(lastErr).slice(0, 160)}` };
      done.push(j.label || 'command');
    }
    return { ok: true, info: `${s.host}:${port} · ${done.join(', ')}` };
  });
}
// grandMA2 telnet (TCP 30000): wait for the greeting, log in, send one command line, read the answer.
// Replies use ANSI colours; a refused command answers "Error #..." / "UNKNOWN COMMAND"; a bad login answers "no login" / stays "guest".
const stripAnsi = (t) => String(t || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\xff\xfb-\xfe]/g, '');
const maQuote = (v) => '"' + String(v || '').replace(/"/g, '') + '"';
async function runMa2(s) {
  needHost(s); const port = needPort(s, 30000);
  const cmd = String(s.payload || '').replace(/[\r\n]+/g, ' ').trim();
  if (!cmd) throw new Error('Command is empty');
  const res = await tcpTalk(s.host, port, Math.max(1500, Number(s.timeout) || 6000), async (sock) => {
    let log = await readChunk(sock, 1500, (b) => /login|\]>|>\s*$/i.test(stripAnsi(b)));
    sock.write(`Login ${maQuote(s.user || 'administrator')} ${maQuote(s.pass)}\r\n`);
    const li = stripAnsi(await readChunk(sock, 1500, (b) => /Logged in as User|no login|not logged|wrong|invalid/i.test(stripAnsi(b))));
    log += li;
    if (/no login|wrong|invalid/i.test(li) || (/Logged in as User/i.test(li) && /guest/i.test(li.split(/Logged in as User/i)[1] || ''))) return { login: false, text: li };
    sock.write(cmd + '\r\n');
    const out = stripAnsi(await readChunk(sock, Math.max(200, Number(s.readMs) || 600), (b) => /\]>\s*$/.test(stripAnsi(b))));
    return { login: true, text: out };
  });
  if (!res.login) return { ok: false, info: `${s.host}:${port} · login refused (check the user name / password in Devices ▸ Lighting consoles)` };
  const lines = res.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const err = lines.find((l) => /^Error\b|UNKNOWN COMMAND|Illegal|not allowed/i.test(l));
  if (err) return { ok: false, info: `${s.host}:${port} refused: ${err.slice(0, 160)}` };
  return { ok: true, info: `${cmd} → ${s.host}` };
}
// Send one UDP packet and wait up to `ms` for the first answer from that host (or '' when none comes).
function udpTalk(host, port, buf, ms) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket(net.isIPv6(host) ? 'udp6' : 'udp4');
    let done = false;
    const finish = (err, val) => { if (done) return; done = true; clearTimeout(t); try { sock.close(); } catch (_) { /* */ } err ? reject(err) : resolve(val); };
    const t = setTimeout(() => finish(null, ''), Math.max(100, ms));
    sock.on('error', (e) => finish(e));
    sock.on('message', (msg) => finish(null, msg.toString('utf8')));
    sock.bind(0, () => sock.send(buf, port, host, (err) => { if (err) finish(err); }));
  });
}
// NovaStar H series answers each command with the same JSON list: [{"cmd":"W0605","ack":"Ok",…}]
function nshResult(s, port, res) {
  if (!res) return { ok: true, info: `sent to ${s.host}:${port} (no reply)` };
  let j = null; try { j = JSON.parse(res); } catch (_) { /* */ }
  const r = Array.isArray(j) ? j[0] : j;
  if (!r || typeof r !== 'object') return { ok: true, info: `${s.host}:${port} · reply: ${res.trim().slice(0, 160)}` };
  if (r.ack !== undefined && String(r.ack).toLowerCase() !== 'ok') return { ok: false, info: `${s.host}:${port} refused ${r.cmd || ''}: ack ${r.ack}`.replace(/\s+:/, ':') };
  return { ok: true, info: `${s.host}:${port} · ${r.cmd || 'command'} ok` };
}
async function runUdp(s) {
  needHost(s); const port = needPort(s);
  const data = s.raw ? Buffer.from(String(s.payload || ''), 'utf8') : buildPayload(s.payload, s.fmt, s.eol);
  if (s.nsh) return nshResult(s, port, await udpTalk(s.host, port, data, Number(s.readMs) || 600));
  await sendUdp(s.host, port, data);
  return { ok: true, info: `sent ${data.length} B to ${s.host}:${port}` };
}
async function runOsc(s) {
  needHost(s); const port = needPort(s);
  if (!s.address || s.address[0] !== '/') throw new Error('OSC address must start with "/"');
  const data = Buffer.from(TC.oscMessage(s.address, typeof s.str === 'string' ? [{ t: 's', v: s.str }] : parseOscArgs(s.args)));      // str: one text argument sent exactly as given (console command lines)
  await sendUdp(s.host, port, data);
  return { ok: true, info: `${s.address} ${typeof s.str === 'string' ? JSON.stringify(s.str) : s.args || ''} → ${s.host}:${port}`.replace(/\s+→/, ' →') };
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
      res.on('data', (d) => { if (txt.length < (s.rpc ? 20000 : 400)) txt += d.toString('utf8'); });
      res.on('end', () => {
        if (s.rpc && res.statusCode < 400) {     // Barco Event Master JSON-RPC: {"result":{"success":0,…}}; anything else is a refusal
          let j = null; try { j = JSON.parse(txt); } catch (_) { /* */ }
          const r = j && j.result, err = j && j.error;
          if (err) return resolve({ ok: false, info: `${method} ${s.rpc} → error ${err.code != null ? err.code + ' ' : ''}${err.message || JSON.stringify(err)}`.slice(0, 200) });
          if (r && r.success !== undefined && Number(r.success) !== 0) return resolve({ ok: false, info: `${s.rpc} → success ${r.success}${r.response ? ' · ' + JSON.stringify(r.response).slice(0, 120) : ''}` });
          return resolve({ ok: true, info: `${s.rpc} → ${u.host} ok` });
        }
        resolve({ ok: res.statusCode < 400, info: `${method} ${u.host}${u.pathname} → ${res.statusCode}${txt.trim() ? ' · ' + txt.trim().replace(/\s+/g, ' ').slice(0, 120) : ''}` });
      });
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const PJ_ERR = { ERR1: 'this projector does not support that command over PJLink', ERR2: 'this projector does not accept that value (try another value for this command)', ERR3: 'projector unavailable (warming up / cooling down)', ERR4: 'projector failure', ERRA: 'wrong password' };
async function runPjlink(s) {
  needHost(s); const port = needPort(s, 4352);
  const typed = /^%([12])/.exec(String(s.command || '').trim());      // "%2FREZ 1" typed in full wins over the Class box
  const cls = typed ? typed[1] : String(s.cls || '1') === '2' ? '2' : '1';
  const cmd = String(s.command || '').trim().replace(/^%\d/, '').replace(/\s+/, ' ');
  const pw = String(s.password || '').trim();      // a stray space from copy/paste would make the digest wrong
  if (!/^[A-Z0-9]{4} .+$/i.test(cmd)) throw new Error('PJLink command looks like "POWR 1" or "POWR ?"');
  const text = await tcpTalk(s.host, port, Math.max(1000, Number(s.timeout) || 4000), async (sock) => {
    const greet = await readChunk(sock, 2500, (b) => /\r$/.test(b));
    if (/^PJLINK ERRA/i.test(greet.trim())) throw new Error('projector refused the connection (PJLink ERRA: too many wrong passwords, wait a minute and check the password)');
    const m = /^PJLINK (0|1)(?: ([0-9a-f]+))?/i.exec(greet.trim());
    if (!m) throw new Error('not a PJLink device (greeting: ' + JSON.stringify(greet.trim()).slice(0, 60) + ')');
    let prefix = '';
    if (m[1] === '1') {
      if (!pw) throw new Error('projector requires a PJLink password');
      prefix = crypto.createHash('md5').update(m[2] + pw).digest('hex');
    }
    sock.write(prefix + `%${cls}${cmd.slice(0, 4).toUpperCase()} ${cmd.slice(5)}\r`);
    return readChunk(sock, 2500, (b) => /\r$/.test(b));
  });
  const reply = text.trim();
  if (!reply) throw new Error('no reply from projector');
  if (!/^PJLINK ERRA/i.test(reply) && !new RegExp('^%[12]' + cmd.slice(0, 4) + '=', 'i').test(reply)) throw new Error('unexpected reply: ' + JSON.stringify(reply).slice(0, 60));
  if (/^PJLINK ERRA/i.test(reply)) throw new Error(PJ_ERR.ERRA);
  const body = reply.split('=').slice(1).join('=');
  if (PJ_ERR[body]) return { ok: false, info: `${cmd} → ${body} (${PJ_ERR[body]})` };
  return { ok: true, info: `${cmd} → ${body || reply}` };
}

// ---- PixelHue P10 / P20 / P80 / Q8 ("Unico" API, as used by the Bitfocus Companion module; not tried on real hardware)
// 1. GET https://ip:19998/unico/v1/ucenter/device-list (self-signed) -> the device's HTTP API port
// 2. GET http://ip:port/unico/v1/node/open-detail -> serial number + start time
// 3. token = HS256 JWT {"SN": sn} signed with the start time, sent as the Authorization header
// Presets are applied by their number (serial); TAKE / CUT / FTB / freeze act on screens from /screen/list-detail.
const PH = new Map();      // host -> { port, token, at }
function phJson(url, opts) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'https:' ? https : http;
    const body = opts.body !== undefined ? Buffer.from(JSON.stringify(opts.body), 'utf8') : null;
    const headers = Object.assign({ Accept: 'application/json' }, opts.token ? { Authorization: opts.token } : {}, body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {});
    const req = mod.request(u, { method: opts.method || 'GET', headers, timeout: opts.timeout || 4000, rejectUnauthorized: false }, (res) => {
      let txt = '';
      res.on('data', (d) => { if (txt.length < 2000000) txt += d.toString('utf8'); });
      res.on('end', () => {
        let j = null; try { j = JSON.parse(txt); } catch (_) { /* */ }
        if (res.statusCode === 401 || res.statusCode === 403) { const e = new Error('PixelHue refused the token (' + res.statusCode + ')'); e.auth = true; return reject(e); }
        if (res.statusCode >= 400) return reject(new Error(`${u.pathname} → HTTP ${res.statusCode}${txt ? ' · ' + txt.slice(0, 120) : ''}`));
        if (!j) return reject(new Error(`${u.pathname} → not JSON`));
        if (j.code !== undefined && Number(j.code) !== 0) { const e = new Error(`${u.pathname} → code ${j.code}${j.message ? ' · ' + j.message : ''}`); if (/token|auth/i.test(String(j.message || ''))) e.auth = true; return reject(e); }
        resolve(j);
      });
    });
    req.on('timeout', () => req.destroy(new Error('PixelHue did not answer (timed out)')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function phToken(sn, secret) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ SN: sn }));
  return head + '.' + b64u(crypto.createHmac('sha256', String(secret)).update(head).digest());
}
async function phSession(host, discPort, fresh) {
  const key = host + ':' + discPort;
  const old = PH.get(key);
  if (old && !fresh && Date.now() - old.at < 10 * 60 * 1000) return old;
  const disc = await phJson(`https://${host}:${discPort}/unico/v1/ucenter/device-list`, {});
  const list = (disc && disc.data && disc.data.list) || [];
  const dev = list[0];
  const proto = dev && Array.isArray(dev.protocols) && dev.protocols.find((p) => p.linkType === 'http');
  if (!proto || !proto.port) throw new Error('PixelHue answered, but did not give its HTTP API port');
  const open = await phJson(`http://${host}:${proto.port}/unico/v1/node/open-detail`, {});
  if (!open.data || !open.data.sn) throw new Error('PixelHue did not give its serial number');
  const ses = { host, port: proto.port, token: phToken(open.data.sn, open.data.startTime), at: Date.now() };
  PH.set(key, ses);
  return ses;
}
const phUrl = (ses, path) => `http://${ses.host}:${ses.port}/unico/v1${path}`;
async function phScreens(ses, pick) {
  const r = await phJson(phUrl(ses, '/screen/list-detail'), { token: ses.token });
  const all = ((r.data && r.data.list) || []).filter((x) => x && x.guid && ((x.general && x.general.name) || x.name))
    .map((x) => Object.assign({}, x, { general: Object.assign({}, x.general, { name: (x.general && x.general.name) || x.name }) }));
  const want = String(pick || '').trim();
  if (want === '*' || want.toLowerCase() === 'all') return all;
  if (!want) {
    const sel = all.filter((x) => x.select === 1);
    if (!sel.length) throw new Error('no screen is selected on the PixelHue (choose screens in the step, or "*" for all)');
    return sel;
  }
  const names = want.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const got = all.filter((x, i) => names.includes(String(x.general.name).toLowerCase()) || names.includes(String(i + 1)) || names.includes(String(x.screenId)));
  if (!got.length) throw new Error(`no PixelHue screen called ${want} (screens: ${all.map((x) => x.general.name).join(', ') || 'none'})`);
  return got;
}
async function phDo(ses, s) {
  const T = { token: ses.token };
  const act = s.act;
  if (act === 'preset') {
    const r = await phJson(phUrl(ses, '/preset'), T);
    const list = (r.data && r.data.list) || [];
    const n = Number(s.num);
    const p = list.find((x) => Number(x.serial) === n);
    if (!p) throw new Error(`no PixelHue preset number ${n} (has ${list.map((x) => x.serial).sort((a, b) => a - b).join(', ') || 'none'})`);
    const region = s.region === 'pgm' ? 2 : 4;
    await phJson(phUrl(ses, '/preset/apply'), Object.assign({ method: 'POST', body: { auxiliary: { keyFrame: { enable: 1 }, switchEffect: { type: 1, time: 500 }, swapEnable: 1, effect: { enable: 1 } }, serial: p.serial, targetRegion: region, presetId: p.guid } }, T));
    return `preset ${p.serial} “${p.name || ''}” → ${region === 2 ? 'PGM' : 'PVW'}`;
  }
  const scr = await phScreens(ses, s.screens);
  const names = scr.map((x) => x.general.name).join(', ');
  const ms = Math.max(0, Number(s.ms) || 0);
  if (act === 'take') {
    await phJson(phUrl(ses, '/screen/take'), Object.assign({ method: 'PUT', body: scr.map((x) => ({ direction: 0, effectSelect: ms ? 1 : 0, screenGuid: x.guid, screenId: x.screenId, screenName: x.general.name, swapEnable: 1, switchEffect: { type: 1, time: ms || 500 } })) }, T));
    return 'TAKE · ' + names;
  }
  if (act === 'cut') {
    await phJson(phUrl(ses, '/screen/cut'), Object.assign({ method: 'PUT', body: scr.map((x) => ({ direction: 0, screenId: x.screenId, swapEnable: 1 })) }, T));
    return 'CUT · ' + names;
  }
  const on = String(s.toggle) === '1' ? 1 : 0;
  if (act === 'ftb') {
    await phJson(phUrl(ses, '/screen/ftb'), Object.assign({ method: 'PUT', body: scr.map((x) => ({ screenId: x.screenId, ftb: { enable: on, time: ms || 500 } })) }, T));
    return `FTB ${on ? 'on' : 'off'} · ${names}`;
  }
  if (act === 'freeze') {
    await phJson(phUrl(ses, '/screen/freeze'), Object.assign({ method: 'PUT', body: scr.map((x) => ({ screenId: x.screenId, freeze: on })) }, T));
    return `freeze ${on ? 'on' : 'off'} · ${names}`;
  }
  throw new Error('unknown PixelHue action');
}
async function runPixelhue(s) {
  needHost(s); const port = needPort(s, 19998);
  let ses = await phSession(s.host, port, false);
  let info;
  try { info = await phDo(ses, s); } catch (e) {
    if (!e.auth) throw e;
    ses = await phSession(s.host, port, true);   // the device restarted (new start time) -> new token, try once more
    info = await phDo(ses, s);
  }
  return { ok: true, info: `${info} → ${s.host}` };
}

// ---- NovaStar COEX (MX20 / MX30 / MX40 Pro / CX80 Pro / KU20): HTTP JSON API on port 8001, firmware 1.5+ ----
// Every answer is {"code":0,"message":"…","data":…}; a code other than 0 is a refusal ("device locked" = VMP is connected from another computer).
function httpJson(method, url, obj, ms) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const body = obj === undefined ? null : Buffer.from(JSON.stringify(obj), 'utf8');
    const headers = body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {};
    const req = http.request(u, { method, headers, timeout: ms || 4000 }, (res) => {
      let txt = '';
      res.on('data', (d) => { if (txt.length < 200000) txt += d.toString('utf8'); });
      res.on('end', () => { let json = null; try { json = JSON.parse(txt); } catch (_) { /* */ } resolve({ status: res.statusCode, json, text: txt }); });
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
async function coexCall(base, method, path, obj) {
  const r = await httpJson(method, base + path, obj);
  const j = r.json;
  if (r.status >= 400) throw new Error(`${method} ${path} → HTTP ${r.status}${j && j.message ? ' · ' + j.message : ''}`);
  if (j && j.code !== undefined && Number(j.code) !== 0) {
    const locked = /lock/i.test(String(j.message || ''));
    throw new Error(`${path} refused: ${j.message || 'code ' + j.code}${locked ? ' (close NovaStar VMP on the other computer, or run Show Captain on that computer)' : ''}`);
  }
  return j ? (j.data !== undefined ? j.data : j) : r.text;
}
const COEX_PATTERN_PARAMS = { red: 4095, green: 4095, blue: 4095, gray: 255, gridWidth: 255, moveSpeed: 100, gradientStretch: 1 };
async function runCoex(s) {
  needHost(s); const port = needPort(s, 8001);
  const base = `http://${s.host}:${port}`;
  const pct = () => { const n = Number(s.lvl); if (!(n >= 0 && n <= 100)) throw new Error('Brightness must be 0–100 %'); return n; };
  switch (s.act) {
    case 'preset': {
      const seq = Math.round(Number(s.num)); if (!(seq >= 1)) throw new Error('Preset number must be 1 or more');
      const d = await coexCall(base, 'GET', '/api/v1/screen');
      const screens = (d && (d.screens || (Array.isArray(d) ? d : []))) || [];
      const want = String(s.screen || '').trim().toLowerCase();
      const list = want ? screens.filter((x) => String(x.screenID).toLowerCase() === want || String(x.screenName || '').toLowerCase() === want) : screens.slice(0, 1);
      if (!list.length) throw new Error(want ? `No screen called "${s.screen}" on ${s.host}` : `${s.host} reported no screens`);
      for (const x of list) await coexCall(base, 'POST', '/api/v1/preset/current/update', { screenID: String(x.screenID), sequenceNumber: seq });
      return { ok: true, info: `preset ${seq} on ${list.map((x) => x.screenName || x.screenID).join(', ')} → ${s.host}` };
    }
    case 'input': {
      const want = String(s.name || '').trim(); if (!want) throw new Error('Enter the input name (as shown in VMP), e.g. HDMI 1');
      const d = await coexCall(base, 'GET', '/api/v1/device/input/sources');
      const src = (Array.isArray(d) ? d : (d && (d.data || d.sources)) || []).find((x) => String(x.name).toLowerCase() === want.toLowerCase() || String(x.groupId) === want);
      if (!src) throw new Error(`No input called "${want}" on ${s.host}`);
      await coexCall(base, 'PUT', '/api/v1/screen/layer/input', { groupId: src.groupId });
      return { ok: true, info: `input ${src.name || want} → ${s.host}` };
    }
    case 'bright': { const n = pct(); await coexCall(base, 'PUT', '/api/v1/screen/brightness', { screenIdList: [], brightness: n / 100 }); return { ok: true, info: `brightness ${n} % → ${s.host}` }; }
    case 'mode': { const v = Number(s.dmode) || 0; await coexCall(base, 'PUT', '/api/v1/screen/output/displaymode', { value: v, screenIdList: [] }); return { ok: true, info: `${['normal', 'blackout', 'freeze'][v] || 'mode ' + v} → ${s.host}` }; }
    case 'ctemp': { const k = Math.round(Number(s.kelvin)); if (!(k >= 1700 && k <= 15000)) throw new Error('Colour temperature must be 1700–15000 K'); await coexCall(base, 'PUT', '/api/v1/screen/colortemperature', { screenIdList: [], colorTemperature: k }); return { ok: true, info: `${k} K → ${s.host}` }; }
    case 'tpat': case 'tpoff': {
      const mode = s.act === 'tpoff' ? 0 : Math.round(Number(s.pat) || 0);
      await coexCall(base, 'PUT', '/api/v1/device/input/pattern/test', { mode, parameters: Object.assign({}, COEX_PATTERN_PARAMS, { state: s.act === 'tpoff' ? 0 : 1 }) });
      return { ok: true, info: `test pattern ${s.act === 'tpoff' ? 'off' : mode} → ${s.host}` };
    }
    case 'custom': {
      const verb = String(s.verb || 'GET').toUpperCase(); const path = String(s.path || '').trim();
      if (!/^\/api\//.test(path)) throw new Error('The API path starts with /api/, e.g. /api/v1/screen');
      let body; const txt = String(s.params || '').trim();
      if (txt && verb !== 'GET') { try { body = JSON.parse(txt); } catch (_) { throw new Error('The body must be JSON, e.g. {"value":0}'); } }
      const d = await coexCall(base, verb, path, body);
      return { ok: true, info: `${verb} ${path} → ${s.host}${d !== undefined && d !== null ? ' · ' + JSON.stringify(d).slice(0, 160) : ''}` };
    }
    default: throw new Error('unknown COEX action');
  }
}

async function runStep(step) {
  try {
    switch (step && step.type) {
      case 'udp': return await runUdp(step);
      case 'tcp': return await (step.ma2 ? runMa2(step) : runTcp(step));
      case 'osc': return await runOsc(step);
      case 'http': return await runHttp(step);
      case 'pjlink': return await runPjlink(step);
      case 'pixelhue': return await runPixelhue(step);
      case 'coex': return await runCoex(step);
      case 'awj': return await runAwj(step);
      case 'kommander': return await kommander.send(step.host, needPort(step), step.msg, step.timeout);
      case 'ember': return await ember.send(step.host, needPort(step), step.path, step.value, step.timeout);
      case 'companion': return await companion.run(step);
      default: return { ok: false, info: 'unknown step type' };
    }
  } catch (err) {
    return { ok: false, info: String((err && err.message) || err) };
  }
}

module.exports = { runStep, buildPayload, parseOscArgs, phToken };
