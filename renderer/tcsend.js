'use strict';
// Network timecode (Art-Net / OSC / UDP) sent from its own thread: the page side. Used by TC Timeline / Surface and TC Cue.
//   SCTcSend.start()          once at start-up: starts the sender worker and asks the main process for a direct line
//   SCTcSend.on               true once the worker sends the frames (until then the page sends them itself, as before)
//   SCTcSend.cfg(S)           what is switched on (the packets' settings)
//   SCTcSend.sync(st)         every tick: st = { p0, t0 (the page's clock: position p0 s at performance.now() t0), end, off, rate, cfg }
//                             while frames go out, null when not
//   SCTcSend.reset()          a locate: send the current frame again
(function () {
  let w = null, ready = false, seq = 0, sent = null, sentAt = 0, key = '';
  const abs = (t) => performance.timeOrigin + t;
  async function start() {
    if (w || !window.native || !window.native.tcPort || !window.native.readSource) return;
    try {
      const src = (await window.native.readSource('tc.js')) + '\n' + (await window.native.readSource('renderer/tcsend-worker.js'));
      w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = (e) => { if (e.data === 'ready') ready = true; };
      w.onerror = () => { ready = false; };           // the page goes on sending by itself
      // the main process answers with a MessagePort; the preload hands it to this page with window.postMessage
      const port = await new Promise((res) => {
        const done = (p) => { removeEventListener('message', on); clearTimeout(t); res(p); };
        const on = (e) => { if (e.source === window && e.data && e.data.scTcPort) done(e.ports[0] || null); };
        const t = setTimeout(() => done(null), 5000);
        addEventListener('message', on);
        window.native.tcPort();
      });
      if (port) w.postMessage({ type: 'port' }, [port]); else { w.terminate(); w = null; }
    } catch (_) { ready = false; w = null; }
  }
  function cfg(S) {
    const o = S.out;
    return {
      art: o.artnet.on && !(S.manual && S.manual.mode === 'ext' && o.chase && o.chase.src === 'artnet') ? { local: o.artnet.local, host: o.artnet.host, port: o.artnet.port } : null,
      osc: o.osc.on ? { host: o.osc.host, port: o.osc.port, fmt: o.osc.fmt, address: o.osc.address } : null,
      udp: o.udp.on ? { host: o.udp.host, port: o.udp.port, fmt: o.udp.fmt } : null
    };
  }
  function sync(s) {
    if (!w) return;
    if (!s) { if (sent !== null) { sent = null; key = ''; w.postMessage({ type: 'sync', st: null }); } return; }
    const st = { zero: abs(s.t0) - s.p0 * 1000, end: Number.isFinite(s.end) ? s.end : null, off: s.off, rate: s.rate, cfg: s.cfg, seq };
    const k = JSON.stringify([st.end, st.off, st.rate.key, st.cfg, st.seq]);
    // the clock line moves a little all the time (audio file / external TC follow): tell the worker when it moved 0.2 ms,
    // when anything else changed, and at least every 50 ms (so it knows the page is still there)
    const t = performance.now();
    if (k === key && sent && Math.abs(st.zero - sent.zero) < 0.2 && t - sentAt < 50) return;
    key = k; sent = st; sentAt = t;
    w.postMessage({ type: 'sync', st });
  }
  window.SCTcSend = { start, cfg, sync, reset() { seq++; }, get on() { return ready; } };
})();
