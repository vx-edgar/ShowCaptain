/*
 * LTC reader (external timecode input).
 * Concatenated after tc.js at runtime, so the global `TC` exists (TC.ltcDecodeWord).
 * Biphase-mark: every bit cell starts with a transition; a "1" has one more in the middle.
 * We time the gaps between zero crossings: a long gap = 0, two short gaps = 1. The bit length
 * adapts on its own, so 23.976 to 30 fps and slow / fast playback all lock.
 */
class LTCDecoder {
  constructor(sr) {
    this.sr = sr;
    this.T = sr / 2000;          // samples per bit (starts at 25 fps, adapts)
    this.sign = 0;
    this.cnt = 0;
    this.env = 0;
    this.short = 0;              // length of a first half-bit waiting for its partner (0 = none)
    this.win = new Uint8Array(80);
    this.n = 0;
    this.found = [];             // decoded frames: { h, m, s, f, df, at } (at = sample index at the end of the frame)
    this.pos = 0;
  }
  push(x) {
    this.pos++; this.cnt++;
    const a = x < 0 ? -x : x;
    this.env = a > this.env ? a : this.env * 0.9995;
    const th = Math.max(0.005, this.env * 0.2);
    let s = this.sign;
    if (x > th) s = 1; else if (x < -th) s = -1;
    if (s !== this.sign) {
      if (this.sign !== 0) this.edge(this.cnt);
      this.sign = s; this.cnt = 0;
    }
    if (this.cnt > this.T * 6) { this.short = 0; this.n = 0; }   // silence / no signal
  }
  edge(d) {
    const T = this.T;
    if (d > T * 0.75) {                                  // a whole bit cell = 0
      this.short = 0;
      if (d < T * 1.5) { this.T = T * 0.97 + d * 0.03; this.bit(0); } else this.n = 0;
    } else if (d > T * 0.25) {                           // half a cell: two of them = 1
      if (this.short) { this.T = T * 0.97 + (this.short + d) * 0.03; this.short = 0; this.bit(1); } else this.short = d;
    } else { this.short = 0; this.n = 0; }               // glitch
  }
  bit(b) {
    this.win.copyWithin(0, 1); this.win[79] = b; this.n++;
    if (this.n < 80) return;
    const w = this.win;
    // sync word 0011 1111 1111 1101 at the end of the frame (forward play)
    if (w[64] || w[65] || !w[66] || w[78] || !w[79]) return;
    for (let i = 67; i < 78; i++) if (!w[i]) return;
    const t = TC.ltcDecodeWord(w);
    if (t.f > 39 || t.s > 59 || t.m > 59 || t.h > 23) return;
    this.found.push({ h: t.h, m: t.m, s: t.s, f: t.f, df: t.df, at: this.pos, spb: this.T });
    this.n = 0;
  }
}

if (typeof registerProcessor === 'function') {
  class LTCInProcessor extends AudioWorkletProcessor {
    constructor() { super(); this.dec = new LTCDecoder(sampleRate); }
    process(inputs) {
      const ch = inputs[0] && inputs[0][0];
      if (!ch) return true;
      const d = this.dec;
      for (let i = 0; i < ch.length; i++) d.push(ch[i]);
      if (d.found.length) {
        const last = d.found[d.found.length - 1];
        d.found.length = 0;
        // how long ago (in seconds) that frame ended, and the bit rate -> frames per second
        this.port.postMessage({ type: 'tc', h: last.h, m: last.m, s: last.s, f: last.f, df: last.df, ago: (d.pos - last.at) / sampleRate, fps: sampleRate / (last.spb * 80) });
      }
      return true;
    }
  }
  registerProcessor('ltc-in', LTCInProcessor);
}
if (typeof module !== 'undefined') module.exports = { LTCDecoder };
