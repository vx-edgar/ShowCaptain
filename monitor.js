'use strict';
// Device status checks for the Surface's Monitor pane (runs in the main process).
// For each device it answers three questions:
//   net  - is the machine on the network?          (ping, or any answer on its control port)
//   cmd  - is it ready to accept commands?          (its control port / service answers)
//   fb   - does it send feedback?                   (it replied to a status query)
// Each is true / false, or null when it can't be known (e.g. OSC over UDP never answers).
const net = require('net');
const dgram = require('dgram');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HOST_OK = /^[A-Za-z0-9][A-Za-z0-9.\-:_%]*$/;      // an IP or host name; never an option like "-t"

function ping(host, ms) {
  return new Promise((resolve) => {
    const win = process.platform === 'win32';
    const args = win ? ['-n', '1', '-w', String(ms), host] : ['-c', '1', '-W', String(Math.max(1, Math.round(ms / 1000))), host];
    execFile('ping', args, { timeout: ms + 1500, windowsHide: true }, (err, stdout) => {
      // Windows ping can exit 0 on "Destination host unreachable", so look for a real reply (it carries TTL=)
      if (win) resolve(/TTL=/i.test(String(stdout || '')));
      else resolve(!err);
    });
  });
}

// -> { state: 'open' | 'refused' | 'timeout' | 'error', reply: string, err }
// `work(sock)` may write a query and resolve with the reply text once the port is open.
function tcpProbe(host, port, ms, work) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t); try { sock.destroy(); } catch (_) { /* */ } resolve(r); };
    const t = setTimeout(() => finish({ state: 'timeout', reply: '' }), ms);
    sock.on('error', (e) => finish({ state: e && e.code === 'ECONNREFUSED' ? 'refused' : 'error', reply: '', err: e && e.code }));
    sock.on('connect', () => {
      if (!work) return finish({ state: 'open', reply: '' });
      Promise.resolve(work(sock)).then((reply) => finish({ state: 'open', reply: reply || '' }), () => finish({ state: 'open', reply: '' }));
    });
  });
}
function readUntil(sock, ms, until) {
  return new Promise((resolve) => {
    let buf = '';
    const end = () => { sock.removeListener('data', onData); clearTimeout(timer); resolve(buf); };
    const timer = setTimeout(end, ms);
    const onData = (d) => { buf += d.toString('latin1'); if (until && until(buf)) end(); };
    sock.on('data', onData);
  });
}

// -> { state: 'open' | 'refused' | 'timeout' | 'error', status, body }
function httpProbe(host, port, path, ms) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const req = http.request({ host, port, path, method: 'GET', timeout: ms, headers: { Accept: 'application/json, text/html' } }, (res) => {
      let body = '';
      res.on('data', (d) => { if (body.length < 2000) body += d.toString('utf8'); });
      res.on('end', () => finish({ state: 'open', status: res.statusCode, body }));
      res.on('error', () => finish({ state: 'open', status: res.statusCode, body }));
    });
    req.on('timeout', () => { req.destroy(); finish({ state: 'timeout' }); });
    req.on('error', (e) => finish({ state: e && e.code === 'ECONNREFUSED' ? 'refused' : 'error', err: e && e.code }));
    req.end();
  });
}
const answered = (p) => p && (p.state === 'open' || p.state === 'refused');      // a refused port still proves the machine is up
const json = (s) => { try { return JSON.parse(s); } catch (_) { return null; } };

