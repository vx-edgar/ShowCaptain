'use strict';
const { contextBridge, ipcRenderer } = require('electron');
ipcRenderer.on('udp:port', (e) => { window.postMessage({ scTcPort: true }, '*', e.ports); });      // see tcPort below

// Main window on Windows: no native title bar. Our top bar is the title bar (drag to move), and the min / max / close buttons
// Windows draws on it follow its height and colours.
try {
  if (ipcRenderer.sendSync('win:tbo?')) {
    window.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('tbo');
      const toHex = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return ''; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); const h = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0'); return '#' + h(p[0]) + h(p[1]) + h(p[2]) + (p.length > 3 ? h(p[3] * 255) : ''); };
      let t = 0, last = '';
      const send = () => { clearTimeout(t); t = setTimeout(() => {
        const b = document.querySelector('header.menubar, header.topbar'); if (!b) return;
        const cs = getComputedStyle(b), bg = toHex(cs.backgroundColor) || '#00000000';
        const p = { h: Math.min(b.getBoundingClientRect().height, 48), color: /^#[0-9a-f]{6}00$/i.test(bg) ? '#00000000' : bg, sym: toHex(cs.color).slice(0, 7) || '#e6e9ee' };
        const k = JSON.stringify(p); if (k !== last) { last = k; ipcRenderer.send('win:tbo', p); }
      }, 60); };
      send();
      try { new ResizeObserver(send).observe(document.documentElement); } catch (_) { /* */ }
      try { new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-ui', 'data-theme'] }); new MutationObserver(send).observe(document.head, { childList: true, subtree: true, characterData: true }); } catch (_) { /* */ }
    });
  }
} catch (_) { /* not the main window */ }

