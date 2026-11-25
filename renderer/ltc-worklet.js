/*
 * LTC generator AudioWorklet.
 * This file is concatenated after tc.js at runtime, so the global `TC` exists.
 * Biphase-mark: a transition at the start of every bit cell, plus one mid-cell for a "1".
 */
class LTCProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.running = false;
    this.rate = TC.RATES['25'];
    this.frame = 0;
    this.bits = new Uint8Array(80);
    this.bitIdx = 0;
    this.phase = 0;      // 0..1 inside the current bit cell
    this.half = false;
    this.level = 1;
    this.smooth = 0;
    this.mode = 2;       // 0 = left, 1 = right, 2 = both
    this.spb = sampleRate / (25 * 80);
    this.reportCounter = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'set') {
        this.rate = TC.RATES[m.rateKey] || this.rate;
        this.spb = sampleRate / (this.rate.fps * 80);
        this.frame = Math.max(0, m.frame | 0);
        this.loadFrame();
        // optional fractional position inside the frame (0..1) so a mid-frame start stays phase-accurate
        const fr = Math.min(0.9999, Math.max(0, m.frac || 0)) * 80;
        this.bitIdx = Math.floor(fr);
        this.phase = fr - this.bitIdx;
        this.half = this.phase >= 0.5;
        this.running = !!m.running;
      } else if (m.type === 'stop') {
        this.running = false;
      } else if (m.type === 'channel') {
        this.mode = m.mode;
      }
    };
  }

  loadFrame() {
    this.bits = TC.ltcBits(TC.framesToTC(this.frame, this.rate), this.rate);
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const L = out[0];
    const R = out[1] || null;
    const n = L.length;
    const alpha = 0.45; // gentle edge shaping (~40 us rise at 48 kHz)
    for (let i = 0; i < n; i++) {
      if (this.running) {
        this.phase += 1 / this.spb;
        if (!this.half && this.phase >= 0.5) {
          this.half = true;
          if (this.bits[this.bitIdx]) this.level = -this.level;
        }
        if (this.phase >= 1) {
          this.phase -= 1;
          this.half = false;
          this.bitIdx++;
          if (this.bitIdx >= 80) {
            this.bitIdx = 0;
            this.frame++;
            this.loadFrame();
          }
          this.level = -this.level;
        }
        this.smooth += (this.level - this.smooth) * alpha;
      } else {
        this.smooth += (0 - this.smooth) * alpha;
      }
      const v = this.smooth;
      L[i] = (this.mode === 1) ? 0 : v;
      if (R) R[i] = (this.mode === 0) ? 0 : v;
    }
    this.reportCounter += n;
    if (this.reportCounter >= 2400) {
      this.reportCounter = 0;
      this.port.postMessage({
        type: 'pos',
        pos: this.frame + (this.bitIdx + this.phase) / 80, // fractional frame position
        running: this.running
      });
    }
    return true;
  }
}

registerProcessor('ltc-gen', LTCProcessor);