// ---- per-device checks: each returns { cmd, fb, detail, probe } (probe = the main port result, for "online")
async function woDirector(d, ms) {
  if (d.proto === 'http') {
    const p = await httpProbe(d.ip, 3019, '/info', ms);
    if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? 'WATCHOUT HTTP port 3019 closed. Turn on the WATCHOUT 7 protocol on the director' : 'no answer on HTTP port 3019' };
    const ok = p.status < 400, j = json(p.body);
    const ver = j && (j.version || j.productVersion || (j.product && j.product.version));
    return { probe: p, cmd: ok, fb: true, detail: ok ? 'WATCHOUT HTTP API answering' + (ver ? ' · v' + ver : '') : 'HTTP API replied ' + p.status };
  }
  const p = await tcpProbe(d.ip, 3040, ms, async (sock) => { sock.write('authenticate 1\r\nping\r\n'); return readUntil(sock, Math.min(ms, 1200), (b) => /\n[\s\S]*\n/.test(b)); });
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? 'port 3040 closed. Turn on the WATCHOUT 6 protocol on the director' : 'no answer on port 3040' };
  const txt = p.reply.trim();
  if (!txt) return { probe: p, cmd: true, fb: false, detail: 'port 3040 open, but no reply to ping' };
  const err = txt.split(/\r?\n/).find((l) => /Error/i.test(l));
  if (err) return { probe: p, cmd: false, fb: true, detail: 'replied: ' + err.trim().slice(0, 80) };
  const ready = /Ready\s+"?([^"\s]+)/i.exec(txt);
  return { probe: p, cmd: true, fb: true, detail: 'WO6 protocol answering' + (ready ? ' · v' + ready[1] : '') };
}
async function woNode(d, ms) {
  const p = await httpProbe(d.ip, 3017, '/', ms);
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? 'node service (port 3017) not running' : 'no answer on port 3017' };
  return { probe: p, cmd: true, fb: true, detail: 'WATCHOUT node service answering' };
}
async function resolume(d, ms) {
  // OSC input is UDP and never answers, so look for Resolume's web server (Preferences ▸ Web server) as proof it is running.
  const p = await httpProbe(d.ip, d.webPort || 8080, '/api/v1/product', ms);
  if (p.state === 'open' && p.status < 400) {
    const j = json(p.body);
    const name = j && [j.name, j.major != null ? `${j.major}.${j.minor}.${j.micro}` : ''].filter(Boolean).join(' ');
    return { probe: p, cmd: true, fb: true, detail: (name || 'Resolume') + ' running · OSC port ' + d.port };
  }
  if (p.state === 'open') return { probe: p, cmd: null, fb: false, detail: `web server port ${d.webPort || 8080} replied ${p.status}; OSC can’t be confirmed` };
  return { probe: p, cmd: null, fb: false, detail: `OSC (UDP ${d.port}) can’t be confirmed. Turn on Resolume’s web server (port ${d.webPort || 8080}) to see if it is running` };
}
async function hive(d, ms) {
  const p = await httpProbe(d.ip, 80, '/', ms);
  if (p.state === 'open') return { probe: p, cmd: true, fb: true, detail: 'Hive player answering · OSC port ' + d.port };
  return { probe: p, cmd: null, fb: false, detail: p.state === 'refused' ? 'Hive web interface not answering; OSC can’t be confirmed' : 'no answer from the Hive web interface' };
}
async function vmix(d, ms) {
  // vMix TCP API (port 8099) greets every connection with "VERSION OK 27.0.0.49"
  const port = d.port || 8099;
  const p = await tcpProbe(d.ip, port, ms, (sock) => readUntil(sock, Math.min(ms, 1500), (b) => /\n/.test(b)));
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `vMix TCP API port ${port} closed (vMix not running?)` : `no answer on vMix TCP port ${port}` };
  const v = /VERSION OK\s*([^\r\n]*)/.exec(p.reply || '');
  if (v) return { probe: p, cmd: true, fb: true, detail: `vMix ${v[1].trim()} answering · TCP ${port}`.replace(/\s+·/, ' ·') };
  return { probe: p, cmd: true, fb: false, detail: `port ${port} open, but it did not answer like vMix` };
}
async function millumin(d) {
  return { probe: null, cmd: null, fb: null, detail: `OSC (UDP ${d.port || 5000}) can’t be confirmed (it never answers)` };
}
async function stagewall(d, ms) {
  // StageWall Production answers GET /status (JSON) on its web port (default 47815); OSC (UDP) never answers
  const port = d.webPort || 47815, p = await httpProbe(d.ip, port, '/status', ms);
  if (p.state === 'open' && p.status < 400) {
    const j = json(p.body);
    return { probe: p, cmd: true, fb: true, detail: `StageWall Production answering${j && j.scenario != null ? ` · scenario ${j.scenario}${j.playing ? ' playing' : ' paused'}` : ''} · OSC port ${d.port || 47816}` };
  }
  return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `StageWall web port ${port} closed (Production not running?)` : `no answer on StageWall web port ${port}` };
}
async function kommanderCheck(d, ms) {
  // Kommander (WebSocket 1702): logging in is the check
  const port = d.port || 1702, t0 = Date.now();
  try { await require('./kommander.js').probe(d.ip, port, ms); }
  catch (e) { const m = String((e && e.message) || e); return { probe: { state: /refused/.test(m) ? 'refused' : 'timeout', ms: Date.now() - t0 }, cmd: false, fb: false, detail: m.slice(0, 120) }; }
  return { probe: { state: 'open', ms: Date.now() - t0 }, cmd: true, fb: true, detail: `Kommander accepted the login · WebSocket ${port}` };
}
const PJ_POWER = { 0: 'standby', 1: 'power on', 2: 'cooling down', 3: 'warming up' };
const PJ_ERR = { ERR1: 'undefined command', ERR2: 'out of range', ERR3: 'unavailable (warming up / cooling down)', ERR4: 'projector failure', ERRA: 'wrong password' };
async function pjlink(d, ms) {
  const p = await tcpProbe(d.ip, d.port || 4352, ms, async (sock) => {
    const greet = await readUntil(sock, Math.min(ms, 1500), (b) => /\r/.test(b));
    const m = /PJLINK (0|1|ERRA)(?: ([0-9a-f]+))?/i.exec(greet);
    if (!m) return 'NOGREET ' + greet.trim();
    if (/ERRA/i.test(m[1])) return 'PJLINK ERRA';
    let prefix = '';
    if (m[1] === '1') {
      if (!d.password) return 'NEEDPW';
      prefix = crypto.createHash('md5').update(m[2] + d.password).digest('hex');
    }
    sock.write(prefix + '%1POWR ?\r');
    return 'GREET ' + (await readUntil(sock, Math.min(ms, 1500), (b) => /\r/.test(b)));
  });
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `PJLink port ${d.port || 4352} closed (network standby off, or PJLink disabled)` : `no answer on PJLink port ${d.port || 4352}` };
  const r = p.reply.trim();
  if (!r) return { probe: p, cmd: true, fb: false, detail: 'port open, but no PJLink greeting' };
  if (/^NOGREET/.test(r)) return { probe: p, cmd: false, fb: false, detail: 'port open, but it is not a PJLink device' };
  if (r === 'NEEDPW') return { probe: p, cmd: false, fb: true, detail: 'needs a PJLink password (set it in Devices)' };
  if (/ERRA/i.test(r)) return { probe: p, cmd: false, fb: true, detail: 'wrong PJLink password' };
  const body = r.replace(/^GREET\s*/, '').split('=').slice(1).join('=').trim();
  if (!body) return { probe: p, cmd: true, fb: false, detail: 'PJLink greeting, but no reply to POWR ?' };
  if (PJ_ERR[body]) return { probe: p, cmd: false, fb: true, detail: 'PJLink · ' + PJ_ERR[body] };
  return { probe: p, cmd: true, fb: true, detail: 'PJLink · ' + (PJ_POWER[body] || 'power ' + body), power: PJ_POWER[body] || body };
}
// Video switchers: the control port answering = ready. IDK switchers also get a "@GSW" query (feedback).
const SW_NAME = { lp: 'LivePremier', zenith: 'Zenith', em: 'Event Master', phue: 'PixelHue', idk: 'IDK', fdxs: 'IDK FDX-S', lwmx2: 'Lightware MX2', wyre: 'WyreStorm', nsh: 'NovaStar H', nsmx: 'NovaStar MX', nsvx: 'NovaStar' };
const SW_PORT = { lp: 10606, zenith: 10606, em: 9999, phue: 19998, idk: 1100, fdxs: 1100, lwmx2: 6107, wyre: 23, nsh: 6000, nsmx: 8001, nsvx: 5200 };
// NovaStar H series listens on UDP only: ask for the screen list and wait for the JSON answer.
function nshProbe(host, port, ms) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket(net.isIPv6(host) ? 'udp6' : 'udp4');
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t); try { sock.close(); } catch (_) { /* */ } resolve(r); };
    const t = setTimeout(() => finish(''), Math.min(ms, 1500));
    sock.on('error', () => finish(''));
    sock.on('message', (m) => finish(m.toString('utf8')));
    sock.bind(0, () => sock.send(Buffer.from('[{"cmd":"R0400","deviceId":0}]'), port, host, (e) => { if (e) finish(''); }));
  });
}
async function switcher(d, ms) {
  const port = d.port || SW_PORT[d.model] || 9999, name = SW_NAME[d.model] || 'Switcher';
  if (d.model === 'nsh') {
    const r = await nshProbe(d.ip, port, ms);
    if (/"cmd"\s*:\s*"R0400"/.test(r)) { let n = ''; try { n = ` · ${JSON.parse(r)[0].screens.length} screen(s)`; } catch (_) { /* */ } return { probe: { state: 'open', reply: r }, cmd: true, fb: true, detail: `${name} answering (UDP ${port})${n}` }; }
    return { probe: { state: 'timeout', reply: '' }, cmd: null, fb: false, detail: `no answer from ${name} on UDP ${port}` };
  }
  const idk = d.model === 'idk' || d.model === 'fdxs', lw3 = d.model === 'lwmx2', wyre = d.model === 'wyre';
  const p = await tcpProbe(d.ip, port, ms, idk ? async (sock) => { sock.write('@GSW\r\n'); return readUntil(sock, Math.min(ms, 1200), (b) => /\r?\n/.test(b)); }
    : wyre ? async (sock) => { sock.write('GET VER\n'); return readUntil(sock, Math.min(ms, 1200), (b) => /VER [^\n]*\n/.test(b)); }
    : lw3 ? async (sock) => { sock.write('GET /.ProductName\r\n'); return readUntil(sock, Math.min(ms, 1200), (b) => /\r?\n/.test(b)); } : null);
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `${name} control port ${port} is closed` : `no answer on ${name} port ${port}` };
  if (idk) {
    const r = p.reply.trim();
    if (/^@/.test(r)) return { probe: p, cmd: true, fb: true, detail: `${name} answering · ${r.slice(0, 60)}` };
    return { probe: p, cmd: true, fb: false, detail: `${name} port ${port} open, no reply to @GSW` };
  }
  if (wyre) {         // WyreStorm: "VER <firmware>" (Telnet may add negotiation bytes first)
    const m = /VER ([^\r\n]*)/.exec(p.reply || '');
    if (m) return { probe: p, cmd: true, fb: true, detail: `${name} answering · firmware ${m[1].trim().slice(0, 40)}` };
    return { probe: p, cmd: true, fb: false, detail: `${name} port ${port} open, no reply to GET VER` };
  }
  if (lw3) {          // Lightware LW3: "pr /.ProductName=MX2-8x8-HDMI20"
    const m = /ProductName=(.*)/.exec(p.reply || '');
    if (m) return { probe: p, cmd: true, fb: true, detail: `${m[1].trim().slice(0, 60)} answering (LW3)` };
    return { probe: p, cmd: true, fb: false, detail: `${name} port ${port} open, no reply to GET /.ProductName` };
  }
  return { probe: p, cmd: true, fb: null, detail: `${name} control port ${port} open` };
}
// Lighting consoles. grandMA2: Telnet greeting + login. grandMA3 / ChamSys: OSC never answers, so only "on the network".
// Avolites Titan: the WebAPI answers GET /titan/get/2/System/SoftwareVersion.
async function lighting(d, ms) {
  if (d.model === 'ma3' || d.model === 'mq') return { probe: null, cmd: null, fb: null, detail: `${d.model === 'ma3' ? 'grandMA3' : 'ChamSys'} OSC can’t be confirmed (it doesn’t answer); check In / Out OSC on the console` };
  if (d.model === 'titan') {
    const port = d.port || 4430, p = await httpProbe(d.ip, port, '/titan/get/2/System/SoftwareVersion', ms);
    if (p.status) {
      if (p.status >= 400) return { probe: { state: 'open' }, cmd: false, fb: true, detail: `Titan WebAPI answered ${p.status}` };
      const v = String(p.body || '').replace(/["\s]+/g, ' ').trim().slice(0, 40);
      return { probe: { state: 'open' }, cmd: true, fb: true, detail: `Avolites Titan answering${v ? ' · v' + v : ''}` };
    }
    return { probe: { state: p.state || 'timeout' }, cmd: false, fb: false, detail: `no answer from the Titan WebAPI on port ${port}` };
  }
  if (d.model === 'onyx') {          // ONYX's Telnet gives no greeting that is documented: only the port can be checked
    const port = d.port || 2323, p = await tcpProbe(d.ip, port, ms);
    return p.state === 'open' ? { probe: p, cmd: true, fb: null, detail: `Obsidian ONYX Telnet port ${port} open` }
      : { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `ONYX Telnet port ${port} closed (Telnet off in Network Settings ▸ Interfaces?)` : `no answer on ONYX Telnet port ${port}` };
  }
  const port = d.port || 30000;
  const p = await tcpProbe(d.ip, port, ms, async (sock) => {
    const hi = await readUntil(sock, Math.min(ms, 1200), (b) => /login/i.test(b));
    sock.write(`Login "${String(d.user || 'administrator').replace(/"/g, '')}" "${String(d.password || '').replace(/"/g, '')}"\r\n`);
    return hi + await readUntil(sock, Math.min(ms, 1200), (b) => /Logged in as User|no login|wrong|invalid/i.test(b));
  });
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `grandMA2 Telnet port ${port} closed (Telnet login disabled?)` : `no answer on grandMA2 Telnet port ${port}` };
  const r = String(p.reply || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  if (/no login|wrong|invalid/i.test(r)) return { probe: p, cmd: false, fb: true, detail: 'grandMA2 refused the user / password' };
  const u = /Logged in as User\s*:?\s*"?([^"\r\n]+)/i.exec(r);
  if (u) return { probe: p, cmd: !/guest/i.test(u[1]), fb: true, detail: `grandMA2 · logged in as ${u[1].trim().slice(0, 30)}` };
  return { probe: p, cmd: true, fb: false, detail: `grandMA2 Telnet port ${port} open, no login reply` };
}
// Audio consoles. Yamaha RCP, Allen & Heath MIDI and Lawo Ember+ are TCP: the control port answering = ready. DiGiCo OSC never answers.
// Midas M32 answers an OSC "/xinfo" with its name and version (the Companion X32 module uses the same query).
function oscXinfo(host, port, ms) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket(net.isIPv6(host) ? 'udp6' : 'udp4');
    let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(t); try { sock.close(); } catch (_) { /* */ } resolve(r); };
    const t = setTimeout(() => finish(''), Math.min(ms, 1500));
    sock.on('error', () => finish(''));
    sock.on('message', (m) => finish(m.toString('latin1')));
    sock.bind(0, () => sock.send(Buffer.concat([Buffer.from('/xinfo\0\0', 'latin1'), Buffer.from(',\0\0\0', 'latin1')]), port, host, (e) => { if (e) finish(''); }));
  });
}
const AU_CHECK = { ycl: ['Yamaha RCP', 49280], ypm: ['Yamaha RCP', 49280], ytf: ['Yamaha RCP', 49280], ydm3: ['Yamaha RCP', 49280], ydm7: ['Yamaha RCP', 49280], asq: ['A&H MIDI', 51325], adl: ['A&H MIDI', 51325], aav: ['A&H MIDI', 51325], aqu: ['A&H MIDI', 51325],
  acq: ['A&H MIDI', 51325], agl: ['A&H MIDI', 51325], lmc: ['Lawo Ember+', 9000], lrb: ['Lawo Ember+', 9000] };
