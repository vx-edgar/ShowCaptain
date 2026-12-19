'use strict';
// Surface page transitions (None / Slide / Crossfade / Wipe), shared by the PC Surface and the iPad / web remote + Show window.
// Before the new page is drawn, snap() copies what is on screen into a "ghost" laid exactly over it (videos become a still
// picture of their current frame); after the new page is drawn, play() moves the ghost away:
//   slide:     ghost slides out, the new page (els) slides in from the other side (dir 1 = next page, -1 = previous)
//   crossfade: ghost fades out over the new page
//   wipe:      a soft-edged line sweeps across at `angle` degrees (0 = left to right, 90 = top to bottom), `feather` % wide
(function () {
  const TYPES = { none: 'None', slide: 'Slide', crossfade: 'Crossfade', wipe: 'Wipe' };
  const clean = (t) => {
    t = t && typeof t === 'object' ? t : {};
    const n = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
    return { type: TYPES[t.type] ? t.type : 'slide', ms: n(t.ms, 100, 3000, 340), angle: ((n(t.angle, -360, 360, 0) % 360) + 360) % 360, feather: n(t.feather, 0, 100, 20) };
  };
  const still = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let live = null;                       // the running transition: a new page change ends it at once
  function stop() { if (live) { live.end(); live = null; } }
  // els: the elements to copy, back to front, each at its own place on screen; box: the ghost's area (an element or a rect);
  // bg: a colour behind them (so an empty old page still covers the new one)
  function snap(els, box, bg) {
    stop();
    const ghost = document.createElement('div');
    ghost.className = 'pgghost'; ghost.setAttribute('aria-hidden', 'true');
    const R = box && box.getBoundingClientRect ? box.getBoundingClientRect() : box || { left: 0, top: 0, width: innerWidth, height: innerHeight };
    // no colour given (or a see-through one): the first solid colour behind the box, so gaps in the old page do not show the new one
    const clear = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
    if (clear(bg)) for (let e = (box && box.nodeType === 1 ? box : els.find((x) => x)) || null; e && clear(bg); e = e.parentElement) bg = getComputedStyle(e).backgroundColor;
    if (clear(bg)) bg = getComputedStyle(document.body).backgroundColor;
    Object.assign(ghost.style, { position: 'fixed', left: R.left + 'px', top: R.top + 'px', width: R.width + 'px', height: R.height + 'px', overflow: 'hidden', pointerEvents: 'none', zIndex: '2', background: bg || '' });
    for (const el of els) {
      if (!el || !el.offsetWidth) continue;
      const r = el.getBoundingClientRect(), c = el.cloneNode(true);
      // ids stay on the copy: the page's look comes from id rules (#bgl no-repeat / size, #main layout), and without them the
      // background tiled and the elements moved. The ghost sits at the end of <body>, so a lookup by id still finds the real page first.
      // a playing video would restart (or show nothing) in the copy: put a still of its current frame there instead
      // the canvas keeps copying the live video while the copy is on screen (a background video goes on playing through the change),
      // and stops when that video is gone or plays something else (then the last frame stays)
      const vs = el.querySelectorAll('video'), cv = c.querySelectorAll('video');
      vs.forEach((v, i) => {
        const k = document.createElement('canvas'); k.width = v.videoWidth || 2; k.height = v.videoHeight || 2; k.className = v.className; k.style.cssText = v.style.cssText;
        const g2 = k.getContext('2d'), src = v.currentSrc;
        const draw = () => { if (!v.isConnected || v.currentSrc !== src || v.readyState < 2) return false; try { g2.drawImage(v, 0, 0, k.width, k.height); } catch (e) { return false; } return true; };
        draw();
        (ghost._live = ghost._live || []).push(draw);
        if (cv[i]) cv[i].replaceWith(k);
      });
      // inset first: it is the shorthand for left/top, so set after them it would undo them (the copy jumped to the top)
      Object.assign(c.style, { inset: 'auto', position: 'absolute', left: (r.left - R.left) + 'px', top: (r.top - R.top) + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', boxSizing: 'border-box', transform: 'none', overflow: 'hidden' });
      ghost.appendChild(c);
      if (el.scrollTop || el.scrollLeft) (ghost._scroll = ghost._scroll || []).push([c, el.scrollTop, el.scrollLeft]);
    }
    return ghost;
  }
  // host: where the ghost goes (it is fixed, so only the stacking matters); els: the new page's parts (they slide in)
  function play(ghost, cfg, dir, els, host) {
    const t = clean(cfg);
    if (t.type === 'none' || still() || !ghost.animate) return;
    (host || document.body).appendChild(ghost);
    for (const [c, y, x] of ghost._scroll || []) { c.scrollTop = y; c.scrollLeft = x; }      // same scroll as the old page, before the first frame
    const o = { duration: t.ms, easing: 'cubic-bezier(.65,0,.35,1)' }, anims = [];
    let raf = 0;
    let vraf = 0;
    const end = () => {
      cancelAnimationFrame(raf); cancelAnimationFrame(vraf); anims.forEach((a) => a.cancel()); ghost.remove(); if (live && live.ghost === ghost) live = null;
      ghost._live = null; ghost.querySelectorAll('canvas').forEach((k) => { k.width = 0; k.height = 0; });      // free the video stills now (a full-HD still is 8 MB; waiting for the garbage collector let memory pile up)
    };
    if (ghost._live) { const tick = () => { ghost._live = ghost._live.filter((d) => d()); if (ghost._live.length) vraf = requestAnimationFrame(tick); }; vraf = requestAnimationFrame(tick); }
    live = { ghost, end };
    if (t.type === 'slide') {
      const d = (ghost.offsetWidth || innerWidth) * (dir < 0 ? -1 : 1);
      anims.push(ghost.animate([{ transform: 'none' }, { transform: `translateX(${-d}px)` }], o));
      for (const el of els || []) if (el) anims.push(el.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], o));
      anims[0].onfinish = end;
    } else if (t.type === 'crossfade') {
      anims.push(ghost.animate([{ opacity: 1 }, { opacity: 0 }], o));
      anims[0].onfinish = end;
    } else {             // wipe: the ghost's mask goes from all shown to all hidden along the angle, with a soft edge
      const ang = t.angle + 90, f = t.feather, t0 = performance.now();
      const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const step = (now) => {
        const x = Math.min(1, (now - t0) / t.ms), p = -f + ease(x) * (100 + f);      // the edge travels from just before the start to past the end
        const m = `linear-gradient(${ang}deg, transparent ${p.toFixed(2)}%, #000 ${(p + f).toFixed(2)}%)`;
        ghost.style.webkitMaskImage = ghost.style.maskImage = m;
        if (x < 1) raf = requestAnimationFrame(step); else end();
      };
      step(t0);
    }
  }
  window.SCPageTrans = { TYPES, clean, snap, play, stop };
})();
