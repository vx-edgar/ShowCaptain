/* Long names scroll like a ticker instead of being cut off. Same speed and style as the help ticker (hints.js):
   pause at both ends, 28 ms per hidden pixel. Shared by the Surface (renderer/app.js) and the iPad / browser remote (served at /ticker.js).
   SCTicker.scan(root) looks at every label in root and starts or stops the scrolling. Short names stay still. */
(function (g) {
  'use strict';
  const SEL = '.fslider .flabel, .fknob .flabel, .fbtn .flabel, .fmon .flabel, .mhead .flabel';
  // CSS keyframes (not the Web Animations API) so it also runs on older iPads / Safari; one @keyframes rule per distance
  let sheet = null; const made = new Set();
  function keyframes(w) {
    const name = 'sctk' + w;
    if (made.has(name)) return name;
    if (!sheet) { const s = document.createElement('style'); document.head.appendChild(s); sheet = s.sheet; }
    const body = `0%,20% { -webkit-transform: translateX(0); transform: translateX(0); } 80%,100% { -webkit-transform: translateX(-${w}px); transform: translateX(-${w}px); }`;
    try { sheet.insertRule(`@-webkit-keyframes ${name} { ${body} }`, sheet.cssRules.length); } catch (_) { /* ok */ }
    try { sheet.insertRule(`@keyframes ${name} { ${body} }`, sheet.cssRules.length); } catch (_) { /* ok */ }
    made.add(name); return name;
  }
  function stop(el) {
    el._tkKey = '';
    const inner = el.querySelector('.tk-in');
    if (inner) { while (inner.firstChild) el.insertBefore(inner.firstChild, inner); inner.remove(); }
    el.classList.remove('tk');
  }
  function one(el) {
    if (!el.isConnected) return;
    const cur = el.querySelector('.tk-in');
    if (cur) {                                           // already scrolling: keep going when nothing changed (no restart on every redraw)
      const w0 = cur.scrollWidth - el.clientWidth;
      if (w0 > 4 && el._tkKey === cur.textContent + '|' + Math.round(w0)) return;
    }
    stop(el);
    // a button name wraps over up to 3 lines: only when it still does not fit does it become one scrolling line
    const tall = el.scrollHeight - el.clientHeight > 2;
    let over = el.scrollWidth - el.clientWidth;
    if (over <= 4 && !tall) return;
    el.classList.add('tk');
    const inner = document.createElement('span');
    inner.className = 'tk-in';
    while (el.firstChild) inner.appendChild(el.firstChild);
    el.appendChild(inner);
    const w = Math.ceil(inner.scrollWidth - el.clientWidth);
    if (w <= 4) { stop(el); return; }
    const d = ((1600 + w * 28) / 1000).toFixed(2) + 's', n = keyframes(w);
    inner.style.webkitAnimation = inner.style.animation = `${n} ${d} ease-in-out infinite`;
    el._tkKey = inner.textContent + '|' + w;
  }
  let queued = false, roots = new Set();
  function scan(root) {
    roots.add(root || document);
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const rs = [...roots]; roots = new Set();
      for (const r of rs) r.querySelectorAll(SEL).forEach(one);
    });
  }
  // names are measured after fonts / layout settle, and again when the screen turns or is resized (iPad)
  const later = () => { setTimeout(() => scan(document), 350); };
  if (typeof document !== 'undefined') {
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    window.addEventListener('resize', later); window.addEventListener('orientationchange', later); window.addEventListener('load', later);
  }
  g.SCTicker = { scan };
})(typeof window !== 'undefined' ? window : this);
