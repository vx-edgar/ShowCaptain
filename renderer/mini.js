'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.native;

  api.onMiniTheme(({ vars, scheme, look }) => {
    document.documentElement.dataset.ui = look === 'win11' || look === 'mac' ? 'win11' : 'classic'; if (look === 'mac') document.documentElement.dataset.flavor = 'mac'; else delete document.documentElement.dataset.flavor;
    document.documentElement.dataset.scheme = scheme || 'dark';
    const st = document.documentElement.style;
    for (const k of Object.keys(vars || {})) st.setProperty(k, vars[k]);
    st.colorScheme = scheme || 'dark';
  });

  api.onMiniState((p) => {
    document.body.classList.toggle('notc', !!p.idle);
    $('#tc').textContent = p.tc;
    $('#label').textContent = p.label;
    document.body.dataset.state = p.state;
    $('#pause').disabled = p.state !== 'running';
    $('#stop').disabled = p.state === 'stopped';
    $('#play').disabled = p.state === 'running';
  });

  $('#play').addEventListener('click', () => api.miniSend('play'));
  $('#pause').addEventListener('click', () => api.miniSend('pause'));
  $('#stop').addEventListener('click', () => api.miniSend('stop'));
  $('#expand').addEventListener('click', () => api.miniSend('show'));
  $('#close').addEventListener('click', () => api.miniSend('close'));
  // drag the window by its body; double-click it to go back to the main window
  const shell = $('#shell');
  let drag = null;
  shell.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button') || !api.miniDrag) return;
    drag = { x: e.screenX, y: e.screenY, id: e.pointerId, moved: false };
    try { shell.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
    api.miniDrag(0, 0, true);
  });
  shell.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    drag.moved = true; api.miniDrag(dx, dy);
  });
  const end = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  shell.addEventListener('pointerup', end); shell.addEventListener('pointercancel', end);
  shell.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) api.miniSend('show'); });
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); api.miniSend('toggle'); }
    else if (e.key === 'Escape') api.miniSend('stop');
  });

  api.miniSend('ready');   // ask the main window for the theme and the current state
})();
