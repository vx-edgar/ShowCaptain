'use strict';
// Devices ▸ Find devices (runs in the main process). Two kinds of search, nothing is ever sent that changes a device:
//  1. Art-Net: an ArtPoll is sent (UDP 6454, broadcast); every Art-Net node and console answers with an ArtPollReply.
//     Art-Net 4 spec (art-net.org.uk, rev 1.4): "Art-Net uses only one port of 0x1936" (6454), source and destination alike, and
//     "ArtPollReply broadcast not allowed", so nodes answer by unicast to the port the poll came from: we bind 6454 ourselves.
//     ArtPoll = "Art-Net\0", OpCode 0x2000 (low byte first), ProtVer 0 / 14, Flags, DiagPriority (a 14-byte packet is valid).
//     The ArtPollReply field positions (name 26, long name 44, report 108, OEM 20, MAC 201, minimum 207 bytes) are from the
//     spec as remembered, not re-read for this release: shown as information only, never used to send anything.
//  2. Port check: every local network (max /22) is swept on the TCP ports below. A port that answers only says that
//     SOMETHING listens there, so the result says "probably". Ports come from the makers' documents (see DEVICE_INTEGRATIONS):
//       3019 WATCHOUT 7 external control API (HTTP) · 3040 WATCHOUT 6 production computer control · 3017 WATCHOUT node management
//       8099 vMix TCP API · 10606 Analog Way AWJ · 9999 Barco Event Master JSON-RPC · 6107 Lightware LW3
//       8001 NovaStar COEX · 5200 NovaStar NovaPro UHD Jr / VX
//     Not scanned: Millumin (OSC is UDP only, the docs name no TCP port or Bonjour name), NovaStar H series (UDP 6000),
//     Blackmagic (left out on purpose), PJLink (own scan under Projectors).
const net = require('net');
const dgram = require('dgram');
const { localNets } = require('./pjscan.js');

const PORTS = { 3019: 'wo7', 3040: 'wo6', 3017: 'wonode', 8099: 'vmix', 10606: 'awj', 9999: 'em', 6107: 'lw3', 8001: 'coex', 5200: 'nsvx' };

// what the open ports of one machine probably are -> [{ kind, label, model?, port }]
function classify(open) {
  const has = (p) => open.includes(p);
  const out = [];
  if (has(3019) || has(3040)) out.push({ kind: 'wodir', label: 'WATCHOUT director', port: has(3019) ? 3019 : 3040, note: [has(3040) ? 'WO6 3040' : '', has(3019) ? 'WO7 API 3019' : ''].filter(Boolean).join(' · ') });
  else if (has(3017)) out.push({ kind: 'wonode', label: 'WATCHOUT node', port: 3017, note: 'node management 3017' });
  if (has(8099)) out.push({ kind: 'vmix', label: 'vMix', port: 8099, note: 'API 8099' });
  if (has(10606)) out.push({ kind: 'sw', model: 'lp', label: 'Analog Way LivePremier / Aquilon / Zenith', port: 10606, note: 'AWJ 10606' });
  if (has(9999)) out.push({ kind: 'sw', model: 'em', label: 'Barco Event Master', port: 9999, note: 'JSON-RPC 9999' });
  if (has(6107)) out.push({ kind: 'sw', model: 'lwmx2', label: 'Lightware matrix (LW3)', port: 6107, note: 'LW3 6107' });
  if (has(8001) && !has(3017)) out.push({ kind: 'sw', model: 'nsmx', label: 'NovaStar MX / COEX', port: 8001, note: 'COEX 8001' });    // 8001 is also WATCHOUT's OSC over TCP
  if (has(5200)) out.push({ kind: 'sw', model: 'nsvx', label: 'NovaStar UHD Jr / VX', port: 5200, note: 'TCP 5200' });
  return out;
}

function probe(ip, port, ms) {
  return new Promise((resolve) => {
    const s = net.connect({ host: ip, port });
    const fin = (ok) => { clearTimeout(t); try { s.destroy(); } catch (_) { /* */ } resolve(ok); };
    const t = setTimeout(() => fin(false), ms);
    s.on('connect', () => fin(true)); s.on('error', () => fin(false));
  });
}

