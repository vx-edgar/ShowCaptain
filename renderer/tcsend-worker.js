'use strict';
// Timecode sender (a Worker; tc.js is put in front of this file when the page starts it, see renderer/tcsend.js).
// Sends the Art-Net / OSC / UDP timecode frames on its own thread, straight to the main process through a MessagePort,
// so drawing in the window (a video background, page transitions, a big Surface redraw) can no longer make frames late.
// The page stays the master clock: about every 50 ms, and at once when anything changes, it sends the clock line
//   st = { zero (ms, performance.timeOrigin + performance.now() at position 0), end (s; null = open), off (s, send offset),
//          rate (a TC.RATES entry), cfg (TC.framePackets cfg), seq (changes on every locate: the frame is sent again) }
// or null (not sending). Without a word from the page for HOLD ms the worker stops sending (the page is gone or stuck).
const HOLD = 500;
let port = null, st = null, at = 0, seq = null, last = -1;
const now = () => performance.timeOrigin + performance.now();
onmessage = (e) => {
  const d = e.data || {};
  if (d.type === 'port' && e.ports && e.ports[0]) { port = e.ports[0]; postMessage('ready'); }
  else if (d.type === 'sync') {
    st = d.st || null; at = now();
    if (st && st.seq !== seq) { seq = st.seq; last = -1; }
  }
};
function step() {
  if (!st || !port) return;
  const n = now();
  if (n - at > HOLD) return;
  const pos = (n - st.zero) / 1000;
  if (st.end != null && pos >= st.end) return;          // the page ends the cue (or goes on to the next one)
  const frame = Math.floor(Math.max(0, pos + st.off) * st.rate.fps + 1e-9);
  if (frame === last) return;
  last = frame;
  for (const p of TC.framePackets(st.cfg, frame, st.rate)) port.postMessage(p);
}
setInterval(step, 2);
