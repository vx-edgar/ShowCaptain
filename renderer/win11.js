/* Windows 11 look, the parts CSS can't do alone (win11.css does the rest):
   - Segoe Fluent Icons on the toolbar / dock buttons, in place of the text symbols (put back for the classic look)
   - the selection pill under tabs (TC Cue | TC Timeline | Surface, Edit | Show, …) that slides and stretches like WinUI's
   W11.set(true|false) is called by applyTheme in app.js. */
(function (root) {
  'use strict';
  // element -> Segoe Fluent Icons code point (Windows 11; Windows 10 has the same code points in Segoe MDL2 Assets)
  const ICONS = [
    ['#btnPlay', 'E768'], ['#btnPause', 'E769'], ['#btnStop', 'E71A'], ['#projSave', 'E74E'], ['#miniBtn', 'E8A7'],
    ['#themeBtn', 'E790'], ['#devBtn', 'E772'], ['#cueAdd', 'E710'], ['#cueImport', 'E8B5'], ['#cueExport', 'EDE1'],
    ['#tlZoomOut', 'E71F'], ['#tlZoomIn', 'E8A3'], ['#tlFit', 'E9A6'], ['#tlAddMk', 'E7C1'], ['#viewSw .vhome', 'E80F'],
    ['#fireMode [data-mode="edit"]', 'E70F'], ['#fireMode [data-mode="show"]', 'E768'], ['#fireLock', 'E72E'],
    ['#remoteBtn', 'E8EA'], ['#deckBtn', 'E765']
  ];
  const SYMBOLS = /^[\s←-⯿■-◿✀-➿＋−+➕-➗⌂–-]+/;   // leading ▶ ❚❚ ■ ＋ − ⤓ ✎ ◆ ⌂ …
  let on = false;
  // only swap in icons when the icon font is really there (Windows 11: Segoe Fluent Icons, Windows 10: Segoe MDL2 Assets);
  // without it the glyph is blank and the label would look pushed off-centre
  let fontOk = null;
  function hasIconFont() {
    if (fontOk !== null) return fontOk;
    try {
      const g = document.createElement('canvas').getContext('2d'), ch = String.fromCharCode(0xE768) + String.fromCharCode(0xE71A);
      const w = (f) => { g.font = '32px ' + f; return g.measureText(ch).width; };
      fontOk = ['"Segoe Fluent Icons"', '"Segoe MDL2 Assets"'].some((f) => w(f + ', monospace') !== w('monospace') || w(f + ', serif') !== w('serif'));
    } catch (e) { fontOk = false; }
    return fontOk;
  }
  function iconize(want) {
    if (want && !hasIconFont()) return;
    for (const [sel, cp] of ICONS) {
      const el = document.querySelector(sel);
      if (!el) continue;
      if (want) {
        if (el.dataset.w11) continue;
        el.dataset.w11 = el.innerHTML;
        const svg = el.querySelector('svg.lockico'); if (svg) svg.remove();
        const first = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (first) first.textContent = first.textContent.replace(SYMBOLS, '');
        const i = document.createElement('i'); i.className = 'fi'; i.setAttribute('aria-hidden', 'true'); i.textContent = String.fromCharCode(parseInt(cp, 16));
        el.prepend(i);
        el.classList.toggle('fi-only', !el.textContent.replace(i.textContent, '').trim());
      } else if (el.dataset.w11 !== undefined) {
        el.innerHTML = el.dataset.w11; delete el.dataset.w11; el.classList.remove('fi-only');
      }
    }
  }

  // ---- selection pill (WinUI SelectorBar / NavigationView indicator): 16 px wide, 3 px tall, slides with a stretch
  const BARS = ['#viewSw', '#fireMode', '.source .tabs', '.ptabs'];
  const sel = (c) => c.querySelector(':scope > .on, :scope > .active, :scope > [aria-selected="true"]');
  const watch = new Map();
  function place(c, animate) {
    const pill = c.querySelector(':scope > .w11pill'); if (!pill) return;
    const b = sel(c);
    if (!b || !b.offsetWidth) { pill.style.opacity = '0'; return; }
    const x = b.offsetLeft + b.offsetWidth / 2 - 8, prev = pill._x;
    pill.style.opacity = '1';
    pill.style.transform = `translateX(${x}px)`;
    if (animate && prev != null && Math.abs(prev - x) > 1 && pill.animate) {
      const lo = Math.min(prev, x), span = Math.abs(prev - x) + 16;
      pill.animate([
        { transform: `translateX(${prev}px)`, width: '16px' },
        { transform: `translateX(${lo}px)`, width: `${span}px`, offset: 0.45 },
        { transform: `translateX(${x}px)`, width: '16px' }
      ], { duration: 360, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    }
    pill._x = x;
  }
  function bars(want) {
    for (const q of BARS) for (const c of document.querySelectorAll(q)) {
      if (want && !watch.has(c)) {
        c.classList.add('w11bar');
        const pill = document.createElement('i'); pill.className = 'w11pill'; pill.setAttribute('aria-hidden', 'true');
        c.appendChild(pill);
        const mo = new MutationObserver(() => place(c, true));
        mo.observe(c, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected'], childList: true });
        watch.set(c, mo);
        requestAnimationFrame(() => place(c, false));
      } else if (!want && watch.has(c)) {
        watch.get(c).disconnect(); watch.delete(c);
        c.classList.remove('w11bar'); const p = c.querySelector(':scope > .w11pill'); if (p) p.remove();
      }
    }
  }
  window.addEventListener('resize', () => { if (on) for (const c of watch.keys()) place(c, false); });

  function set(want) {
    want = !!want;
    if (want === on) { if (on) for (const c of watch.keys()) place(c, false); return; }
    on = want;
    const go = () => { iconize(on); bars(on); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  }
  root.W11 = { set, refresh: () => { if (on) { bars(true); for (const c of watch.keys()) place(c, false); } } };
})(window);
