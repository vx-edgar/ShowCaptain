/* Mac: every Ctrl shortcut of the Windows app works with Cmd (⌘), and the text says ⌘ where it says Ctrl.
   Loaded first, so its capture listeners on window run before any other handler. The app's handlers all read e.ctrlKey:
   on a Mac, e.ctrlKey is made to mean "Cmd is down" (the Mac Control key is right-click there). Wheel keeps a real
   ctrlKey too, because a trackpad pinch arrives as Ctrl + wheel. Windows and Linux: nothing changes. */
(function () {
  'use strict';
  if (!/Mac/.test(navigator.platform || '')) return;
  const asCmd = (e) => { try { Object.defineProperty(e, 'ctrlKey', { value: !!e.metaKey, configurable: true }); } catch (_) { /* */ } };
  const orCmd = (e) => { if (e.metaKey && !e.ctrlKey) try { Object.defineProperty(e, 'ctrlKey', { value: true, configurable: true }); } catch (_) { /* */ } };
  for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, asCmd, true);
  for (const t of ['wheel', 'mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'pointermove', 'mousemove', 'dragstart', 'dragover', 'drop']) window.addEventListener(t, orCmd, true);
  // labels, tooltips and hints: Ctrl -> ⌘ (Alt -> ⌥ only next to a key, e.g. "Alt+1")
  const fix = (s) => s.replace(/\bCtrl\s*\+\s*/g, '⌘').replace(/\bCtrl\b/g, '⌘').replace(/\bAlt\s*\+\s*(?=\S)/g, '⌥');
  const ATTRS = ['title', 'data-hint', 'placeholder', 'aria-label'];
  function walk(root) {
    if (!root || root.nodeType !== 1) return;
    for (const el of [root, ...root.querySelectorAll('[title],[data-hint],[placeholder],[aria-label]')]) for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v && /Ctrl|Alt\s*\+/.test(v)) el.setAttribute(a, fix(v)); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/Ctrl|Alt\s*\+/.test(n.nodeValue) && !/^(INPUT|TEXTAREA|SCRIPT|STYLE)$/.test(n.parentNode.nodeName) ? 1 : 3) });
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeValue = fix(n.nodeValue);
  }
  window.SCMacFix = fix;
  document.addEventListener('DOMContentLoaded', () => {
    walk(document.body);
    let q = new Set(), t = 0;
    new MutationObserver((ms) => {
      for (const m of ms) { if (m.type === 'attributes') q.add(m.target); else if (m.type === 'characterData') q.add(m.target.parentNode); else for (const n of m.addedNodes) q.add(n.nodeType === 3 ? n.parentNode : n); }
      if (!t) t = requestAnimationFrame(() => { t = 0; const l = q; q = new Set(); l.forEach((n) => n && n.isConnected && walk(n)); });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  });
})();