// ArtPoll: 14 bytes. Flags 0 = only answer this poll; priority 0x10 is irrelevant (diagnostics not requested).
const ARTPOLL = Buffer.from([0x41, 0x72, 0x74, 0x2d, 0x4e, 0x65, 0x74, 0x00, 0x00, 0x20, 0x00, 0x0e, 0x00, 0x10]);
const cstr = (b, from, len) => { const s = b.subarray(from, from + len); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('latin1').trim(); };
function parseReply(msg) {          // -> null or { name, longName, report, oem, mac }
  if (msg.length < 207 || msg.toString('latin1', 0, 8) !== 'Art-Net\0' || msg.readUInt16LE(8) !== 0x2100) return null;
  const mac = [...msg.subarray(201, 207)].map((x) => x.toString(16).padStart(2, '0')).join(':');
  return { name: cstr(msg, 26, 18), longName: cstr(msg, 44, 64), report: cstr(msg, 108, 64), oem: '0x' + msg.readUInt16BE(20).toString(16).padStart(4, '0'), mac: mac === '00:00:00:00:00:00' ? '' : mac };
}
function artnetScan(nets, ms, port, extraTo) {
  return new Promise((resolve) => {
    const found = new Map();
    let sock, closed = false;
    const end = () => { if (closed) return; closed = true; try { sock.close(); } catch (_) { /* */ } resolve([...found.values()]); };
    try { sock = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch (_) { return resolve([]); }
    sock.on('error', end);
    sock.on('message', (msg, rinfo) => { const r = parseReply(msg); if (r && !found.has(rinfo.address)) found.set(rinfo.address, Object.assign({ ip: rinfo.address }, r)); });
    sock.bind(port, () => {
      try { sock.setBroadcast(true); } catch (_) { /* */ }
      const to = new Set(['255.255.255.255', '2.255.255.255', '10.255.255.255', ...nets.map((n) => n.broadcast), ...(extraTo || [])]);     // spec default poll addresses + each local network
      for (const a of to) sock.send(ARTPOLL, port, a, () => {});
      setTimeout(end, ms);
    });
  });
}

// opts: { timeout, ports?, hosts?, artPort?, artTo? (the last four: tests only) , progress?(done,total) } -> { nets, found: [{ ip, kind, label, model?, port, note }], artnet: [{ ip, name, longName, report, oem, mac }] }
async function scanDevices(opts) {
  const o = opts || {};
  const test = Array.isArray(o.hosts);
  const ms = Math.min(3000, Math.max(200, Number(o.timeout) || 500));
  const nets = test ? [{ iface: 'test', address: '', broadcast: '127.255.255.255', hosts: o.hosts }] : localNets();
  const hosts = [...new Set(nets.flatMap((n) => n.hosts))];
  const ports = test && o.ports ? o.ports : Object.keys(PORTS).map(Number);
  const artP = artnetScan(test ? [] : nets, test ? 800 : 2200, Number(o.artPort) || 6454, test ? o.artTo : undefined).catch(() => []);
  const jobs = hosts.flatMap((ip) => ports.map((p) => [ip, p]));
  const open = new Map();
  let k = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(160, jobs.length) }, async () => {
    while (k < jobs.length) {
      const [ip, p] = jobs[k++];
      if (await probe(ip, p, ms)) { if (!open.has(ip)) open.set(ip, []); open.get(ip).push(p); }
      done++; if (o.progress && done % 64 === 0) o.progress(done, jobs.length);
    }
  }));
  const found = [];
  for (const [ip, list] of open) for (const c of classify(list)) found.push(Object.assign({ ip }, c));
  const n2 = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
  found.sort((a, b) => n2(a.ip) - n2(b.ip));
  const artnet = (await artP).sort((a, b) => n2(a.ip) - n2(b.ip));
  return { nets: nets.map((n) => ({ iface: n.iface, address: n.address, count: n.hosts.length })), found, artnet };
}

module.exports = { scanDevices, classify, parseReply, ARTPOLL, PORTS };
