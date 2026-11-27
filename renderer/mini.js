'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const api = window.native;

  api.onMiniTheme(({ vars, scheme, look }) => {
    document.documentElement.dataset.ui = look === 'win11' ? 'win11' : 'classic';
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
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); api.miniSend('toggle'); }
    else if (e.key === 'Escape') api.miniSend('stop');
  });

  api.miniSend('ready');   // ask the main window for the theme and the current state
})();
