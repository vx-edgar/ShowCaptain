'use strict';
// Run with:  node test/test-core.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const TC = require('../tc.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n      ' + e.message); process.exitCode = 1; }
}

const R = TC.RATES;

test('non-drop conversion (25 fps)', () => {
  assert.deepStrictEqual(TC.framesToTC(90000, R['25']), { h: 1, m: 0, s: 0, f: 0 });
  assert.strictEqual(TC.tcToFrames({ h: 1, m: 2, s: 3, f: 4 }, R['25']), ((3600 + 120 + 3) * 25) + 4);
});

test('drop-frame conversion (29.97 DF)', () => {
  const r = R['29.97df'];
  assert.strictEqual(TC.framesToString(1799, r), '00:00:59;29');
  assert.strictEqual(TC.framesToString(1800, r), '00:01:00;02');   // frames 00,01 dropped
  assert.strictEqual(TC.framesToString(17981, r), '00:09:59;29');
  assert.strictEqual(TC.framesToString(17982, r), '00:10:00;00');  // no drop on the 10th minute
  assert.strictEqual(TC.framesToString(17982 * 6, r), '01:00:00;00');
});

test('frame <-> timecode round trip (all rates, whole day sample)', () => {
  for (const k of Object.keys(R)) {
    const r = R[k];
    const day = TC.framesPerDay(r);
    for (let f = 0; f < day; f += 997) {
      assert.strictEqual(TC.tcToFrames(TC.framesToTC(f, r), r), f, `${k} frame ${f}`);
    }
    assert.strictEqual(TC.tcToFrames(TC.framesToTC(day - 1, r), r), day - 1);
  }
  assert.strictEqual(TC.framesPerDay(R['29.97df']), 2589408);
});

test('parsing', () => {
  assert.strictEqual(TC.parseToFrames('01:00:00:00', R['25']), 90000);
  assert.strictEqual(TC.parseToFrames('1;0;0;0', R['25']), 90000);
  assert.strictEqual(TC.parseToFrames('01000000', R['25']), 90000);
  assert.strictEqual(TC.parseToFrames('1000000', R['25']), 90000);
  assert.strictEqual(TC.parseToFrames('00:00:00:25', R['25']), null);
  assert.strictEqual(TC.parseToFrames('nonsense', R['25']), null);
  // drop-frame label that does not exist is normalised to a valid frame
  assert.strictEqual(TC.framesToString(TC.parseToFrames('00:01:00;00', R['29.97df']), R['29.97df']), '00:01:00;02');
});

test('LTC word layout', () => {
  const t = { h: 12, m: 34, s: 56, f: 17 };
  const b = TC.ltcBits(t, R['25']);
  assert.strictEqual(b.length, 80);
  const d = TC.ltcDecodeWord(b);
  assert.deepStrictEqual({ h: d.h, m: d.m, s: d.s, f: d.f }, t);
  assert.strictEqual(d.df, false);
  assert.strictEqual(b[10], 0);
  assert.strictEqual(TC.ltcBits({ h: 0, m: 1, s: 0, f: 2 }, R['29.97df'])[10], 1); // DF flag
  assert.strictEqual(Array.from(b.slice(64)).join(''), '0011111111111101');       // sync word
  for (const k of Object.keys(R)) {
    for (let f = 0; f < 600; f++) {
      const bits = TC.ltcBits(TC.framesToTC(f * 7, R[k]), R[k]);
      const ones = bits.reduce((a, c) => a + c, 0);
      assert.strictEqual(ones % 2, 0, 'polarity bit keeps number of ones even');
    }
  }
});

// Run the real AudioWorklet code in a stub scope, then decode the audio it produces.
function runWorklet(rateKey, startFrame, seconds, sr, channelMode) {
  let Proc = null;
  const posted = [];
  const ctx = {
    TC, sampleRate: sr, console,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => posted.push(m), onmessage: null }; } },
    registerProcessor: (_n, cls) => { Proc = cls; }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'ltc-worklet.js'), 'utf8'), ctx);
  const p = new Proc();
  p.port.onmessage({ data: { type: 'channel', mode: channelMode } });
  p.port.onmessage({ data: { type: 'set', rateKey, frame: startFrame, running: true } });
  const blocks = Math.ceil(seconds * sr / 128);
  const L = new Float32Array(blocks * 128), Rr = new Float32Array(blocks * 128);
  for (let b = 0; b < blocks; b++) {
    const out = [[new Float32Array(128), new Float32Array(128)]];
    p.process([], out);
    L.set(out[0][0], b * 128); Rr.set(out[0][1], b * 128);
  }
  return { L, R: Rr, posted };
}

function decodeLTC(samples, sr, fps) {
  const spb = sr / (fps * 80);
  const edges = [];
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i - 1] < 0) !== (samples[i] < 0)) edges.push(i);
  }
  const bits = [];
  for (let i = 1; i < edges.length; i++) {
    const d = edges[i] - edges[i - 1];
    if (d > spb * 0.75) bits.push(0);
    else { // two half-cells make a 1
      if (i + 1 < edges.length && edges[i + 1] - edges[i] < spb * 0.75) { bits.push(1); i++; }
    }
  }
  const sync = '0011111111111101';
  const s = bits.join('');
  const out = [];
  let from = 0;
  for (;;) {
    const at = s.indexOf(sync, from);
    if (at < 0) break;
    if (at >= 64) out.push(TC.ltcDecodeWord(bits.slice(at - 64, at + 16)));
    from = at + 1;
  }
  return out;
}

