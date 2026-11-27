/* Long names scroll like a ticker instead of being cut off. Same speed and style as the help ticker (hints.js):
   pause at both ends, 28 ms per hidden pixel. Shared by the Surface (renderer/app.js) and the iPad / browser remote (served at /ticker.js).
   SCTicker.scan(root) looks at every label in root and starts or stops the scrolling. Short names stay still. */
(function (g) {
  'use strict';
  const SEL = '.fslider .flabel, .fknob .flabel, .fbtn .flabel, .fmon .flabel, .mhead .flabel';
  function stop(el) {
    if (el._tk) { try { el._tk.cancel(); } catch (_) { /* ok */ } el._tk = null; }
    const inner = el.querySelector(':scope > .tk-in');
    if (inner) { while (inner.firstChild) el.insertBefore(inner.firstChild, inner); inner.remove(); }
    el.classList.remove('tk');
  }
  function one(el) {
    stop(el);
    if (!el.animate || !el.isConnected) return;
    // a button name wraps over up to 3 lines: only when it still does not fit does it become one scrolling line
    let over = el.scrollWidth - el.clientWidth;
    const tall = el.scrollHeight - el.clientHeight > 2;
    if (tall) { el.classList.add('tk'); over = el.scrollWidth - el.clientWidth; }
    if (over <= 4 && !tall) return;
    if (over <= 4) { el.classList.remove('tk'); return; }
    el.classList.add('tk');
    const inner = document.createElement('span');
    inner.className = 'tk-in';
    while (el.firstChild) inner.appendChild(el.firstChild);
    el.appendChild(inner);
    const w = inner.scrollWidth - el.clientWidth;
    if (w <= 4) { stop(el); return; }
    el._tk = inner.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(0)', offset: 0.2 }, { transform: `translateX(${-w}px)`, offset: 0.8 }, { transform: `translateX(${-w}px)` }],
      { duration: 1600 + w * 28, iterations: Infinity, easing: 'ease-in-out' });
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
  g.SCTicker = { scan };
})(typeof window !== 'undefined' ? window : this);