async function audio(d, ms) {
  if (d.model === 'dsd' || d.model === 'dqu') return { probe: null, cmd: null, fb: null, detail: 'DiGiCo OSC can’t be confirmed (it doesn’t answer); check External Control on the console' };
  if (d.model === 'm32') {
    const port = d.port || 10023, r = await oscXinfo(d.ip, port, ms);
    if (r.startsWith('/xinfo')) { const t = r.split('\0').filter((x) => x && x[0] !== ',' && x[0] !== '/'); return { probe: { state: 'open', reply: r }, cmd: true, fb: true, detail: `Midas / X32 answering${t.length ? ' · ' + t.slice(0, 3).join(' · ').slice(0, 60) : ''}` }; }
    return { probe: { state: 'timeout', reply: '' }, cmd: null, fb: false, detail: `no answer to /xinfo on UDP ${port} (is the console on this network?)` };
  }
  const [name, dport] = AU_CHECK[d.model] || ['Audio console', 0], port = d.port || dport, p = await tcpProbe(d.ip, port, ms);
  return p.state === 'open' ? { probe: p, cmd: true, fb: null, detail: `${name} port ${port} open` }
    : { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `${name} port ${port} is closed` : `no answer on ${name} port ${port}` };
}
async function custom(d, ms) {
  if (d.proto === 'udp' || d.proto === 'osc') return { probe: null, cmd: null, fb: null, detail: `${d.proto === 'osc' ? 'OSC' : 'UDP'} can’t be confirmed (it never answers)` };
  const port = d.port || (d.proto === 'http' ? 80 : 5000);
  const p = await tcpProbe(d.ip, port, ms);
  if (p.state !== 'open') return { probe: p, cmd: false, fb: false, detail: p.state === 'refused' ? `port ${port} is closed` : `no answer on port ${port}` };
  return { probe: p, cmd: true, fb: null, detail: `port ${port} open` };
}
const CHECKS = { wodir: woDirector, wonode: woNode, respc: resolume, hive, vmix, mil: millumin, stw: stagewall, kom: kommanderCheck, pj: pjlink, sw: switcher, lx: lighting, au: audio, custom };