for (const [key, start, sr] of [['25', 90000, 48000], ['30', 12345, 48000], ['29.97df', 1800, 44100], ['24', 5, 48000], ['29.97', 107999, 96000]]) {
  test(`LTC audio decodes back to the right timecode (${key} fps @ ${sr} Hz)`, () => {
    const r = R[key];
    const { L } = runWorklet(key, start, 2.0, sr, 2);
    const words = decodeLTC(L, sr, r.fps);
    assert.ok(words.length >= 2 * Math.floor(r.fps) - 3, `decoded ${words.length} words`);
    // consecutive and matching expected frames
    const first = TC.tcToFrames(words[0], r);
    assert.ok(first >= start && first <= start + 2, `first decoded frame ${first} vs start ${start}`);
    for (let i = 1; i < words.length; i++) {
      assert.strictEqual(TC.tcToFrames(words[i], r), first + i, `word ${i}`);
      assert.strictEqual(words[i].df, r.df);
    }
  });
}

test('LTC channel routing', () => {
  const left = runWorklet('25', 0, 0.3, 48000, 0);
  assert.ok(left.L.some((v) => Math.abs(v) > 0.5));
  assert.ok(left.R.every((v) => v === 0));
  const right = runWorklet('25', 0, 0.3, 48000, 1);
  assert.ok(right.L.every((v) => v === 0));
  assert.ok(right.R.some((v) => Math.abs(v) > 0.5));
  const both = runWorklet('25', 0, 0.3, 48000, 2);
  assert.deepStrictEqual(Array.from(both.L.slice(5000, 5100)), Array.from(both.R.slice(5000, 5100)));
});

test('LTC frame period is exact (drop-frame rate)', () => {
  const sr = 48000, r = R['29.97df'];
  const { posted } = runWorklet('29.97df', 0, 10.0, sr, 2);
  assert.ok(posted.length > 10);
  const last = posted[posted.length - 1];
  // ~10 s at 29.97 -> ~299 frames
  assert.ok(Math.abs(last.pos - 10 * r.fps) < 2, `pos ${last.pos}`);
});

test('MIDI Timecode quarter frames reassemble to the original time', () => {
  for (const k of ['24', '25', '29.97df', '30']) {
    const r = R[k];
    const t = { h: 23, m: 59, s: 58, f: 7 };
    const bytes = [0, 1, 2, 3, 4, 5, 6, 7].map((p) => TC.mtcQuarterFrame(p, t, r));
    bytes.forEach((b, p) => assert.strictEqual(b >> 4, p));
    const d = bytes.map((b) => b & 15);
    assert.strictEqual(d[0] | (d[1] << 4), t.f);
    assert.strictEqual(d[2] | (d[3] << 4), t.s);
    assert.strictEqual(d[4] | (d[5] << 4), t.m);
    assert.strictEqual(d[6] | ((d[7] & 1) << 4), t.h);
    assert.strictEqual(d[7] >> 1, r.mtc);
  }
  assert.deepStrictEqual(TC.mtcFullFrame({ h: 1, m: 2, s: 3, f: 4 }, R['25']), [0xF0, 0x7F, 0x7F, 0x01, 0x01, (1 << 5) | 1, 2, 3, 4, 0xF7]);
  assert.strictEqual(R['29.97df'].mtc, 2);
});

test('Art-Net ArtTimeCode packet', () => {
  const p = TC.artTimeCode({ h: 1, m: 2, s: 3, f: 4 }, R['29.97df']);
  assert.strictEqual(p.length, 19);
  assert.strictEqual(Buffer.from(p.slice(0, 8)).toString('latin1'), 'Art-Net\0');
  assert.strictEqual(p[8], 0x00); assert.strictEqual(p[9], 0x97);     // OpCode 0x9700 little-endian
  assert.strictEqual(p[10], 0); assert.strictEqual(p[11], 14);        // protocol version 14
  assert.deepStrictEqual(Array.from(p.slice(14)), [4, 3, 2, 1, 2]);   // frames, secs, mins, hours, type=DF
  assert.strictEqual(TC.artTimeCode({ h: 0, m: 0, s: 0, f: 0 }, R['24'])[18], 0);
  assert.strictEqual(TC.artTimeCode({ h: 0, m: 0, s: 0, f: 0 }, R['25'])[18], 1);
  assert.strictEqual(TC.artTimeCode({ h: 0, m: 0, s: 0, f: 0 }, R['30'])[18], 3);
});

test('OSC encoding', () => {
  const m = TC.oscMessage('/timecode', [{ t: 's', v: '01:02:03:04' }]);
  assert.strictEqual(m.length % 4, 0);
  assert.strictEqual(Buffer.from(m).toString('latin1').replace(/\0+/g, '|'), '/timecode|,s|01:02:03:04|');
  const n = TC.oscMessage('/tc/frames', [{ t: 'i', v: 258 }, { t: 'f', v: 1.5 }]);
  assert.strictEqual(n.length % 4, 0);
  const dv = new DataView(n.buffer);
  assert.strictEqual(dv.getInt32(n.length - 8, false), 258);
  assert.strictEqual(dv.getFloat32(n.length - 4, false), 1.5);
});

console.log(`\n${passed} tests passed` + (process.exitCode ? ' (with failures)' : ''));
