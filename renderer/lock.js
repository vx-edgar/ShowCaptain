/* Lock the controls: a full-window cover with an optional message and an iOS-style "slide to unlock".
   Shared by the Panel on the PC (renderer/app.js), the iPad / browser remote and the pop-out Show window (remote/index.html;
   remote.js serves this file at /lock.js). No time-out: it stays locked until someone slides it open.
   SCLock.ask(onLock(msg, blur)) asks for the optional message and how much to blur what is behind, then calls onLock
   SCLock.lock(msg, onUnlock, blur) covers the window (blur = Gaussian blur in px, 0 to 40); onUnlock runs after the slide
   SCLock.locked()            true while the cover is up */
(function (root) {
  'use strict';
  const CSS = `
.sclk, .sclk-ask { position:fixed; inset:0; z-index:9999; display:flex; flex-direction:column; align-items:center; justify-content:center; font-family:var(--sans, "Segoe UI", system-ui, sans-serif); color:var(--text, #e6e6ea); -webkit-user-select:none; user-select:none; touch-action:none; }
.sclk { --blur:14px; background:color-mix(in srgb, var(--bg, #111) 45%, transparent); -webkit-backdrop-filter:blur(var(--blur)); backdrop-filter:blur(var(--blur)); gap:1.4rem; padding:2rem 1rem calc(2rem + env(safe-area-inset-bottom)); animation:sclkIn .18s ease-out; }
.sclk.out { animation:sclkOut .22s ease-in forwards; }
@keyframes sclkIn { from { opacity:0; } } @keyframes sclkOut { to { opacity:0; } }
.sclk-ico { width:64px; height:64px; color:var(--muted, #8b8b94); }
.sclk-msg { font-size:clamp(1.4rem, 4vw, 2.6rem); font-weight:600; text-align:center; max-width:min(90vw, 40ch); line-height:1.2; white-space:pre-wrap; overflow-wrap:anywhere; }
.sclk-msg:empty { display:none; }
.sclk-sub { color:var(--muted, #8b8b94); font-size:.95rem; letter-spacing:.04em; }
.sclk-track { position:relative; width:min(380px, 84vw); height:66px; border-radius:33px; background:color-mix(in srgb, var(--panel, #232326) 80%, black); border:1px solid var(--line, #38383d); margin-top:2.5rem; overflow:hidden; box-shadow:inset 0 2px 6px #0008; }
.sclk-txt { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding-left:60px; font-size:1.15rem; letter-spacing:.03em; pointer-events:none;
  color:transparent; background:linear-gradient(90deg, #ffffff40 0%, #ffffff40 40%, #fff 50%, #ffffff40 60%, #ffffff40 100%); background-size:250% 100%; -webkit-background-clip:text; background-clip:text; animation:sclkShine 2.6s linear infinite; }
@keyframes sclkShine { from { background-position:100% 0; } to { background-position:-150% 0; } }
.sclk-knob { position:absolute; top:5px; left:5px; width:56px; height:56px; border-radius:50%; background:#f4f4f6; color:#222; display:grid; place-items:center; box-shadow:0 2px 8px #0009; cursor:grab; touch-action:none; }
.sclk-knob:active { cursor:grabbing; }
.sclk-knob svg { width:26px; height:26px; }
.sclk-knob.back { transition:left .25s cubic-bezier(.3,1.4,.6,1); }
.sclk-ask { background:#000a; }
.sclk-ask form { background:var(--panel, #232326); border:1px solid var(--line, #38383d); border-radius:14px; padding:1.3rem; width:min(24rem, 90vw); display:flex; flex-direction:column; gap:.8rem; box-shadow:0 20px 60px #000a; }
.sclk-ask b { font-size:1.1rem; }
.sclk-ask small { color:var(--muted, #8b8b94); }
.sclk-ask input { font:1.05rem var(--sans, sans-serif); padding:.65rem .75rem; border-radius:8px; border:1px solid var(--line, #38383d); background:var(--bg, #161618); color:inherit; -webkit-user-select:text; user-select:text; }
.sclk-ask label.blur { display:flex; align-items:center; gap:.7rem; font-size:.95rem; }
.sclk-ask label.blur input { flex:1; padding:0; accent-color:var(--accent, #3b8eea); }
.sclk-ask label.blur output { font:600 .9rem var(--mono, monospace); min-width:3.2em; text-align:right; color:var(--muted, #8b8b94); }
.sclk-ask .row { display:flex; gap:.6rem; justify-content:flex-end; }
.sclk-ask button { font:600 1rem var(--sans, sans-serif); padding:.6rem 1.2rem; border-radius:8px; border:1px solid var(--line, #38383d); background:var(--panel-2, #2c2c30); color:inherit; cursor:pointer; }
.sclk-ask button.go { background:var(--accent, #3b8eea); border-color:var(--accent, #3b8eea); color:#fff; }`;
  const I_LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.2" fill="currentColor"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
  const I_ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let cover = null;
  const BLUR_KEY = 'sc-lock-blur';
  const getBlur = () => { try { const v = Number(localStorage.getItem(BLUR_KEY)); return Number.isFinite(v) && localStorage.getItem(BLUR_KEY) !== null ? Math.max(0, Math.min(40, v)) : 14; } catch (_) { return 14; } };
  function injectCss() {
    if (document.getElementById('sclk-css')) return;
    const st = document.createElement('style'); st.id = 'sclk-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  // while locked, keys, the wheel and right-clicks reach nothing behind the cover
  const block = (e) => { if (!cover) return; e.stopPropagation(); if (e.type !== 'keyup') e.preventDefault(); };
  const EVTS = ['keydown', 'keyup', 'keypress', 'wheel', 'contextmenu'];

  function ask(onLock) {
    injectCss();
    const box = document.createElement('div');
    box.className = 'sclk-ask';
    box.innerHTML = `<form><b>Lock the controls</b><small>Nothing can be pressed until someone slides to unlock.</small>
      <input type="text" maxlength="200" placeholder="Message (optional), e.g. Back in 5 minutes" aria-label="Message">
      <label class="blur">Blur background <input type="range" min="0" max="40" step="1" value="${getBlur()}" aria-label="Blur background"><output>${getBlur()} px</output></label>
      <div class="row"><button type="button" data-k="no">Cancel</button><button type="submit" class="go">Lock</button></div></form>`;
    const close = () => box.remove();
    box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });
    box.querySelector('[data-k="no"]').addEventListener('click', close);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    // the slider shows the blur live on what is behind the dialog
    const rng = box.querySelector('.blur input'), out = box.querySelector('.blur output');
    const show = () => { const v = Number(rng.value); out.textContent = v + ' px'; box.style.webkitBackdropFilter = box.style.backdropFilter = v ? `blur(${v}px)` : ''; };
    rng.addEventListener('input', show); show();
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault(); const msg = box.querySelector('input[type=text]').value.trim(), blur = Number(rng.value);
      try { localStorage.setItem(BLUR_KEY, String(blur)); } catch (_) { /* */ }
      close(); onLock(msg, blur);
    });
    document.body.appendChild(box);
    setTimeout(() => box.querySelector('input[type=text]').focus(), 30);
  }

  function lock(msg, onUnlock, blur) {
    injectCss();
    if (cover) cover.remove();
    const el = document.createElement('div');
    el.className = 'sclk';
    el.style.setProperty('--blur', Math.max(0, Math.min(40, Number.isFinite(Number(blur)) && blur !== undefined ? Number(blur) : getBlur())) + 'px');
    el.innerHTML = `<i class="sclk-ico">${I_LOCK}</i><div class="sclk-msg">${esc(msg || '')}</div><div class="sclk-sub">Controls locked</div>
      <div class="sclk-track"><div class="sclk-txt">slide to unlock</div><div class="sclk-knob" role="slider" aria-label="Slide to unlock">${I_ARROW}</div></div>`;
    document.body.appendChild(el);
    cover = el;
    for (const t of EVTS) window.addEventListener(t, block, true);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const knob = el.querySelector('.sclk-knob'), track = el.querySelector('.sclk-track'), txt = el.querySelector('.sclk-txt');
    knob.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { knob.setPointerCapture(e.pointerId); } catch (_) { /* */ }
      knob.classList.remove('back');
      const max = track.clientWidth - knob.offsetWidth - 10, x0 = e.clientX;
      let x = 0;
      const mv = (ev) => { x = Math.max(0, Math.min(max, ev.clientX - x0)); knob.style.left = (5 + x) + 'px'; txt.style.opacity = String(1 - x / max); };
      const up = () => {
        knob.removeEventListener('pointermove', mv); knob.removeEventListener('pointerup', up); knob.removeEventListener('pointercancel', up);
        if (x >= max * 0.9) { unlock(); if (onUnlock) onUnlock(); return; }
        knob.classList.add('back'); knob.style.left = '5px'; txt.style.opacity = '';
      };
      knob.addEventListener('pointermove', mv); knob.addEventListener('pointerup', up); knob.addEventListener('pointercancel', up);
    });
  }
  function unlock() {
    if (!cover) return;
    const el = cover; cover = null;
    for (const t of EVTS) window.removeEventListener(t, block, true);
    el.classList.add('out'); setTimeout(() => el.remove(), 230);
  }
  root.SCLock = { injectCss, ask, lock, unlock, locked: () => !!cover, ICON: I_LOCK };
})(typeof window !== 'undefined' ? window : globalThis);
