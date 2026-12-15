'use strict';
/* Logitech MX Master 4 taps, shared by TC Cue, TC Timeline and the Surface.
 * The app's main process sends them to the Haptic Web Plugin in Logi Options+ (see mxhaptic.js); it also holds the on/off switch,
 * so a tap here when it's off, or with no mouse / plugin, simply does nothing.
 *   SCHaptic.tap(kind)     kind: 'tap' (press / release) · 'tick' (slider / knob step) · 'go' (GO, Fire now, Test) · 'mode' · 'snap'
 *   SCHaptic.ticker(it)    a small helper for sliders / knobs: call .move(value) while dragging, a tick each tenth of the range
 * The GO, Fire now / Test (▶) buttons and the view / mode switches tap by themselves, from one listener below. */
(function () {
  const send = (kind) => { try { if (window.native && window.native.haptic) window.native.haptic(kind); } catch (_) { /* */ } };
  const ticker = (it) => {
    const span = () => ((it.max - it.min) || 1);
    let k = Math.round((it.value - it.min) / span() * 10), t = 0;
    return { move(v) { const n = Math.round((v - it.min) / span() * 10), now = performance.now(); if (n !== k) { k = n; if (now - t >= 60) { t = now; send('tick'); } } } };
  };
  const GO = '.go, .gocue, [data-cda="test"], [data-sa="test"], [data-fa="test"], [data-sx="test"], [data-ma="fire"], [data-dva="test"]';
  const MODE = '#viewSw button, #fireMode button, .pagetab, .tab, #firePages [data-pg]';
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.target || !e.target.closest) return;
    const b = e.target.closest('button, [role="tab"]');
    if (!b || b.disabled) return;
    if (b.matches(GO)) send('go');
    else if (b.matches(MODE) && !b.classList.contains('on') && !b.classList.contains('active')) send('mode');   // only a real change
  }, true);
  window.SCHaptic = { tap: send, ticker };
})();
