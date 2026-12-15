'use strict';
// A pick-list for text boxes that have a <datalist> (PJLink commands, WATCHOUT timelines, fonts).
// The built-in list of the browser cannot be scrolled when it is taller than the window, so this one has a fixed height and a scroll bar.
(function () {
  const css = `.ccombo { position: fixed; z-index: 100000; overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box; padding: .25rem;
    background: var(--panel, #232326); border: 1px solid var(--line, #444); border-radius: 8px; box-shadow: 0 10px 30px #0008; font-size: .9rem; }
  .ccombo div { padding: .32rem .6rem; border-radius: 5px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text, #eee); font-weight: 600; }
  .ccombo div:hover, .ccombo div.on { background: var(--hover, #3a3a40); }
  .ccombo .none { color: var(--muted, #999); font-weight: 400; cursor: default; }`;
  let box = null, input = null, opts = [], cur = -1;
  function close() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; input = null; cur = -1; }
  function listOf(inp) {
    const id = inp.getAttribute('list') || inp.dataset.clist; if (!id) return null;
    const dl = document.getElementById(id); if (!dl) return null;
    inp.dataset.clist = id; inp.removeAttribute('list');          // no built-in popup from now on
    return [...dl.options].map((o) => o.value);
  }
  function paint(filter) {
    const all = opts, f = (filter || '').toLowerCase();
    const shown = f ? all.filter((v) => v.toLowerCase().includes(f)) : all;
    box.innerHTML = shown.length ? shown.map((v, i) => `<div data-i="${i}" data-v="${v.replace(/"/g, '&quot;')}">${v.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('') : '<div class="none">Nothing matches</div>';
    cur = -1;
    const r = input.getBoundingClientRect(), below = window.innerHeight - r.bottom - 8, above = r.top - 8;
    const up = below < 160 && above > below, h = Math.max(100, Math.min(320, up ? above : below));
    Object.assign(box.style, { left: Math.max(4, Math.min(r.left, window.innerWidth - Math.max(r.width, 200) - 4)) + 'px', width: Math.max(r.width, 200) + 'px', maxHeight: h + 'px' });
    if (up) { box.style.top = ''; box.style.bottom = (window.innerHeight - r.top + 4) + 'px'; } else { box.style.bottom = ''; box.style.top = (r.bottom + 4) + 'px'; }
  }
  function open(inp, filter) {
    const list = listOf(inp); if (!list || !list.length) return;
    if (!document.getElementById('ccomboCss')) { const s = document.createElement('style'); s.id = 'ccomboCss'; s.textContent = css; document.head.appendChild(s); }
    close(); input = inp; opts = list;
    box = document.createElement('div'); box.className = 'ccombo';
    document.body.appendChild(box); paint(filter);
  }
  function pick(v) {
    if (!input) return;
    const inp = input; close();
    inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); inp.focus();
  }
  const isCombo = (el) => el && el.tagName === 'INPUT' && (el.hasAttribute('list') || el.dataset.clist);
  document.addEventListener('mousedown', (e) => {
    if (box && box.contains(e.target)) { e.preventDefault(); const d = e.target.closest('[data-v]'); if (d) pick(d.dataset.v); return; }
    if (isCombo(e.target)) { listOf(e.target); if (input === e.target) close(); else setTimeout(() => open(e.target, ''), 0); return; }
    close();
  }, true);
  document.addEventListener('input', (e) => { if (isCombo(e.target) && e.target === input && box) paint(e.target.value); else if (isCombo(e.target) && e.isTrusted) open(e.target, e.target.value); }, true);
  document.addEventListener('keydown', (e) => {
    if (!isCombo(e.target) && !box) return;
    if (e.key === 'ArrowDown' && isCombo(e.target) && !box) { open(e.target, ''); e.preventDefault(); return; }
    if (!box) return;
    const rows = [...box.querySelectorAll('[data-v]')];
    if (e.key === 'Escape') { close(); e.stopPropagation(); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
      e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('on', i === cur)); rows[cur].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && cur >= 0 && rows[cur]) { e.preventDefault(); e.stopPropagation(); pick(rows[cur].dataset.v); }
  }, true);
  document.addEventListener('focusout', (e) => { if (e.target === input) setTimeout(() => { if (document.activeElement !== input) close(); }, 120); }, true);
  window.addEventListener('resize', close);
  document.addEventListener('scroll', (e) => { if (box && !box.contains(e.target)) close(); }, true);
})();
