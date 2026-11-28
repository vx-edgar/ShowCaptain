'use strict';
// Pane layout presets (View > Layouts): 9 slots per view group (TC Cue, and TC Timeline / Surface).
// Alt+1..9 saves the current pane sizes into that slot, Ctrl+1..9 recalls it. Slots can be renamed.
// They live in the PC's settings and are also written into the project file, so they travel with it.
const SCLayouts = (() => {
  const N = 9, GROUPS = ['cue', 'main'];
  const empty = () => ({ cue: Array(N).fill(null), main: Array(N).fill(null) });
  const cleanSlot = (s) => {
    if (!s || typeof s !== 'object' || !s.ui || typeof s.ui !== 'object') return null;
    const ui = {};
    for (const k of Object.keys(s.ui)) { const v = Number(s.ui[k]); if (/^[A-Za-z]{1,12}$/.test(k) && Number.isFinite(v)) ui[k] = Math.max(0, Math.min(6000, Math.round(v))); }
    return { name: String(s.name || '').slice(0, 40), ui };
  };
  const clean = (o) => {
    const out = empty();
    if (o && typeof o === 'object') for (const g of GROUPS) if (Array.isArray(o[g])) for (let i = 0; i < N; i++) out[g][i] = cleanSlot(o[g][i]);
    return out;
  };
  const merge = (base, over) => {                       // a project's saved layouts replace the same slots on this PC; the rest stay
    const out = clean(base), ov = clean(over);
    for (const g of GROUPS) for (let i = 0; i < N; i++) if (ov[g][i]) out[g][i] = ov[g][i];
    return out;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // o: { group, keys: [ui keys that make up a layout], ui: () => S.ui, store: () => S.layouts, apply: () => redraw panes,
  //      changed: () => save soon, status: (msg) => ..., list: element to draw the slots in, skip: (event, slotIndex) => true when another shortcut owns that key }
  function attach(o) {
    const slots = () => { const L = o.store(); return L[o.group] || (L[o.group] = Array(N).fill(null)); };
    const nm = (i) => (slots()[i] && slots()[i].name) || 'Layout ' + (i + 1);
    function refresh() {
      if (!o.list) return;
      o.list.innerHTML = Array.from({ length: N }, (_, i) => {
        const s = slots()[i];
        return `<div class="lay-row${s ? '' : ' empty'}" data-i="${i}"><button class="lay-go" data-lay="go" title="${s ? 'Recall this layout' : 'Empty: press Alt+' + (i + 1) + ' to save the current layout here'}"><span class="lay-n">${i + 1}</span><span class="lay-name">${esc(nm(i))}${s ? '' : ' <i>(empty)</i>'}</span><kbd>Ctrl+${i + 1}</kbd></button><button class="lay-act" data-lay="save" title="Save the current layout here (Alt+${i + 1})">Save</button><button class="lay-act" data-lay="ren" title="Rename"${s ? '' : ' disabled'}>Rename</button></div>`;
      }).join('');
    }
    function save(i) {
      const ui = o.ui(), snap = {};
      for (const k of o.keys) snap[k] = Number(ui[k]) > 0 ? Math.round(ui[k]) : 0;
      slots()[i] = { name: nm(i), ui: snap };
      o.changed(); refresh(); o.status('Layout ' + (i + 1) + ' saved: “' + nm(i) + '”  (Ctrl+' + (i + 1) + ' brings it back)');
    }
    function recall(i) {
      const s = slots()[i];
      if (!s) { o.status('Layout ' + (i + 1) + ' is empty. Press Alt+' + (i + 1) + ' to save the current layout there'); return; }
      const ui = o.ui(); for (const k of o.keys) ui[k] = Number(s.ui[k]) > 0 ? s.ui[k] : 0;
      o.apply(); o.changed(); o.status('Layout ' + (i + 1) + ': “' + nm(i) + '”');
    }
    function rename(i) {
      if (!slots()[i]) return;
      const wrap = document.createElement('div');
      wrap.className = 'modal-back';
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="width:24rem"><h3>Rename layout ${i + 1}</h3><div class="row"><input class="lay-in" maxlength="40" value="${esc(nm(i))}" aria-label="Layout name" style="width:100%"></div><div class="modal-actions"><button class="btn small" data-x="cancel">Cancel</button><button class="btn small primary" data-x="ok">OK</button></div></div>`;
      const inp = wrap.querySelector('input');
      const done = (ok) => { if (ok) { slots()[i].name = inp.value.trim().slice(0, 40) || 'Layout ' + (i + 1); o.changed(); refresh(); } wrap.remove(); };
      wrap.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (b) done(b.dataset.x === 'ok'); else if (e.target === wrap) done(false); });
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
      document.body.appendChild(wrap); inp.focus(); inp.select();
    }
    if (o.list) o.list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lay]'); if (!b || b.disabled) return;
      const i = Number(b.closest('.lay-row').dataset.i);
      ({ go: recall, save, ren: rename })[b.dataset.lay](i);
    });
    document.addEventListener('keydown', (e) => {
      if (document.querySelector('.modal-back') || e.shiftKey) return;
      const m = /^Digit([1-9])$/.exec(e.code || ''); if (!m) return;
      const i = Number(m[1]) - 1;
      if (e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); save(i); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (o.skip && o.skip(e, i)) return; e.preventDefault(); e.stopPropagation(); recall(i); }
    }, true);
    refresh();
    return { refresh, save, recall, rename };
  }

  const css = document.createElement('style');
  css.textContent = `
.lay-row { display:flex; align-items:center; gap:2px; padding:0 4px; }
.lay-row .lay-go { flex:1; min-width:0; display:flex; align-items:center; gap:.6rem; text-align:left; background:transparent; border:0; color:inherit; font:inherit; padding:.32rem .5rem; border-radius:4px; cursor:pointer; }
.lay-row .lay-go:hover { background:color-mix(in srgb, var(--text, #fff) 9%, transparent); }
.lay-row .lay-n { width:1.2rem; text-align:center; opacity:.7; font-variant-numeric:tabular-nums; }
.lay-row .lay-name { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.lay-row .lay-go kbd { opacity:.6; font-size:.8em; margin-left:.4rem; }
.lay-row .lay-act { background:transparent; border:1px solid transparent; color:var(--muted, #999); font:inherit; font-size:.82em; padding:.2rem .45rem; border-radius:4px; cursor:pointer; }
.lay-row .lay-act:hover:not(:disabled) { border-color:var(--line, #444); color:var(--text, #fff); }
.lay-row .lay-act:disabled { opacity:.3; cursor:default; }
.lay-row.empty .lay-name { opacity:.55; }
.lay-row.empty .lay-name i { font-style:normal; opacity:.7; }
`;
  document.head.appendChild(css);
  return { N, empty, clean, merge, attach };
})();
