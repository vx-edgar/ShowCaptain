/* macOS look only: arrange the top of the window like the Mac design. One title row: traffic lights, "Show Captain", the
   project name, the view switcher in the middle, Save right after it, Mini window / Devices on the right. The toolbar row below keeps
   Play / Pause / Stop / GO, Edit | Show, Stream Deck, Remote, timecode and fps. The same buttons are moved (not copied),
   so every handler stays as it is; switching to another look puts them back where they were. */
(function () {
  'use strict';
  const MOVES = [      // [element, where it goes in the macOS look]
    ['#projPick', () => document.querySelector('.menubar .brand'), 'after'],
    ['#miniBtn', () => document.querySelector('.menubar-right'), 'prepend'],
    ['#devBtn', () => document.querySelector('#miniBtn'), 'after'],
    ['#projSave', () => document.querySelector('#projPick'), 'after']        // Edgar: Save sits on the left, next to the project name
  ];
  const homes = new Map();
  let on = false;
  function set(want) {
    if (want === on) return;
    on = want;
    if (on) {
      for (const [sel, to, how] of MOVES) {
        const el = document.querySelector(sel), t = to(); if (!el || !t) continue;
        if (!homes.has(el)) { const mark = document.createComment('mac:' + sel); el.parentNode.insertBefore(mark, el); homes.set(el, mark); }
        if (how === 'after') t.after(el); else t.prepend(el);
      }
    } else {
      for (const [el, mark] of homes) if (mark.parentNode) mark.parentNode.insertBefore(el, mark);
    }
    // Edit | Show, Stream Deck and Remote always sit in the toolbar row on a Mac (other looks move them into the Surface header on narrow windows)
    const tools = document.querySelector('.fire-dock .fh-right, .toolbar-bar .fh-right'), tb = document.querySelector('.toolbar-bar'), tc = document.querySelector('#tbTc');
    if (tools && tb && tc) { if (on) tb.insertBefore(tools, tc); else if (!window.matchMedia('(min-width: 1000px)').matches) { const h = document.querySelector('.fire-dock > .dock-head'); if (h) h.appendChild(tools); } }
    document.documentElement.classList.toggle('macbar', on);
  }
  // Page bar: the page tools (zoom, Background, Rename, Duplicate, Delete, Grid, Frame…) open from a small "Page tools" button next to
  // the pill instead of filling the bar. They stay inside the page bar, so every click still goes to the same handlers.
  let toolsOpen = false;
  function pageBar() {
    const bar = document.getElementById('firePages'); if (!bar) return;
    const tools = bar.querySelector('.fpg-tools');
    let b = bar.querySelector(':scope > .mac-pgt');
    if (!on || !tools) { if (b) b.remove(); bar.classList.remove('mac-pgt-open'); return; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'btn small mac-pgt'; b.textContent = 'Page tools'; b.setAttribute('aria-haspopup', 'true'); bar.appendChild(b);
      b.addEventListener('click', (e) => { e.stopPropagation(); toolsOpen = !toolsOpen; pageBar(); }); }
    b.setAttribute('aria-expanded', String(toolsOpen)); bar.classList.toggle('mac-pgt-open', toolsOpen);
  }
  document.addEventListener('pointerdown', (e) => { if (toolsOpen && !e.target.closest('.fpg-tools, .mac-pgt, select, option')) { toolsOpen = false; pageBar(); } }, true);
  const watchBar = () => { const bar = document.getElementById('firePages'); if (bar) new MutationObserver(() => { if (on && !bar.querySelector(':scope > .mac-pgt')) pageBar(); }).observe(bar, { childList: true }); };
  window.matchMedia('(min-width: 1000px)').addEventListener('change', () => setTimeout(() => { if (on) { on = false; set(true); } }, 0));
  const check = () => { set(document.documentElement.dataset.flavor === 'mac'); pageBar(); };
  const start = () => { watchBar(); check(); new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ['data-flavor'] }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
