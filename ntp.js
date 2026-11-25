'use strict';
// Minimal SNTP client (UDP 123): measures the offset between this PC's clock and an atomic-clock-backed NTP server.
const dgram = require('dgram');
const NTP_EPOCH = 2208988800;   // seconds between 1900 and 1970

function tsToMs(buf, o) { return (buf.readUInt32BE(o) - NTP_EPOCH) * 1000 + (buf.readUInt32BE(o + 4) / 4294967296) * 1000; }

function query(server, port = 123, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    const pkt = Buffer.alloc(48);
    pkt[0] = 0x1b;                                  // LI 0, version 3, mode 3 (client)
    let t0;
    const done = (err, v) => { clearTimeout(timer); try { sock.close(); } catch (_) { /* */ } err ? reject(err) : resolve(v); };
    const timer = setTimeout(() => done(new Error('no reply from ' + server)), timeout);
    sock.on('error', (e) => done(e));
    sock.on('message', (m) => {
      const t3 = Date.now() + (performance.now() % 1) * 0;   // ms
      if (m.length < 48) return done(new Error('short NTP reply'));
      const stratum = m[1];
      if (stratum === 0) return done(new Error('server refused (kiss-o-death)'));
      const t1 = tsToMs(m, 32), t2 = tsToMs(m, 40);
      if (!t1 || !t2) return done(new Error('server clock not synchronised'));
      done(null, { server, offsetMs: ((t1 - t0) + (t2 - t3)) / 2, delayMs: (t3 - t0) - (t2 - t1), stratum });
    });
    sock.send(pkt, port, server, (err) => { t0 = Date.now(); if (err) done(err); });
  });
}

// Several samples, keep the one with the smallest round-trip (most trustworthy).
async function measure(server, port, samples = 4) {
  let best = null, lastErr = null;
  for (let i = 0; i < samples; i++) {
    try { const r = await query(server, port); if (!best || r.delayMs < best.delayMs) best = r; }
    catch (e) { lastErr = e; if (!best && i === 1) break; }
    await new Promise((r) => setTimeout(r, 120));
  }
  if (!best) throw lastErr || new Error('no reply');
  return best;
}

// Regional pool from the PC's time zone (e.g. "Asia/Dubai" -> asia.pool.ntp.org), then global fall-backs.
function serversForZone(tz) {
  const region = { Africa: 'africa', America: 'north-america', Asia: 'asia', Europe: 'europe', Australia: 'oceania', Pacific: 'oceania', Atlantic: 'europe', Indian: 'asia' }[String(tz || '').split('/')[0]];
  const list = [];
  if (region) list.push(region + '.pool.ntp.org');
  list.push('time.cloudflare.com', 'time.google.com', 'time.windows.com', 'pool.ntp.org');
  return list;
}

async function syncAuto(preferred, tz) {
  const list = (preferred && preferred.trim() ? [preferred.trim()] : []).concat(serversForZone(tz));
  let lastErr = null;
  for (const s of list) {
    try { return await measure(s); } catch (e) { lastErr = e; }
  }
  throw new Error('Could not reach any time server (' + ((lastErr && lastErr.message) || 'offline') + ')');
}

module.exports = { query, measure, syncAuto, serversForZone };
