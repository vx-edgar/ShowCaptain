'use strict';
// Find PJLink projectors on the local network (runs in the main process).
// 1. Every local IPv4 network (up to a /22 each) is swept on TCP 4352: a PJLink device greets with "PJLINK 0" or "PJLINK 1 <random>".
// 2. A PJLink class 2 search ("%2SRCH" UDP broadcast on 4352) also runs, so class 2 projectors answer even if slow on TCP.
// 3. Each one found is asked for its name, maker, model, class and power. Password-protected ones use the given password
//    (default "panasonic", the factory PJLink password of Panasonic projectors).
const net = require('net');
const os = require('os');
const dgram = require('dgram');
const crypto = require('crypto');

const ip2n = (ip) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const n2ip = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

// -> [{ iface, address, broadcast, hosts: [ip…] }]
function localNets(maxBits) {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || /^169\.254\./.test(a.address)) continue;
      const bits = Math.max(Number(String(a.cidr || '').split('/')[1]) || 24, 32 - (maxBits || 10));    // never more than 1022 hosts per network
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      const me = ip2n(a.address), base = (me & mask) >>> 0, bc = (base | (~mask >>> 0)) >>> 0;
      const hosts = [];
      for (let n = base + 1; n < bc; n++) if (n !== me) hosts.push(n2ip(n));
      out.push({ iface: name, address: a.address, broadcast: n2ip(bc), hosts });
    }
  }
  return out;
}

function talk(host, port, ms, work) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(t); try { sock.destroy(); } catch (_) { /* */ } resolve(v); };
    const t = setTimeout(() => finish(null), ms);
    sock.on('error', () => finish(null));
    sock.on('connect', () => { Promise.resolve(work(sock)).then(finish, () => finish(null)); });
  });
}
function readLine(sock, ms) {
  return new Promise((resolve) => {
    let buf = '';
    const end = () => { sock.removeListener('data', on); clearTimeout(timer); resolve(buf); };
    const timer = setTimeout(end, ms);
    const on = (d) => { buf += d.toString('latin1'); if (/\r/.test(buf)) end(); };
    sock.on('data', on);
  });
}

const PJ_POWER = { 0: 'standby', 1: 'on', 2: 'cooling down', 3: 'warming up' };
// Ask one PJLink device who it is. -> null (not PJLink) or { ip, port, auth, password, ok, name, maker, model, cls, power, error }
async function identify(ip, port, password, ms) {
  return talk(ip, port, ms, async (sock) => {
    const greet = (await readLine(sock, Math.min(ms, 1500))).trim();
    const m = /^PJLINK (0|1|ERRA)(?: ([0-9a-f]+))?/i.exec(greet);
    if (!m) return null;
    const r = { ip, port, auth: m[1] === '1', password: '', ok: true, name: '', maker: '', model: '', cls: '1', power: '' };
    if (/ERRA/i.test(m[1])) return Object.assign(r, { ok: false, error: 'refused the connection (ERRA)' });
    let prefix = '';
    if (r.auth) {
      if (!password) return Object.assign(r, { ok: false, error: 'needs a password' });
      prefix = crypto.createHash('md5').update(m[2] + password).digest('hex');
      r.password = password;
    }
    const ask = async (cls, cmd) => {
      sock.write(prefix + `%${cls}${cmd} ?\r`); prefix = '';    // the digest goes on the first command only
      const line = (await readLine(sock, 1200)).trim();
      if (/^PJLINK ERRA/i.test(line)) { const e = new Error('wrong password'); e.erra = true; throw e; }
      const body = line.split('=').slice(1).join('=');
      return /^ERR\d$/.test(body) ? '' : body;
    };
    try {
      r.name = await ask('1', 'NAME');
      r.maker = await ask('1', 'INF1');
      r.model = await ask('1', 'INF2');
      r.cls = (await ask('1', 'CLSS')) || '1';
      const p = await ask('1', 'POWR');
      r.power = PJ_POWER[p] || p;
    } catch (e) {
      if (e.erra) return Object.assign(r, { ok: false, password: '', error: 'wrong password' });
      throw e;
    }
    return r;
  });
}

// class 2 search: broadcast "%2SRCH", projectors answer "%2ACKN=<mac>" from their own IP
function srch(nets, ms) {
  return new Promise((resolve) => {
    const found = new Set();
    let sock;
    try { sock = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch (_) { return resolve([]); }
    const end = () => { try { sock.close(); } catch (_) { /* */ } resolve([...found]); };
    sock.on('error', end);
    sock.on('message', (msg, rinfo) => { if (/^%2ACKN=/i.test(msg.toString('latin1'))) found.add(rinfo.address); });
    sock.bind(4352, () => {
      try { sock.setBroadcast(true); } catch (_) { /* */ }
      const pkt = Buffer.from('%2SRCH\r', 'latin1');
      for (const n of nets) sock.send(pkt, 4352, n.broadcast, () => {});
      setTimeout(end, ms);
    });
    setTimeout(end, ms + 500);
  });
}

// opts: { password, port, timeout, hosts? (test only), progress?(done,total) } -> { nets:[…], found:[…] }
async function scanPjlink(opts) {
  const o = opts || {};
  const port = Number(o.port) || 4352, ms = Math.min(3000, Math.max(200, Number(o.timeout) || 600));
  const nets = Array.isArray(o.hosts) ? [{ iface: 'test', address: '', broadcast: '127.255.255.255', hosts: o.hosts }] : localNets();
  const hosts = [...new Set(nets.flatMap((n) => n.hosts))];
  const srchP = Array.isArray(o.hosts) ? Promise.resolve([]) : srch(nets, 1500).catch(() => []);
  const found = new Map();
  let i = 0, done = 0;
  const worker = async () => {
    while (i < hosts.length) {
      const ip = hosts[i++];
      const r = await identify(ip, port, o.password, ms + 2500).catch(() => null);
      // identify() waits for a greeting; a closed / missing host fails fast on connect
      if (r) found.set(ip, r);
    }
  };
  // a quick connect test first keeps the sweep fast: only hosts with 4352 open get the slower identify()
  const open = [];
  const probe = (ip) => new Promise((resolve) => {
    const s = net.connect({ host: ip, port });
    const fin = (ok) => { clearTimeout(t); try { s.destroy(); } catch (_) { /* */ } resolve(ok); };
    const t = setTimeout(() => fin(false), ms);
    s.on('connect', () => fin(true)); s.on('error', () => fin(false));
  });
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(128, hosts.length) }, async () => {
    while (k < hosts.length) { const ip = hosts[k++]; if (await probe(ip)) open.push(ip); done++; if (o.progress && done % 32 === 0) o.progress(done, hosts.length); }
  }));
  for (const ip of await srchP) if (!open.includes(ip)) open.push(ip);
  hosts.length = 0; hosts.push(...open); i = 0;
  await Promise.all(Array.from({ length: Math.min(16, hosts.length) }, worker));
  const list = [...found.values()].sort((a, b) => ip2n(a.ip) - ip2n(b.ip));
  return { nets: nets.map((n) => ({ iface: n.iface, address: n.address, count: n.hosts.length })), found: list };
}

module.exports = { scanPjlink, localNets, identify };