// d = { key, kind, ip, port?, password?, proto?, webPort? }
async function checkOne(d, ms) {
  const t0 = Date.now();
  const host = String((d && d.ip) || '').trim();
  const base = { key: d && d.key, at: t0 };
  if (!host) return Object.assign(base, { net: false, cmd: false, fb: false, detail: 'no IP address set (open Devices)' });
  if (!HOST_OK.test(host)) return Object.assign(base, { net: false, cmd: false, fb: false, detail: 'not a valid IP address / host name' });
  const fn = CHECKS[d.kind];
  if (!fn) return Object.assign(base, { net: null, cmd: null, fb: null, detail: 'unknown device type' });
  const [pinged, r] = await Promise.all([ping(host, ms), fn(Object.assign({}, d, { ip: host }), ms).catch((e) => ({ cmd: false, fb: false, detail: String((e && e.message) || e) }))]);
  const isNet = pinged || answered(r.probe);
  const out = Object.assign(base, { net: isNet, cmd: r.cmd, fb: r.fb, detail: r.detail, ms: Date.now() - t0 });
  if (r.power) out.power = r.power;
  if (!isNet) Object.assign(out, { cmd: false, fb: false, detail: 'not on the network (no ping, no answer)' });
  return out;
}

async function checkDevices(list, timeoutMs) {
  const ms = Math.min(5000, Math.max(500, Number(timeoutMs) || 1500));
  const items = (Array.isArray(list) ? list : []).slice(0, 200);
  return Promise.all(items.map((d) => checkOne(d, ms)));
}

module.exports = { checkDevices };
