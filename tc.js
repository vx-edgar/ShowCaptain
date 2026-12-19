/*
 * tc.js — shared timecode core (used by the main process, renderer, audio worklet and tests).
 * Frame <-> timecode maths (incl. 29.97 drop-frame), LTC word builder,
 * MIDI Timecode messages, Art-Net ArtTimeCode packet and a tiny OSC encoder.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TC = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // fps = exact real-time rate, nominal = frames per timecode second,
  // mtc = MIDI Timecode rate code, art = Art-Net ArtTimeCode type
  const RATES = {
    '23.976':  { key: '23.976',  label: '23.976 fps',        fps: 24000 / 1001, nominal: 24, df: false, mtc: 0, art: 0 },
    '24':      { key: '24',      label: '24 fps (Film)',     fps: 24,           nominal: 24, df: false, mtc: 0, art: 0 },
    '25':      { key: '25',      label: '25 fps (EBU)',      fps: 25,           nominal: 25, df: false, mtc: 1, art: 1 },
    '29.97df': { key: '29.97df', label: '29.97 fps Drop-frame', fps: 30000 / 1001, nominal: 30, df: true,  mtc: 2, art: 2 },
    '29.97':   { key: '29.97',   label: '29.97 fps Non-drop',   fps: 30000 / 1001, nominal: 30, df: false, mtc: 3, art: 3 },
    '30':      { key: '30',      label: '30 fps',            fps: 30,           nominal: 30, df: false, mtc: 3, art: 3 }
  };

  const DF_DROP = 2;
  const DF_PER_MIN = 30 * 60 - DF_DROP;          // 1798
  const DF_PER_10MIN = DF_PER_MIN * 10 + DF_DROP; // 17982

  const pad = (n, w) => String(n).padStart(w || 2, '0');

  function framesPerDay(r) {
    return r.df ? DF_PER_10MIN * 6 * 24 : r.nominal * 86400;
  }

  function framesToTC(frames, r) {
    frames = Math.floor(frames);
    const day = framesPerDay(r);
    frames = ((frames % day) + day) % day;
    const n = r.nominal;
    if (r.df) {
      const d = Math.floor(frames / DF_PER_10MIN);
      const m = frames % DF_PER_10MIN;
      frames += 18 * d + (m >= DF_DROP ? DF_DROP * Math.floor((m - DF_DROP) / DF_PER_MIN) : 0);
    }
    return {
      f: frames % n,
      s: Math.floor(frames / n) % 60,
      m: Math.floor(frames / (n * 60)) % 60,
      h: Math.floor(frames / (n * 3600)) % 24
    };
  }

  function tcToFrames(t, r) {
    const n = r.nominal;
    let frames = ((t.h * 3600 + t.m * 60 + t.s) * n) + t.f;
    if (r.df) {
      const totalMin = t.h * 60 + t.m;
      frames -= DF_DROP * (totalMin - Math.floor(totalMin / 10));
    }
    return Math.max(0, frames);
  }

  function formatTC(t, r) {
    const sep = r && r.df ? ';' : ':';
    return pad(t.h) + ':' + pad(t.m) + ':' + pad(t.s) + sep + pad(t.f);
  }

  function framesToString(frames, r) {
    return formatTC(framesToTC(frames, r), r);
  }

  // Accepts 01:02:03:04, 1:2:3:4, 01;02;03;04, 01.02.03.04 or a bare digit run (e.g. 1000000 -> 00:10:00:00).
  // Returns the frame count (normalised to a valid label for the rate) or null.
  function parseToFrames(str, r) {
    if (typeof str !== 'string') return null;
    str = str.trim();
    if (!str) return null;
    let parts;
    if (/[:;., ]/.test(str)) {
      parts = str.split(/[:;., ]+/);
    } else if (/^\d{1,8}$/.test(str)) {
      const d = str.padStart(8, '0');
      parts = [d.slice(0, 2), d.slice(2, 4), d.slice(4, 6), d.slice(6, 8)];
    } else return null;
    if (parts.length !== 4 || parts.some((p) => !/^\d{1,2}$/.test(p))) return null;
    const t = { h: +parts[0], m: +parts[1], s: +parts[2], f: +parts[3] };
    if (t.h > 23 || t.m > 59 || t.s > 59 || t.f >= r.nominal) return null;
    // Drop-frame skips labels :00 and :01 at the start of every minute except each 10th minute.
    if (r.df && t.s === 0 && t.f < DF_DROP && t.m % 10 !== 0) t.f = DF_DROP;
    return tcToFrames(t, r);
  }

  // Step one segment (0=hours 1=minutes 2=seconds 3=frames) by `delta` units with carry into the
  // next segment. Drop-frame labels that do not exist are skipped in the direction of travel.
  function stepSegment(frames, seg, delta, r) {
    const n = r.nominal;
    const day = n * 86400;
    const unit = [n * 3600, n * 60, n, 1][seg];
    const t = framesToTC(frames, r);
    let label = ((t.h * 60 + t.m) * 60 + t.s) * n + t.f;
    const toTC = (l) => ({ f: l % n, s: Math.floor(l / n) % 60, m: Math.floor(l / (n * 60)) % 60, h: Math.floor(l / (n * 3600)) % 24 });
    label = (((label + delta * unit) % day) + day) % day;
    let nt = toTC(label);
    const dir = delta >= 0 ? 1 : -1;
    for (let g = 0; r.df && g < 4 && nt.s === 0 && nt.f < DF_DROP && nt.m % 10 !== 0; g++) {
      label = (((label + dir) % day) + day) % day;
      nt = toTC(label);
    }
    return tcToFrames(nt, r);
  }

  // ---------- LTC (SMPTE 12M) ----------
  // 80-bit word, bit 0 transmitted first. Returns Uint8Array(80).
  function ltcBits(t, r) {
    const b = new Uint8Array(80);
    const put = (start, len, val) => { for (let i = 0; i < len; i++) b[start + i] = (val >> i) & 1; };
    put(0, 4, t.f % 10);            put(8, 2, Math.floor(t.f / 10));
    put(16, 4, t.s % 10);           put(24, 3, Math.floor(t.s / 10));
    put(32, 4, t.m % 10);           put(40, 3, Math.floor(t.m / 10));
    put(48, 4, t.h % 10);           put(56, 2, Math.floor(t.h / 10));
    b[10] = r.df ? 1 : 0;           // drop-frame flag
    const sync = [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1];
    for (let i = 0; i < 16; i++) b[64 + i] = sync[i];
    // biphase-mark polarity correction: keep the number of 1s even.
    // Bit 27 for 24/30 fps systems, bit 59 for 25 fps.
    const pb = r.nominal === 25 ? 59 : 27;
    let ones = 0;
    for (let i = 0; i < 80; i++) ones += b[i];
    if (ones & 1) b[pb] = 1;
    return b;
  }

  function ltcDecodeWord(bits) {
    const g = (s, l) => { let v = 0; for (let i = 0; i < l; i++) v |= bits[s + i] << i; return v; };
    return {
      f: g(0, 4) + 10 * g(8, 2),
      s: g(16, 4) + 10 * g(24, 3),
      m: g(32, 4) + 10 * g(40, 3),
      h: g(48, 4) + 10 * g(56, 2),
      df: bits[10] === 1
    };
  }

  // ---------- MIDI Timecode ----------
  function mtcQuarterFrame(piece, t, r) {
    let d;
    switch (piece & 7) {
      case 0: d = t.f & 15; break;
      case 1: d = t.f >> 4; break;
      case 2: d = t.s & 15; break;
      case 3: d = t.s >> 4; break;
      case 4: d = t.m & 15; break;
      case 5: d = t.m >> 4; break;
      case 6: d = t.h & 15; break;
      default: d = ((t.h >> 4) & 1) | (r.mtc << 1); break;
    }
    return ((piece & 7) << 4) | (d & 15);
  }

  function mtcFullFrame(t, r) {
    return [0xF0, 0x7F, 0x7F, 0x01, 0x01, (r.mtc << 5) | t.h, t.m, t.s, t.f, 0xF7];
  }

  // ---------- Art-Net ArtTimeCode (OpCode 0x9700) ----------
  function artTimeCode(t, r) {
    const id = [0x41, 0x72, 0x74, 0x2D, 0x4E, 0x65, 0x74, 0x00]; // "Art-Net\0"
    return Uint8Array.from(id.concat([0x00, 0x97, 0, 14, 0, 0, t.f, t.s, t.m, t.h, r.art]));
  }

  // ---------- OSC ----------
  function oscMessage(address, args) {
    const out = [];
    const str = (s) => {
      const u = Array.from(new TextEncoder().encode(s)); u.push(0);
      while (u.length % 4) u.push(0);
      return u;
    };
    out.push.apply(out, str(address));
    out.push.apply(out, str(',' + args.map((a) => a.t).join('')));
    for (const a of args) {
      if (a.t === 's') out.push.apply(out, str(a.v));
      else {
        const dv = new DataView(new ArrayBuffer(4));
        if (a.t === 'i') dv.setInt32(0, a.v | 0, false); else dv.setFloat32(0, a.v, false);
        for (let i = 0; i < 4; i++) out.push(dv.getUint8(i));
      }
    }
    return Uint8Array.from(out);
  }

  // ---------- network timecode: the packets for one frame ----------
  // cfg = { art: {local, host, port} | null, osc: {host, port, fmt, address} | null, udp: {host, port, fmt} | null }
  // (what is on, built by the page); used by the page and by the timecode sender worker, so both send the same bytes.
  function framePackets(cfg, frame, r) {
    const t = framesToTC(frame, r), out = [];
    if (cfg.art) out.push({ kind: 'artnet', local: cfg.art.local, host: cfg.art.host, port: cfg.art.port, data: artTimeCode(t, r) });
    if (cfg.osc) {
      const o = cfg.osc;
      let args;
      switch (o.fmt) {
        case 'ints': args = [{ t: 'i', v: t.h }, { t: 'i', v: t.m }, { t: 'i', v: t.s }, { t: 'i', v: t.f }]; break;
        case 'frames': args = [{ t: 'i', v: frame }]; break;
        case 'seconds': args = [{ t: 'f', v: frame / r.fps }]; break;
        default: args = [{ t: 's', v: formatTC(t, r) }];
      }
      const addr = String(o.address || '').startsWith('/') ? o.address : '/' + (o.address || '');
      out.push({ kind: 'osc', local: '', host: o.host, port: o.port, data: oscMessage(addr, args) });
    }
    if (cfg.udp) {
      const u = cfg.udp, txt = formatTC(t, r);
      const body = u.fmt === 'json'
        ? JSON.stringify({ timecode: txt, h: t.h, m: t.m, s: t.s, f: t.f, frame, fps: r.fps, dropFrame: r.df }) + '\n'
        : u.fmt === 'textnl' ? txt + '\r\n' : txt;
      out.push({ kind: 'udp', local: '', host: u.host, port: u.port, data: new TextEncoder().encode(body) });
    }
    return out;
  }

  return {
    RATES, framesPerDay, framesToTC, tcToFrames, formatTC, framesToString, parseToFrames, stepSegment,
    ltcBits, ltcDecodeWord, mtcQuarterFrame, mtcFullFrame, artTimeCode, oscMessage, framePackets
  };
});
