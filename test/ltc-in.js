'use strict';
// Plain Node test for the LTC reader (external timecode input): node test/ltc-in.js
global.TC = require('../tc.js');
const { LTCDecoder } = require('../renderer/ltc-in-worklet.js');
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

// make an LTC signal: biphase mark at the given rate, amplitude, speed and noise
function signal(rateKey, startFrame, frames, sr, amp, speed, noise) {
  const r = TC.RATES[rateKey], spb = sr / (r.fps * 80) / speed, out = [];
  let level = 1, ph = 0;
  for (let k = 0; k < frames; k++) {
    const bits = TC.ltcBits(TC.framesToTC(startFrame + k, r), r);
    for (let i = 0; i < 80; i++) {
      level = -level;                                   // transition at the start of every bit
      const n = spb + ph, whole = Math.floor(n); ph = n - whole;
      for (let s = 0; s < whole; s++) {
        if (bits[i] && s === Math.floor(whole / 2)) level = -level;   // mid-bit transition for a 1
        out.push(level * amp + (Math.random() * 2 - 1) * noise);
      }
    }
  }
  return out;
}
function decode(sig, sr) { const d = new LTCDecoder(sr); for (const x of sig) d.push(x); return d.found; }
const str = (t) => [t.h, t.m, t.s, t.f].map((v) => String(v).padStart(2, '0')).join(':');

for (const [rk, sr] of [['25', 48000], ['30', 48000], ['24', 44100], ['29.97df', 48000], ['23.976', 96000]]) {
  const r = TC.RATES[rk], start = TC.parseToFrames('01:00:10:00', r);
  const got = decode(signal(rk, start, 50, sr, 0.5, 1, 0.01), sr);
  const first = got[0], last = got[got.length - 1];
  check(`${rk} fps @ ${sr} Hz: reads every frame in order`, got.length >= 47 /* the very last frame needs the next edge */ && str(last) === TC.framesToString(start + 48, r).replace(';', ':'), { n: got.length, first: first && str(first), last: last && str(last) });
}
const r = TC.RATES['25'], st = TC.parseToFrames('10:20:30:00', r);
check('quiet signal (amp 0.03) still reads', decode(signal('25', st, 30, 48000, 0.03, 1, 0.001), 48000).length >= 27);
check('5 % fast playback still reads', decode(signal('25', st, 30, 48000, 0.5, 1.05, 0.01), 48000).length >= 27);
check('inverted polarity still reads', decode(signal('25', st, 30, 48000, -0.5, 1, 0.01), 48000).length >= 27);
check('silence reads nothing', decode(new Array(48000).fill(0), 48000).length === 0);
console.log(failed ? '\nFAILED' : '\nall ltc-in checks passed');
process.exit(failed ? 1 : 0);
