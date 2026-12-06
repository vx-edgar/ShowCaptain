/* macOS look only: arrange the top of the window like the Mac design. One title row: traffic lights, "Show Captain", the
   project name, the view switcher in the middle, Mini window / Devices / Save on the right. The toolbar row below keeps
   Play / Pause / Stop / GO, Edit | Show, Stream Deck, Remote, timecode and fps. The same buttons are moved (not copied),
   so every handler stays as it is; switching to another look puts them back where they were. */
(function () {
  'use strict';
  const MOVES = [      // [element, where it goes in the macOS look]
    ['#projPick', () => document.querySelector('.menubar .brand'), 'after'],
    ['#miniBtn', () => document.querySelector('.menubar-right'), 'prepend'],
    ['#devBtn', () => document.querySelector('#miniBtn'), 'after'],
    ['#projSave', () => document.querySelector('#devBtn'), 'after']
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
    document.documentElement.classList.toggle('macbar', on);
  }
  const check = () => set(document.documentElement.dataset.flavor === 'mac');
  const start = () => { check(); new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ['data-flavor'] }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
