'use strict';
/* Show Captain — Undo / Redo, shared by every view (TC Cue, TC Timeline, Surface, Schedule, Devices).
 * It works from snapshots, so no editing code has to remember "how to go back":
 *   - every edit already calls scheduleSave(); that calls history.note(), which takes a snapshot a moment later
 *     (edits close together, like a drag or typing in a box, become one step);
 *   - a snapshot is a set of named parts (cues, surface, devices…), each kept as a JSON string; a part that did
 *     not change keeps the very same string, so a long history costs little memory;
 *   - undo puts the previous snapshot back through the view's own restore function.
 * No screen code here, so it can be tested on its own (test/undo.js).
 */
(function (root) {
  function create(opts) {
    const capture = opts.capture;            // () => { part: string | object, ... }
    const restore = opts.restore;            // (snapshot, info) => void
    const limit = opts.limit || 200;
    const wait = opts.wait == null ? 450 : opts.wait;
    const names = opts.names || {};          // part -> words for the status bar ("Surface", "Cue list"…)
    let base = null, undo = [], redo = [], timer = null, label = '', paused = 0;

    const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && a && b && JSON.stringify(a) === JSON.stringify(b));
    function take() {
      const raw = capture(), out = {};
      for (const k of Object.keys(raw)) {
        const v = raw[k];
        out[k] = base && same(base[k], v) ? base[k] : v;     // unchanged part: keep the old string (no extra memory)
      }
      return out;
    }
    const changedParts = (a, b) => Object.keys(Object.assign({}, a, b)).filter((k) => !a || !b || a[k] !== b[k]);
    function describe(parts, lbl) {
      if (lbl) return lbl;
      const w = [...new Set(parts.map((k) => names[k]).filter(Boolean))];
      return w.length ? w.join(' + ') : 'last change';
    }

    // Take the snapshot now. Returns true when something had changed.
    function commit() {
      clearTimeout(timer); timer = null;
      if (paused || !base) return false;
      const cur = take(), parts = changedParts(base, cur);
      if (!parts.length) { label = ''; return false; }
      undo.push({ snap: base, parts, label: describe(parts, label) });
      if (undo.length > limit) undo.shift();
      redo.length = 0;          // (emptied in place: undo() / redo() hold on to these lists)
      base = cur; label = '';
      return true;
    }
    function note(lbl) {
      if (paused || !base) return;
      if (lbl) label = lbl;
      clearTimeout(timer);
      timer = setTimeout(commit, wait);
    }
    function step(from, to) {
      commit();
      const e = from.pop();
      if (!e) return null;
      to.push({ snap: base, parts: e.parts, label: e.label });
      base = e.snap;
      paused++;
      try { restore(base, { parts: e.parts, label: e.label }); } finally { paused--; }
      clearTimeout(timer); timer = null;
      base = take();             // what is on screen now (the restore may tidy things slightly)
      return e.label;
    }
    return {
      note,
      commit,
      label(l) { if (l) label = String(l); },
      undo() { return step(undo, redo); },
      redo() { return step(redo, undo); },
      reset() { clearTimeout(timer); timer = null; undo = []; redo = []; label = ''; base = take(); },   // start-up, New, Open
      canUndo() { return undo.length > 0 || (!!timer && !!base); },
      canRedo() { return redo.length > 0; },
      get size() { return { undo: undo.length, redo: redo.length }; }
    };
  }

  // Shared keyboard rule: Ctrl+Z = undo, Ctrl+Y or Ctrl+Shift+Z = redo. Returns 'undo' | 'redo' | ''.
  // Inside a text box the box keeps its own typing undo, so nothing is returned there.
  const isTyping = (t) => !!t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color|submit)$/i.test(t.type || '')));
  function keyAction(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return '';
    if (isTyping(e.target)) return '';
    const k = String(e.key || '').toLowerCase();
    if (k === 'z' || e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
    if (k === 'y' || e.code === 'KeyY') return 'redo';
    return '';
  }

  // Hook a window up: Ctrl+Z / Ctrl+Y, and every new click or key press (outside text boxes) closes the step before it,
  // so two quick separate actions are two undo steps, while one drag or one burst of typing stays one step.
  function bind(doc, hist, run, blocked) {
    doc.addEventListener('keydown', (e) => {
      if (blocked && blocked()) return;
      const a = keyAction(e);
      if (!a) { if (!isTyping(e.target)) hist.commit(); return; }
      e.preventDefault(); e.stopImmediatePropagation();
      run(a === 'redo');
    }, true);
    doc.addEventListener('pointerdown', () => hist.commit(), true);
  }

  const api = { create, keyAction, isTyping, bind };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SCUndo = api;
})(typeof window !== 'undefined' ? window : globalThis);