// Mac main window: the traffic lights sit in our top bar (hidden title bar), and File / Cue / Edit / View / Help move to the Mac menu bar
// at the top of the screen. The in-window menus are read here and sent to main.js, which builds the Mac menu; choosing an item there
// clicks the same button in the page, so every menu item keeps working exactly as it does on Windows.
if (process.platform === 'darwin') {
  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add('macwin');
    const bar = document.querySelector('header.menubar'); if (!bar) { if (document.querySelector('header.topbar')) ipcRenderer.send('mac:menu', []); return; }
    const wraps = () => [...bar.querySelectorAll(':scope > .menu-wrap')];
    const itemsOf = (menu) => [...menu.querySelectorAll(':scope > button, :scope > .menu-sep, :scope > div > button')];
    let t = 0, last = '';
    const send = () => { clearTimeout(t); t = setTimeout(() => {
      const groups = wraps().map((w) => { const top = w.querySelector(':scope > button'), menu = w.querySelector('.menu'); return { label: top ? top.textContent.trim() : '', items: menu ? itemsOf(menu).map((b) => b.classList.contains('menu-sep') ? { sep: true, label: b.textContent.trim() } : { label: (b.querySelector('span') || b).textContent.trim(), key: (b.querySelector('kbd') || {}).textContent || '', off: !!b.disabled }) : [] }; });
      const k = JSON.stringify(groups); if (k !== last) { last = k; ipcRenderer.send('mac:menu', groups); }
    }, 150); };
    send();
    try { new MutationObserver(send).observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] }); } catch (_) { /* */ }
    ipcRenderer.on('mac:menuclick', (_e, [gi, ii]) => { const w = wraps()[gi], menu = w && w.querySelector('.menu'), b = menu && itemsOf(menu)[ii]; if (b && b.click) b.click(); });
  });
}
contextBridge.exposeInMainWorld('native', {
  // start-up mode (Basic / Advanced)
  changeMode: () => ipcRenderer.send('mode:change'),
  winTop: (on) => ipcRenderer.send('win:top', !!on),
  winTopGet: () => ipcRenderer.invoke('win:top?'),
  clipWrite: (s) => ipcRenderer.send('clip:write', String(s)),
  clipRead: () => ipcRenderer.invoke('clip:read'),
  modeGo: (m) => ipcRenderer.send('mode:go', m),
  onModeView: (cb) => ipcRenderer.on('mode:view', (_e, v) => cb(v)),
  onTray: (cb) => ipcRenderer.on('tray:cmd', (_e, c) => cb(c || {})),      // tray menu: { devmap: true } or { remote: on }
  onModeSave: (cb) => ipcRenderer.on('mode:save', () => cb()),
  onMenuKey: (cb) => ipcRenderer.on('menu:key', (_e, k) => cb(k)),      // Mac: Cmd+F from the app menu, handled like the key press
  modeInfo: () => ipcRenderer.invoke('mode:info'),
  uiReady: () => ipcRenderer.send('ui:ready'),
  launchRecent: () => ipcRenderer.invoke('launch:recent'),
  launchChangelog: () => ipcRenderer.invoke('launch:changelog'),
  launchTakeOpen: () => ipcRenderer.invoke('launch:takeOpen'),
  modePick: (o) => ipcRenderer.send('mode:pick', o),
  modeCancel: () => ipcRenderer.send('mode:cancel'),
  listNets: () => ipcRenderer.invoke('net:list'),
  udpSend: (msg) => ipcRenderer.send('udp:send', msg),
  tcPort: () => ipcRenderer.send('udp:port'),          // asks main for a direct line for the timecode sender worker (answer: window message { scTcPort } with the port)
  onWinSeen: (cb) => ipcRenderer.on('win:seen', (_e, v) => cb(!!v)),      // the window was hidden / minimised (false) or shown again (true)
  udpReset: () => ipcRenderer.send('udp:reset'),
  onUdpError: (cb) => ipcRenderer.on('udp:error', (_e, m) => cb(m)),
  runState: (st) => ipcRenderer.send('app:runState', String(st)),          // running / paused / stopped: Windows stays awake while running
  onAppWarn: (cb) => ipcRenderer.on('app:warn', (_e, m) => cb(String(m))),   // save problems and recovered crashes, for the status bar
  chaseArtnet: (on) => ipcRenderer.send('chase:artnet', !!on),            // external timecode in (Art-Net)
  onChaseTc: (cb) => ipcRenderer.on('chase:tc', (_e, t) => cb(t)),
  onChaseError: (cb) => ipcRenderer.on('chase:error', (_e, m) => cb(m)),
  openAudio: () => ipcRenderer.invoke('file:openAudio'),
  openAudios: () => ipcRenderer.invoke('file:openAudios'),
  remoteStart: (o) => ipcRenderer.invoke('remote:start', o),
  remoteStop: () => ipcRenderer.invoke('remote:stop'),
  remoteStatus: () => ipcRenderer.invoke('remote:status'),
  remoteLayout: (p) => ipcRenderer.send('remote:layout', p),
  remoteMedia: (p) => ipcRenderer.send('remote:media', p),
  remoteRun: (p) => ipcRenderer.send('remote:run', p),
  remoteEvent: (p) => ipcRenderer.send('remote:event', p),
  onRemotePress: (cb) => ipcRenderer.on('remote:press', (_e, p) => cb(p)),
  onRemoteSlider: (cb) => ipcRenderer.on('remote:slider', (_e, p) => cb(p)),
  // look: Windows 11 Mica backdrop + accent colour
  setLook: (o) => ipcRenderer.invoke('look:set', o),
  getAccent: () => ipcRenderer.invoke('look:accent'),
  onAccent: (cb) => ipcRenderer.on('look:accent', (_e, c) => cb(c)),
  // pop-out Show window
  about: () => ipcRenderer.invoke('app:about'),
  printHtml: (o) => ipcRenderer.invoke('print:html', o),
  openGithub: () => ipcRenderer.send('app:github'),
  openMail: () => ipcRenderer.send('app:mail'),
  openManual: () => ipcRenderer.send('app:manual'),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateDownload: () => ipcRenderer.invoke('update:download'),
  updateRun: () => ipcRenderer.invoke('update:run'),
  updatePage: () => ipcRenderer.send('update:page'),
  onUpdateProgress: (cb) => ipcRenderer.on('update:progress', (_e, f) => cb(Number(f))),
  onUpdateFound: (cb) => ipcRenderer.on('update:found', (_e, r) => cb(r)),
  openLicenses: () => ipcRenderer.send('app:licenses'),
  popOpen: (kiosk) => ipcRenderer.invoke('pop:open', !!kiosk),
  popClose: () => ipcRenderer.send('pop:close'),
  popStatus: () => ipcRenderer.invoke('pop:status'),
  onPopState: (cb) => ipcRenderer.on('pop:state', (_e, p) => cb(p)),
  // Surface engine (hidden Surface that keeps the remote working while TC Cue is on screen)
  engineFire: (json) => ipcRenderer.send('engine:fire', json),
  engineCue: (step) => ipcRenderer.invoke('engine:cue', step),
  onEngineCue: (cb) => ipcRenderer.on('engine:cue', (_e, p) => cb(p)),
  engineCueDone: (p) => ipcRenderer.send('engine:cueDone', p),
  onFireSync: (cb) => ipcRenderer.on('fire:sync', (_e, json) => cb(json)),
  // Stream Deck (USB)
  deckModels: () => ipcRenderer.invoke('deck:models'),
  deckStatus: () => ipcRenderer.invoke('deck:status'),
  deckEnable: (on) => ipcRenderer.send('deck:enable', on),
  deckRetry: () => ipcRenderer.send('deck:retry'),
  deckDraw: (p) => ipcRenderer.send('deck:draw', p),
  deckBrightness: (p) => ipcRenderer.send('deck:brightness', p),
  onDeckDevices: (cb) => ipcRenderer.on('deck:devices', (_e, s) => cb(s)),
  onDeckInput: (cb) => ipcRenderer.on('deck:input', (_e, p) => cb(p)),
  // MX Master 4 haptics (Logi Options+ ▸ Haptic Web Plugin): kind = 'tap' | 'tick' | 'go' | 'mode' | 'snap' | 'test'
  haptic: (kind) => ipcRenderer.send('mxh:tap', kind),
  hapticStatus: () => ipcRenderer.invoke('mxh:status'),
  hapticSet: (on) => ipcRenderer.invoke('mxh:set', !!on),
  autoStartState: () => ipcRenderer.invoke('autostart:state'),
  autoStartSet: (on) => ipcRenderer.invoke('autostart:set', !!on),
  autoStartNever: () => ipcRenderer.invoke('autostart:never'),
  hapticHelp: () => ipcRenderer.send('mxh:help'),
  onHapticStatus: (cb) => ipcRenderer.on('mxh:status', (_e, s) => cb(s)),
  ntpSync: (srv) => ipcRenderer.invoke('ntp:sync', srv),
  ntpSetSystem: (srv) => ipcRenderer.invoke('ntp:setsystem', srv),
  cmdRun: (step) => ipcRenderer.invoke('cmd:run', step),
  monCheck: (o) => ipcRenderer.invoke('mon:check', o),
  compPick: (kind) => ipcRenderer.invoke('comp:pick', kind),
  compSync: (list) => ipcRenderer.invoke('comp:sync', list),
  compSnapshot: () => ipcRenderer.invoke('comp:snapshot'),
  compLog: (id) => ipcRenderer.invoke('comp:log', id),
  onCompEvent: (cb) => ipcRenderer.on('comp:event', (_e, ev) => cb(ev)),
  woWatch: (hosts) => ipcRenderer.send('wo:watch', hosts),
  woCmd: (o) => ipcRenderer.invoke('wo:cmd', o),
  woRaw: (o) => ipcRenderer.invoke('wo:raw', o),
  onWoShow: (cb) => ipcRenderer.on('wo:show', (_e, s) => cb(s)),
  onWoState: (cb) => ipcRenderer.on('wo:state', (_e, s) => cb(s)),
  pjScan: (o) => ipcRenderer.invoke('pj:scan', o),
  devScan: (o) => ipcRenderer.invoke('dev:scan', o),
  fileRead: (p) => ipcRenderer.invoke('file:read', p),
  fileInfo: (p) => ipcRenderer.invoke('file:info', p),
  readSource: (rel) => ipcRenderer.invoke('src:read', rel),
  exportCues: (arg) => ipcRenderer.invoke('cues:export', arg),
  importCues: () => ipcRenderer.invoke('cues:import'),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (json) => ipcRenderer.send('settings:save', json),
  onSettingsResend: (cb) => ipcRenderer.on('settings:resend', () => cb()),     // main lacks the pictures: send them again
  projectSave: (o) => ipcRenderer.invoke('project:save', o),
  projectOpen: (p) => ipcRenderer.invoke('project:open', p),
  jsonSave: (o) => ipcRenderer.invoke('json:save', o),
  jsonOpen: (o) => ipcRenderer.invoke('json:open', o),
  // floating mini window — main window side
  miniOpen: () => ipcRenderer.send('mini:open'),
  miniClose: () => ipcRenderer.send('mini:close'),
  miniConfig: (c) => ipcRenderer.send('mini:config', c),
  miniState: (s) => ipcRenderer.send('mini:state', s),
  miniTheme: (t) => ipcRenderer.send('mini:theme', t),
  onMiniCmd: (cb) => ipcRenderer.on('mini:cmd', (_e, c) => cb(c)),
  onMiniStatus: (cb) => ipcRenderer.on('mini:status', (_e, s) => cb(s)),
  // floating mini window — mini window side
  miniSend: (a) => ipcRenderer.send('mini:action', a),
  miniDrag: (dx, dy, start) => ipcRenderer.send('mini:drag', { dx, dy, start: !!start }),
  onMiniState: (cb) => ipcRenderer.on('mini:state', (_e, s) => cb(s)),
  onMiniTheme: (cb) => ipcRenderer.on('mini:theme', (_e, t) => cb(t))
});
