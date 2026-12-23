'use strict';
/* Show Captain — renderer.
 * One master clock (native or following an audio file) drives every output:
 *   LTC (AudioWorklet), MIDI Timecode (Web MIDI, look-ahead scheduled), Art-Net / OSC / UDP (via main process).
 * Plus: cue list with F1–F12 hotkeys, Ctrl+wheel / arrow editing of timecode fields, theme editor, project files.
 */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const RATES = TC.RATES;
  // Surface engine: a hidden copy of this page that main opens while TC Cue is on screen, so the iPad / browser remote
  // keeps firing the Surface's buttons, sliders and knobs. It runs no timecode, audio or MIDI of its own, never writes the
  // session (only the Surface's live state: toggle ON/OFF, slider values) and hands cue / transport actions to TC Cue.
  const ENGINE = new URLSearchParams(location.search).get('engine') === '1';
  // One-view test build (Surface-only or TC Timeline-only): the other views are switched off and the window stays on its page.
  const ONLY = new URLSearchParams(location.search).get('only') || '';
  if (ONLY) document.documentElement.classList.add('only-' + ONLY);

  // ------------------------------------------------------------------ themes
  const THEME_PRESETS = {
    'Producer Dark': {
      colors: { bg: '#161618', panel: '#232326', panel2: '#2c2c30', line: '#38383d', text: '#d9d9de', muted: '#8b8b94', accent: '#3b8eea', go: '#f0a020', tc: '#6cb6ff', ok: '#3fc380', danger: '#f2555a' },
      fonts: { ui: 'Segoe UI', mono: 'Consolas', tc: 'Consolas' },
      sizes: { ui: 12, tc: 64, glow: 0 }
    },
    'Amber Night': {
      colors: { bg: '#0d0f12', panel: '#14181d', panel2: '#1a1f26', line: '#262d37', text: '#d8dde4', muted: '#7b8795', accent: '#2fd0b5', go: '#ffb43c', tc: '#ffb43c', ok: '#3ddc84', danger: '#ff5d5d' },
      fonts: { ui: 'Segoe UI', mono: 'Cascadia Mono', tc: 'Cascadia Mono' },
      sizes: { ui: 13, tc: 104, glow: 25 }
    },
    'Broadcast Red': {
      colors: { bg: '#0b0b0c', panel: '#151516', panel2: '#1e1e20', line: '#2e2e32', text: '#e8e8ea', muted: '#8d8d95', accent: '#ff5a4f', go: '#ff3b30', tc: '#ff3b30', ok: '#35d07f', danger: '#ff9f43' },
      fonts: { ui: 'Segoe UI', mono: 'Consolas', tc: 'Consolas' },
      sizes: { ui: 13, tc: 104, glow: 30 }
    },
    'Studio Blue': {
      colors: { bg: '#0a0f1f', panel: '#111a30', panel2: '#18233f', line: '#25345c', text: '#dbe4ff', muted: '#7e8cb4', accent: '#5aa9ff', go: '#5aa9ff', tc: '#7dd3fc', ok: '#4ade80', danger: '#ff6b81' },
      fonts: { ui: 'Segoe UI', mono: 'Cascadia Mono', tc: 'Cascadia Mono' },
      sizes: { ui: 13, tc: 104, glow: 28 }
    },
    'Terminal Green': {
      colors: { bg: '#050805', panel: '#0a110a', panel2: '#101a10', line: '#1d321d', text: '#c9f7c9', muted: '#6c9b6c', accent: '#39ff14', go: '#39ff14', tc: '#39ff14', ok: '#39ff14', danger: '#ff5555' },
      fonts: { ui: 'Consolas', mono: 'Consolas', tc: 'Consolas' },
      sizes: { ui: 13, tc: 104, glow: 35 }
    },
    'Daylight': {
      colors: { bg: '#e9edf2', panel: '#ffffff', panel2: '#f0f3f7', line: '#d3d9e2', text: '#1b2633', muted: '#657384', accent: '#0f9d8a', go: '#e8890c', tc: '#c76a00', ok: '#169a55', danger: '#d63a3a' },
      fonts: { ui: 'Segoe UI', mono: 'Cascadia Mono', tc: 'Cascadia Mono' },
      sizes: { ui: 13, tc: 104, glow: 0 }
    },
    // Windows 11 look (look: 'win11'): Mica backdrop tinted by the wallpaper, Fluent controls, Segoe Fluent Icons, the
    // Windows accent colour (sysAccent). Colours below are the fallbacks when Mica / the accent are not available.
    'Windows 11 Dark': {
      look: 'win11', sysAccent: true,
      colors: { bg: '#202020', panel: '#2b2b2b', panel2: '#2d2d2d', line: '#3a3a3a', text: '#ffffff', muted: '#c5c5c5', accent: '#60cdff', go: '#f7630c', tc: '#ffffff', ok: '#6ccb5f', danger: '#ff99a4' },
      fonts: { ui: 'Segoe UI Variable Text', mono: 'Cascadia Mono', tc: 'Segoe UI Variable Display' },
      sizes: { ui: 14, tc: 88, glow: 0 }
    },
    'Windows 11 Light': {
      look: 'win11', sysAccent: true,
      colors: { bg: '#f3f3f3', panel: '#fbfbfb', panel2: '#ffffff', line: '#e5e5e5', text: '#1a1a1a', muted: '#5f5f5f', accent: '#005fb8', go: '#f7630c', tc: '#1a1a1a', ok: '#0f7b0f', danger: '#c42b1c' },
      fonts: { ui: 'Segoe UI Variable Text', mono: 'Cascadia Mono', tc: 'Segoe UI Variable Display' },
      sizes: { ui: 14, tc: 88, glow: 0 }
    },
    // macOS look: the Windows 11 layout with Mac glass; the default on a Mac. System font, system blue.
    'macOS Dark': {
      look: 'mac',
      colors: { bg: '#1e1f22', panel: '#2a2c31', panel2: '#33353b', line: '#3d4047', text: '#ffffff', muted: '#b4b8c0', accent: '#0a84ff', go: '#ff9f0a', tc: '#ffffff', ok: '#30d158', danger: '#ff453a' },
      fonts: { ui: 'system-ui', mono: 'ui-monospace', tc: 'ui-monospace' },
      sizes: { ui: 13, tc: 88, glow: 0 }
    },
    'macOS Light': {
      look: 'mac',
      colors: { bg: '#ececee', panel: '#f6f6f8', panel2: '#ffffff', line: '#d8d8dc', text: '#1d1d1f', muted: '#6e6e73', accent: '#007aff', go: '#ff9500', tc: '#1d1d1f', ok: '#248a3d', danger: '#d70015' },
      fonts: { ui: 'system-ui', mono: 'ui-monospace', tc: 'ui-monospace' },
      sizes: { ui: 13, tc: 88, glow: 0 }
    },
    'High Contrast': {
      colors: { bg: '#000000', panel: '#0b0b0b', panel2: '#171717', line: '#7a7a7a', text: '#ffffff', muted: '#c4c4c4', accent: '#00e5ff', go: '#ffe600', tc: '#ffe600', ok: '#00ff6a', danger: '#ff4d4d' },
      fonts: { ui: 'Segoe UI', mono: 'Consolas', tc: 'Consolas' },
      sizes: { ui: 14, tc: 110, glow: 0 }
    }
  };
  const DEFAULT_PRESET = 'Windows 11 Dark';
  const LOOKS = { classic: 'Show Captain (classic)', win11: 'Windows 11', mac: 'macOS' };
  const IS_MAC = /Mac/.test(navigator.platform || '');
  const lookUi = (l) => (l === 'mac' ? 'win11' : l);       // the macOS look is the Windows 11 layout plus mac.css
  const SYS = { accent: '' };          // the Windows accent colour (#rrggbb), for themes with sysAccent
  const COLOR_FIELDS = [
    ['bg', 'Background'], ['panel', 'Panels'], ['panel2', 'Raised / inputs'], ['line', 'Borders'],
    ['text', 'Text'], ['muted', 'Secondary text'], ['accent', 'Accent (Play, switches)'],
    ['go', 'GO button'], ['tc', 'Timecode digits'], ['ok', 'Running / OK'], ['danger', 'Stop / errors']
  ];
  const FONT_FIELDS = [['ui', 'Interface font'], ['mono', 'Numbers & fields font'], ['tc', 'Timecode display font']];
  const SIZE_FIELDS = [['ui', 'Interface size', 'px', 11, 18, 1], ['tc', 'Timecode size', 'px', 48, 180, 1], ['glow', 'Timecode glow', '%', 0, 60, 1]];
  const COMMON_FONTS = [
    'Segoe UI', 'Segoe UI Variable', 'Bahnschrift', 'Calibri', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Impact',
    'Cascadia Mono', 'Cascadia Code', 'Consolas', 'Courier New', 'Lucida Console', 'Roboto Mono', 'JetBrains Mono', 'Fira Code', 'system-ui', 'monospace'
  ];

  const cloneTheme = (t) => JSON.parse(JSON.stringify(t));
  const HEX = /^#[0-9a-f]{6}$/i;

  function contrastOn(hex) {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    return L > 0.4 ? '#10141a' : '#ffffff';
  }

  // The CSS variables for a theme — used for this window and pushed to the floating mini window.
  // Windows draws its accent lighter on dark backgrounds and darker on light ones (AccentLight2 / AccentDark1)
  function sysAccentFor(t) {
    if (!t.sysAccent || !HEX.test(SYS.accent)) return null;
    const dark = contrastOn(t.colors.bg) === '#ffffff', v = [1, 3, 5].map((i) => parseInt(SYS.accent.slice(i, i + 2), 16));
    const mix = dark ? v.map((x) => Math.round(x + (255 - x) * 0.45)) : v.map((x) => Math.round(x * 0.8));
    return '#' + mix.map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function themeVars(t) {
    const a = sysAccentFor(t), c = a ? Object.assign({}, t.colors, { accent: a }) : t.colors;
    const stack = (f, fb) => (/^(system-ui|ui-monospace|ui-sans-serif|monospace)$/.test(f) ? `${f}, -apple-system, ${fb}` : `"${String(f).replace(/["\\]/g, '')}", ${fb}`);
    return {
      '--bg': c.bg, '--panel': c.panel, '--panel-2': c.panel2, '--line': c.line, '--text': c.text, '--muted': c.muted,
      '--accent': c.accent, '--go': c.go, '--tc': c.tc, '--ok': c.ok, '--danger': c.danger,
      '--on-accent': contrastOn(c.accent), '--on-go': contrastOn(c.go), '--on-ok': contrastOn(c.ok),
      '--sans': stack(t.fonts.ui, 'system-ui, sans-serif'),
      '--mono': stack(t.fonts.mono, 'Consolas, monospace'),
      '--tcfont': stack(t.fonts.tc, 'Consolas, monospace'),
      '--tc-size': t.sizes.tc + 'px',
      '--glow': `color-mix(in srgb, ${c.tc} ${t.sizes.glow}%, transparent)`,
      '--glow-paused': `color-mix(in srgb, #ffb000 ${t.sizes.glow}%, transparent)`   // paused = amber glow
    };
  }
  const schemeOf = (t) => (contrastOn(t.colors.bg) === '#ffffff' ? 'dark' : 'light');

  function applyTheme(t) {
    const st = document.documentElement.style;
    const vars = themeVars(t);
    for (const k of Object.keys(vars)) st.setProperty(k, vars[k]);
    if (typeof queueRemoteLayout === 'function') queueRemoteLayout();
    st.fontSize = t.sizes.ui + 'px';
    st.colorScheme = schemeOf(t);
    applyLook(t);
    if (typeof E !== 'undefined' && E.miniOpen) pushMiniTheme();
  }

  // Look: classic, or Windows 11 (Fluent controls + Mica backdrop that takes its tint from the wallpaper)
  let lookKey = '';
  function applyLook(t) {
    const de = document.documentElement, look = LOOKS[t.look] ? t.look : 'classic', scheme = schemeOf(t);
    de.dataset.ui = lookUi(look); de.dataset.scheme = scheme;
    if (look === 'mac') de.dataset.flavor = 'mac'; else delete de.dataset.flavor;
    if (typeof W11 === 'object') W11.set(look !== 'classic');
    const backdrop = S.ui && S.ui.backdrop === 'acrylic' ? 'acrylic' : 'mica';
    de.dataset.backdrop = backdrop;
    const key = look + '|' + scheme + '|' + t.colors.bg + '|' + backdrop;
    if (key === lookKey || !window.native || !window.native.setLook) return;
    lookKey = key;
    window.native.setLook({ look, dark: scheme === 'dark', bg: t.colors.bg, backdrop }).then((r) => de.classList.toggle('mica', !!(r && r.mica))).catch(() => {});
  }

  // ------------------------------------------------------------------ state
  const DEFAULTS = () => ({
    rateKey: '25',
    manual: { mode: 'native', start: '01:00:00:00', fileStart: '00:00:00:00', file: null, dur: 0, playlist: [], plIdx: 0, plPos: 0, plAuto: true },   // playlist: TC Cue ▸ Audio file (file / fileStart = the selected one)
    fileDeviceId: '', fileDeviceLabel: '',
    fileVolume: 1,
    fileTrimMs: 0,
    out: {
      ltc: { on: true, deviceId: '', deviceLabel: '', channel: 'both', level: 0.7, offsetFrames: 0 },
      mtc: { on: false, portId: '', portLabel: '' },
      artnet: { on: false, local: '', host: '255.255.255.255', port: 6454 },
      osc: { on: false, host: '127.0.0.1', port: 8000, address: '/timecode', fmt: 'string' },
      udp: { on: false, host: '127.0.0.1', port: 9000, fmt: 'text' },
      chase: { src: 'ltc', ltcIn: '', ltcLabel: '', midiIn: '', midiLabel: '', offSign: '+', offTc: '00:00:00:00', mode: 'lock' },   // mode: lock / smooth / continue   // External TC input (Manual source ▸ External TC)
      offset: { sign: '+', tc: '00:00:00:00' }   // send offset: shifts the time sent on every output (00:00:00:00 = as it is)
    },
    cues: [
      { id: mkid(), name: 'Pre-show', mode: 'native', start: '00:59:50:00', end: '01:00:00:00', onEnd: 'next', file: null, dur: 0, markers: [] },
      { id: mkid(), name: 'Act 1', mode: 'native', start: '01:00:00:00', end: '01:10:00:00', onEnd: 'stop', file: null, dur: 0, markers: [] }
    ],
    // timelines: each holds its own cues. Only the open one (tlActive) is live; its cues are S.cues (its entry here has no cues).
    timelines: [{ id: 'tl1', name: 'Timeline 1' }],
    tlActive: 'tl1',
    theme: Object.assign({ base: DEFAULT_PRESET }, cloneTheme(THEME_PRESETS[DEFAULT_PRESET])),
    // --- app-wide (never stored inside a project) ---
    themes: [],                         // saved custom themes
    fire: { items: [], pages: [{ id: 'p1', name: 'Page 1' }], nav: true, frame: { ratio: 'off', x: 0, y: 0, w: 16, h: 9 }, media: {}, schedule: { on: true, items: [] } },   // Surface elements, pages, screen frame and schedule (saved in the project)
    devices: DEV_DEFAULTS(),            // WATCHOUT / Resolume / PJLink / Hive connections (saved in the project)
    remote: { on: false, port: 8088, pin: '' },   // browser / iPad access to the Fire page (app-wide)
    streamdeck: { on: true, brightness: 70 },     // Stream Decks on USB (app-wide; the deck layouts live in fire.items)
    cmdPresets: [],                     // user-saved command presets (app-wide)
    defaults: { lpos: '', lsz: 15, isz: 60, lpd: 3, bw: 2, bh: 2 },   // Edit > Defaults: starting values for NEW buttons/macros (app-wide)
    ui: { themeFromProject: true, floatAuto: true, miniKeep: false, page: 'main', fireEdit: true, firePage: '', leftW: 0, rightW: 0, tlH: 0, headW: 0, fireL: 0, fireR: 0, fireLOff: 0, fireROff: 0, outW: 0, clockH: 0, srcH: 0, panelTop: false, snap: true, follow: true, centre: false, backdrop: 'mica', w11default: false, macdefault: false, lookPicked: false },
    recent: [],                         // recent project files
    layouts: SCLayouts.empty(),         // pane layout presets (also saved in the project)
    project: { name: 'Untitled', path: '', dirty: false }
  });
  let S = DEFAULTS();
  let selected = 0;
  let mkMulti = [];                    // several markers selected (Ctrl / Shift + click): [{ i, id }]
  const mkSet = () => {
    if (!selMk || mkMulti.length < 2 || !mkMulti.some((x) => x.id === selMk.id)) return [];
    return mkMulti.filter((x) => findMarker(x.i, x.id));
  };
  const mkSelected = (id) => (selMk && selMk.id === id) || mkSet().some((x) => x.id === id);
  let selMk = null;                    // { i, id } of the marker shown in the Marker tab

  const E = {
    rate: RATES['25'],
    deckPg: new Map(),  // Stream Deck id -> page showing now (live, not saved)
    clock: { running: false, p0: 0, t0: 0 },
    active: null,
    paused: false,
    busy: false,
    loading: true,      // true while applying stored state: suppresses the "unsaved changes" marker
    audio: null,
    lastFrame: -1,
    shownFrame: -2,
    lastUi: 0,
    mtcNext: null,
    midi: null,
    midiOut: null,
    ltcCtx: null, ltcNode: null, ltcGain: null, ltcRep: null, ltcLastSync: 0, ltcInit: null,
    nets: [],
    audioDevs: [],
    miniOpen: false,
    miniKey: '',
    mkPrev: 0, cmdLog: [], ptab: 'cue', ntpOffsetMs: 0
  };

  // ------------------------------------------------------------------ helpers
  function mkid() { return 'm' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function merge(base, extra) {
    if (!isObj(extra)) return base;
    for (const k of Object.keys(base)) {
      if (!(k in extra)) continue;
      if (isObj(base[k]) && isObj(extra[k])) merge(base[k], extra[k]);
      else if (Array.isArray(base[k]) ? Array.isArray(extra[k]) : typeof extra[k] === typeof base[k] || base[k] === null) base[k] = extra[k];
    }
    return base;
  }

  function fmtDur(sec) {
    if (!isFinite(sec) || sec < 0) return '—';
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec - h * 3600 - m * 60;
    const ss = s.toFixed(2).padStart(5, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  let statusTimer = null;
  let lastStatus = '';
  function setStatus(msg, kind) {
    if (msg === lastStatus && kind === 'err') return;
    lastStatus = msg;
    const el = $('#status');
    el.textContent = msg;
    el.parentElement.className = 'statusbar' + (kind ? ' ' + kind : '');
    clearTimeout(statusTimer);
    if (kind) statusTimer = setTimeout(() => { lastStatus = ''; setStatus('Ready'); }, 9000);
  }

  // Tolerant parse used when the frame rate changes or imported values are slightly off.
  function softFormat(str, r) {
    let fr = TC.parseToFrames(str, r);
    if (fr == null && typeof str === 'string') {
      const parts = str.trim().split(/[:;., ]+/).map(Number);
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        const t = { h: Math.min(23, parts[0]), m: Math.min(59, parts[1]), s: Math.min(59, parts[2]), f: Math.min(r.nominal - 1, parts[3]) };
        fr = TC.tcToFrames(t, r);
      }
    }
    return fr == null ? str : TC.framesToString(fr, r);
  }

  function cleanCue(c, r) {
    r = r || E.rate;
    return {
      id: c && typeof c.id === 'string' && c.id ? c.id.slice(0, 24) : mkid(),
      name: String((c && c.name) ?? ''),
      mode: c && c.mode === 'file' ? 'file' : 'native',
      start: softFormat(String((c && c.start) ?? '00:00:00:00'), r),
      end: c && c.end ? softFormat(String(c.end), r) : '',
      onEnd: c && ['stop', 'next', 'loop', 'goto'].includes(c.onEnd) ? c.onEnd : 'stop',
      gotoCue: Math.max(0, Math.min(9999, Math.round(Number(c && c.gotoCue) || 0))),     // "At end: go to cue #" (1-based, any cue in the list)
      file: c && c.file && c.file.path ? { path: String(c.file.path), name: String(c.file.name || c.file.path) } : null,
      dur: Number(c && c.dur) || 0,
      markers: cleanMarkers(c && c.markers)
    };
  }

  // timelines from a file: older projects (no timelines) become one timeline holding their cue list
  function tlClean(fresh, obj, r) {
    const seen = new Set(), list = [];
    for (const t of Array.isArray(obj.timelines) ? obj.timelines : []) {
      if (!isObj(t) || list.length >= 100) continue;
      let id = typeof t.id === 'string' && t.id ? t.id.slice(0, 24) : mkid();
      if (seen.has(id)) id = mkid();
      seen.add(id);
      list.push({ id, name: String(t.name || `Timeline ${list.length + 1}`).slice(0, 60), cues: Array.isArray(t.cues) ? t.cues.slice(0, 500).map((c) => cleanCue(c, r)) : [] });
    }
    let act = list.find((t) => t.id === obj.tlActive) || list[0];
    if (!act) { act = { id: mkid(), name: 'Timeline 1' }; list.push(act); }
    delete act.cues;                       // the open timeline's cues are fresh.cues
    fresh.timelines = list; fresh.tlActive = act.id;
  }

  // ------------------------------------------------------------------ persistence: session + projects
  function projectPayload() {
    const { rateKey, manual, fileDeviceId, fileDeviceLabel, fileVolume, fileTrimMs, out, cues, theme, fire, devices, tlActive } = S;
    const timelines = S.timelines.map((t) => (t.id === tlActive ? { id: t.id, name: t.name } : t));   // "cues" = the open timeline's cues (TC Cue edits those)
    return { rateKey, manual, fileDeviceId, fileDeviceLabel, fileVolume, fileTrimMs, out, cues, timelines, tlActive, theme, fire, devices, selected, layouts: S.layouts };
  }
  function sessionPayload() {
    return Object.assign(projectPayload(), { themes: S.themes, ui: S.ui, recent: S.recent, project: S.project, cmdPresets: S.cmdPresets, remote: S.remote, streamdeck: S.streamdeck, defaults: S.defaults, layoutV: 2 });
  }

  let saveTimer = null;
  function scheduleSave() {
    fitMarkers();
    if (HIST && !E.loading) HIST.note();
    if (!E.loading && !S.project.dirty) { S.project.dirty = true; updateProjectUi(); }
    if (ENGINE) return saveNow();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }
  // Pictures that have not changed since the last save are left out ("mediaRef"): main keeps them. So a toggle press in a
  // show with big pictures sends and writes a few kB instead of megabytes (that used to hold up timecode for a moment).
  const mediaKeyOf = (m) => (m && typeof m === 'object' ? Object.keys(m).sort().map((k) => k + ':' + String((m[k] && m[k].data) || '').length).join('|') : '');
  let sentMediaKey = null;
  function saveNow() {
    if (ENGINE) { window.native.engineFire(JSON.stringify(S.fire)); return; }
    const p = sessionPayload(), mk = mediaKeyOf(S.fire && S.fire.media);
    if (mk && mk === sentMediaKey) p.fire = Object.assign({}, p.fire, { media: undefined, mediaRef: mk });
    else sentMediaKey = mk;
    window.native.saveSettings(JSON.stringify(p));
  }
  if (window.native.onSettingsResend) window.native.onSettingsResend(() => { sentMediaKey = null; saveNow(); });
  window.addEventListener('beforeunload', saveNow);

  // ------------------------------------------------------------------ undo / redo (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z) — renderer/undo.js
  // One history for the whole window: cue list + markers, Surface (elements, pages, frame, pictures), Schedule, Devices
  // and command presets. Live values (slider / knob positions, toggle ON/OFF) and app settings are left out on purpose.
  const UNDO_LIVE = function (k, v) {
    if (k === 'state' && typeof v === 'boolean') return undefined;                                    // toggle ON / OFF
    if (k === 'value' && typeof v === 'number' && this && 'min' in this && 'max' in this) return undefined;   // slider / knob position
    return v;
  };
  function undoCapture() {
    const pool = E.mediaPool || (E.mediaPool = {}), media = (S.fire && S.fire.media) || {};
    for (const k of Object.keys(media)) pool[k] = media[k];          // pictures stay available to bring back
    const { schedule, media: _m, ...fire } = S.fire;
    return {
      cues: JSON.stringify(S.cues, UNDO_LIVE), fire: JSON.stringify(fire, UNDO_LIVE), sched: JSON.stringify(schedule),
      rate: S.rateKey, media: Object.keys(media).sort().join(','), devices: JSON.stringify(S.devices), presets: JSON.stringify(S.cmdPresets),
      tls: JSON.stringify([S.tlActive, S.timelines], UNDO_LIVE)
    };
  }
  function undoRestore(snap, info) {
    const has = (k) => info.parts.includes(k);
    const swapArr = (a, b) => { a.splice(0, a.length, ...b); return a; };
    const swapObj = (a, b) => { for (const k of Object.keys(a)) delete a[k]; return Object.assign(a, b); };
    if (has('tls')) { const [a, t] = JSON.parse(snap.tls); if (a !== S.tlActive) tlLeaveRun(); S.timelines = t; S.tlActive = a; TL.openGrp = null; E.lastSel = undefined; }
    if (has('cues')) swapArr(S.cues, JSON.parse(snap.cues));
    if (has('rate') && RATES[snap.rate] && snap.rate !== S.rateKey) setRate(snap.rate);   // the cue times above already match it
    if (has('fire') || has('sched') || has('media')) {
      const live = new Map();                                        // keep what the buttons / sliders show right now
      for (const it of S.fire.items) live.set(it.id, it);
      const f = JSON.parse(snap.fire);
      for (const it of f.items || []) {
        const now = live.get(it.id);
        if (!now) continue;
        if ('state' in now) it.state = now.state;
        if (typeof now.value === 'number' && 'min' in it) it.value = clamp(now.value, it.min, it.max);
        if (Array.isArray(it.dpages) && Array.isArray(now.dpages)) it.dpages.forEach((pg, pi) => {
          const np = now.dpages[pi]; if (!np) return;
          pg.keys.forEach((k, n) => { if (np.keys[n] && 'state' in np.keys[n]) k.state = np.keys[n].state; });
          pg.dials.forEach((d, n) => { const o = np.dials[n]; if (o && typeof o.value === 'number' && 'min' in d) d.value = clamp(o.value, d.min, d.max); });
        });
      }
      for (const it of f.items || []) {                              // a slider brought back from deletion starts at its default
        if ('min' in it && 'max' in it && typeof it.value !== 'number') it.value = clamp(Number(it.def) || 0, it.min, it.max);
        if (it.mode === 'toggle' && typeof it.state !== 'boolean') it.state = false;
      }
      const pool = E.mediaPool || {}, media = {};
      for (const k of snap.media ? snap.media.split(',') : []) if (pool[k]) media[k] = pool[k];
      f.schedule = JSON.parse(snap.sched); f.media = media;
      swapObj(S.fire, f);
    }
    if (has('devices')) swapObj(S.devices, JSON.parse(snap.devices));
    if (has('presets')) swapArr(S.cmdPresets, JSON.parse(snap.presets));
    // selections that point at things which are gone
    selected = clamp(selected, 0, Math.max(0, S.cues.length - 1));
    if (selMk && !findMarker(selMk.i, selMk.id)) selMk = null;
    mkMulti = mkMulti.filter((x) => findMarker(x.i, x.id));
    if (fireSel && !fireItem(fireSel)) fireSel = null;
    fireMulti = new Set([...fireMulti].filter((id) => fireItem(id)));
    if (SV) {
      const ok = new Set(S.fire.schedule.items.map((x) => x.id));
      if (SV.sels) SV.sels = SV.sels.filter((id) => ok.has(id));
      if (SV.sel && !ok.has(SV.sel)) SV.sel = SV.sels && SV.sels.length ? SV.sels[SV.sels.length - 1] : null;
    }
    alignUndo = null;
    if (!S.fire.pages.some((p) => p.id === S.ui.firePage)) S.ui.firePage = S.fire.pages[0] ? S.fire.pages[0].id : '';
    // paint everything again
    tlChaseFix(); syncPtabs(); renderCues(); renderFire();
    if (has('sched') || has('fire')) { renderSchedBtn(); if (schedOpen()) renderSchedule(); }
    if (has('devices')) { renderDevices(); refreshDeviceHints(); monDevicesChanged(); }
    if (has('presets') || has('devices')) refreshDeviceHints();
    scheduleSave();
  }
  const HIST = ENGINE || !window.SCUndo ? null : SCUndo.create({
    capture: undoCapture, restore: undoRestore,
    names: { cues: 'Cue list', tls: 'Timelines', rate: 'Frame rate', fire: 'Surface', media: 'Surface', sched: 'Schedule', devices: 'Devices', presets: 'Command presets' }
  });
  function undoLabel(l) { if (HIST) HIST.label(l); }
  function doUndo(redo) {
    if (!HIST || $('.modal-back')) return false;
    const lbl = redo ? HIST.redo() : HIST.undo();
    if (lbl == null) { setStatus(redo ? 'Nothing to redo' : 'Nothing to undo'); return false; }
    setStatus(`${redo ? 'Redone' : 'Undone'}: ${lbl}${redo ? '' : ' · Ctrl+Y to redo'}`);
    return true;
  }
  // Ctrl+Z / Ctrl+Y everywhere in this window (a text box keeps its own typing undo)
  if (HIST) SCUndo.bind(document, HIST, doUndo, () => !!$('.modal-back'));

  function getPreset(name) {
    if (THEME_PRESETS[name]) return THEME_PRESETS[name];
    return S.themes.find((t) => t.name === name) || null;
  }
  function sanitizeTheme(t) {
    const baseName = t && typeof t.base === 'string' ? t.base : (t && typeof t.name === 'string' ? t.name : DEFAULT_PRESET);
    const ref = THEME_PRESETS[baseName] || THEME_PRESETS[DEFAULT_PRESET];
    const out = { base: baseName, look: ref.look || 'classic', sysAccent: !!ref.sysAccent, colors: Object.assign({}, ref.colors), fonts: Object.assign({}, ref.fonts), sizes: Object.assign({}, ref.sizes) };
    if (!isObj(t)) return out;
    if (LOOKS[t.look]) out.look = t.look;
    if (typeof t.sysAccent === 'boolean') out.sysAccent = t.sysAccent;
    if (isObj(t.colors)) for (const k of Object.keys(out.colors)) if (HEX.test(t.colors[k])) out.colors[k] = t.colors[k].toLowerCase();
    if (isObj(t.fonts)) for (const k of Object.keys(out.fonts)) if (typeof t.fonts[k] === 'string' && t.fonts[k].trim()) out.fonts[k] = t.fonts[k].replace(/["\\]/g, '').slice(0, 80).trim();
    if (isObj(t.sizes)) for (const [k, , , lo, hi] of SIZE_FIELDS) if (Number.isFinite(Number(t.sizes[k]))) out.sizes[k] = clamp(Number(t.sizes[k]), lo, hi);
    return out;
  }

  // Build a complete, validated state object from stored / loaded data.
  function buildState(obj) {
    const fresh = DEFAULTS();
    if (!isObj(obj)) return fresh;
    merge(fresh, obj);
    const r = RATES[fresh.rateKey] || RATES['25'];
    fresh.rateKey = r.key;
    if (Array.isArray(obj.cues)) fresh.cues = obj.cues.map((c) => cleanCue(c, r));
    tlClean(fresh, obj, r);
    { const seen = new Set(); for (const c of fresh.cues) { if (!c.id || seen.has(c.id)) c.id = mkid(); seen.add(c.id); } }
    fresh.theme = sanitizeTheme(obj.theme);
    fresh.layouts = SCLayouts.clean(obj.layouts);
    fresh.fire = cleanFire(obj.fire);
    fresh.devices = cleanDevices(obj.devices);
    if (Array.isArray(obj.themes)) {
      fresh.themes = obj.themes.filter((t) => isObj(t) && typeof t.name === 'string' && t.name.trim())
        .map((t) => Object.assign({ name: t.name.trim() }, sanitizeTheme(t), { base: undefined })).map((t) => { delete t.base; return t; });
    }
    if (Array.isArray(obj.cmdPresets)) {
      fresh.cmdPresets = obj.cmdPresets.filter((p) => isObj(p) && typeof p.name === 'string' && Array.isArray(p.steps)).slice(0, 200)
        .map((p) => ({ name: p.name.slice(0, 80), steps: p.steps.map(cleanStep).filter(Boolean) })).filter((p) => p.steps.length);
    }
    if (Array.isArray(obj.recent)) fresh.recent = obj.recent.filter((x) => x && typeof x.path === 'string').slice(0, 10).map((x) => ({ path: x.path, name: String(x.name || x.path) }));
    fresh.defaults = cleanDefaults(obj.defaults);
    fresh.streamdeck = { on: fresh.streamdeck.on !== false, brightness: clamp(Math.round(fnum(fresh.streamdeck.brightness, 70)), 0, 100) };
    if (typeof obj.selected === 'number') selected = clamp(obj.selected | 0, 0, Math.max(0, fresh.cues.length - 1));
    return fresh;
  }

  // ------------------------------------------------------------------ clock
  const clockPos = (now = performance.now()) => (E.clock.running ? E.clock.p0 + (now - E.clock.t0) / 1000 : E.clock.p0);
  function clockSet(pos, running) { E.clock.p0 = pos; E.clock.t0 = performance.now(); E.clock.running = running; tcsPush(); }

  const worker = new Worker(URL.createObjectURL(new Blob([
    'let id=null;onmessage=e=>{if(e.data==="start"&&id===null){id=setInterval(()=>postMessage(0),2);}else if(e.data==="stop"){clearInterval(id);id=null;}};'
  ], { type: 'text/javascript' })));
  worker.onmessage = tick;

  // ------------------------------------------------------------------ devices (audio, network, MIDI)
  function fillSelect(sel, options, value) {
    sel.innerHTML = '';
    for (const o of options) {
      const opt = document.createElement('option');
      opt.value = o.value; opt.textContent = o.label;
      sel.appendChild(opt);
    }
    sel.value = options.some((o) => o.value === value) ? value : (options[0] ? options[0].value : '');
  }
  const labelOf = (sel) => { const o = sel.selectedOptions[0]; return o && o.value ? o.textContent : ''; };
  function resolveId(opts, id, label) {
    if (opts.some((o) => o.value === id)) return id;
    const m = label && opts.find((o) => o.value && o.label === label);   // another PC: match by device name
    return m ? m.value : '';
  }

  async function fetchAudioDevices(askPermission) {
    if (askPermission) {
      // Device labels are hidden until media permission has been used once.
      try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); } catch (_) { /* no microphone: labels may stay generic */ }
    }
    try { const all = await navigator.mediaDevices.enumerateDevices(); E.audioDevs = all.filter((d) => d.kind === 'audiooutput'); E.audioIns = all.filter((d) => d.kind === 'audioinput'); } catch (_) { E.audioDevs = []; E.audioIns = []; }
  }

  function rebuildDeviceSelects() {
    // audio outputs
    const aopts = [{ value: '', label: 'System default' }].concat(
      E.audioDevs.filter((d) => d.deviceId !== 'default').map((d, i) => ({ value: d.deviceId, label: d.label || `Audio output ${i + 1}` }))
    );
    if (E.audioDevs.length) {
      S.out.ltc.deviceId = resolveId(aopts, S.out.ltc.deviceId, S.out.ltc.deviceLabel);
      S.fileDeviceId = resolveId(aopts, S.fileDeviceId, S.fileDeviceLabel);
    }
    fillSelect($('#ltcDevice'), aopts, S.out.ltc.deviceId);
    fillSelect($('#fileDevice'), aopts, S.fileDeviceId);
    if (E.audioDevs.length) { S.out.ltc.deviceLabel = labelOf($('#ltcDevice')); S.fileDeviceLabel = labelOf($('#fileDevice')); }

    // External TC inputs: audio inputs (LTC) and MIDI inputs (MTC)
    {
      const ch = S.out.chase, ins = (E.audioIns || []).filter((d) => d.deviceId !== 'default');
      const iopts = [{ value: '', label: 'System default input' }].concat(ins.map((d, i) => ({ value: d.deviceId, label: d.label || `Audio input ${i + 1}` })));
      if (ins.length) ch.ltcIn = resolveId(iopts, ch.ltcIn, ch.ltcLabel);
      fillSelect($('#chaseLtcIn'), iopts, ch.ltcIn);
      const mins = E.midi ? Array.from(E.midi.inputs.values()) : [];
      const mopts = mins.length ? mins.map((o) => ({ value: o.id, label: o.name })) : [{ value: '', label: E.midi ? 'No MIDI inputs found' : 'MIDI not available' }];
      if (mins.length) ch.midiIn = resolveId(mopts, ch.midiIn, ch.midiLabel) || mopts[0].value;
      fillSelect($('#chaseMidiIn'), mopts, ch.midiIn);
      chaseLabels();
    }

    // network adapters
    const nopts = [{ value: '', label: 'Automatic' }].concat(E.nets.map((n) => ({ value: n.address, label: `${n.address} — ${n.name}${n.internal ? ' (loopback)' : ''}` })));
    if (E.nets.length) S.out.artnet.local = resolveId(nopts, S.out.artnet.local, '');
    fillSelect($('#artLocal'), nopts, S.out.artnet.local);

    // MIDI outputs
    if (E.midi) {
      const outs = Array.from(E.midi.outputs.values());
      const mopts = outs.length ? outs.map((o) => ({ value: o.id, label: o.name })) : [{ value: '', label: 'No MIDI outputs found' }];
      if (outs.length) S.out.mtc.portId = resolveId(mopts, S.out.mtc.portId, S.out.mtc.portLabel) || mopts[0].value;
      fillSelect($('#mtcPort'), mopts, S.out.mtc.portId);
      if (outs.length) S.out.mtc.portLabel = labelOf($('#mtcPort'));
      E.midiOut = outs.find((o) => o.id === S.out.mtc.portId) || null;
      $('#midiHint').textContent = outs.length
        ? 'Quarter-frame messages, plus a full-frame message on every start/locate. To feed other software on this PC, create a virtual port with loopMIDI.'
        : 'No MIDI output ports. Plug in a MIDI interface or install a virtual port driver such as loopMIDI.';
    }
  }

  async function initMIDI() {
    if (!navigator.requestMIDIAccess) { $('#midiHint').textContent = 'Web MIDI is not available.'; return; }
    try {
      E.midi = await navigator.requestMIDIAccess({ sysex: true });
      E.midi.onstatechange = () => rebuildDeviceSelects();
    } catch (err) {
      $('#midiHint').textContent = 'MIDI access was refused: ' + err.message;
    }
  }
  navigator.mediaDevices.addEventListener('devicechange', async () => { await fetchAudioDevices(false); rebuildDeviceSelects(); });

  function sendMtcFullFrame(pos) {
    if (!S.out.mtc.on || !E.midiOut) return;
    const r = E.rate;
    try { E.midiOut.send(TC.mtcFullFrame(TC.framesToTC(Math.floor(outPos(pos) * r.fps + 1e-9), r), r)); } catch (_) { /* port gone */ }
  }

  function scheduleMtc(now, pos) {
    if (!S.out.mtc.on || !E.midiOut) { E.mtcNext = null; return; }
    const r = E.rate;
    const qps = r.fps * 4;
    if (E.mtcNext == null) E.mtcNext = Math.ceil(pos * qps - 1e-9);
    const horizon = now + 70;
    for (let guard = 0; guard < 64; guard++) {
      const qn = E.mtcNext;
      const when = now + (qn / qps - pos) * 1000;
      if (when > horizon) break;
      if (when < now - 120) { E.mtcNext = Math.ceil(pos * qps - 1e-9); continue; } // fell behind: skip ahead
      const piece = qn % 8;
      const frame0 = (qn - piece) / 4;            // frame at the start of this 8-message cycle
      const byte = TC.mtcQuarterFrame(piece, TC.framesToTC(frame0, r), r);
      try { E.midiOut.send([0xF1, byte], Math.max(when, now)); } catch (_) { /* port gone */ }
      E.mtcNext++;
    }
  }

  // ------------------------------------------------------------------ LTC audio
  const ltcLead = () => (E.ltcCtx ? (E.ltcCtx.baseLatency || 0) + (E.ltcCtx.outputLatency || 0) : 0);

  function initLTC() {
    if (E.ltcInit) return E.ltcInit;
    E.ltcInit = (async () => {
      try {
        const ctx = new AudioContext({ latencyHint: 'interactive' });
        const src = (await window.native.readSource('tc.js')) + '\n' + (await window.native.readSource('renderer/ltc-worklet.js'));
        const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'ltc-gen', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        const gain = ctx.createGain();
        node.connect(gain).connect(ctx.destination);
        node.port.onmessage = (e) => { if (e.data.type === 'pos') E.ltcRep = { pos: e.data.pos, at: performance.now(), running: e.data.running }; };
        E.ltcCtx = ctx; E.ltcNode = node; E.ltcGain = gain;
        await applyLtcDevice();
        applyLtcParams();
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        if (E.clock.running) ltcStart(clockPos());
      } catch (err) {
        E.ltcInit = null;
        setStatus('LTC audio engine failed: ' + err.message, 'err');
      }
    })();
    return E.ltcInit;
  }

  async function applyLtcDevice() {
    if (!E.ltcCtx) return;
    try {
      if (E.ltcCtx.setSinkId) await E.ltcCtx.setSinkId(S.out.ltc.deviceId || '');
      else setStatus('This Chromium build cannot route AudioContext output; LTC uses the system default.', 'warn');
    } catch (err) {
      setStatus('Could not switch LTC output device: ' + err.message, 'err');
    }
  }
  function applyLtcParams() {
    if (!E.ltcNode) return;
    E.ltcGain.gain.value = S.out.ltc.level;
    E.ltcNode.port.postMessage({ type: 'channel', mode: { left: 0, right: 1, both: 2 }[S.out.ltc.channel] });
  }
  // ---- send offset (+ / −): every output sends the clock shifted by this; the clock on screen keeps the cue time
  function sendOff() {
    const o = S.out.offset || {}, key = (o.sign === '-' ? '-' : '+') + o.tc + '|' + E.rate.key;
    if (key !== E.offKey) { E.offKey = key; const fr = TC.parseToFrames(String(o.tc || ''), E.rate) || 0; E.offSec = (o.sign === '-' ? -fr : fr) / E.rate.fps; }
    return E.offSec || 0;
  }
  const outPos = (pos) => Math.max(0, pos + sendOff());
  function showOffset() {
    const el = $('#metaOffset'); if (!el) return;
    const on = !!sendOff(), txt = on ? `Sending ${S.out.offset.sign === '-' ? '−' : '+'}${S.out.offset.tc}` : '';
    if (el.textContent !== txt) { el.textContent = txt; el.classList.toggle('hidden', !on); }
  }
  function ltcX(pos) { return (outPos(pos) + ltcLead()) * E.rate.fps + (S.out.ltc.offsetFrames | 0) + 1e-6; }
  function ltcStart(pos) {
    if (!S.out.ltc.on || !E.ltcNode) return;
    const x = Math.max(0, ltcX(pos));
    const frame = Math.floor(x);
    E.ltcNode.port.postMessage({ type: 'set', rateKey: E.rate.key, frame, frac: x - frame, running: true });
    E.ltcLastSync = performance.now();
    E.ltcRep = null;
  }
  function ltcStop() { if (E.ltcNode) E.ltcNode.port.postMessage({ type: 'stop' }); }

  // ------------------------------------------------------------------ network outputs
  // the frames' packets come from TC.framePackets (tc.js), the same code the timecode sender worker uses (renderer/tcsend.js);
  // the page sends them itself only until the worker has its line to the main process
  function sendFrameOutputs(frame) { for (const p of TC.framePackets(SCTcSend.cfg(S), frame, E.rate)) window.native.udpSend(p); }
  // tells the sender worker the clock line (or that no frames go out now)
  function tcsPush() { SCTcSend.sync(E.clock.running && E.active ? { p0: E.clock.p0, t0: E.clock.t0, end: E.active.endPos, off: sendOff(), rate: E.rate, cfg: SCTcSend.cfg(S) } : null); }


  // ------------------------------------------------------------------ audio file playback
  function loadAudio(url) {
    return new Promise((resolve, reject) => {
      const a = new Audio();
      a.preload = 'auto';
      a.onloadedmetadata = () => resolve(a);
      a.onerror = () => reject(new Error('This audio file could not be decoded'));
      a.src = url;
    });
  }
  function probeDuration(url) {
    return new Promise((resolve) => {
      const a = new Audio();
      a.preload = 'metadata';
      a.onloadedmetadata = () => resolve(isFinite(a.duration) ? a.duration : 0);
      a.onerror = () => resolve(0);
      a.src = url;
    });
  }
  function teardownAudio() {
    const a = E.audio;
    E.audio = null;
    if (a) { try { a.pause(); a.removeAttribute('src'); a.load(); } catch (_) { /* ignore */ } }
  }
  function syncToAudio(now) {
    const a = E.audio, spec = E.active;
    if (!a || !spec || a.paused || a.ended) return;
    const target = spec.startPos + a.currentTime + S.fileTrimMs / 1000;
    const err = target - clockPos(now);
    if (Math.abs(err) > 0.08) { clockSet(target, true); anchorOutputs(); } // hard re-lock (seek, stall)
    else E.clock.p0 += err * 0.03;                                         // gentle slew
  }

  // ------------------------------------------------------------------ transport
  function anchorOutputs() {
    E.lastFrame = -1; SCTcSend.reset(); tcsPush();
    E.mtcNext = null;
    const pos = clockPos();
    ltcStart(pos);
    sendMtcFullFrame(pos);
  }

  function manualSpec() {
    const r = E.rate, m = S.manual;
    if (m.mode === 'native') {
      const sf = TC.parseToFrames(m.start, r);
      if (sf == null) throw new Error('Start timecode is not valid for ' + r.label);
      return { kind: 'manual', mode: 'native', startFrame: sf, endFrame: null, label: 'Manual · Generator' };
    }
    if (!m.file) throw new Error('Choose an audio file first');
    const sf = TC.parseToFrames(m.fileStart, r);
    if (sf == null) throw new Error('File start timecode is not valid for ' + r.label);
    return { kind: 'manual', mode: 'file', startFrame: sf, endFrame: null, file: m.file, label: 'Manual · ' + m.file.name };
  }
  function cueSpec(i) {
    const c = S.cues[i], r = E.rate;
    const sf = TC.parseToFrames(c.start, r);
    if (sf == null) throw new Error(`Cue ${i + 1}: start timecode is not valid for ${r.label}`);
    let ef = null;
    if (c.end && c.end.trim()) {
      ef = TC.parseToFrames(c.end, r);
      if (ef == null) throw new Error(`Cue ${i + 1}: end timecode is not valid for ${r.label}`);
      if (ef <= sf) throw new Error(`Cue ${i + 1}: end must be after start`);
    }
    if (c.mode === 'file' && !c.file) throw new Error(`Cue ${i + 1}: choose an audio file`);
    return { kind: 'cue', index: i, cueId: c.id, mode: c.mode, startFrame: sf, endFrame: ef, file: c.file, onEnd: c.onEnd, gotoCue: c.gotoCue, label: `Cue ${i + 1} · ${c.name || 'untitled'}` };
  }

  async function begin(spec) {
    E.busy = true;
    try {
      teardownAudio();
      ltcStop();
      E.mtcNext = null;
      E.paused = false;
      const r = E.rate;
      spec.startPos = spec.startFrame / r.fps;
      spec.endPos = spec.endFrame != null ? spec.endFrame / r.fps : Infinity;
      if (S.out.ltc.on) await initLTC();
      if (E.ltcCtx && E.ltcCtx.state !== 'running') E.ltcCtx.resume().catch(() => {});

      if (spec.mode === 'file') {
        const info = await window.native.fileInfo(spec.file.path);
        if (!info.exists) throw new Error('File not found: ' + spec.file.name);
        const a = await loadAudio(info.url);
        a.volume = S.fileVolume;
        if (a.setSinkId) { try { await a.setSinkId(S.fileDeviceId || ''); } catch (err) { setStatus('Could not switch audio-file output: ' + err.message, 'warn'); } }
        E.audio = a;
        a.addEventListener('ended', () => { if (E.audio === a) handleEnd(); });
        const fileEnd = spec.startPos + a.duration;
        if (!isFinite(spec.endPos) || spec.endPos > fileEnd) spec.endPos = fileEnd;
        spec.fileDur = a.duration;
        await a.play();
        clockSet(spec.startPos + a.currentTime + S.fileTrimMs / 1000, true);
      } else {
        clockSet(spec.startPos, true);
      }
      E.active = spec;
      E.mkPrev = spec.startPos - 1e-6;
      anchorOutputs();
      setStatus(spec.label + ' started');
    } catch (err) {
      teardownAudio();
      E.clock.running = false;
      E.active = null;
      setStatus(err.message, 'err');
    } finally {
      E.busy = false;
      refreshState();
    }
  }

  function stopNow(atEnd) {   // atEnd === true: the cue ran out by itself, so the playhead stays at its end; the Stop button (or Esc, remote, mini) ends the run and the playhead goes back to where it began
    if (E.tod) { E.tod = false; showTod(); }      // Stop also ends Time of day
    if (atEnd === true && E.active && !E.active.tod) {
      const a = E.active, p = Math.max(0, Math.min(clockPos(), isFinite(a.endPos) ? a.endPos : Infinity));
      const key = S.manual.mode === 'file' ? 'fileStart' : 'start';
      S.manual[key] = TC.framesToString(Math.round(p * E.rate.fps), E.rate);
      const inp = $(`[data-bind="manual.${key}"]`); if (inp) inp.value = S.manual[key];
      scheduleSave();
    }
    // Stop on a cue: Play starts that same cue again from its start (the Start box shows that time too)
    E.stoppedCue = atEnd !== true && E.active && E.active.kind === 'cue' ? E.active.index : null;
    if (E.stoppedCue != null && E.active.mode !== 'file') {
      S.manual.start = TC.framesToString(E.active.startFrame, E.rate);
      const inp = $('[data-bind="manual.start"]'); if (inp) inp.value = S.manual.start;
      scheduleSave();
    }
    teardownAudio();
    ltcStop();
    E.mtcNext = null;
    E.clock.running = false;
    E.active = null;
    E.paused = false;
    E.lastFrame = -1;
    tcsPush();
    refreshState();
    showIdle();
  }

  function pauseNow() {
    if (!E.active || !E.clock.running) return;
    if (E.active.tod || E.active.chase) { todBlock(); return; }
    clockSet(clockPos(), false);
    if (E.audio) E.audio.pause();
    ltcStop();
    E.mtcNext = null;
    E.paused = true;
    refreshState();
  }

  async function resumeNow() {
    if (!E.active || !E.paused) return;
    E.busy = true;
    try {
      if (E.audio) await E.audio.play();
      clockSet(E.clock.p0, true);
      E.paused = false;
      anchorOutputs();
    } catch (err) { setStatus(err.message, 'err'); }
    finally { E.busy = false; refreshState(); }
  }

  // ---- External TC (Manual source ▸ External TC): the timeline chases timecode coming in on LTC, MTC or Art-Net.
  // The cue under the incoming time becomes the playing cue and its markers fire as the time passes them.
  const chaseSrcName = () => ({ ltc: 'LTC', mtc: 'MTC', artnet: 'Art-Net' })[S.out.chase.src] || 'LTC';
  function chaseLabels() {
    const ch = S.out.chase;
    $('#chaseLtcRow').classList.toggle('hidden', ch.src !== 'ltc');
    $('#chaseMidiRow').classList.toggle('hidden', ch.src !== 'mtc');
    $('#chaseArtRow').classList.toggle('hidden', ch.src !== 'artnet');
    if ($('#chaseLtcIn').options.length) ch.ltcLabel = labelOf($('#chaseLtcIn'));
    if ($('#chaseMidiIn').options.length && E.midi && E.midi.inputs.size) ch.midiLabel = labelOf($('#chaseMidiIn'));
  }
  // start / stop listening to the chosen input (only while External TC is the source)
  async function chaseListen(restart) {
    if (ENGINE) return;
    const want = S.manual.mode === 'ext' ? S.out.chase.src + '|' + (S.out.chase.src === 'ltc' ? S.out.chase.ltcIn : S.out.chase.src === 'mtc' ? S.out.chase.midiIn : '') : '';
    if (want === E.chaseKey && !restart) return;
    E.chaseKey = want;
    // stop what runs now
    if (E.chaseMidi) { E.chaseMidi.onmidimessage = null; E.chaseMidi = null; }
    window.native.chaseArtnet(false);
    if (E.chaseStream) { E.chaseStream.getTracks().forEach((t) => t.stop()); E.chaseStream = null; }
    if (E.chaseCtx) { E.chaseCtx.close().catch(() => {}); E.chaseCtx = null; }
    E.chaseT = null; E.chaseAt = 0; E.chaseFps = 0; E.mtcIn = { q: [], mask: 0 };
    chaseShow();
    if (!want) return;
    const src = S.out.chase.src;
    if (src === 'artnet') window.native.chaseArtnet(true);
    else if (src === 'mtc') {
      const inp = E.midi && (E.midi.inputs.get(S.out.chase.midiIn) || Array.from(E.midi.inputs.values())[0]);
      if (!inp) { chaseShow('No MIDI input found'); return; }
      E.chaseMidi = inp; inp.onmidimessage = onMtcIn;
    } else {
      try {
        const dev = S.out.chase.ltcIn;
        const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: dev ? { exact: dev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
        if (E.chaseKey !== want) { st.getTracks().forEach((t) => t.stop()); return; }
        const ctx = new AudioContext({ latencyHint: 'interactive' });
        const code = (await window.native.readSource('tc.js')) + '\n' + (await window.native.readSource('renderer/ltc-in-worklet.js'));
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'ltc-in', { numberOfInputs: 1, numberOfOutputs: 0 });
        ctx.createMediaStreamSource(st).connect(node);
        node.port.onmessage = (e) => { const d = e.data; if (d.type === 'tc') chaseIn(d, 1 / E.rate.fps + d.ago + (ctx.baseLatency || 0), d.fps); };
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        E.chaseStream = st; E.chaseCtx = ctx;
      } catch (err) { chaseShow('Audio input could not be opened: ' + err.message); }
    }
  }
  // MTC in: quarter frames (8 pieces = one time, 2 frames old when complete) and full-frame messages (a locate)
  const MTC_FPS = [24, 25, 29.97, 30];
  function onMtcIn(e) {
    const d = e.data, q = E.mtcIn;
    if (d[0] === 0xF1 && d.length >= 2) {
      const piece = d[1] >> 4, v = d[1] & 15;
      if (piece === 0) q.mask = 0;
      q.q[piece] = v; q.mask |= 1 << piece;
      if (piece === 7 && q.mask === 255) {
        const fps = MTC_FPS[(v >> 1) & 3];
        chaseIn({ f: q.q[0] | (q.q[1] << 4), s: q.q[2] | (q.q[3] << 4), m: q.q[4] | (q.q[5] << 4), h: q.q[6] | ((v & 1) << 4) }, 2 / E.rate.fps, fps);
      }
    } else if (d[0] === 0xF0 && d.length >= 10 && d[1] === 0x7F && d[3] === 0x01 && d[4] === 0x01) {
      chaseIn({ h: d[5] & 31, m: d[6], s: d[7], f: d[8] }, 0, MTC_FPS[(d[5] >> 5) & 3], true);
    }
  }
  const ART_FPS = [24, 25, 29.97, 30];
  // one incoming time: tc fields, how old it is (s), the sender's frame rate
  function chaseIn(tc, ageSec, fps, still) {
    if (S.manual.mode !== 'ext') return;
    const r = E.rate;
    if ([tc.h, tc.m, tc.s, tc.f].some((v) => !Number.isFinite(v)) || tc.f >= Math.ceil(r.fps + 1)) return;
    const off = (TC.parseToFrames(S.out.chase.offTc || '', r) || 0) / r.fps * (S.out.chase.offSign === '-' ? -1 : 1);   // input offset
    const t = Math.max(0, TC.tcToFrames({ h: tc.h, m: tc.m, s: tc.s, f: Math.min(tc.f, r.nominal - 1) }, r) / r.fps + (ageSec || 0) + off);
    E.chaseT = t; E.chaseAt = performance.now(); E.chaseFps = fps || 0; E.chaseStill = !!still;
    if (E.busy) return;
    if (!E.active || !E.active.chase) chaseEnter(t);
    else if (!E.clock.running) { if (!still) { clockSet(t, true); E.mkPrev = t - 1e-6; anchorOutputs(); refreshState(); } else { clockSet(t, false); E.mkPrev = t; } }
    else if (S.out.chase.mode === 'smooth' || S.out.chase.mode === 'continue') chaseSmooth(t);
    else {
      const err = t - clockPos();
      if (Math.abs(err) > 0.12) { clockSet(t, true); E.mkPrev = t - 1e-6; anchorOutputs(); }   // a jump: markers in between don't fire
      else E.clock.p0 += err * 0.25;                                                              // follow smoothly
    }
  }
  // Smooth / Continue: the playhead runs on the app's own clock and ignores glitches and short gaps in the signal.
  // About once a second it checks the source and corrects if it is more than a frame off. A real jump (a locate on the
  // source) is taken right away once 3 readings in a row agree on it, so a single bad reading never moves the playhead.
  function chaseSmooth(t) {
    const now = performance.now(), err = t - clockPos(now), fr = 1 / E.rate.fps;
    const p = E.chasePend;
    if (Math.abs(err) > 0.5) {
      if (p && Math.abs(p.err - err) < 3 * fr) p.n++; else E.chasePend = { err, n: 1 };
      if (E.chasePend.n >= 3) { E.chasePend = null; E.chaseChk = now; clockSet(t, true); E.mkPrev = t - 1e-6; anchorOutputs(); }   // a locate: markers in between don't fire
      return;
    }
    E.chasePend = null;
    if (now - (E.chaseChk || 0) < 1000) return;                       // checked less than a second ago
    E.chaseChk = now;
    if (Math.abs(err) > fr) { clockSet(t, true); anchorOutputs(); }   // drifted more than a frame: back in sync (markers on the way still fire)
  }
  // which cue holds time t (the latest-starting one); an open cue lasts until the next one starts
  function chaseSpecAt(t) {
    let best = -1, bs = -Infinity;
    S.cues.forEach((c, i) => {
      const g = cueGeom(c); if (!g) return;
      let e = g.e;
      if (g.open) { e = Infinity; for (const o of S.cues) { const h = o !== c && cueGeom(o); if (h && h.s > g.s) e = Math.min(e, h.s); } }
      if (t >= g.s - 1e-6 && t < e && g.s > bs) { best = i; bs = g.s; }
    });
    if (best >= 0) {
      try {
        const sp = cueSpec(best), r = E.rate;
        sp.startPos = sp.startFrame / r.fps; sp.endPos = sp.endFrame != null ? sp.endFrame / r.fps : Infinity;
        if (sp.mode === 'file' && S.cues[best].dur) sp.endPos = Math.min(sp.endPos, sp.startPos + S.cues[best].dur);
        sp.chase = true; sp.label = 'External TC · ' + sp.label;
        return sp;
      } catch (_) { /* invalid cue: just follow the time */ }
    }
    return { kind: 'manual', mode: 'native', chase: true, startPos: t, endPos: Infinity, label: 'External TC · ' + chaseSrcName() };
  }
  function chaseEnter(t) {
    if (E.tod) { E.tod = false; showTod(); }
    teardownAudio();
    E.active = chaseSpecAt(t); E.paused = false;
    clockSet(t, !E.chaseStill); E.mkPrev = t - 1e-6;
    if (!E.chaseStill) anchorOutputs();
    refreshState(); highlightCues();
  }
  // every tick while chasing: hold on dropout, move to the cue under the playhead. Returns false to skip the rest of the tick.
  function chaseTick(now, pos) {
    const md = S.out.chase.mode, gone = now - E.chaseAt;
    if (md !== 'continue' && gone > (md === 'smooth' ? 2000 : 300)) {   // the timecode stopped: hold here (Continue keeps running)
      clockSet(clockPos(now), false); ltcStop(); E.mtcNext = null; refreshState();
      return false;
    }
    if (now - (E.chaseCueAt || 0) > 40) {
      E.chaseCueAt = now;
      const a = E.active;
      // the cue list changed under us (another timeline opened, a cue moved / deleted / pasted): look again at what is under the playhead
      const stale = a.kind === 'cue' && (!S.cues[a.index] || S.cues[a.index].id !== a.cueId);
      if (stale) { const ns = chaseSpecAt(pos); if (ns.kind !== 'cue') ns.startPos = pos; E.active = ns; E.mkPrev = pos - 1e-6; highlightCues(); }
      else if (pos < a.startPos - 1e-6 || pos >= a.endPos || a.kind !== 'cue') {
        const ns = chaseSpecAt(pos);
        if (ns.kind !== a.kind || ns.index !== a.index) { ns.startPos = ns.kind === 'cue' ? ns.startPos : a.kind === 'cue' ? pos : a.startPos; E.active = ns; highlightCues(); }
      }
    }
    return true;
  }
  // status line under the input choice
  function chaseShow(msg) {
    const st = $('#chaseStatus'), lamp = $('#chaseLamp'); if (!st) return;
    const live = E.chaseT != null && performance.now() - E.chaseAt < 400 && !E.chaseStill;
    let txt = msg || 'Waiting for timecode…', cls = '';
    if (!msg && E.chaseT != null) {
      const ago = performance.now() - E.chaseAt;
      if (!live && S.out.chase.mode === 'continue' && E.active && E.active.chase && E.clock.running) txt = `No signal for ${(ago / 1000).toFixed(0)} s · continuing on its own · last ` + TC.framesToString(Math.round(E.chaseT * E.rate.fps), E.rate);
      else txt = `${live ? 'Receiving' : 'Stopped at'} ${TC.framesToString(Math.round(E.chaseT * E.rate.fps), E.rate)} via ${chaseSrcName()}`;
      if (E.chaseFps && Math.abs(E.chaseFps - E.rate.fps) > 0.6) { txt += ` · it runs at ${+E.chaseFps.toFixed(2)} fps, the project is ${+E.rate.fps.toFixed(2)} fps`; cls = 'warn'; }
      else if (E.chaseFps) txt += ` · ${+E.chaseFps.toFixed(2)} fps`;
    }
    if (st.textContent !== txt) st.textContent = txt;
    st.classList.toggle('bad', !!msg || cls === 'warn');
    lamp.className = 'chase-lamp' + (live ? ' on' : E.chaseT != null ? ' hold' : '');
  }

  // ---- Time of day: a toggle. While on, the clock follows this PC's clock (atomic-clock corrected) and overrides every cue.
  const todSec = () => { const d = new Date(Date.now() + (E.ntpOffsetMs || 0)); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
  function todBlock() {
    if (S.manual.mode === 'ext' && !ENGINE) { setStatus('The source is External TC: the incoming timecode plays the cues. Choose Generator or Audio file to play them yourself.', 'warn'); return true; }
    if (!E.tod) return false;
    setStatus('Time of day is running and overrides the cues. Click “Time of day” again (or Stop) to turn it off.', 'warn');
    return true;
  }
  function syncToTod(now) {
    const err = todSec() - clockPos(now);
    if (Math.abs(err) > 0.1) { clockSet(todSec(), true); anchorOutputs(); }   // midnight, the PC clock moved, or an atomic-clock check
    else E.clock.p0 += err * 0.03;                                            // gentle slew
  }
  async function setTod(on) {
    if (E.busy) return;
    if (on) {
      if (S.manual.mode === 'ext') { todBlock(); return; }
      E.tod = true;
      try { await begin({ kind: 'manual', mode: 'native', tod: true, startFrame: Math.floor(todSec() * E.rate.fps), endFrame: null, label: 'Time of day' }); } catch (err) { setStatus(err.message, 'err'); }
      if (E.active && E.active.tod) { clockSet(todSec(), true); anchorOutputs(); setStatus('Time of day is running: it overrides all cues until you turn it off'); }
      else E.tod = false;
    } else {
      E.tod = false;
      if (E.active && E.active.tod) { stopNow(); setStatus('Time of day turned off'); }
    }
    showTod(); refreshState();
  }
  // the small system-time display next to “Time of day”: this PC's time as timecode, frames ticking at the project rate
  function showSysClock() {
    const el = $('#sysClockTc'); if (!el) return;
    const r = E.rate, fr = Math.floor(todSec() * r.fps + 1e-9);
    if (fr !== E.sysFr) { E.sysFr = fr; el.textContent = TC.framesToString(fr, r); }
    const f = $('#sysClockFps'), lbl = `${+r.fps.toFixed(3)} fps${r.df ? ' DF' : ''}`;
    if (f.textContent !== lbl) f.textContent = lbl;
  }
  function showTod() {
    const b = $('#btnTod');
    if (b) { b.classList.toggle('on', !!E.tod); b.setAttribute('aria-pressed', E.tod ? 'true' : 'false'); b.textContent = E.tod ? '◷ Time of day: ON' : '◷ Time of day'; }
    document.body.classList.toggle('tod', !!E.tod);
  }

  async function playManual() {
    if (E.busy || todBlock()) return;
    if (E.active && E.paused) return resumeNow();
    if (E.active && E.clock.running) return;
    if (E.stoppedCue != null && S.cues[E.stoppedCue]) return goCue(E.stoppedCue);   // after Stop on a cue: play that cue again
    try { await begin(manualSpec()); } catch (err) { setStatus(err.message, 'err'); }
  }
  async function togglePause() {
    if (E.busy) return;
    if (E.active && E.clock.running) pauseNow();
    else if (E.active && E.paused) await resumeNow();
    else await playManual();
  }
  async function goCue(i) {
    if (E.busy || !S.cues[i] || todBlock()) return;
    try { await begin(cueSpec(i)); } catch (err) { setStatus(err.message, 'err'); }
    highlightCues();
  }
  async function goSelected() {
    if (!S.cues.length || todBlock()) return;
    const i = clamp(selected >= 0 ? selected : (E.lastSel || 0), 0, S.cues.length - 1);   // nothing selected (Esc): the cue that was selected last
    await goCue(i);
    selected = Math.min(i + 1, S.cues.length - 1);
    highlightCues();
    scrollSelectedIntoView();
  }

  let ending = false;
  async function handleEnd() {
    if (ending || !E.active || E.busy) return;
    ending = true;
    const a = E.active;
    try {
      if (a.kind === 'cue' && a.onEnd === 'loop') await begin(cueSpec(a.index));
      else if (a.kind === 'cue' && a.onEnd === 'next' && a.index + 1 < S.cues.length) { await begin(cueSpec(a.index + 1)); }
      else if (a.kind === 'cue' && a.onEnd === 'goto' && a.gotoCue >= 1 && a.gotoCue <= S.cues.length) { await begin(cueSpec(a.gotoCue - 1)); }
      else { stopNow(true); setStatus(a.label + ' finished'); }
    } catch (err) { setStatus(err.message, 'err'); stopNow(); }
    finally { ending = false; highlightCues(); }
  }

  function seekTo(pos) {
    const spec = E.active;
    if (!spec || spec.tod || spec.chase) return;
    const max = isFinite(spec.endPos) ? spec.endPos - 0.01 : Infinity;
    pos = Math.max(spec.startPos, Math.min(pos, max));
    if (E.audio) { try { E.audio.currentTime = Math.max(0, pos - spec.startPos - S.fileTrimMs / 1000); } catch (_) { /* ignore */ } }
    E.mkPrev = pos;
    clockSet(pos, E.clock.running);
    if (E.clock.running) anchorOutputs();
  }

  // ------------------------------------------------------------------ main tick
  function tick() {
    if (E.busy) { SCTcSend.sync(null); return; }
    const now = performance.now();
    if (E.clock.running) {
      if (E.audio) syncToAudio(now);
      if (E.active && E.active.tod) syncToTod(now);
      const pos = clockPos(now);
      if (E.active && E.active.chase) { if (!chaseTick(now, pos)) { SCTcSend.sync(null); return; } }
      else if (E.active && pos >= E.active.endPos) { SCTcSend.sync(null); handleEnd(); return; }
      if (E.active && E.active.kind === 'cue') { fireMarkers(E.mkPrev, pos); }
      E.mkPrev = pos;
      showTcFrame(pos);                                           // clock display follows every frame, not the 40 ms UI tick (that made it stutter)
      const frame = Math.floor(outPos(pos) * E.rate.fps + 1e-9);   // what is sent (send offset included)
      if (frame !== E.lastFrame) {
        E.lastFrame = frame;
        if (!SCTcSend.on) sendFrameOutputs(frame);
      }
      tcsPush();
      scheduleMtc(now, outPos(pos));
      if (S.out.ltc.on && E.ltcNode && now - E.ltcLastSync > 1000 && E.ltcRep && E.ltcRep.running) {
        const est = E.ltcRep.pos + (now - E.ltcRep.at) / 1000 * E.rate.fps;
        if (Math.abs(est - ltcX(pos)) > 1.0) ltcStart(pos);   // drifted by more than a frame: re-align
      }
    }
    if (now - E.lastUi > 40) { E.lastUi = now; updateUi(now); showSysClock(); if (S.manual.mode === 'ext') chaseShow(); updatePlayhead(now); pushRemoteRun(false); if (E.miniOpen) pushMini(false); }
  }

  // ------------------------------------------------------------------ UI updates
  let seeking = false;
  function showIdle() {
    const r = E.rate;
    const m = S.manual;
    const fr = TC.parseToFrames(m.mode === 'file' ? m.fileStart : m.start, r) || 0;
    E.shownFrame = -2;
    $('#tcDisplay').textContent = TC.framesToString(fr, r);
    $('#seek').disabled = true;
    $('#seek').value = 0;
    $('#seekCur').textContent = '0:00.00';
    $('#seekEnd').textContent = '—';
    $('#metaRemain').textContent = '';
    showOffset();
    $('#metaSource').textContent = m.mode === 'ext' ? 'External TC · ' + chaseSrcName() + (E.chaseT != null ? '' : ' · waiting') : m.mode === 'native' ? 'Manual · Generator' : 'Manual · ' + (m.file ? m.file.name : 'no file');
    highlightCues();
    updatePlayhead();
  }

  function showTcFrame(pos) {
    const frame = Math.max(0, Math.floor(pos * E.rate.fps + 1e-9));
    if (frame !== E.shownFrame) { E.shownFrame = frame; $('#tcDisplay').textContent = TC.framesToString(frame, E.rate); }
  }

  function updateUi(now) {
    const r = E.rate;
    const spec = E.active;
    if (!spec) return;
    const pos = clockPos(now);
    const frame = Math.max(0, Math.floor(pos * r.fps + 1e-9));
    if (frame !== E.shownFrame) {
      E.shownFrame = frame;
      $('#tcDisplay').textContent = TC.framesToString(frame, r);
    }
    $('#metaSource').textContent = spec.label;
    showOffset();
    const dur = spec.endPos - spec.startPos;
    const el = pos - spec.startPos;
    if (isFinite(dur)) {
      $('#seek').disabled = false;
      if (!seeking) $('#seek').value = Math.round(1000 * Math.min(1, Math.max(0, el / dur)));
      $('#seekEnd').textContent = fmtDur(dur);
      $('#metaRemain').textContent = '−' + fmtDur(Math.max(0, dur - el));
    } else {
      $('#seek').disabled = true;
      $('#seek').value = 0;
      $('#seekEnd').textContent = 'open';
      $('#metaRemain').textContent = '';
    }
    $('#seekCur').textContent = fmtDur(Math.max(0, el));
    const run = E.clock.running;
    const lamp = (k, on, bad) => { const l = $(`[data-lamp="${k}"]`); l.className = 'lamp' + (bad ? ' err' : on && run ? ' on' : ''); };
    lamp('ltc', S.out.ltc.on, S.out.ltc.on && !E.ltcNode);
    lamp('mtc', S.out.mtc.on, S.out.mtc.on && !E.midiOut);
    lamp('artnet', S.out.artnet.on);
    lamp('osc', S.out.osc.on);
    lamp('udp', S.out.udp.on);
  }

  function refreshState() {
    const state = E.active ? (E.paused || !E.clock.running ? 'paused' : 'running') : 'stopped';
    document.body.dataset.state = state;
    if (window.native.runState && state !== refreshState.last) { refreshState.last = state; window.native.runState(state); }   // main keeps Windows awake while running
    $('#statePill').textContent = E.tod && E.active && E.active.tod ? 'TIME OF DAY' : E.active && E.active.chase ? (state === 'running' ? 'EXT TC' : 'EXT · HOLD') : state.toUpperCase();
    applyTcVis();
    $('#rate').disabled = state !== 'stopped';
    $('#btnPlay').textContent = state === 'paused' ? '▶ Resume' : '▶ Play';
    $('#metaRate').textContent = E.rate.label;
    if (state === 'stopped') showIdle();
    highlightCues();
    if (state === 'stopped') for (const l of $$('.lamp')) l.className = 'lamp';
  }

  // ------------------------------------------------------------------ cue list UI
  function cueLen(c) {
    const r = E.rate;
    const s = TC.parseToFrames(c.start, r);
    if (s == null) return { text: 'invalid start', bad: true };
    const hasEnd = c.end && c.end.trim();
    const e = hasEnd ? TC.parseToFrames(c.end, r) : null;
    if (hasEnd && e == null) return { text: 'invalid end', bad: true };
    if (c.mode === 'file') {
      if (e == null) return { text: c.dur ? fmtDur(c.dur) : '—' };
      if (e <= s) return { text: 'end ≤ start', bad: true };
      return { text: fmtDur(c.dur ? Math.min(c.dur, (e - s) / r.fps) : (e - s) / r.fps) };
    }
    if (e == null) return { text: 'open' };
    if (e <= s) return { text: 'end ≤ start', bad: true };
    return { text: fmtDur((e - s) / r.fps) };
  }

  function renderCues() {
    queueRemoteLayout();
    inspFor = -1;
    renderList();
    renderTimeline();
    highlightCues();       // also renders the inspector
  }

  // ---- cue library (left dock)
  // Timelines list: every timeline is a folder of cues. The open one (OPEN badge) is the live one: GO, F-keys, External TC,
  // markers and outputs all use its cues. A closed timeline's folder can be expanded to look inside; clicking it opens it.
  function renderList() {
    const el = $('#cueList');
    const row = (c, i, other) => {
      const len = cueLen(c), mk = c.markers.length;
      return `<div class="cue-item${other ? ' other' : ''}" role="option" ${other ? `data-tl="${other}" data-j="${i}" title="Click to open this timeline and select the cue"` : `data-i="${i}"`}>
        <span class="fk">${!other && i < 12 ? 'F' + (i + 1) : i + 1}</span>
        <span class="nm">${esc(c.name || 'Untitled')}</span>
        ${other ? '' : '<button class="gobtn" data-act="go" title="Start this cue">GO</button>'}
        <span class="sub${len.bad ? ' bad' : ''}">${esc(c.start)}${c.end ? ' → ' + esc(c.end) : ''}${c.mode === 'file' ? ' · ♪' : ''}${mk ? ' · ◆' + mk : ''}</span>
      </div>`;
    };
    el.innerHTML = S.timelines.map((t) => {
      const act = t.id === S.tlActive, open = tlIsOpen(t), cues = tlCuesOf(t);
      const head = `<div class="tl-folder${act ? ' cur' : ''}${open ? ' open' : ''}" data-tl="${t.id}" role="treeitem" aria-expanded="${open}" title="${act ? 'The open timeline: this is the one that runs' : 'Click to open this timeline (only the open one runs)'} · double-click to rename · right-click for more">
        <span class="tw" data-act="tw" title="${open ? 'Fold' : 'Unfold'}">${open ? '▾' : '▸'}</span><span class="nm">${esc(t.name || 'Timeline')}</span>
        <span class="cnt">${cues.length} cue${cues.length === 1 ? '' : 's'}</span>${act ? '<span class="tlbadge">OPEN</span>' : ''}</div>`;
      if (!open) return head;
      const body = cues.length ? cues.map((c, i) => row(c, i, act ? '' : t.id)).join('')
        : `<div class="empty small">${act ? 'No cues yet — click ＋ to add one.' : 'No cues in this timeline'}</div>`;
      return head + `<div class="tl-cues${act ? '' : ' other'}">${body}</div>`;
    }).join('');
    const nm = $('#tlName'), cur = tlCur(); if (nm && cur) nm.textContent = cur.name;
  }

  // ---- timelines
  const TLX = { fold: new Map() };           // folder unfolded or not (screen only, not saved)
  const tlCur = () => S.timelines.find((t) => t.id === S.tlActive);
  const tlById = (id) => S.timelines.find((t) => t.id === id);
  const tlCuesOf = (t) => (t.id === S.tlActive ? S.cues : (t.cues || (t.cues = [])));
  const tlIsOpen = (t) => (TLX.fold.has(t.id) ? TLX.fold.get(t.id) : t.id === S.tlActive);
  // what is playing belongs to the timeline we leave: a cue stops; External TC keeps following, now on the new timeline
  function tlLeaveRun() {
    if (!E.active || E.active.tod) return;
    if (E.active.chase) { E.chaseFix = true; return; }
    if (E.active.kind === 'cue') stopNow();
  }
  function tlChaseFix() {
    if (!E.chaseFix) return; E.chaseFix = false;
    if (!E.active || !E.active.chase) return;
    const p = clockPos(), ns = chaseSpecAt(p);
    if (ns.kind !== 'cue') ns.startPos = p;
    E.active = ns; E.mkPrev = p - 1e-6; highlightCues();
  }
  // make another timeline the open one (no save / undo step: the callers do that)
  function tlSwap(id) {
    const to = tlById(id), cur = tlCur();
    if (!to || to === cur) return false;
    tlLeaveRun();
    if (cur) cur.cues = S.cues;
    S.cues = to.cues || []; delete to.cues; S.tlActive = to.id;
    TLX.fold.set(to.id, true);
    selected = 0; selMk = null; mkMulti = []; E.lastSel = undefined; TL.openGrp = null;
    syncPtabs(); tlChaseFix(); renderCues(); fitTimeline();
    return true;
  }
  function tlOpen(id, sel) {
    const to = tlById(id); if (!to) return;
    if (!tlSwap(id)) { if (sel != null) selectCue(sel); return; }
    if (sel != null) selectCue(sel);
    undoLabel(`Open timeline “${to.name}”`); scheduleSave();
    setStatus(`Timeline “${to.name}” is open${S.cues.length ? '' : ' · no cues yet, click ＋ to add one'}`);
  }
  function tlNewName(base) {
    const names = new Set(S.timelines.map((t) => t.name));
    if (base && !names.has(base)) return base;
    for (let k = base ? 2 : S.timelines.length + 1; ; k++) { const n = base ? `${base} ${k}` : `Timeline ${k}`; if (!names.has(n)) return n; }
  }
  function tlAdd() {
    if (S.timelines.length >= 100) { setStatus('A project can hold 100 timelines', 'warn'); return; }
    const t = { id: mkid(), name: tlNewName(), cues: [] };
    S.timelines.splice(S.timelines.indexOf(tlCur()) + 1, 0, t);
    tlSwap(t.id); undoLabel('New timeline'); scheduleSave();
    setStatus(`Added “${t.name}” · click ＋ to add cues, or paste cues copied from another timeline (Ctrl+V)`);
  }
  async function tlRename(id) {
    const t = tlById(id); if (!t) return;
    const name = await askText('Rename timeline', t.name);
    if (!name || !name.trim() || name.trim() === t.name) return;
    t.name = name.trim().slice(0, 60); renderList(); undoLabel('Rename timeline'); scheduleSave();
  }
  function tlDuplicate(id) {
    const t = tlById(id); if (!t || S.timelines.length >= 100) return;
    const cues = JSON.parse(JSON.stringify(tlCuesOf(t))).map((c) => { c.id = mkid(); c.markers.forEach((m) => { m.id = mkid(); }); return c; });
    const n = { id: mkid(), name: tlNewName(t.name + ' copy'), cues };
    S.timelines.splice(S.timelines.indexOf(t) + 1, 0, n);
    renderList(); undoLabel('Duplicate timeline'); scheduleSave();
    setStatus(`Duplicated as “${n.name}”`);
  }
  function tlDelete(id) {
    const t = tlById(id); if (!t) return;
    if (S.timelines.length < 2) { setStatus('A project needs at least one timeline', 'warn'); return; }
    const k = S.timelines.indexOf(t);
    if (t.id === S.tlActive) tlSwap((S.timelines[k + 1] || S.timelines[k - 1]).id);
    S.timelines.splice(S.timelines.indexOf(t), 1); TLX.fold.delete(t.id);
    renderList(); undoLabel(`Delete timeline “${t.name}”`); scheduleSave();
    setStatus(`Deleted timeline “${t.name}” · Ctrl+Z brings it back`);
  }
  function tlMove(id, d) {
    const t = tlById(id), k = S.timelines.indexOf(t), j = k + d;
    if (!t || j < 0 || j >= S.timelines.length) return;
    S.timelines.splice(k, 1); S.timelines.splice(j, 0, t);
    renderList(); undoLabel('Move timeline'); scheduleSave();
  }
  // copy the selected cue straight into another timeline (it goes at the end there)
  function cueCopyTo(id) {
    const c = S.cues[selected], t = tlById(id); if (!c || !t) return;
    const list = tlCuesOf(t);
    if (list.length >= 500) { setStatus('A cue list can hold 500 cues', 'warn'); return; }
    const cp = JSON.parse(JSON.stringify(c)); cp.id = mkid(); cp.markers.forEach((m) => { m.id = mkid(); });
    list.push(cleanCue(cp));
    renderList(); undoLabel(`Copy cue to “${t.name}”`); scheduleSave();
    setStatus(`Copied “${c.name || 'cue'}” to timeline “${t.name}”`);
  }
  function tlCtx(e) {
    const f = e.target.closest('.tl-folder'); if (!f || S.ui.page !== 'main') return false;
    e.preventDefault();
    const id = f.dataset.tl, t = tlById(id), k = S.timelines.indexOf(t), act = id === S.tlActive;
    ctxMenu(e.clientX, e.clientY, [
      { label: act ? 'Open (it is open)' : 'Open this timeline', fn: () => tlOpen(id), off: act },
      { label: 'Paste cues here', key: act ? 'Ctrl+V' : '', fn: () => { tlOpen(id); selected = S.cues.length - 1; cuePaste(false); } }, '-',
      { label: 'Rename…', fn: () => tlRename(id) }, { label: 'Duplicate', fn: () => tlDuplicate(id) },
      { label: 'Move up', fn: () => tlMove(id, -1), off: k === 0 }, { label: 'Move down', fn: () => tlMove(id, 1), off: k === S.timelines.length - 1 }, '-',
      { label: 'New timeline', fn: tlAdd }, { label: 'Delete timeline', fn: () => tlDelete(id), off: S.timelines.length < 2 }]);
    return true;
  }

  function selectCue(i, opts) {
    i = clamp(i, 0, Math.max(0, S.cues.length - 1));
    if (selMk && selMk.i !== i) { selMk = null; syncPtabs(); }
    selected = i;
    highlightCues();
    if (!opts || opts.scroll !== false) scrollSelectedIntoView();
  }

  function highlightCues() {
    const act = E.active && E.active.kind === 'cue' ? E.active.index : -1;
    const mark = (sel) => $$(sel).forEach((el) => {
      const i = Number(el.dataset.i);
      el.classList.toggle('selected', i === selected);
      el.classList.toggle('active', i === act);
      el.classList.toggle('sel', i === selected);
      el.classList.toggle('act', i === act);
    });
    mark('.cue-item'); mark('.lane'); mark('.clip');
    updatePlaying(); pushRemoteRun(false);
    if (inspFor !== selected) renderInspector();
  }
  function scrollSelectedIntoView() {
    const it = $(`.cue-item[data-i="${selected}"]`);
    if (it) it.scrollIntoView({ block: 'nearest' });
    const ln = $(`.lane[data-i="${selected}"]`);
    if (ln) ln.scrollIntoView({ block: 'nearest' });
  }

  async function pickFileFor(setter) {
    const f = await window.native.openAudio();
    if (!f) return;
    const info = await window.native.fileInfo(f.path);
    const dur = info.exists ? await probeDuration(info.url) : 0;
    setter({ path: f.path, name: f.name }, dur);
    scheduleSave();
  }

  // ---- cue inspector (right dock, "Cue" tab)
  let inspFor = -1;
  function renderInspector() {
    inspFor = selected;
    const el = $('#pCue');
    const c = S.cues[selected];
    if (!c) { el.innerHTML = '<div class="empty">Select a cue, or add one with ＋.</div>'; return; }
    const len = cueLen(c);
    const g = cueGeom(c);
    el.innerHTML = `
      <div class="ihead">Cue ${selected + 1}${selected < 12 ? ` <kbd>F${selected + 1}</kbd>` : ''}</div>
      <label>Name <input type="text" data-f="name" value="${esc(c.name)}" spellcheck="false"></label>
      <label>Source <select data-f="mode">
        <option value="native"${c.mode === 'native' ? ' selected' : ''}>Generator</option>
        <option value="file"${c.mode === 'file' ? ' selected' : ''}>Audio file</option></select></label>
      <div class="grid2">
        <label>Start TC <input class="tcin" data-f="start" value="${esc(c.start)}" spellcheck="false"></label>
        <label>End TC <input class="tcin" data-f="end" value="${esc(c.end)}" placeholder="${c.mode === 'file' ? 'file end' : 'open'}" spellcheck="false"></label>
      </div>
      <div class="ro"><span>Length</span><b data-len class="${len.bad ? 'bad' : ''}">${esc(len.text)}</b></div>
      <label>At end <select data-f="onEnd">
        <option value="stop"${c.onEnd === 'stop' ? ' selected' : ''}>Stop</option>
        <option value="next"${c.onEnd === 'next' ? ' selected' : ''}>Go to next cue</option>
        <option value="loop"${c.onEnd === 'loop' ? ' selected' : ''}>Loop</option>
        <option value="goto"${c.onEnd === 'goto' ? ' selected' : ''}>Go to cue #…</option></select></label>
      ${c.onEnd === 'goto' ? `<label>Go to cue # <span class="inl"><input type="number" class="num" data-f="gotoCue" min="1" max="${S.cues.length}" value="${c.gotoCue || ''}" placeholder="#"> of ${S.cues.length}</span></label>` : ''}
      ${c.mode === 'file' ? `<div class="filebox"><button class="btn small" data-act="pick">${c.file ? 'Change file…' : 'Choose file…'}</button><span title="${esc(c.file ? c.file.path : '')}">${esc(c.file ? c.file.name : 'no file')}</span></div>` : ''}
      <div class="mk-head"><h2>Markers</h2><button class="btn small" data-act="addmk">◆ Add marker</button></div>
      <div class="mk-table">${c.markers.length ? c.markers.map((m) => {
        const tc = g ? TC.framesToString(Math.round((g.s + m.offset) * E.rate.fps), E.rate) : '—';
        return `<div class="mk-row${m.on ? '' : ' off'}${m.auto ? ' outside' : ''}" data-mk="${m.id}"><span class="dia">◆</span><span class="nm">${esc(m.name || 'Marker')}</span><span class="mono muted">${tc}</span><span class="muted">${m.steps.length} step${m.steps.length === 1 ? '' : 's'}</span></div>`;
      }).join('') : '<div class="muted pad">No markers. Add one here, or double-click this cue’s lane in the timeline.</div>'}</div>
      <div class="acts">
        <button class="btn gocue" data-act="go" title="Start this cue">GO</button>
        <button class="btn" data-act="up" title="Move up">↑</button>
        <button class="btn" data-act="down" title="Move down">↓</button>
        <button class="btn" data-act="dup" title="Duplicate">⧉ Duplicate</button>
        <button class="btn" data-act="del" title="Delete">✕ Delete</button>
      </div>`;
  }
  function refreshInspectorValues() {      // after a drag / edit elsewhere: update fields without rebuilding
    const c = S.cues[selected];
    if (!c || inspFor !== selected) return;
    const el = $('#pCue');
    for (const f of ['start', 'end']) { const i = $(`[data-f="${f}"]`, el); if (i && document.activeElement !== i) i.value = c[f]; }
    const len = cueLen(c), l = $('[data-len]', el);
    if (l) { l.textContent = len.text; l.classList.toggle('bad', !!len.bad); }
  }

  function cueAction(i, act) {
    if (act === 'go') { selectCue(i); goCue(i).then(() => { selected = i; highlightCues(); }); }
    else if (act === 'del') { S.cues.splice(i, 1); selMk = null; syncPtabs(); selected = Math.max(0, Math.min(selected, S.cues.length - 1)); renderCues(); scheduleSave(); }
    else if (act === 'dup') { const cp = JSON.parse(JSON.stringify(S.cues[i])); cp.id = mkid(); cp.markers.forEach((m) => { m.id = mkid(); }); S.cues.splice(i + 1, 0, cp); selected = i + 1; renderCues(); scheduleSave(); }
    else if (act === 'up' && i > 0) { [S.cues[i - 1], S.cues[i]] = [S.cues[i], S.cues[i - 1]]; selected = i - 1; selMk = null; syncPtabs(); renderCues(); scheduleSave(); }
    else if (act === 'down' && i < S.cues.length - 1) { [S.cues[i + 1], S.cues[i]] = [S.cues[i], S.cues[i + 1]]; selected = i + 1; selMk = null; syncPtabs(); renderCues(); scheduleSave(); }
    else if (act === 'pick') {
      pickFileFor((file, dur) => { const c = S.cues[i]; c.file = file; c.dur = dur; if (!c.name || /^Cue \d+$/.test(c.name)) c.name = file.name.replace(/\.[^.]+$/, ''); renderCues(); });
    } else if (act === 'addmk') addMarker(i);
  }

  function addCue() {
    const last = S.cues[S.cues.length - 1];
    const start = last && last.end && last.end.trim() ? last.end : (last ? last.start : '01:00:00:00');
    S.cues.push({ id: mkid(), name: `Cue ${S.cues.length + 1}`, mode: 'native', start: softFormat(start, E.rate), end: '', onEnd: 'stop', file: null, dur: 0, markers: [] });
    selected = S.cues.length - 1;
    selMk = null; syncPtabs();
    renderCues(); scheduleSave();
    $('#cueList').scrollTop = 1e6;
  }

  function initCueTable() {
    const list = $('#cueList');
    list.addEventListener('click', (e) => {
      const f = e.target.closest('.tl-folder');
      if (f) {
        const t = tlById(f.dataset.tl); if (!t) return;
        if (e.target.closest('[data-act="tw"]') || t.id === S.tlActive) { TLX.fold.set(t.id, !tlIsOpen(t)); renderList(); highlightCues(); }   // fold / unfold
        else tlOpen(t.id);
        return;
      }
      const it = e.target.closest('.cue-item');
      if (!it) return;
      if (it.dataset.tl) { tlOpen(it.dataset.tl, Number(it.dataset.j)); return; }   // a cue in a closed timeline: open that timeline
      const i = Number(it.dataset.i);
      if (e.target.closest('[data-act="go"]')) { cueAction(i, 'go'); return; }
      selectCue(i, { scroll: false });
    });
    list.addEventListener('dblclick', (e) => { const f = e.target.closest('.tl-folder'); if (f && !e.target.closest('[data-act="tw"]')) { tlRename(f.dataset.tl); return; } const it = e.target.closest('.cue-item[data-i]'); if (it && !e.target.closest('button')) cueAction(Number(it.dataset.i), 'go'); });

    const insp = $('#pCue');
    insp.addEventListener('click', (e) => {
      const row = e.target.closest('[data-mk]');
      if (row) { selectMarker(selected, row.dataset.mk); return; }
      const btn = e.target.closest('[data-act]');
      if (btn) cueAction(selected, btn.dataset.act);
    });
    insp.addEventListener('input', (e) => {
      if (e.target.dataset.f === 'name') {
        S.cues[selected].name = e.target.value;
        const nm = $(`.cue-item[data-i="${selected}"] .nm`); if (nm) nm.textContent = e.target.value || 'Untitled';
        const ln = $(`.lane[data-i="${selected}"] .nm`); if (ln) ln.textContent = e.target.value || 'Untitled';
        const cn = $(`.clip[data-i="${selected}"] .cl-name`); if (cn) cn.textContent = e.target.value;
        scheduleSave();
      }
    });
    insp.addEventListener('change', (e) => {
      const f = e.target.dataset.f;
      if (!f || f === 'name') return;
      const c = S.cues[selected];
      if (f === 'start' || f === 'end') {
        const v = e.target.value.trim();
        if (f === 'end' && v === '') c.end = '';
        else {
          const fr = TC.parseToFrames(v, E.rate);
          if (fr == null) { e.target.classList.add('bad'); setStatus('Not a valid timecode for ' + E.rate.label + ' (use HH:MM:SS:FF)', 'err'); return; }
          e.target.classList.remove('bad');
          c[f] = TC.framesToString(fr, E.rate);
          e.target.value = c[f];
        }
        renderList(); renderTimeline(); highlightCues(); refreshInspectorValues();
      } else if (f === 'mode') { c.mode = e.target.value; renderCues(); }
      else if (f === 'onEnd') { c.onEnd = e.target.value; if (c.onEnd === 'goto' && !c.gotoCue) c.gotoCue = Math.min(S.cues.length, selected + 2); inspFor = -1; renderList(); renderInspector(); }
      else if (f === 'gotoCue') { c.gotoCue = Math.max(1, Math.min(S.cues.length, Math.round(Number(e.target.value) || 1))); e.target.value = c.gotoCue; }
      scheduleSave();
    });

    $('#cueAdd').addEventListener('click', addCue);
    $('#tlNew').addEventListener('click', tlAdd);
    $('#cueExport').addEventListener('click', async () => {
      // Excel / CSV: every timeline (a "Timeline" column), cues and their markers; JSON: the open timeline, to import again
      const tls = S.timelines.map((t) => ({ name: t.name, cues: tlCuesOf(t) }));
      const table = Object.assign(SCCueTable.build(tls, E.rate), { sheet: 'Cue list' });
      const res = await window.native.exportCues({ json: JSON.stringify({ app: 'timecode-station', version: 2, rateKey: S.rateKey, cues: S.cues }, null, 2), table, name: (S.project.name && S.project.name !== 'Untitled' ? S.project.name + ' ' : '') + 'cue list' });
      if (!res) return;
      if (res.error) { setStatus('Could not export: ' + res.error, 'err'); return; }
      setStatus(res.kind === 'json' ? 'Cue list exported (Show Captain format, can be imported again)' : `Cue list exported as ${res.kind === 'xlsx' ? 'Excel' : 'CSV'}: ${res.path}`);
    });
    $('#cueImport').addEventListener('click', async () => {
      const txt = await window.native.importCues();
      if (!txt) return;
      try {
        const data = JSON.parse(txt);
        if (!data || !Array.isArray(data.cues)) throw new Error('not a cue list');
        if (data.rateKey && RATES[data.rateKey] && !E.active) setRate(data.rateKey);
        S.cues = data.cues.map((c) => cleanCue(c));
        selected = 0; selMk = null; syncPtabs();
        renderCues(); scheduleSave();
        setStatus(`Imported ${S.cues.length} cues`);
      } catch (err) { setStatus('Could not import cue list: ' + err.message, 'err'); }
    });
  }

  // ================================================================== devices (WATCHOUT · Resolume · PJLink · Hive)
  // Connection details live here once, in the project; WATCHOUT / Resolume / Hive / PJLink steps and faders just pick an action.
  // A step is expanded into plain network steps (tcp / http / osc / pjlink), one lane per target machine, all sent at once.
  function DEV_DEFAULTS() { return { wo: { proto: 'wo6', wo6: true, http: false, directors: [], nodes: [] }, res: { port: 7000, webPort: 8080, pcs: [] }, pj: [], hive: { port: 8084, queens: [] }, vmix: { port: 8099, pcs: [] }, mil: { port: 5000, pcs: [] }, stw: { port: 47816, webPort: 47815, pcs: [] }, kom: { port: 1702, pcs: [] }, sw: [], lx: [], au: [], custom: [], comp: { mods: [], conns: [] } }; }
  const ipOk = (s) => typeof s === 'string' && s.trim().length > 0;
  function cleanDevices(d) {
    const out = DEV_DEFAULTS();
    if (!isObj(d)) return out;
    const host = (r) => ({ id: typeof (r && r.id) === 'string' && r.id ? r.id.slice(0, 24) : mkid(), name: String((r && r.name) ?? '').slice(0, 40), ip: String((r && r.ip) ?? '').trim().slice(0, 120), on: !(r && r.on === false), ...(r && r.note ? { note: String(r.note).slice(0, 200) } : {}) });      // id: lets the Monitor pane remember its picks
    if (isObj(d.wo)) {
      const p0 = d.wo.proto === 'http' ? 'http' : 'wo6';                 // older projects: one protocol
      out.wo.wo6 = typeof d.wo.wo6 === 'boolean' ? d.wo.wo6 : p0 === 'wo6';
      out.wo.http = typeof d.wo.http === 'boolean' ? d.wo.http : p0 === 'http';
      if (!out.wo.wo6 && !out.wo.http) out.wo.wo6 = true;
      out.wo.proto = out.wo.wo6 ? 'wo6' : 'http';                         // commands: WO6 (timelines by name) when ticked, else the HTTP API
      if (Array.isArray(d.wo.directors)) out.wo.directors = d.wo.directors.filter(isObj).slice(0, 16).map(host);
      if (Array.isArray(d.wo.nodes)) out.wo.nodes = d.wo.nodes.filter(isObj).slice(0, 64).map(host);
    }
    if (isObj(d.res)) {
      out.res.port = clamp(Math.round(fnum(d.res.port, 7000)), 1, 65535);
      out.res.webPort = clamp(Math.round(fnum(d.res.webPort, 8080)), 1, 65535);
      if (Array.isArray(d.res.pcs)) out.res.pcs = d.res.pcs.filter(isObj).slice(0, 16).map(host);
    }
    if (isObj(d.vmix)) {
      out.vmix.port = clamp(Math.round(fnum(d.vmix.port, 8099)), 1, 65535);
      if (Array.isArray(d.vmix.pcs)) out.vmix.pcs = d.vmix.pcs.filter(isObj).slice(0, 16).map(host);
    }
    if (isObj(d.mil)) {
      out.mil.port = clamp(Math.round(fnum(d.mil.port, 5000)), 1, 65535);
      if (Array.isArray(d.mil.pcs)) out.mil.pcs = d.mil.pcs.filter(isObj).slice(0, 16).map(host);
    }
    if (isObj(d.stw)) {
      out.stw.port = clamp(Math.round(fnum(d.stw.port, 47816)), 1, 65535);
      out.stw.webPort = clamp(Math.round(fnum(d.stw.webPort, 47815)), 1, 65535);
      if (Array.isArray(d.stw.pcs)) out.stw.pcs = d.stw.pcs.filter(isObj).slice(0, 16).map(host);
    }
    if (isObj(d.kom)) {
      out.kom.port = clamp(Math.round(fnum(d.kom.port, 1702)), 1, 65535);
      if (Array.isArray(d.kom.pcs)) out.kom.pcs = d.kom.pcs.filter(isObj).slice(0, 16).map(host);
    }
    if (isObj(d.comp)) {          // Companion modules: the module packages added, and the connections made from them (their settings come from the module)
      const seenC = new Set(), cid = (id) => { id = typeof id === 'string' && /^[\w-]{1,24}$/.test(id) ? id : mkid(); while (seenC.has(id)) id = mkid(); seenC.add(id); return id; };
      if (Array.isArray(d.comp.mods)) out.comp.mods = d.comp.mods.filter(isObj).slice(0, 64).map((m) => ({ id: String(m.id ?? '').slice(0, 80), name: String(m.name ?? '').slice(0, 80), manufacturer: String(m.manufacturer ?? '').slice(0, 80), version: String(m.version ?? '').slice(0, 20), dir: String(m.dir ?? '').slice(0, 600), supported: m.supported !== false, why: String(m.why ?? '').slice(0, 200) })).filter((m) => m.id && m.dir);
      if (Array.isArray(d.comp.conns)) out.comp.conns = d.comp.conns.filter(isObj).slice(0, 64).map((c) => ({ id: cid(c.id), label: String(c.label ?? '').slice(0, 40), mod: String(c.mod ?? '').slice(0, 80), on: c.on !== false,
        config: isObj(c.config) ? JSON.parse(JSON.stringify(c.config)) : {}, secrets: isObj(c.secrets) ? JSON.parse(JSON.stringify(c.secrets)) : {}, ...(typeof c.upIdx === 'number' ? { upIdx: c.upIdx } : {}) }));
    }
    if (Array.isArray(d.pj)) {
      const seen = new Set();
      out.pj = d.pj.filter(isObj).slice(0, 128).map((p) => {
        let id = typeof p.id === 'string' && p.id ? p.id.slice(0, 24) : mkid();
        while (seen.has(id)) id = mkid();
        seen.add(id);
        return Object.assign(host(p), { id, port: clamp(Math.round(fnum(p.port, 4352)), 1, 65535), password: String(p.password ?? '').slice(0, 64) });
      });
    }
    const uniq = (seen) => (id) => { id = typeof id === 'string' && id ? id.slice(0, 24) : mkid(); while (seen.has(id)) id = mkid(); seen.add(id); return id; };
    if (Array.isArray(d.sw)) {
      const nid = uniq(new Set());
      out.sw = d.sw.filter(isObj).slice(0, 64).map((x) => {
        const model = SW_MODELS[x.model] ? x.model : 'em';
        return Object.assign(host(x), { id: nid(x.id), model, port: clamp(Math.round(fnum(x.port, SW_MODELS[model].port)), 1, 65535) });
      });
    }
    if (Array.isArray(d.lx)) {
      const nid = uniq(new Set());
      out.lx = d.lx.filter(isObj).slice(0, 32).map((x) => {
        const model = LX_MODELS[x.model] ? x.model : 'ma3';
        return Object.assign(host(x), { id: nid(x.id), model, port: clamp(Math.round(fnum(x.port, LX_MODELS[model].port)), 1, 65535),
          user: String(x.user ?? 'administrator').slice(0, 40), pass: String(x.pass ?? '').slice(0, 64), prefix: String(x.prefix ?? '').replace(/[^\w-]/g, '').slice(0, 30) });
      });
    }
    if (Array.isArray(d.au)) {
      const nid = uniq(new Set());
      out.au = d.au.filter(isObj).slice(0, 32).map((x) => {
        const model = AU_MODELS[x.model] ? x.model : 'ycl';
        return Object.assign(host(x), { id: nid(x.id), model, port: clamp(Math.round(fnum(x.port, AU_MODELS[model].port)), 1, 65535), midiCh: clamp(Math.round(fnum(x.midiCh, 1)), 1, 16) });
      });
    }
    if (Array.isArray(d.custom)) {
      const nid = uniq(new Set());
      out.custom = d.custom.filter(isObj).slice(0, 64).map((x) => {
        const cid = uniq(new Set());
        return Object.assign(host(x), {
          id: nid(x.id), proto: CUSTOM_PROTOS[x.proto] ? x.proto : 'tcp',
          port: clamp(Math.round(fnum(x.port, 5000)), 1, 65535),
          fmt: x.fmt === 'hex' ? 'hex' : 'text', eol: ['none', 'cr', 'lf', 'crlf'].includes(x.eol) ? x.eol : 'crlf',
          readMs: clamp(Math.round(fnum(x.readMs, 0)), 0, 10000),
          cmds: (Array.isArray(x.cmds) ? x.cmds : []).filter(isObj).slice(0, 200).map((c) => ({ id: cid(c.id), name: String(c.name ?? '').slice(0, 60), data: String(c.data ?? '').slice(0, 4000) }))
        });
      });
    }
    if (isObj(d.hive)) {          // several queens since the build after 1.7.10; older projects had one "queen" IP
      out.hive.port = clamp(Math.round(fnum(d.hive.port, 8084)), 1, 65535);
      const nid = uniq(new Set());
      if (Array.isArray(d.hive.queens)) out.hive.queens = d.hive.queens.filter(isObj).slice(0, 32).map((q) => Object.assign(host(q), { id: nid(q.id) }));
      else if (ipOk(String(d.hive.queen ?? '').trim())) out.hive.queens = [{ id: nid('hivequeen'), name: 'Queen', ip: String(d.hive.queen).trim().slice(0, 120), on: true }];
    }
    return out;
  }
  const liveHosts = (list) => list.filter((h) => h.on && ipOk(h.ip));
  const hostName = (h) => h.name ? `${h.name} (${h.ip})` : h.ip;

  // ---- WATCHOUT 7 (Dataton docs): WO6 text protocol on TCP 3040 (timelines by name), or the HTTP API on 3019 (timelines by ID).
  // Cue sets always use HTTP 3019; restarting services uses the node-management API on 3017.
  const WO_ACTS = {
    run: 'Run timeline (play)', halt: 'Halt timeline (pause)', kill: 'Kill timeline (stop + reset)',
    gototime: 'Go to time', gotocue: 'Go to control cue', setinput: 'Set variable (input) with fade',
    cueset: 'Set cue set variant', reset: 'Reset (stop all, main timeline to 0)', load: 'Load show file',
    restart: 'Restart WATCHOUT services'
  };
  const WO_TL_ACTS = ['run', 'halt', 'kill', 'gototime', 'gotocue'];
  const woQ = (s) => '"' + String(s).replace(/"/g, '') + '"';
  function woTimeMs(t) {
    const s = String(t ?? '').trim();
    if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
    const m = /^(?:(\d+):)?(\d+):(\d+)(?:[.,](\d{1,3}))?$/.exec(s);
    if (!m) return null;
    return ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number((m[4] || '0').padEnd(3, '0'));
  }
  function woLines(s) {               // WO6 protocol command lines for one step
    const tl = String(s.tl || '').trim();
    const tlArg = tl ? ' ' + woQ(tl) : '';
    switch (s.act) {
      case 'run': return ['run' + tlArg];
      case 'halt': return ['halt' + tlArg];
      case 'kill': return ['kill ' + woQ(tl || 'Main Timeline')];
      case 'gototime': {
        const t = String(s.time || '').trim();
        if (!t || woTimeMs(t) == null) throw new Error('Time must be milliseconds or HH:MM:SS.mmm');
        const out = ['gotoTime ' + (/^\d+$/.test(t) ? t : woQ(t)) + tlArg];
        if (s.state === 'play') out.push('run' + tlArg);
        return out;
      }
      case 'gotocue': {
        if (!String(s.cue || '').trim()) throw new Error('Enter the control cue name');
        const out = ['gotoControlCue ' + woQ(s.cue.trim()) + (tl ? ' false ' + woQ(tl) : '')];
        if (s.state === 'play') out.push('run' + tlArg);
        return out;
      }
      case 'setinput':
        if (!String(s.key || '').trim()) throw new Error('Enter the variable (input) name');
        return [`setInput ${woQ(s.key.trim())} ${fnum(s.value, 0)}${Number(s.fade) > 0 ? ' ' + Math.round(Number(s.fade)) : ''}`];
      case 'reset': return ['reset'];
      case 'load':
        if (!String(s.path || '').trim()) throw new Error('Enter the show file path');
        return ['load ' + woQ(s.path.trim())];
      default: return null;
    }
  }
  function woHttpPath(s) {            // HTTP API path (port 3019) for one step
    const id = String(s.tl || '').trim();
    const needId = () => { if (!/^\d+$/.test(id)) throw new Error('The HTTP API needs the timeline ID number (Producer: right-click the timeline ▸ Copy ID), or switch Devices ▸ WATCHOUT to “WO6 commands” to use names'); return id; };
    const st = s.state === 'play' ? 'play' : 'pause';
    switch (s.act) {
      case 'run': return `/v0/play/${needId()}`;
      case 'halt': return `/v0/pause/${needId()}`;
      case 'kill': return `/v0/stop/${needId()}`;
      case 'gototime': { const ms = woTimeMs(s.time); if (ms == null) throw new Error('Time must be milliseconds or HH:MM:SS.mmm'); return `/v0/jump-to-time/${needId()}?time=${ms}&state=${st}`; }
      case 'gotocue': { const c = String(s.cue || '').trim(); if (!/^\d+$/.test(c)) throw new Error('The HTTP API needs the cue ID number'); return `/v0/jump-to-cue/${needId()}/${c}?state=${st}`; }
      case 'setinput': {
        if (!String(s.key || '').trim()) throw new Error('Enter the variable (input) name');
        return `/v0/input/${encodeURIComponent(s.key.trim())}?value=${fnum(s.value, 0)}${Number(s.fade) > 0 ? '&duration=' + Math.round(Number(s.fade)) : ''}`;
      }
      case 'reset': case 'load': throw new Error(`“${WO_ACTS[s.act]}” needs the WO6 protocol (Devices ▸ WATCHOUT ▸ Protocol)`);
      default: return null;
    }
  }
  // Each WATCHOUT step may carry its own protocol (the separate WATCHOUT 6 / WATCHOUT 7 presets do); empty = as ticked in Devices.
  const woProtoOf = (s) => (s && (s.proto === 'wo6' || s.proto === 'http') ? s.proto : S.devices.wo.proto);
  function expandWatchout(s, verify) {
    const W = S.devices.wo;
    if (s.act === 'restart') {
      const seen = new Set();
      const targets = [...liveHosts(W.directors), ...liveHosts(W.nodes)].filter((h) => !seen.has(h.ip) && seen.add(h.ip));
      if (!targets.length) throw new Error('No WATCHOUT director or node set — open Devices');
      return targets.map((h) => ({ host: hostName(h), steps: [{ type: 'http', method: 'POST', url: `http://${h.ip}:3017/v0/services/restart`, headers: '', body: '' }] }));
    }
    const dirs = liveHosts(W.directors);
    if (!dirs.length) throw new Error('No WATCHOUT director set — open Devices');
    if (s.act === 'cueset') {
      const g = String(s.group || '').trim(), v = String(s.variant || '').trim();
      if (!g) throw new Error('Enter the cue set name');
      const path = v ? `/v0/cue-group-state/by-name/${encodeURIComponent(g)}/${encodeURIComponent(v)}` : '/v0/cue-group-state/by-name';
      return dirs.map((h) => ({ host: hostName(h), steps: [{ type: 'http', method: 'POST', url: `http://${h.ip}:3019${path}`, headers: v ? '' : 'Content-Type: application/json', body: v ? '' : '{}' }] }));
    }
    if (woProtoOf(s) === 'http') {
      const path = woHttpPath(s);
      return dirs.map((h) => ({ host: hostName(h), steps: [{ type: 'http', method: 'POST', url: `http://${h.ip}:3019${path}`, headers: '', body: '' }] }));
    }
    const lines = woLines(s);
    const payload = ['authenticate 1', ...lines].join('\r\n') + '\r\n';
    return dirs.map((h) => ({ host: hostName(h), steps: [{ type: 'tcp', raw: true, wo6: true, host: h.ip, port: 3040, payload, readMs: verify ? 400 : 0, timeout: 2500 }] }));
  }

  // ---- Resolume Arena / Avenue (OSC, default port 7000). Floats are 0–1 of the parameter's range.
  // Triggers (connect / clear / next …) are sent as 1 then 0 after 50 ms, like a button press.
  const RES_ACTS = {
    clip: 'Clip · trigger (play)', clipsel: 'Clip · select', clipdir: 'Clip · play / pause / reverse', clippos: 'Clip · go to position (0 = restart)',
    clipopacity: 'Clip · opacity', clipvolume: 'Clip · volume', clipspeed: 'Clip · speed',
    column: 'Column · trigger', colsel: 'Column · select', nextcol: 'Column · next', prevcol: 'Column · previous',
    layclear: 'Layer · clear (stop)', laynext: 'Layer · next clip', layprev: 'Layer · previous clip', laybypass: 'Layer · bypass', laysolo: 'Layer · solo', laysel: 'Layer · select',
    layopacity: 'Layer · opacity', laymaster: 'Layer · master', layvolume: 'Layer · volume', layspeed: 'Layer · speed', laytrans: 'Layer · transition duration',
    grpcol: 'Group · trigger column', grpclear: 'Group · clear layers', grpbypass: 'Group · bypass', grpsolo: 'Group · solo', grpmaster: 'Group · master', grpopacity: 'Group · opacity',
    clearall: 'Composition · clear all layers (stop all)', compmaster: 'Composition · master', compopacity: 'Composition · opacity', compvolume: 'Composition · volume', compspeed: 'Composition · speed',
    deck: 'Deck · select', nextdeck: 'Deck · next', prevdeck: 'Deck · previous', tap: 'Tempo · tap', resync: 'Tempo · resync',
    custom: 'Custom OSC address'
  };
  const RES_VALUE_ACTS = ['clippos', 'clipopacity', 'clipvolume', 'clipspeed', 'layopacity', 'laymaster', 'layvolume', 'layspeed', 'laytrans', 'grpmaster', 'grpopacity', 'compmaster', 'compopacity', 'compvolume', 'compspeed'];
  const RES_FADER = Object.fromEntries(RES_VALUE_ACTS.map((k) => [k, RES_ACTS[k]]));
  function resMsgs(s) {               // -> [{ a: address, args: [{t,v}], trig: bool }]
    const L = Math.max(1, Math.round(fnum(s.layer, 1))), C = Math.max(1, Math.round(fnum(s.clip, 1))), N = Math.max(1, Math.round(fnum(s.column, 1)));
    const G = Math.max(1, Math.round(fnum(s.group, 1))), D = Math.max(1, Math.round(fnum(s.deck, 1)));
    const f = (a) => [{ a, args: [{ t: 'f', v: fnum(s.value, 0) }] }];
    const i = (a, v) => [{ a, args: [{ t: 'i', v }] }];
    const trig = (a) => [{ a, trig: true }];
    const lay = `/composition/layers/${L}`, clip = `${lay}/clips/${C}`, grp = `/composition/groups/${G}`;
    const tog = s.toggle === '0' ? 0 : 1;
    switch (s.act) {
      case 'clip': return trig(`${clip}/connect`);
      case 'clipsel': return i(`${clip}/select`, 1);
      case 'clipdir': return i(`${clip}/transport/position/behaviour/direction`, clamp(Math.round(fnum(s.dir, 2)), 0, 2));
      case 'clippos': return f(`${clip}/transport/position`);
      case 'clipopacity': return f(`${clip}/video/opacity`);
      case 'clipvolume': return f(`${clip}/audio/volume`);
      case 'clipspeed': return f(`${clip}/transport/position/behaviour/speed`);
      case 'column': return trig(`/composition/columns/${N}/connect`);
      case 'colsel': return i(`/composition/columns/${N}/select`, 1);
      case 'nextcol': return trig('/composition/connectnextcolumn');
      case 'prevcol': return trig('/composition/connectprevcolumn');
      case 'layclear': return trig(`${lay}/clear`);
      case 'laynext': return trig(`${lay}/connectnextclip`);
      case 'layprev': return trig(`${lay}/connectprevclip`);
      case 'laybypass': return i(`${lay}/bypassed`, tog);
      case 'laysolo': return i(`${lay}/solo`, tog);
      case 'laysel': return i(`${lay}/select`, 1);
      case 'layopacity': return f(`${lay}/video/opacity`);
      case 'laymaster': return f(`${lay}/master`);
      case 'layvolume': return f(`${lay}/audio/volume`);
      case 'layspeed': return f(`${lay}/speed`);
      case 'laytrans': return f(`${lay}/transition/duration`);
      case 'grpcol': return trig(`${grp}/columns/${N}/connect`);
      case 'grpclear': return trig(`${grp}/disconnectlayers`);
      case 'grpbypass': return i(`${grp}/bypassed`, tog);
      case 'grpsolo': return i(`${grp}/solo`, tog);
      case 'grpmaster': return f(`${grp}/master`);
      case 'grpopacity': return f(`${grp}/video/opacity`);
      case 'clearall': return trig('/composition/disconnectall');
      case 'compmaster': return f('/composition/master');
      case 'compopacity': return f('/composition/video/opacity');
      case 'compvolume': return f('/composition/audio/volume');
      case 'compspeed': return f('/composition/speed');
      case 'deck': return i(`/composition/decks/${D}/select`, 1);
      case 'nextdeck': return trig('/composition/selectnextdeck');
      case 'prevdeck': return trig('/composition/selectprevdeck');
      case 'tap': return trig('/composition/tempocontroller/tempotap');
      case 'resync': return trig('/composition/tempocontroller/resync');
      case 'custom':
        if (!String(s.address || '').startsWith('/')) throw new Error('OSC address must start with “/”');
        return [{ a: s.address.trim(), argStr: String(s.args || '') }];
      default: throw new Error('unknown Resolume action');
    }
  }

  // ---- Hive media players (OSC, port 8084, sent to the queen). From Hive's "OSC and Scheduler Command List".
  const HIVE_ACTS = {
    file: 'Play file from a folder', filesel: 'File select', foldersel: 'Folder select', playmode: 'Play mode (loop / play once / pause / stop)',
    intensity: 'Layer intensity', speed: 'Play speed (0.5 = 100%)', volume: 'Volume (%)', blend: 'Blend mode (how layers mix)',
    transition: 'Transition (duration + mode)', mix: 'Layer mix  L1 ↔ L2  (0 = layer 1, 1 = layer 2)', param: 'Other layer parameter',
    master: 'Master brightness (all layers)', plrow: 'Playlist · play row', plnext: 'Playlist · play next', plplay: 'Playlist · play', plpause: 'Playlist · pause',
    plseek: 'Playlist · seek (seconds)', pluse: 'Playlist · use on / off', tcuse: 'Timecode cue list · use on / off', custom: 'Custom OSC address'
  };
  const HIVE_MODES = { 2: 'Loop forward', 3: 'Loop reverse', 4: 'Play once forward', 5: 'Play once reverse', 8: 'Bounce', 7: 'Pause', 6: 'Stop', 0: 'Go to in-frame', 1: 'Go to out-frame', 20: 'Sync to timecode', 10: 'Loop forward (pause at zero intensity)', 12: 'Play once forward (pause at zero intensity)', 40: 'Loop forward (restart on intensity)', 42: 'Play once forward (restart on intensity)' };
  const HIVE_BLENDS = ['Alpha', 'Additive', 'Multiply', 'Difference', 'Screen', 'Preserve Luma', 'Rectangle Wipe', 'Triangle Wipe', 'Minimum', 'Maximum', 'Subtract', 'Darken', 'Lighten', 'Soft Lighten', 'Dark Lighten', 'Exclusion', 'Random', 'Ripple', 'Threshold', 'Sine', 'Invert Mask', 'Noise', 'Swirl', 'Gradient', 'Pixel Sort', 'Checkerboard', 'Pulse', 'Hue Shift', 'Fractal', 'Waveform', 'RGB Split', 'Glitch'];
  const HIVE_BLEND_OPTS = Object.fromEntries(HIVE_BLENDS.map((n, k) => [k, `${k} · ${n}`]));
  const HIVE_PARAMS = {   // name: [label, type]
    PositionX: ['Position X (0.5 = centre)', 'f'], PositionY: ['Position Y (0.5 = centre)', 'f'], Scale: ['Scale (0.5 = 100%)', 'f'], AspectRatio: ['Aspect ratio (0.5 = none)', 'f'],
    RotationX: ['Rotation X (0.5 = none)', 'f'], RotationY: ['Rotation Y (0.5 = none)', 'f'], RotationZ: ['Rotation Z (0.5 = none)', 'f'],
    Red: ['Red (0.5 = unchanged)', 'f'], Green: ['Green (0.5 = unchanged)', 'f'], Blue: ['Blue (0.5 = unchanged)', 'f'], Hue: ['Hue (0–1 = 0–360°)', 'f'],
    Saturation: ['Saturation (0.5 = unchanged)', 'f'], Contrast: ['Contrast (0.5 = unchanged)', 'f'], Strobe: ['Strobe', 'f'],
    FX1Opacity: ['FX1 opacity', 'f'], 'FX2/Opacity': ['FX2 opacity', 'f'], FX1Select: ['FX1 select (number)', 'i'], 'FX2/Select': ['FX2 select (number)', 'i'],
    LUT: ['LUT (number)', 'i'], FramingMode: ['Framing (0 letterbox · 1 crop · 2 stretch · 3 multi · 4 centred)', 'i'], InFrame: ['In-frame', 'i'], OutFrame: ['Out-frame', 'i']
  };
  const HIVE_PARAM_OPTS = Object.fromEntries(Object.keys(HIVE_PARAMS).map((k) => [k, HIVE_PARAMS[k][0]]));
  const HIVE_FADER = Object.assign({ intensity: 'Layer intensity', mix: 'Layer mix L1 ↔ L2', speed: 'Play speed', volume: 'Volume (%)', master: 'Master brightness' }, HIVE_PARAM_OPTS);
  function hiveMsgs(s) {
    const L = clamp(Math.round(fnum(s.layer, 1)), 1, 2), lay = `/Layer/${L}`;
    const v = fnum(s.value, 0), int = (a, x) => ({ a, args: [{ t: 'i', v: Math.round(x) }] }), flt = (a, x) => ({ a, args: [{ t: 'f', v: x }] });
    switch (s.act) {
      case 'file': {
        const out = [{ a: `/UI/Media/FileAndFolderSelectLayer${L}`, args: [{ t: 'i', v: clamp(Math.round(fnum(s.file, 0)), 0, 255) }, { t: 'i', v: clamp(Math.round(fnum(s.folder, 0)), 0, 255) }] }];
        if (s.mode !== 'keep') out.push(int(`${lay}/PlayMode`, fnum(s.mode, 2)));
        return out;
      }
      case 'filesel': return [int(`${lay}/FileSelect`, clamp(fnum(s.file, 0), 0, 255))];
      case 'foldersel': return [int(`${lay}/FolderSelect`, clamp(fnum(s.folder, 0), 0, 255))];
      case 'playmode': return [int(`${lay}/PlayMode`, fnum(s.mode === 'keep' ? 2 : s.mode, 2))];
      case 'intensity': return [flt(`${lay}/Intensity`, clamp(v, 0, 1))];
      case 'speed': return [flt(`${lay}/PlaySpeed`, clamp(v, 0, 1))];
      case 'volume': return [int(`${lay}/Volume`, clamp(v, 0, 100) / 100 * 65535)];
      case 'blend': return [int(`${lay}/BlendMode`, fnum(s.blend, 0))];
      case 'transition': return [int(`${lay}/TransitionDuration`, clamp(fnum(s.ms, 0), 0, 65535)), int(`${lay}/TransitionMode`, fnum(s.blend, 0))];
      case 'mix': return [flt('/Layer/1/Intensity', 1 - clamp(v, 0, 1)), flt('/Layer/2/Intensity', clamp(v, 0, 1))];
      case 'param': { const p = HIVE_PARAMS[s.param] ? s.param : 'PositionX'; return [HIVE_PARAMS[p][1] === 'i' ? int(`${lay}/${p}`, v) : flt(`${lay}/${p}`, v)]; }
      case 'master': return [flt('/UI/Map/MasterBrightness', clamp(v, 0, 1))];
      case 'plrow': return [int('/UI/Play/Playlist/RowIndex', Math.max(0, fnum(s.row, 0)))];
      case 'plnext': return [int('/UI/Play/Playlist/PlayNext', 1)];
      case 'plplay': return [int('/UI/Play/Playlist/PlayMode', 1)];
      case 'plpause': return [int('/UI/Play/Playlist/PlayMode', 0)];
      case 'plseek': return [flt('/UI/Play/Playlist/Seek', Math.max(0, v))];
      case 'pluse': return [int('/UI/Play/Playlist/UsePlaylist', s.toggle === '0' ? 0 : 1)];
      case 'tcuse': return [int('/UI/Play/ExternalClock/UseLayer1', s.toggle === '0' ? 0 : 1)];
      case 'custom':
        if (!String(s.address || '').startsWith('/')) throw new Error('OSC address must start with “/”');
        return [{ a: s.address.trim(), argStr: String(s.args || '') }];
      default: throw new Error('unknown Hive action');
    }
  }

  // ---- vMix (TCP API on port 8099: always on in vMix, nothing to switch on). One line per command, e.g.
  // "FUNCTION Fade Input=2&Duration=1000"; vMix answers "FUNCTION OK …" or "FUNCTION ER <reason>".
  // Function names from vMix's Shortcut Function Reference and the Bitfocus Companion vMix module.
  const VMIX_ACTS = {
    cut: 'Transition · Cut', fade: 'Transition · Fade', merge: 'Transition · Merge', wipe: 'Transition · Wipe', zoom: 'Transition · Zoom',
    stinger: 'Transition · Stinger', trans: 'Transition · button 1–4 (as set up in vMix)', cutdirect: 'Transition · cut straight to an input (skips Preview)', ftb: 'Fade to black (each press flips it)',
    preview: 'Input · put in Preview', pvwnext: 'Input · next input in Preview', pvwprev: 'Input · previous input in Preview', active: 'Input · put on Output (no transition)', quickplay: 'Input · Quick Play (transition to it)',
    ovin: 'Overlay · in (show)', ovout: 'Overlay · out (hide)', ovtoggle: 'Overlay · in / out (each press flips it)', ovoff: 'Overlay · off at once (no transition)', ovalloff: 'Overlay · all off',
    play: 'Playback · play', pause: 'Playback · pause', playpause: 'Playback · play / pause (each press flips it)', restart: 'Playback · restart (back to the start)',
    nextitem: 'Playback · next item (list / photos)', previtem: 'Playback · previous item', selectindex: 'Playback · go to item number (list / photos)',
    recstart: 'Recording · start', recstop: 'Recording · stop', strstart: 'Streaming · start', strstop: 'Streaming · stop',
    extstart: 'External output · start', extstop: 'External output · stop', mcstart: 'MultiCorder · start', mcstop: 'MultiCorder · stop', plstart: 'Playlist · start', plstop: 'Playlist · stop',
    volume: 'Audio · input volume (0–100)', volfade: 'Audio · fade input volume', audioon: 'Audio · input on (unmute)', audiooff: 'Audio · input off (mute)',
    mastervol: 'Audio · master volume (0–100)', masteron: 'Audio · master on (unmute)', masteroff: 'Audio · master off (mute)',
    tbar: 'T-bar position (0–255)', settext: 'Title · set text', cdstart: 'Title · countdown start', cdstop: 'Title · countdown stop', cdset: 'Title · countdown set time',
    scriptstart: 'Script · start', scriptstop: 'Script · stop', scriptstopall: 'Script · stop all', snapshot: 'Snapshot (saves a picture of the output)', custom: 'Custom function'
  };
  const VMIX_INPUT_ACTS = ['cut', 'fade', 'merge', 'wipe', 'zoom', 'stinger', 'cutdirect', 'preview', 'active', 'quickplay', 'ovin', 'ovtoggle', 'play', 'pause', 'playpause', 'restart', 'nextitem', 'previtem', 'selectindex', 'volume', 'volfade', 'audioon', 'audiooff', 'settext', 'cdstart', 'cdstop', 'cdset'];
  const VMIX_VALUE_ACTS = ['volume', 'volfade', 'mastervol', 'tbar'];
  const VMIX_SIMPLE = { ftb: 'FadeToBlack', pvwnext: 'PreviewInputNext', pvwprev: 'PreviewInputPrevious', ovalloff: 'OverlayInputAllOff',
    recstart: 'StartRecording', recstop: 'StopRecording', extstart: 'StartExternal', extstop: 'StopExternal', mcstart: 'StartMultiCorder', mcstop: 'StopMultiCorder',
    plstart: 'StartPlayList', plstop: 'StopPlayList', masteron: 'MasterAudioON', masteroff: 'MasterAudioOFF', scriptstopall: 'ScriptStopAll', snapshot: 'Snapshot' };
  const VMIX_WITH_INPUT = { cutdirect: 'CutDirect', preview: 'PreviewInput', active: 'ActiveInput', quickplay: 'QuickPlay', play: 'Play', pause: 'Pause', playpause: 'PlayPause', restart: 'Restart',
    nextitem: 'NextItem', previtem: 'PreviousItem', audioon: 'AudioOn', audiooff: 'AudioOff', cdstart: 'StartCountdown', cdstop: 'StopCountdown' };
  function vmixLine(s) {
    const q = [], add = (k, v) => { if (v !== '' && v != null) q.push(`${k}=${encodeURIComponent(String(v))}`); };
    const inp = String(s.input ?? '').trim(), val = String(s.value ?? '').trim(), ms = Math.max(0, Math.round(fnum(s.ms, 0)));
    const needIn = () => { if (!inp) throw new Error('Enter the vMix input (its number, name or key)'); add('Input', inp); };
    const needVal = (what) => { if (val === '') throw new Error(`Enter the ${what}`); return val; };
    const lvl = (max) => clamp(fnum(val, 0), 0, max);
    const ov = clamp(Math.round(fnum(s.ovl, 1)), 1, 8);
    let fn;
    if (VMIX_SIMPLE[s.act]) fn = VMIX_SIMPLE[s.act];
    else if (VMIX_WITH_INPUT[s.act]) { fn = VMIX_WITH_INPUT[s.act]; needIn(); }
    else switch (s.act) {
      case 'cut': case 'fade': case 'merge': case 'wipe': case 'zoom':
        fn = s.act[0].toUpperCase() + s.act.slice(1); add('Input', inp); if (s.act !== 'cut' && ms) add('Duration', ms); break;
      case 'stinger': fn = `Stinger${clamp(Math.round(fnum(s.num, 1)), 1, 8)}`; add('Input', inp); break;
      case 'trans': fn = `Transition${clamp(Math.round(fnum(s.num, 1)), 1, 4)}`; break;
      case 'ovin': fn = `OverlayInput${ov}In`; needIn(); break;
      case 'ovtoggle': fn = `OverlayInput${ov}`; needIn(); break;
      case 'ovout': fn = `OverlayInput${ov}Out`; break;
      case 'ovoff': fn = `OverlayInput${ov}Off`; break;
      case 'selectindex': fn = 'SelectIndex'; needIn(); add('Value', Math.max(1, Math.round(fnum(needVal('item number'), 1)))); break;
      case 'strstart': case 'strstop': fn = s.act === 'strstart' ? 'StartStreaming' : 'StopStreaming'; add('Value', val); break;
      case 'volume': fn = 'SetVolume'; needIn(); add('Value', lvl(100)); break;
      case 'volfade': fn = 'SetVolumeFade'; needIn(); add('Value', `${lvl(100)},${ms || 1000}`); break;
      case 'mastervol': fn = 'SetMasterVolume'; add('Value', lvl(100)); break;
      case 'tbar': fn = 'SetFader'; add('Value', Math.round(lvl(255))); break;
      case 'settext': fn = 'SetText'; needIn(); if (String(s.name || '').trim()) add('SelectedName', String(s.name).trim()); q.push('Value=' + encodeURIComponent(val)); break;
      case 'cdset': fn = 'SetCountdown'; needIn(); add('Value', needVal('countdown time (HH:MM:SS)')); break;
      case 'scriptstart': case 'scriptstop': fn = s.act === 'scriptstart' ? 'ScriptStart' : 'ScriptStop'; add('Value', needVal('script name')); break;
      case 'custom': {
        fn = String(s.fn || '').trim();
        if (!/^[A-Za-z][A-Za-z0-9]*$/.test(fn)) throw new Error('Enter a vMix function name, e.g. SetPanX');
        const prm = String(s.params || '').trim().replace(/^\?/, '');
        return `FUNCTION ${fn}${prm ? ' ' + prm : ''}`;
      }
      default: throw new Error('unknown vMix action');
    }
    return `FUNCTION ${fn}${q.length ? ' ' + q.join('&') : ''}`;
  }

  // ---- Millumin (OSC, default input port 5000: Millumin ▸ Interactions ▸ Manage devices ▸ OSC).
  // Addresses from Anomes' official "OSC documentation" (millumin-dev-kit wiki, Millumin 4 and 5).
  const MIL_ACTS = {
    col: 'Column · launch', coltoggle: 'Column · launch or stop (each press flips it)', colstop: 'Column · stop', colnext: 'Column · launch next', colprev: 'Column · launch previous',
    play: 'Timeline / dashboard · play', pause: 'Timeline / dashboard · pause', playpause: 'Timeline / dashboard · play / pause (each press flips it)',
    gototime: 'Timeline / dashboard · go to time', segment: 'Timeline · go to segment',
    mstart: 'Layer · start media', mpause: 'Layer · pause media', mstartpause: 'Layer · start / pause media (each press flips it)', mstop: 'Layer · stop media',
    mtime: 'Layer · media go to time', mspeed: 'Layer · media speed (1 = 100 %)', opacity: 'Layer · opacity (0–1)', laysel: 'Layer · select',
    mvideo: 'Master · video (0–1)', maudio: 'Master · audio (0–1)', mdmx: 'Master · DMX (0–1)', board: 'Board · select',
    fson: 'Output · enter full screen', fsoff: 'Output · exit full screen', tcon: 'Output · show test card', tcoff: 'Output · hide test card',
    wson: 'Workspace · enable', wsoff: 'Workspace · disable', open: 'Project · open', save: 'Project · save', custom: 'Custom OSC address'
  };
  const MIL_VALUE_ACTS = ['opacity', 'mspeed', 'mvideo', 'maudio', 'mdmx'];
  const VMIX_FADER = { mastervol: 'Master volume (0–100)', volume: 'Input volume (0–100)', tbar: 'T-bar (0 = A, 255 = B)' };
  // Fader / knob presets (Edgar 2026-12-18): pick one and it fills "Sends to" with a value target that works while moving
  const FADER_PRESETS = [
    ['WATCHOUT', [['Input variable (type its name below)', { target: 'wo' }]]],
    ['Resolume', [['Composition master', { target: 'res', resAct: 'compmaster' }], ['Composition opacity', { target: 'res', resAct: 'compopacity' }], ['Composition volume', { target: 'res', resAct: 'compvolume' }], ['Composition speed', { target: 'res', resAct: 'compspeed' }],
      ['Layer 1 opacity', { target: 'res', resAct: 'layopacity', resLayer: 1 }], ['Layer 1 master', { target: 'res', resAct: 'laymaster', resLayer: 1 }], ['Layer 1 volume', { target: 'res', resAct: 'layvolume', resLayer: 1 }], ['Group 1 master', { target: 'res', resAct: 'grpmaster', resGroup: 1 }]]],
    ['Hive', [['Master brightness', { target: 'hive', hiveAct: 'master' }], ['Layer 1 intensity', { target: 'hive', hiveAct: 'intensity', hiveLayer: 1 }], ['Layer 2 intensity', { target: 'hive', hiveAct: 'intensity', hiveLayer: 2 }], ['Mix layer 1 ↔ layer 2', { target: 'hive', hiveAct: 'mix' }], ['Volume', { target: 'hive', hiveAct: 'volume', hiveLayer: 1 }], ['Play speed', { target: 'hive', hiveAct: 'speed', hiveLayer: 1 }]]],
    ['vMix', [['Master volume', { target: 'vmix', vmixAct: 'mastervol' }], ['Input 1 volume', { target: 'vmix', vmixAct: 'volume', vmixInput: '1' }], ['T-bar', { target: 'vmix', vmixAct: 'tbar' }]]],
    ['StageWall', [['Production volume', { target: 'stw', stwAct: 'volume' }], ['Display 1 volume', { target: 'stw', stwAct: 'dvolume', stwDisplay: '1' }], ['Display 2 volume', { target: 'stw', stwAct: 'dvolume', stwDisplay: '2' }]]],
    ['Millumin', [['Master video', { target: 'mil', milAct: 'mvideo' }], ['Master audio', { target: 'mil', milAct: 'maudio' }], ['Master DMX', { target: 'mil', milAct: 'mdmx' }], ['Layer opacity (selected layer)', { target: 'mil', milAct: 'opacity', milLayer: '' }], ['Layer media speed (selected layer)', { target: 'mil', milAct: 'mspeed', milLayer: '' }]]],
    // lighting consoles: only the level commands Devices ▸ Lighting consoles already sends (LX_FADER), page / number are a starting point
    ['grandMA2', [['Executor 1.1 fader', { target: 'lx', lxModel: 'ma2', lxAct: 'fader', lxPage: 1, lxNum: 1 }], ['Grand master', { target: 'lx', lxModel: 'ma2', lxAct: 'gm' }]]],
    ['grandMA3', [['Executor 1.201 fader', { target: 'lx', lxModel: 'ma3', lxAct: 'fader', lxPage: 1, lxNum: 201 }], ['Grand master', { target: 'lx', lxModel: 'ma3', lxAct: 'gm' }]]],
    ['ChamSys', [['Playback 1 fader', { target: 'lx', lxModel: 'mq', lxAct: 'fader', lxNum: 1 }], ['Execute item 1.1 level', { target: 'lx', lxModel: 'mq', lxAct: 'exec', lxPage: 1, lxNum: 1 }]]],
    ['Avolites', [['Playback 1 level', { target: 'lx', lxModel: 'titan', lxAct: 'fader', lxNum: 1 }], ['Grand master', { target: 'lx', lxModel: 'titan', lxAct: 'gm' }]]],
    ['Obsidian', [['Cue list 1 fader', { target: 'lx', lxModel: 'onyx', lxAct: 'fader', lxNum: 1 }]]]
  ];
  const faderPresetHas = (g) => { const D = S.devices, lx = { grandMA2: 'ma2', grandMA3: 'ma3', ChamSys: 'mq', Avolites: 'titan', Obsidian: 'onyx' }[g]; return (lx ? D.lx.filter((d) => d.model === lx) : { WATCHOUT: D.wo.directors, Resolume: D.res.pcs, Hive: D.hive.queens, vMix: D.vmix.pcs, Millumin: D.mil.pcs, StageWall: D.stw.pcs }[g] || []).length > 0; };      // only offer presets for gear that is in Devices (Edgar 2026-12-18)
  const MIL_FADER = { opacity: 'Layer opacity (0–1)', mvideo: 'Master video (0–1)', maudio: 'Master audio (0–1)', mdmx: 'Master DMX (0–1)', mspeed: 'Layer media speed (1 = 100 %)' };
  // Companion actions a fader / knob can drive: one number setting with a minimum and maximum (the rest keep their defaults).
  // Found automatically from what the module says about its actions, so they are not hand-checked.
  function compFaderActs(connId) {
    const st = COMP.st[connId]; if (!st || !Array.isArray(st.actions)) return [];
    return st.actions.map((a) => {
      const opts = Array.isArray(a.options) ? a.options : [], num = opts.find((o) => o && o.type === 'number' && Number.isFinite(Number(o.min)) && Number.isFinite(Number(o.max)) && Number(o.max) > Number(o.min));
      if (!num || opts.some((o) => o !== num && o && o.type !== 'static-text' && o.default === undefined)) return null;
      return { id: a.id, name: a.name, opt: num.id, min: Number(num.min), max: Number(num.max), label: num.label || num.id };
    }).filter(Boolean);
  }
  const compFaderAct = (it) => compFaderActs(it.compConn).find((a) => a.id === it.compAct) || null;
  const faderRange = (it) => (it.target === 'lx' ? [0, 100] : it.target === 'comp' ? ((a) => (a ? [a.min, a.max] : null))(compFaderAct(it)) : it.target === 'hive' && it.hiveAct === 'volume' ? [0, 100] : it.target === 'vmix' ? (it.vmixAct === 'tbar' ? [0, 255] : [0, 100]) : it.target === 'mil' && it.milAct === 'mspeed' ? [0, 2] : it.target === 'osc' ? null : [0, 1]);
  const faderAutoLabel = (it) => (it.target === 'lx' ? `${(LX_MODELS[it.lxModel] || LX_MODELS.ma3).short} ${((LX_FADER[(LX_MODELS[it.lxModel] || LX_MODELS.ma3).fam] || {})[it.lxAct] || '').replace(/ \(.*$/, '').toLowerCase()}` : it.target === 'wo' ? 'WATCHOUT variable' : it.target === 'res' ? RES_FADER[it.resAct].replace(/^.* · /, 'Resolume ') : it.target === 'hive' ? 'Hive ' + HIVE_FADER[it.hiveAct].replace(/ \(.*$/, '').toLowerCase()
    : it.target === 'comp' ? ((a) => (a ? a.name : ''))(compFaderAct(it)) : it.target === 'vmix' ? 'vMix ' + VMIX_FADER[it.vmixAct].replace(/ \(.*$/, '').toLowerCase().replace('t-bar', 'T-bar') : it.target === 'mil' ? 'Millumin ' + MIL_FADER[it.milAct].replace(/ \(.*$/, '').toLowerCase() : it.target === 'stw' ? (it.stwAct === 'dvolume' ? `StageWall display ${String(it.stwDisplay || '').trim() || '?'} volume` : 'StageWall volume') : '');      // the name a fader gets from what it drives
  const MIL_LAYER_ACTS = ['mstart', 'mpause', 'mstartpause', 'mstop', 'mtime', 'mspeed', 'opacity', 'laysel'];
  const MIL_SIMPLE = { colstop: '/action/stopColumn', colnext: '/action/launchNextColumn', colprev: '/action/launchPreviousColumn', play: '/action/play', pause: '/action/pause', playpause: '/action/playOrPause',
    fson: '/action/enterFullscreen', fsoff: '/action/exitFullscreen', tcon: '/action/displayTestCard', tcoff: '/action/hideTestCard', wson: '/action/enableWorkspace', wsoff: '/action/disableWorkspace', save: '/action/saveProject' };
  function milMsgs(s) {
    const ion = (x) => { const t = String(x ?? '').trim(); return !t ? [] : /^\d+$/.test(t) ? [{ t: 'i', v: Number(t) }] : [{ t: 's', v: t }]; };      // a number = index, else a name
    const need = (x, what) => { const a = ion(x); if (!a.length) throw new Error(`Enter the ${what} (number or name)`); return a; };
    const tm = () => { const t = String(s.time ?? '').trim(); if (!t) throw new Error('Enter the time'); return Number.isFinite(Number(t)) ? [{ t: 'f', v: Number(t) }] : [{ t: 's', v: t }]; };
    const lname = String(s.layer ?? '').trim(), lay = lname ? `/layer:${lname}` : '/selectedLayer';
    const v = fnum(s.value, 0), m = (a, args) => ({ a, args: args || [] }), f = (a, x) => m(a, [{ t: 'f', v: x }]);
    if (MIL_SIMPLE[s.act]) return [m(MIL_SIMPLE[s.act])];
    switch (s.act) {
      case 'col': return [m('/action/launchColumn', need(s.target, 'column'))];
      case 'coltoggle': return [m('/action/launchOrStopColumn', need(s.target, 'column'))];
      case 'gototime': return [m('/action/goToTime', tm())];
      case 'segment': { const n = String(s.target ?? '').trim(); if (!n) throw new Error('Enter the segment name'); return [m('/action/goToTimelineSegment', [{ t: 's', v: n }])]; }
      case 'mstart': return [m(`${lay}/startMedia`, ion(s.target))];
      case 'mpause': return [m(`${lay}/pauseMedia`)];
      case 'mstartpause': return [m(`${lay}/startOrPauseMedia`)];
      case 'mstop': return [m(`${lay}/stopMedia`)];
      case 'mtime': return [m(`${lay}/media/time`, tm())];
      case 'mspeed': return [f(`${lay}/media/speed`, Math.max(0, v))];
      case 'opacity': return [f(`${lay}/opacity`, clamp(v, 0, 1))];
      case 'laysel': if (!lname) throw new Error('Enter the layer name'); return [m('/action/selectLayer', [{ t: 's', v: lname }])];
      case 'mvideo': return [f('/masterVideo', clamp(v, 0, 1))];
      case 'maudio': return [f('/masterAudio', clamp(v, 0, 1))];
      case 'mdmx': return [f('/masterDMX', clamp(v, 0, 1))];
      case 'board': return [m('/action/selectBoard', need(s.target, 'board'))];
      case 'open': { const pth = String(s.path ?? '').trim(); if (!pth) throw new Error('Enter the project file path'); return [m('/action/openProject', [{ t: 's', v: pth }])]; }
      case 'custom':
        if (!String(s.address || '').startsWith('/')) throw new Error('OSC address must start with “/”');
        return [{ a: s.address.trim(), argStr: String(s.args || '') }];
      default: throw new Error('unknown Millumin action');
    }
  }

  // ---- StageWall Production (OSC UDP 47816 / HTTP 47815 on the Production computer; its README "Show control (OSC, HTTP, MIDI)").
  // Addresses: /stagewall/go 3 (or "Intro"), next, prev, play, pause, toggle, volume 0-1, display/<n>/volume 0-1. Buttons send no argument.
  const STW_ACTS = { go: 'Scenario · go (by number or name)', next: 'Scenario · next', prev: 'Scenario · previous', play: 'Play', pause: 'Pause', toggle: 'Play / pause (each press flips it)',
    volume: 'Production volume (0–1)', dvolume: 'Display computer volume (0–1)', custom: 'Custom OSC address' };
  const STW_VALUE_ACTS = ['volume', 'dvolume'];
  const STW_FADER = { volume: 'Production volume (0–1)', dvolume: 'Display computer volume (0–1)' };
  function stwMsgs(s) {
    const v = clamp(fnum(s.value, 0), 0, 1), m = (a, args) => ({ a, args: args || [] });
    switch (s.act) {
      case 'go': { const t = String(s.target ?? '').trim(); if (!t) throw new Error('Enter the scenario (number or name)'); return [m('/stagewall/go', [/^\d+$/.test(t) ? { t: 'i', v: Number(t) } : { t: 's', v: t }])]; }
      case 'next': case 'prev': case 'play': case 'pause': case 'toggle': return [m('/stagewall/' + s.act)];
      case 'volume': return [m('/stagewall/volume', [{ t: 'f', v }])];
      case 'dvolume': { const n = Math.round(fnum(s.display, 0)); if (!(n >= 1)) throw new Error('Enter the display number (1 = Display 1)'); return [m(`/stagewall/display/${n}/volume`, [{ t: 'f', v }])]; }
      case 'custom':
        if (!String(s.address || '').startsWith('/')) throw new Error('OSC address must start with “/”');
        return [{ a: s.address.trim(), argStr: String(s.args || '') }];
      default: throw new Error('unknown StageWall action');
    }
  }

  // ---- Kommander media server (WebSocket, default port 1702). Messages from the Bitfocus Companion module "kommander-t3":
  // JSON {"KommanderMsg":"KommanderMsg_<Name>","params":{…}} after a login (done by kommander.js). Not tried on a real Kommander.
  const KOM_ACTS = {
    plan: 'Plan · call plan number', plannext: 'Plan · next', planprev: 'Plan · previous', planname: 'Plan · call by group and plan name',
    group: 'Plan group · go to group number', groupnext: 'Plan group · next', groupprev: 'Plan group · previous',
    play: 'Playback · play', pause: 'Playback · pause', stop: 'Playback · stop',
    timeline: 'Timeline · call timeline number (toggle / play / pause / stop)',
    mute: 'Sound · mute / unmute (each press flips it)', volup: 'Sound · volume up', voldown: 'Sound · volume down', volset: 'Sound · set volume (0–100)',
    pageup: 'Page · page up', pagedown: 'Page · page down',
    blackscreen: 'Screen · on / off (black screen, each press flips it)', brightup: 'Screen · brightness up', brightdown: 'Screen · brightness down', brightset: 'Screen · set brightness (−100…100)',
    contrastup: 'Screen · contrast up', contrastdown: 'Screen · contrast down', contrastset: 'Screen · set contrast (−100…100)',
    outon: 'Output · all outputs on', outoff: 'Output · all outputs off', master: 'Master / backup · switch role', lock: 'Lock · lock / unlock (each press flips it)', custom: 'Custom message'
  };
  const KOM_STATUS = { 1: 'toggle', 2: 'play', 3: 'pause', 4: 'stop' };
  function komMsg(s) {
    const N = (x, what, lo, hi) => { const n = Math.round(Number(String(x ?? '').trim())); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${what} must be ${lo}–${hi}`); return n; };
    const M = (name, params) => ({ KommanderMsg: 'KommanderMsg_' + name, ...(params ? { params } : {}) });
    switch (s.act) {
      case 'plan': return M('IndexInvokePrePlan', { index: N(s.num, 'Plan number', 1, 32) - 1, onlySetReal: true });
      case 'plannext': return M('PrePlanNextOrPre', { next: true });
      case 'planprev': return M('PrePlanNextOrPre', { next: false });
      case 'planname': { const g = String(s.group ?? '').trim(), p = String(s.plan ?? '').trim(); if (!g || !p) throw new Error('Enter the group name and the plan name'); return M('ChangePlanGroupCallByName', { select: `${g}@@${p}` }); }
      case 'group': return M('SwitchPlanPreGroup', { index: N(s.num, 'Group number', 1, 32) - 1 });
      case 'groupnext': return M('SwitchPlanPreGroup', { type: 'next' });
      case 'groupprev': return M('SwitchPlanPreGroup', { type: 'pre' });
      case 'play': return M('Play', { onlySetReal: true });
      case 'pause': return M('Pause', { onlySetReal: true });
      case 'stop': return M('Stop', { onlySetReal: true });
      case 'timeline': return M('CallTimeline', { index: N(s.num, 'Timeline number', 1, 32), status: KOM_STATUS[s.status] ? Number(s.status) : 1 });
      case 'mute': return M('Mute');
      case 'volup': return M('Volume', { volume: -1 });
      case 'voldown': return M('Volume', { volume: -2 });
      case 'volset': return M('Volume', { volume: N(s.value, 'Volume', 0, 100) });
      case 'pageup': return M('PrevPage', { isGlobalTurnPage: true, onlySetReal: true });
      case 'pagedown': return M('NextPage', { isGlobalTurnPage: true, onlySetReal: true });
      case 'blackscreen': return M('UpdateBlackScreen');
      case 'brightup': return M('SetScreenLight', { light: -101 });
      case 'brightdown': return M('SetScreenLight', { light: -102 });
      case 'brightset': return M('SetScreenLight', { light: N(s.value, 'Brightness', -100, 100) });
      case 'contrastup': return M('SetScreenContrast', { contrast: -101 });
      case 'contrastdown': return M('SetScreenContrast', { contrast: -102 });
      case 'contrastset': return M('SetScreenContrast', { contrast: N(s.value, 'Contrast', -100, 100) });
      case 'outon': return M('EnableAllMonitor', { bOpen: true });
      case 'outoff': return M('EnableAllMonitor', { bOpen: false });
      case 'master': return M('RoleChange', { Switch: true });
      case 'lock': return M('SetKommanderLock');
      case 'custom': {
        const n = String(s.name ?? '').trim().replace(/^KommanderMsg_/, ''); if (!/^[A-Za-z0-9_]+$/.test(n)) throw new Error('Enter the message name, e.g. Mute');
        let p; const txt = String(s.params ?? '').trim(); if (txt) { try { p = JSON.parse(txt); } catch (_) { throw new Error('Parameters must be JSON, e.g. {"volume":50}'); } }
        return M(n, p);
      }
      default: throw new Error('unknown Kommander action');
    }
  }

  // ---- Companion modules (companion.js in the main process runs each module as its own program). A connection = a module + its settings.
  // Its actions become a step type ("Companion action") and its presets appear in Insert preset. Module API 1.x and 2.x (2.x through companion2-host.mjs).
  const COMP = { st: {}, pushT: 0, sig: {} };      // st[connId] = { state, status:{status,message}, fields, actions, presets } as last reported by the module
  const compConn = (id) => S.devices.comp.conns.find((c) => c.id === id);
  const compModOf = (c) => S.devices.comp.mods.find((m) => m.id === c.mod);
  function compSyncNow() {
    if (!window.native || !window.native.compSync) return Promise.resolve();
    const D = S.devices.comp, list = D.conns.map((c) => { const m = compModOf(c); return m ? { id: c.id, label: c.label, on: c.on, mod: { dir: m.dir }, config: c.config, secrets: c.secrets, upIdx: c.upIdx } : null; }).filter(Boolean);
    return window.native.compSync(list).then((snap) => {
      for (const id of Object.keys(COMP.st)) if (!snap[id] && !D.conns.some((c) => c.id === id && c.on)) delete COMP.st[id];
      for (const [id, v] of Object.entries(snap || {})) COMP.st[id] = { state: v.state, status: v.status, fields: v.fields, actions: v.actions, presets: v.presets };
      compPaint(true);
    }).catch(() => {});
  }
  function compForget(id, resetIdx) { delete COMP.st[id]; delete COMP.sig[id]; if (resetIdx) { const c = compConn(id); if (c) delete c.upIdx; } }
  function compPush() { clearTimeout(COMP.pushT); COMP.pushT = setTimeout(compSyncNow, 500); }
  function compOnEvent(ev) {
    const c = compConn(ev.id); if (!c) return;
    const st = COMP.st[ev.id] || (COMP.st[ev.id] = { state: 'stopped', status: {}, fields: [], actions: [], presets: [] });
    if (ev.kind === 'state') { st.state = ev.state; st.status = ev.status || {}; compPaintStatus(c); return; }
    if (ev.kind === 'fields') { st.fields = ev.fields || []; compPaint(false, c.id); return; }
    if (ev.kind === 'actions') { st.actions = ev.actions || []; compPaintStatus(c); refreshDeviceHints(); return; }
    if (ev.kind === 'presets') { st.presets = ev.presets || []; compPaintStatus(c); refreshDeviceHints(); return; }
    if (ev.kind === 'config') { c.config = ev.config || {}; c.secrets = ev.secrets || {}; if (typeof ev.upIdx === 'number') c.upIdx = ev.upIdx; scheduleSave(); }
  }
  function compStatusOf(c) {      // -> [css class, text]
    const st = COMP.st[c.id], m = compModOf(c);
    if (!m) return ['bad', 'module missing: add it again'];
    if (!m.supported) return ['bad', m.why || 'module not supported'];
    if (!c.on) return ['warn', 'switched off'];
    if (!st) return ['warn', 'starting…'];
    const code = st.status && st.status.status, msg = st.status && st.status.message;
    if (st.state === 'failed') return ['bad', msg || 'stopped'];
    if (st.state === 'starting') return ['warn', 'starting…'];
    if (code === 'ok') return ['ok', 'OK' + (msg ? ' · ' + msg : '')];
    if (code === 'connecting') return ['warn', 'connecting…' + (msg ? ' ' + msg : '')];
    if (code === 'disconnected' || code === 'connection_failure' || code === 'bad_config' || code === 'unknown_error') return ['bad', ({ disconnected: 'disconnected', connection_failure: 'connection failed', bad_config: 'check the settings', unknown_error: 'error' })[code] + (msg ? ' · ' + msg : '')];
    return ['warn', (code ? String(code).replace(/_/g, ' ') : 'running') + (msg ? ' · ' + msg : '')];
  }
  function compCounts(c) { const st = COMP.st[c.id]; return st && st.state === 'running' ? ` · ${st.actions.length} actions · ${st.presets.filter((p) => p.acts.length).length} presets` : ''; }      // shows at once whether the module listed anything
  function compPaintStatus(c) { const el = $(`[data-compst="${c.id}"]`); if (!el) return; const [k, t] = compStatusOf(c), full = t + compCounts(c); el.className = 'compst ' + k; el.textContent = '● ' + full; el.title = full; }
  // redraw the connection settings forms only when a module's list of fields changed and nobody is typing in one
  function compPaint(all, only) {
    S.devices.comp.conns.forEach((c) => {
      if (only && c.id !== only) return;
      compPaintStatus(c);
      const box = $(`[data-ccfg="${c.id}"]`); if (!box) return;
      const st = COMP.st[c.id], fields = st ? st.fields : [], sig = JSON.stringify(fields.map((f) => [f.id, f.type, f.label, (f.choices || []).length]));
      if (COMP.sig[c.id] === sig && !all) return;
      if (box.contains(document.activeElement) && COMP.sig[c.id] !== undefined) return;
      COMP.sig[c.id] = sig;
      box.innerHTML = fields.length ? window.SCComp.configHtml(fields, c) : `<div class="muted small">${c.on ? 'Waiting for the module to list its settings…' : 'Switch the connection on to see its settings.'}</div>`;
    });
  }
  const compActName = (c, id) => { const st = COMP.st[c.id], a = st && st.actions.find((x) => x.id === id); return a ? a.name : id; };
  function compStepErr(s) {
    const c = compConn(s.conn);
    if (!c) throw new Error('Choose a Companion connection — add one in Devices ▸ Companion modules');
    if (!c.on) throw new Error(`${c.label || 'That connection'} is switched off in Devices`);
    if (!s.act) throw new Error('Choose an action');
    return c;
  }
  // module presets as an "Insert preset" group per connection (press / "down" actions only)
  function compPresetGroups() {
    return S.devices.comp.conns.filter((c) => c.on && COMP.st[c.id] && COMP.st[c.id].presets.length).map((c) => ({
      group: `Companion · ${c.label || 'Connection'}`, note: 'Presets the module offers. Only what happens when the button is pressed is used (not release, feedback or button looks).',
      items: COMP.st[c.id].presets.filter((p) => p.acts.length).map((p) => ({ name: p.name, sec: p.category, steps: window.SCComp.presetSteps(p, c.id) }))
    }));
  }
  const allPresetGroups = () => BUILTIN_PRESETS.concat(compPresetGroups());

  const oscArgStr = (args) => (args || []).map((x) => (x.t === 's' ? `"${String(x.v).replace(/"/g, "'")}"` : `${x.t}:${x.v}`)).join(' ');      // text in quotes so names with spaces stay one argument
  // Resolume has no fade over OSC, so Show Captain sends the in-between values itself (about 25 a second).
  // Start = the "from" box, else the last value Show Captain sent to that address; with neither it just jumps. The next step waits until the fade ends.
  const RES_LAST = {};
  function resFade(s, msgs, valueActs) {
    const ms = Math.min(600000, Math.max(0, Math.round(fnum(s.fade, 0)))), out = [];
    for (const m of msgs) {
      const isVal = (valueActs || RES_VALUE_ACTS).includes(s.act) && m.args && m.args.length === 1 && m.args[0].t === 'f';
      if (!isVal) { out.push(m); continue; }
      const to = Number(m.args[0].v), fromTxt = String(s.from == null ? '' : s.from).trim();
      const from = fromTxt !== '' && Number.isFinite(Number(fromTxt)) ? Number(fromTxt) : RES_LAST[m.a];
      RES_LAST[m.a] = to;
      if (!ms || from === undefined || from === to) { out.push(m); continue; }
      const n = Math.max(2, Math.min(600, Math.round(ms / 40))), dt = ms / n;
      for (let k = 1; k <= n; k++) { out.push({ a: m.a, args: [{ t: 'f', v: Math.round((from + (to - from) * k / n) * 1e5) / 1e5 }] }); if (k < n) out.push({ wait: dt }); }
    }
    return out;
  }
  function oscLanes(hosts, port, msgs) {
    return hosts.map((h) => {
      const steps = [];
      for (const m of msgs) {
        if (m.wait) { steps.push({ type: 'wait', ms: Math.round(m.wait) }); continue; }
        if (m.trig) { steps.push({ type: 'osc', host: h.ip, port, address: m.a, args: 'i:1' }, { type: 'wait', ms: 50 }, { type: 'osc', host: h.ip, port, address: m.a, args: 'i:0' }); }
        else steps.push({ type: 'osc', host: h.ip, port, address: m.a, args: m.argStr !== undefined ? m.argStr : oscArgStr(m.args) });
      }
      return { host: hostName(h), steps };
    });
  }
  function resHosts() { const h = liveHosts(S.devices.res.pcs); if (!h.length) throw new Error('No Resolume PC set — open Devices'); return h; }
  function vmixHosts() { const h = liveHosts(S.devices.vmix.pcs); if (!h.length) throw new Error('No vMix PC set — open Devices'); return h; }
  function komHosts() { const h = liveHosts(S.devices.kom.pcs); if (!h.length) throw new Error('No Kommander computer set — open Devices'); return h; }
  function stwHosts() { const h = liveHosts(S.devices.stw.pcs); if (!h.length) throw new Error('No StageWall Production computer set — open Devices'); return h; }
  function milHosts() { const h = liveHosts(S.devices.mil.pcs); if (!h.length) throw new Error('No Millumin computer set — open Devices'); return h; }
  function hiveHosts(dev) {          // dev: '*' / empty = every ticked queen, or one queen's id
    const Q = S.devices.hive.queens;
    if (dev && dev !== '*') {
      const q = Q.find((x) => x.id === dev);
      if (!q) throw new Error('That Hive queen is no longer in Devices — pick another');
      if (!ipOk(q.ip)) throw new Error(`${q.name || 'That queen'} has no IP — open Devices`);
      if (!q.on) throw new Error(`${q.name || 'That queen'} is switched off in Devices`);
      return [q];
    }
    const h = liveHosts(Q); if (!h.length) throw new Error('No Hive queen set — open Devices'); return h;
  }
  const hiveDevOpts = () => Object.assign({ '*': `All Hive queens (${liveHosts(S.devices.hive.queens).length})` }, Object.fromEntries(S.devices.hive.queens.map((q) => [q.id, q.name || q.ip || 'Queen'])));
  function pjTargets(s) {
    if (!s.dev) return null;
    const all = S.devices.pj;
    const list = s.dev === '*' ? liveHosts(all) : all.filter((p) => p.id === s.dev && ipOk(p.ip));
    if (!list.length) throw new Error(s.dev === '*' ? 'No PJLink devices set — open Devices' : 'That PJLink device was removed or has no IP — open Devices');
    return list;
  }
  // ---- Video switchers (from the makers' public protocol docs; none tried on real hardware yet)
  //  Analog Way LivePremier / Zenith: AWJ protocol, JSON + 0x04 on TCP 10606 (AWJ Programmer's Guide v2.4)
  //  Barco Event Master: JSON-RPC 2.0, HTTP POST to port 9999 (Barco JSON-RPC for Event Master)
  //  PixelHue P10 / P20 / P80 / Q8: Unico HTTP API with a token (handled in commands.js)
  //  IDK MSD digital switchers / FDX-S matrix: "@XXX,a,b" + CR LF on TCP 1100 (IDK command guides)
  //  NovaStar H series: JSON list [{"cmd":"W0605","deviceId":0,…}] over UDP 6000 (NovaStar's own Companion module, companion-module-novastar-splicer)
  //  NovaStar COEX MX series: HTTP JSON API on port 8001, firmware 1.5+ (NovaStar's @novastar-dev/coex library); runs in commands.js
  //  NovaStar NovaPro UHD Jr / VX / J6: binary 55 AA frames on TCP 5200 (companion-module-novastar-controller)
  //  Lightware MX2 matrix: LW3 text commands + CR LF on TCP 6107, e.g. CALL /MEDIA/XP/VIDEO:switch(I1:O1) (MX2 user manual, LW3 chapter)
  //  WyreStorm MX-0404-SCL 4x4 seamless matrix: text commands + LF on Telnet TCP 23, e.g. SET SW in1 out1 (WyreStorm "MX-0404-SCL API" v1.0, Nov 2023)
  const SW_MODELS = {
    lp: { name: 'Analog Way LivePremier (Aquilon)', short: 'LivePremier', fam: 'awj', port: 10606, via: 'AWJ · TCP' },
    zenith: { name: 'Analog Way Zenith', short: 'Zenith', fam: 'awj', port: 10606, via: 'AWJ · TCP' },
    em: { name: 'Barco Event Master (E2 / S3 / E3 …)', short: 'Event Master', fam: 'em', port: 9999, via: 'JSON-RPC · HTTP' },
    phue: { name: 'PixelHue (P10 / P20 / P80 / Q8)', short: 'PixelHue', fam: 'phue', port: 19998, via: 'Unico API' },
    idk: { name: 'IDK digital switcher (MSD series)', short: 'IDK', fam: 'idk', port: 1100, via: 'IDK · TCP' },
    fdxs: { name: 'IDK FDX-S series matrix', short: 'IDK FDX-S', fam: 'fdxs', port: 1100, via: 'IDK · TCP' },
    lwmx2: { name: 'Lightware MX2 matrix', short: 'Lightware MX2', fam: 'lw3', port: 6107, via: 'LW3 · TCP' },
    wyre: { name: 'WyreStorm MX-0404-SCL matrix', short: 'WyreStorm', fam: 'wyre', port: 23, via: 'WyreStorm · Telnet' },
    nsh: { name: 'NovaStar H series (H2 / H5 / H9 / H15 / H20)', short: 'NovaStar H', fam: 'nsh', port: 6000, via: 'NovaStar H · UDP' },
    nsmx: { name: 'NovaStar COEX MX series (MX20 / MX30 / MX40 Pro / CX80 Pro / KU20)', short: 'NovaStar MX', fam: 'coex', port: 8001, via: 'COEX API · HTTP' },
    nsvx: { name: 'NovaStar NovaPro UHD Jr / VX series (VX400 / VX600 / VX1000 / VX16s / VX Pro) / J6', short: 'NovaStar Jr / VX', fam: 'nsvx', port: 5200, via: 'NovaStar · TCP' }
  };
  const SW_ACTS = {
    awj: { preset: 'Load screen memory (preset)', master: 'Load master memory', take: 'TAKE screen(s)', cut: 'CUT screen(s)', mv: 'Load multiviewer memory', custom: 'Custom AWJ command' },
    em: { preset: 'Recall preset (by number)', presetname: 'Recall preset (by name)', take: 'TAKE all (transition)', cut: 'CUT all', next: 'Recall next preset', cue: 'Cue (play / pause / stop)', freeze: 'Freeze / unfreeze', aux: 'Aux destination source', custom: 'Custom JSON-RPC method' },
    phue: { preset: 'Load preset', take: 'TAKE', cut: 'CUT', ftb: 'Fade to black (FTB)', freeze: 'Freeze' },
    idk: { sw: 'Switch input → output (video + audio)', swv: 'Switch video only', swa: 'Switch audio only', rcm: 'Recall crosspoint memory', custom: 'Custom IDK command' },
    fdxs: { sw: 'Switch input → output', ssc: 'Straight (IN n → OUT n)', rcm: 'Recall crosspoint memory', scm: 'Save crosspoint memory', custom: 'Custom IDK command' },
    lw3: { sw: 'Switch video input → output', swa: 'Switch audio input → output', mute: 'Mute output', unmute: 'Unmute output', lock: 'Lock output', unlock: 'Unlock output',
      pload: 'Load preset', psave: 'Save preset (store current routing)', status: 'Get status (input on each output)', custom: 'Custom LW3 command' },
    wyre: { sw: 'Switch input → output', pload: 'Recall scene (preset 1–3)', psave: 'Save scene (preset 1–3)', mute: 'Mute audio zone', unmute: 'Unmute audio zone', cecon: 'Display power ON (CEC)', cecoff: 'Display power OFF (CEC)', standby: 'Standby (low power)', wake: 'Wake from standby', custom: 'Custom WyreStorm command' },
    nsh: { preset: 'Load preset (on a screen)', pgroup: 'Load preset group', bright: 'Screen brightness', ftb: 'Fade to black (FTB)', freeze: 'Freeze screen', tpat: 'Test pattern on / off', take: 'TAKE (preview → program)', custom: 'Custom H-series command (JSON)' },
    coex: { preset: 'Load preset', input: 'Switch input source (by name)', bright: 'Brightness (all screens)', mode: 'Display: normal / blackout / freeze', ctemp: 'Colour temperature', tpat: 'Test pattern on', tpoff: 'Test pattern off', custom: 'Custom COEX API call' },
    nsvx: { preset: 'Load preset', bright: 'Brightness', mode: 'Display: normal / freeze / black', tpat: 'Test pattern', custom: 'Custom command (hex bytes)' }
  };
  const NS_PATTERNS = { nsvx: { '00': 'Off (normal picture)', '02': 'Red', '03': 'Green', '04': 'Blue', '05': 'White', '06': 'Horizontal lines', '07': 'Vertical lines', '08': 'Diagonal lines', '09': 'Grey scale', '0a': 'Aging (all colours)' },
    coex: { 0: 'Pure colour (white)', 16: 'Horizontal stripes (down)', 17: 'Horizontal stripes (right)', 18: 'Slashes', 19: 'Backslashes', 20: 'Grid (bottom right)', 21: 'Grid (right)', 32: 'Red gradient', 33: 'Green gradient', 34: 'Blue gradient', 35: 'Grey gradient (left → right)', 39: 'Grey gradient (top → bottom)', 48: 'Lightning' } };
  const nsPat = (s) => { const t = NS_PATTERNS[swFam(s)] || {}; return s.pat in t ? s.pat : Object.keys(t)[swFam(s) === 'nsvx' ? 4 : 0]; };
  const swFam = (s) => (SW_MODELS[s.model] || SW_MODELS.em).fam;
  const NS_FAM = (s) => /^(nsh|coex|nsvx)$/.test(swFam(s));
  const swActs = (s) => SW_ACTS[swFam(s)];
  const swOf = (model) => S.devices.sw.filter((d) => d.model === model);
  function swTargets(s) {
    const M = SW_MODELS[s.model];
    if (!M) throw new Error('Choose the switcher type');
    const list = s.dev === '*' || !s.dev ? liveHosts(swOf(s.model)) : S.devices.sw.filter((d) => d.id === s.dev && ipOk(d.ip));
    if (!list.length) throw new Error(s.dev === '*' || !s.dev ? `No ${M.short} switcher set — open Devices ▸ Video switchers` : 'That switcher was removed or has no IP — open Devices');
    return list;
  }
  const swNum = (v, lo, hi, what) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${what} must be ${lo}–${hi}`); return n; };
  const awjScreens = (txt) => { const l = String(txt || 'S1').split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter(Boolean); if (!l.length) throw new Error('Enter a screen (S1, S2 … or A1 for an aux)'); for (const x of l) if (!/^[SA]\d{1,2}$/.test(x)) throw new Error(`“${x}” is not a screen (use S1, S2 … or A1 …)`); return l; };
  // AWJ jobs, run by commands.js runAwj on one TCP connection. Firmware 4+ paths first, older (guide v2.4) paths as fallback.
  function awjMsgs(s) {
    const reg = s.region === 'pgm' ? 'PROGRAM' : 'PREVIEW';
    switch (s.act) {
      case 'preset': { const n = swNum(s.num, 1, 1000, 'Memory number'); const b = `DeviceObject/presetBank/control/load/$slot/@items/${n}`; const tail = `/$preset/@items/${reg}/@props/xRequest`;
        return awjScreens(s.screen).map((sc) => ({ label: `memory ${n} → ${sc} ${reg.toLowerCase()}`, pulse: true, value: true,
          paths: sc[0] === 'A' ? [`${b}/$auxiliary/@items/${sc}${tail}`, `${b}/$screen/@items/${sc}${tail}`] : [`${b}/$screen/@items/${sc}${tail}`] })); }
      case 'master': { const n = swNum(s.num, 1, 1000, 'Memory number'); return [{ label: `master memory ${n} → ${reg.toLowerCase()}`, pulse: true, value: true, paths: [`DeviceObject/masterPresetBank/control/load/$slot/@items/${n}/$preset/@items/${reg}/@props/xRequest`] }]; }
      case 'take': return awjScreens(s.screen).map((sc) => ({ take: sc }));
      case 'cut': return awjScreens(s.screen).map((sc) => ({ cut: sc }));
      case 'mv': { const n = swNum(s.num, 1, 1000, 'Memory number'); const o = swNum(s.out, 1, 16, 'Multiviewer'); return [{ label: `multiviewer ${o} memory ${n}`, pulse: true, value: true, paths: [`DeviceObject/monitoringBank/control/load/$slot/@items/${n}/$output/@items/${o}/@props/xRequest`] }]; }
      case 'custom': {
        const path = String(s.path || '').trim();
        if (!/^DeviceObject\//.test(path)) throw new Error('AWJ path starts with DeviceObject/');
        let v = String(s.value ?? '').trim(); if (v === '') v = 'true';
        try { v = JSON.parse(v); } catch (_) { /* plain text value */ }
        return [{ label: 'custom command', paths: [path], value: v }];
      }
      default: throw new Error('Choose an action');
    }
  }
  function emCall(s) {
    const pv = s.region === 'pgm' ? 1 : 0;
    switch (s.act) {
      case 'preset': return ['activatePreset', { presetSno: Number(s.num) || 0, type: pv }];
      case 'presetname': if (!String(s.name || '').trim()) throw new Error('Enter the preset name'); return ['activatePreset', { presetName: String(s.name).trim(), type: pv }];
      case 'take': return ['allTrans', {}];
      case 'cut': return ['cut', {}];
      case 'next': return ['recallNextPreset', {}];
      case 'cue': return ['activateCue', { id: swNum(s.num, 0, 9999, 'Cue ID'), type: Number(s.cueop) || 0 }];
      case 'freeze': return ['freezeDestSource', { type: Number(s.dtype) || 0, id: swNum(s.num, 0, 999, 'ID'), screengroup: 0, mode: String(s.toggle) === '1' ? 1 : 0 }];
      case 'aux': return ['changeAuxContent', { id: swNum(s.out, 0, 999, 'Aux ID'), PgmLastSrcIndex: swNum(s.inp, -1, 999, 'Source index') }];
      case 'custom': {
        const m = String(s.method || '').trim(); if (!/^\w+$/.test(m)) throw new Error('Enter the JSON-RPC method name, e.g. listPresets');
        let p = {}; const txt = String(s.params || '').trim();
        if (txt) { try { p = JSON.parse(txt); } catch (_) { throw new Error('Params must be JSON, e.g. {"id":0}'); } }
        return [m, p];
      }
      default: throw new Error('Choose an action');
    }
  }
  function idkLine(s) {
    const f = swFam(s);
    switch (s.act) {
      case 'sw': case 'swv': case 'swa': {
        if (f === 'fdxs' && s.act !== 'sw') throw new Error('FDX-S switches video and audio together');
        return `@${{ sw: 'SSW', swv: 'SSV', swa: 'SSA' }[s.act]},${swNum(s.inp, 0, 999, 'Input (0 = off)')},${swNum(s.out, 0, 999, 'Output (0 = all)')}`;
      }
      case 'ssc': return '@SSC';
      case 'rcm': return `@RCM,${swNum(s.num, 1, 32, 'Memory')}`;
      case 'scm': return `@SCM,${swNum(s.num, 1, 32, 'Memory')}`;
      case 'custom': { const c = String(s.cmd || '').trim(); if (!/^@[A-Za-z]{3}/.test(c)) throw new Error('IDK commands look like @SSW,1,2'); return c; }
      default: throw new Error('Choose an action');
    }
  }
  const WY_OUT_ACTS = { mute: 1, unmute: 1, cecon: 1, cecoff: 1 };
  function wyreLine(s) {              // WyreStorm MX-0404-SCL: one API line (LF is added in commands.js)
    const out = (lo, what) => { const o = swNum(s.out, lo, 4, what); return o ? `out${o}` : 'all'; };
    switch (s.act) {
      case 'sw': { const i = swNum(s.inp, 0, 4, 'Input (0 = off)'); return `SET SW in${i} ${out(0, 'Output (0 = all)')}`; }
      case 'pload': return `RESTORE PRESET ${swNum(s.num, 1, 3, 'Scene')}`;
      case 'psave': return `SAVE PRESET ${swNum(s.num, 1, 3, 'Scene')}`;
      case 'mute': case 'unmute': return `SET AUDIO_MUTE zone${swNum(s.out, 1, 2, 'Audio zone')} ${s.act === 'mute' ? 'on' : 'off'}`;
      case 'cecon': case 'cecoff': return `SET CEC_PWR ${out(0, 'Output (0 = all)')} ${s.act === 'cecon' ? 'on' : 'off'}`;
      case 'standby': return 'STANDBY';
      case 'wake': return 'WAKE';
      case 'custom': { const c = String(s.cmd || '').trim(); if (!/^(SET|GET|SAVE|RESTORE|STANDBY|WAKE|REBOOT|RESET)\b/i.test(c)) throw new Error('WyreStorm commands look like SET SW in1 out1 or GET VER'); return c; }
      default: throw new Error('Choose an action');
    }
  }
  const LW3_OUT_ACTS = { mute: 'muteDestination', unmute: 'unmuteDestination', lock: 'lockDestination', unlock: 'unlockDestination' };
  function lw3Line(s) {               // Lightware MX2: one LW3 command (the signature and CR LF are added in commands.js)
    switch (s.act) {
      case 'sw': case 'swa': {
        const xp = s.act === 'swa' ? '/MEDIA/XP/AUDIO' : '/MEDIA/XP/VIDEO';
        const i = swNum(s.inp, 0, 999, 'Input (0 = none)'), o = swNum(s.out, 0, 999, 'Output (0 = all)');
        const src = i ? `I${i}` : '0';
        return o ? `CALL ${xp}:switch(${src}:O${o})` : `CALL ${xp}:switchAll(${src})`;
      }
      case 'mute': case 'unmute': case 'lock': case 'unlock': return `CALL /MEDIA/XP/VIDEO:${LW3_OUT_ACTS[s.act]}(O${swNum(s.out, 1, 999, 'Output')})`;
      case 'pload': return `CALL /MEDIA/PRESET/${swNum(s.num, 1, 999, 'Preset number')}:load()`;
      case 'psave': return `CALL /MEDIA/PRESET/${swNum(s.num, 1, 999, 'Preset number')}:store()`;
      case 'status': return 'GET /MEDIA/XP/VIDEO.DestinationConnectionList';
      case 'custom': { const c = String(s.cmd || '').trim(); if (!/^(GET|SET|CALL|OPEN|CLOSE|MAN)\s+\//i.test(c)) throw new Error('LW3 commands look like CALL /MEDIA/XP/VIDEO:switch(I1:O1) or GET /.ProductName'); return c; }
      default: throw new Error('Choose an action');
    }
  }
  // NovaStar H series: one JSON command. Screens and presets are typed 1, 2, 3 … here; the device counts from 0.
  function nshMsg(s) {
    const scr = () => swNum(s.scr, 1, 40, 'Screen number') - 1, on = String(s.toggle) === '1';
    const m = (cmd, o) => [Object.assign({}, o, { cmd, deviceId: 0 })];
    switch (s.act) {
      case 'preset': return m('W0605', { screenId: scr(), presetId: swNum(s.num, 1, 128, 'Preset number') - 1 });
      case 'pgroup': return m('W0625', { presetCollectionId: swNum(s.num, 1, 999, 'Preset group number') - 1 });
      case 'bright': return m('W0410', { screenId: scr(), brightness: swNum(s.lvl, 0, 100, 'Brightness %') });
      case 'ftb': return m('W0409', { screenId: scr(), type: on ? 0 : 1 });
      case 'freeze': return m('W040A', { screenId: scr(), enable: on ? 1 : 0 });
      case 'tpat': return m('W0303', { screenId: scr(), enable: on ? 1 : 0, type: 0 });
      case 'take': return m('W0412', { screenId: scr(), enNonTime: 1, manualPlay: 1 });
      case 'custom': {
        let j; try { j = JSON.parse(String(s.cmd || '').trim()); } catch (_) { throw new Error('H-series commands are JSON, e.g. [{"cmd":"W040A","screenId":0,"enable":1}]'); }
        const list = (Array.isArray(j) ? j : [j]).map((o) => Object.assign({ deviceId: 0 }, o));
        if (!list.length || !list.every((o) => o && /^[RW][0-9A-F]{4}$/i.test(o.cmd))) throw new Error('Each H-series command needs "cmd", e.g. "W0605"');
        return list;
      }
      default: throw new Error('Choose an action');
    }
  }
  // NovaStar NovaPro UHD Jr / VX / J6: 55 AA 00 serial FE <5-byte destination> 01 00 <4-byte register> <length LE> <data> <checksum LE>
  // checksum = sum of every byte after 55 AA, plus 0x5555
  function novaFrame(dest, reg, data) {
    const b = [0x55, 0xAA, 0x00, 0x00, 0xFE, ...dest, 0x01, 0x00, ...reg, data.length & 255, data.length >> 8, ...data];
    const sum = b.slice(2).reduce((a, x) => a + x, 0) + 0x5555;
    b.push(sum & 255, (sum >> 8) & 255);
    return b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  }
  function nsvxHex(s) {
    const ALL_RX = [0xFF, 0x01, 0xFF, 0xFF, 0xFF], DEV = [0, 0, 0, 0, 0], RX = [0x00, 0x01, 0xFF, 0xFF, 0xFF];
    switch (s.act) {
      case 'preset': return novaFrame(DEV, [0x00, 0x01, 0x51, 0x13], [swNum(s.num, 1, 255, 'Preset number') - 1]);
      case 'bright': return novaFrame(ALL_RX, [0x01, 0x00, 0x00, 0x02], [Math.round(swNum(s.lvl, 0, 100, 'Brightness %') * 2.55)]);
      case 'mode': return novaFrame(DEV, [0x04, 0x00, 0x00, 0x13], [[0x03, 0x04, 0x05][Number(s.dmode) || 0] || 0x03, 0x00]);
      case 'tpat': return novaFrame(RX, [0x01, 0x01, 0x00, 0x02], [parseInt(nsPat(s), 16) || 0]);
      case 'custom': {
        const h = String(s.cmd || '').replace(/0x/gi, ' ').trim();
        if (!/^55aa/i.test(h.replace(/[^0-9a-f]/gi, ''))) throw new Error('NovaStar commands are hex bytes starting 55 AA');
        return h;
      }
      default: throw new Error('Choose an action');
    }
  }
  function expandSwitcher(s) {
    const f = swFam(s);
    if (!swActs(s)[s.act]) throw new Error('Choose an action');
    let make;
    if (f === 'awj') { const jobs = awjMsgs(s); make = (d) => [{ type: 'awj', host: d.ip, port: d.port, jobs, timeout: 3000 }]; }
    else if (f === 'em') { const [method, params] = emCall(s); const body = JSON.stringify({ params, method, id: '1234', jsonrpc: '2.0' }); make = (d) => [{ type: 'http', method: 'POST', rpc: method, url: `http://${d.ip}:${d.port}/`, headers: 'Content-Type: application/json', body }]; }
    else if (f === 'phue') { if (s.act === 'preset') swNum(s.num, 1, 9999, 'Preset number'); make = (d) => [{ type: 'pixelhue', host: d.ip, port: d.port, act: s.act, num: s.num, region: s.region, screens: s.screens, ms: s.ms, toggle: s.toggle }]; }
    else if (f === 'nsh') { const payload = JSON.stringify(nshMsg(s)); make = (d) => [{ type: 'udp', nsh: true, raw: true, host: d.ip, port: d.port, payload, readMs: 800 }]; }
    else if (f === 'nsvx') { const payload = nsvxHex(s); make = (d) => [{ type: 'tcp', nova: true, host: d.ip, port: d.port, payload, fmt: 'hex', readMs: 600, timeout: 2500 }]; }
    else if (f === 'coex') {
      if (s.act === 'preset') swNum(s.num, 1, 9999, 'Preset number');
      if (s.act === 'bright') swNum(s.lvl, 0, 100, 'Brightness %');
      if (s.act === 'input' && !String(s.name || '').trim()) throw new Error('Enter the input name (as shown in VMP)');
      make = (d) => [{ type: 'coex', host: d.ip, port: d.port, act: s.act, num: s.num, screen: s.scrname, name: s.name, lvl: s.lvl, dmode: s.dmode, pat: nsPat(s), kelvin: s.kelvin, verb: s.verb, path: s.path, params: s.params }];
    }
    else if (f === 'wyre') { const line = wyreLine(s); make = (d) => [{ type: 'tcp', wyre: true, host: d.ip, port: d.port, payload: line, fmt: 'text', eol: 'lf', readMs: 500, timeout: 2500 }]; }
    else if (f === 'lw3') { const line = lw3Line(s); make = (d) => [{ type: 'tcp', lw3: true, host: d.ip, port: d.port, payload: line, fmt: 'text', eol: 'crlf', readMs: 800, timeout: 2500 }]; }
    else { const line = idkLine(s); make = (d) => [{ type: 'tcp', idk: true, host: d.ip, port: d.port, payload: line, fmt: 'text', eol: 'crlf', readMs: 400, timeout: 2500 }]; }
    return swTargets(s).map((d) => ({ host: hostName(d), steps: make(d) }));
  }

  // ---- Lighting consoles (from the makers' manuals and the Bitfocus Companion modules; none tried on a real console yet)
  //  grandMA2: command line over Telnet, TCP 30000, after "Login user password" (Setup ▸ Console ▸ Global Settings ▸ Telnet: Login Enabled). Runs in commands.js.
  //  grandMA3: command line over OSC: /cmd "Go+ Sequence 1" (Menu ▸ In & Out ▸ OSC: Receive + Receive Command on)
  //  ChamSys MagicQ: OSC /pb/1/go, /pb/1 50, /dbo 1, /exec/1/1 0.5, /rpc … (Setup ▸ View Settings ▸ Network ▸ OSC RX port)
  //  Avolites Titan: WebAPI, HTTP GET http://IP:4430/titan/script/2/CueLists/Play?handle_userNumber=1 (Titan v14+, T2 key or desk)
  //  Obsidian NX2 / ONYX: Telnet commands (GQL 14, GTQ 14,3 …), the maker's "Telnet and UDP commands" page. Port 2323 is only that page's example: set the real port in ONYX.
  const LX_MODELS = {
    ma2: { name: 'MA Lighting grandMA2 (console / onPC)', short: 'grandMA2', fam: 'ma2', port: 30000, via: 'Telnet · TCP' },
    ma3: { name: 'MA Lighting grandMA3 (console / onPC)', short: 'grandMA3', fam: 'ma3', port: 8000, via: 'OSC · UDP' },
    mq: { name: 'ChamSys MagicQ (console / PC)', short: 'ChamSys', fam: 'mq', port: 8000, via: 'OSC · UDP' },
    titan: { name: 'Avolites Titan (console / Titan PC)', short: 'Avolites', fam: 'titan', port: 4430, via: 'Titan WebAPI · HTTP' },
    onyx: { name: 'Obsidian NX2 / ONYX (console / ONYX PC)', short: 'Obsidian', fam: 'onyx', port: 2323, via: 'Telnet · TCP' }
  };
  const LX_ACTS = {
    ma2: { go: 'GO (executor)', back: 'GO BACK (executor)', pause: 'Pause (executor)', off: 'Release / off (executor)', gotocue: 'Go to cue (executor)', fader: 'Executor fader level',
      macro: 'Run macro', gm: 'Grand master level', clear: 'Clear programmer', custom: 'Custom command line' },
    ma3: { go: 'GO+ (sequence)', back: 'GO- / back (sequence)', pause: 'Pause (sequence)', off: 'Release / off (sequence)', gotocue: 'Go to cue (sequence)', fader: 'Executor fader level',
      macro: 'Run macro', gm: 'Grand master level', clear: 'Clear programmer', custom: 'Custom command line' },
    mq: { go: 'GO (playback)', pause: 'Pause (playback)', off: 'Release (playback)', gotocue: 'Jump to cue (playback)', fader: 'Playback fader level', flash: 'Flash on / off (playback)',
      exec: 'Execute item level', dbo: 'Desk blackout (DBO)', custom: 'Custom OSC / remote command' },
    titan: { go: 'GO (cue list)', back: 'GO BACK (cue list)', pause: 'Pause (cue list)', off: 'Release playback', offall: 'Release all playbacks', gotocue: 'Go to cue (cue list)',
      fader: 'Fire playback at level', macro: 'Run macro', dbo: 'Desk blackout on / off', gm: 'Grand master level', custom: 'Custom WebAPI call' },
    onyx: { go: 'GO (cue list)', pause: 'Pause (cue list)', off: 'Release (cue list)', gotocue: 'Go to cue (cue list)', fader: 'Cue list fader level', clear: 'Clear programmer (Clear Clear)',
      reldf: 'Release all cue lists, dimmer first', relall: 'Release all cue lists', relallo: 'Release all cue lists and overrides', relov: 'Release all overrides', custom: 'Custom Telnet command' }
  };
  // the level commands of each console a fader / knob can drive (0–100 %, the same commands as the Level actions above)
  const LX_FADER = { ma2: { fader: 'Executor fader', gm: 'Grand master' }, ma3: { fader: 'Executor fader', gm: 'Grand master' }, mq: { fader: 'Playback fader (1–10)', exec: 'Execute item level' },
    titan: { fader: 'Playback level', gm: 'Grand master' }, onyx: { fader: 'Cue list fader' } };
  const lxFam = (s) => (LX_MODELS[s.model] || LX_MODELS.ma3).fam;
  const lxActs = (s) => LX_ACTS[lxFam(s)];
  const lxOf = (model) => S.devices.lx.filter((d) => d.model === model);
  const lxPct = (v) => swNum(v, 0, 100, 'Level %');
  const lxCueNo = (v) => { const t = String(v ?? '').trim(); if (!/^\d{1,5}(\.\d{1,3})?$/.test(t)) throw new Error('Cue number like 5 or 2.5'); return t; };
  function lxTargets(s) {
    const M = LX_MODELS[s.model];
    if (!M) throw new Error('Choose the console type');
    const list = s.dev === '*' || !s.dev ? liveHosts(lxOf(s.model)) : S.devices.lx.filter((d) => d.id === s.dev && ipOk(d.ip));
    if (!list.length) throw new Error(s.dev === '*' || !s.dev ? `No ${M.short} console set — open Devices ▸ Lighting consoles` : 'That console was removed or has no IP — open Devices');
    return list;
  }
  // grandMA2 / grandMA3: one command-line text (the same words you would type on the console)
  function maLine(s) {
    const m3 = lxFam(s) === 'ma3', n = () => swNum(s.num, 1, 9999, m3 ? 'Sequence number' : 'Executor number');
    const ex = () => `${swNum(s.page, 1, 9999, 'Page')}.${swNum(s.num, 1, 9999, 'Executor number')}`;
    const obj = () => (m3 ? `Sequence ${n()}` : `Executor ${ex()}`);
    switch (s.act) {
      case 'go': return `${m3 ? 'Go+' : 'Go'} ${obj()}`;
      case 'back': return `${m3 ? 'Go-' : 'GoBack'} ${obj()}`;
      case 'pause': return `Pause ${obj()}`;
      case 'off': return `Off ${obj()}`;
      case 'gotocue': return `Goto Cue ${lxCueNo(s.cue)} ${obj()}`;
      case 'fader': return m3 ? `FaderMaster Page ${ex()} At ${lxPct(s.lvl)}` : `Executor ${ex()} At ${lxPct(s.lvl)}`;
      case 'macro': return `${m3 ? 'Go+' : 'Go'} Macro ${swNum(s.num, 1, 9999, 'Macro number')}`;
      case 'gm': return m3 ? `Master 2.1 At ${lxPct(s.lvl)}` : `SpecialMaster "grandmaster"."Grand" At ${lxPct(s.lvl)}`;
      case 'clear': return 'ClearAll';
      case 'custom': { const c = String(s.cmd || '').replace(/[\r\n]+/g, ' ').trim(); if (!c) throw new Error('Type the command, as you would on the console, e.g. Go+ Sequence 1'); return c; }
      default: throw new Error('Choose an action');
    }
  }
  // ChamSys MagicQ: one OSC message. Playbacks 1–10 (MagicQ's OSC reaches the first 10), execute pages 1–10.
  function mqMsg(s) {
    const pb = () => swNum(s.num, 1, 10, 'Playback (1–10)'), on = String(s.toggle) === '1';
    switch (s.act) {
      case 'go': return [`/pb/${pb()}/go`, ''];
      case 'pause': return [`/pb/${pb()}/pause`, ''];
      case 'off': return [`/pb/${pb()}/release`, ''];
      case 'gotocue': return [`/pb/${pb()}/${lxCueNo(s.cue)}`, ''];
      case 'fader': return [`/pb/${pb()}`, `i:${lxPct(s.lvl)}`];
      case 'flash': return [`/pb/${pb()}/flash`, `i:${on ? 1 : 0}`];
      case 'exec': return [`/exec/${swNum(s.page, 1, 10, 'Execute page (1–10)')}/${swNum(s.num, 1, 1000, 'Execute item')}`, `f:${lxPct(s.lvl) / 100}`];
      case 'dbo': return ['/dbo', `i:${on ? 1 : 0}`];
      case 'custom': {
        const c = String(s.cmd || '').trim();
        if (c[0] === '/') { const m = /^(\S+)\s*([\s\S]*)$/.exec(c); return [m[1], m[2].trim()]; }
        if (!c) throw new Error('Type an OSC address (/pb/1/go) or a ChamSys remote command (e.g. 1,50L)');
        return ['/rpc', '', c];
      }
      default: throw new Error('Choose an action');
    }
  }
  // Avolites Titan WebAPI: one or more GET paths under /titan/ (playbacks / cue lists by their user number)
  function titanPaths(s) {
    const un = () => swNum(s.num, 1, 99999, 'Playback user number'), q = (o) => new URLSearchParams(o).toString();
    switch (s.act) {
      case 'go': return [`script/2/CueLists/Play?${q({ handle_userNumber: un() })}`];
      case 'back': return [`script/2/CueLists/GoBack?${q({ handle_userNumber: un() })}`];
      case 'pause': return [`script/2/CueLists/Pause?${q({ handle_userNumber: un(), goBackIfPaused: false })}`];
      case 'off': return [`script/2/Playbacks/ReleasePlayback?${q({ handle_userNumber: un(), fadeTime: 0, useMasterReleaseTime: true })}`];
      case 'offall': return [`script/2/Playbacks/ReleaseAllPlaybacks?${q({ fadeTime: 0, useMasterReleaseTime: true })}`];
      case 'gotocue': { const n = un(), c = swNum(s.cue, 1, 9999, 'Cue number'); return [`script/2/CueLists/SetNextCue?${q({ handle_userNumber: n, stepNumber: c })}`, `script/2/CueLists/Play?${q({ handle_userNumber: n })}`]; }
      case 'fader': return [`script/2/Playbacks/FirePlaybackAtLevel?${q({ handle_userNumber: un(), level_level: lxPct(s.lvl) / 100, alwaysRefire: true })}`];
      case 'macro': return [`script/2/UserMacros/RecallMacro?${q({ handle_userNumber: swNum(s.num, 1, 99999, 'Macro user number') })}`];
      case 'dbo': return [`script/2/Masters/BlackOutDesk?${q({ deskBlackOutState: String(s.toggle) === '1' })}`];
      case 'gm': return [`script/2/Masters/SetGrandMasterFaderLevel?oldValue=&value=${lxPct(s.lvl)}`];
      case 'custom': { const c = String(s.cmd || '').trim().replace(/^\/?(titan\/)?/, ''); if (!/^(script|get|set)\/\d\//.test(c)) throw new Error('WebAPI paths look like script/2/CueLists/Play?handle_userNumber=1'); return [c]; }
      default: throw new Error('Choose an action');
    }
  }
  // Obsidian ONYX: one Telnet line (CR at the end). Cue lists by their number; fader level is 0–255 in ONYX, shown here as 0–100 %.
  function onyxLine(s) {
    const n = () => swNum(s.num, 1, 99999, 'Cue list number');
    switch (s.act) {
      case 'go': return `GQL ${n()}`;
      case 'pause': return `PQL ${n()}`;
      case 'off': return `RQL ${n()}`;
      case 'gotocue': return `GTQ ${n()},${lxCueNo(s.cue)}`;
      case 'fader': return `SQL ${n()},${Math.round(lxPct(s.lvl) * 255 / 100)}`;
      case 'clear': return 'CLRCLR';
      case 'reldf': return 'RAQLDF';
      case 'relall': return 'RAQL';
      case 'relallo': return 'RAQLO';
      case 'relov': return 'RAO';
      case 'custom': { const c = String(s.cmd || '').replace(/[\r\n]+/g, ' ').trim(); if (!c) throw new Error('Type the Telnet command, e.g. GQL 1'); return c; }
      default: throw new Error('Choose an action');
    }
  }
  function lxLine(s) {               // what the step sends, as text (used in the step summary)
    const f = lxFam(s);
    if (f === 'onyx') return onyxLine(s);
    if (f === 'mq') { const [a, g, str] = mqMsg(s); return `${a}${str !== undefined ? ' "' + str + '"' : g ? ' ' + g.replace(/^[if]:/, '') : ''}`; }
    if (f === 'titan') return '/titan/' + titanPaths(s).join(' + ').replace(/script\/2\//g, '');
    return maLine(s);
  }
  function expandConsole(s) {
    const f = lxFam(s);
    if (!lxActs(s)[s.act]) throw new Error('Choose an action');
    let make;
    if (f === 'ma2') { const line = maLine(s); make = (d) => [{ type: 'tcp', ma2: true, host: d.ip, port: d.port, payload: line, user: d.user, pass: d.pass, readMs: 600, timeout: 6000 }]; }
    else if (f === 'ma3') { const line = maLine(s); make = (d) => [{ type: 'osc', host: d.ip, port: d.port, address: (d.prefix ? '/' + d.prefix : '') + '/cmd', args: '', str: line }]; }
    else if (f === 'onyx') { const line = onyxLine(s); make = (d) => [{ type: 'tcp', host: d.ip, port: d.port, payload: line, fmt: 'text', eol: 'cr', readMs: 300 }]; }
    else if (f === 'mq') { const [address, args, str] = mqMsg(s); make = (d) => [Object.assign({ type: 'osc', host: d.ip, port: d.port, address, args }, str !== undefined ? { str } : {})]; }
    else { const paths = titanPaths(s); make = (d) => paths.map((pth) => ({ type: 'http', method: 'GET', url: `http://${d.ip}:${d.port}/titan/${pth}`, headers: '', body: '' })); }
    return lxTargets(s).map((d) => ({ host: hostName(d), steps: make(d) }));
  }

  // ---- Audio consoles (Yamaha · DiGiCo · Allen & Heath · Midas · Lawo). Built from the makers' public protocol documents and the Bitfocus
  // Companion modules (MIT); none tried on a real console yet.
  //  Yamaha CL / QL / RIVAGE PM / TF / DM3 / DM7: RCP text lines over TCP 49280: "set MIXER:Current/InCh/Fader/Level 0 0 -1000", "ssrecall_ex MIXER:Lib/Scene 5"
  //  DiGiCo SD / Quantum: OSC over UDP to the console's "Rcv" port (System ▸ External Control ▸ DiGiCo Pad): /Input_Channels/1/fader, /Snapshots/Fire_Next_Snapshot
  //  Allen & Heath SQ / dLive / Avantis / Qu / CQ / GLD: MIDI over TCP 51325 (scene = Bank Select + Program Change, SQ mute = NRPN, dLive mute = Note On)
  //  Midas M32 (and Behringer X32): OSC over UDP 10023: /ch/01/mix/fader, /ch/01/mix/on, /-action/goscene
  //  Lawo mc², ruby, diamond, crystal, sapphire: Ember+ over TCP (set one parameter by its path)
  const AU_MODELS = {
    ycl: { name: 'Yamaha CL series (CL1 / CL3 / CL5)', short: 'Yamaha CL / QL', brand: 'Yamaha', fam: 'ycl', sub: 'cl', port: 49280, via: 'Yamaha RCP · TCP' },
    yql: { name: 'Yamaha QL series (QL1 / QL5)', short: 'Yamaha CL / QL', brand: 'Yamaha', fam: 'ycl', sub: 'cl', port: 49280, via: 'Yamaha RCP · TCP' },
    ypm: { name: 'Yamaha RIVAGE PM series (PM3 / PM5 / PM7 / PM10)', short: 'Yamaha RIVAGE PM', brand: 'Yamaha', fam: 'ypm', sub: 'pm', port: 49280, via: 'Yamaha RCP · TCP' },
    ytf: { name: 'Yamaha TF series (TF1 / TF3 / TF5 / TF-RACK)', short: 'Yamaha TF', brand: 'Yamaha', fam: 'ytf', sub: 'tf', port: 49280, via: 'Yamaha RCP · TCP' },
    ydm3: { name: 'Yamaha DM3 series (DM3 / DM3-D)', short: 'Yamaha DM3', brand: 'Yamaha', fam: 'ydm3', sub: 'dm3', port: 49280, via: 'Yamaha RCP · TCP' },
    ydm7: { name: 'Yamaha DM7 series (DM7 / DM7 Compact / DM5)', short: 'Yamaha DM7', brand: 'Yamaha', fam: 'ydm7', sub: 'dm7', port: 49280, via: 'Yamaha RCP · TCP' },
    dsd: { name: 'DiGiCo SD series (SD5 / SD7 / SD8 / SD9 / SD10 / SD11 / SD12)', short: 'DiGiCo', brand: 'DiGiCo', fam: 'digico', port: 7001, via: 'OSC · UDP' },
    dqu: { name: 'DiGiCo Quantum series (Quantum 5 / 7 / 225 / 326 / 338 / 852)', short: 'DiGiCo', brand: 'DiGiCo', fam: 'digico', port: 7001, via: 'OSC · UDP' },
    asq: { name: 'Allen & Heath SQ series (SQ-5 / SQ-6 / SQ-7)', short: 'A&H SQ', brand: 'Allen & Heath', fam: 'ahsq', scenes: 300, port: 51325, via: 'MIDI · TCP' },
    adl: { name: 'Allen & Heath dLive series (C / S / Classic, MixRack)', short: 'A&H dLive', brand: 'Allen & Heath', fam: 'ahdl', scenes: 500, port: 51325, via: 'MIDI · TCP' },
    aav: { name: 'Allen & Heath Avantis', short: 'A&H Avantis / Qu / CQ / GLD', brand: 'Allen & Heath', fam: 'ahmin', scenes: 500, port: 51325, via: 'MIDI · TCP' },
    aqu: { name: 'Allen & Heath Qu series (Qu-16 / 24 / 32 / Pac / SB)', short: 'A&H Avantis / Qu / CQ / GLD', brand: 'Allen & Heath', fam: 'ahmin', scenes: 100, port: 51325, via: 'MIDI · TCP' },
    acq: { name: 'Allen & Heath CQ series (CQ-12T / CQ-18T / CQ-20B)', short: 'A&H Avantis / Qu / CQ / GLD', brand: 'Allen & Heath', fam: 'ahmin', scenes: 100, port: 51325, via: 'MIDI · TCP' },
    agl: { name: 'Allen & Heath GLD series (GLD-80 / GLD-112 / Chrome / Rack)', short: 'A&H Avantis / Qu / CQ / GLD', brand: 'Allen & Heath', fam: 'ahmin', scenes: 500, port: 51325, via: 'MIDI · TCP' },
    m32: { name: 'Midas M32 series (M32 / M32R LIVE)', short: 'Midas M32', brand: 'Midas', fam: 'x32', port: 10023, via: 'OSC · UDP' },
    lmc: { name: 'Lawo mc² series (mc²36 / mc²56 / mc²66 / mc²96)', short: 'Lawo', brand: 'Lawo', fam: 'ember', port: 9000, via: 'Ember+ · TCP' },
    lrb: { name: 'Lawo ruby / diamond / crystal / sapphire', short: 'Lawo', brand: 'Lawo', fam: 'ember', port: 9000, via: 'Ember+ · TCP' }
  };
  // what each family can do. "mute" / "unmute" are a pair (the Toggle picker swaps them); level is in dB, -100 or lower = off (−∞)
  const AU_ACTS = {
    yrcp: { scene: 'Recall scene', level: 'Fader level (dB)', mute: 'Mute (channel OFF)', unmute: 'Unmute (channel ON)', custom: 'Custom RCP line' },
    digico: { snapnext: 'Fire next snapshot', snapprev: 'Fire previous snapshot', snaprecall: 'Recall snapshot (number)', level: 'Fader level (dB)', mute: 'Mute', unmute: 'Unmute', macro: 'Press macro button', custom: 'Custom OSC message' },
    ahsq: { scene: 'Recall scene', mute: 'Mute', unmute: 'Unmute', custom: 'Custom MIDI bytes (hex)' },
    ahdl: { scene: 'Recall scene', mute: 'Mute', unmute: 'Unmute', custom: 'Custom MIDI bytes (hex)' },
    ahmin: { scene: 'Recall scene', custom: 'Custom MIDI bytes (hex)' },
    x32: { scene: 'Load scene', snippet: 'Load snippet', cue: 'Go to cue', level: 'Fader level (dB)', mute: 'Mute', unmute: 'Unmute', custom: 'Custom OSC message' },
    ember: { set: 'Set a parameter (path + value)' }
  };
  const auFam = (s) => (AU_MODELS[s.model] || AU_MODELS.ycl).fam;
  const auYamFam = (s) => (auFam(s) === 'ycl' || auFam(s) === 'ypm' || auFam(s) === 'ytf' || auFam(s) === 'ydm3' || auFam(s) === 'ydm7' ? 'yrcp' : auFam(s));
  const auActs = (s) => AU_ACTS[auYamFam(s)];
  const auOf = (model) => S.devices.au.filter((d) => (AU_MODELS[d.model] || {}).fam === (AU_MODELS[model] || {}).fam);      // one console type = every model that takes the same commands
  // strips each family can reach: id -> [label, how many]
  const AU_STRIPS = {
    ycl: { InCh: ['Input channel', 72], StInCh: ['ST IN channel', 16], Mix: ['Mix bus', 24], Mtrx: ['Matrix', 8], St: ['Stereo / Mono master (1 = ST L, 2 = ST R, 3 = MONO)', 3], DCA: ['DCA', 16], mg: ['Mute master', 8] },
    ypm: { InCh: ['Input channel', 288], Mix: ['Mix bus', 72], Mtrx: ['Matrix', 36], St: ['Stereo master (1 = ST L, 2 = ST R …)', 4], DCA: ['DCA', 24], mg: ['Mute master', 12] },
    ytf: { InCh: ['Input channel', 40], StInCh: ['ST IN channel', 4], Mix: ['Mix bus', 20], Mtrx: ['Matrix', 4], St: ['Stereo master (1 = ST L, 2 = ST R)', 2], DCA: ['DCA', 8], mg: ['Mute group', 6] },
    ydm3: { InCh: ['Input channel', 16], StInCh: ['ST IN channel', 2], Mix: ['Mix bus', 6], Mtrx: ['Matrix', 2], St: ['Stereo master (1 = ST L, 2 = ST R)', 2], mg: ['Mute group', 6] },
    ydm7: { InCh: ['Input channel', 120], Mix: ['Mix bus', 48], Mtrx: ['Matrix', 12], St: ['Stereo master (1 = ST L, 2 = ST R …)', 4], DCA: ['DCA', 24], mg: ['Mute group', 12] },
    digico: { Input_Channels: ['Input channel', 384], Aux_Outputs: ['Aux output', 192], Group_Outputs: ['Group output', 192], Matrix_Outputs: ['Matrix output', 64], Control_Groups: ['Control group', 36], Multis: ['Multi', 256] },
    ahsq: { inputChannel: ['Input channel', 48], lr: ['LR (main mix)', 1], mix: ['Aux mix', 12], group: ['Group', 12], fxSend: ['FX send', 4], fxReturn: ['FX return', 8], matrix: ['Matrix', 3], dca: ['DCA', 8], muteGroup: ['Mute group', 8] },
    ahdl: { input: ['Input channel', 128], group: ['Mono group', 62], aux: ['Mono aux', 62], matrix: ['Mono matrix', 62], dca: ['DCA', 24], muteGroup: ['Mute group', 8] },
    x32: { ch: ['Input channel', 32], auxin: ['Aux input', 8], fxrtn: ['FX return', 8], bus: ['Mix bus', 16], mtx: ['Matrix', 6], st: ['Main LR', 1], m: ['Main mono / centre', 1], dca: ['DCA', 8], mg: ['Mute group', 6] }
  };
  const auStrips = (s) => AU_STRIPS[(AU_MODELS[s.model] || AU_MODELS.ycl).fam] || {};
  const auStrip = (s) => { const t = auStrips(s); if (!t[s.strip]) throw new Error('Choose what to control'); return t[s.strip]; };
  const auNum = (s) => swNum(s.num, 1, auStrip(s)[1], auStrip(s)[0].replace(/ \(.*$/, '') + ' number');
  const auDb = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < -100 || n > 10) throw new Error('Level must be −100 (off) to +10 dB'); return n; };
  const auText = (v, what) => { const t = String(v ?? '').replace(/[\r\n]+/g, ' ').trim(); if (!t) throw new Error(what); return t; };
  // Yamaha RCP: one text line (a LF ends it). Levels are in 1/100 dB, -32768 = −∞. Channel numbers go out 0-based. The scene commands differ per console (see Yamaha's RCP parameter lists).
  function yamLine(s) {
    const sub = AU_MODELS[s.model].sub, st = () => auStrip(s), n = () => auNum(s) - 1;
    switch (s.act) {
      case 'scene': {
        if (sub === 'cl') return `ssrecall_ex MIXER:Lib/Scene ${swNum(s.scene, 0, 300, 'Scene number')}`;
        if (sub === 'tf' || sub === 'dm3') return `ssrecall_ex scene_${s.bank === 'b' ? 'b' : 'a'} ${swNum(s.scene, 0, 100, 'Scene number')}`;
        const t = String(s.scene ?? '').trim();      // RIVAGE PM and DM7 take the scene as text, "5.00"
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) throw new Error('Scene number like 5 or 5.00');
        return `ssrecallt_ex ${sub === 'pm' ? 'MIXER:Lib/Scene' : 'scene_' + (s.bank === 'b' ? 'b' : 'a')} "${/\./.test(t) ? t : t + '.00'}"`;
      }
      case 'level': { st(); const db = auDb(s.lvl); return `set MIXER:Current/${s.strip}/Fader/Level ${n()} 0 ${db <= -100 ? -32768 : Math.round(db * 100)}`; }
      case 'mute': case 'unmute': {
        st();
        if (s.strip === 'mg') return `set MIXER:Current/${sub === 'dm3' || sub === 'dm7' ? 'MuteGrpCtrl' : 'MuteMaster'}/On ${n()} 0 ${s.act === 'mute' ? 1 : 0}`;
        return `set MIXER:Current/${s.strip}/Fader/On ${n()} 0 ${s.act === 'mute' ? 0 : 1}`;      // channel ON = not muted
      }
      case 'custom': return auText(s.cmd, 'Type the RCP line, e.g. set MIXER:Current/InCh/Fader/On 0 0 1');
      default: throw new Error('Choose an action');
    }
  }
  // OSC messages: [address, args] (args in the OSC step's text form). DiGiCo and Midas / X32.
  function digiMsg(s) {
    const n = () => auNum(s);
    switch (s.act) {
      case 'snapnext': return ['/Snapshots/Fire_Next_Snapshot', ''];
      case 'snapprev': return ['/Snapshots/Fire_Prev_Snapshot', ''];
      case 'snaprecall': return [`/Snapshots/Recall_Snapshot/${swNum(s.num, 0, 9999, 'Snapshot number')}`, ''];
      case 'level': { auStrip(s); const db = auDb(s.lvl); return [`/${s.strip}/${n()}/fader`, `f:${db <= -100 ? -150 : db}`]; }
      case 'mute': case 'unmute': { auStrip(s); return [`/${s.strip}/${n()}/mute`, `f:${s.act === 'mute' ? 1 : 0}`]; }
      case 'macro': return ['/Macros/Buttons/press', `i:${swNum(s.num, 0, 255, 'Macro button')}`];
      case 'custom': return oscCustom(s);
      default: throw new Error('Choose an action');
    }
  }
  function oscCustom(s) {
    const c = String(s.cmd || '').trim();
    if (c[0] !== '/') throw new Error('Type an OSC address that starts with /, e.g. /ch/01/mix/fader 0.75');
    const m = /^(\S+)\s*([\s\S]*)$/.exec(c); return [m[1], m[2].trim()];
  }
  // Behringer's X32 faders go 0–1 in four steps; Midas M32 uses the same OSC. These are the module's formulas for dB -> 0..1.
  const x32Float = (d) => (d < -60 ? (d + 90) / 480 : d < -30 ? (d + 70) / 160 : d < -10 ? (d + 50) / 80 : (d + 30) / 40);
  function x32Msg(s) {
    const pad = (n) => String(n).padStart(2, '0'), n = () => auNum(s);
    const base = () => { auStrip(s); const k = s.strip, i = n(); return k === 'st' || k === 'm' ? `/main/${k}` : k === 'dca' ? `/dca/${i}` : k === 'mg' ? '' : `/${k}/${pad(i)}`; };
    switch (s.act) {
      case 'scene': return ['/-action/goscene', `i:${swNum(s.num, 0, 99, 'Scene number')}`];
      case 'snippet': return ['/-action/gosnippet', `i:${swNum(s.num, 0, 99, 'Snippet number')}`];
      case 'cue': return ['/-action/gocue', `i:${swNum(s.num, 0, 99, 'Cue number')}`];
      case 'level': { const b = base(), db = auDb(s.lvl), f = db <= -90 ? 0 : Math.min(1, Math.max(0, x32Float(db))); if (s.strip === 'mg') throw new Error('A mute group has no fader'); return [s.strip === 'dca' ? `${b}/fader` : `${b}/mix/fader`, `f:${Math.round(f * 10000) / 10000}`]; }
      case 'mute': case 'unmute': {
        const mute = s.act === 'mute';
        if (s.strip === 'mg') { auStrip(s); return [`/config/mute/${n()}`, `i:${mute ? 1 : 0}`]; }
        const b = base(); return [s.strip === 'dca' ? `${b}/on` : `${b}/mix/on`, `i:${mute ? 0 : 1}`];      // "on" = not muted
      }
      case 'custom': return oscCustom(s);
      default: throw new Error('Choose an action');
    }
  }
  // Allen & Heath MIDI: bytes sent over TCP. N = the console's MIDI base channel (0-based in the status byte).
  const AH_SQ_NRPN = { inputChannel: 0x0000, lr: 0x0044, mix: 0x0045, group: 0x0030, matrix: 0x0055, fxSend: 0x0051, fxReturn: 0x003c, dca: 0x0100, muteGroup: 0x0200 };      // MSB << 7 | LSB, then + strip index
  const AH_DL = { input: [0, 0x00], group: [1, 0x00], aux: [2, 0x00], matrix: [3, 0x00], dca: [4, 0x36], muteGroup: [4, 0x4e] };      // [MIDI channel offset, first note]
  function ahBytes(s, d) {
    const ch = clamp(Math.round(Number(d && d.midiCh) || 1), 1, 16) - 1, M = AU_MODELS[s.model], hx = (a) => a.map((b) => b.toString(16).padStart(2, '0')).join(' ');
    switch (s.act) {
      case 'scene': {
        const sc = swNum(s.scene, 1, M.scenes, 'Scene number') - 1;      // Bank Select (controller 0) = scene div 128, then Program Change = scene mod 128
        return hx([0xb0 | ch, 0x00, sc >> 7, 0xc0 | ch, sc & 0x7f]);
      }
      case 'mute': case 'unmute': {
        const mute = s.act === 'mute', i = auNum(s) - 1;
        if (M.fam === 'ahsq') {      // SQ: NRPN (MSB, LSB), data MSB 0, data LSB 1 = mute on
          const nrpn = AH_SQ_NRPN[s.strip] + i, B = 0xb0 | ch;
          return hx([B, 0x63, (nrpn >> 7) & 0x7f, B, 0x62, nrpn & 0x7f, B, 0x06, 0x00, B, 0x26, mute ? 1 : 0]);
        }
        const [co, no] = AH_DL[s.strip]; const note = no + i;      // dLive: Note On, velocity 7F = mute on, 3F = mute off
        return hx([0x90 | (ch + co), note, mute ? 0x7f : 0x3f, note, 0x00]);
      }
      case 'custom': {
        const t = auText(s.cmd, 'Type the MIDI bytes in hex, e.g. B0 00 00 C0 04'), toks = t.replace(/0x/gi, ' ').split(/[^0-9a-fA-F]+/).filter(Boolean);
        if (!toks.length || toks.some((x) => x.length !== 2)) throw new Error('MIDI bytes are pairs of hex digits, e.g. B0 00 00 C0 04');
        return hx(toks.map((x) => parseInt(x, 16)));
      }
      default: throw new Error('Choose an action');
    }
  }
  function auEmber(s) {
    return { path: auText(s.path, 'Type the Ember+ path of the parameter (as shown in an Ember+ viewer, e.g. 1.2.3)'), value: auText(s.value, 'Type the value (a number, true / false, or text)') };
  }
  function auTargets(s) {
    const M = AU_MODELS[s.model];
    if (!M) throw new Error('Choose the console type');
    const list = s.dev === '*' || !s.dev ? liveHosts(auOf(s.model)) : S.devices.au.filter((d) => d.id === s.dev && ipOk(d.ip));
    if (!list.length) throw new Error(s.dev === '*' || !s.dev ? `No ${M.brand} console of this type set — open Devices ▸ Audio consoles` : 'That console was removed or has no IP — open Devices');
    return list;
  }
  function auLine(s) {               // what the step sends, as text (step summary)
    const f = auYamFam(s);
    if (f === 'yrcp') return yamLine(s);
    if (f === 'digico') { const [a, g] = digiMsg(s); return g ? `${a} ${g.replace(/^[if]:/, '')}` : a; }
    if (f === 'x32') { const [a, g] = x32Msg(s); return g ? `${a} ${g.replace(/^[if]:/, '')}` : a; }
    if (f === 'ember') { const e = auEmber(s); return `${e.path} = ${e.value}`; }
    return ahBytes(s, null).toUpperCase();
  }
  function expandAudio(s) {
    const f = auYamFam(s);
    if (!auActs(s)[s.act]) throw new Error('Choose an action');
    let make;
    if (f === 'yrcp') { const line = yamLine(s); make = (d) => [{ type: 'tcp', yrcp: true, host: d.ip, port: d.port, payload: line, fmt: 'text', eol: 'lf', readMs: 300 }]; }
    else if (f === 'digico' || f === 'x32') { const [address, args] = f === 'digico' ? digiMsg(s) : x32Msg(s); make = (d) => [{ type: 'osc', host: d.ip, port: d.port, address, args }]; }
    else if (f === 'ember') { const e = auEmber(s); make = (d) => [{ type: 'ember', host: d.ip, port: d.port, path: e.path, value: e.value, timeout: 5000 }]; }
    else make = (d) => [{ type: 'tcp', host: d.ip, port: d.port, payload: ahBytes(s, d), fmt: 'hex', eol: 'none', readMs: 0 }];
    return auTargets(s).map((d) => ({ host: hostName(d), steps: make(d) }));
  }

  // ---- Custom devices: anything not built in. The user gives IP, port, protocol and a list of named commands.
  const CUSTOM_PROTOS = { tcp: 'TCP', udp: 'UDP', osc: 'OSC (UDP)', http: 'HTTP' };
  const customCmd = (d, cmdId) => d && d.cmds.find((c) => c.id === cmdId);
  function customStep(d, c) {          // one custom command -> a plain network step
    const data = String(c.data || '');
    if (d.proto === 'osc') {
      const m = /^\s*(\S+)\s*([\s\S]*)$/.exec(data);
      if (!m || m[1][0] !== '/') throw new Error('OSC command: address first, then arguments, e.g. /cue/1/go 1');
      return { type: 'osc', host: d.ip, port: d.port, address: m[1], args: m[2].trim() };
    }
    if (d.proto === 'http') {
      const lines = data.split(/\r?\n/), first = (lines.shift() || '').trim();
      const m = /^(GET|POST|PUT|PATCH|DELETE)\s+(\S*)$/i.exec(first);
      const method = m ? m[1].toUpperCase() : 'GET', target = m ? m[2] : first;
      const url = /^https?:\/\//i.test(target) ? target : `http://${d.ip}:${d.port}${target.startsWith('/') ? '' : '/'}${target}`;
      const body = lines.join('\n').trim();
      return { type: 'http', method, url, headers: /^[[{]/.test(body) ? 'Content-Type: application/json' : '', body };
    }
    return { type: d.proto === 'udp' ? 'udp' : 'tcp', host: d.ip, port: d.port, payload: data, fmt: d.fmt, eol: d.eol, readMs: d.proto === 'tcp' ? d.readMs : 0 };
  }
  function expandCustom(s) {
    const d = S.devices.custom.find((x) => x.id === s.dev);
    if (!d) throw new Error('Choose a custom device — open Devices ▸ Custom');
    if (!ipOk(d.ip)) throw new Error(`${d.name || 'That device'} has no IP — open Devices`);
    if (!d.on) throw new Error(`${d.name || 'That device'} is switched off in Devices`);
    const c = customCmd(d, s.cmd);
    if (!c) throw new Error('Choose a command (add commands in Devices ▸ Custom)');
    return [{ host: hostName(d), steps: [customStep(d, c)] }];
  }
  // -> null (not a device step) or [{ host, steps:[…] }]
  function expandDeviceStep(s, verify) {
    if (s.type === 'watchout') return expandWatchout(s, verify);
    if (s.type === 'resolume') return oscLanes(resHosts(), S.devices.res.port, resFade(s, resMsgs(s)));
    if (s.type === 'hive') return oscLanes(hiveHosts(s.dev), S.devices.hive.port, hiveMsgs(s));
    if (s.type === 'vmix') { const line = vmixLine(s); return vmixHosts().map((h) => ({ host: hostName(h), steps: [{ type: 'tcp', raw: true, vmix: true, host: h.ip, port: S.devices.vmix.port, payload: line + '\r\n', readMs: 1500, timeout: 2500 }] })); }
    if (s.type === 'millumin') return oscLanes(milHosts(), S.devices.mil.port, resFade(s, milMsgs(s), MIL_VALUE_ACTS));
    if (s.type === 'stagewall') return oscLanes(stwHosts(), S.devices.stw.port, resFade(s, stwMsgs(s), STW_VALUE_ACTS));
    if (s.type === 'kommander') { const msg = komMsg(s); return komHosts().map((h) => ({ host: hostName(h), steps: [{ type: 'kommander', host: h.ip, port: S.devices.kom.port, msg, timeout: 3000 }] })); }
    if (s.type === 'companion') { const c = compStepErr(s); return [{ host: c.label || 'Companion', steps: [{ type: 'companion', conn: c.id, act: s.act, opts: s.opts || {}, timeout: 5000 }] }]; }
    if (s.type === 'switcher') return expandSwitcher(s);
    if (s.type === 'console') return expandConsole(s);
    if (s.type === 'audio') return expandAudio(s);
    if (s.type === 'custom') return expandCustom(s);
    if (s.type === 'pjlink' && s.dev) return pjTargets(s).map((p) => ({ host: hostName(p), steps: [{ type: 'pjlink', host: p.ip, port: p.port, password: p.password, cls: s.cls, command: s.command, timeout: s.timeout }] }));
    return null;
  }
  async function runLanes(lanes) {
    const results = await Promise.all(lanes.map(async (lane) => {
      let last = { ok: true, info: '' };
      for (const st of lane.steps) {
        if (st.type === 'wait') { await sleep(st.ms); continue; }
        last = await window.native.cmdRun(st);
        if (!last.ok) break;
      }
      const lst = lane.steps[lane.steps.length - 1];
      return { host: lane.host, kind: lst.lw3 ? 'lw3' : lst.nsh ? 'nsh' : lst.vmix ? 'vmix' : lst.type, ...last };
    }));
    const bad = results.filter((r) => !r.ok);
    const okList = results.filter((r) => r.ok).map((r) => r.host);
    if (bad.length) return { ok: false, info: bad.map((r) => `${r.host}: ${r.info}`).join(' · ') + (okList.length ? ` · ok: ${okList.join(', ')}` : '') };
    const one = results.length === 1 && ['pjlink', 'lw3', 'nsh', 'coex', 'awj', 'vmix', 'kommander', 'companion'].includes(results[0].kind) && results[0].info ? ' · ' + results[0].info : '';
    return { ok: true, info: `→ ${okList.join(', ')}${one}` };
  }
  function deviceSummary(s) {          // one line under a device step: where it will go
    try {
      if (s.type === 'pjlink' && !s.dev) return '';
      const lanes = expandDeviceStep(s, false);
      if (!lanes) return '';
      const via = s.type === 'watchout' ? (s.act === 'restart' ? 'port 3017' : s.act === 'cueset' || woProtoOf(s) === 'http' ? 'HTTP 3019' : 'WO6 · TCP 3040')
        : s.type === 'resolume' ? `OSC ${S.devices.res.port}` : s.type === 'hive' ? `OSC ${S.devices.hive.port}`
        : s.type === 'vmix' ? `TCP ${S.devices.vmix.port} · ${vmixLine(s)}` : s.type === 'millumin' ? `OSC ${S.devices.mil.port} · ${lanes[0].steps.find((x) => x.type === 'osc').address}` : s.type === 'stagewall' ? `OSC ${S.devices.stw.port} · ${lanes[0].steps.find((x) => x.type === 'osc').address}` : s.type === 'kommander' ? `WebSocket ${S.devices.kom.port} · ${komMsg(s).KommanderMsg.replace(/^KommanderMsg_/, '')}` : s.type === 'companion' ? `Companion module · ${compActName(compStepErr(s), s.act)}`
        : s.type === 'switcher' ? SW_MODELS[s.model].via
        : s.type === 'console' ? `${LX_MODELS[s.model].via} · ${lxLine(s)}`
        : s.type === 'audio' ? `${AU_MODELS[s.model].via} · ${auLine(s)}`
        : s.type === 'custom' ? (() => { const st = lanes[0].steps[0]; return st.type === 'http' ? `${st.method} ${st.url}` : st.type === 'osc' ? `OSC ${st.port} · ${st.address}${st.args ? ' ' + st.args : ''}` : `${st.type.toUpperCase()} ${st.port} · ${String(st.payload).slice(0, 40)}`; })()
        : 'PJLink';
      return { ok: true, text: `→ ${lanes.map((l) => l.host).join(', ')}  ·  ${via}` };
    } catch (err) { return { ok: false, text: err.message }; }
  }

  // ---- Devices drawer
  const PJSCAN = { pw: 'panasonic', busy: false, res: null, err: '' };      // Devices ▸ Projectors ▸ Scan (default password: Panasonic factory setting)
  const pjKnown = (ip) => S.devices.pj.some((p) => p.ip === ip);
  function pjScanHtml() {
    if (PJSCAN.busy) return '<div class="devres muted">Scanning the network for PJLink projectors (port 4352)… this takes a few seconds.</div>';
    if (PJSCAN.err) return `<div class="devres bad">✗ ${esc(PJSCAN.err)}</div>`;
    const R = PJSCAN.res;
    if (!R) return '';
    const where = R.nets.map((n) => `${n.address} (${n.count} addresses)`).join(', ') || 'no network found';
    if (!R.found.length) return `<div class="devres muted">No PJLink projectors found on ${esc(where)}. Check that the projectors are on, on the same network, and have PJLink / network standby turned on.</div>`;
    return `<div class="devres muted">Found ${R.found.length} on ${esc(where)}:</div>
      <div class="pjlist">${R.found.map((r, n) => {
        const title = r.name || [r.maker, r.model].filter(Boolean).join(' ') || 'PJLink projector';
        const info = [r.maker, r.model].filter(Boolean).join(' '), state = r.ok ? `class ${r.cls}${r.power ? ' · ' + r.power : ''}${r.auth ? ' · password ok' : ''}` : r.error;
        return `<div class="pjfound${r.ok ? '' : ' bad'}" data-sn="${n}">
          <span class="pjf-main"><b>${esc(title)}</b><small>${esc(r.ip)}${info && info !== title ? ' · ' + esc(info) : ''} · ${esc(state)}</small></span>
          ${pjKnown(r.ip) ? '<span class="muted small">Added</span>' : '<button class="btn small" data-dva="scanadd">＋ Add</button>'}
        </div>`; }).join('')}</div>`;
  }
  function pjAddFound(r) {
    if (pjKnown(r.ip)) return;
    const name = r.name || [r.maker, r.model].filter(Boolean).join(' ') || `Projector ${S.devices.pj.length + 1}`;
    S.devices.pj.push({ id: mkid(), name: name.slice(0, 40), ip: r.ip, on: true, port: r.port || 4352, password: r.auth ? (r.password || PJSCAN.pw) : '' });
  }
  async function pjScan() {
    if (PJSCAN.busy) return;
    PJSCAN.busy = true; PJSCAN.err = ''; renderDevices();
    try { PJSCAN.res = await window.native.pjScan(Object.assign({ password: PJSCAN.pw }, E.pjScanTest || {})); }
    catch (err) { PJSCAN.err = String(err.message || err); PJSCAN.res = null; }
    PJSCAN.busy = false; renderDevices();
  }
  // ---- Devices ▸ Find devices: Art-Net (ArtPoll) and port-check scan for media servers / switchers (devscan.js)
  const DSCAN = { busy: false, res: null, err: '' };
  const dsList = (f) => (f.kind === 'wodir' ? S.devices.wo.directors : f.kind === 'wonode' ? S.devices.wo.nodes : f.kind === 'vmix' ? S.devices.vmix.pcs : S.devices.sw);
  const dsKnown = (f) => dsList(f).some((h) => h.ip === f.ip && (f.kind !== 'sw' || h.model === f.model));
  function dsAdd(f) {
    if (dsKnown(f)) return;
    const list = dsList(f), base = f.kind === 'wodir' ? 'Director' : f.kind === 'wonode' ? 'Node' : f.kind === 'vmix' ? 'vMix' : (SW_MODELS[f.model] || {}).short || 'Switcher';
    const h = { id: mkid(), name: (list.length ? `${base} ${list.length + 1}` : base).slice(0, 40), ip: f.ip, on: true };
    if (f.kind === 'sw') Object.assign(h, { model: f.model, port: SW_MODELS[f.model].port });
    list.push(h);
  }
  function dsScanHtml() {
    if (DSCAN.busy) return '<div class="devres muted">Searching this computer\'s networks (Art-Net poll + port check)… this can take up to a minute on a large network.</div>';
    if (DSCAN.err) return `<div class="devres bad">✗ ${esc(DSCAN.err)}</div>`;
    const R = DSCAN.res;
    if (!R) return '';
    const where = R.nets.map((n) => `${n.address} (${n.count} addresses)`).join(', ') || 'no network found';
    const rows = R.found.map((f, n) => `<div class="pjfound" data-sn="${n}">
          <span class="pjf-main"><b>${esc(f.label)}</b><small>${esc(f.ip)} · probably · ${esc(f.note)}</small></span>
          ${dsKnown(f) ? '<span class="muted small">Added</span>' : '<button class="btn small" data-dva="dsadd">＋ Add</button>'}
        </div>`).join('');
    const art = R.artnet.map((a) => `<div class="pjfound">
          <span class="pjf-main"><b>${esc(a.longName || a.name || 'Art-Net node')}</b><small>${esc(a.ip)} · Art-Net${a.name && a.longName && a.name !== a.longName ? ' · ' + esc(a.name) : ''}${a.mac ? ' · ' + esc(a.mac) : ''} · maker code ${esc(a.oem)}${a.report ? ' · ' + esc(a.report) : ''}</small></span>
        </div>`).join('');
    return `<div class="devres muted">Searched ${esc(where)}. Port check: ${R.found.length ? R.found.length + ' found' : 'nothing found'}. Art-Net: ${R.artnet.length ? R.artnet.length + ' found' : 'nothing answered'}.${R.found.length || R.artnet.length ? '' : ' Check that the devices are on, on the same network, and not blocked by a firewall.'}</div>
      ${rows || art ? `<div class="pjlist">${rows}${art}</div>` : ''}
      ${R.found.length ? '<p class="hint">“Probably” = the maker\'s control port answered, which does not prove it is that device. After adding, use Test connection in its group.</p>' : ''}`;
  }
  async function devScan() {
    if (DSCAN.busy) return;
    DSCAN.busy = true; DSCAN.err = ''; renderDevices();
    try { DSCAN.res = await window.native.devScan(Object.assign({}, E.devScanTest || {})); }
    catch (err) { DSCAN.err = String(err.message || err); DSCAN.res = null; }
    DSCAN.busy = false; renderDevices();
  }
  const devOpen = {};                  // which Devices groups are folded closed (all open by default)
  const CUSTOM_HINT = {
    tcp: { ph: 'e.g. PLAY\\r or POWER ON', hint: 'Each command is sent as one message over a TCP connection. Text understands \\r \\n \\t \\xHH; hex takes bytes like 01 0A FF.' },
    udp: { ph: 'e.g. GO or 7E 00 01', hint: 'Each command is sent as one UDP packet. Text understands \\r \\n \\t \\xHH; hex takes bytes like 01 0A FF.' },
    osc: { ph: 'e.g. /cue/1/go 1', hint: 'OSC address first, then arguments: 1 (int) 0.5 (float) "text", or typed i:1 f:1 s:7.' },
    http: { ph: 'e.g. GET /api/play', hint: 'First line: method and path, e.g. GET /api/play or POST /api/cue (paths go to http://IP:port; a full http:// URL also works). Lines after it are the body; JSON bodies get Content-Type: application/json.' }
  };
  // Devices window layout: a list of sections with counts on the left, the chosen section on the right (every field, button and handler is the old one;
  // only the arrangement changed). devSel is the section being shown; it is kept while the window is rebuilt after an edit.
  let devSel = 'media';
  // Every device block in Devices folds open / closed the same way: each titled section (WATCHOUT, Resolume, Hive, PJLink… ) and every custom
  // device card you add. A small arrow on the title (click, Enter or Space); the state is remembered while the app runs; folded, the title
  // shows a short count. Look only: the fields inside are the same elements, just hidden, so nothing about saving or testing changes.
  const devSecOpen = {};
  function devCollapse(body) {
    const finish = (box, head, key, summary) => {
      const content = document.createElement('div'); content.className = 'dsec-body';
      while (head.nextSibling) content.appendChild(head.nextSibling);
      box.appendChild(content); box.classList.add('dsec'); box.dataset.dkey = key;
      head.classList.add('dsec-h'); head.setAttribute('role', 'button'); head.tabIndex = 0;
      head.dataset.sum = summary;      // shown by CSS when folded
      const closed = devSecOpen[key] === false;
      box.classList.toggle('collapsed', closed); head.setAttribute('aria-expanded', String(!closed));
    };
    body.querySelectorAll('.devgrp-body > section').forEach((sec) => {
      const h = sec.firstElementChild; if (!h || h.tagName !== 'H4' || sec.classList.contains('dsec')) return;
      const n = sec.querySelectorAll('.devrow[data-kind]').length;
      finish(sec, h, 'sec:' + sec.closest('.devgrp').dataset.grp + ':' + h.textContent.trim(), n ? (n === 1 ? '1 device' : n + ' devices') : '');
    });
    body.querySelectorAll('.cdev').forEach((c) => {
      if (c.classList.contains('dsec')) return;
      const v = (k) => { const e = c.querySelector(`[data-cd="${k}"]`); return e ? (e.tagName === 'SELECT' ? e.options[e.selectedIndex].text : e.value) : ''; };
      const h = document.createElement('div'); c.prepend(h);
      h.insertAdjacentHTML('afterbegin', `<b>${esc(v('name') || 'Custom device')}</b>`);
      finish(c, h, 'cdev:' + c.dataset.cn, [v('proto'), v('ip') ? v('ip') + (v('port') ? ':' + v('port') : '') : ''].filter(Boolean).join(' · '));
    });
  }
  function devSecToggle(h) {
    const box = h.closest('.dsec'); if (!box) return;
    const closed = !box.classList.contains('collapsed');
    box.classList.toggle('collapsed', closed); h.setAttribute('aria-expanded', String(!closed)); devSecOpen[box.dataset.dkey] = !closed;
  }
  // macOS look: each device is a card (status dot, name · product, IP, Edit). Edit opens the device's own fields right under it, headed
  // "SELECTED · name". A product's settings and help (protocol, ports, set-up notes) fold into "Settings and help". The fields are the
  // same elements, only moved inside the same Devices body, so every edit, test and save works exactly as before.
  let devMacSel = '';
  const devMacSet = {};
  function devMacCards(body) {
    body.querySelectorAll('.dsec-body').forEach((sb) => {
      if (sb.dataset.mac) return; sb.dataset.mac = '1';
      // settings blocks: runs of children with no device rows / add buttons in them
      const kids = [...sb.children], blocks = []; let cur = [];
      for (const k of kids) { if (k.classList.contains('devsub') && cur.length) { blocks.push(cur); cur = []; } cur.push(k); }
      if (cur.length) blocks.push(cur);
      const settings = [];
      for (const b of blocks) {
        const dev = b.some((k) => k.matches('.devrow[data-kind], .devacts, .pad0, .devres, .devscan, .cdev') || k.querySelector('.devrow[data-kind], .devacts, .devres'));
        if (dev) b.filter((k) => k.matches('p.hint')).forEach((k) => settings.push(k)); else settings.push(...b);
      }
      if (settings.length) {
        const key = sb.parentNode.dataset.dkey || '', d = document.createElement('details'); d.className = 'msettings'; d.open = !!devMacSet[key];
        d.innerHTML = '<summary>Settings and help</summary>'; settings.forEach((k) => d.appendChild(k)); sb.prepend(d);
        d.addEventListener('toggle', () => { devMacSet[key] = d.open; });
      }
    });
    body.querySelectorAll('.devrow[data-kind]').forEach((row) => {
      if (row.classList.contains('sub') || (row.previousElementSibling && row.previousElementSibling.classList.contains('mdcard'))) return;   // a switcher / console's second row belongs to the same device: one card
      const key = row.dataset.kind + ':' + row.dataset.n, rows = devMacRows(body, key), v = (sel) => { const e = rows.map((r) => r.querySelector(sel)).find(Boolean); return e ? (e.tagName === 'SELECT' ? (e.options[e.selectedIndex] || {}).text || '' : e.value) : ''; };
      const sec = row.closest('.dsec'), product = sec ? (sec.querySelector('.dsec-h') || {}).textContent || '' : '';
      const on = (row.querySelector('[data-dv="on"]') || {}).checked;
      const name = v('[data-dv="name"]') || 'Unnamed', ip = v('[data-dv="ip"]'), port = v('[data-dv="port"]'), model = v('[data-dv="model"]');
      const card = document.createElement('div'); card.className = 'mdcard' + (key === devMacSel ? ' sel' : ''); card.dataset.mk = key; card.tabIndex = 0;
      card.innerHTML = `<i class="mddot${on ? ' on' : ''}" title="${on ? 'Commands go to this one' : 'Switched off: no commands go to it'}"></i><div class="mdtxt"><b>${esc(name)} · ${esc(model || product.trim())}</b><small>${esc(ip || 'No IP address yet')}${port ? ' · port ' + esc(port) : ''}</small></div><button type="button" class="btn small" data-mdedit>${key === devMacSel ? 'Done' : 'Edit'}</button>`;
      row.before(card);
      rows.forEach((r) => r.classList.toggle('mdopen', key === devMacSel));
      if (key === devMacSel) row.dataset.mdsel = 'SELECTED · ' + name;
    });
  }
  const devMacRows = (body, key) => { const [k, n] = key.split(':'); return [...body.querySelectorAll(`.devrow[data-kind="${k}"][data-n="${n}"]`)]; };
  function devMacPick(card) {
    const k = card.dataset.mk; devMacSel = devMacSel === k ? '' : k;
    const body = $('#devBody');
    body.querySelectorAll('.mdcard').forEach((c) => { const sel = c.dataset.mk === devMacSel; c.classList.toggle('sel', sel); const b = c.querySelector('[data-mdedit]'); if (b) b.textContent = sel ? 'Done' : 'Edit';
      const rows = devMacRows(body, c.dataset.mk); rows.forEach((r) => r.classList.toggle('mdopen', sel)); if (sel && rows[0]) rows[0].dataset.mdsel = 'SELECTED · ' + ((c.querySelector('b') || {}).textContent || '').split(' · ')[0]; });
    const r = devMacSel && body.querySelector('.devrow.mdopen [data-dv="name"]'); if (r) r.focus({ preventScroll: true });
  }
  function devLayout() {
    const body = $('#devBody'); if (!body) return;
    const groups = [...body.querySelectorAll(':scope > .devgrp')]; if (!groups.length) return;
    if (!groups.some((g) => g.dataset.grp === devSel)) devSel = groups[0].dataset.grp;
    groups.forEach((g) => { g.open = true; g.classList.toggle('dvsel', g.dataset.grp === devSel); });
    const nav = document.createElement('nav'); nav.className = 'dvnav'; nav.setAttribute('aria-label', 'Sections');
    nav.innerHTML = '<div class="dvnav-h">Sections</div>' + groups.map((g) => {
      const n = /^\d+/.exec((g.querySelector(':scope > summary small') || {}).textContent || '');
      return `<button type="button" data-dvsec="${g.dataset.grp}" class="${g.dataset.grp === devSel ? 'on' : ''}" aria-current="${g.dataset.grp === devSel}"><span>${esc(g.querySelector(':scope > summary span').textContent)}</span>${n ? `<small>${n[0]}</small>` : ''}</button>`;
    }).join('');
    body.prepend(nav); body.classList.add('dvlay');
    devCollapse(body);
    if (document.documentElement.dataset.flavor === 'mac') devMacCards(body);
  }
  function renderDevices(target) {
    const old = !target && $('#devBody .devgrp.dvsel'), st = old ? old.scrollTop : 0;
    renderDevicesInto(target);
    if (!target) { devLayout(); const g = $('#devBody .devgrp.dvsel'); if (g) g.scrollTop = st; dmRefreshPane(); }
  }
  function compDevHtml() {
    const D = S.devices.comp, esc2 = window.SCComp.esc;
    const mods = D.mods.map((m) => `<div class="devrow compmod" data-mid="${esc2(m.id)}"><b>${esc2(m.name)}</b><span class="muted small">${esc2([m.manufacturer, m.version ? 'v' + m.version : ''].filter(Boolean).join(' · '))}</span>${m.supported ? '' : `<span class="compst bad">● ${esc2(m.why)}</span>`}<span class="spacer"></span><button class="ibtn" data-ca="moddel" title="Remove this module from the list (the files stay where they are)">✕</button></div>`).join('') || '<div class="muted small pad0">No module added yet.</div>';
    const conns = D.conns.map((c, n) => {
      const [k, t] = compStatusOf(c), st = COMP.st[c.id], fields = st ? st.fields : [];
      COMP.sig[c.id] = JSON.stringify(fields.map((f) => [f.id, f.type, f.label, (f.choices || []).length]));
      return `<div class="ccon" data-cn="${n}">
        <div class="devrow">
          <label class="check" title="Run this connection"><input type="checkbox" data-kx="on"${c.on ? ' checked' : ''}></label>
          <input type="text" data-kx="label" value="${esc2(c.label)}" placeholder="Name" spellcheck="false" class="dv-name">
          <select data-kx="mod" aria-label="Module">${D.mods.map((m) => `<option value="${esc2(m.id)}"${m.id === c.mod ? ' selected' : ''}>${esc2(m.name)}</option>`).join('')}${D.mods.some((m) => m.id === c.mod) ? '' : `<option value="${esc2(c.mod)}" selected>${esc2(c.mod)} (not added)</option>`}</select>
          <button class="ibtn" data-ca="log" title="Show what the module has written to its log">≡</button>
          <button class="ibtn" data-ca="condel" title="Remove this connection">✕</button>
        </div>
        <div class="compst ${k}" data-compst="${esc2(c.id)}" title="${esc2(t + compCounts(c))}">● ${esc2(t + compCounts(c))}</div>
        <div class="sgrid ccfg" data-ccfg="${esc2(c.id)}">${fields.length ? window.SCComp.configHtml(fields, c) : `<div class="muted small">${c.on ? 'Waiting for the module to list its settings…' : 'Switch the connection on to see its settings.'}</div>`}</div>
        <pre class="complog hidden" data-clog="${esc2(c.id)}"></pre>
      </div>`;
    }).join('') || '<div class="muted small pad0">No connection yet. Add a module first, then a connection from it.</div>';
    return `<section>
        <h4>Modules</h4>
        <div class="compmods">${mods}</div>
        <div class="devacts"><button class="btn small" data-ca="addmod" data-kind="folder">＋ Add module folder…</button><button class="btn small" data-ca="addmod" data-kind="file">＋ Add module package (.tgz)…</button></div>
        <div class="devres muted" data-res="compmod"></div>
        <p class="hint">A Companion module is the program Bitfocus Companion uses to control one kind of device. Add its folder (the one that holds <b>companion/manifest.json</b>, with its program files already built) or its <b>.tgz</b> package. Works with modules for Companion's module API 1.x and 2.x.</p>
      </section>
      <section>
        <h4>Connections</h4>
        ${conns}
        <div class="devacts"><button class="btn small" data-ca="conadd"${D.mods.some((m) => m.supported) ? '' : ' disabled'}>＋ Add connection</button></div>
        <p class="hint">A connection is one device (or one copy of the module) with its own settings, which come from the module. Its actions appear as <b>Companion module action</b> when you add a step, and its presets appear in <b>Insert preset</b> under Companion. <b>Not supported yet:</b> feedbacks and variables, $(variable) text in options, searching for devices on the network, and settings that only show under a condition (all settings are always shown). <b>Not tried with real devices yet.</b></p>
      </section>`;
  }
  function renderDevicesInto(target) {
    const D = S.devices, el = target || $('#devBody');
    if (!el) return;
    const rows = (kind, list, extra) => list.map((h, n) => `
      <div class="devrow" data-kind="${kind}" data-n="${n}">
        <label class="check" title="Send to this one"><input type="checkbox" data-dv="on"${h.on ? ' checked' : ''}></label>
        <input type="text" data-dv="name" value="${esc(h.name)}" placeholder="Name" spellcheck="false" class="dv-name">
        <input type="text" data-dv="ip" value="${esc(h.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
        ${extra ? extra(h) : ''}
        <button class="ibtn" data-dva="del" title="Remove">✕</button>
      </div>`).join('') || '<div class="muted small pad0">None yet.</div>';
    const grp = (key, title, sub, inner) => `
      <details class="devgrp g-${key}" data-grp="${key}"${devOpen[key] !== false ? ' open' : ''}>
        <summary><span>${title}</span><small class="muted">${sub}</small></summary>
        <div class="devgrp-body">${inner}</div>
      </details>`;
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const nMedia = D.wo.directors.length + D.wo.nodes.length + D.res.pcs.length + D.hive.queens.length + D.vmix.pcs.length + D.mil.pcs.length + D.stw.pcs.length + D.kom.pcs.length;
    const swRows = D.sw.map((h, n) => `
      <div class="devrow" data-kind="sw" data-n="${n}">
        <label class="check" title="Send to this one"><input type="checkbox" data-dv="on"${h.on ? ' checked' : ''}></label>
        <input type="text" data-dv="name" value="${esc(h.name)}" placeholder="Name" spellcheck="false" class="dv-name">
        <input type="text" data-dv="ip" value="${esc(h.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
        <input type="number" data-dv="port" value="${h.port}" min="1" max="65535" title="Port (${SW_MODELS[h.model].via})" class="dv-port">
        <button class="ibtn" data-dva="del" title="Remove">✕</button>
      </div>
      <div class="devrow sub" data-kind="sw" data-n="${n}">
        <select data-dv="model" aria-label="Switcher type">${Object.entries(SW_MODELS).map(([k, m]) => `<option value="${k}"${h.model === k ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
        <span class="muted small">${esc(SW_MODELS[h.model].via)}</span>
      </div>`).join('') || '<div class="muted small pad0">None yet.</div>';
    const lxRows = D.lx.map((h, n) => `
      <div class="devrow" data-kind="lx" data-n="${n}">
        <label class="check" title="Send to this one"><input type="checkbox" data-dv="on"${h.on ? ' checked' : ''}></label>
        <input type="text" data-dv="name" value="${esc(h.name)}" placeholder="Name" spellcheck="false" class="dv-name">
        <input type="text" data-dv="ip" value="${esc(h.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
        <input type="number" data-dv="port" value="${h.port}" min="1" max="65535" title="Port (${LX_MODELS[h.model].via})" class="dv-port">
        <button class="ibtn" data-dva="del" title="Remove">✕</button>
      </div>
      <div class="devrow sub" data-kind="lx" data-n="${n}">
        <select data-dv="model" aria-label="Console type">${Object.entries(LX_MODELS).map(([k, m]) => `<option value="${k}"${h.model === k ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
        <span class="muted small">${esc(LX_MODELS[h.model].via)}</span>
        ${h.model === 'ma2' ? `<input type="text" data-dv="user" value="${esc(h.user)}" placeholder="User" title="grandMA2 user name (Setup ▸ Console ▸ User Profiles)" spellcheck="false" class="dv-pw"><input type="text" data-dv="pass" value="${esc(h.pass)}" placeholder="Password" title="That user's password (empty if none)" spellcheck="false" class="dv-pw">` : ''}
        ${h.model === 'ma3' ? `<input type="text" data-dv="prefix" value="${esc(h.prefix)}" placeholder="Prefix (optional)" title="The OSC prefix set in grandMA3 In & Out ▸ OSC (leave empty if none)" spellcheck="false" class="dv-pw">` : ''}
      </div>`).join('') || '<div class="muted small pad0">None yet.</div>';
    const auRows = D.au.map((h, n) => `
      <div class="devrow" data-kind="au" data-n="${n}">
        <label class="check" title="Send to this one"><input type="checkbox" data-dv="on"${h.on ? ' checked' : ''}></label>
        <input type="text" data-dv="name" value="${esc(h.name)}" placeholder="Name" spellcheck="false" class="dv-name">
        <input type="text" data-dv="ip" value="${esc(h.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
        <input type="number" data-dv="port" value="${h.port}" min="1" max="65535" title="Port (${AU_MODELS[h.model].via})" class="dv-port">
        <button class="ibtn" data-dva="del" title="Remove">✕</button>
      </div>
      <div class="devrow sub" data-kind="au" data-n="${n}">
        <select data-dv="model" aria-label="Console type">${['Yamaha', 'DiGiCo', 'Allen & Heath', 'Midas', 'Lawo'].map((b) => `<optgroup label="${esc(b)}">${Object.entries(AU_MODELS).filter(([, m]) => m.brand === b).map(([k, m]) => `<option value="${k}"${h.model === k ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('')}</select>
        <span class="muted small">${esc(AU_MODELS[h.model].via)}</span>
        ${AU_MODELS[h.model].brand === 'Allen & Heath' ? `<span class="muted small">MIDI channel</span><input type="number" data-dv="midiCh" value="${h.midiCh}" min="1" max="16" title="MIDI base channel set on the console (1–16, usually 1)" class="dv-port">` : ''}
      </div>`).join('') || '<div class="muted small pad0">None yet.</div>';
    const customHtml = D.custom.map((d, n) => `
      <div class="cdev" data-cn="${n}">
        <div class="devrow">
          <label class="check" title="Send to this one"><input type="checkbox" data-cd="on"${d.on ? ' checked' : ''}></label>
          <input type="text" data-cd="name" value="${esc(d.name)}" placeholder="Device name" spellcheck="false" class="dv-name">
          <input type="text" data-cd="ip" value="${esc(d.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
          <input type="number" data-cd="port" value="${d.port}" min="1" max="65535" title="Port" class="dv-port">
          <button class="ibtn" data-cda="del" title="Remove this device">✕</button>
        </div>
        <div class="devrow sub">
          <select data-cd="proto" aria-label="Protocol">${Object.entries(CUSTOM_PROTOS).map(([k, v]) => `<option value="${k}"${d.proto === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
          ${d.proto === 'tcp' || d.proto === 'udp' ? `<select data-cd="fmt" aria-label="Commands are"><option value="text"${d.fmt === 'text' ? ' selected' : ''}>Text (\\r \\n \\xHH)</option><option value="hex"${d.fmt === 'hex' ? ' selected' : ''}>Hex bytes</option></select>
          <select data-cd="eol" aria-label="Append" title="Added to the end of every command"${d.fmt === 'hex' ? ' disabled' : ''}>${Object.entries({ none: 'Add nothing', cr: 'Add CR', lf: 'Add LF', crlf: 'Add CR LF' }).map(([k, v]) => `<option value="${k}"${d.eol === k ? ' selected' : ''}>${v}</option>`).join('')}</select>` : ''}
          ${d.proto === 'tcp' ? `<label class="inl small" title="Wait this long for a reply (shown in the log). 0 = don't wait">Reply <input type="number" data-cd="readMs" value="${d.readMs}" min="0" max="10000" class="dv-port"> ms</label>` : ''}
        </div>
        <div class="ccmds">${d.cmds.map((c, ci) => `
          <div class="ccmd" data-ci="${ci}">
            <input type="text" data-cc="name" value="${esc(c.name)}" placeholder="Command name" spellcheck="false" class="dv-name">
            ${d.proto === 'http' ? `<textarea data-cc="data" rows="${c.data.includes('\n') ? 3 : 1}" placeholder="${esc(CUSTOM_HINT[d.proto].ph)}" spellcheck="false" class="cc-data">${esc(c.data)}</textarea>` : `<input type="text" data-cc="data" value="${esc(c.data)}" placeholder="${esc(CUSTOM_HINT[d.proto].ph)}" spellcheck="false" class="cc-data">`}
            <button class="ibtn" data-cda="test" title="Send this command now">▶</button>
            <button class="ibtn" data-cda="cdel" title="Remove this command">✕</button>
          </div>`).join('') || '<div class="muted small pad0">No commands yet.</div>'}</div>
        <div class="devacts"><button class="btn small" data-cda="cadd">＋ Add command</button></div>
        <p class="hint">${CUSTOM_HINT[d.proto].hint}</p>
        <div class="devres muted" data-cres="${n}"></div>
      </div>`).join('') || '<div class="muted small pad0">None yet. Add any device that Show Captain does not have built in: give it an IP, port and protocol, then add its commands. Steps and buttons can then send them with “Custom device command”.</div>';
    // Media servers: one card per machine like the lighting consoles (Edgar 2026-12-17). The second row picks what it is (moving it to that
    // product's list) and holds that product's shared settings (ports, WATCHOUT protocol: the same for every machine of that product).
    const MHINT = {
      wo: `${[D.wo.wo6 ? 'Turn on the <b>WATCHOUT 6 protocol</b> on the director (Nodes window ▸ Node Info ▸ Protocols).' : '', D.wo.http ? 'Turn on the <b>WATCHOUT 7 protocol</b> on the director (Nodes window ▸ Node Info ▸ Protocols). Timeline and cue IDs: right-click ▸ Copy ID in Producer.' : '', D.wo.wo6 && D.wo.http ? 'With both ticked, commands that have no protocol of their own use WO6 (timelines by name); the timeline monitor and “Set cue set variant” use the HTTP API. Test connection checks both.' : '', 'The WATCHOUT 6 and WATCHOUT 7 presets (Insert preset) each carry their own protocol, so they work whatever is ticked here, as long as that protocol is switched on at the director.'].filter(Boolean).join(' ')}`,
      res: `In Resolume: Preferences ▸ OSC ▸ turn on OSC Input (port 7000 unless you changed it). For the Monitor pane to show whether Resolume is running, also turn on Preferences ▸ Webserver (port 8080).`,
      hive: `Add one line per Hive queen (for example one per screen or show area). In queen / worker mode each queen keeps its own workers in step.`,
      vmix: `Uses the vMix TCP API (port 8099). It is always on in vMix, so there is nothing to switch on; just allow vMix through the Windows firewall on that PC. Inputs can be picked by their number, their name or their key. Built from vMix's function reference; <b>not tried on a real vMix PC yet</b>.`,
      mil: `In Millumin: Interactions ▸ Manage devices ▸ OSC ▸ turn on OSC input (port 5000 unless you changed it). Layer commands go to the layer you name, or to the layer selected in Millumin when the name is empty. OSC never answers, so Show Captain can't confirm Millumin got it. Built from Millumin's official OSC documentation; <b>not tried on a real Millumin computer yet</b>.`,
      stw: `In StageWall Production: it listens by itself for show control on the Production computer (OSC UDP 47816, web 47815), nothing to switch on; allow it through the firewall and keep both computers on the same local network. Add the Production computer (not a display computer). The web port is used only to see whether it is running. Commands from StageWall's own README (File ▸ Show Control); display computers are numbered as in StageWall (Display 1, 2…). <b>Not tried on a real StageWall yet</b>.`,
      kom: `Talks to Kommander over its WebSocket (port 1702 unless you changed it) and logs in the same way as the Bitfocus Companion module for Kommander T3 does. Built from that module; <b>not tried on a real Kommander yet</b>.`
    };
    const mport = (key, label, title) => `<input type="number" min="1" max="65535" data-dvs="${key}" value="${D[key.split('.')[0]][key.split('.')[1]]}" title="${title}" aria-label="${label}" class="dv-port">`;
    const MKIND = {
      wodir: { prod: 'wo', extra: () => `<label class="check inl" title="WATCHOUT 6: WO6 commands, TCP 3040, timelines by name"><input type="checkbox" data-dvs="wo.wo6"${D.wo.wo6 ? ' checked' : ''}> WO6 · TCP 3040</label><label class="check inl" title="WATCHOUT 7: HTTP API, port 3019, timelines by ID number"><input type="checkbox" data-dvs="wo.http"${D.wo.http ? ' checked' : ''}> WO7 · HTTP 3019</label>`, test: 'wo' },
      wonode: { prod: 'wo', extra: () => '<span class="muted small">Gets “Restart WATCHOUT services” (port 3017)</span>' },
      respc: { prod: 'res', port: () => mport('res.port', 'OSC input port', 'OSC input port (the same for every Resolume PC)'), extra: () => `<label class="inl small" title="Web server port: used only to see whether Resolume is running">Web ${mport('res.webPort', 'Web server port', 'Web server port')}</label>` },
      hivepc: { prod: 'hive', port: () => mport('hive.port', 'OSC port', 'OSC port (the same for every Hive queen)'), test: 'hive' },
      vmixpc: { prod: 'vmix', port: () => mport('vmix.port', 'TCP API port', 'TCP API port (the same for every vMix PC)'), test: 'vmix' },
      milpc: { prod: 'mil', port: () => mport('mil.port', 'OSC input port', 'OSC input port (the same for every Millumin computer)') },
      stwpc: { prod: 'stw', port: () => mport('stw.port', 'OSC port', 'OSC port (the same for every StageWall Production computer)'), extra: () => `<label class="inl small" title="Web port: used only to see whether StageWall Production is running">Web ${mport('stw.webPort', 'Web port', 'Web port')}</label>` },
      kompc: { prod: 'kom', port: () => mport('kom.port', 'WebSocket port', 'WebSocket port (the same for every Kommander computer)'), test: 'kom' },
    };
    const mList = Object.keys(MKIND).flatMap((k) => devList(k).map((h, n) => ({ k, h, n })));
    const mRows = mList.map(({ k, h, n }) => { const K = MKIND[k]; return `
      <div class="devrow" data-kind="${k}" data-n="${n}">
        <label class="check" title="Send to this one"><input type="checkbox" data-dv="on"${h.on ? ' checked' : ''}></label>
        <input type="text" data-dv="name" value="${esc(h.name)}" placeholder="Name" spellcheck="false" class="dv-name">
        <input type="text" data-dv="ip" value="${esc(h.ip)}" placeholder="IP address" spellcheck="false" class="dv-ip">
        ${K.port ? K.port() : ''}
        <button class="ibtn" data-dva="del" title="Remove">✕</button>
      </div>
      <div class="devrow sub" data-kind="${k}" data-n="${n}">
        <select data-dv="model" aria-label="Media server type">${Object.keys(MKIND).map((t) => `<option value="${t}"${t === k ? ' selected' : ''}>${esc(MEDIA_KIND_NAMES[t])}</option>`).join('')}</select>
        ${K.extra ? K.extra() : ''}
        ${K.test ? `<button class="btn small" data-dva="test" data-kind="${K.test}">Test</button>` : ''}
      </div>`; }).join('') || '<div class="muted small pad0">None yet. Add a WATCHOUT, Resolume, Hive, vMix, Millumin, StageWall or Kommander machine, then pick its type.</div>';
    const mProds = [...new Set((mList.length ? mList : [{ k: 'wodir' }]).map((x) => MKIND[x.k].prod))];
    el.innerHTML = grp('media', 'Media servers', count(nMedia, 'machine', 'machines'), `
      <section>
        ${mRows}
        <div class="devacts"><button class="btn small" data-dva="add" data-kind="${mList.length ? mList[mList.length - 1].k : 'wodir'}">＋ Add media server</button></div>
        <p class="hint">${mProds.map((k) => MHINT[k]).join(' ')}</p>
        ${['wo', 'hive', 'vmix', 'kom'].filter((k) => mProds.includes(k)).map((k) => `<div class="devres muted" data-res="${k}"></div>`).join('')}
      </section>`)
      + grp('switchers', 'Video switchers', count(D.sw.length, 'switcher', 'switchers'), `
      <section>
        ${swRows}
        <div class="devacts"><button class="btn small" data-dva="add" data-kind="sw">＋ Add switcher</button><button class="btn small" data-dva="test" data-kind="sw">Test connection</button></div>
        <p class="hint">Analog Way LivePremier / Zenith (AWJ, TCP 10606), Barco Event Master (JSON-RPC, port 9999), PixelHue P10 / P20 / P80 / Q8 (Unico API, port 19998), IDK MSD and FDX-S (TCP 1100), Lightware MX2 (LW3, TCP 6107), WyreStorm MX-0404-SCL (Telnet, TCP 23), NovaStar H series (UDP 6000), NovaStar MX / COEX (HTTP 8001), NovaStar NovaPro UHD Jr / VX / J6 (TCP 5200). Built from the makers' public protocol docs; <b>not tried on real hardware yet</b>. Event Master: send to the master unit. LivePremier: the TCP port must be allowed in the web RCS security settings.</p>
        <div class="devres muted" data-res="sw"></div>
      </section>`)
      + grp('lighting', 'Lighting consoles', count(D.lx.length, 'console', 'consoles'), `
      <section>
        ${lxRows}
        <div class="devacts"><button class="btn small" data-dva="add" data-kind="lx">＋ Add console</button><button class="btn small" data-dva="test" data-kind="lx">Test connection</button></div>
        <p class="hint"><b>grandMA2</b>: Telnet on TCP 30000. On the console: Setup ▸ Console ▸ Global Settings ▸ Telnet ▸ Login Enabled, and type a user + password that exist in the show (the factory one is administrator / admin).
          <b>grandMA3</b>: OSC, port 8000 here. On the console: Menu ▸ In &amp; Out ▸ OSC ▸ add a line with this computer's IP and the same port, and tick Receive and Receive Command.
          <b>ChamSys MagicQ</b>: OSC, port 8000 here. On MagicQ: Setup ▸ View Settings ▸ Network ▸ set the OSC RX port (8000).
          <b>Avolites Titan</b>: Titan WebAPI on port 4430 (Titan v14 or newer; needs a desk or a T2 / T3 key, not Titan One).
          Built from the makers' manuals and the Bitfocus Companion modules; <b>not tried on a real console yet</b>.</p>
        <div class="devres muted" data-res="lx"></div>
      </section>`)
      + grp('audio', 'Audio consoles', count(D.au.length, 'console', 'consoles'), `
      <section>
        ${auRows}
        <div class="devacts"><button class="btn small" data-dva="add" data-kind="au">＋ Add console</button><button class="btn small" data-dva="test" data-kind="au">Test connection</button></div>
        <p class="hint"><b>Yamaha</b> CL / QL, RIVAGE PM, TF, DM3, DM7 / DM5: RCP over TCP 49280 (nothing to switch on).
          <b>DiGiCo</b> SD and Quantum: OSC. Set the port to the <b>Rcv</b> port of a <b>DiGiCo Pad</b> device in the console's System ▸ External Control (7001 is only the example from the module's help), with this computer's IP, and load the Commands Allowed file for your console.
          <b>Allen &amp; Heath</b> SQ, dLive, Avantis, Qu, CQ, GLD: MIDI over TCP 51325 (dLive Surface: 51328); set the MIDI channel to the console's MIDI base channel. SQ and dLive have scenes and mutes, the others scenes (plus Custom MIDI bytes for anything else).
          <b>Midas</b> M32 / M32R: OSC on UDP 10023. Midas has not published a control protocol for Pro / Heritage / HD / Venice, so those are not here (use Custom).
          <b>Lawo</b> mc², ruby, diamond, crystal, sapphire: Ember+ over TCP. Type the Ember+ port of your console (9000 is the usual one); each command sets one parameter by its path, which you read in an Ember+ viewer.
          Built from the makers' protocol documents and the Bitfocus Companion modules; <b>not tried on a real console yet</b>.</p>
        <div class="devres muted" data-res="au"></div>
      </section>`)
      + grp('projectors', 'Projectors', count(D.pj.length, 'projector', 'projectors'), `      <section>
        <h4>PJLink projectors / displays</h4>
        ${rows('pj', D.pj, (p) => `<input type="number" data-dv="port" value="${p.port}" min="1" max="65535" title="Port" class="dv-port"><input type="text" data-dv="password" value="${esc(p.password)}" placeholder="Password" spellcheck="false" class="dv-pw">`)}
        <div class="devacts"><button class="btn small" data-dva="add" data-kind="pj">＋ Add projector</button><button class="btn small" data-dva="test" data-kind="pj">Test (power status)</button></div>
        <p class="hint">PJLink steps can then target one projector or “All PJLink devices”.</p>
        <div class="devres muted" data-res="pj"></div>
        <div class="pjscan">
          <div class="devsub">Find projectors <span class="muted">· looks for PJLink projectors on this computer's networks</span></div>
          <div class="devacts">
            <button class="btn small" data-dva="scan"${PJSCAN.busy ? ' disabled' : ''}>${PJSCAN.busy ? 'Scanning…' : '⌕ Scan network'}</button>
            <label class="inl small" title="Used for projectors that have a PJLink password. Panasonic's factory password is “panasonic”">Password <input type="text" data-role="pjscanpw" value="${esc(PJSCAN.pw)}" spellcheck="false" class="dv-pw"></label>
            ${PJSCAN.res && PJSCAN.res.found.some((r) => !pjKnown(r.ip)) ? '<button class="btn small" data-dva="scanaddall">＋ Add all new</button>' : ''}
          </div>
          ${pjScanHtml()}
        </div>
      </section>
`)
      + grp('find', 'Find devices', 'Art-Net · media servers · switchers', `
      <section>
        <div class="devacts">
          <button class="btn small" data-dva="dscan"${DSCAN.busy ? ' disabled' : ''}>${DSCAN.busy ? 'Searching…' : '⌕ Scan network'}</button>
          ${DSCAN.res && DSCAN.res.found.some((f) => !dsKnown(f)) ? '<button class="btn small" data-dva="dsaddall">＋ Add all new</button>' : ''}
        </div>
        <p class="hint">Sends an <b>Art-Net poll</b> (lighting nodes and consoles answer by name) and checks the control ports of <b>WATCHOUT</b> (directors / nodes), <b>vMix</b>, <b>Analog Way Aquilon</b>, <b>Barco Event Master</b>, <b>Lightware</b> and <b>NovaStar</b> on this computer's networks. Nothing is sent that changes a device. Projectors have their own scan under Projectors. Millumin and NovaStar H series (UDP only) can't be found this way, and Blackmagic is not included.</p>
        ${dsScanHtml()}
      </section>`)
      + grp('custom', 'Custom', count(D.custom.length, 'device', 'devices'), `
      <section>
        ${customHtml}
        <div class="devacts"><button class="btn small" data-cda="add">＋ Add custom device</button></div>
      </section>`)
      + grp('companion', 'Companion modules', count(D.comp.conns.length, 'connection', 'connections'), compDevHtml());
  }
  const MEDIA_KIND_NAMES = { wodir: 'WATCHOUT director', wonode: 'WATCHOUT node', respc: 'Resolume Arena / Avenue', hivepc: 'Hive queen', vmixpc: 'vMix', milpc: 'Millumin', stwpc: 'StageWall Production', kompc: 'Kommander' };
  const devDefaultName = (kind, n) => kind === 'wodir' ? (n ? `Director ${n + 1}` : 'Director') : kind === 'wonode' ? `Node ${n + 1}` : ['respc', 'vmixpc', 'milpc', 'stwpc', 'kompc'].includes(kind) ? (['Main', 'Backup'][n] || `${kind === 'milpc' || kind === 'stwpc' || kind === 'kompc' ? 'Computer' : 'PC'} ${n + 1}`) : kind === 'hivepc' ? (n ? `Queen ${n + 1}` : 'Queen') : kind === 'sw' ? `Switcher ${n + 1}` : kind === 'lx' ? `Console ${n + 1}` : kind === 'au' ? `Mixer ${n + 1}` : `Projector ${n + 1}`;
  const devList = (kind) => ({ wodir: S.devices.wo.directors, wonode: S.devices.wo.nodes, respc: S.devices.res.pcs, hivepc: S.devices.hive.queens, vmixpc: S.devices.vmix.pcs, milpc: S.devices.mil.pcs, stwpc: S.devices.stw.pcs, kompc: S.devices.kom.pcs, pj: S.devices.pj, sw: S.devices.sw, lx: S.devices.lx, au: S.devices.au }[kind]);
  function devChanged() { scheduleSave(); refreshDeviceHints(); monDevicesChanged(); }
  let hintTimer = 0;
  function refreshDeviceHints() {      // re-draw open step editors so their "→ where it goes" lines follow the Devices settings
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { if (selMk) renderMarkerPane(); if (S.ui.fireEdit && fireSel) renderFireInsp(); }, 250);
  }
  async function testDevices(kind) {
    const out = $(`.devres[data-res="${kind}"]`); if (!out) return;
    out.textContent = 'testing…'; out.classList.remove('bad');
    let lanes = [];
    try {
      if (kind === 'wo') {
        const dirs = liveHosts(S.devices.wo.directors);
        if (!dirs.length) throw new Error('Add a director first');
        const Wd = S.devices.wo, both = Wd.wo6 && Wd.http, tag = (h, t) => hostName(h) + (both ? ' · ' + t : '');      // both ticked: test each protocol
        lanes = dirs.flatMap((h) => [
          ...(Wd.wo6 ? [{ host: tag(h, 'WO6'), steps: [{ type: 'tcp', raw: true, wo6: true, host: h.ip, port: 3040, payload: 'authenticate 1\r\nping\r\n', readMs: 500, timeout: 2500 }] }] : []),
          ...(Wd.http ? [{ host: tag(h, 'WO7'), steps: [{ type: 'http', method: 'GET', url: `http://${h.ip}:3019/info`, headers: '', body: '' }] }] : [])]);
      } else if (kind === 'pj') {
        lanes = expandDeviceStep({ type: 'pjlink', dev: '*', cls: '1', command: 'POWR ?' });
      } else if (kind === 'sw' || kind === 'lx' || kind === 'au' || kind === 'vmix' || kind === 'kom') {
        const list = liveHosts(kind === 'lx' ? S.devices.lx : kind === 'au' ? S.devices.au : kind === 'vmix' ? S.devices.vmix.pcs : kind === 'kom' ? S.devices.kom.pcs : S.devices.sw);
        if (!list.length) throw new Error(kind === 'lx' || kind === 'au' ? 'Add a console with an IP first' : kind === 'vmix' ? 'Add a vMix PC with an IP first' : kind === 'kom' ? 'Add a Kommander computer with an IP first' : 'Add a switcher with an IP first');
        const res = await window.native.monCheck({ devices: list.map((d) => ({ key: d.id, kind, model: d.model, ip: d.ip, port: kind === 'vmix' ? S.devices.vmix.port : kind === 'kom' ? S.devices.kom.port : d.port, user: d.user, password: d.pass })), timeout: 2500 });
        const bad = res.filter((r) => !r.cmd);
        out.innerHTML = res.map((r) => { const d = list.find((x) => x.id === r.key); return `<div class="${r.cmd ? '' : 'bad'}">${r.cmd ? '✓' : '✗'} ${esc(hostName(d))}: ${esc(r.detail || '')}</div>`; }).join('');
        out.classList.toggle('bad', bad.length === res.length);
        return;
      } else if (kind === 'hive') {
        lanes = hiveHosts('*').map((q) => ({ host: hostName(q), steps: [{ type: 'http', method: 'GET', url: `http://${q.ip}/`, headers: '', body: '' }] }));
      }
      const r = await runLanes(lanes);
      out.textContent = (r.ok ? '✓ ' : '✗ ') + r.info; out.classList.toggle('bad', !r.ok);
    } catch (err) { out.textContent = '✗ ' + err.message; out.classList.add('bad'); }
  }
  function openDevices() {
    closeTheme();
    renderDevices();
    $('#devPanel').classList.add('open'); $('#devPanel').setAttribute('aria-hidden', 'false');
    const f = $('#devBody input, #devClose'); if (f && f.focus) { try { $('#devClose').focus({ preventScroll: true }); } catch (_) {} }
  }
  function closeDevices() { $('#devPanel').classList.remove('open'); $('#devPanel').setAttribute('aria-hidden', 'true'); }
  function initDevices() {
    const body = $('#devBody');
    $('#devBtn').addEventListener('click', () => ($('#devPanel').classList.contains('open') ? closeDevices() : openDevices()));
    $('#devClose').addEventListener('click', closeDevices);
    $('#devPanel').addEventListener('click', (e) => {
      const nb = e.target.closest('[data-dvsec]');
      if (nb) { devSel = nb.dataset.dvsec; renderDevices(); const f = $(`[data-dvsec="${devSel}"]`); if (f) f.focus({ preventScroll: true }); return; }
      if (e.target.closest('#devAddBtn')) {                 // the Add button of the section on show (Find devices: the media servers' one)
        let b = $('#devBody .devgrp.dvsel [data-dva="add"], #devBody .devgrp.dvsel [data-cda="add"]');
        if (!b) { devSel = 'media'; renderDevices(); b = $('#devBody .devgrp.dvsel [data-dva="add"]'); }
        if (b) b.click();
      } else if (e.target.closest('#devScanBtn')) { devSel = 'find'; devScan(); }
    });
    $('#devMapBtn').addEventListener('click', () => { closeDevices(); goView('devmap'); });      // Device map: next to Close
    $('#devPanel').addEventListener('mousedown', (e) => { if (e.target === $('#devPanel')) closeDevices(); });      // click outside the window
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#devPanel').classList.contains('open')) { e.stopPropagation(); closeDevices(); } }, true);
    for (const body of [$('#devBody'), dmSetEl()]) {          // the same editing handlers serve the Devices drawer and the Device map's Settings tab
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.dv && t.type !== 'checkbox' && t.tagName !== 'SELECT') {
        const row = t.closest('.devrow'), h = devList(row.dataset.kind)[Number(row.dataset.n)];
        const dport = row.dataset.kind === 'sw' ? SW_MODELS[h.model].port : row.dataset.kind === 'lx' ? LX_MODELS[h.model].port : row.dataset.kind === 'au' ? AU_MODELS[h.model].port : 4352;
        h[t.dataset.dv] = t.dataset.dv === 'midiCh' ? clamp(Math.round(Number(t.value) || 1), 1, 16) : t.dataset.dv === 'port' ? clamp(Math.round(Number(t.value) || dport), 1, 65535) : t.dataset.dv === 'ip' ? t.value.trim() : t.dataset.dv === 'prefix' ? t.value.replace(/[^\w-]/g, '') : t.value;
        devChanged();
      } else if (t.dataset.role === 'pjscanpw') { PJSCAN.pw = t.value;
      } else if (t.dataset.cd && t.type !== 'checkbox' && t.tagName !== 'SELECT') {        // custom device fields
        const d = S.devices.custom[Number(t.closest('.cdev').dataset.cn)];
        const k = t.dataset.cd;
        d[k] = k === 'port' ? clamp(Math.round(Number(t.value) || 5000), 1, 65535) : k === 'readMs' ? clamp(Math.round(Number(t.value) || 0), 0, 10000) : k === 'ip' ? t.value.trim() : t.value;
        devChanged();
      } else if (t.dataset.cc) {                                                        // custom device command fields
        const d = S.devices.custom[Number(t.closest('.cdev').dataset.cn)], c = d.cmds[Number(t.closest('.ccmd').dataset.ci)];
        c[t.dataset.cc] = t.value;
        if (t.tagName === 'TEXTAREA') t.rows = Math.min(8, Math.max(1, t.value.split('\n').length));
        devChanged();
      } else if (t.dataset.dvs && t.tagName === 'INPUT') {
        const [a, b] = t.dataset.dvs.split('.');
        S.devices[a][b] = t.type === 'number' ? clamp(Math.round(Number(t.value) || 0), 1, 65535) : t.value.trim();
        body.querySelectorAll(`[data-dvs="${t.dataset.dvs}"]`).forEach((x) => { if (x !== t) x.value = t.value; });   // a product port shows in every card of that product
        devChanged();
      }
    });
    body.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.dv === 'on') { const row = t.closest('.devrow'); devList(row.dataset.kind)[Number(row.dataset.n)].on = t.checked; devChanged(); }
      else if (t.dataset.dvs === 'wo.wo6' || t.dataset.dvs === 'wo.http') {
        const W = S.devices.wo, k = t.dataset.dvs === 'wo.http' ? 'http' : 'wo6';
        W[k] = t.checked;
        if (!W.wo6 && !W.http) W[k] = true;                       // at least one protocol stays ticked
        W.proto = W.wo6 ? 'wo6' : 'http';
        renderDevices(); devChanged();
      }
      else if (t.dataset.dv === 'model' && MEDIA_KIND_NAMES[t.closest('.devrow').dataset.kind]) {      // a media server becomes another product: move it to that list
        const row = t.closest('.devrow'); if (!MEDIA_KIND_NAMES[t.value] || t.value === row.dataset.kind) return;
        const h = devList(row.dataset.kind).splice(Number(row.dataset.n), 1)[0];
        if (h && h.name === devDefaultName(row.dataset.kind, Number(row.dataset.n))) h.name = devDefaultName(t.value, devList(t.value).length);   // an untouched default name follows the type
        if (h) devList(t.value).push(h);
        if (typeof devMacSel === 'string' && devMacSel === row.dataset.kind + ':' + row.dataset.n) devMacSel = h ? t.value + ':' + (devList(t.value).length - 1) : '';
        renderDevices(); devChanged();
      }
      else if (t.dataset.dv === 'model') {          // switcher / console type: keep a port the user typed, else use the new type's port
        const row = t.closest('.devrow'), MODELS = row.dataset.kind === 'lx' ? LX_MODELS : row.dataset.kind === 'au' ? AU_MODELS : SW_MODELS, h = devList(row.dataset.kind)[Number(row.dataset.n)];
        if (!MODELS[t.value]) return;
        if (h.port === MODELS[h.model].port) h.port = MODELS[t.value].port;
        h.model = t.value; renderDevices(); devChanged();
      } else if (t.dataset.cd === 'on') { S.devices.custom[Number(t.closest('.cdev').dataset.cn)].on = t.checked; devChanged(); }
      else if (t.dataset.cd && t.tagName === 'SELECT') {
        const d = S.devices.custom[Number(t.closest('.cdev').dataset.cn)], k = t.dataset.cd;
        if (k === 'proto' && CUSTOM_PROTOS[t.value]) { const dflt = { tcp: 5000, udp: 7000, osc: 8000, http: 80 }; if (d.port === dflt[d.proto]) d.port = dflt[t.value]; d.proto = t.value; }
        else if (k === 'fmt') d.fmt = t.value === 'hex' ? 'hex' : 'text';
        else if (k === 'eol') d.eol = t.value;
        renderDevices(); devChanged();
      }
    });
    body.addEventListener('click', (e) => { const h = e.target.closest('.dsec-h'); if (h) devSecToggle(h); const mc = e.target.closest('.mdcard'); if (mc) devMacPick(mc); });
    body.addEventListener('keydown', (e) => { const h = e.target.classList && e.target.classList.contains('dsec-h') ? e.target : null; if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); devSecToggle(h); } const mc = e.target.classList && e.target.classList.contains('mdcard') ? e.target : null; if (mc && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); devMacPick(mc); } });
    body.addEventListener('toggle', (e) => { const g = e.target; if (g.classList && g.classList.contains('devgrp')) devOpen[g.dataset.grp] = g.open; }, true);
    body.addEventListener('click', async (e) => {          // custom devices
      const b = e.target.closest('[data-cda]'); if (!b) return;
      const act = b.dataset.cda, card = b.closest('.cdev'), list = S.devices.custom;
      const d = card ? list[Number(card.dataset.cn)] : null;
      if (act === 'test') {
        const c = d.cmds[Number(b.closest('.ccmd').dataset.ci)], out = $(`.devres[data-cres="${card.dataset.cn}"]`, body);
        out.textContent = 'sending…'; out.classList.remove('bad');
        try {
          if (!ipOk(d.ip)) throw new Error('Enter the device IP first');
          const r = await runLanes([{ host: hostName(d), steps: [customStep(d, c)] }]);
          out.textContent = (r.ok ? '✓ ' : '✗ ') + (c.name ? c.name + ': ' : '') + r.info; out.classList.toggle('bad', !r.ok);
        } catch (err) { out.textContent = '✗ ' + err.message; out.classList.add('bad'); }
        return;
      }
      if (act === 'add') list.push({ id: mkid(), name: `Device ${list.length + 1}`, ip: '', port: 5000, proto: 'tcp', fmt: 'text', eol: 'crlf', readMs: 0, on: true, cmds: [] });
      else if (act === 'del') { if (d.cmds.length && !(await askConfirm(`Remove “${d.name || 'this device'}” and its ${d.cmds.length} command${d.cmds.length === 1 ? '' : 's'}?`))) return; list.splice(Number(card.dataset.cn), 1); }
      else if (act === 'cadd') d.cmds.push({ id: mkid(), name: `Command ${d.cmds.length + 1}`, data: '' });
      else if (act === 'cdel') d.cmds.splice(Number(b.closest('.ccmd').dataset.ci), 1);
      renderDevices(); devChanged();
      if (act === 'add') { const ips = $$('.cdev .dv-ip', body); if (ips.length) ips[ips.length - 1].focus(); }
      if (act === 'cadd') { const n = Number(card.dataset.cn), rows = $$(`.cdev[data-cn="${n}"] .cc-data`, body); if (rows.length) rows[rows.length - 1].focus(); }
    });
    body.addEventListener('input', (e) => {          // Companion connections: name, switch, module, and the module's own settings
      const t = e.target, card = t.closest && t.closest('.ccon'); if (!card) return;
      const c = S.devices.comp.conns[Number(card.dataset.cn)]; if (!c) return;
      if (t.dataset.kx === 'label') { c.label = t.value.slice(0, 40); devChanged(); compPush(); }
      else if (t.dataset.cf !== undefined) {
        const st = COMP.st[c.id], f = st && st.fields.find((x) => x.id === t.dataset.cf); if (!f) return;
        (window.SCComp.isSecret(f) ? c.secrets : c.config)[f.id] = window.SCComp.readValue(t, f);
        devChanged(); compPush();
      }
    });
    body.addEventListener('change', (e) => {
      const t = e.target, card = t.closest && t.closest('.ccon'); if (!card) return;
      const c = S.devices.comp.conns[Number(card.dataset.cn)]; if (!c) return;
      if (t.dataset.kx === 'on') { c.on = t.checked; if (!c.on) compForget(c.id); renderDevices(); devChanged(); compPush(); }
      else if (t.dataset.kx === 'mod') { c.mod = t.value; c.config = {}; c.secrets = {}; compForget(c.id, true); renderDevices(); devChanged(); compPush(); }
    });
    body.addEventListener('click', async (e) => {          // Companion modules
      const b = e.target.closest('[data-ca]'); if (!b) return;
      const act = b.dataset.ca, D = S.devices.comp, out = $('.devres[data-res="compmod"]', body), card = b.closest('.ccon'), c = card ? D.conns[Number(card.dataset.cn)] : null;
      if (act === 'addmod') {
        if (out) { out.textContent = 'opening…'; out.classList.remove('bad'); }
        const r = await window.native.compPick(b.dataset.kind);
        if (!r) { if (out) out.textContent = ''; return; }
        if (r.error) { if (out) { out.textContent = '✗ ' + r.error; out.classList.add('bad'); } return; }
        const m = { id: r.id, name: r.name, manufacturer: r.manufacturer, version: r.version, dir: r.dir, supported: r.supported, why: r.why }, at = D.mods.findIndex((x) => x.id === m.id);
        if (at >= 0) D.mods[at] = m; else D.mods.push(m);
        renderDevices(); devChanged(); compPush();
        const o2 = $('.devres[data-res="compmod"]', body); if (o2) { o2.textContent = `✓ ${m.name} added${m.supported ? '' : ' (' + m.why + ')'}`; o2.classList.toggle('bad', !m.supported); }
      } else if (act === 'moddel') {
        const id = b.closest('.compmod').dataset.mid, used = D.conns.filter((x) => x.mod === id).length;
        if (used) { if (out) { out.textContent = `✗ ${used} connection${used === 1 ? ' uses' : 's use'} this module: remove ${used === 1 ? 'it' : 'them'} first`; out.classList.add('bad'); } return; }
        D.mods.splice(D.mods.findIndex((x) => x.id === id), 1); renderDevices(); devChanged();
      } else if (act === 'conadd') {
        const m = D.mods.filter((x) => x.supported).slice(-1)[0]; if (!m) return;
        const n = D.conns.filter((x) => x.mod === m.id).length;
        D.conns.push({ id: mkid(), label: (m.name + (n ? ' ' + (n + 1) : '')).slice(0, 40), mod: m.id, on: true, config: {}, secrets: {} });
        renderDevices(); devChanged(); compPush();
        const names = $$('.ccon [data-kx="label"]', body); if (names.length) names[names.length - 1].focus();
      } else if (act === 'condel' && c) {
        if (!(await askConfirm(`Remove the connection “${c.label || 'Connection'}”? Steps that use it will stop working.`))) return;
        D.conns.splice(D.conns.indexOf(c), 1); compForget(c.id); renderDevices(); devChanged(); compPush();
      } else if (act === 'log' && c) {
        const pre = $(`[data-clog="${c.id}"]`, card); if (!pre) return;
        pre.classList.toggle('hidden');
        if (!pre.classList.contains('hidden')) { const lines = await window.native.compLog(c.id); pre.textContent = lines.length ? lines.slice(-60).join('\n') : 'The module has written nothing yet.'; }
      }
    });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dva]'); if (!b) return;
      const act = b.dataset.dva;
      if (act === 'test') { testDevices(b.dataset.kind); return; }
      if (act === 'scan') { pjScan(); return; }
      if (act === 'dscan') { devScan(); return; }
      if (act === 'dsadd' || act === 'dsaddall') {
        const R = DSCAN.res; if (!R) return;
        if (act === 'dsadd') dsAdd(R.found[Number(b.closest('.pjfound').dataset.sn)]); else R.found.forEach(dsAdd);
        renderDevices(); devChanged(); return;
      }
      if (act === 'scanadd' || act === 'scanaddall') {
        const R = PJSCAN.res; if (!R) return;
        if (act === 'scanadd') pjAddFound(R.found[Number(b.closest('.pjfound').dataset.sn)]); else R.found.forEach(pjAddFound);
        renderDevices(); devChanged(); return;
      }
      if (act === 'add') {
        const kind = b.dataset.kind, list = devList(kind);
        const h = { id: mkid(), name: devDefaultName(kind, list.length), ip: '', on: true };
        if (kind === 'pj') Object.assign(h, { port: 4352, password: '' });
        if (kind === 'sw') { const last = list[list.length - 1], model = last ? last.model : 'em'; Object.assign(h, { model, port: SW_MODELS[model].port }); }
        if (kind === 'lx') { const last = list[list.length - 1], model = last ? last.model : 'ma3'; Object.assign(h, { model, port: LX_MODELS[model].port, user: 'administrator', pass: 'admin', prefix: '' }); }
        if (kind === 'au') { const last = list[list.length - 1], model = last ? last.model : 'ycl'; Object.assign(h, { model, port: AU_MODELS[model].port, midiCh: last ? last.midiCh : 1 }); }
        list.push(h);
      } else if (act === 'del') {
        const row = b.closest('.devrow'); devList(row.dataset.kind).splice(Number(row.dataset.n), 1);
      }
      renderDevices(); devChanged();
      if (act === 'add') { const rs = $$(`.devrow[data-kind="${b.dataset.kind}"] .dv-ip`, body); if (rs.length) rs[rs.length - 1].focus(); }
    });
    }
  }

  // ================================================================== markers (command sequences)
  const TYPE_LABEL = { watchout: 'WATCHOUT', resolume: 'Resolume', hive: 'Hive', vmix: 'vMix', millumin: 'Millumin', stagewall: 'StageWall', kommander: 'Kommander', companion: 'Companion', pjlink: 'PJLink', switcher: 'Switcher', console: 'Lighting', audio: 'Audio', custom: 'Custom', osc: 'OSC', tcp: 'TCP', udp: 'UDP', http: 'HTTP', wait: 'Wait', cue: 'Cue', transport: 'Transport', page: 'Page', deckpage: 'Deck page', schedule: 'Schedule', freset: 'Reset faders' };
  const STEP_MENU = { watchout: 'WATCHOUT command', resolume: 'Resolume command', hive: 'Hive media player command', vmix: 'vMix command', millumin: 'Millumin command', stagewall: 'StageWall Production command', kommander: 'Kommander media server command', companion: 'Companion module action', pjlink: 'PJLink command', switcher: 'Video switcher command', console: 'Lighting console command', audio: 'Audio console command', custom: 'Custom device command', osc: 'OSC message', tcp: 'TCP command', udp: 'UDP command', http: 'HTTP request', wait: 'Wait / delay', cue: 'Go to a cue', transport: 'Transport (play / pause / stop)', page: 'Go to a Surface page', deckpage: 'Stream Deck page (next / previous / go to)', schedule: 'Pause / resume the schedule', freset: 'Reset faders / knobs to their default' };
  const DEVICE_TYPES = ['watchout', 'resolume', 'hive', 'vmix', 'millumin', 'stagewall', 'kommander', 'companion', 'switcher', 'console', 'audio', 'custom'];
  const STEP_DEFAULTS = {
    udp: { host: '127.0.0.1', port: 7000, payload: '', fmt: 'text', eol: 'none' },
    tcp: { host: '127.0.0.1', port: 5000, payload: '', fmt: 'text', eol: 'crlf', readMs: 0 },
    osc: { host: '127.0.0.1', port: 8000, address: '/cue/go', args: '' },
    http: { method: 'GET', url: 'http://127.0.0.1/', headers: '', body: '' },
    pjlink: { dev: '', host: '192.168.1.50', port: 4352, password: '', cls: '1', command: 'POWR 1' },
    watchout: { proto: '', act: 'run', tl: '', time: '', state: 'pause', cue: '', key: '', value: 1, fade: 0, group: '', variant: '', path: '' },
    resolume: { act: 'clip', layer: 1, clip: 1, column: 1, group: 1, deck: 1, value: 1, fade: 0, from: '', toggle: '1', dir: '2', address: '/composition/', args: '' },
    hive: { dev: '*', act: 'file', layer: 1, folder: 1, file: 1, mode: 'keep', blend: '0', ms: 1000, param: 'PositionX', value: 1, row: 0, toggle: '1', address: '/', args: '' },
    vmix: { act: 'cut', input: '', ms: 1000, num: 1, ovl: 1, value: '', name: '', fn: '', params: '' },
    millumin: { act: 'col', target: '1', layer: '', time: '0', value: 1, fade: 0, from: '', path: '', address: '/action/', args: '' },
    stagewall: { act: 'go', target: '1', display: 1, value: 1, fade: 0, from: '', address: '/stagewall/', args: '' },
    kommander: { act: 'plan', num: 1, status: 1, value: 100, group: '', plan: '', name: '', params: '' },
    companion: { conn: '', act: '', opts: {} },
    switcher: { model: 'em', dev: '*', act: 'preset', num: 1, region: 'pvw', screen: 'S1', screens: '', name: '', inp: 1, out: 1, ms: 0, toggle: '1', cueop: '0', dtype: '0', path: '', value: '', method: '', params: '', cmd: '', scr: 1, lvl: 100, dmode: '0', pat: '', kelvin: 6500, verb: 'GET', scrname: '' },
    console: { model: 'ma3', dev: '*', act: 'go', page: 1, num: 1, cue: '1', lvl: 100, toggle: '1', cmd: '' },
    audio: { model: 'ycl', dev: '*', act: 'scene', strip: 'InCh', num: 1, lvl: 0, scene: '1', bank: 'a', cmd: '', path: '', value: '' },
    custom: { dev: '', cmd: '' },
    wait: { ms: 1000 },
    cue: { cueId: '' },
    transport: { op: 'toggle' },
    page: { op: 'goto', pageId: '' },
    deckpage: { op: 'next', n: 1 },
    schedule: { op: 'toggle' },
    freset: { scope: 'page', target: '' }
  };
  const STEP_FIELDS = {
    schedule: [['op', 'Schedule', 'sel', { pause: 'Pause it', resume: 'Resume it', toggle: 'Pause / resume (each press)' }]],
    deckpage: [['op', 'Stream Deck page', 'sel', { next: 'Next page (after the last: page 1)', prev: 'Previous page (before page 1: the last)', goto: 'Go to page number' }], ['n', 'Page number', 'number', null, (s) => s.op === 'goto']],
    freset: [['scope', 'Reset', 'sel', { page: 'All on this page', all: 'All pages', one: 'One fader / knob' }],
      ['target', 'Fader or knob', 'sel', () => Object.assign({ '': '— choose one —' }, ...S.fire.items.filter((i) => (i.kind === 'slider' || i.kind === 'knob') && !i.sub).map((i) => ({ [i.id]: `${i.label || KIND_NAME[i.kind]} (${pageName(i.page)})` }))), (s) => s.scope === 'one']],
    page: [['op', 'Go to', 'sel', { goto: 'A page', next: 'Next page', prev: 'Previous page' }],
      ['pageId', 'Page', 'sel', () => Object.assign({ '': '— choose a page —' }, ...S.fire.pages.map((p) => ({ [p.id]: p.name }))), (s) => s.op === 'goto']],
    udp: [['host', 'Host / IP', 'text'], ['port', 'Port', 'number'], ['fmt', 'Payload as', 'sel', { text: 'Text (\\r \\n \\xHH)', hex: 'Hex bytes' }], ['eol', 'Append', 'sel', { none: 'Nothing', cr: 'CR', lf: 'LF', crlf: 'CR LF' }], ['payload', 'Payload', 'area']],
    tcp: [['host', 'Host / IP', 'text'], ['port', 'Port', 'number'], ['fmt', 'Payload as', 'sel', { text: 'Text (\\r \\n \\xHH)', hex: 'Hex bytes' }], ['eol', 'Append', 'sel', { none: 'Nothing', cr: 'CR', lf: 'LF', crlf: 'CR LF' }], ['payload', 'Payload', 'area'], ['readMs', 'Wait for reply (ms)', 'number']],
    osc: [['host', 'Host / IP', 'text'], ['port', 'Port', 'number'], ['address', 'Address', 'text'], ['args', 'Arguments  (1  0.5  "text"  i:1  f:1  s:7)', 'text']],
    http: [['method', 'Method', 'sel', { GET: 'GET', POST: 'POST', PUT: 'PUT', PATCH: 'PATCH', DELETE: 'DELETE' }], ['url', 'URL', 'text'], ['headers', 'Headers (one “Name: value” per line)', 'area'], ['body', 'Body', 'area']],
    pjlink: [['dev', 'Send to', 'sel', () => Object.assign({ '': 'This IP (type it below)', '*': `All PJLink devices (${liveHosts(S.devices.pj).length})` }, Object.fromEntries(S.devices.pj.map((p) => [p.id, p.name || p.ip || 'Projector'])))],
      ['host', 'Projector IP', 'text', null, (s) => !s.dev], ['port', 'Port', 'number', null, (s) => !s.dev], ['cls', 'Class', 'sel', { 1: 'Class 1', 2: 'Class 2' }], ['password', 'Password (if set)', 'text', null, (s) => !s.dev], ['command', 'Command', 'text']],
    watchout: [['proto', 'Protocol', 'sel', { '': 'As set in Devices', wo6: 'WATCHOUT 6 · WO6 commands (timelines by name)', http: 'WATCHOUT 7 · HTTP API (timelines by ID number)' }],
      ['act', 'Action', 'sel', (s, ctx) => Object.fromEntries(Object.entries(WO_ACTS).filter(([k]) => (ctx && ctx.fire ? true : k !== 'restart') && !(woProtoOf(s) === 'http' && (k === 'reset' || k === 'load'))))],
      ['tl', 'Timeline: pick one from WATCHOUT or type its name (empty = Main Timeline; ID number for HTTP API)', 'text', null, (s) => WO_TL_ACTS.includes(s.act)],
      ['time', 'Time (ms or HH:MM:SS.mmm)', 'text', null, (s) => s.act === 'gototime'],
      ['cue', 'Control cue name (cue ID for HTTP API)', 'text', null, (s) => s.act === 'gotocue'],
      ['state', 'Then', 'sel', { pause: 'Stay halted', play: 'Run' }, (s) => s.act === 'gototime' || s.act === 'gotocue'],
      ['key', 'Variable (input) name', 'text', null, (s) => s.act === 'setinput'], ['value', 'Value', 'float', null, (s) => s.act === 'setinput'], ['fade', 'Fade (ms)', 'number', null, (s) => s.act === 'setinput'],
      ['group', 'Cue set', 'text', null, (s) => s.act === 'cueset'], ['variant', 'Variant (empty = reset all to default)', 'text', null, (s) => s.act === 'cueset'],
      ['path', 'Show file path on the director', 'text', null, (s) => s.act === 'load']],
    resolume: [['act', 'Action', 'sel', RES_ACTS],
      ['layer', 'Layer', 'number', null, (s) => /^(clip|lay)/.test(s.act)], ['clip', 'Clip (column)', 'number', null, (s) => /^clip/.test(s.act)],
      ['column', 'Column', 'number', null, (s) => ['column', 'colsel', 'grpcol'].includes(s.act)], ['group', 'Group', 'number', null, (s) => /^grp/.test(s.act)],
      ['deck', 'Deck', 'number', null, (s) => s.act === 'deck'], ['value', 'Value (0–1)', 'float', null, (s) => RES_VALUE_ACTS.includes(s.act)], ['fade', 'Fade (ms) — 0 = jump', 'number', null, (s) => RES_VALUE_ACTS.includes(s.act)], ['from', 'Fade from (0–1, empty = last value Show Captain sent)', 'text', null, (s) => RES_VALUE_ACTS.includes(s.act) && Number(s.fade) > 0],
      ['toggle', 'Set', 'sel', { 1: 'On', 0: 'Off' }, (s) => /bypass|solo/.test(s.act)], ['dir', 'Direction', 'sel', { 2: 'Play forward', 1: 'Pause', 0: 'Play backward' }, (s) => s.act === 'clipdir'],
      ['address', 'OSC address', 'text', null, (s) => s.act === 'custom'], ['args', 'Arguments  (1  0.5  "text"  i:1  f:1)', 'text', null, (s) => s.act === 'custom']],
    hive: [['dev', 'Send to', 'sel', hiveDevOpts], ['act', 'Action', 'sel', HIVE_ACTS],
      ['layer', 'Layer', 'sel', { 1: 'Layer 1', 2: 'Layer 2' }, (s) => !['mix', 'master', 'custom'].includes(s.act) && !/^(pl|tc)/.test(s.act)],
      ['folder', 'Folder number', 'number', null, (s) => s.act === 'file' || s.act === 'foldersel'], ['file', 'File number', 'number', null, (s) => s.act === 'file' || s.act === 'filesel'],
      ['mode', 'Play mode', 'sel', (s) => (s.act === 'file' ? Object.assign({ keep: 'Keep current play mode' }, HIVE_MODES) : HIVE_MODES), (s) => s.act === 'file' || s.act === 'playmode'],
      ['blend', 'Mode', 'sel', HIVE_BLEND_OPTS, (s) => s.act === 'blend' || s.act === 'transition'], ['ms', 'Transition duration (ms)', 'number', null, (s) => s.act === 'transition'],
      ['param', 'Parameter', 'sel', HIVE_PARAM_OPTS, (s) => s.act === 'param'],
      ['value', 'Value', 'float', null, (s) => ['intensity', 'speed', 'volume', 'mix', 'param', 'master', 'plseek'].includes(s.act)],
      ['row', 'Row (first row = 0)', 'number', null, (s) => s.act === 'plrow'], ['toggle', 'Set', 'sel', { 1: 'On', 0: 'Off' }, (s) => s.act === 'pluse' || s.act === 'tcuse'],
      ['address', 'OSC address', 'text', null, (s) => s.act === 'custom'], ['args', 'Arguments  (1  0.5  "text"  i:1  f:1)', 'text', null, (s) => s.act === 'custom']],
    vmix: [['act', 'Action', 'sel', VMIX_ACTS],
      ['input', (s) => (['cut', 'fade', 'merge', 'wipe', 'zoom', 'stinger'].includes(s.act) ? 'Input (number, name or key; empty = the one in Preview)' : 'Input (number, name or key)'), 'text', null, (s) => VMIX_INPUT_ACTS.includes(s.act)],
      ['num', (s) => (s.act === 'trans' ? 'Transition button (1–4)' : 'Stinger (1–8)'), 'number', null, (s) => s.act === 'stinger' || s.act === 'trans'],
      ['ovl', 'Overlay channel (1–8)', 'number', null, (s) => /^ov(in|out|toggle|off)$/.test(s.act)],
      ['value', (s) => (s.act === 'tbar' ? 'Position (0 = A, 255 = B)' : s.act === 'volfade' ? 'Fade to volume (0–100)' : 'Volume (0–100)'), 'text', null, (s) => VMIX_VALUE_ACTS.includes(s.act)],
      ['ms', (s) => (s.act === 'volfade' ? 'Fade time (ms)' : 'Duration (ms, 0 = as set in vMix)'), 'number', null, (s) => ['fade', 'merge', 'wipe', 'zoom', 'volfade'].includes(s.act)],
      ['name', 'Title field (e.g. Headline.Text; empty = first field)', 'text', null, (s) => s.act === 'settext'],
      ['value', (s) => (s.act === 'settext' ? 'Text' : s.act === 'cdset' ? 'Countdown time (HH:MM:SS)' : s.act === 'selectindex' ? 'Item number (1 = first)' : /^str/.test(s.act) ? 'Stream (empty = all; 0 = first, 1 = second, 2 = third)' : 'Script name (as in vMix Settings ▸ Scripting)'), 'text', null, (s) => ['settext', 'cdset', 'selectindex', 'strstart', 'strstop', 'scriptstart', 'scriptstop'].includes(s.act)],
      ['fn', 'vMix function (e.g. SetPanX)', 'text', null, (s) => s.act === 'custom'], ['params', 'Parameters (e.g. Input=1&Value=0.5)', 'text', null, (s) => s.act === 'custom']],
    millumin: [['act', 'Action', 'sel', MIL_ACTS],
      ['target', (s) => (s.act === 'board' ? 'Board (number or name)' : s.act === 'segment' ? 'Segment name' : s.act === 'mstart' ? 'Column number or media name (empty = restart the current media)' : 'Column (number or name)'), 'text', null, (s) => ['col', 'coltoggle', 'board', 'segment', 'mstart'].includes(s.act)],
      ['layer', (s) => (s.act === 'laysel' ? 'Layer name' : 'Layer name (empty = the layer selected in Millumin)'), 'text', null, (s) => MIL_LAYER_ACTS.includes(s.act)],
      ['time', 'Time (seconds, minus = from the end, or HH:MM:SS.mmm)', 'text', null, (s) => s.act === 'gototime' || s.act === 'mtime'],
      ['value', (s) => (s.act === 'mspeed' ? 'Speed (1 = 100 %)' : 'Value (0–1)'), 'float', null, (s) => MIL_VALUE_ACTS.includes(s.act)],
      ['fade', 'Fade (ms) — 0 = jump', 'number', null, (s) => MIL_VALUE_ACTS.includes(s.act)], ['from', 'Fade from (empty = last value Show Captain sent)', 'text', null, (s) => MIL_VALUE_ACTS.includes(s.act) && Number(s.fade) > 0],
      ['path', 'Project file path on the Millumin computer', 'text', null, (s) => s.act === 'open'],
      ['address', 'OSC address', 'text', null, (s) => s.act === 'custom'], ['args', 'Arguments  (1  0.5  "text"  i:1  f:1)', 'text', null, (s) => s.act === 'custom']],
    stagewall: [['act', 'Action', 'sel', STW_ACTS],
      ['target', 'Scenario (number or name)', 'text', null, (s) => s.act === 'go'],
      ['display', 'Display computer number (1 = Display 1)', 'number', null, (s) => s.act === 'dvolume'],
      ['value', 'Volume (0–1)', 'float', null, (s) => STW_VALUE_ACTS.includes(s.act)],
      ['fade', 'Fade (ms) — 0 = jump', 'number', null, (s) => STW_VALUE_ACTS.includes(s.act)], ['from', 'Fade from (empty = last value Show Captain sent)', 'text', null, (s) => STW_VALUE_ACTS.includes(s.act) && Number(s.fade) > 0],
      ['address', 'OSC address', 'text', null, (s) => s.act === 'custom'], ['args', 'Arguments  (1  0.5  "text"  i:1  f:1)', 'text', null, (s) => s.act === 'custom']],
    companion: [],      // drawn by compStepHtml (the module's own option fields)
    kommander: [['act', 'Action', 'sel', KOM_ACTS],
      ['num', (s) => (s.act === 'group' ? 'Group number (1–32)' : s.act === 'timeline' ? 'Timeline number (1–32)' : 'Plan number (1–32)'), 'number', null, (s) => ['plan', 'group', 'timeline'].includes(s.act)],
      ['status', 'What the timeline does', 'sel', KOM_STATUS, (s) => s.act === 'timeline'],
      ['group', 'Plan group name', 'text', null, (s) => s.act === 'planname'], ['plan', 'Plan name', 'text', null, (s) => s.act === 'planname'],
      ['value', (s) => (s.act === 'volset' ? 'Volume (0–100)' : s.act === 'brightset' ? 'Brightness (−100…100)' : 'Contrast (−100…100)'), 'text', null, (s) => ['volset', 'brightset', 'contrastset'].includes(s.act)],
      ['name', 'Message name (e.g. Mute; sent as KommanderMsg_Mute)', 'text', null, (s) => s.act === 'custom'], ['params', 'Parameters as JSON (optional, e.g. {"volume":50})', 'text', null, (s) => s.act === 'custom']],
    switcher: [['model', 'Switcher type', 'sel', () => Object.fromEntries(Object.entries(SW_MODELS).map(([k, m]) => [k, m.name]))],
      ['dev', 'Send to', 'sel', (s) => Object.assign({ '*': `All ${(SW_MODELS[s.model] || {}).short || ''} switchers (${liveHosts(swOf(s.model)).length})` }, Object.fromEntries(swOf(s.model).map((d) => [d.id, d.name || d.ip || 'Switcher'])))],
      ['act', 'Action', 'sel', (s) => swActs(s)],
      ['num', (s) => (swFam(s) === 'awj' || /^idk|fdxs/.test(swFam(s)) ? 'Memory number' : swFam(s) === 'wyre' ? 'Scene number (1–3)' : s.act === 'pgroup' ? 'Preset group number (1 = first)' : s.act === 'cue' ? 'Cue ID' : s.act === 'freeze' ? 'Source / destination ID' : NS_FAM(s) ? 'Preset number (1 = first)' : 'Preset number'), 'number', null, (s) => ['preset', 'master', 'mv', 'rcm', 'scm', 'cue', 'freeze', 'pload', 'psave', 'pgroup'].includes(s.act) && !((swFam(s) === 'phue' || NS_FAM(s)) && s.act === 'freeze')],
      ['scr', 'Screen number (1 = first screen)', 'number', null, (s) => swFam(s) === 'nsh' && !['pgroup', 'custom'].includes(s.act)],
      ['scrname', 'Screen (empty = first screen, or its name in VMP)', 'text', null, (s) => swFam(s) === 'coex' && s.act === 'preset'],
      ['lvl', 'Brightness (0–100 %)', 'number', null, (s) => NS_FAM(s) && s.act === 'bright'],
      ['dmode', 'Display', 'sel', (s) => (swFam(s) === 'coex' ? { 0: 'Normal', 1: 'Blackout', 2: 'Freeze' } : { 0: 'Normal', 1: 'Freeze', 2: 'Black' }), (s) => NS_FAM(s) && s.act === 'mode'],
      ['pat', 'Pattern', 'sel', (s) => NS_PATTERNS[swFam(s)] || {}, (s) => (swFam(s) === 'coex' || swFam(s) === 'nsvx') && s.act === 'tpat'],
      ['kelvin', 'Colour temperature (1700–15000 K)', 'number', null, (s) => swFam(s) === 'coex' && s.act === 'ctemp'],
      ['region', 'Load to', 'sel', { pvw: 'Preview (PVW)', pgm: 'Program (PGM)' }, (s) => ['preset', 'master', 'presetname'].includes(s.act) && !NS_FAM(s)],
      ['screen', 'Screen(s)  (S1, S2 … A1 for aux; several: S1,S2)', 'text', null, (s) => swFam(s) === 'awj' && (s.act === 'preset' || s.act === 'take' || s.act === 'cut')],
      ['out', (s) => (swFam(s) === 'awj' ? 'Multiviewer output' : s.act === 'aux' ? 'Aux destination ID' : LW3_OUT_ACTS[s.act] ? 'Output' : swFam(s) === 'wyre' && (s.act === 'mute' || s.act === 'unmute') ? 'Audio zone (1–2)' : 'Output (0 = all outputs)'), 'number', null, (s) => s.act === 'mv' || s.act === 'aux' || /^sw/.test(s.act) || (swFam(s) === 'lw3' && !!LW3_OUT_ACTS[s.act]) || (swFam(s) === 'wyre' && !!WY_OUT_ACTS[s.act])],
      ['inp', (s) => (s.act === 'aux' ? 'Source index (-1 = none)' : swFam(s) === 'lw3' ? 'Input (0 = none, disconnects)' : 'Input (0 = off)'), 'number', null, (s) => s.act === 'aux' || /^sw/.test(s.act)],
      ['name', (s) => (s.act === 'input' ? 'Input name (as shown in VMP, e.g. HDMI 1)' : 'Preset name'), 'text', null, (s) => s.act === 'presetname' || (swFam(s) === 'coex' && s.act === 'input')],
      ['screens', 'Screens (empty = the ones selected on the PixelHue; * = all; or names / numbers: 1,2)', 'text', null, (s) => swFam(s) === 'phue' && s.act !== 'preset'],
      ['ms', 'Time (ms, 0 = device setting)', 'number', null, (s) => swFam(s) === 'phue' && (s.act === 'take' || s.act === 'ftb')],
      ['toggle', 'Set', 'sel', { 1: 'On', 0: 'Off' }, (s) => s.act === 'ftb' || s.act === 'freeze' || (swFam(s) === 'nsh' && s.act === 'tpat')],
      ['cueop', 'Cue action', 'sel', { 0: 'Play', 1: 'Pause', 2: 'Stop' }, (s) => s.act === 'cue'],
      ['dtype', 'What to freeze', 'sel', { 0: 'Input source', 1: 'Background', 2: 'Screen destination', 3: 'Aux destination' }, (s) => swFam(s) === 'em' && s.act === 'freeze'],
      ['path', (s) => (swFam(s) === 'coex' ? 'API path (e.g. /api/v1/screen)' : 'AWJ path (DeviceObject/…)'), 'text', null, (s) => (swFam(s) === 'awj' || swFam(s) === 'coex') && s.act === 'custom'],
      ['verb', 'HTTP method', 'sel', { GET: 'GET (read)', PUT: 'PUT', POST: 'POST' }, (s) => swFam(s) === 'coex' && s.act === 'custom'],
      ['value', 'Value (JSON: true, 3, "LIVE_2")', 'text', null, (s) => swFam(s) === 'awj' && s.act === 'custom'],
      ['method', 'Method (e.g. listPresets)', 'text', null, (s) => swFam(s) === 'em' && s.act === 'custom'],
      ['params', (s) => (swFam(s) === 'coex' ? 'Body (JSON, e.g. {"value":0,"screenIdList":[]})' : 'Params (JSON, e.g. {"id":0})'), 'area', null, (s) => (swFam(s) === 'em' || (swFam(s) === 'coex' && s.verb !== 'GET')) && s.act === 'custom'],
      ['cmd', (s) => (swFam(s) === 'lw3' ? 'LW3 command (e.g. GET /.ProductName)' : swFam(s) === 'wyre' ? 'Command (e.g. GET VER)' : swFam(s) === 'nsh' ? 'JSON command (screens / presets count from 0 here)' : swFam(s) === 'nsvx' ? 'Hex bytes, whole frame with checksum (55 AA …)' : 'Command (e.g. @SSW,1,2)'), 'text', null, (s) => /idk|fdxs|lw3|wyre|nsh|nsvx/.test(swFam(s)) && s.act === 'custom']],
    console: [['model', 'Console type', 'sel', () => Object.fromEntries(Object.entries(LX_MODELS).map(([k, m]) => [k, m.name]))],
      ['dev', 'Send to', 'sel', (s) => Object.assign({ '*': `All ${(LX_MODELS[s.model] || {}).short || ''} consoles (${liveHosts(lxOf(s.model)).length})` }, Object.fromEntries(lxOf(s.model).map((d) => [d.id, d.name || d.ip || 'Console'])))],
      ['act', 'Action', 'sel', (s) => lxActs(s)],
      ['page', (s) => (lxFam(s) === 'mq' ? 'Execute page (1–10)' : 'Executor page'), 'number', null, (s) => (lxFam(s) === 'ma2' && ['go', 'back', 'pause', 'off', 'gotocue', 'fader'].includes(s.act)) || (lxFam(s) === 'ma3' && s.act === 'fader') || (lxFam(s) === 'mq' && s.act === 'exec')],
      ['num', (s) => (s.act === 'macro' ? (lxFam(s) === 'titan' ? 'Macro user number' : 'Macro number') : lxFam(s) === 'titan' ? 'Playback user number (shown on the playback)' : lxFam(s) === 'onyx' ? 'Cue list number' : lxFam(s) === 'mq' ? (s.act === 'exec' ? 'Execute item' : 'Playback (1–10)') : lxFam(s) === 'ma3' && s.act !== 'fader' ? 'Sequence number' : 'Executor number (e.g. 1, or 201 on grandMA3)'), 'number', null, (s) => !['gm', 'clear', 'custom', 'dbo', 'offall', 'reldf', 'relall', 'relallo', 'relov'].includes(s.act)],
      ['cue', 'Cue number', 'text', null, (s) => s.act === 'gotocue'],
      ['lvl', 'Level (0–100 %)', 'number', null, (s) => ['fader', 'gm', 'exec'].includes(s.act)],
      ['toggle', 'Set', 'sel', { 1: 'On', 0: 'Off' }, (s) => s.act === 'flash' || s.act === 'dbo'],
      ['cmd', (s) => (lxFam(s) === 'mq' ? 'OSC address + value (/pb/1/go, /pb/2 50) or a ChamSys remote command (1,50L)' : lxFam(s) === 'titan' ? 'WebAPI path (e.g. script/2/CueLists/Play?handle_userNumber=1)' : lxFam(s) === 'onyx' ? 'Telnet command (e.g. GQL 14, GTQ 14,3)' : 'Command line, as typed on the console (e.g. Go+ Sequence 1)'), 'text', null, (s) => s.act === 'custom']],
    audio: [['model', 'Console type', 'sel', () => Object.fromEntries(Object.entries(AU_MODELS).map(([k, m]) => [k, m.name]))],
      ['dev', 'Send to', 'sel', (s) => Object.assign({ '*': `All ${(AU_MODELS[s.model] || {}).short || ''} consoles (${liveHosts(auOf(s.model)).length})` }, Object.fromEntries(auOf(s.model).map((d) => [d.id, d.name || d.ip || 'Console'])))],
      ['act', 'Action', 'sel', (s) => auActs(s)],
      ['scene', (s) => (/^(ypm|ydm7)$/.test(auFam(s)) ? 'Scene number (e.g. 5 or 5.00)' : 'Scene number'), 'text', null, (s) => s.act === 'scene'],
      ['bank', 'Scene bank', 'sel', { a: 'A', b: 'B' }, (s) => s.act === 'scene' && /^(ytf|ydm3|ydm7)$/.test(auFam(s))],
      ['strip', 'Control', 'sel', (s) => Object.fromEntries(Object.entries(auStrips(s)).map(([k, v]) => [k, v[0]])), (s) => ['level', 'mute', 'unmute'].includes(s.act)],
      ['num', (s) => (s.act === 'snaprecall' ? 'Snapshot number (the console\'s own index)' : s.act === 'macro' ? 'Macro button' : /^(scene|snippet|cue)$/.test(s.act) ? (s.act === 'scene' ? 'Scene number (0–99)' : s.act === 'snippet' ? 'Snippet number (0–99)' : 'Cue number (0–99)') : ((auStrips(s)[s.strip] || [])[0] || 'Number').replace(/ \(.*$/, '') + ' number'), 'number', null, (s) => ['level', 'mute', 'unmute', 'snaprecall', 'macro'].includes(s.act) || (auFam(s) === 'x32' && ['scene', 'snippet', 'cue'].includes(s.act))],
      ['lvl', 'Level (dB, −100 = off)', 'number', null, (s) => s.act === 'level'],
      ['cmd', (s) => (auFam(s) === 'digico' || auFam(s) === 'x32' ? 'OSC address + value (e.g. /ch/01/mix/fader 0.75; f:-20 sends a decimal, i:3 a whole number)' : /^ah/.test(auFam(s)) ? 'MIDI bytes in hex (e.g. B0 00 00 C0 04)' : 'RCP line (e.g. set MIXER:Current/InCh/Fader/On 0 0 1)'), 'text', null, (s) => s.act === 'custom'],
      ['path', 'Ember+ path (e.g. 1.2.3, from an Ember+ viewer)', 'text', null, (s) => s.act === 'set'],
      ['value', 'Value (a number, true / false, or text)', 'text', null, (s) => s.act === 'set']],
    custom: [['dev', 'Device', 'sel', () => Object.assign({ '': S.devices.custom.length ? '— choose a device —' : '— add one in Devices ▸ Custom —' }, Object.fromEntries(S.devices.custom.map((d) => [d.id, `${d.name || d.ip || 'Device'} · ${CUSTOM_PROTOS[d.proto]}`])))],
      ['cmd', 'Command', 'sel', (s) => { const d = S.devices.custom.find((x) => x.id === s.dev); return Object.assign({ '': d && d.cmds.length ? '— choose a command —' : '— no commands on this device yet —' }, Object.fromEntries((d ? d.cmds : []).map((c) => [c.id, c.name || c.data.slice(0, 30) || 'Command']))); }, (s) => !!s.dev]],
    wait: [['ms', 'Wait (ms)', 'number']],
    cue: [['cueId', 'Start this cue (GO)', 'cuesel']],
    transport: [['op', 'Action', 'sel', { toggle: 'Play / pause toggle', play: 'Play (manual source) / resume', pause: 'Pause', stop: 'Stop', go: 'GO selected cue', next: 'Select next cue', prev: 'Select previous cue' }]]
  };
  const PJ_COMMANDS = ['POWR 1', 'POWR 0', 'POWR ?', 'AVMT 31', 'AVMT 30', 'AVMT 11', 'AVMT 10', 'AVMT 21', 'AVMT 20', 'AVMT ?',
    ...[1, 2, 3, 4, 5].flatMap((g) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `INPT ${g}${n}`)), 'INPT ?', 'INST ?', 'LAMP ?', 'ERST ?', 'NAME ?', 'INF1 ?', 'INF2 ?', 'INFO ?', 'CLSS ?',
    'FREZ 1', 'FREZ 0', 'FREZ ?', 'SVOL 1', 'SVOL 0', 'MVOL 1', 'MVOL 0', 'INNM ?31', 'IRES ?', 'RRES ?', 'SNUM ?', 'SVER ?', 'FILT ?', 'RLMP ?', 'RFIL ?'];
  const pj = (name, command, cls) => ({ name, step: { type: 'pjlink', ...STEP_DEFAULTS.pjlink, dev: '*', command, ...(cls ? { cls } : {}) } });
  const woP = (proto) => (name, o, fire) => ({ name, fire: !!fire, step: { type: 'watchout', ...STEP_DEFAULTS.watchout, proto, ...o } });
  const wo6 = woP('wo6'), wo7 = woP('http');
  const rs = (name, o) => ({ name, step: { type: 'resolume', ...STEP_DEFAULTS.resolume, ...o } });
  const hv = (name, o) => ({ name, step: { type: 'hive', ...STEP_DEFAULTS.hive, ...o } });
  const vm = (name, o) => ({ name, step: { type: 'vmix', ...STEP_DEFAULTS.vmix, ...o } });
  const ml = (name, o) => ({ name, step: { type: 'millumin', ...STEP_DEFAULTS.millumin, ...o } });
  const sg = (name, o) => ({ name, step: { type: 'stagewall', ...STEP_DEFAULTS.stagewall, ...o } });
  const km = (name, o) => ({ name, step: { type: 'kommander', ...STEP_DEFAULTS.kommander, ...o } });
  const swp = (model) => (name, o) => ({ name, step: { type: 'switcher', ...STEP_DEFAULTS.switcher, model, dev: '*', ...o } });
  const awjPresets = (model) => { const p = swp(model); return [
    p('Screen 1 · memory 1 → Preview', { act: 'preset', num: 1, screen: 'S1', region: 'pvw' }), p('Screen 1 · memory 1 → Program', { act: 'preset', num: 1, screen: 'S1', region: 'pgm' }),
    p('Screens 1 + 2 · memory 1 → Preview', { act: 'preset', num: 1, screen: 'S1,S2', region: 'pvw' }),
    p('TAKE screen 1', { act: 'take', screen: 'S1' }), p('TAKE screens 1 + 2', { act: 'take', screen: 'S1,S2' }), p('TAKE aux 1', { act: 'take', screen: 'A1' }), p('CUT screen 1', { act: 'cut', screen: 'S1' }),
    p('Master memory 1 → Preview', { act: 'master', num: 1, region: 'pvw' }), p('Master memory 1 → Program', { act: 'master', num: 1, region: 'pgm' }),
    p('Multiviewer 1 · memory 1', { act: 'mv', num: 1, out: 1 }),
    { name: 'Memory 1 → Preview, wait 0.5 s, TAKE (screen 1)', steps: [{ type: 'switcher', ...STEP_DEFAULTS.switcher, model, act: 'preset', num: 1, screen: 'S1', region: 'pvw' }, { type: 'wait', ms: 500 }, { type: 'switcher', ...STEP_DEFAULTS.switcher, model, act: 'take', screen: 'S1' }] },
    p('Custom AWJ command (layer 1 source on screen 1, preset A)', { act: 'custom', path: 'DeviceObject/$screen/@items/S1/$preset/@items/A/$layer/@items/1/source/@props/inputNum', value: '"LIVE_1"' }) ]; };
  const em = swp('em'), ph = swp('phue'), idk = swp('idk'), fdx = swp('fdxs'), lw = swp('lwmx2'), wy = swp('wyre'), nh = swp('nsh'), nm = swp('nsmx'), nv = swp('nsvx');
  const UNTESTED = 'From the maker’s public protocol docs. Not tried on real hardware yet.';
  const pjSec = (sec, items) => items.map((it) => Object.assign(it, { sec }));
  const SWITCHER_PRESETS = [
    { group: 'Analog Way LivePremier (uses Devices)', note: UNTESTED + ' AWJ on TCP 10606.', items: awjPresets('lp') },
    { group: 'Analog Way Zenith (uses Devices)', note: UNTESTED + ' Zenith runs LivePremier firmware: AWJ on TCP 10606.', items: awjPresets('zenith') },
    { group: 'Barco Event Master (uses Devices)', note: UNTESTED + ' JSON-RPC on port 9999.', items: [
      em('Preset 1 → Preview', { act: 'preset', num: 1, region: 'pvw' }), em('Preset 1 → Program', { act: 'preset', num: 1, region: 'pgm' }),
      em('Preset by name → Preview', { act: 'presetname', name: 'Preset 1', region: 'pvw' }),
      em('TAKE all (transition)', { act: 'take' }), em('CUT all', { act: 'cut' }), em('Recall next preset', { act: 'next' }),
      em('Play cue 1', { act: 'cue', num: 1, cueop: '0' }), em('Stop cue 1', { act: 'cue', num: 1, cueop: '2' }),
      em('Freeze input ID 0', { act: 'freeze', dtype: '0', num: 0, toggle: '1' }), em('Unfreeze input ID 0', { act: 'freeze', dtype: '0', num: 0, toggle: '0' }),
      em('Aux ID 0 → source index 0', { act: 'aux', out: 0, inp: 0 }),
      { name: 'Preset 1 → Preview, wait 0.5 s, TAKE all', steps: [{ type: 'switcher', ...STEP_DEFAULTS.switcher, model: 'em', act: 'preset', num: 1, region: 'pvw' }, { type: 'wait', ms: 500 }, { type: 'switcher', ...STEP_DEFAULTS.switcher, model: 'em', act: 'take' }] },
      em('Custom JSON-RPC (listPresets)', { act: 'custom', method: 'listPresets', params: '{"ScreenDest":-1}' }) ] },
    { group: 'PixelHue (uses Devices)', note: UNTESTED + ' Unico API (the same one Bitfocus Companion uses).', items: [
      ph('Preset 1 → Preview', { act: 'preset', num: 1, region: 'pvw' }), ph('Preset 1 → Program', { act: 'preset', num: 1, region: 'pgm' }),
      ph('TAKE (selected screens)', { act: 'take' }), ph('TAKE all screens', { act: 'take', screens: '*' }), ph('CUT (selected screens)', { act: 'cut' }),
      ph('Fade to black ON (all screens)', { act: 'ftb', toggle: '1', screens: '*' }), ph('Fade to black OFF (all screens)', { act: 'ftb', toggle: '0', screens: '*' }),
      ph('Freeze ON (all screens)', { act: 'freeze', toggle: '1', screens: '*' }), ph('Freeze OFF (all screens)', { act: 'freeze', toggle: '0', screens: '*' }) ] },
    { group: 'IDK digital switchers · MSD (uses Devices)', note: UNTESTED + ' IDK commands on TCP 1100.', items: [
      idk('Input 1 → output 1', { act: 'sw', inp: 1, out: 1 }), idk('Input 2 → output 1', { act: 'sw', inp: 2, out: 1 }), idk('Input 1 → all outputs', { act: 'sw', inp: 1, out: 0 }),
      idk('Video only: input 1 → output 1', { act: 'swv', inp: 1, out: 1 }), idk('Audio only: input 1 → output 1', { act: 'swa', inp: 1, out: 1 }),
      idk('Recall crosspoint memory 1', { act: 'rcm', num: 1 }), idk('Custom command (@GSW query)', { act: 'custom', cmd: '@GSW' }) ] },
    { group: 'IDK FDX-S series (uses Devices)', note: UNTESTED + ' IDK commands on TCP 1100.', items: [
      fdx('Input 1 → output 1', { act: 'sw', inp: 1, out: 1 }), fdx('Input 1 → all outputs', { act: 'sw', inp: 1, out: 0 }), fdx('Output 1 off', { act: 'sw', inp: 0, out: 1 }),
      fdx('Straight (IN n → OUT n)', { act: 'ssc' }), fdx('Recall crosspoint memory 1', { act: 'rcm', num: 1 }), fdx('Save crosspoint memory 1', { act: 'scm', num: 1 }),
      fdx('Custom command (@GSW query)', { act: 'custom', cmd: '@GSW' }) ] },
    { group: 'WyreStorm MX-0404-SCL (uses Devices)', note: UNTESTED + ' WyreStorm API v1.0 on Telnet TCP 23 (no login in the document). Inputs and outputs 1–4; scenes 1–3; audio mute needs a model that supports it (not MK2).', items: [
      wy('Input 1 → output 1', { act: 'sw', inp: 1, out: 1 }), wy('Input 2 → output 1', { act: 'sw', inp: 2, out: 1 }), wy('Input 1 → all outputs', { act: 'sw', inp: 1, out: 0 }),
      wy('Output 1 off (no input)', { act: 'sw', inp: 0, out: 1 }),
      wy('Recall scene 1', { act: 'pload', num: 1 }), wy('Recall scene 2', { act: 'pload', num: 2 }), wy('Save scene 1 (current routing)', { act: 'psave', num: 1 }),
      wy('Mute audio zone 1', { act: 'mute', out: 1 }), wy('Unmute audio zone 1', { act: 'unmute', out: 1 }),
      wy('Display power ON (CEC, all outputs)', { act: 'cecon', out: 0 }), wy('Display power OFF (CEC, all outputs)', { act: 'cecoff', out: 0 }),
      wy('Standby (low power)', { act: 'standby' }), wy('Wake from standby', { act: 'wake' }),
      wy('Custom command (GET VER, firmware version)', { act: 'custom', cmd: 'GET VER' }) ] },
    { group: 'Lightware MX2 (uses Devices)', note: UNTESTED + ' LW3 commands on TCP 6107. Change the input / output / preset numbers to fit your matrix size.', items: [
      ...pjSec('Switching', [lw('Input 1 → output 1', { act: 'sw', inp: 1, out: 1 }), lw('Input 2 → output 1', { act: 'sw', inp: 2, out: 1 }),
        lw('Input 1 → all outputs', { act: 'sw', inp: 1, out: 0 }), lw('Output 1 → no input (disconnect)', { act: 'sw', inp: 0, out: 1 }),
        lw('All outputs → no input (disconnect all)', { act: 'sw', inp: 0, out: 0 }), lw('Audio: input 1 → output 1', { act: 'swa', inp: 1, out: 1 })]),
      ...pjSec('Outputs', [lw('Mute output 1', { act: 'mute', out: 1 }), lw('Unmute output 1', { act: 'unmute', out: 1 }),
        lw('Lock output 1', { act: 'lock', out: 1 }), lw('Unlock output 1', { act: 'unlock', out: 1 })]),
      ...pjSec('Presets', [lw('Load preset 1', { act: 'pload', num: 1 }), lw('Load preset 2', { act: 'pload', num: 2 }), lw('Save current routing as preset 1', { act: 'psave', num: 1 })]),
      ...pjSec('Status', [lw('Get status (input on each output)', { act: 'status' }), lw('Custom LW3 command (product name)', { act: 'custom', cmd: 'GET /.ProductName' })]) ] },
    { group: 'NovaStar H series (uses Devices)', note: 'From NovaStar’s own Bitfocus Companion module. Not tried on real hardware yet. JSON on UDP 6000. Screen 1 / preset 1 = the first one in the H-series web page (check this on the real unit). Change the numbers to fit your show.', items: [
      ...pjSec('Presets', [nh('Screen 1 · load preset 1', { act: 'preset', scr: 1, num: 1 }), nh('Screen 1 · load preset 2', { act: 'preset', scr: 1, num: 2 }),
        nh('Screen 2 · load preset 1', { act: 'preset', scr: 2, num: 1 }), nh('Load preset group 1', { act: 'pgroup', num: 1 }), nh('Screen 1 · TAKE (preview → program)', { act: 'take', scr: 1 })]),
      ...pjSec('Screen', [nh('Screen 1 · fade to black ON', { act: 'ftb', scr: 1, toggle: '1' }), nh('Screen 1 · fade to black OFF', { act: 'ftb', scr: 1, toggle: '0' }),
        nh('Screen 1 · freeze ON', { act: 'freeze', scr: 1, toggle: '1' }), nh('Screen 1 · freeze OFF', { act: 'freeze', scr: 1, toggle: '0' }),
        nh('Screen 1 · brightness 100 %', { act: 'bright', scr: 1, lvl: 100 }), nh('Screen 1 · brightness 50 %', { act: 'bright', scr: 1, lvl: 50 }),
        nh('Screen 1 · test pattern ON', { act: 'tpat', scr: 1, toggle: '1' }), nh('Screen 1 · test pattern OFF', { act: 'tpat', scr: 1, toggle: '0' })]),
      ...pjSec('Custom', [nh('Custom command (freeze screen 1)', { act: 'custom', cmd: '[{"cmd":"W040A","screenId":0,"enable":1}]' })]) ] },
    { group: 'NovaStar MX series · COEX (uses Devices)', note: 'From NovaStar’s own COEX library (firmware 1.5 or newer). Not tried on real hardware yet. HTTP on port 8001. Close NovaStar VMP on other computers first: while VMP is connected the processor only takes commands from that computer.', items: [
      ...pjSec('Presets & inputs', [nm('Load preset 1', { act: 'preset', num: 1 }), nm('Load preset 2', { act: 'preset', num: 2 }), nm('Switch input to HDMI 1', { act: 'input', name: 'HDMI 1' })]),
      ...pjSec('Display', [nm('Normal (show picture)', { act: 'mode', dmode: '0' }), nm('Blackout', { act: 'mode', dmode: '1' }), nm('Freeze', { act: 'mode', dmode: '2' }),
        nm('Brightness 100 %', { act: 'bright', lvl: 100 }), nm('Brightness 50 %', { act: 'bright', lvl: 50 }), nm('Colour temperature 6500 K', { act: 'ctemp', kelvin: 6500 })]),
      ...pjSec('Test patterns', [nm('Test pattern: white', { act: 'tpat', pat: '0' }), nm('Test pattern: grid', { act: 'tpat', pat: '20' }), nm('Test pattern: grey gradient', { act: 'tpat', pat: '35' }), nm('Test pattern OFF', { act: 'tpoff' })]),
      ...pjSec('Custom', [nm('Custom API call (read screen list)', { act: 'custom', verb: 'GET', path: '/api/v1/screen' })]) ] },
    { group: 'NovaStar NovaPro UHD Jr / VX / J6 (uses Devices)', note: 'From the Bitfocus Companion NovaStar module. Not tried on real hardware yet. NovaStar binary commands on TCP 5200. Works on NovaPro UHD Jr, VX400 / VX600 / VX1000 / VX16s / VX Pro and J6 (VX600: freeze / black may not work).', items: [
      ...pjSec('Presets', [nv('Load preset 1', { act: 'preset', num: 1 }), nv('Load preset 2', { act: 'preset', num: 2 }), nv('Load preset 3', { act: 'preset', num: 3 })]),
      ...pjSec('Display', [nv('Normal (show picture)', { act: 'mode', dmode: '0' }), nv('Freeze', { act: 'mode', dmode: '1' }), nv('Black', { act: 'mode', dmode: '2' }),
        nv('Brightness 100 %', { act: 'bright', lvl: 100 }), nv('Brightness 50 %', { act: 'bright', lvl: 50 }), nv('Brightness 20 %', { act: 'bright', lvl: 20 })]),
      ...pjSec('Test patterns', [nv('Test pattern: white', { act: 'tpat', pat: '05' }), nv('Test pattern: red', { act: 'tpat', pat: '02' }), nv('Test pattern: grey scale', { act: 'tpat', pat: '09' }), nv('Test pattern OFF', { act: 'tpat', pat: '00' })]) ] }
  ];
  const lxp = (model) => (name, o) => ({ name, step: { type: 'console', ...STEP_DEFAULTS.console, model, dev: '*', ...o } });
  const LX_UNTESTED = 'From the maker’s manual and the Bitfocus Companion module. Not tried on a real console yet.';
  const maPresets = (model) => {
    const p = lxp(model), m3 = model === 'ma3', what = m3 ? 'sequence' : 'executor', ex = (n) => (m3 ? { num: n } : { page: 1, num: n });
    const nm = (n) => (m3 ? `sequence ${n}` : `executor 1.${n}`), fx = m3 ? 201 : 1;
    return [
      ...pjSec('Playback', [p(`GO · ${nm(1)}`, { act: 'go', ...ex(1) }), p(`GO · ${nm(2)}`, { act: 'go', ...ex(2) }), p(`GO BACK · ${nm(1)}`, { act: 'back', ...ex(1) }),
        p(`Pause · ${nm(1)}`, { act: 'pause', ...ex(1) }), p(`Release (off) · ${nm(1)}`, { act: 'off', ...ex(1) }),
        p(`Go to cue 1 · ${nm(1)}`, { act: 'gotocue', cue: '1', ...ex(1) }), p(`Go to cue 5 · ${nm(1)}`, { act: 'gotocue', cue: '5', ...ex(1) })]),
      ...pjSec('Levels', [p(`Executor fader 1.${fx} → 100 %`, { act: 'fader', page: 1, num: fx, lvl: 100 }), p(`Executor fader 1.${fx} → 0 %`, { act: 'fader', page: 1, num: fx, lvl: 0 }),
        p('Grand master 100 %', { act: 'gm', lvl: 100 }), p('Grand master 0 % (all dark)', { act: 'gm', lvl: 0 })]),
      ...pjSec('Other', [p('Run macro 1', { act: 'macro', num: 1 }), p('Clear programmer (ClearAll)', { act: 'clear' }),
        p(m3 ? 'Custom command (Go+ Sequence 1 Cue 3)' : 'Custom command (Goto Cue 3 Executor 1.1)', { act: 'custom', cmd: m3 ? 'Go+ Sequence 1 Cue 3' : 'Goto Cue 3 Executor 1.1' }),
        ...(m3 ? [p('Custom command (release all sequences)', { act: 'custom', cmd: 'Off Sequence Thru' })] : [p('Custom command (release all executors on page 1)', { act: 'custom', cmd: 'Off Page 1' })])]) ];
  };
  const mqp = lxp('mq'), tip = lxp('titan'), onp = lxp('onyx');
  const LIGHTING_PRESETS = [
    { group: 'grandMA2 (uses Devices ▸ Lighting consoles)', note: LX_UNTESTED + ' Command lines over Telnet (TCP 30000). “Executor 1.1” = page 1, executor 1. Change the numbers to fit your show.', items: maPresets('ma2') },
    { group: 'grandMA3 (uses Devices ▸ Lighting consoles)', note: LX_UNTESTED + ' Command lines over OSC (/cmd). Sequence numbers are the ones in the sequence pool; executor 1.201 = page 1, first fader. Change the numbers to fit your show.', items: maPresets('ma3') },
    { group: 'ChamSys MagicQ (uses Devices ▸ Lighting consoles)', note: LX_UNTESTED + ' OSC to the MagicQ OSC RX port. MagicQ’s OSC reaches playbacks 1–10 and execute pages 1–10. There is no GO BACK over OSC. Blackout follows the console’s DBO setting (momentary / latched).', items: [
      ...pjSec('Playback', [mqp('GO · playback 1', { act: 'go', num: 1 }), mqp('GO · playback 2', { act: 'go', num: 2 }), mqp('Pause · playback 1', { act: 'pause', num: 1 }),
        mqp('Release · playback 1', { act: 'off', num: 1 }), mqp('Jump to cue 1 · playback 1', { act: 'gotocue', num: 1, cue: '1' }), mqp('Jump to cue 5 · playback 1', { act: 'gotocue', num: 1, cue: '5' })]),
      ...pjSec('Levels', [mqp('Playback 1 fader → 100 %', { act: 'fader', num: 1, lvl: 100 }), mqp('Playback 1 fader → 0 %', { act: 'fader', num: 1, lvl: 0 }),
        mqp('Flash ON · playback 1', { act: 'flash', num: 1, toggle: '1' }), mqp('Flash OFF · playback 1', { act: 'flash', num: 1, toggle: '0' }),
        mqp('Execute page 1 item 1 → on (100 %)', { act: 'exec', page: 1, num: 1, lvl: 100 }), mqp('Execute page 1 item 1 → off (0 %)', { act: 'exec', page: 1, num: 1, lvl: 0 })]),
      ...pjSec('Blackout & other', [mqp('Desk blackout ON (DBO)', { act: 'dbo', toggle: '1' }), mqp('Desk blackout OFF (DBO)', { act: 'dbo', toggle: '0' }),
        mqp('Custom remote command (playback 1 to 50 %)', { act: 'custom', cmd: '1,50L' })]) ] },
    { group: 'Avolites Titan (uses Devices ▸ Lighting consoles)', note: LX_UNTESTED + ' Titan WebAPI on port 4430 (Titan v14+, desk or T2 / T3 key). Playbacks are picked by their user number (shown on the playback in Titan).', items: [
      ...pjSec('Cue lists', [tip('GO · cue list 1', { act: 'go', num: 1 }), tip('GO · cue list 2', { act: 'go', num: 2 }), tip('GO BACK · cue list 1', { act: 'back', num: 1 }),
        tip('Pause · cue list 1', { act: 'pause', num: 1 }), tip('Go to cue 1 · cue list 1', { act: 'gotocue', num: 1, cue: 1 }), tip('Go to cue 5 · cue list 1', { act: 'gotocue', num: 1, cue: 5 })]),
      ...pjSec('Playbacks', [tip('Fire playback 1 at 100 %', { act: 'fader', num: 1, lvl: 100 }), tip('Fire playback 1 at 50 %', { act: 'fader', num: 1, lvl: 50 }),
        tip('Release playback 1', { act: 'off', num: 1 }), tip('Release all playbacks', { act: 'offall' }), tip('Run macro 1', { act: 'macro', num: 1 })]),
      ...pjSec('Masters', [tip('Desk blackout ON', { act: 'dbo', toggle: '1' }), tip('Desk blackout OFF', { act: 'dbo', toggle: '0' }),
        tip('Grand master 100 %', { act: 'gm', lvl: 100 }), tip('Grand master 0 % (all dark)', { act: 'gm', lvl: 0 }),
        tip('Custom WebAPI call (tap tempo, playback 1)', { act: 'custom', cmd: 'script/2/Playbacks/TapTempo?handle_userNumber=1&panelTimeStamp=' })]) ] },
    { group: 'Obsidian NX2 / ONYX (uses Devices ▸ Lighting consoles)', note: LX_UNTESTED + ' Telnet commands from the Obsidian ONYX manual (Telnet and UDP commands). Turn Telnet on in ONYX (Network Settings ▸ Interfaces) and type the same port in Devices. Cue lists are picked by their cue list number. ONYX has no documented GO BACK, grand master or blackout command.', items: [
      ...pjSec('Cue lists', [onp('GO · cue list 1 (GQL 1)', { act: 'go', num: 1 }), onp('GO · cue list 2 (GQL 2)', { act: 'go', num: 2 }), onp('Pause · cue list 1 (PQL 1)', { act: 'pause', num: 1 }),
        onp('Release · cue list 1 (RQL 1)', { act: 'off', num: 1 }), onp('Go to cue 1 · cue list 1 (GTQ 1,1)', { act: 'gotocue', num: 1, cue: '1' }), onp('Go to cue 5 · cue list 1 (GTQ 1,5)', { act: 'gotocue', num: 1, cue: '5' })]),
      ...pjSec('Levels', [onp('Cue list 1 fader → 100 % (SQL 1,255)', { act: 'fader', num: 1, lvl: 100 }), onp('Cue list 1 fader → 50 %', { act: 'fader', num: 1, lvl: 50 }), onp('Cue list 1 fader → 0 %', { act: 'fader', num: 1, lvl: 0 })]),
      ...pjSec('Release & clear', [onp('Clear programmer (CLRCLR)', { act: 'clear' }), onp('Release all cue lists (RAQL)', { act: 'relall' }), onp('Release all cue lists, dimmer first (RAQLDF)', { act: 'reldf' }),
        onp('Release all cue lists and overrides (RAQLO)', { act: 'relallo' }), onp('Release all overrides (RAO)', { act: 'relov' }), onp('Custom Telnet command (GQL 1)', { act: 'custom', cmd: 'GQL 1' })]) ] }
  ];
  // ---- Audio console presets (they only show for consoles added in Devices ▸ Audio consoles)
  const AU_UNTESTED = 'From the maker’s protocol document and the Bitfocus Companion module. Not tried on a real console yet.';
  const aup = (model, base) => (name, o) => ({ name, step: { type: 'audio', ...STEP_DEFAULTS.audio, model, dev: '*', ...(base || {}), ...o } });
  const yamPresets = (model) => {
    const p = aup(model), S0 = AU_STRIPS[AU_MODELS[model].fam], has = (k) => !!S0[k];
    return [
      ...pjSec('Scenes', [1, 2, 3, 5, 10].map((n) => p(`Recall scene ${n}`, { act: 'scene', scene: String(n) }))),
      ...pjSec('Input channel 1', [p('Fader → 0 dB', { act: 'level', strip: 'InCh', num: 1, lvl: 0 }), p('Fader → −10 dB', { act: 'level', strip: 'InCh', num: 1, lvl: -10 }), p('Fader → off (−∞)', { act: 'level', strip: 'InCh', num: 1, lvl: -100 }),
        p('Mute', { act: 'mute', strip: 'InCh', num: 1 }), p('Unmute', { act: 'unmute', strip: 'InCh', num: 1 })]),
      ...pjSec('Mix 1', [p('Fader → 0 dB', { act: 'level', strip: 'Mix', num: 1, lvl: 0 }), p('Fader → off (−∞)', { act: 'level', strip: 'Mix', num: 1, lvl: -100 }), p('Mute', { act: 'mute', strip: 'Mix', num: 1 }), p('Unmute', { act: 'unmute', strip: 'Mix', num: 1 })]),
      ...(has('DCA') ? pjSec('DCA 1', [p('Fader → 0 dB', { act: 'level', strip: 'DCA', num: 1, lvl: 0 }), p('Fader → off (−∞)', { act: 'level', strip: 'DCA', num: 1, lvl: -100 }), p('Mute', { act: 'mute', strip: 'DCA', num: 1 }), p('Unmute', { act: 'unmute', strip: 'DCA', num: 1 })]) : []),
      ...pjSec('Mute groups', [p('Mute group 1 ON (muted)', { act: 'mute', strip: 'mg', num: 1 }), p('Mute group 1 OFF', { act: 'unmute', strip: 'mg', num: 1 }), p('Custom RCP line (channel 1 ON)', { act: 'custom', cmd: 'set MIXER:Current/InCh/Fader/On 0 0 1' })])];
  };
  const digiPresets = () => {
    const p = aup('dsd', { strip: 'Input_Channels' });
    return [
      ...pjSec('Snapshots', [p('Fire next snapshot', { act: 'snapnext' }), p('Fire previous snapshot', { act: 'snapprev' }), p('Recall snapshot 1', { act: 'snaprecall', num: 1 })]),
      ...pjSec('Input channel 1', [p('Fader → 0 dB', { act: 'level', num: 1, lvl: 0 }), p('Fader → −10 dB', { act: 'level', num: 1, lvl: -10 }), p('Fader → off (−∞)', { act: 'level', num: 1, lvl: -100 }), p('Mute', { act: 'mute', num: 1 }), p('Unmute', { act: 'unmute', num: 1 })]),
      ...pjSec('Aux output 1', [p('Fader → 0 dB', { act: 'level', strip: 'Aux_Outputs', num: 1, lvl: 0 }), p('Mute', { act: 'mute', strip: 'Aux_Outputs', num: 1 }), p('Unmute', { act: 'unmute', strip: 'Aux_Outputs', num: 1 })]),
      ...pjSec('Macros', [p('Press macro button 1', { act: 'macro', num: 1 }), p('Custom OSC (input 1 fader to −20 dB, f: = decimal)', { act: 'custom', cmd: '/Input_Channels/1/fader f:-20' })])];
  };
  const ahScenes = (p) => pjSec('Scenes', [1, 2, 3, 5, 10].map((n) => p(`Recall scene ${n}`, { act: 'scene', scene: String(n) })));
  const sqPresets = () => {
    const p = aup('asq', { strip: 'inputChannel' });
    return [...ahScenes(p),
      ...pjSec('Mutes', [p('Mute input channel 1', { act: 'mute', num: 1 }), p('Unmute input channel 1', { act: 'unmute', num: 1 }), p('Mute LR', { act: 'mute', strip: 'lr', num: 1 }), p('Unmute LR', { act: 'unmute', strip: 'lr', num: 1 }),
        p('Mute aux mix 1', { act: 'mute', strip: 'mix', num: 1 }), p('Unmute aux mix 1', { act: 'unmute', strip: 'mix', num: 1 }), p('Mute DCA 1', { act: 'mute', strip: 'dca', num: 1 }), p('Unmute DCA 1', { act: 'unmute', strip: 'dca', num: 1 }),
        p('Mute group 1 ON', { act: 'mute', strip: 'muteGroup', num: 1 }), p('Mute group 1 OFF', { act: 'unmute', strip: 'muteGroup', num: 1 })]),
      ...pjSec('Other', [p('Custom MIDI bytes (recall scene 5)', { act: 'custom', cmd: 'B0 00 00 C0 04' })])];
  };
  const dlPresets = () => {
    const p = aup('adl', { strip: 'input' });
    return [...ahScenes(p),
      ...pjSec('Mutes', [p('Mute input 1', { act: 'mute', num: 1 }), p('Unmute input 1', { act: 'unmute', num: 1 }), p('Mute group 1', { act: 'mute', strip: 'group', num: 1 }), p('Unmute group 1', { act: 'unmute', strip: 'group', num: 1 }),
        p('Mute aux 1', { act: 'mute', strip: 'aux', num: 1 }), p('Unmute aux 1', { act: 'unmute', strip: 'aux', num: 1 }), p('Mute DCA 1', { act: 'mute', strip: 'dca', num: 1 }), p('Unmute DCA 1', { act: 'unmute', strip: 'dca', num: 1 }),
        p('Mute group (mute master) 1 ON', { act: 'mute', strip: 'muteGroup', num: 1 }), p('Mute group 1 OFF', { act: 'unmute', strip: 'muteGroup', num: 1 })]),
      ...pjSec('Other', [p('Custom MIDI bytes (recall scene 5)', { act: 'custom', cmd: 'B0 00 00 C0 04' })])];
  };
  const ahMinPresets = () => { const p = aup('aav'); return [...ahScenes(p), ...pjSec('Other', [p('Custom MIDI bytes (recall scene 5)', { act: 'custom', cmd: 'B0 00 00 C0 04' })])]; };
  const x32Presets = () => {
    const p = aup('m32', { strip: 'ch' });
    return [
      ...pjSec('Scenes and cues', [p('Load scene 1', { act: 'scene', num: 1 }), p('Load scene 2', { act: 'scene', num: 2 }), p('Load scene 3', { act: 'scene', num: 3 }), p('Load snippet 1', { act: 'snippet', num: 1 }), p('Go to cue 1', { act: 'cue', num: 1 })]),
      ...pjSec('Input channel 1', [p('Fader → 0 dB', { act: 'level', num: 1, lvl: 0 }), p('Fader → −10 dB', { act: 'level', num: 1, lvl: -10 }), p('Fader → off (−∞)', { act: 'level', num: 1, lvl: -100 }), p('Mute', { act: 'mute', num: 1 }), p('Unmute', { act: 'unmute', num: 1 })]),
      ...pjSec('Main LR, buses, DCAs', [p('Main LR fader → 0 dB', { act: 'level', strip: 'st', num: 1, lvl: 0 }), p('Main LR fader → off (−∞)', { act: 'level', strip: 'st', num: 1, lvl: -100 }), p('Mute main LR', { act: 'mute', strip: 'st', num: 1 }), p('Unmute main LR', { act: 'unmute', strip: 'st', num: 1 }),
        p('Mute mix bus 1', { act: 'mute', strip: 'bus', num: 1 }), p('Unmute mix bus 1', { act: 'unmute', strip: 'bus', num: 1 }), p('Mute DCA 1', { act: 'mute', strip: 'dca', num: 1 }), p('Unmute DCA 1', { act: 'unmute', strip: 'dca', num: 1 }),
        p('Mute group 1 ON', { act: 'mute', strip: 'mg', num: 1 }), p('Mute group 1 OFF', { act: 'unmute', strip: 'mg', num: 1 })]),
      ...pjSec('Other', [p('Custom OSC (channel 1 fader to 0.75 = 0 dB)', { act: 'custom', cmd: '/ch/01/mix/fader 0.75' })])];
  };
  const AUDIO_PRESETS = [
    { group: 'Yamaha CL / QL (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' RCP lines over TCP 49280. Numbers are the ones on the console (channel 1 = CH 1). Levels are in dB.', items: yamPresets('ycl') },
    { group: 'Yamaha RIVAGE PM (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' RCP over TCP 49280. Scenes go out as text like 5.00.', items: yamPresets('ypm') },
    { group: 'Yamaha TF (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' RCP over TCP 49280. TF scenes live in bank A or B (set Scene bank).', items: yamPresets('ytf') },
    { group: 'Yamaha DM3 (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' RCP over TCP 49280. DM3 scenes live in bank A or B (set Scene bank).', items: yamPresets('ydm3') },
    { group: 'Yamaha DM7 / DM5 (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' RCP over TCP 49280. Scenes go out as text like 5.00, bank A or B.', items: yamPresets('ydm7') },
    { group: 'DiGiCo SD / Quantum (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' OSC to the console’s Rcv port (External Control ▸ DiGiCo Pad). The snapshot number is the console’s own index; check it on the first try.', items: digiPresets() },
    { group: 'Allen & Heath SQ (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' MIDI over TCP 51325 (set the MIDI channel in Devices to the console’s base channel).', items: sqPresets() },
    { group: 'Allen & Heath dLive (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' MIDI over TCP (MixRack 51325, Surface 51328). Mutes are mono channels only.', items: dlPresets() },
    { group: 'Allen & Heath Avantis / Qu / CQ / GLD (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' Scenes only; use Custom MIDI bytes for anything else, from the maker’s MIDI protocol PDF. Qu and CQ have 100 scenes.', items: ahMinPresets() },
    { group: 'Midas M32 (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' OSC on UDP 10023, the same commands as the Behringer X32.', items: x32Presets() },
    { group: 'Lawo mc² / ruby / diamond / crystal / sapphire (uses Devices ▸ Audio consoles)', note: AU_UNTESTED + ' Ember+: type the path of the parameter (as shown in an Ember+ viewer) and the value. A new step stays empty until you do.',
      items: [aup('lmc')('Set a parameter (type its path and value)', { act: 'set' })] }
  ];
  const BUILTIN_PRESETS = [
    { group: 'WATCHOUT 6 · WO6 commands (uses Devices)', note: 'WO6 protocol on the director, TCP 3040. Timelines and control cues by name. Works whatever is ticked in Devices.', items: [
      wo6('Run Timeline', { act: 'run' }), wo6('Halt Timeline', { act: 'halt' }), wo6('Kill Timeline (stop + reset)', { act: 'kill' }),
      wo6('Go to start, halted', { act: 'gototime', time: '0', state: 'pause' }), wo6('Go to start and run', { act: 'gototime', time: '0', state: 'play' }),
      wo6('Go to control cue', { act: 'gotocue', cue: 'Cue 1' }), wo6('Set variable · fade over 2 s', { act: 'setinput', key: 'Variable1', value: 1, fade: 2000 }),
      wo6('Set variable · instant', { act: 'setinput', key: 'Variable1', value: 0, fade: 0 }),
      wo6('Reset all timelines', { act: 'reset' }), wo6('Load show file', { act: 'load', path: 'C:\\Shows\\show.watch' }) ] },
    { group: 'WATCHOUT 7 · HTTP API (uses Devices)', note: 'HTTP API on the director, port 3019. Timelines and cues by ID number: fill them in (Producer: right-click ▸ Copy ID). Works whatever is ticked in Devices.', items: [
      wo7('Run Timeline (ID)', { act: 'run' }), wo7('Halt Timeline (ID)', { act: 'halt' }), wo7('Kill Timeline (stop + reset, ID)', { act: 'kill' }),
      wo7('Go to start, halted (ID)', { act: 'gototime', time: '0', state: 'pause' }), wo7('Go to start and run (ID)', { act: 'gototime', time: '0', state: 'play' }),
      wo7('Go to control cue (timeline ID + cue ID)', { act: 'gotocue', cue: '' }), wo7('Set variable · fade over 2 s', { act: 'setinput', key: 'Variable1', value: 1, fade: 2000 }),
      wo7('Set variable · instant', { act: 'setinput', key: 'Variable1', value: 0, fade: 0 }), wo7('Set cue set variant', { act: 'cueset', group: 'Language', variant: 'English' }),
      wo7('Restart WATCHOUT services (Fire buttons only)', { act: 'restart' }, true) ] },
    { group: 'Resolume (uses Devices)', items: [
      rs('Trigger clip (layer 1, clip 1)', { act: 'clip' }), rs('Trigger column 1', { act: 'column' }), rs('Next column', { act: 'nextcol' }), rs('Previous column', { act: 'prevcol' }),
      rs('Clear layer 1', { act: 'layclear' }), rs('Clear all layers (stop all)', { act: 'clearall' }), rs('Pause clip (layer 1, clip 1)', { act: 'clipdir', dir: '1' }),
      rs('Restart clip (position 0)', { act: 'clippos', value: 0 }), rs('Layer 1 opacity 0 (blackout)', { act: 'layopacity', value: 0 }), rs('Layer 1 opacity 100%', { act: 'layopacity', value: 1 }),
      rs('Composition master 0 (blackout)', { act: 'compmaster', value: 0 }), rs('Composition master 100%', { act: 'compmaster', value: 1 }), rs('Bypass layer 1', { act: 'laybypass', toggle: '1' }),
      rs('Select deck 1', { act: 'deck' }), rs('Tap tempo', { act: 'tap' }), rs('Resync tempo', { act: 'resync' }) ] },
    { group: 'Hive (uses Devices)', items: [
      hv('Play folder 1 · file 1 on layer 1 (loop)', { act: 'file', mode: '2' }), hv('Play folder 1 · file 1 on layer 1 (once)', { act: 'file', mode: '4' }),
      hv('Layer 1 · loop', { act: 'playmode', mode: '2' }), hv('Layer 1 · pause', { act: 'playmode', mode: '7' }), hv('Layer 1 · stop', { act: 'playmode', mode: '6' }),
      hv('Layer 1 intensity 100%', { act: 'intensity', value: 1 }), hv('Layer 1 intensity 0', { act: 'intensity', value: 0 }),
      hv('Mix to layer 2', { act: 'mix', value: 1 }), hv('Mix to layer 1', { act: 'mix', value: 0 }), hv('Layer 2 blend: Additive', { act: 'blend', layer: 2, blend: '1' }),
      hv('Transition 1 s · Alpha', { act: 'transition', ms: 1000, blend: '0' }), hv('Master brightness 0 (blackout)', { act: 'master', value: 0 }), hv('Master brightness 100%', { act: 'master', value: 1 }),
      hv('Playlist · play next', { act: 'plnext' }), hv('Playlist · play row 1', { act: 'plrow', row: 0 }), hv('Playlist · pause', { act: 'plpause' }) ] },
    { group: 'vMix (uses Devices)', note: 'From vMix’s function reference. Not tried on a real vMix PC yet. TCP API on port 8099. Inputs are picked by number here (1 = first input); you can also type an input’s name or key in the step.', items: [
      ...pjSec('Transitions', [vm('Cut (Preview → Output)', { act: 'cut' }), vm('Fade 1 s (Preview → Output)', { act: 'fade', ms: 1000 }), vm('Merge 1 s', { act: 'merge', ms: 1000 }),
        vm('Wipe 1 s', { act: 'wipe', ms: 1000 }), vm('Zoom 1 s', { act: 'zoom', ms: 1000 }), vm('Stinger 1', { act: 'stinger', num: 1 }), vm('Transition button 1', { act: 'trans', num: 1 }),
        vm('Fade to input 2 (1 s)', { act: 'fade', input: '2', ms: 1000 }), vm('Cut straight to input 1 (skips Preview)', { act: 'cutdirect', input: '1' }), vm('Fade to black (on / off)', { act: 'ftb' })]),
      ...pjSec('Inputs', [vm('Input 1 → Preview', { act: 'preview', input: '1' }), vm('Input 2 → Preview', { act: 'preview', input: '2' }), vm('Next input → Preview', { act: 'pvwnext' }),
        vm('Previous input → Preview', { act: 'pvwprev' }), vm('Input 1 → Output (no transition)', { act: 'active', input: '1' }), vm('Quick Play input 1', { act: 'quickplay', input: '1' })]),
      ...pjSec('Overlays', [vm('Overlay 1 IN · input 3', { act: 'ovin', ovl: 1, input: '3' }), vm('Overlay 1 OUT', { act: 'ovout', ovl: 1 }), vm('Overlay 1 in / out · input 3', { act: 'ovtoggle', ovl: 1, input: '3' }),
        vm('Overlay 2 IN · input 4', { act: 'ovin', ovl: 2, input: '4' }), vm('Overlay 2 OUT', { act: 'ovout', ovl: 2 }), vm('Overlay 1 off (no transition)', { act: 'ovoff', ovl: 1 }), vm('All overlays off', { act: 'ovalloff' })]),
      ...pjSec('Playback', [vm('Play input 1', { act: 'play', input: '1' }), vm('Pause input 1', { act: 'pause', input: '1' }), vm('Play / pause input 1', { act: 'playpause', input: '1' }),
        vm('Restart input 1', { act: 'restart', input: '1' }), vm('Next item in input 1', { act: 'nextitem', input: '1' }), vm('Previous item in input 1', { act: 'previtem', input: '1' }),
        vm('Go to item 1 in input 1', { act: 'selectindex', input: '1', value: '1' }), vm('Start playlist', { act: 'plstart' }), vm('Stop playlist', { act: 'plstop' })]),
      ...pjSec('Record & stream', [vm('Start recording', { act: 'recstart' }), vm('Stop recording', { act: 'recstop' }), vm('Start streaming (all streams)', { act: 'strstart' }),
        vm('Stop streaming (all streams)', { act: 'strstop' }), vm('Start external output', { act: 'extstart' }), vm('Stop external output', { act: 'extstop' }),
        vm('Start MultiCorder', { act: 'mcstart' }), vm('Stop MultiCorder', { act: 'mcstop' }), vm('Snapshot of the output', { act: 'snapshot' })]),
      ...pjSec('Audio', [vm('Master volume 100', { act: 'mastervol', value: '100' }), vm('Master volume 0', { act: 'mastervol', value: '0' }), vm('Master audio OFF (mute)', { act: 'masteroff' }),
        vm('Master audio ON', { act: 'masteron' }), vm('Input 1 volume 100', { act: 'volume', input: '1', value: '100' }), vm('Input 1 volume 0', { act: 'volume', input: '1', value: '0' }),
        vm('Input 1 fade volume to 0 over 2 s', { act: 'volfade', input: '1', value: '0', ms: 2000 }), vm('Input 1 audio OFF (mute)', { act: 'audiooff', input: '1' }), vm('Input 1 audio ON', { act: 'audioon', input: '1' })]),
      ...pjSec('Titles & scripts', [vm('Set title text (input 3)', { act: 'settext', input: '3', name: 'Headline.Text', value: 'Welcome' }), vm('Countdown start (input 3)', { act: 'cdstart', input: '3' }),
        vm('Countdown stop (input 3)', { act: 'cdstop', input: '3' }), vm('Countdown set to 5 minutes (input 3)', { act: 'cdset', input: '3', value: '00:05:00' }),
        vm('Start script “Script1”', { act: 'scriptstart', value: 'Script1' }), vm('Stop script “Script1”', { act: 'scriptstop', value: 'Script1' }), vm('Stop all scripts', { act: 'scriptstopall' }),
        vm('T-bar to A (0)', { act: 'tbar', value: '0' }), vm('Custom function (input 1 zoom 2×)', { act: 'custom', fn: 'SetZoom', params: 'Input=1&Value=2' })]),
      ...pjSec('Sequences', [{ name: 'Input 2 → Preview, wait 0.5 s, Fade 1 s', steps: [{ type: 'vmix', ...STEP_DEFAULTS.vmix, act: 'preview', input: '2' }, { type: 'wait', ms: 500 }, { type: 'vmix', ...STEP_DEFAULTS.vmix, act: 'fade', ms: 1000 }] }]) ] },
    { group: 'Millumin (uses Devices)', note: 'From Millumin’s official OSC documentation (Millumin 4 and 5). Not tried on a real Millumin computer yet. OSC on port 5000. Columns and boards: a number (1 = first) or the name shown in Millumin. Layer commands go to the layer you name in the step, or to the layer selected in Millumin when the name is empty.', items: [
      ...pjSec('Columns', [ml('Launch column 1', { act: 'col', target: '1' }), ml('Launch column 2', { act: 'col', target: '2' }), ml('Launch column by name (“Intro”)', { act: 'col', target: 'Intro' }),
        ml('Launch or stop column 1', { act: 'coltoggle', target: '1' }), ml('Launch next column', { act: 'colnext' }), ml('Launch previous column', { act: 'colprev' }), ml('Stop column', { act: 'colstop' })]),
      ...pjSec('Timeline', [ml('Play', { act: 'play' }), ml('Pause', { act: 'pause' }), ml('Play / pause', { act: 'playpause' }), ml('Go to start (0 s)', { act: 'gototime', time: '0' }),
        ml('Go to 1 minute', { act: 'gototime', time: '00:01:00.000' }), ml('Go to segment “Act 1”', { act: 'segment', target: 'Act 1' })]),
      ...pjSec('Layers & media', [ml('Start media of column 1 (selected layer)', { act: 'mstart', target: '1' }), ml('Restart media (selected layer)', { act: 'mstart', target: '' }),
        ml('Pause media (selected layer)', { act: 'mpause' }), ml('Start / pause media (selected layer)', { act: 'mstartpause' }), ml('Stop media (selected layer)', { act: 'mstop' }),
        ml('Media to start (selected layer)', { act: 'mtime', time: '0' }), ml('Media speed 100 % (selected layer)', { act: 'mspeed', value: 1 }),
        ml('Layer “Layer 1” opacity 100 %', { act: 'opacity', layer: 'Layer 1', value: 1 }), ml('Layer “Layer 1” opacity 0 (fade 1 s)', { act: 'opacity', layer: 'Layer 1', value: 0, fade: 1000 }),
        ml('Select layer “Layer 1”', { act: 'laysel', layer: 'Layer 1' })]),
      ...pjSec('Masters', [ml('Master video 0 (blackout)', { act: 'mvideo', value: 0 }), ml('Master video 100 %', { act: 'mvideo', value: 1 }), ml('Master video fade to 0 over 2 s', { act: 'mvideo', value: 0, fade: 2000 }),
        ml('Master audio 0 (mute)', { act: 'maudio', value: 0 }), ml('Master audio 100 %', { act: 'maudio', value: 1 }), ml('Master DMX 0', { act: 'mdmx', value: 0 }), ml('Master DMX 100 %', { act: 'mdmx', value: 1 })]),
      ...pjSec('Output & project', [ml('Enter full screen', { act: 'fson' }), ml('Exit full screen', { act: 'fsoff' }), ml('Show test card', { act: 'tcon' }), ml('Hide test card', { act: 'tcoff' }),
        ml('Enable workspace', { act: 'wson' }), ml('Disable workspace', { act: 'wsoff' }), ml('Select board 1', { act: 'board', target: '1' }), ml('Save project', { act: 'save' }),
        ml('Open project', { act: 'open', path: '/Users/show/Desktop/Show.millumin' }), ml('Custom OSC (pause all)', { act: 'custom', address: '/action/pause', args: '' })]) ] },
    { group: 'StageWall Production (uses Devices)', note: 'From StageWall Production’s own README (Show control: OSC UDP port 47816). Not tried on a real StageWall yet. Add the Production computer in Devices. Scenarios by number (1 = first) or by the name shown in StageWall. Display computers are numbered as in StageWall (Display 1, 2…). Volume goes 0–1.', items: [
      ...pjSec('Scenarios', [sg('Go scenario 1', { act: 'go', target: '1' }), sg('Go scenario 2', { act: 'go', target: '2' }), sg('Go scenario 3', { act: 'go', target: '3' }), sg('Go scenario by name (“Intro”)', { act: 'go', target: 'Intro' }),
        sg('Next scenario', { act: 'next' }), sg('Previous scenario', { act: 'prev' })]),
      ...pjSec('Playback', [sg('Play', { act: 'play' }), sg('Pause', { act: 'pause' }), sg('Play / pause', { act: 'toggle' })]),
      ...pjSec('Volume', [sg('Production volume 0 (mute)', { act: 'volume', value: 0 }), sg('Production volume 100 %', { act: 'volume', value: 1 }), sg('Production volume fade to 0 over 2 s', { act: 'volume', value: 0, fade: 2000 }),
        sg('Display 1 volume 0 (mute)', { act: 'dvolume', display: 1, value: 0 }), sg('Display 1 volume 100 %', { act: 'dvolume', display: 1, value: 1 }), sg('Display 2 volume 100 %', { act: 'dvolume', display: 2, value: 1 }),
        sg('Custom OSC (next scenario)', { act: 'custom', address: '/stagewall/next', args: '' })]) ] },
    { group: 'Kommander (uses Devices)', note: 'From the Bitfocus Companion module for Kommander T3 (its actions and messages). Not tried on a real Kommander yet. WebSocket port 1702. Plans, groups and timelines are called by number (1 = first); “call by name” needs the group name and plan name exactly as in Kommander. Goes to every Kommander computer ticked in Devices ▸ Media servers.', items: [
      ...pjSec('Plans', [km('Call plan 1', { act: 'plan', num: 1 }), km('Call plan 2', { act: 'plan', num: 2 }), km('Call plan 3', { act: 'plan', num: 3 }), km('Next plan', { act: 'plannext' }), km('Previous plan', { act: 'planprev' }),
        km('Call plan by name (“Group 1” / “Intro”)', { act: 'planname', group: 'Group 1', plan: 'Intro' }), km('Plan group 1', { act: 'group', num: 1 }), km('Next plan group', { act: 'groupnext' }), km('Previous plan group', { act: 'groupprev' })]),
      ...pjSec('Playback', [km('Play', { act: 'play' }), km('Pause', { act: 'pause' }), km('Stop', { act: 'stop' }),
        km('Timeline 1 · toggle', { act: 'timeline', num: 1, status: 1 }), km('Timeline 1 · play', { act: 'timeline', num: 1, status: 2 }), km('Timeline 1 · pause', { act: 'timeline', num: 1, status: 3 }), km('Timeline 1 · stop', { act: 'timeline', num: 1, status: 4 }),
        km('Page up', { act: 'pageup' }), km('Page down', { act: 'pagedown' })]),
      ...pjSec('Sound', [km('Mute / unmute', { act: 'mute' }), km('Volume up', { act: 'volup' }), km('Volume down', { act: 'voldown' }), km('Volume 100', { act: 'volset', value: '100' }), km('Volume 50', { act: 'volset', value: '50' }), km('Volume 0', { act: 'volset', value: '0' })]),
      ...pjSec('Screen & output', [km('Screen on / off (black screen)', { act: 'blackscreen' }), km('Brightness up', { act: 'brightup' }), km('Brightness down', { act: 'brightdown' }), km('Brightness 0', { act: 'brightset', value: '0' }),
        km('Contrast up', { act: 'contrastup' }), km('Contrast down', { act: 'contrastdown' }), km('Contrast 0', { act: 'contrastset', value: '0' }),
        km('All outputs on', { act: 'outon' }), km('All outputs off', { act: 'outoff' }), km('Switch master / backup role', { act: 'master' }), km('Lock / unlock', { act: 'lock' }),
        km('Custom message (Mute)', { act: 'custom', name: 'Mute' })]),
      ...pjSec('Sequences', [{ name: 'Plan 1, wait 2 s, plan 2', steps: [{ type: 'kommander', ...STEP_DEFAULTS.kommander, act: 'plan', num: 1 }, { type: 'wait', ms: 2000 }, { type: 'kommander', ...STEP_DEFAULTS.kommander, act: 'plan', num: 2 }] }]) ] },
    ...SWITCHER_PRESETS,
    ...LIGHTING_PRESETS,
    ...AUDIO_PRESETS,
    { group: 'PJLink projectors (uses Devices)', note: 'Every PJLink class 1 and class 2 command. Goes to every projector ticked in Devices ▸ Projectors (pick one projector in the step to send to just that one). Input numbers: 1x RGB, 2x Video, 3x Digital, 4x Storage, 5x Network; which socket is which depends on the projector. Class 2 needs a class 2 projector (“PJLink class?” tells you). Answers to “?” commands show in the step result and the log.', items: [
      ...pjSec('Power & shutter', [
      pj('Power on', 'POWR 1'), pj('Power off (standby)', 'POWR 0'),
      pj('Shutter / AV mute ON (video + audio)', 'AVMT 31'), pj('Shutter / AV mute OFF (video + audio)', 'AVMT 30'),
      pj('Video mute ON', 'AVMT 11'), pj('Video mute OFF', 'AVMT 10'),
      pj('Audio mute ON', 'AVMT 21'), pj('Audio mute OFF', 'AVMT 20'),
      pj('Freeze ON (class 2)', 'FREZ 1', '2'), pj('Freeze OFF (class 2)', 'FREZ 0', '2') ]),
      ...pjSec('Inputs', [
      ...[1, 2, 3, 4, 5, 6].map((n) => pj(`Input: Digital ${n} (HDMI / DVI / SDI)`, `INPT 3${n}`)),
      ...[1, 2, 3].map((n) => pj(`Input: RGB ${n} (VGA)`, `INPT 1${n}`)),
      ...[1, 2, 3].map((n) => pj(`Input: Video ${n} (composite / S-video)`, `INPT 2${n}`)),
      ...[1, 2].map((n) => pj(`Input: Storage ${n} (USB / media player)`, `INPT 4${n}`)),
      ...[1, 2].map((n) => pj(`Input: Network ${n} (LAN / HDBaseT)`, `INPT 5${n}`)) ]),
      ...pjSec('Status queries', [
      pj('Power status?', 'POWR ?'), pj('Current input?', 'INPT ?'), pj('Mute status?', 'AVMT ?'),
      pj('Error status? (fan, lamp, temp, cover, filter, other)', 'ERST ?'), pj('Lamp hours?', 'LAMP ?'), pj('Available inputs?', 'INST ?'),
      pj('Projector name?', 'NAME ?'), pj('Manufacturer?', 'INF1 ?'), pj('Model?', 'INF2 ?'), pj('Other info?', 'INFO ?'), pj('PJLink class?', 'CLSS ?') ]),
      ...pjSec('Class 2', [
      pj('Speaker volume up', 'SVOL 1', '2'), pj('Speaker volume down', 'SVOL 0', '2'),
      pj('Microphone volume up', 'MVOL 1', '2'), pj('Microphone volume down', 'MVOL 0', '2'),
      pj('Freeze status?', 'FREZ ?', '2'), pj('Input list (class 2)?', 'INST ?', '2'), pj('Name of input Digital 1?', 'INNM ?31', '2'),
      pj('Input resolution?', 'IRES ?', '2'), pj('Recommended resolution?', 'RRES ?', '2'),
      pj('Serial number?', 'SNUM ?', '2'), pj('Software version?', 'SVER ?', '2'),
      pj('Filter hours?', 'FILT ?', '2'), pj('Replacement lamp model?', 'RLMP ?', '2'), pj('Replacement filter model?', 'RFIL ?', '2') ]),
      ...pjSec('Sequences', [
      { name: 'Projector start-up: power on → wait 30 s → Digital 1', steps: [{ type: 'pjlink', ...STEP_DEFAULTS.pjlink, dev: '*', command: 'POWR 1' }, { type: 'wait', ms: 30000 }, { type: 'pjlink', ...STEP_DEFAULTS.pjlink, dev: '*', command: 'INPT 31' }] },
      { name: 'Projector shutdown: shutter → wait 2 s → power off', steps: [{ type: 'pjlink', ...STEP_DEFAULTS.pjlink, dev: '*', command: 'AVMT 31' }, { type: 'wait', ms: 2000 }, { type: 'pjlink', ...STEP_DEFAULTS.pjlink, dev: '*', command: 'POWR 0' }] } ]),
    ] },
    { group: 'OSC', items: [
      { name: 'QLab · GO (port 53000)', step: { type: 'osc', host: '127.0.0.1', port: 53000, address: '/go', args: '' } },
      { name: 'QLab · start cue number 1', step: { type: 'osc', host: '127.0.0.1', port: 53000, address: '/cue/1/start', args: '' } },
      { name: 'ETC Eos · fire cue 1 (port 8000)', step: { type: 'osc', host: '127.0.0.1', port: 8000, address: '/eos/cue/1/fire', args: '' } },
      { name: 'OSC · float value 0–1', step: { type: 'osc', host: '127.0.0.1', port: 8000, address: '/fader/1', args: 'f:0.75' } },
      { name: 'OSC · text message', step: { type: 'osc', host: '127.0.0.1', port: 8000, address: '/message', args: '"hello"' } } ] },
    { group: 'Bitfocus Companion (OSC, port 12321)', items: [
      { name: 'Companion · press button page 1 / row 0 / column 0', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/0/0/press', args: '' } },
      { name: 'Companion · button down (hold)', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/0/0/down', args: '' } },
      { name: 'Companion · button up (release)', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/0/0/up', args: '' } },
      { name: 'Companion · rotate knob right', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/3/0/rotate-right', args: '' } },
      { name: 'Companion · rotate knob left', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/3/0/rotate-left', args: '' } },
      { name: 'Companion · set button text', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/location/1/0/0/style/text', args: '"LIVE"' } },
      { name: 'Companion · set custom variable', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/custom-variable/showcaptain/value', args: '"1"' } },
      { name: 'Companion · rescan USB surfaces', step: { type: 'osc', host: '127.0.0.1', port: 12321, address: '/surfaces/rescan', args: '' } } ] },
    { group: 'HTTP', items: [
      { name: 'GET request', step: { type: 'http', method: 'GET', url: 'http://127.0.0.1:8080/trigger', headers: '', body: '' } },
      { name: 'POST JSON webhook', step: { type: 'http', method: 'POST', url: 'http://127.0.0.1:8080/hook', headers: 'Content-Type: application/json', body: '{"event":"marker","name":"cue"}' } },
      { name: 'Shelly (Gen1) relay ON', step: { type: 'http', method: 'GET', url: 'http://192.168.1.60/relay/0?turn=on', headers: '', body: '' } },
      { name: 'Shelly (Gen1) relay OFF', step: { type: 'http', method: 'GET', url: 'http://192.168.1.60/relay/0?turn=off', headers: '', body: '' } },
      { name: 'Tasmota power ON', step: { type: 'http', method: 'GET', url: 'http://192.168.1.61/cm?cmnd=Power%20On', headers: '', body: '' } },
      { name: 'Tasmota power OFF', step: { type: 'http', method: 'GET', url: 'http://192.168.1.61/cm?cmnd=Power%20Off', headers: '', body: '' } } ] },
    { group: 'TCP / UDP', items: [
      { name: 'TCP · text line + CR LF', step: { type: 'tcp', ...STEP_DEFAULTS.tcp, payload: 'PLAY', eol: 'crlf' } },
      { name: 'TCP · hex bytes', step: { type: 'tcp', ...STEP_DEFAULTS.tcp, payload: '01 02 03 FF', fmt: 'hex', eol: 'none' } },
      { name: 'TCP · send and read reply (500 ms)', step: { type: 'tcp', ...STEP_DEFAULTS.tcp, payload: 'STATUS?', eol: 'crlf', readMs: 500 } },
      { name: 'UDP · text', step: { type: 'udp', ...STEP_DEFAULTS.udp, payload: 'GO', eol: 'none' } },
      { name: 'UDP · hex bytes', step: { type: 'udp', ...STEP_DEFAULTS.udp, payload: '7E 00 01', fmt: 'hex', eol: 'none' } } ] },
    { group: 'Wait', items: [
      { name: 'Wait 500 ms', step: { type: 'wait', ms: 500 } }, { name: 'Wait 1 s', step: { type: 'wait', ms: 1000 } },
      { name: 'Wait 5 s', step: { type: 'wait', ms: 5000 } }, { name: 'Wait 30 s', step: { type: 'wait', ms: 30000 } } ] }
  ];

  const newStep = (type) => Object.assign({ type, on: true }, JSON.parse(JSON.stringify(STEP_DEFAULTS[type])));
  // Run one step. Cue / transport steps act on this app; the rest go to the network engine in the main process.
  async function execStep(s, opts) {
    try {
      const lanes = expandDeviceStep(s, !!(opts && opts.verify));
      if (lanes) return await runLanes(lanes);
      if (s.type === 'deckpage') {            // Stream Deck page: the deck this key / knob belongs to
        const deck = opts && opts.deck ? S.fire.items.find((i) => i.id === opts.deck && i.kind === 'deck') : null;
        if (!deck) return { ok: false, info: 'this step only works on a Stream Deck key or knob' };
        deckGoPage(deck, s.op === 'next' ? dpgOf(deck) + 1 : s.op === 'prev' ? dpgOf(deck) - 1 : clamp(Math.round(fnum(s.n, 1)), 1, deck.dpages.length) - 1);
        return { ok: true, info: `deck page ${dpgOf(deck) + 1} of ${deck.dpages.length}` };
      }
      if (s.type === 'freset') {              // Reset faders / knobs: back to their Default value, sent out like a double-click
        const pg = curPage();          // the page on screen: the button was pressed there
        const list = S.fire.items.filter((i) => (i.kind === 'slider' || i.kind === 'knob') && !i.sub && i.enabled !== false && (s.scope === 'all' || (s.scope === 'one' ? i.id === s.target : i.page === pg)));
        if (!list.length) return { ok: false, info: s.scope === 'one' ? 'fader / knob not found (was it deleted?)' : 'no faders or knobs to reset' };
        for (const t of list) { t.value = t.def; paintSliderEl(t); sliderSend(t, true); remoteEvt('value', { id: t.id, value: t.value }); }
        scheduleSave();
        return { ok: true, info: `reset ${list.length} fader${list.length === 1 ? '' : 's'} / knob${list.length === 1 ? '' : 's'}` };
      }
      if (s.type === 'page') {                // Surface page: this window and every remote switch to it
        if (s.op !== 'goto') { stepPage(s.op === 'next' ? 1 : -1, 'action'); remoteEvt('page', { id: curPage() }); return { ok: true, info: 'page: ' + pageName(curPage()) }; }
        return goPage(s.pageId, 'action') ? { ok: true, info: 'page: ' + pageName(s.pageId) } : { ok: false, info: 'page not found (was it deleted?)' };
      }
      if (s.type === 'schedule') {            // Scheduling module: pause / resume every scheduled time
        const on = schedSetOn(s.op === 'resume' ? true : s.op === 'pause' ? false : !S.fire.schedule.on);
        setStatus(on ? 'Schedule resumed' : 'Schedule paused: nothing is pressed until it is resumed');
        return { ok: true, info: on ? 'schedule resumed' : 'schedule paused' };
      }
      if (ENGINE && (s.type === 'cue' || s.type === 'transport')) return await window.native.engineCue(s);   // TC Cue plays the show
      if (s.type === 'cue') {
        const i = S.cues.findIndex((c) => c.id === s.cueId);
        if (i < 0) return { ok: false, info: 'cue not found (was it deleted?)' };
        if (E.tod) { todBlock(); return { ok: false, info: 'Time of day is running: it overrides the cues' }; }
        selectCue(i); await goCue(i); selected = i; highlightCues();
        return { ok: true, info: `GO cue ${i + 1} · ${S.cues[i].name}` };
      }
      if (s.type === 'transport') {
        const op = s.op;
        if (op === 'toggle') await togglePause();
        else if (op === 'play') await playManual();
        else if (op === 'pause') pauseNow();
        else if (op === 'stop') stopNow();
        else if (op === 'go') await goSelected();
        else if (op === 'next') selectCue(selected + 1);
        else if (op === 'prev') selectCue(selected - 1);
        return { ok: true, info: 'transport: ' + op };
      }
      return await window.native.cmdRun(s);
    } catch (err) { return { ok: false, info: String(err.message || err) }; }
  }

  function cleanStep(s) {
    const type = s && TYPE_LABEL[s.type] ? s.type : null;
    if (!type) return null;
    const out = Object.assign({}, STEP_DEFAULTS[type]);
    if (type === 'transport' && !['toggle','play','pause','stop','go','next','prev'].includes(s.op)) s = Object.assign({}, s, { op: 'toggle' });
    if (type === 'page' && !['goto', 'next', 'prev'].includes(s.op)) s = Object.assign({}, s, { op: 'goto' });
    if (type === 'deckpage' && !['goto', 'next', 'prev'].includes(s.op)) s = Object.assign({}, s, { op: 'next' });
    if (type === 'schedule' && !['pause', 'resume', 'toggle'].includes(s.op)) s = Object.assign({}, s, { op: 'toggle' });
    if (type === 'freset' && !['page', 'all', 'one'].includes(s.scope)) s = Object.assign({}, s, { scope: 'page' });
    for (const k of Object.keys(out)) if (s[k] !== undefined && typeof s[k] === typeof out[k]) out[k] = s[k];
    if (typeof s.port === 'string' && Number.isFinite(Number(s.port))) out.port = Number(s.port);
    if (type === 'companion') out.opts = isObj(s.opts) ? JSON.parse(JSON.stringify(s.opts)) : {};
    out.type = type;
    out.on = s.on !== false;
    if (typeof s.sid === 'string' && /^[\w-]{1,24}$/.test(s.sid)) out.sid = s.sid;      // Toggle with separate commands: ON step id
    if (typeof s.of === 'string' && /^[\w-]{1,24}$/.test(s.of)) out.of = s.of;          // … and the OFF step made from it
    if (s.own === true) out.own = true;                                                  // OFF step changed by hand: no longer follows ON
    return out;
  }
  function cleanMarkers(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    return arr.filter(isObj).slice(0, 200).map((m, n) => {
      let id = typeof m.id === 'string' && m.id ? m.id.slice(0, 24) : mkid();
      while (seen.has(id)) id = mkid();
      seen.add(id);
      return {
        id, name: String(m.name ?? `Marker ${n + 1}`).slice(0, 80),
        offset: Math.max(-86400, Math.min(86400 * 2, Number(m.offset) || 0)),
        on: m.on !== false,
        ...(m.auto === true ? { auto: true } : {}),   // switched off because it is outside its cue (comes back on inside)
        color: /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color.toLowerCase() : '',
        delay: Math.max(0, Math.min(3600000, Number(m.delay) || 0)),
        steps: (Array.isArray(m.steps) ? m.steps : []).slice(0, 100).map(cleanStep).filter(Boolean)
      };
    });
  }
  // Markers live inside their cue. One left outside (the cue was shortened, or its start moved past it) is switched off,
  // and switches back on once it is inside again. A marker the user switched off stays off.
  const mkSpan = (g) => (g.open ? Infinity : g.e - g.s);
  function mkInside(c, m, g) {
    g = g || cueGeom(c);
    if (!g) return true;
    const eps = 0.5 / E.rate.fps;
    return m.offset >= -eps && m.offset <= mkSpan(g) + eps;
  }
  function fitMarkers() {
    for (const c of S.cues) {
      const g = cueGeom(c);
      if (!g || !c.markers) continue;
      for (const m of c.markers) {
        const ins = mkInside(c, m, g);
        if (!ins && m.on) { m.on = false; m.auto = true; }
        else if (ins && m.auto) { m.on = true; delete m.auto; }
      }
    }
  }
  const findMarker = (i, id) => { const c = S.cues[i]; return c ? c.markers.find((m) => m.id === id) : null; };
  const markerAbs = (c, m) => { const g = cueGeom(c); return g ? g.s + m.offset : null; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- running a marker
  function cmdLog(ok, text) {
    E.cmdLog.push({ t: new Date(), ok, text });
    if (E.cmdLog.length > 60) E.cmdLog.shift();
    if (selMk) renderMkLog();
  }
  let abortGen = 0;
  async function runMarker(m, cueName, only) {
    const gen = abortGen;
    const tag = `${cueName || 'cue'} · ${m.name || 'marker'}`;
    cmdLog(true, `▶ ${tag}`);
    let allOk = true;
    try {
      if (!only && m.delay > 0) { cmdLog(true, `   delay ${m.delay} ms`); await sleep(m.delay); }
      for (const s of (only ? [only] : m.steps)) {
        if (gen !== abortGen) { cmdLog(false, `   aborted`); return false; }
        if (!s.on) continue;
        if (fireOnly(s) && !m.fire) { cmdLog(false, '   skipped: “Restart WATCHOUT services” only runs from Fire buttons'); continue; }
        if (s.type === 'wait') { if (!only) { cmdLog(true, `   wait ${s.ms} ms`); await sleep(Math.max(0, Number(s.ms) || 0)); } continue; }
        const res = await execStep(s, m.deck ? { deck: m.deck } : undefined);
        cmdLog(res.ok, `   ${TYPE_LABEL[s.type]} ${res.ok ? '✓' : '✗'} ${res.info}`);
        if (!res.ok) { allOk = false; setStatus(`${tag}: ${TYPE_LABEL[s.type]} failed — ${res.info}`, 'err'); }
        if (only) return res;
      }
    } catch (err) { allOk = false; cmdLog(false, `   error: ${err.message}`); }
    return allOk;
  }
  function fireMarkers(prev, pos) {
    const a = E.active;
    if (!a || a.kind !== 'cue') return;
    const c = S.cues[a.index];
    if (!c || !c.markers.length) return;
    for (const m of c.markers) {
      if (!m.on || !m.steps.length) continue;
      const t = a.startPos + m.offset;
      if (t > prev && t <= pos) runMarker(m, c.name || `Cue ${a.index + 1}`);
    }
  }

  // ---- add / select / delete
  function addMarker(i, atSec) {
    const c = S.cues[i], g = c && cueGeom(c);
    if (!c) { setStatus('Select a cue first', 'warn'); return; }
    if (!g) { setStatus('Fix the cue’s start timecode first', 'err'); return; }
    if (atSec == null) {
      const ph = playheadSec();
      atSec = ph >= g.s && ph <= g.e ? ph : g.s;
    }
    const n = c.markers.length + 1;
    const m = { id: mkid(), name: `Marker ${n}`, offset: clamp(Math.round((atSec - g.s) * E.rate.fps) / E.rate.fps, 0, mkSpan(g)), on: true, color: '', delay: 0, steps: [] };
    c.markers.push(m);
    renderList(); renderTimeline();
    selectMarker(i, m.id);
    scheduleSave();
    return m;
  }
  function deleteMarkers(set) {
    const ids = new Set(set.map((x) => x.id));
    for (const c of S.cues) c.markers = c.markers.filter((m) => !ids.has(m.id));
    mkMulti = []; selMk = null; syncPtabs(); setPtab('cue');
    inspFor = -1; renderList(); renderTimeline(); highlightCues(); scheduleSave();
  }
  function deleteMarker(i, id) {
    const c = S.cues[i];
    if (!c) return;
    c.markers = c.markers.filter((m) => m.id !== id);
    if (selMk && selMk.id === id) { selMk = null; syncPtabs(); setPtab('cue'); }
    inspFor = -1; renderList(); renderTimeline(); highlightCues();
    scheduleSave();
  }
  function selectMarker(i, id) {
    selected = i;
    selMk = { i, id };
    mkMulti = [];
    syncPtabs();
    setPtab('marker');
    highlightCues();
    renderTimeline();
    renderMarkerPane();
    scrollSelectedIntoView();
  }
  function setPtab(name) {
    if (name === 'marker' && !selMk) name = 'cue';
    $$('.ptab').forEach((b) => b.classList.toggle('active', b.dataset.ptab === name));
    $('#pCue').classList.toggle('hidden', name !== 'cue');
    $('#pMarker').classList.toggle('hidden', name !== 'marker');
    $('#pOutputs').classList.toggle('hidden', name !== 'outputs');
    E.ptab = name;
  }
  function syncPtabs() {
    const b = $('.ptab[data-ptab="marker"]');
    b.classList.toggle('hidden', !selMk);
    if (!selMk && E.ptab === 'marker') setPtab('cue');
  }

  // ---- marker properties pane
  // names of the timelines WATCHOUT reports (offered when typing a timeline in a WATCHOUT step)
  function woTlDatalist() {
    const dir = woDirOf({}), L = dir && WO.links[dir.ip], tls = L && L.show ? L.show.tls : [];
    return `<datalist id="woTls">${tls.map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist>`;
  }
  function compStepHtml(s) {
    const D = S.devices.comp, st = COMP.st[s.conn], conn = compConn(s.conn);
    const sel = (key, label, first, items, cur) => `<label class="sf wide">${label}<select data-sf="${key}"><option value="">${first}</option>${items.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}${cur && !items.some(([v]) => v === cur) ? `<option value="${esc(cur)}" selected>${esc(cur)} (not available)</option>` : ''}</select></label>`;
    let html = sel('conn', 'Connection', '— choose a connection —', D.conns.map((c) => [c.id, (c.label || 'Connection') + (c.on ? '' : ' (off)')]), s.conn);
    if (!s.conn) return html;
    if (!conn) return html;
    const acts = st ? st.actions.slice().sort((a, b) => a.name.localeCompare(b.name)) : [];
    html += sel('act', 'Action', acts.length ? '— choose an action —' : '— the module has not listed its actions (is it running?) —', acts.map((a) => [a.id, a.name]), s.act);
    const a = acts.find((x) => x.id === s.act);
    if (a) {
      if (a.description) html += `<div class="sf wide muted small">${esc(a.description)}</div>`;
      html += a.options.map((f) => window.SCComp.fieldHtml(f, s.opts[f.id] !== undefined ? s.opts[f.id] : window.SCComp.defaultOf(f), 'data-so')).join('');
    }
    return html;
  }
  function compOptDef(step, id) { const st = COMP.st[step.conn], a = st && st.actions.find((x) => x.id === step.act); return a && a.options.find((f) => f.id === id); }
  function stepFieldsHtml(s, ctx) {
    if (s.type === 'companion') return compStepHtml(s);
    return STEP_FIELDS[s.type].filter((f) => !f[4] || f[4](s)).map(([k, labelDef, kind, optsDef]) => {
      const v = s[k], label = typeof labelDef === 'function' ? labelDef(s) : labelDef;
      if (k === 'toggle' && ctx && ctx.toggle) return `<label class="sf wide">${esc(label)}<span class="muted tfollow">follows the button: ON sends “On”, OFF sends “Off”</span></label>`;
      const opts = typeof optsDef === 'function' ? optsDef(s, ctx) : optsDef;
      let ctl;
      if (kind === 'cuesel') ctl = `<select data-sf="${k}"><option value="">— choose a cue —</option>${S.cues.map((c, i) => `<option value="${esc(c.id)}"${v === c.id ? ' selected' : ''}>${i + 1}. ${esc(c.name || 'Untitled')}</option>`).join('')}</select>`;
      else if (kind === 'sel') ctl = `<select data-sf="${k}">${Object.keys(opts).map((o) => `<option value="${esc(o)}"${String(v) === o ? ' selected' : ''}>${esc(opts[o])}</option>`).join('')}</select>`;
      else if (kind === 'area') ctl = `<textarea data-sf="${k}" rows="${k === 'payload' ? 2 : 3}" spellcheck="false">${esc(v)}</textarea>`;
      else if (kind === 'number') ctl = `<input type="number" data-sf="${k}" value="${esc(v)}" min="0">`;
      else if (kind === 'float') ctl = `<input type="number" data-sf="${k}" value="${esc(v)}" step="any">`;
      else ctl = `<input type="text" data-sf="${k}" value="${esc(v)}" spellcheck="false"${k === 'command' ? ' list="pjCmds"' : k === 'tl' && s.type === 'watchout' ? ' list="woTls"' : ''}>${k === 'tl' && s.type === 'watchout' ? woTlDatalist() : ''}`;
      const wide = kind === 'area' || ['url', 'args', 'command', 'address', 'act', 'tl', 'path', 'dev', 'cue', 'param', 'model', 'screens', 'value'].includes(k) || (s.type === 'custom' && k === 'cmd') || (k === 'mode' && s.type === 'hive') || ((s.type === 'vmix' || s.type === 'millumin' || s.type === 'stagewall' || s.type === 'kommander') && ['input', 'target', 'layer', 'fn', 'params', 'name', 'time', 'group', 'plan'].includes(k)) || (k === 'blend' && s.type === 'hive');
      return `<label class="sf${wide ? ' wide' : ''}">${esc(label)}${ctl}</label>`;
    }).join('');
  }
  const fireOnly = (st) => st && st.type === 'watchout' && st.act === 'restart';
  // Insert preset: a pop-up list where each group folds open / closed (all closed at first, remembered while the app runs)
  const presetOpen = new Set();
  // A button set to Toggle sends an ON value, then an OFF value. Only steps that carry a value can use that (withToggleValue below):
  // presets without any such step (go to a cue, take, wait, page…) are hidden from the list while the button is a toggle.
  const hasSet = (st) => st.act === 'ftb' || st.act === 'freeze' || (swFam(st) === 'nsh' && st.act === 'tpat');      // a video switcher action with its own Set: On / Off
  // Actions that come as a pair (Mute / Unmute, Lock / Unlock, Test pattern on / off, Run / Halt, Play / Pause): ON runs the first, OFF the second
  const PAIR_ACTS = { switcher: { mute: 'unmute', unmute: 'mute', lock: 'unlock', unlock: 'lock', tpat: 'tpoff', tpoff: 'tpat' }, watchout: { run: 'halt', halt: 'run' }, hive: { plplay: 'plpause', plpause: 'plplay' },
    vmix: { recstart: 'recstop', recstop: 'recstart', strstart: 'strstop', strstop: 'strstart', extstart: 'extstop', extstop: 'extstart', mcstart: 'mcstop', mcstop: 'mcstart', plstart: 'plstop', plstop: 'plstart',
      ovin: 'ovout', ovout: 'ovin', audioon: 'audiooff', audiooff: 'audioon', masteron: 'masteroff', masteroff: 'masteron', play: 'pause', pause: 'play', cdstart: 'cdstop', cdstop: 'cdstart', scriptstart: 'scriptstop', scriptstop: 'scriptstart' },
    stagewall: { play: 'pause', pause: 'play' },
    kommander: { outon: 'outoff', outoff: 'outon', play: 'pause', pause: 'play' },
    audio: { mute: 'unmute', unmute: 'mute' },
    millumin: { col: 'colstop', colstop: 'col', play: 'pause', pause: 'play', mstart: 'mstop', mstop: 'mstart', fson: 'fsoff', fsoff: 'fson', tcon: 'tcoff', tcoff: 'tcon', wson: 'wsoff', wsoff: 'wson' } };
  const pairOn = (st) => ({ mute: 1, lock: 1, tpat: 1, run: 1, plplay: 1, recstart: 1, strstart: 1, extstart: 1, mcstart: 1, plstart: 1, ovin: 1, audioon: 1, masteron: 1, play: 1, cdstart: 1, scriptstart: 1, col: 1, mstart: 1, fson: 1, tcon: 1, wson: 1, outon: 1 })[st.act] === 1;      // the first of each pair is the ON side
  const isPair = (st) => !!(PAIR_ACTS[st.type] && PAIR_ACTS[st.type][st.act]) && (st.type !== 'switcher' || ((swFam(st) === 'lw3' && /mute|lock/.test(st.act)) || (swFam(st) === 'coex' && /^tpat|^tpoff/.test(st.act))));
  // Display / test-pattern pickers: ON uses the chosen setting, OFF goes back to normal
  const hasNormal = (st) => st.type === 'switcher' && ((NS_FAM(st) && st.act === 'mode') || (swFam(st) === 'nsvx' && st.act === 'tpat'));
  const hasLevel = (st) => st.type === 'console' && ['fader', 'gm', 'exec'].includes(st.act);      // ON uses the chosen level, OFF sets 0
  function toggleSuited(st) {
    switch (st && st.type) {
      case 'osc': case 'tcp': case 'udp': return true;
      case 'http': return String(st.url || '').includes('{value}') || String(st.body || '').includes('{value}');
      case 'pjlink': return !/\?\s*$/.test(String(st.command || ''));
      case 'watchout': return st.act === 'setinput' || isPair(st);
      case 'switcher': return hasSet(st) || isPair(st) || hasNormal(st);
      case 'console': return st.act === 'flash' || st.act === 'dbo' || hasLevel(st);
      case 'audio': return isPair(st) || st.act === 'level';
      case 'resolume': return RES_VALUE_ACTS.includes(st.act) || /bypass|solo/.test(st.act);
      case 'hive': return ['intensity', 'speed', 'volume', 'mix', 'param', 'master', 'plseek', 'pluse', 'tcuse'].includes(st.act) || isPair(st);
      case 'vmix': return VMIX_VALUE_ACTS.includes(st.act) || isPair(st);
      case 'millumin': return MIL_VALUE_ACTS.includes(st.act) || isPair(st);
      case 'stagewall': return STW_VALUE_ACTS.includes(st.act) || isPair(st);
      case 'kommander': return isPair(st);
      default: return false;
    }
  }
  // Insert preset categories, by hardware type (same names as the Devices sections where they exist). Grouping only: the presets themselves are unchanged.
  const PRESET_CATS = ['My presets', 'Companion modules', 'Media servers', 'Video switchers and scalers', 'LED processors', 'Projectors', 'Lighting consoles', 'Audio consoles', 'Control and generic'];
  const presetCat = (title) => (/^Companion · /.test(title) ? 'Companion modules' : /^WATCHOUT|^Resolume|^Hive|^vMix|^Millumin|^StageWall|^Kommander/.test(title) ? 'Media servers' : /^(Analog Way|Barco|IDK|Lightware|PixelHue|WyreStorm)/.test(title) ? 'Video switchers and scalers' : /^NovaStar/.test(title) ? 'LED processors' : /^PJLink/.test(title) ? 'Projectors' : /^(grandMA|ChamSys|Avolites)/.test(title) ? 'Lighting consoles' : /^(Yamaha|DiGiCo|Allen & Heath|Midas|Lawo)/.test(title) ? 'Audio consoles' : 'Control and generic');
  // Insert preset only offers device presets for gear that is added in Devices (Edgar 2026-12-18); others (OSC, cues, pages…) always show.
  // Switchers and consoles match by protocol family, so a LivePremier preset also shows for a Zenith.
  let presetAllGear = false;      // tests that check preset groups turn the filter off
  function stepHasGear(st) {
    if (presetAllGear) return true;
    const D = S.devices, fam = (M, m) => (M[m] ? M[m].fam : m);
    switch (st && st.type) {
      case 'watchout': return D.wo.directors.length > 0;
      case 'resolume': return D.res.pcs.length > 0;
      case 'hive': return D.hive.queens.length > 0;
      case 'vmix': return D.vmix.pcs.length > 0;
      case 'millumin': return D.mil.pcs.length > 0;
      case 'stagewall': return D.stw.pcs.length > 0;
      case 'kommander': return D.kom.pcs.length > 0;
      case 'pjlink': return D.pj.length > 0;
      case 'switcher': return D.sw.some((x) => fam(SW_MODELS, x.model) === fam(SW_MODELS, st.model));
      case 'console': return D.lx.some((x) => fam(LX_MODELS, x.model) === fam(LX_MODELS, st.model));
      case 'audio': return D.au.some((x) => fam(AU_MODELS, x.model) === fam(AU_MODELS, st.model));
      default: return true;
    }
  }
  function presetPickHtml(ctx) {
    const fire = !!(ctx && ctx.fire), tog = !!(ctx && ctx.toggle);
    const group = (key, title, note, items) => items.length ? `
      <details class="pgrp" data-pg="${esc(key)}" data-cat="${esc(key === 'mine' ? 'My presets' : presetCat(title))}"${presetOpen.has(key) ? ' open' : ''}>
        <summary><span>${esc(title)}</span><small>${items.length}</small></summary>
        ${note ? `<div class="pnote">${esc(note)}</div>` : ''}
        ${items.map(([v, name, sec], i) => `${sec && sec !== (items[i - 1] || [])[2] ? `<div class="psec">${esc(sec)}</div>` : ''}<button class="pitem" data-ma="insertpreset" data-pv="${v}" title="Insert “${esc(name)}”">${esc(name)}</button>`).join('')}
      </details>` : '';
    const mine = S.cmdPresets.map((p, i) => [p, i]).filter(([p]) => (fire || !p.steps.some(fireOnly)) && (!tog || p.steps.some(toggleSuited))).map(([p, i]) => ['u' + i, p.name]);
    return `<div class="ppick-tools"><input type="search" data-role="pfind" placeholder="Search presets…" spellcheck="false"><button class="btn small" data-ma="pfold" data-open="1" title="Open every group">Open all</button><button class="btn small" data-ma="pfold" data-open="0" title="Close every group">Close all</button></div>
      <div class="muted small pgearnote">Presets for media servers, switchers, consoles and projectors show once that gear is added in Devices.</div>
      <div class="ppick-list">${group('mine', 'My presets', '', mine)}${allPresetGroups().map((g, gi) => group('b' + gi, g.group, g.note, g.items.map((p, pi) => ((fire || !p.fire) && (!tog || (p.steps || [p.step]).some(toggleSuited)) && (p.steps || [p.step]).every(stepHasGear) ? ['b' + gi + '.' + pi, p.name, p.sec] : null)).filter(Boolean))).join('')}</div>`;
  }
  // The editable list of steps (shared by markers and Fire-page buttons)
  function stepsSectionHtml(steps, emptyText, ctx) {
    const devLine = (s) => {
      const info = deviceSummary(s);
      if (!info) return '';
      return `<div class="sdev${info.ok ? '' : ' bad'}"><span>${esc(info.text)}</span><button class="linkbtn" data-ma="devices">Devices…</button></div>`;
    };
    return `<div class="stepsec"${ctx && ctx.off ? ' data-offlist="1"' : ''}>
      <div class="steps">${steps.length ? steps.map((s, n) => `
        <div class="step${s.on ? '' : ' off'}${fireOnly(s) && !(ctx && ctx.fire) ? ' off' : ''}" data-n="${n}">
          <div class="step-head">
            <label class="check"><input type="checkbox" data-sk="on"${s.on ? ' checked' : ''} title="Enable step"></label>
            <b>${n + 1}</b><span class="badge ${s.type}">${TYPE_LABEL[s.type]}</span>${ctx && ctx.off && s.of ? (s.own ? '<span class="sauto own" title="Changed by hand: no longer follows the ON command">edited</span><button class="linkbtn" data-sa="follow" title="Make it the reverse of its ON command again">follow ON</button>' : '<span class="sauto" title="Made from ON command, value reversed; it follows any change there">auto</span>') : ''}
            <span class="spacer"></span>
            ${s.type !== 'wait' ? '<button class="ibtn" data-sa="test" title="Run only this step now">▶</button>' : ''}
            <button class="ibtn" data-sa="star" title="Save step as a preset">★</button>
            <button class="ibtn" data-sa="up" title="Move up">↑</button><button class="ibtn" data-sa="down" title="Move down">↓</button>
            <button class="ibtn" data-sa="dup" title="Duplicate">⧉</button><button class="ibtn" data-sa="del" title="Remove">✕</button>
          </div>
          <div class="sgrid">${stepFieldsHtml(s, ctx)}</div>
          ${devLine(s)}
          <div class="sres muted"></div>
        </div>`).join('') : `<div class="muted pad">${emptyText || 'No commands yet. Add a step below, or insert a preset.'}</div>`}</div>
      <div class="addrow">
        <select data-role="addType" aria-label="Step type"><option value="" disabled${E.addType ? '' : ' selected'}>Choose command…</option>${Object.keys(TYPE_LABEL).filter((t) => t === 'deckpage' ? !!(ctx && ctx.deck) : (t !== 'page' && t !== 'schedule' && t !== 'freset') || (ctx && ctx.fire)).map((t) => `<option value="${t}"${E.addType === t ? ' selected' : ''}>${STEP_MENU[t]}</option>`).join('')}</select>
        <button class="btn small" data-ma="addstep">＋ Add step</button>
      </div>
      <div class="addrow ppick-wrap">
        <button class="btn small" data-ma="presetmenu" aria-expanded="false"><span class="pstar" aria-hidden="true">★</span> Insert preset… ▾</button>
        <div class="ppick hidden" data-role="ppick">${presetPickHtml(ctx)}</div>
      </div></div>`;
  }

  function filterPresets(pp, q) {          // search: show matching items, open the groups that have a match
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    pp.classList.toggle('psearch', words.length > 0);      // a search looks in every category
    E.presetFiltering = true;               // opening groups for a search does not change what is remembered as open
    $$('.pgrp', pp).forEach((d) => {
      const title = $('summary span', d).textContent.toLowerCase();
      let any = 0;
      $$('.pitem', d).forEach((b) => { const hit = !words.length || words.every((w) => (title + ' ' + b.textContent.toLowerCase()).includes(w)); b.classList.toggle('hidden', !hit); if (hit) any++; });
      d.classList.toggle('hidden', !any);
      $$('.psec', d).forEach((h) => { let n = h.nextElementSibling, vis = false; while (n && !n.classList.contains('psec')) { if (n.classList.contains('pitem') && !n.classList.contains('hidden')) vis = true; n = n.nextElementSibling; } h.classList.toggle('hidden', !vis); });
      d.open = words.length ? any > 0 : presetOpen.has(d.dataset.pg);
    });
    setTimeout(() => { E.presetFiltering = false; }, 0);
  }
  // ctx: { steps(): array|null, rerender(), touch(), owner(): string }
  // Insert preset: opens in its own window in the middle of the screen (like Devices), with search and folding groups
  // Toggle with separate ON / OFF commands: the OFF list follows the ON list, each command with its value reversed
  // (Set On -> Off, Mute -> Unmute, Run -> Halt, Play -> Pause, POWR 1 -> 0, AV mute 31 -> 30, a level -> 0). Commands
  // with no on / off meaning (OSC, UDP, TCP, HTTP, custom devices, go to cue…) are copied as they are. Change an OFF
  // command by hand and it stops following (it says "edited"; "follow ON" puts it back).
  function reverseStep(st) {
    const c = JSON.parse(JSON.stringify(st));
    delete c.sid; delete c.own;
    if (st.type === 'pjlink') {
      const m = String(st.command || '').trim().match(/^(\S+)\s+(\S+)$/);
      if (m) { const k = m[1].toUpperCase(), v = m[2]; if (/^(POWR|FREZ)$/.test(k) && v === '1') c.command = k + ' 0'; else if (k === 'AVMT' && /^[123]1$/.test(v)) c.command = k + ' ' + v[0] + '0'; }
      return c;
    }
    if (['switcher', 'console', 'audio', 'watchout', 'hive', 'resolume'].includes(st.type) && toggleSuited(st)) return Object.assign(withToggleValue([c], '0')[0], { of: c.of });
    return c;
  }
  function syncOff(it) {
    if (!it || it.mode !== 'toggle' || it.split !== true || !Array.isArray(it.actions)) return;
    const old = Array.isArray(it.offActions) ? it.offActions : [], seen = new Set();
    for (const a of it.actions) { if (!a.sid || seen.has(a.sid)) a.sid = mkid(); seen.add(a.sid); }
    const out = it.actions.map((a) => { const o = old.find((x) => x.of === a.sid); return o && o.own ? o : Object.assign(reverseStep(a), { of: a.sid }); });
    for (const o of old) if (!o.of) out.push(o);           // commands added straight to the OFF list stay at its end
    it.offActions = out;
  }
  function insertPresetInto(steps, v) {
    if (!v) return false;
    let list;
    if (v[0] === 'u') { const p = S.cmdPresets[Number(v.slice(1))]; if (!p) return false; list = p.steps; }
    else { const [gi, pi] = v.slice(1).split('.').map(Number); const pr = allPresetGroups()[gi] && allPresetGroups()[gi].items[pi]; if (!pr) return false; list = pr.steps || [pr.step]; }
    for (const st of list) { const cs = cleanStep(st); if (cs) steps.push(cs); }
    return true;
  }
  function openPresetWin(src, steps, ctx) {
    if (!src || document.querySelector('.pwback')) return;
    const wrap = document.createElement('div');
    wrap.className = 'devback open pwback'; wrap.setAttribute('aria-hidden', 'false');
    wrap.innerHTML = `<div class="devwin pwin" role="dialog" aria-modal="true" aria-labelledby="pwTitle"><div class="devwin-head"><h2 id="pwTitle">Insert preset</h2><button class="btn small" data-pw="close">Close</button></div>
      <div class="devwin-body"><p class="muted">Click a preset to add its commands at the end of the list${ctx && ctx.owner ? ` for “${esc(ctx.owner())}”` : ''}. Search finds words in the name and the group.</p><div class="ppick">${src.innerHTML}</div></div></div>`;
    const pp = $('.ppick', wrap), back = document.activeElement, win = $('.pwin', wrap), list = $('.ppick-list', wrap);
    // categories on the left (counts = presets); the chosen one shows its groups on the right. Searching looks in every category.
    const cats = PRESET_CATS.map((c) => [c, $$('.pgrp[data-cat="' + c + '"]', pp).reduce((n, d) => n + $$('.pitem', d).length, 0)]).filter(([, n]) => n);
    const P0 = E.pw || (E.pw = { x: null, y: null, scroll: 0, last: '' });
    const nav = document.createElement('nav'); nav.className = 'dvnav pcnav'; nav.setAttribute('aria-label', 'Categories');
    nav.innerHTML = '<div class="dvnav-h">Hardware</div>' + cats.map(([c, n]) => `<button data-pcat="${esc(c)}"><span>${esc(c)}</span><small>${n}</small></button>`).join('');
    const showCat = (c) => { P0.cat = c; $$('button', nav).forEach((b) => b.classList.toggle('on', b.dataset.pcat === c)); $$('.pgrp', pp).forEach((d) => d.classList.toggle('catoff', d.dataset.cat !== c)); if (list) list.scrollTop = 0; };
    const row = document.createElement('div'); row.className = 'pcrow'; pp.parentNode.insertBefore(row, pp); row.append(nav, pp);
    const P = P0;      // remembered while the app runs: window place, list scroll, last preset
    $$('.pgrp', pp).forEach((d) => { d.open = presetOpen.has(d.dataset.pg); });      // groups as they were left (search starts empty)
    const close = () => { if (list) P.scroll = list.scrollTop; wrap.remove(); if (back && back.isConnected) back.focus({ preventScroll: true }); };
    // drag the window by its title bar; it opens where it was left last time
    const place = () => { if (P.x === null) return; const r = win.getBoundingClientRect(); win.style.position = 'fixed'; win.style.margin = '0'; win.style.left = clamp(P.x, 0, Math.max(0, innerWidth - r.width)) + 'px'; win.style.top = clamp(P.y, 0, Math.max(0, innerHeight - 60)) + 'px'; };
    $('.devwin-head', win).addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = (ev) => { P.x = ev.clientX - dx; P.y = ev.clientY - dy; place(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    wrap.addEventListener('toggle', (e) => { const d = e.target; if (!d.classList || !d.classList.contains('pgrp') || E.presetFiltering) return; if (d.open) presetOpen.add(d.dataset.pg); else presetOpen.delete(d.dataset.pg); }, true);
    wrap.addEventListener('input', (e) => { if (e.target.dataset.role === 'pfind') filterPresets(pp, e.target.value); });
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      const f = $('[data-role=pfind]', wrap);      // just start typing: every key goes to the search
      if (f && e.target !== f && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace')) f.focus({ preventScroll: true });
    });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('[data-pw="close"]')) { close(); return; }
      const pc = e.target.closest('[data-pcat]'); if (pc) { showCat(pc.dataset.pcat); return; }
      const ma = e.target.closest('[data-ma]'); if (!ma) return;
      if (ma.dataset.ma === 'pfold') { const open = ma.dataset.open === '1'; $$('.pgrp', pp).forEach((d) => { d.open = open; }); return; }
      if (ma.dataset.ma === 'insertpreset' && insertPresetInto(steps, ma.dataset.pv)) {
        P.last = ma.dataset.pv; const g = ma.closest('.pgrp'); if (g) presetOpen.add(g.dataset.pg);      // reopen at this preset next time
        close(); ctx.rerender(); ctx.touch(); setStatus(`Preset “${ma.textContent.trim()}” added`);
      }
    });
    document.body.appendChild(wrap);
    place();
    const last = P.last && $(`.pitem[data-pv="${CSS.escape(P.last)}"]`, pp);
    showCat(last ? last.closest('.pgrp').dataset.cat : (cats.some(([c]) => c === P.cat) ? P.cat : cats[0][0]));
    if (last) { const g = last.closest('.pgrp'); if (g) g.open = true; last.classList.add('last'); }
    if (list) { list.scrollTop = P.scroll; if (last) { const lr = last.getBoundingClientRect(), r = list.getBoundingClientRect(); if (lr.top < r.top || lr.bottom > r.bottom) last.scrollIntoView({ block: 'center' }); } }
    const f = $('[data-role=pfind]', wrap); if (f) f.focus({ preventScroll: true });
  }
  function attachStepsEditor(root, ctx) {
    root.addEventListener('toggle', (e) => {          // remember which preset groups are open (toggle does not bubble)
      const d = e.target;
      if (!d.classList || !d.classList.contains('pgrp') || E.presetFiltering) return;
      if (d.open) presetOpen.add(d.dataset.pg); else presetOpen.delete(d.dataset.pg);
    }, true);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && e.target.closest('.ppick')) { const pp = e.target.closest('.ppick'); pp.classList.add('hidden'); const b = $('[data-ma=presetmenu]', root); if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } }
    });
    root.addEventListener('input', (e) => {
      if (e.target.dataset.role === 'pfind') { filterPresets(e.target.closest('.ppick'), e.target.value); return; }
      const t = e.target, steps = ctx.steps(e);
      if (steps && t.dataset.so !== undefined) {          // an option of a Companion module action
        const s = steps[Number(t.closest('.step').dataset.n)], f = compOptDef(s, t.dataset.so);
        if (f) { s.opts[f.id] = window.SCComp.readValue(t, f); if (ctx.edited) ctx.edited(e, s); ctx.touch(); }
        return;
      }
      if (!steps || !t.dataset.sf) return;
      const s = steps[Number(t.closest('.step').dataset.n)];
      s[t.dataset.sf] = t.type === 'number' ? (Number(t.value) || 0) : t.value;
      if (ctx.edited) ctx.edited(e, s);
      ctx.touch();
    });
    root.addEventListener('change', (e) => {
      const t = e.target, steps = ctx.steps(e);
      if (t.dataset && t.dataset.role === 'addType') { E.addType = t.value; return; }      // the command picked here stays picked when the list is drawn again (Toggle, Different commands…)
      if (!steps) return;
      if (t.dataset.sk === 'on') { const s = steps[Number(t.closest('.step').dataset.n)]; s.on = t.checked; t.closest('.step').classList.toggle('off', !s.on); if (ctx.edited) ctx.edited(e, s); ctx.touch(); }
      else if (t.dataset.sf && t.tagName === 'SELECT') {
        const st = t.closest('.step'), s = steps[Number(st.dataset.n)];
        s[t.dataset.sf] = t.value;
        if (ctx.edited) ctx.edited(e, s);
        if (s.type === 'switcher' && t.dataset.sf === 'model') { s.dev = '*'; if (!swActs(s)[s.act]) s.act = Object.keys(swActs(s))[0]; }
        if (s.type === 'console' && t.dataset.sf === 'model') { s.dev = '*'; if (!lxActs(s)[s.act]) s.act = Object.keys(lxActs(s))[0]; }
        if (s.type === 'audio' && t.dataset.sf === 'model') { s.dev = '*'; if (!auActs(s)[s.act]) s.act = Object.keys(auActs(s))[0]; if (!auStrips(s)[s.strip]) s.strip = Object.keys(auStrips(s))[0] || ''; }
        if (s.type === 'companion') {
          if (t.dataset.sf === 'conn') { s.act = ''; s.opts = {}; }
          else if (t.dataset.sf === 'act') { const st = COMP.st[s.conn], a = st && st.actions.find((x) => x.id === s.act); s.opts = a ? window.SCComp.defaults(a.options) : {}; }
        }
        if (s.type === 'custom' && t.dataset.sf === 'dev') { const d = S.devices.custom.find((x) => x.id === s.dev); s.cmd = d && d.cmds[0] ? d.cmds[0].id : ''; }
        ctx.touch();
        if (['transport', 'cue', 'page', 'pjlink', ...DEVICE_TYPES].includes(s.type)) { ctx.rerender(); }
      }
    });
    root.addEventListener('click', async (e) => {
      const steps = ctx.steps(e), sec = e.target.closest('.stepsec') || root;
      if (!steps) return;
      const sa = e.target.closest('[data-sa]'), ma = e.target.closest('[data-ma]');
      if (sa) {
        const stepEl = sa.closest('.step'), n = Number(stepEl.dataset.n), s = steps[n], act = sa.dataset.sa;
        if (act === 'test') {
          const out = $('.sres', stepEl); out.textContent = 'running…'; out.classList.remove('bad');
          const selDeck = fireSel && fireItem(fireSel) && deckOf(fireItem(fireSel)), res = await execStep(s, { verify: true, deck: selDeck ? selDeck.id : undefined });
          out.textContent = res.info; out.classList.toggle('bad', !res.ok);
          cmdLog(res.ok, `   test ${TYPE_LABEL[s.type]} ${res.ok ? '✓' : '✗'} ${res.info}`);
          return;
        }
        if (act === 'follow') delete s.own;
        else if (act === 'del') steps.splice(n, 1);
        else if (act === 'dup') steps.splice(n + 1, 0, JSON.parse(JSON.stringify(s)));
        else if (act === 'up' && n > 0) [steps[n - 1], steps[n]] = [steps[n], steps[n - 1]];
        else if (act === 'down' && n < steps.length - 1) [steps[n + 1], steps[n]] = [steps[n], steps[n + 1]];
        else if (act === 'star') {
          const name = await askText('Save step as preset', `${TYPE_LABEL[s.type]} step`);
          if (name) { S.cmdPresets.push({ name, steps: [JSON.parse(JSON.stringify(s))] }); scheduleSave(); setStatus(`Preset “${name}” saved`); ctx.rerender(); }
          return;
        }
        ctx.rerender(); ctx.touch();
        return;
      }
      if (!ma) return;
      const act = ma.dataset.ma;
      if (act === 'devices') { openDevices(); return; }
      if (act === 'addstep') {
        const pick = $('[data-role=addType]', sec), type = pick.value;
        if (!type || !TYPE_LABEL[type]) { setStatus('Choose a command first, then press Add step', 'warn'); pick.focus(); if (pick.showPicker) try { pick.showPicker(); } catch (er) { /* needs a user gesture */ } return; }
        E.addType = type;
        steps.push(newStep(type));
        ctx.rerender(); ctx.touch();
        const all = $$('.step', sec); if (all.length) all[all.length - 1].scrollIntoView({ block: 'nearest' });
      } else if (act === 'presetmenu') {
        { const pk = $('[data-role=ppick]', sec); pk.innerHTML = presetPickHtml(ctx); openPresetWin(pk, steps, ctx); }      // a big window in the middle, like Devices (there are many presets now)
      } else if (act === 'pfold') {
        const open = ma.dataset.open === '1';
        $$('.pgrp', sec).forEach((d) => { d.open = open; });
      } else if (act === 'insertpreset') {
        const v = ma.dataset.pv;
        if (!v) return;
        let list;
        if (v[0] === 'u') list = S.cmdPresets[Number(v.slice(1))].steps;
        else { const [gi, pi] = v.slice(1).split('.').map(Number); const pr = allPresetGroups()[gi].items[pi]; list = pr.steps || [pr.step]; }
        for (const st of list) { const cs = cleanStep(st); if (cs) steps.push(cs); }
        ctx.rerender(); ctx.touch();
      } else if (act === 'savepreset') {
        if (!steps.length) { setStatus('Add some steps first', 'warn'); return; }
        const name = await askText('Save sequence as preset', ctx.owner());
        if (name) { S.cmdPresets.push({ name, steps: JSON.parse(JSON.stringify(steps)) }); scheduleSave(); setStatus(`Preset “${name}” saved`); ctx.rerender(); }
      }
    });
  }

  // several markers selected: only what they share (on / colour / delay), applied to all of them
  function renderMarkerMulti(el) {
    const ms = mkSet().map((x) => findMarker(x.i, x.id));
    const same = (f) => ms.every((m) => f(m) === f(ms[0]));
    const col = (m) => m.color || '', onv = same((m) => m.on), cv = same(col);
    el.innerHTML = `
      <div class="ihead"><span class="dia">◆</span> ${ms.length} markers selected</div>
      <p class="hint">Ctrl / Shift + click adds or removes a marker. Changes here apply to all of them.</p>
      <label class="check"><input type="checkbox" data-mmk="on"${onv && ms[0].on ? ' checked' : ''}${onv ? '' : ' data-ind="1"'}> Enabled (fires when the playhead passes it)</label>
      <div class="lbl">Marker colour</div>
      <div class="swatches"><button class="swatch${cv && !ms[0].color ? ' on' : ''}" data-mmkcol="" style="background:var(--mk)" title="Default colour"></button>${FIRE_COLORS.map((k) => `<button class="swatch${cv && ms[0].color === k ? ' on' : ''}" data-mmkcol="${k}" style="background:${k}" title="${k}"></button>`).join('')}<input type="color" data-mmk="color" value="${cv && ms[0].color ? ms[0].color : '#ffc76b'}" title="Custom colour"></div>
      <label>Delay after trigger <span class="inl"><input type="number" class="num" min="0" step="100" data-mmk="delay" value="${same((m) => m.delay) ? ms[0].delay : ''}" placeholder="${same((m) => m.delay) ? '' : 'mixed'}"> ms</span></label>
      <div class="acts"><button class="btn" data-mmkact="one">Select only the last</button><button class="btn" data-mmkact="del">✕ Remove ${ms.length} markers</button></div>`;
    $$('[data-ind]', el).forEach((c) => { c.indeterminate = true; });
  }
  function renderMarkerPane() {
    const el = $('#pMarker');
    const m = selMk && findMarker(selMk.i, selMk.id);
    if (!m) { el.innerHTML = '<div class="empty">Select a marker in the timeline.</div>'; return; }
    if (mkSet().length > 1) { renderMarkerMulti(el); return; }
    const c = S.cues[selMk.i];
    const g = cueGeom(c);
    const tc = g ? TC.framesToString(Math.round((g.s + m.offset) * E.rate.fps), E.rate) : '';
    el.innerHTML = `
      <div class="ihead"><span class="dia">◆</span> Marker <span class="muted">· ${esc(c.name || 'Cue ' + (selMk.i + 1))}</span></div>
      <label>Name <input type="text" data-mf="name" value="${esc(m.name)}" spellcheck="false"></label>
      <div class="grid2">
        <label>Time (timecode) <input class="tcin" data-mf="tc" value="${esc(tc)}" spellcheck="false"></label>
        <label>Delay after trigger <span class="inl"><input type="number" class="num" min="0" step="100" data-mf="delay" value="${m.delay}"> ms</span></label>
      </div>
      <div class="ro"><span>Offset from cue start</span><b data-off>${esc(fmtDur(m.offset))}</b></div>
      <label class="check"><input type="checkbox" data-mf="on"${m.on ? ' checked' : ''}> Enabled (fires when the playhead passes it)</label>
      ${m.auto ? '<p class="hint mk-outside">This marker is outside its cue’s time, so it is switched off. Drag it back inside the cue (or make the cue longer) and it switches on again.</p>' : ''}
      <div class="lbl">Marker colour</div>
      <div class="swatches"><button class="swatch${m.color ? '' : ' on'}" data-mcol="" style="background:var(--mk)" title="Default colour"></button>${FIRE_COLORS.map((k) => `<button class="swatch${m.color === k ? ' on' : ''}" data-mcol="${k}" style="background:${k}" title="${k}"></button>`).join('')}<input type="color" data-mf="color" value="${m.color || '#ffc76b'}" title="Custom colour"></div>
      <div class="mk-head"><h2>Command sequence</h2><span class="muted">${m.steps.length} step${m.steps.length === 1 ? '' : 's'}</span></div>
      ${stepsSectionHtml(m.steps)}
      <div class="acts">
        <button class="btn gocue" data-ma="fire" title="Run the whole sequence now">▶ Fire now</button>
        <button class="btn" data-ma="savepreset" title="Save all steps as one preset">★ Save as preset</button>
        <button class="btn" data-ma="abort" title="Cancel sequences that are waiting">Abort waits</button>
        <button class="btn" data-ma="del">✕ Delete marker</button>
      </div>
      <div class="mk-head"><h2>Log</h2><button class="btn small" data-ma="clearlog">Clear</button></div>
      <div id="mkLog" class="mklog"></div>
      <datalist id="pjCmds">${PJ_COMMANDS.map((x) => `<option value="${x}"></option>`).join('')}</datalist>`;
    renderMkLog();
  }
  function renderMkLog() {
    const el = $('#mkLog');
    if (!el) return;
    const two = (n) => String(n).padStart(2, '0');
    el.innerHTML = E.cmdLog.slice(-40).reverse().map((l) => `<div class="${l.ok ? '' : 'bad'}"><span class="muted">${two(l.t.getHours())}:${two(l.t.getMinutes())}:${two(l.t.getSeconds())}</span> ${esc(l.text)}</div>`).join('') || '<div class="muted">Nothing has run yet.</div>';
  }

  function askText(title, value) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-back';
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><input type="text" id="askIn" value="${esc(value || '')}" spellcheck="false"><div class="modal-actions"><button class="btn small" data-v="0">Cancel</button><button class="btn small primary" data-v="1">OK</button></div></div>`;
      const inp = $('#askIn', wrap);
      const done = (ok) => { const v = inp.value.trim(); wrap.remove(); resolve(ok && v ? v : null); };
      wrap.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) done(b.dataset.v === '1'); });
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
      document.body.appendChild(wrap);
      inp.focus(); inp.select();
    });
  }

  function askConfirm(title) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-back';
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="modal-actions"><button class="btn small" data-v="0">Cancel</button><button class="btn small primary" data-v="1">Remove</button></div></div>`;
      const done = (ok) => { wrap.remove(); resolve(ok); };
      wrap.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) done(b.dataset.v === '1'); });
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
      document.body.appendChild(wrap);
      $('button[data-v="1"]', wrap).focus();
    });
  }

  function initMarkerPane() {
    const el = $('#pMarker');
    const cur = () => (selMk ? { c: S.cues[selMk.i], m: findMarker(selMk.i, selMk.id) } : {});
    const applyMk = (k, raw) => {
      for (const x of mkSet()) {
        const m = findMarker(x.i, x.id); if (!m) continue;
        if (k === 'on') m.on = !!raw;
        else if (k === 'color') m.color = raw === '' || /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : m.color;
        else if (k === 'delay') { if (raw === '') return; m.delay = Math.max(0, Number(raw) || 0); }
      }
      renderList(); renderTimeline(); highlightCues(); scheduleSave();
    };
    el.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.mmk; if (!k) return; e.stopImmediatePropagation(); if (k === 'color') applyMk(k, e.target.value); }, true);
    el.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.mmk; if (!k) return; e.stopImmediatePropagation(); applyMk(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value); if (k !== 'delay') renderMarkerPane(); }, true);
    el.addEventListener('click', (e) => {
      const c = e.target.closest('[data-mmkcol]'), a = e.target.closest('[data-mmkact]');
      if (!c && !a) return;
      e.stopImmediatePropagation();
      if (c) { applyMk('color', c.dataset.mmkcol); renderMarkerPane(); return; }
      const set = mkSet();
      if (a.dataset.mmkact === 'one') { const last = set[set.length - 1]; mkMulti = []; selectMarker(last.i, last.id); }
      else if (a.dataset.mmkact === 'del') deleteMarkers(set);
    }, true);
    const reflect = () => { renderList(); renderTimeline(); highlightCues(); };
    attachStepsEditor(el, {
      steps: () => { const { m } = cur(); return m ? m.steps : null; },
      rerender: renderMarkerPane, touch: () => scheduleSave(),
      owner: () => { const { m } = cur(); return m ? m.name : 'Sequence'; }
    });
    el.addEventListener('input', (e) => {
      const { m } = cur(); if (!m) return;
      const t = e.target;
      if (t.dataset.mf === 'name') { m.name = t.value; reflect(); scheduleSave(); }
      else if (t.dataset.mf === 'delay') { m.delay = Math.max(0, Number(t.value) || 0); scheduleSave(); }
      else if (t.dataset.mf === 'color') { m.color = t.value.toLowerCase(); reflect(); scheduleSave(); }
    });
    el.addEventListener('change', (e) => {
      const { c, m } = cur(); if (!m) return;
      const t = e.target;
      if (t.dataset.mf === 'on') {
        if (t.checked && !mkInside(c, m)) { t.checked = false; setStatus('This marker is outside its cue: drag it back inside the cue and it switches on again', 'warn'); return; }
        m.on = t.checked; reflect(); scheduleSave();
      }
      else if (t.dataset.mf === 'tc') {
        const fr = TC.parseToFrames(t.value, E.rate), g = cueGeom(c);
        if (fr == null || !g) { t.classList.add('bad'); setStatus('Not a valid timecode for ' + E.rate.label, 'err'); return; }
        t.classList.remove('bad');
        const want = fr / E.rate.fps - g.s;
        m.offset = clamp(want, 0, mkSpan(g));
        if (Math.abs(m.offset - want) > 1e-6) setStatus('Markers stay inside their cue: moved to the cue’s ' + (want < 0 ? 'start' : 'end'), 'warn');
        t.value = TC.framesToString(Math.round((g.s + m.offset) * E.rate.fps), E.rate);
        $('[data-off]', el).textContent = fmtDur(m.offset);
        reflect(); scheduleSave();
      }
    });
    el.addEventListener('click', (e) => {
      const { c, m } = cur(); if (!m) return;
      const sw = e.target.closest('[data-mcol]');
      if (sw) { m.color = sw.dataset.mcol; reflect(); renderMarkerPane(); scheduleSave(); return; }
      const ma = e.target.closest('[data-ma]');
      if (!ma) return;
      const act = ma.dataset.ma;
      if (act === 'fire') runMarker(m, c.name);
      else if (act === 'abort') { abortGen++; cmdLog(false, 'sequences aborted'); }
      else if (act === 'clearlog') { E.cmdLog.length = 0; renderMkLog(); }
      else if (act === 'del') deleteMarker(selMk.i, selMk.id);
    });
  }

  // ================================================================== Fire page (buttons + OSC sliders)
  const FIRE_COLORS = ['#3b8eea', '#f0a020', '#3fc380', '#f2555a', '#a874ff', '#16b8c8', '#8a8a96', '#ff6fb1'];
  const SIZE_PRESETS = { S: [1, 1], M: [2, 1], L: [2, 2], XL: [3, 3], Wide: [4, 1], Tall: [1, 3] };
  let fireSel = null;
  // Several Surface elements selected at once (Ctrl / Shift + click): the Properties window then shows what they share
  let fireMulti = new Set();
  let fireAnchor = '';                   // the row last clicked in the Elements list (where a Shift+click range starts)
  const multiIds = () => {
    if (!fireSel || fireMulti.size < 2 || !fireMulti.has(fireSel)) return [];
    return [...fireMulti].filter((id) => { const i = fireItem(id); return i && !i.sub && i.kind !== 'deck'; });
  };
  const inMulti = (id) => multiIds().includes(id);
  // Several selected elements move together: keep their current front-to-back order among themselves
  const groupOf = (id) => {
    const ids = inMulti(id) ? multiIds() : [id], top = layerEntries(), flat = [];
    top.forEach((e) => { if (e.it) flat.push(e.it); else if (e.mem) e.mem.forEach((m) => flat.push(m)); });
    return ids.map(fireItem).filter(Boolean).sort((a, b) => flat.indexOf(a) - flat.indexOf(b));
  };
  const liftOut = (top, its) => {
    for (const it of its) for (let k = 0; k < top.length; k++) {
      if (top[k].it === it) { top.splice(k, 1); break; }
      if (top[k].mem) { const m = top[k].mem.indexOf(it); if (m >= 0) { top[k].mem.splice(m, 1); break; } }
    }
    its.forEach((it) => { it.folder = ''; });
  };
  function moveToFolder(ids, fid) {                    // Properties > Folder for a multi-selection (or from + Folder)
    const its = groupOf(ids[0]).filter((i) => ids.includes(i.id)); if (!its.length) return;
    const top = layerEntries();
    liftOut(top, its);
    const ent = fid ? top.find((x) => x.f && x.f.id === fid) : null;
    if (ent) { its.forEach((i) => { i.folder = ent.f.id; }); ent.f.open = true; ent.mem.unshift(...its); }
    else its.forEach((i) => top.push({ it: i }));
    commitLayers(top); renderFire(); scheduleSave();
    setStatus(`${its.length} elements moved ${ent ? 'into “' + ent.f.name + '”' : 'out of their folder'} — their layering order is kept`);
  }
  // Grid density: 1 normal, 2 / 3 / 4 = each normal cell split into 2×2, 3×3, 4×4 (positions and sizes are stored in grid cells)
  const GRID_NAMES = { 1: 'Normal', 2: 'Fine', 3: 'Finer', 4: 'Finest' };
  const gridN = () => (S && S.fire && GRID_NAMES[S.fire.grid] ? S.fire.grid : 1);
  let fireZoom = 1;                       // Surface Edit page zoom (view only: element sizes, Show mode and the remote are not affected)
  const FZ_MIN = 0.1, FZ_MAX = 3;
  const fireCell = () => 4.8 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 13) / gridN() * (S.ui.fireEdit ? fireZoom : 1);
  // Orientation follows the shape you draw: taller than wide = vertical fader, otherwise horizontal (or force one).
  const isVert = (it) => it.orient === 'v' || (it.orient !== 'h' && it.h > it.w);
  // Stream Deck keys / knobs live inside their deck item, with ids like "<deck id>~k3" / "<deck id>~d0"
  const SUBSEP = '~';
  const DECK_MODELS = new Map();          // model id -> { id, name, cols, rows, keys, encoders, lcds, pedal } (from the main process)
  const subId = (deckId, kind, i) => `${deckId}${SUBSEP}${kind}${i}`;
  const fireItem = (id) => {
    if (typeof id !== 'string') return undefined;
    const k = id.indexOf(SUBSEP);
    if (k < 0) return S.fire.items.find((i) => i.id === id);
    const d = S.fire.items.find((i) => i.id === id.slice(0, k) && i.kind === 'deck');
    return d ? dkeys(d).find((x) => x.id === id) || ddials(d).find((x) => x.id === id) : undefined;
  };
  const fnum = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  // ---- pages and screen frame
  const FRAME_RATIOS = { '16:9': 16 / 9, '16:10': 16 / 10, '3:2': 3 / 2, '4:3': 4 / 3 };
  const FRAME_NAMES = { off: 'No frame', '16:9': '16:9', '16:10': '16:10', '3:2': '3:2', '4:3': '4:3', custom: 'Custom' };
  const curPage = () => { const P = S.fire.pages; return P.some((p) => p.id === S.ui.firePage) ? S.ui.firePage : P[0].id; };
  const onPage = (it) => it.page === curPage();
  const pageName = (id) => { const p = S.fire.pages.find((x) => x.id === id); return p ? p.name : ''; };
  function goPage(id, from) {
    fireCentre = true;
    if (!S.fire.pages.some((p) => p.id === id)) return false;
    if (from !== 'remote' && id !== S.ui.firePage) remoteEvt('page', { id });   // a "Go to page" action: remotes follow
    if (id === curPage()) { S.ui.firePage = id; return true; }
    const P = S.fire.pages, fromI = P.findIndex((p) => p.id === curPage()), sc = $('#fireScroll');
    const tr = !S.ui.fireEdit && S.ui.page === 'fire' && sc && sc.offsetWidth && SCPageTrans.clean(S.fire.ptrans).type !== 'none' ? SCPageTrans.snap([sc], sc, getComputedStyle(sc).backgroundColor) : null;     // Show mode: page transition
    S.ui.firePage = id;
    const top = fireSel && S.fire.items.find((i) => i.id === fireSel.split(SUBSEP)[0]);
    if (top && top.page !== id) fireSel = null;
    renderFire(); saveUiSoon();
    if (tr) SCPageTrans.play(tr, S.fire.ptrans, P.findIndex((p) => p.id === id) >= fromI ? 1 : -1, [sc]);
    return true;
  }
  function stepPage(d, from) {
    const P = S.fire.pages, i = P.findIndex((p) => p.id === curPage());
    if (P.length > 1) goPage(P[(i + d + P.length) % P.length].id, from);
  }
  const fmtCells = (v) => String(Math.round(v * 10) / 10);

  // ---- pictures (page backgrounds, Graphic elements): kept inside the Surface as data URLs, so the project file carries them
  const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
  const IMG_DATA = /^data:image\/(png|jpeg|webp|svg\+xml);base64,/;
  const IMG_MAX = 25 * 1024 * 1024;
  // videos as a page background: MP4 (H.264) plays everywhere incl. iPad Safari; WebM (VP9) too on newer iPads. Saved inside the project like pictures.
  const VID_TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };
  const VID_DATA = /^data:video\/(mp4|webm);base64,/;
  const VID_MAX = 50 * 1024 * 1024;
  const isVid = (m) => !!m && /^video\//.test(m.type);
  const BG_FITS = { center: 'Center', stretch: 'Stretch to fit', topleft: 'Top left' };
  const IMG_FITS = { contain: 'Fit (keep shape)', cover: 'Fill (crop to the box)', stretch: 'Stretch' };
  const TEXT_FONTS = ['Segoe UI', 'Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Consolas', 'Courier New', 'Franklin Gothic Medium', 'Georgia', 'Impact', 'Lucida Console', 'Segoe UI Black', 'Segoe UI Light', 'Segoe UI Semibold', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
  const cleanFont = (f) => String(f ?? '').replace(/[^\w \-.]/g, '').replace(/\s+/g, ' ').slice(0, 60).trim();
  const fontCss = (f) => (f ? `'${f}',var(--sans)` : 'var(--sans)');
  const PX_CELL = 60;                     // text sizes and picture sizes are in px for a 60 px cell: they scale with the grid
  // Graphic and Icon: turn in 90° steps and mirror. rot is 0 / 90 / 180 / 270, flipH / flipV mirror the picture.
  const ROTS = [0, 90, 180, 270];
  const xfCss = (it) => `rotate(${ROTS.includes(it.rot) ? it.rot : 0}deg) scale(${it.flipH ? -1 : 1},${it.flipV ? -1 : 1})`;
  // a picture turned a quarter turn keeps filling its box: it is laid out swapped (container units) and then turned
  const imgXf = (it) => (it.rot === 90 || it.rot === 270 ? `inset:auto;left:50%;top:50%;width:100cqh;height:100cqw;transform:translate(-50%,-50%) ${xfCss(it)}` : `transform:${xfCss(it)}`);
  const xfOn = (it) => !!(it.flipH || it.flipV || (it.rot && ROTS.includes(it.rot)));
  const xfCtlHtml = (it) => `<div class="lbl">Turn and mirror</div><div class="acts xfacts">
      <button class="btn small" data-fa="rotl" title="Rotate 90° to the left (anticlockwise)">⟲ 90°</button><button class="btn small" data-fa="rotr" title="Rotate 90° to the right (clockwise)">⟳ 90°</button>
      <button class="btn small${it.flipH ? ' on' : ''}" data-fa="fliph" title="Mirror left ↔ right">⇋ Flip H</button><button class="btn small${it.flipV ? ' on' : ''}" data-fa="flipv" title="Mirror top ↕ bottom">⇅ Flip V</button></div>`;
  function xfAct(it, a) {
    if (a === 'rotl' || a === 'rotr') it.rot = (((it.rot || 0) + (a === 'rotr' ? 90 : 270)) % 360 + 360) % 360;
    else if (a === 'fliph') it.flipH = !it.flipH;
    else if (a === 'flipv') it.flipV = !it.flipV;
    else return false;
    if (!it.rot) delete it.rot; if (!it.flipH) delete it.flipH; if (!it.flipV) delete it.flipV;
    renderFire(); scheduleSave(); return true;
  }
  const isDeco = (it) => it.kind === 'text' || it.kind === 'image';    // decoration: drawn, never pressed (a text with "Acts as button" ticked is pressed too)
  const isBtn = (it) => !!it && (it.kind === 'button' || it.kind === 'icon' || ((it.kind === 'text' || it.kind === 'image') && !!it.btn));    // anything that runs a list of actions when pressed
  const isFree = (it) => isDeco(it) || it.kind === 'monitor' || it.kind === 'tlinsp';   // sized freely, up to 80 cells
  const maxW = (it) => (isFree(it) ? 80 : 16) * gridN(), maxH = (it) => (isFree(it) ? 80 : 12) * gridN();
  const itemName = (it) => (it.kind === 'text' ? (String(it.text || '').split('\n').find((l) => l.trim()) || '').trim().slice(0, 40) || 'Text' : it.label || KIND_NAME[it.kind]);
  const MEDIA_URL = new Map();            // media id -> blob: URL (built once; data URLs stay out of the DOM)
  function mediaUrl(id) {
    const m = S.fire.media && S.fire.media[id];
    if (!m) return '';
    let u = MEDIA_URL.get(id);
    if (u && u.data === m.data) return u.url;
    if (u) URL.revokeObjectURL(u.url);
    let url = m.data;
    try {
      const bin = atob(m.data.slice(m.data.indexOf(',') + 1)), a = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([a], { type: m.type }));
    } catch (_) { /* fall back to the data URL */ }
    MEDIA_URL.set(id, { data: m.data, url });
    return url;
  }
  function gcMedia() {                    // drop pictures nothing uses any more
    const F = S.fire, used = new Set();
    for (const p of F.pages) if (p.bg && p.bg.media) used.add(p.bg.media);
    for (const it of F.items) if (it.kind === 'image' && it.media) used.add(it.media);
    for (const id of Object.keys(F.media || {})) if (!used.has(id)) { delete F.media[id]; const u = MEDIA_URL.get(id); if (u) { if (u.url.startsWith('blob:')) URL.revokeObjectURL(u.url); MEDIA_URL.delete(id); } }
  }
  // Add a picture from data URL -> media id (null if it isn't a PNG / JPEG / WebP / SVG we can draw)
  async function addMedia(name, data, vdim) {
    if (typeof data === 'string' && vdim && VID_DATA.test(data)) {         // a video: its size was read from the file before
      const id = mkid();
      S.fire.media[id] = { name: String(name || 'video').slice(0, 120), type: data.slice(5, data.indexOf(';')), w: vdim.w || 1920, h: vdim.h || 1080, data };
      return id;
    }
    if (typeof data !== 'string' || !IMG_DATA.test(data)) return null;
    const dim = await new Promise((res) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = data; });
    if (!dim) return null;
    const id = mkid();
    S.fire.media[id] = { name: String(name || 'picture').slice(0, 120), type: data.slice(5, data.indexOf(';')), w: dim.w || 300, h: dim.h || 150, data };
    return id;
  }
  // Ask for a picture file (PNG, SVG, JPEG, WebP) -> media id
  // video: true = a page background may also be an MP4 / WebM video
  function pickImage(done, video) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.png,.svg,.jpg,.jpeg,.webp,image/png,image/svg+xml,image/jpeg,image/webp' + (video ? ',.mp4,.m4v,.webm,video/mp4,video/webm' : '');
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const vtype = video && (VID_TYPES[(f.name.split('.').pop() || '').toLowerCase()] || (Object.values(VID_TYPES).includes(f.type) ? f.type : ''));
      if (vtype) {
        if (f.size > VID_MAX) { setStatus(`“${f.name}” is ${(f.size / 1048576).toFixed(1)} MB: background videos can be up to 50 MB (a short loop: export it as MP4 / H.264)`, 'err'); return; }
        const u = URL.createObjectURL(f), v = document.createElement('video');
        v.muted = true; v.preload = 'metadata';
        v.onloadedmetadata = () => {
          const dim = { w: v.videoWidth, h: v.videoHeight }; URL.revokeObjectURL(u);
          if (!dim.w || !dim.h) { setStatus(`“${f.name}” has no picture this app can play (use MP4 with H.264, or WebM)`, 'err'); return; }
          const rd = new FileReader();
          rd.onload = async () => {
            const raw = String(rd.result || ''), id = await addMedia(f.name, `data:${vtype};base64,` + raw.slice(raw.indexOf(',') + 1), dim);
            if (!id) { setStatus(`“${f.name}” could not be read as a video`, 'err'); return; }
            done(id, S.fire.media[id]);
          };
          rd.onerror = () => setStatus(`Could not read “${f.name}”`, 'err');
          rd.readAsDataURL(f);
        };
        v.onerror = () => { URL.revokeObjectURL(u); setStatus(`“${f.name}” can't be played here (use MP4 with H.264, or WebM)`, 'err'); };
        v.src = u;
        return;
      }
      const type = IMG_TYPES[(f.name.split('.').pop() || '').toLowerCase()] || (Object.values(IMG_TYPES).includes(f.type) ? f.type : '');
      if (!type) { setStatus(`“${f.name}” is not a PNG, SVG, JPEG or WebP picture`, 'err'); return; }
      if (f.size > IMG_MAX) { setStatus(`“${f.name}” is ${(f.size / 1048576).toFixed(1)} MB: pictures can be up to 25 MB`, 'err'); return; }
      const rd = new FileReader();
      rd.onload = async () => {
        const raw = String(rd.result || ''), data = `data:${type};base64,` + raw.slice(raw.indexOf(',') + 1);
        const id = await addMedia(f.name, data);
        if (!id) { setStatus(`“${f.name}” could not be read as a picture`, 'err'); return; }
        done(id, S.fire.media[id]);
      };
      rd.onerror = () => setStatus(`Could not read “${f.name}”`, 'err');
      rd.readAsDataURL(f);
    });
    inp.click();
  }
  // Lightness of a background picture: -100 (darker) .. 100 (lighter), a black / white veil over the picture (up to 85 %); 0 = as it is. Size and position lists repeat, so the veil covers exactly the picture.
  const shadeCol = (v) => { v = Number(v) || 0; return v ? `rgba(${v < 0 ? '0,0,0' : '255,255,255'},${(Math.abs(v) * 0.0085).toFixed(3)})` : 'transparent'; };      // Lightness over a video background
  const shadeImg = (img, v) => { v = Number(v) || 0; if (!v) return img; const c = `rgba(${v < 0 ? '0,0,0' : '255,255,255'},${(Math.abs(v) * 0.0085).toFixed(3)})`; return `linear-gradient(${c},${c}), ${img}`; };
  // CSS for a background picture in a box; k = size factor (cell px / 60) for Center and Top left
  function bgCss(bg, k) {
    const m = bg && bg.media && S.fire.media[bg.media];
    if (!m || isVid(m)) return null;          // a video is drawn by bgVideo(), not as a CSS background
    const url = mediaUrl(bg.media), sz = `${Math.round(m.w * k)}px ${Math.round(m.h * k)}px`;
    return { backgroundImage: shadeImg(`url('${url}')`, bg.shade), backgroundRepeat: 'no-repeat', backgroundSize: bg.fit === 'stretch' ? '100% 100%' : sz, backgroundPosition: bg.fit === 'center' ? 'center' : '0 0' };
  }
  // Gaussian blur of whatever is behind (page background, or the picture in a Graphic): a see-through layer with a backdrop
  // filter keeps the edges sharp. px is for a 60 px cell, so it grows and shrinks with the Surface like the picture does.
  const blurCss = (px) => (px > 0 ? `-webkit-backdrop-filter:blur(${px.toFixed(1)}px);backdrop-filter:blur(${px.toFixed(1)}px)` : '');
  const cssText = (o) => (o ? Object.entries(o).map(([k, v]) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + ':' + v).join(';') : '');
  function textStyle(it, cell) {
    return `--tsz:${(it.size * cell * gridN() / PX_CELL).toFixed(2)}px;color:${it.color};font-family:${fontCss(it.font)};font-weight:${it.bold ? 700 : 400};font-style:${it.italic ? 'italic' : 'normal'};text-align:${it.align};justify-content:${{ top: 'flex-start', middle: 'center', bottom: 'flex-end' }[it.valign]}`;
  }

  // AV icon on a Surface element (see icons.js). Colour comes from CSS: a soft version of the element's text colour.
  let icoOpen = false;                 // the icon picker stays open while you try icons
  const DEF0 = { rpx: 10, lpos: '', lsz: 15, isz: 60, lpd: 3, bw: 2, bh: 2, lposO: '', col: '', trans: 0, bmode: 'momentary', fw: 5, fh: 1, kw: 2, kh: 2, iw: 2, ih: 2, tw: 4, th: 1, tsz: 28, tbold: false, talign: 'center', sv: true };
  const cleanDefaults = (d) => { d = d && typeof d === 'object' ? d : {}; const n = (v, lo, hi, f) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : f; };
    const lp = (v) => (v === 'top' || v === 'bottom' ? v : '');
    return { rpx: n(d.rpx, 0, 60, 10), lpos: lp(d.lpos), lsz: n(d.lsz, 5, 40, 15), isz: n(d.isz, 20, 100, 60), lpd: n(d.lpd, 0, 15, 3), bw: n(d.bw, 1, 20, 2), bh: n(d.bh, 1, 20, 2),
      lposO: lp(d.lposO), col: HEX.test(d.col) ? String(d.col).toLowerCase() : '', trans: clamp(Math.round(n(d.trans, 0, 100, 0) / 25) * 25, 0, 100),
      bmode: ['momentary', 'release', 'toggle'].includes(d.bmode) ? d.bmode : 'momentary',
      fw: n(d.fw, 1, 40, 5), fh: n(d.fh, 1, 40, 1), kw: n(d.kw, 1, 20, 2), kh: n(d.kh, 1, 20, 2), iw: n(d.iw, 1, 20, 2), ih: n(d.ih, 1, 20, 2), tw: n(d.tw, 1, 40, 4), th: n(d.th, 1, 40, 1),
      tsz: n(d.tsz, 6, 400, 28), tbold: d.tbold === true || d.tbold === 'true', talign: ['left', 'center', 'right'].includes(d.talign) ? d.talign : 'center', sv: !(d.sv === false || d.sv === 'false') }; };
  // Roundness (Edit > Defaults): corner radius in pixels for a 60 px cell (0 = square 90° corners); it scales with the grid and the zoom like text sizes do, and the same for every element whatever its size (the CSS only stops it at a half circle); corners are squircles (smooth, continuous curve).
  const roundPx = (w, h, cell) => Math.round(cleanDefaults(S.defaults).rpx * cell * gridN() / PX_CELL * 10) / 10;
  const LV5 = ['button', 'macro', 'slider', 'knob', 'icon'];
  const lvars = (it) => (LV5.includes(it.kind) ? `${(it.kind === 'button' || it.kind === 'macro') && it.lsz ? ';--lsz:' + it.lsz : ''}${(it.kind === 'button' || it.kind === 'macro') && it.isz ? ';--isz:' + it.isz : ''}${it.lpd !== undefined ? ';--lpd:' + it.lpd : ''}` : '');
  const bdef = (D) => ({ ...(D.lpos ? { lpos: D.lpos } : {}), lsz: D.lsz, isz: D.isz, lpd: D.lpd });
  const odef = (D) => ({ ...(D.lposO ? { lpos: D.lposO } : {}), lpd: D.lpd });
  const lposCls = (it) => (it.lpos === 'top' ? ' lbl-top' : it.lpos === 'bottom' ? ' lbl-bot' : '');
  function icoHtml(it, cls) { return it.icon && typeof SCIcons === 'object' && SCIcons.has(it.icon) ? `<i class="ficon ${cls || ''}${it.label ? '' : ' alone'}" aria-hidden="true">${SCIcons.svg(it.icon)}</i>` : ''; }
  function iconPickHtml(it) {
    if (typeof SCIcons !== 'object' || !['button', 'macro', 'slider', 'knob', 'icon'].includes(it.kind)) return '';
    const groups = [...new Set(SCIcons.list.map((i) => i.g))];
    return `<details class="icopick"${icoOpen ? ' open' : ''}><summary>Icon <span class="muted">${it.icon ? esc((SCIcons.list.find((i) => i.k === it.icon) || {}).n || '') : 'none'}</span></summary>
      <div class="icogrid"><button class="ico${it.icon ? '' : ' on'}" data-ico="" title="No icon">∅</button></div>
      ${groups.map((g) => `<div class="icogrp">${esc(g)}</div><div class="icogrid">${SCIcons.list.filter((i) => i.g === g).map((i) => `<button class="ico${it.icon === i.k ? ' on' : ''}" data-ico="${i.k}" title="${esc(i.n)}">${SCIcons.svg(i.k)}</button>`).join('')}</div>`).join('')}</details>`;
  }
  // Surface coordinates: 0,0 is the CENTRE of the Surface (x to the right, y downwards), like a drawing board.
  // Positions are stored from the top-left of a 120 x 120 cell board, so the centre sits at ORG = 60 cells; the screens show and edit them
  // relative to ORG (negative to the left / above). A Screen frame always sits on 0,0, so it is always centred.
  const ORGC = (g) => 60 * (g || gridN());
  const frameOn = (f) => !!f && f.ratio !== 'off';
  // Every Surface page has its own screen frame (page.frame). S.fire.frame is the frame of the page being shown, so the screen code reads and edits it as before.
  const newFrame = () => ({ ratio: 'off', x: 0, y: 0, w: 16, h: 9 });
  function pageFrame(F) {
    const id = typeof S === 'object' && S && S.ui ? S.ui.firePage : '';
    const p = F.pages.find((q) => q.id === id) || F.pages[0];
    return p ? (p.frame || (p.frame = newFrame())) : newFrame();
  }
  function withFrameAccessor(F) {
    delete F.frame;
    Object.defineProperty(F, 'frame', { enumerable: false, configurable: true, get() { return pageFrame(F); }, set(v) { const id = S.ui ? S.ui.firePage : '', p = F.pages.find((q) => q.id === id) || F.pages[0]; if (p) p.frame = v; } });
    return F;
  }
  function cleanFrame(fr, g) {
    const ratio = FRAME_RATIOS[fr.ratio] || fr.ratio === 'custom' ? fr.ratio : 'off';
    const o = { ratio, x: clamp(fnum(fr.x, 0), 0, 120 * g), y: clamp(fnum(fr.y, 0), 0, 120 * g), w: clamp(fnum(fr.w, 16), 1, 80 * g), h: clamp(fnum(fr.h, 9), 1, 80 * g) };
    if (FRAME_RATIOS[ratio]) o.h = o.w / FRAME_RATIOS[ratio];
    return o;
  }
  function frameCentre(f, g) { if (f) { f.x = ORGC(g) - f.w / 2; f.y = ORGC(g) - f.h / 2; } return f; }
  function cleanFire(f) {
    const out = { items: [], pages: [], folders: [], nav: true, grid: 1, frame: { ratio: 'off', x: 0, y: 0, w: 16, h: 9 }, media: {} };
    const src = isObj(f) ? f : {};
    const g = out.grid = GRID_NAMES[src.grid] ? Number(src.grid) : 1;
    if (isObj(src.media)) {                  // pictures used by page backgrounds and Graphic elements
      for (const [k, m] of Object.entries(src.media).slice(0, 300)) {
        if (!/^[\w-]{1,24}$/.test(k) || !isObj(m) || typeof m.data !== 'string' || !(IMG_DATA.test(m.data) ? m.data.length <= IMG_MAX * 1.4 : VID_DATA.test(m.data) && m.data.length <= VID_MAX * 1.4)) continue;
        out.media[k] = { name: String(m.name ?? '').slice(0, 120), type: m.data.slice(5, m.data.indexOf(';')), w: clamp(Math.round(fnum(m.w, 300)), 1, 20000), h: clamp(Math.round(fnum(m.h, 150)), 1, 20000), data: m.data };
      }
    }
    // pages: every element sits on one page; the page bar at the bottom switches between them
    const pseen = new Set();
    for (const p of (Array.isArray(src.pages) ? src.pages : []).slice(0, 50)) {
      if (!isObj(p)) continue;
      let id = typeof p.id === 'string' && p.id ? p.id.slice(0, 24) : mkid();
      while (pseen.has(id)) id = mkid();
      pseen.add(id);
      const pg = { id, name: String(p.name ?? '').slice(0, 40).trim() || `Page ${out.pages.length + 1}` };
      if (isObj(p.bg) && out.media[p.bg.media]) pg.bg = { media: p.bg.media, fit: BG_FITS[p.bg.fit] ? p.bg.fit : 'stretch', blur: clamp(Math.round(fnum(p.bg.blur, 0)), 0, 40), shade: clamp(Math.round(fnum(p.bg.shade, 0)), -100, 100) };   // background picture
      if (isObj(p.frame)) pg.frame = cleanFrame(p.frame, g);
      out.pages.push(pg);
    }
    if (!out.pages.length) { out.pages.push({ id: 'p1', name: 'Page 1' }); pseen.add('p1'); }
    // folders organise the Elements list (one page each); they never change how the Surface looks or works
    const fpage = new Map();
    for (const f of (Array.isArray(src.folders) ? src.folders : []).slice(0, 200)) {
      if (!isObj(f) || !pseen.has(f.page)) continue;
      let id = typeof f.id === 'string' && f.id ? f.id.slice(0, 24) : mkid();
      while (fpage.has(id) || pseen.has(id)) id = mkid();
      fpage.set(id, f.page);
      out.folders.push({ id, page: f.page, name: String(f.name ?? '').slice(0, 40).trim() || 'Folder', open: f.open !== false });
    }
    out.nav = src.nav !== false;             // page bar shown in Show mode (always shown while editing)
    out.tcbar = src.tcbar !== false;
    out.lockfs = src.lockfs !== false;
    out.ptrans = SCPageTrans.clean(src.ptrans);   // page change transition in Show mode, the Show window and on the remote       // Lock button shown when the Show window / remote is full screen         // timecode status (name, timecode, STOPPED, status text) at the top of the Show window and the remote
    out.schedule = SCSched.clean(src.schedule);   // Schedule: times that press Surface buttons, play cues or run their own commands
    out.schedule.items.forEach((e) => { e.actions = e.actions.map(cleanStep).filter(Boolean).slice(0, 100); });
    if (isObj(src.frame)) out.frame = cleanFrame(src.frame, g);     // a file from before per-page frames: one frame for the whole Surface (copied to every page below)
    out.org = 2;                             // 2 = centred coordinates (older files have no mark and are moved to the centre below)
    const gc = () => {                      // keep only the pictures something uses
      const used = new Set(out.pages.map((p) => p.bg && p.bg.media).concat(out.items.map((i) => i.kind === 'image' && i.media)));
      for (const k of Object.keys(out.media)) if (!used.has(k)) delete out.media[k];
      for (const pg of out.pages) { if (!pg.frame) pg.frame = Object.assign({}, out.frame); if (frameOn(pg.frame)) frameCentre(pg.frame, g); }
      return withFrameAccessor(out);
    };
    if (!Array.isArray(src.items)) { if (frameOn(out.frame)) frameCentre(out.frame, g); return gc(); }
    const seen = new Set();
    for (const it of src.items.slice(0, 300)) {
      if (!isObj(it)) continue;
      let id = typeof it.id === 'string' && it.id ? it.id.slice(0, 24) : mkid();
      while (seen.has(id)) id = mkid();
      seen.add(id);
      const page = pseen.has(it.page) ? it.page : out.pages[0].id;
      if (it.kind === 'deck') {
        const d = Object.assign(cleanDeck(it, id), { page });
        Object.assign(d, deckSize(deckLayout(d.model), d.scale, g), { x: clamp(Math.round(fnum(it.x, 0)), 0, 120 * g), y: clamp(Math.round(fnum(it.y, 0)), 0, 120 * g) });
        d.added = Math.max(0, Math.round(fnum(it.added, 0))); out.items.push(d); continue;
      }
      const base = {
        id, page, kind: ['slider', 'knob', 'macro', 'monitor', 'tlinsp', 'text', 'image', 'icon'].includes(it.kind) ? it.kind : 'button',
        label: String(it.label ?? '').slice(0, 60),
        color: HEX.test(it.color) ? it.color.toLowerCase() : FIRE_COLORS[0],
        x: clamp(Math.round(fnum(it.x, 0)), 0, 120 * g), y: clamp(Math.round(fnum(it.y, 0)), 0, 120 * g),
        w: clamp(Math.round(fnum(it.w, 2 * g)), 1, (isFree(it) ? 80 : 16) * g), h: clamp(Math.round(fnum(it.h, 2 * g)), 1, (isFree(it) ? 80 : 12) * g),
        folder: typeof it.folder === 'string' && fpage.get(it.folder) === page ? it.folder : '',     // Elements-list folder ('' = none)
        added: Math.max(0, Math.round(fnum(it.added, 0))),     // when it was made (ms); 0 = older project, keeps its place when sorting by time
        hidden: !!it.hidden,                 // hidden = not drawn in Show mode or on the remote (still works, e.g. from a macro)
        enabled: it.enabled !== false,       // disabled = drawn greyed out and ignores presses / moves (on by default)
        locked: it.locked === true           // locked = cannot be dragged or resized in Edit mode (still selectable); marquee selection skips it
      };
      if (['button', 'macro', 'slider', 'knob', 'icon'].includes(base.kind)) base.trans = clamp(Math.round(fnum(it.trans, 0) / 25) * 25, 0, 100);     // transparency of the element's box: 0 solid … 100 invisible (snaps to 25 %)
      if (['button', 'macro', 'slider', 'knob', 'icon'].includes(base.kind) && typeof SCIcons === 'object' && SCIcons.has(it.icon)) base.icon = it.icon;     // AV icon on the element
      if (['button', 'macro', 'slider', 'knob', 'icon'].includes(base.kind) && (it.lpos === 'top' || it.lpos === 'bottom')) base.lpos = it.lpos;     // label outside the button, above or below
      if (['button', 'macro', 'slider', 'knob', 'icon'].includes(base.kind)) { const q = (v, lo, hi) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined; };
        const a = q(it.lsz, 5, 40), b = q(it.isz, 20, 100), c = q(it.lpd, 0, 15); if (base.kind === 'button' || base.kind === 'macro') { if (a !== undefined) base.lsz = a; if (b !== undefined) base.isz = b; } if (c !== undefined) base.lpd = c; }
      if ((base.kind === 'button' || base.kind === 'macro') && it.showSub === true) base.showSub = true;     // small "what it's connected to" line under the label: off by default (Edgar 2026-12-13)
      if (base.kind === 'macro') {           // multi-task button: presses other Surface buttons, each running its own actions
        base.targets = (Array.isArray(it.targets) ? it.targets : []).filter(isObj).slice(0, 100)
          .map((t) => ({ id: String(t.id ?? '').slice(0, 24), on: t.on !== false })).filter((t) => t.id);
        base.run = it.run === 'all' ? 'all' : 'seq';
        base.gap = clamp(Math.round(fnum(it.gap, 0)), 0, 600000);
      } else if (base.kind === 'tlinsp') {   // Timeline inspector: shows the WATCHOUT timeline picked with an eye icon in a timeline list
        base.woDir = String(it.woDir ?? '').slice(0, 24);
        base.tl = String(it.tl ?? '').slice(0, 40);
        base.fsz = MON_SIZES[it.fsz] ? it.fsz : 'M';
      } else if (base.kind === 'text') {     // text element: just drawn
        base.text = String(it.text ?? '').slice(0, 2000);
        base.size = clamp(Math.round(fnum(it.size, 28)), 6, 400);
        base.align = ['left', 'center', 'right'].includes(it.align) ? it.align : 'center';
        base.valign = ['top', 'middle', 'bottom'].includes(it.valign) ? it.valign : 'middle';
        base.bold = !!it.bold; base.italic = !!it.italic;
        base.font = cleanFont(it.font);
        if (!HEX.test(it.color)) base.color = '#ffffff';
        base.btn = !!it.btn;                                                  // "Acts as button": same actions / modes as a button
        if (base.btn) {
          base.actions = (Array.isArray(it.actions) ? it.actions : []).slice(0, 60).map(cleanStep).filter(Boolean);
          base.mode = ['momentary', 'release', 'toggle'].includes(it.mode) ? it.mode : 'momentary';
          base.tOn = String(it.tOn ?? '1').slice(0, 200); base.tOff = String(it.tOff ?? '0').slice(0, 200);
          base.split = it.split === true; base.offActions = base.split ? (Array.isArray(it.offActions) ? it.offActions : []).slice(0, 60).map(cleanStep).filter(Boolean) : [];
          base.state = !!it.state;
        }
      } else if (base.kind === 'image') {    // graphic element: a picture
        base.media = typeof it.media === 'string' && out.media[it.media] ? it.media : '';
        base.fit = IMG_FITS[it.fit] ? it.fit : 'contain';
        base.bg = it.bg === true;               // Background: drawn behind everything, clicks go through it in Edit mode (still selectable from the Elements list)
        base.opacity = clamp(Math.round(fnum(it.opacity, 100)), 0, 100);
        base.blur = clamp(Math.round(fnum(it.blur, 0)), 0, 40);      // Gaussian blur, px at a 60 px cell
        if (ROTS.includes(Number(it.rot)) && Number(it.rot)) base.rot = Number(it.rot); if (it.flipH === true) base.flipH = true; if (it.flipV === true) base.flipV = true;
        base.btn = !!it.btn;                                         // "Acts as button" (same actions / modes as a button)
        if (base.btn) {
          base.actions = (Array.isArray(it.actions) ? it.actions : []).slice(0, 60).map(cleanStep).filter(Boolean);
          base.mode = ['momentary', 'release', 'toggle'].includes(it.mode) ? it.mode : 'momentary';
          base.tOn = String(it.tOn ?? '1').slice(0, 200); base.tOff = String(it.tOff ?? '0').slice(0, 200);
          base.split = it.split === true; base.offActions = base.split ? (Array.isArray(it.offActions) ? it.offActions : []).slice(0, 60).map(cleanStep).filter(Boolean) : [];
          base.state = !!it.state;
        }
      } else if (base.kind === 'monitor') {
        base.all = it.all !== false;                                          // every device in Devices, or only the ticked ones
        base.devs = (Array.isArray(it.devs) ? it.devs : []).filter((k) => typeof k === 'string').slice(0, 300).map((k) => k.slice(0, 40));
        base.every = clamp(Math.round(fnum(it.every, 5)), 2, 120);            // seconds between checks
        base.detail = it.detail !== false;
        base.fsz = MON_SIZES[it.fsz] ? it.fsz : 'M';                         // text size
        base.density = ['compact', 'cozy', 'airy'].includes(it.density) ? it.density : 'cozy';     // row height and spacing
        base.mode = it.mode === 'wo' ? 'wo' : 'dev';                         // what it watches: Devices, or WATCHOUT timelines
        base.woDir = String(it.woDir ?? '').slice(0, 24);                      // WATCHOUT director (Devices id); '' = the first one
        base.woAll = it.woAll !== false;
        base.woSort = it.woSort === 'id' ? 'id' : 'wo';                     // list order: as in WATCHOUT, or by timeline ID                                      // every timeline, or only the ticked ones
        base.woTls = (Array.isArray(it.woTls) ? it.woTls : []).filter((k) => typeof k === 'string' || typeof k === 'number').slice(0, 500).map((k) => String(k).slice(0, 40));
      } else if (base.kind === 'button' || base.kind === 'icon') {     // an Icon element is a button drawn as just a picture
        if (base.kind === 'icon') { if (ROTS.includes(Number(it.rot)) && Number(it.rot)) base.rot = Number(it.rot); if (it.flipH === true) base.flipH = true; if (it.flipV === true) base.flipV = true; }
        base.actions = (Array.isArray(it.actions) ? it.actions : []).slice(0, 60).map(cleanStep).filter(Boolean);
        base.mode = ['momentary', 'release', 'toggle'].includes(it.mode) ? it.mode : 'momentary';
        base.tOn = String(it.tOn ?? '1').slice(0, 200); base.tOff = String(it.tOff ?? '0').slice(0, 200);
          base.split = it.split === true; base.offActions = base.split ? (Array.isArray(it.offActions) ? it.offActions : []).slice(0, 60).map(cleanStep).filter(Boolean) : [];
        base.state = !!it.state;
      } else {
        const mn = fnum(it.min, 0), mx = fnum(it.max, 1);
        Object.assign(base, {
          host: String(it.host ?? '127.0.0.1').slice(0, 200), port: clamp(Math.round(fnum(it.port, 8000)), 1, 65535),
          address: String(it.address ?? '/fader/1').slice(0, 200), min: Math.min(mn, mx), max: Math.max(mn, mx),
          type: it.type === 'i' ? 'i' : 'f', orient: ['h', 'v'].includes(it.orient) ? it.orient : (it.vertical === true ? 'v' : 'auto'), onRelease: !!it.onRelease, showValue: it.showValue !== false,
          // what the fader drives: custom OSC, a WATCHOUT variable, a Resolume parameter or a Hive parameter (connections come from Devices)
          target: ['osc', 'wo', 'res', 'hive', 'vmix', 'mil', 'stw', 'comp', 'lx'].includes(it.target) ? it.target : 'osc',
          lxModel: LX_MODELS[it.lxModel] ? it.lxModel : 'ma3', lxDev: typeof it.lxDev === 'string' && it.lxDev ? it.lxDev.slice(0, 24) : '*',
          lxPage: clamp(Math.round(fnum(it.lxPage, 1)), 1, 9999), lxNum: clamp(Math.round(fnum(it.lxNum, 1)), 1, 99999),
          lxAct: (LX_FADER[(LX_MODELS[it.lxModel] || LX_MODELS.ma3).fam] || {})[it.lxAct] ? it.lxAct : 'fader',
          compConn: String(it.compConn ?? '').slice(0, 40), compAct: String(it.compAct ?? '').slice(0, 120),
          vmixAct: VMIX_FADER[it.vmixAct] ? it.vmixAct : 'mastervol', vmixInput: String(it.vmixInput ?? '').slice(0, 80),
          milAct: MIL_FADER[it.milAct] ? it.milAct : 'opacity', milLayer: String(it.milLayer ?? '').slice(0, 80),
          stwAct: STW_FADER[it.stwAct] ? it.stwAct : 'volume', stwDisplay: String(it.stwDisplay ?? '').slice(0, 8),
          woKey: String(it.woKey ?? '').slice(0, 80), woFade: clamp(Math.round(fnum(it.woFade, 0)), 0, 600000),
          resAct: RES_FADER[it.resAct] ? it.resAct : 'layopacity', resLayer: clamp(Math.round(fnum(it.resLayer, 1)), 1, 999), resClip: clamp(Math.round(fnum(it.resClip, 1)), 1, 9999), resGroup: clamp(Math.round(fnum(it.resGroup, 1)), 1, 99),
          hiveAct: HIVE_FADER[it.hiveAct] ? it.hiveAct : 'intensity', hiveLayer: it.hiveLayer === 2 || it.hiveLayer === '2' ? 2 : 1, hiveDev: typeof it.hiveDev === 'string' && it.hiveDev ? it.hiveDev.slice(0, 24) : '*'
        });
        base.def = clamp(fnum(it.def, base.min), base.min, base.max);
        base.value = clamp(fnum(it.value, base.def), base.min, base.max);
        if (base.kind === 'knob') { base.wrap = !!it.wrap; base.centerBtn = it.centerBtn !== false; }
        if (base.kind === 'slider' && it.bipolar === true) {      // two-way fader: centre is 0, left goes to -X, right to +X
          const X = Math.max(Math.abs(base.min), Math.abs(base.max)) || 1;
          Object.assign(base, { bipolar: true, min: -X, max: X }); base.def = clamp(fnum(it.def, 0), -X, X); base.value = clamp(fnum(it.value, base.def), -X, X);
        }
      }
      out.items.push(base);
    }
    if (src.org !== 2) {                     // a file from before centred coordinates: move everything so the middle of the layout (or of the frame) is at 0,0, nothing changes between elements
      const fr = frameOn(out.frame) ? out.frame : null;
      let cx = null, cy = null;
      if (fr) { cx = fr.x + fr.w / 2; cy = fr.y + fr.h / 2; }
      else if (out.items.length) {
        const x1 = Math.min(...out.items.map((i) => i.x)), x2 = Math.max(...out.items.map((i) => i.x + i.w));
        const y1 = Math.min(...out.items.map((i) => i.y)), y2 = Math.max(...out.items.map((i) => i.y + i.h));
        cx = (x1 + x2) / 2; cy = (y1 + y2) / 2;
      }
      if (cx !== null) {
        const dx = Math.round(ORGC(g) - cx), dy = Math.round(ORGC(g) - cy);
        for (const it of out.items) { it.x = clamp(it.x + dx, 0, 120 * g); it.y = clamp(it.y + dy, 0, 120 * g); }
        if (out.frame) { out.frame.x += dx; out.frame.y += dy; }
      }
      if (fr) frameCentre(fr, g);
    } else if (frameOn(out.frame)) frameCentre(out.frame, g);
    return gc();
  }

  // ---- knob drawing (same code in remote/index.html): ring of dots lit up to the value, dot on the knob, optional centre button
  function knobSvg(it) {
    const span = (it.max - it.min) || 1, t = Math.min(1, Math.max(0, (it.value - it.min) / span));
    const wrap = !!it.wrap, N = wrap ? 32 : 31, a0 = wrap ? 0 : -135, sweep = wrap ? 360 : 270;
    const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
    let dots = '';
    for (let k = 0; k < N; k++) {
      const f = wrap ? k / N : k / (N - 1), [x, y] = pt(a0 + f * sweep, 44);
      const on = wrap ? f < t || (t >= 0.999) : f <= t + 1e-9 && t > 0;
      dots += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${on ? 2.3 : 1.8}" class="${on ? 'kon' : 'koff'}"/>`;
    }
    const [ix, iy] = pt(a0 + t * sweep, 22);
    // macOS look: a solid arc instead of the dots (CSS shows one or the other); track = full sweep, value = up to t
    const arc = (f0, f1) => { if (f1 - f0 < 0.002) return ''; const [x0, y0] = pt(a0 + f0 * sweep, 44), [x1, y1] = pt(a0 + Math.min(f1, 0.9999) * sweep, 44); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A44 44 0 ${(f1 - f0) * sweep > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
    dots += `<path class="karc-t" d="${arc(0, 1)}"/><path class="karc" d="${arc(0, t)}"/>`;
    const centre = it.centerBtn
      ? `<g class="kbtn${wrap ? ' on' : ''}"><circle cx="50" cy="50" r="13"/><text x="50" y="50" dominant-baseline="central" text-anchor="middle">${wrap ? '↻' : '↔'}</text></g>`
      : '';
    return `<svg class="kn" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">${dots}
      <circle cx="50" cy="50" r="34" class="kring"/><circle cx="50" cy="50" r="30" class="kface"/>
      <circle cx="${ix.toFixed(2)}" cy="${iy.toFixed(2)}" r="2.6" class="kdot"/>${centre}</svg>`;
  }
  const inKnobCentre = (svg, ev) => { const r = svg.getBoundingClientRect(), s = Math.min(r.width, r.height) / 100; const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2); return Math.hypot(dx, dy) <= 14 * s; };
  function knobStep(it, v) {             // min–max stops at the ends; circular wraps round
    const span = it.max - it.min;
    if (it.wrap && span > 0) v = it.min + ((((v - it.min) % span) + span) % span);
    else v = Math.min(it.max, Math.max(it.min, v));
    return it.type === 'i' ? Math.round(v) : v;
  }

  // The mini window pops up on minimise only in TC Timeline (and TC Cue), never in Surface
  function miniAutoCfg() { if (!ENGINE) window.native.miniConfig({ auto: !!S.ui.floatAuto && S.ui.page !== 'fire' }); }
  // Surface: optional "Always on top" for the window (only while the Surface page is showing)
  function applyTop() {
    const on = !!S.ui.panelTop;      // AOT: every view (Surface, TC Timeline, Schedule)
    try { if (window.native && window.native.winTop) window.native.winTop(on); } catch (_) { /* ok */ }
    for (const b of [$('#fireTop'), $('#aotBtn')]) if (b) { b.classList.toggle('on', !!S.ui.panelTop); b.setAttribute('aria-pressed', String(!!S.ui.panelTop)); }
  }
  function setPage(name) {
    S.ui.page = ONLY === 'panel' ? 'fire' : ONLY === 'timeline' ? 'main' : name === 'fire' ? 'fire' : 'main';
    miniAutoCfg();
    applyTop();
    document.body.dataset.page = S.ui.page;
    E.devMap = false; { const dp = $('#devMapPage'); if (dp) dp.classList.add('hidden'); }
    E.schedView = false; applyTcVis(); const spg = $('#schedPanel'); if (spg) spg.classList.add('hidden');   // leaving the Schedule view
    const stb = $('#viewSw [data-v="schedule"]'); if (stb) stb.setAttribute('aria-pressed', 'false');
    $('#pageMain').classList.toggle('hidden', S.ui.page !== 'main');
    $('#pageFire').classList.toggle('hidden', S.ui.page !== 'fire');
    $$('#viewSw [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === (S.ui.page === 'fire' ? 'panel' : 'timeline')));
    if (S.ui.page === 'main') queueTimeline(); else renderFire();
    bgVidSeen();
    requestAnimationFrame(() => W11.refresh());          // Windows 11 look: tab pills on the page now shown
    saveUiSoon();
  }

  function fmtSlider(it, v) { return it.type === 'i' ? String(Math.round(v)) : (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')); }
  function actionSummary(it) {
    if (!it.actions.length) return 'no actions';
    return it.actions.filter((a) => a.type !== 'wait').slice(0, 3).map((a) => {
      if (a.type === 'cue') { const c = S.cues.find((x) => x.id === a.cueId); return 'GO ' + (c ? c.name || 'cue' : '?'); }
      if (a.type === 'transport') return a.op;
      if (a.type === 'page') return a.op === 'goto' ? '→ ' + (pageName(a.pageId) || 'page?') : a.op + ' page';
      if (a.type === 'deckpage') return a.op === 'goto' ? 'deck page ' + a.n : a.op === 'next' ? 'deck page +' : 'deck page −';
      if (a.type === 'schedule') return a.op === 'toggle' ? 'schedule on / off' : a.op + ' schedule';
      if (a.type === 'freset') return a.scope === 'one' ? 'reset ' + ((fireItem(a.target) || {}).label || 'fader?') : a.scope === 'all' ? 'reset all faders' : 'reset page faders';
      return TYPE_LABEL[a.type];
    }).join(' · ') + (it.actions.length > 3 ? ' …' : '');
  }
  const macroTargets = (it) => it.targets.filter((t) => t.on).map((t) => fireItem(t.id)).filter((b) => isBtn(b));
  function macroSummary(it) {
    const list = macroTargets(it);
    if (!list.length) return 'no buttons';
    return (it.run === 'all' ? 'all at once · ' : '') + list.slice(0, 3).map((b) => b.label || 'Button').join(' → ') + (list.length > 3 ? ' …' : '');
  }
  const itemSummary = (it) => (it.kind === 'macro' ? macroSummary(it) : it.mode === 'toggle' ? (it.state ? 'ON · ' : 'OFF · ') + actionSummary(it) : actionSummary(it));
  const KIND_NAME = { button: 'Button', macro: 'Macro', slider: 'Fader', knob: 'Knob', monitor: 'Monitor', tlinsp: 'Timeline inspector', deck: 'Stream Deck', text: 'Text', image: 'Graphic', icon: 'Icon' };
  const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/><path d="M3 3l18 18"/></svg>';

  // Drag on empty canvas (Edit mode): a rubber band selects every unlocked, visible element it touches; Shift / Ctrl adds to the selection.
  // A click without dragging clears the selection. Middle button pans and Ctrl + wheel zooms, so they never start this.
  function marquee(e) {
    const grid = $('#fireGrid'); if (!grid) return;
    const g0 = grid.getBoundingClientRect(), cell = fireCell(), add = e.shiftKey || e.ctrlKey || e.metaKey;
    const base = add ? new Set(multiIds().length ? multiIds() : (fireSel ? [fireSel] : [])) : new Set();
    const x0 = e.clientX, y0 = e.clientY;
    let box = null, moved = false;
    const rect = (ev) => ({ l: Math.min(x0, ev.clientX), t: Math.min(y0, ev.clientY), r: Math.max(x0, ev.clientX), b: Math.max(y0, ev.clientY) });
    const hit = (ev) => {
      const cross = ev.clientX < x0;      // drag right-to-left (like SketchUp): anything the box touches; left-to-right: only what is fully inside
      const q = rect(ev), L = (q.l - g0.left) / cell, T = (q.t - g0.top) / cell, R = (q.r - g0.left) / cell, B = (q.b - g0.top) / cell;
      return S.fire.items.filter((i) => onPage(i) && !i.hidden && !i.locked && !i.sub && i.kind !== 'deck' && !(i.kind === 'image' && i.bg) && (cross ? i.x < R && i.x + i.w > L && i.y < B && i.y + i.h > T : i.x >= L && i.x + i.w <= R && i.y >= T && i.y + i.h <= B)).map((i) => i.id);
    };
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      moved = true;
      if (!box) { box = document.createElement('i'); box.className = 'fmarq'; grid.appendChild(box); }
      const q = rect(ev);
      box.classList.toggle('cross', ev.clientX < x0);
      Object.assign(box.style, { left: q.l - g0.left + 'px', top: q.t - g0.top + 'px', width: q.r - q.l + 'px', height: q.b - q.t + 'px' });
      const ids = new Set([...base, ...hit(ev)]);
      $$('.fitem', grid).forEach((n) => n.classList.toggle('sel', ids.has(n.dataset.id)));
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointercancel', up);
      if (box && box.parentNode) box.parentNode.removeChild(box);
      if (!moved) { if (!add && fireSel) { fireSel = null; fireMulti = new Set(); renderFire(); } return; }
      const ids = [...new Set([...base, ...hit(ev)])];
      fireMulti = new Set(ids); fireSel = ids.length ? ids[ids.length - 1] : null;
      renderFire();
      if (ids.length) setStatus(`${ids.length} element${ids.length === 1 ? '' : 's'} selected`);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointercancel', up); window.addEventListener('pointerup', up, { once: true });
  }
  const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const UNLOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 7.4-2.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const rzHtml = (it) => (it.locked ? `<i class="flk" title="Locked: cannot be moved or resized">${LOCK_SVG}</i>` : '<i class="rz"></i>');   // the resize corner, or a padlock when the element is locked
  let fireCentre = true;                 // scroll the Edit board so 0,0 is in the middle of the window (on opening, changing page, Fit)
  function renderFire() {
    woSync();
    queueRemoteLayout();
    deckPaintSoon();
    const grid = $('#fireGrid');
    if (!grid || S.ui.page !== 'fire') return;
    const edit = S.ui.fireEdit;
    const page = $('#pageFire');
    page.classList.toggle('editing', edit);
    $$('#fireMode button').forEach((b) => b.classList.toggle('on', (b.dataset.mode === 'edit') === edit));
    const cell = fireCell();
    const items = S.fire.items, mine = items.filter(onPage), fr = S.fire.frame, frOn = edit && fr.ratio !== 'off';
    const isBgImg = (i) => i.kind === 'image' && i.bg;
    const inFr = (i) => fr.ratio === 'off' || (i.x < fr.x + fr.w && i.x + i.w > fr.x && i.y < fr.y + fr.h && i.y + i.h > fr.y);      // Show mode with a frame: elements fully outside it are not drawn (like the iPad / web remote)
    const shown = (edit ? mine : mine.filter((i) => !i.hidden && inFr(i))).slice().sort((a, b) => (isBgImg(b) ? 1 : 0) - (isBgImg(a) ? 1 : 0));         // hidden elements: ghosted while editing, gone in Show mode; Background graphics are drawn first (behind)
    const g = gridN();
    // Edit mode shows the whole board (0,0 in the middle). Show mode drops the empty board left of / above the elements.
    const vx = !edit && shown.length ? Math.max(0, Math.min(...shown.map((i) => i.x)) - g) : 0, vy = !edit && shown.length ? Math.max(0, Math.min(...shown.map((i) => i.y)) - g) : 0;
    const cols = Math.ceil(Math.max(edit ? 120 * g : 16 * g, ...mine.map((i) => i.x + i.w + 2 * g - vx), frOn ? fr.x + fr.w + 2 * g : 0));
    const rows = Math.ceil(Math.max(edit ? 120 * g : 8 * g, ...mine.map((i) => i.y + i.h + 2 * g - vy), frOn ? fr.y + fr.h + 2 * g : 0));
    grid.style.setProperty('--fmajor', cell * g + 'px');
    grid.classList.toggle('dense', g > 1);
    grid.style.setProperty('--fcell', cell + 'px');
    grid.style.setProperty('--fz', edit ? fireZoom : 1);
    grid.style.width = cols * cell + 'px'; grid.style.height = rows * cell + 'px';
    grid.classList.toggle('edit', edit);
    // page background: fills the screen frame when one is set, otherwise the whole Surface area
    const pg = S.fire.pages.find((p) => p.id === curPage()), bgk = cell * g / PX_CELL, inFrame = fr.ratio !== 'off';
    const bgc = pg && bgCss(pg.bg, bgk), scr = $('#fireScroll');
    for (const k of ['backgroundImage', 'backgroundRepeat', 'backgroundSize', 'backgroundPosition']) scr.style[k] = !inFrame && bgc ? bgc[k] : '';
    const bgvm = pg && pg.bg && isVid(S.fire.media[pg.bg.media]) ? S.fire.media[pg.bg.media] : null, bgAny = bgc || bgvm;
    const bgBlur = bgAny ? (pg.bg.blur || 0) * bgk : 0;
    const bgHtml = (inFrame && bgc ? `<div class="fbg" style="left:${fr.x * cell}px;top:${fr.y * cell}px;width:${fr.w * cell}px;height:${fr.h * cell}px;${cssText(bgc)}"></div>` : '')
      + (inFrame && bgvm ? `<div class="fbgv" style="left:${fr.x * cell}px;top:${fr.y * cell}px;width:${fr.w * cell}px;height:${fr.h * cell}px"></div>` : '')
      + (bgAny ? `<i class="fblur fpgblur" style="${inFrame ? `left:${fr.x * cell}px;top:${fr.y * cell}px;width:${fr.w * cell}px;height:${fr.h * cell}px` : `left:0;top:0;width:${Math.max(cols * cell, scr.clientWidth)}px;height:${Math.max(rows * cell, scr.clientHeight)}px`};${blurCss(bgBlur)}"></i>` : '')
      + (edit && bgBlur > 0 ? '<i class="fgridl"></i>' : '');     // the blur also blurs the grid lines under it: draw them again on top, sharp
    const keepVid = E.bgVid && E.bgVid.isConnected ? E.bgVid : null; if (keepVid) keepVid.remove();     // the video survives the redraw (keeps playing where it was)
    grid.innerHTML = bgHtml + shown.map((it) => {
      const st = `left:${(it.x - vx) * cell}px;top:${(it.y - vy) * cell}px;width:${it.w * cell}px;height:${it.h * cell}px;--rr:${roundPx(it.w * cell, it.h * cell, cell)}px;--fc:${it.color};--on:${contrastOn(it.color)}${it.trans ? ';--fo:' + (100 - it.trans) / 100 : ''}${lvars(it)}`;
      const sel = (edit && (fireSel === it.id || inMulti(it.id) || (it.kind === 'deck' && (fireSel || '').startsWith(it.id + SUBSEP))) ? ' sel' : '') + (it.hidden ? ' ghost' : '') + (it.enabled ? '' : ' disabled');
      const dis = it.enabled ? '' : '<i class="fdis">DISABLED</i>';
      if (it.kind === 'deck') return deckHtml(it, st, edit, sel);
      if (it.kind === 'text') return `<div class="fitem ftext${it.btn ? ' fpress' : ''}${it.btn && it.mode === 'toggle' && it.state ? ' on' : ''}${sel}" data-id="${it.id}" style="${st};${textStyle(it, cell)}"><div class="ftx">${esc(it.text) || (edit ? '<span class="fph">Text</span>' : '')}</div>${edit ? rzHtml(it) : ''}</div>`;
      if (it.kind === 'image') {
        const u = mediaUrl(it.media);
        return `<div class="fitem fimg${it.bg ? ' fbgel' : ''}${it.btn ? ' fpress' : ''}${sel}" data-id="${it.id}" style="${st}">${u ? `<img src="${esc(u)}" alt="" draggable="false" style="object-fit:${it.fit === 'stretch' ? 'fill' : it.fit};opacity:${it.opacity / 100}${xfOn(it) ? ';' + imgXf(it) : ''}"><i class="fblur" style="inset:0;${blurCss((it.blur || 0) * cell * gridN() / PX_CELL)}"></i>` : (edit ? '<span class="fph">No picture: choose one in Properties</span>' : '')}${edit ? rzHtml(it) : ''}</div>`;
      }
      if (it.kind === 'macro') {
        return `<div class="fitem fbtn fmacro${sel}${it.icon ? ' hasico' : ''}${lposCls(it)}" data-id="${it.id}" style="${st}">${icoHtml(it)}<span class="flabel">${esc(it.label)}</span>${it.showSub ? `<small class="fsub">${esc(macroSummary(it))}</small>` : ''}<i class="fmode">MACRO</i>${dis}${edit ? rzHtml(it) : ''}</div>`;
      }
      if (it.kind === 'button') {
        const tg = it.mode === 'toggle';
        return `<div class="fitem fbtn${sel}${tg ? ' toggle' : ''}${tg && it.state ? ' on' : ''}${it.icon ? ' hasico' : ''}${lposCls(it)}" data-id="${it.id}" data-mode="${it.mode}" style="${st}">${icoHtml(it)}<span class="flabel">${esc(it.label)}</span>${it.showSub ? `<small class="fsub">${esc(itemSummary(it))}</small>` : ''}${it.mode !== 'momentary' ? `<i class="fmode">${it.mode === 'toggle' ? (it.state ? 'ON' : 'OFF') : 'ON RELEASE'}</i>` : ''}${dis}${edit ? rzHtml(it) : ''}</div>`;
      }
      if (it.kind === 'monitor') return `<div class="fitem fmon dens-${it.density || 'cozy'}${sel}" data-id="${it.id}" style="${st};--mscale:${MON_SIZES[it.fsz][1]}">${monInnerHtml(it)}${edit ? rzHtml(it) : ''}</div>`;
      if (it.kind === 'tlinsp') return `<div class="fitem fmon ftli${sel}" data-id="${it.id}" style="${st};--mscale:${MON_SIZES[it.fsz][1]}">${WOTL.html(woModel(it), Date.now())}${edit ? rzHtml(it) : ''}</div>`;
      if (it.kind === 'icon') {
        const tg = it.mode === 'toggle', ic = it.icon && typeof SCIcons === 'object' && SCIcons.has(it.icon) ? SCIcons.svg(it.icon) : '';
        return `<div class="fitem ficonel fpress${tg ? ' toggle' : ''}${tg && it.state ? ' on' : ''}${sel}${lposCls(it)}" data-id="${it.id}" data-mode="${it.mode}" style="${st}"><i class="ficon" aria-hidden="true"${xfOn(it) ? ` style="--xf:${xfCss(it)}"` : ''}>${ic || (edit ? '<span class="fph">Icon</span>' : '')}</i>${it.label ? `<span class="flabel">${esc(it.label)}</span>` : ''}${dis}${edit ? rzHtml(it) : ''}</div>`;
      }
      if (it.kind === 'knob') {
        return `<div class="fitem fknob${it.wrap ? ' wrap' : ''}${sel}${it.icon ? ' hasico' : ''}${lposCls(it)}" data-id="${it.id}" style="${st}" title="${it.wrap ? 'Circular' : 'Min–max'} knob">
          ${knobSvg(it)}<div class="kfoot">${it.icon ? icoHtml(it, 'kico') : ''}<span class="flabel">${esc(it.label)}</span>${it.showValue ? `<span class="fval">${fmtSlider(it, it.value)}</span>` : ''}</div>${dis}${edit ? rzHtml(it) : ''}</div>`;
      }
      const pct = ((it.value - it.min) / ((it.max - it.min) || 1)) * 100;
      return `<div class="fitem fslider${isVert(it) ? ' vert' : ''}${it.bipolar ? ' bip' : ''}${sel}${it.icon ? ' hasico' : ''}${lposCls(it)}" data-id="${it.id}" style="${st}">
        <span class="flabel">${it.icon ? icoHtml(it) : ''}${esc(it.label)}</span>
        <div class="ftrack">${it.bipolar ? '<i class="fzero"></i>' : ''}<div class="ffill" style="${fillCss(it, pct)}"></div><div class="fthumb" style="${isVert(it) ? 'bottom' : 'left'}:${pct}%"></div></div>
        ${it.showValue ? `<span class="fval">${fmtSlider(it, it.value)}</span>` : ''}${dis}${edit ? rzHtml(it) : ''}</div>`;
    }).join('') + (frOn ? frameHtml(cell) : '') || bgHtml || (items.length ? (edit ? '<div class="fire-empty">This page is empty. Add elements with the <b>＋</b> buttons above, or move elements here from their Properties (Page).</div>' : '') : '<div class="fire-empty">Nothing here yet. Turn on <b>✎ Edit</b>, then add a <b>＋ Button</b>, a <b>＋ Macro</b>, a <b>＋ Fader</b>, a <b>＋ Knob</b>, a <b>＋ Monitor</b>, <b>＋ Text</b> or a <b>＋ Graphic</b>, or plug in a <b>Stream Deck</b>.</div>');
    if (edit) grid.insertAdjacentHTML('beforeend', `<i class="forg v" style="left:${ORGC(g) * cell}px"></i><i class="forg h" style="top:${ORGC(g) * cell}px"></i><span class="forg t" style="left:${ORGC(g) * cell + 4}px;top:${ORGC(g) * cell + 2}px">0,0</span>`);
    bgVideo(bgvm && pg.bg, bgvm, inFrame, scr, bgk);
    if (fireCentre && edit && scr && scr.clientWidth) { fireCentre = false; scr.scrollLeft = ORGC(g) * cell - scr.clientWidth / 2; scr.scrollTop = ORGC(g) * cell - scr.clientHeight / 2; }
    else if (!edit) { fireCentre = true; if (scr) { scr.scrollLeft = 0; scr.scrollTop = 0; } }
    renderFireList();
    renderFireInsp();
    renderFirePages();
    updatePlaying();
    if (window.SCTicker) SCTicker.scan(grid);
    monKick();
  }

  // ---- screen frame: the outline of the screen the Surface is made for (16:9, 16:10, 3:2, 4:3 or a custom rectangle)
  const frameTag = (f) => `${f.ratio === 'custom' ? 'Custom' : f.ratio} · ${fmtCells(f.w)} × ${fmtCells(f.h)} cells`;
  function frameHtml(cell) {
    const f = S.fire.frame;
    return `<div class="fframe${f.ratio === 'custom' ? ' custom' : ''}" style="left:${f.x * cell}px;top:${f.y * cell}px;width:${f.w * cell}px;height:${f.h * cell}px">
      ${S.fire.nav && S.fire.pages.length > 1 ? '<i class="ffr-bar" title="Room kept for the page bar. In Show mode and on the remote the page bar sits here, inside the screen frame"><span>Page bar</span></i>' : ''}<span class="ffr-tag" title="The frame always sits on 0,0 (the centre). Drag its corner to resize it.">${esc(frameTag(f))}</span><i class="ffr-rz" title="${f.ratio === 'custom' ? 'Drag to resize' : 'Drag to resize (keeps ' + f.ratio + ')'}"></i></div>`;
  }
  function frameDrag(e, resize) {
    e.preventDefault();
    const f = S.fire.frame, cell = fireCell(), x0 = e.clientX, y0 = e.clientY, o = Object.assign({}, f), r = FRAME_RATIOS[f.ratio];
    const box = $('#fireGrid .fframe'), tag = box && $('.ffr-tag', box), snap = (v) => Math.round(v * 2) / 2;
    if (!box) return;
    box.classList.add('drag');
    const mv = (ev) => {
      const dx = (ev.clientX - x0) / cell, dy = (ev.clientY - y0) / cell;
      const g = gridN();
      if (!resize) return;                 // the frame is anchored to 0,0: it only resizes (around the centre, so the corner follows the pointer)
      if (r) { const d = Math.abs(dx) >= Math.abs(dy * r) ? dx : dy * r; f.w = clamp(snap(o.w + 2 * d), 2, 80 * g); f.h = f.w / r; }
      else { f.w = clamp(snap(o.w + 2 * dx), 1, 80 * g); f.h = clamp(snap(o.h + 2 * dy), 1, 80 * g); }
      frameCentre(f, g);
      Object.assign(box.style, { left: f.x * cell + 'px', top: f.y * cell + 'px', width: f.w * cell + 'px', height: f.h * cell + 'px' });
      if (tag) tag.textContent = frameTag(f);
    };
    const up = () => { window.removeEventListener('pointermove', mv); box.classList.remove('drag'); renderFire(); scheduleSave(); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up, { once: true });
  }
  function setFrameRatio(ratio) {
    const f = S.fire.frame;
    if (!FRAME_NAMES[ratio]) return;
    const on = f.ratio === 'off' && ratio !== 'off';
    if (on) {      // turning it on: the same size as another page's frame, else as big as fits in the Surface area at 100 % zoom (not the zoom of the moment)
      const like = S.fire.pages.map((p) => p.frame).find((q) => q && q !== f && q.ratio === ratio) || S.fire.pages.map((p) => p.frame).find((q) => q && q !== f && frameOn(q));
      const r = FRAME_RATIOS[ratio] || (like ? like.w / like.h : 16 / 9);
      if (like) { f.w = like.w; f.h = like.h; } else {
        const sc = $('#fireScroll'), cell = fireCell() / (S.ui.fireEdit ? fireZoom : 1);
        const vw = sc ? sc.clientWidth / cell - 0.5 : 16, vh = sc ? sc.clientHeight / cell - 0.5 : 9;
        f.w = Math.max(2, Math.floor(Math.min(vw, vh * r) * 2) / 2); f.h = f.w / r;
      }
    }
    f.ratio = ratio;
    if (FRAME_RATIOS[ratio]) f.h = f.w / FRAME_RATIOS[ratio];
    frameCentre(f);
    // the first frame goes on every page that has none yet, the same on all; each page can be changed on its own after that
    if (on) for (const p of S.fire.pages) if (!frameOn(p.frame)) p.frame = Object.assign({}, f);
    renderFire(); scheduleSave();
    setStatus(ratio === 'off' ? 'Screen frame off' : `Screen frame ${FRAME_NAMES[ratio]}: it sits on 0,0 (the centre), drag its corner to resize it`);
  }

  // Changing the density keeps every element, Stream Deck and the frame the same size on screen
  function setGrid(n) {
    n = Number(n);
    const old = gridN();
    if (!GRID_NAMES[n] || n === old) return;
    const k = n / old, F = S.fire;
    for (const it of F.items) {
      it.x = Math.round(it.x * k); it.y = Math.round(it.y * k);
      if (it.kind === 'deck') continue;
      it.w = Math.max(1, Math.round(it.w * k)); it.h = Math.max(1, Math.round(it.h * k));
    }
    F.grid = n;
    for (const it of F.items) if (it.kind === 'deck') Object.assign(it, deckSize(deckLayout(it.model), it.scale));
    for (const pg of F.pages) if (pg.frame) for (const key of ['x', 'y', 'w', 'h']) pg.frame[key] *= k;
    renderFire(); scheduleSave();
    setStatus(`Grid: ${GRID_NAMES[n]}${n > 1 ? ` (each cell split ${n} × ${n})` : ''}`);
  }

  // ---- pages: tabs at the bottom of the Surface (always while editing; in Show mode only if "Page bar in Show mode" is on)
  function renderFirePages() {
    const bar = $('#firePages');
    if (!bar) return;
    const edit = S.ui.fireEdit, P = S.fire.pages, cur = curPage();
    const show = edit || (S.fire.nav && P.length > 1);
    bar.classList.toggle('hidden', !show);
    bar.classList.toggle('navoff', edit && !S.fire.nav);
    if (!show) return;
    const n = (id) => S.fire.items.filter((i) => i.page === id).length;
    const tabs = P.map((p) => `<button class="fpg${p.id === cur ? ' on' : ''}" data-pg="${esc(p.id)}" role="tab" aria-selected="${p.id === cur}"${edit ? ' title="Double-click to rename · drag to change the page order" draggable="true"' : ''}>${esc(p.name)}${edit ? `<small>${n(p.id)}</small>` : ''}</button>`).join('');
    const arrows = (side) => (P.length > 1 ? `<button class="fpg-arrow" data-pa="${side}" title="${side === 'prev' ? 'Previous page (Page Up)' : 'Next page (Page Down)'}">${side === 'prev' ? '‹' : '›'}</button>` : '');
    const ix = P.findIndex((p) => p.id === cur), fr = S.fire.frame.ratio;
    bar.innerHTML = `${arrows('prev')}<div class="fpg-tabs" role="tablist" aria-label="Surface pages">${tabs}${edit ? '<button class="fpg-add" data-pa="add" title="Add a page">＋ Page</button>' : ''}</div>${arrows('next')}` + (edit ? `
      <span class="spacer"></span>
      <div class="fpg-tools">
        <span class="fzoom" title="Zoom the edit view (Ctrl + mouse wheel, Ctrl + / −, numpad + / −). Middle mouse button drags the view. Does not change the real size of anything."><button class="ibtn" data-pz="out" title="Zoom out">−</button><button class="ibtn fzv" data-pz="reset" data-pzv title="Back to 100%">${Math.round(fireZoom * 100)}%</button><button class="ibtn" data-pz="in" title="Zoom in">+</button><button class="ibtn" data-pz="frame" title="Zoom to this page's frame (Ctrl+0)">Fit frame</button><button class="ibtn" data-pz="fit" title="Zoom to show every element on this page (Shift+Z)">Show all</button></span>
        <button class="ibtn" data-pa="left" title="Move this page left"${ix > 0 ? '' : ' disabled'}>◀</button><button class="ibtn" data-pa="right" title="Move this page right"${ix < P.length - 1 ? '' : ' disabled'}>▶</button>
        <button class="btn small" data-pa="bg" title="Background picture for this page">Background…</button>
        <button class="btn small" data-pa="rename">Rename</button><button class="btn small" data-pa="dup" title="Copy this page with all its elements"${P.length < 50 ? '' : ' disabled'}>Duplicate page</button><button class="btn small" data-pa="del"${P.length > 1 ? '' : ' disabled title="The Surface needs at least one page"'}>Delete page</button>
        <label class="fpg-frame" title="How finely elements snap when you move and resize them">Grid <select data-pa="grid">${Object.keys(GRID_NAMES).map((k) => `<option value="${k}"${Number(k) === gridN() ? ' selected' : ''}>${GRID_NAMES[k]}</option>`).join('')}</select></label>
        <label class="fpg-frame" title="Outline of the screen this Surface is made for">Frame <select data-pa="frame">${Object.keys(FRAME_NAMES).map((k) => `<option value="${k}"${k === fr ? ' selected' : ''}>${FRAME_NAMES[k]}</option>`).join('')}</select></label>
        <label class="check" title="Show this page bar in Show mode and on the remote. Off: switch pages with buttons (Go to a Surface page) or Page Up / Page Down."><input type="checkbox" data-pa="nav"${S.fire.nav ? ' checked' : ''}> Page bar in Show mode</label>
        <label class="check" title="Show the timecode, its state and status text at the top of the Show window and the iPad / web remote"><input type="checkbox" data-pa="tcbar"${S.fire.tcbar !== false ? ' checked' : ''}> Timecode in Show window and remote</label>
        <label class="check" title="Show the Lock button when the Show window, the iPad home-screen app or a browser is full screen. Off: no Lock button there (a locked screen still unlocks with the slider)"><input type="checkbox" data-pa="lockfs"${S.fire.lockfs !== false ? ' checked' : ''}> Lock button in full screen</label>
        ${(() => { const t = SCPageTrans.clean(S.fire.ptrans); return `<span class="fpg-trans"><label class="fpg-frame" title="How the Surface changes page in Show mode, in the Show window and on the iPad / web remote">Transition <select data-pa="ptype">${Object.keys(SCPageTrans.TYPES).map((k) => `<option value="${k}"${k === t.type ? ' selected' : ''}>${SCPageTrans.TYPES[k]}</option>`).join('')}</select></label>${t.type !== 'none' ? `<label class="fpg-frame" title="How long the change takes, in milliseconds">Time <input type="number" min="100" max="3000" step="50" data-pa="pms" value="${t.ms}"> ms</label>` : ''}${t.type === 'wipe' ? `<label class="fpg-frame" title="Direction the wipe travels: 0° = left to right, 90° = top to bottom, 180° = right to left, 270° = bottom to top">Angle <input type="number" min="0" max="359" step="15" data-pa="pangle" value="${t.angle}">°</label><label class="fpg-frame" title="Soft edge of the wipe: 0 = hard line, 100 = very soft (as wide as the screen)">Feather <input type="number" min="0" max="100" step="5" data-pa="pfeather" value="${t.feather}"> %</label>` : ''}</span>`; })()}
      </div>` : '');
  }
  async function firePageAct(a) {
    const P = S.fire.pages, cur = curPage(), ix = P.findIndex((p) => p.id === cur), page = P[ix];
    if (a === 'prev' || a === 'next') { stepPage(a === 'next' ? 1 : -1); return; }
    if (a === 'bg') { fireSel = null; renderFire(); const b = $('#fireInsp [data-pgbg]'); if (b) b.focus(); return; }
    if (a === 'add') {
      if (P.length >= 50) { setStatus('50 pages is the most a Surface can have', 'warn'); return; }
      let k = P.length + 1; while (P.some((p) => p.name === `Page ${k}`)) k++;
      const np = { id: mkid(), name: `Page ${k}`, frame: Object.assign({}, S.fire.frame) };     // a new page starts with this page's screen frame
      P.splice(ix + 1, 0, np); scheduleSave(); goPage(np.id); renderFire();
      return;
    }
    if (a === 'dup') {                                           // a copy of this page with everything on it, right after it
      if (P.length >= 50) { setStatus('50 pages is the most a Surface can have', 'warn'); return; }
      let name = `${page.name} copy`, k = 2; while (P.some((p) => p.name === name)) name = `${page.name} copy ${k++}`;
      const np = Object.assign(JSON.parse(JSON.stringify(page)), { id: mkid(), name: name.slice(0, 40) });
      const fmap = {}, imap = {}, now = Date.now();
      const nf = (S.fire.folders || []).filter((f) => f.page === cur).map((f) => { const c = Object.assign(JSON.parse(JSON.stringify(f)), { id: mkid(), page: np.id }); fmap[f.id] = c.id; return c; });
      const copies = S.fire.items.filter((i) => i.page === cur).map((i, n) => {
        const c = JSON.parse(JSON.stringify(i)); c.id = mkid(); c.page = np.id; c.added = now + n; imap[i.id] = c.id;
        if (c.folder) c.folder = fmap[c.folder] || '';
        if (c.kind === 'deck') c.serial = '';                       // a physical Stream Deck belongs to one element only
        return c;
      });
      for (let n = 0; n < copies.length; n++) {                     // anything that points at an element of this page (macro targets, show / hide steps) now points at its copy
        let s = JSON.stringify(copies[n]); for (const [o, nw] of Object.entries(imap)) s = s.split(`"${o}"`).join(`"${nw}"`);
        const own = copies[n].id; copies[n] = JSON.parse(s); copies[n].id = own;
      }
      P.splice(ix + 1, 0, np); S.fire.items.push(...copies); S.fire.folders = (S.fire.folders || []).concat(nf);
      scheduleSave(); goPage(np.id); renderFire();
      setStatus(`Page “${page.name}” duplicated with ${copies.length} element${copies.length === 1 ? '' : 's'}`);
      return;
    }
    if (a === 'left' || a === 'right') {
      const j = ix + (a === 'left' ? -1 : 1);
      if (j < 0 || j >= P.length) return;
      [P[ix], P[j]] = [P[j], P[ix]]; renderFire(); scheduleSave(); return;
    }
    if (a === 'rename') {
      const name = await askText('Rename page', page.name);
      if (name && name.trim()) { page.name = name.trim().slice(0, 40); renderFire(); scheduleSave(); }
      return;
    }
    if (a === 'del') {
      if (P.length < 2) return;
      const on = S.fire.items.filter((i) => i.page === cur), other = P[ix > 0 ? ix - 1 : 1];
      let how = 'del';
      if (on.length) {
        how = await askChoice(`Delete “${page.name}”`, `This page has ${on.length} element${on.length === 1 ? '' : 's'}. Move ${on.length === 1 ? 'it' : 'them'} to “${other.name}”, or delete ${on.length === 1 ? 'it' : 'them'} with the page?`,
          [{ label: `Move to ${other.name}`, value: 'move', primary: true }, { label: 'Delete with the page', value: 'del' }, { label: 'Cancel', value: 'cancel' }]);
        if (how !== 'move' && how !== 'del') return;
      }
      if (how === 'move') on.forEach((i) => { i.page = other.id; i.folder = ''; });
      else {
        const gone = new Set(on.map((i) => i.id));
        S.fire.items = S.fire.items.filter((i) => !gone.has(i.id));
        for (const m of S.fire.items) if (m.kind === 'macro') m.targets = m.targets.filter((t) => !gone.has(t.id));
      }
      P.splice(ix, 1); S.fire.folders = (S.fire.folders || []).filter((f) => f.page !== cur); gcMedia(); fireSel = null; scheduleSave(); goPage(other.id); renderFire();
      setStatus(`Page “${page.name}” deleted`);
    }
  }

  function addFireItem(kind, mediaId) {
    if (kind === 'image' && !mediaId) { pickImage((id) => addFireItem('image', id)); return; }   // a Graphic starts by choosing its picture
    const items = S.fire.items, mine = items.filter(onPage);
    // first free spot on this page, scanning left-to-right, top-to-bottom
    const g = gridN(), m = kind === 'image' ? S.fire.media[mediaId] : null;
    const D = cleanDefaults(S.defaults), isB = kind === 'button' || kind === 'macro';
    const SZK = { slider: ['fw', 'fh'], knob: ['kw', 'kh'], icon: ['iw', 'ih'], text: ['tw', 'th'] }[kind];
    const w = SZK ? D[SZK[0]] * g : isB ? D.bw * g : (kind === 'tlinsp' ? 10 : kind === 'slider' || kind === 'monitor' ? 5 : kind === 'text' ? 4 : kind === 'image' ? 3 : 2) * g;
    const h = SZK ? D[SZK[1]] * g : isB ? D.bh * g : kind === 'image' && m ? clamp(Math.round(w * m.h / m.w), 1, 80 * g) : (kind === 'slider' || kind === 'text' ? 1 : kind === 'monitor' || kind === 'tlinsp' ? 3 : 2) * g;
    const hit = (x, y) => mine.some((i) => x < i.x + i.w && x + w > i.x && y < i.y + i.h && y + h > i.y);
    const O = ORGC(g);                    // new elements start around 0,0 (the middle of the board)
    let px = O - 8 * g, py = O - 6 * g;
    outer: for (let y = O - 6 * g; y < O + 34 * g; y += g) for (let x = O - 8 * g; x <= O + 8 * g - w; x += g) if (!hit(x, y)) { px = x; py = y; break outer; }
    const n = items.filter((i) => i.kind === kind).length + 1;
    const it = kind === 'icon'
      ? { id: mkid(), kind, label: '', color: '#e8e8ee', x: px, y: py, w, h, icon: typeof SCIcons === 'object' && SCIcons.list.length ? SCIcons.list[0].k : '', actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false }
      : kind === 'text'
      ? { id: mkid(), kind, label: '', text: 'Text', color: HEX.test(cssv('--text', '')) ? cssv('--text', '').toLowerCase() : '#ffffff', x: px, y: py, w, h, size: 28, align: 'center', valign: 'middle', bold: false, italic: false, font: '' }
      : kind === 'image'
      ? { id: mkid(), kind, label: (m && m.name.replace(/\.[^.]+$/, '')) || `Graphic ${n}`, color: '#8a8a96', x: px, y: py, w, h, media: mediaId, fit: 'contain', opacity: 100 }
      : kind === 'macro'
      ? { id: mkid(), kind, label: `Macro ${n}`, color: '#a874ff', x: px, y: py, w, h, targets: [], run: 'seq', gap: 0, ...bdef(D) }
      : kind === 'tlinsp'
      ? { id: mkid(), kind, label: n > 1 ? `Timeline inspector ${n}` : 'Timeline inspector', color: '#e0503c', x: px, y: py, w, h, woDir: '', tl: '', fsz: 'M' }
      : kind === 'monitor'
      ? { id: mkid(), kind, label: n > 1 ? `Monitor ${n}` : 'Monitor', color: '#8a8a96', x: px, y: py, w, h, all: true, devs: [], every: 5, density: 'cozy', detail: true, fsz: 'M', mode: 'dev', woDir: '', woAll: true, woTls: [], woSort: 'wo' }
      : kind === 'button'
      ? { id: mkid(), kind, label: `Button ${n}`, color: FIRE_COLORS[(n - 1) % FIRE_COLORS.length], x: px, y: py, w, h, actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false, ...bdef(D) }
      : { id: mkid(), kind, label: `${kind === 'knob' ? 'Knob' : 'Fader'} ${n}`, color: kind === 'knob' ? '#3fc380' : FIRE_COLORS[(n + 1) % FIRE_COLORS.length], x: px, y: py, w, h, host: '127.0.0.1', port: 8000, address: `/${kind === 'knob' ? 'knob' : 'fader'}/${n}`, min: 0, max: 1, def: 0, value: 0, type: 'f', orient: 'auto', onRelease: false, showValue: true,
        target: 'osc', woKey: '', woFade: 0, resAct: 'layopacity', resLayer: 1, resClip: 1, resGroup: 1, hiveAct: 'intensity', hiveLayer: 1, hiveDev: '*', vmixAct: 'mastervol', vmixInput: '', milAct: 'opacity', milLayer: '', stwAct: 'volume', stwDisplay: '1', ...(kind === 'knob' ? { wrap: false, centerBtn: true } : {}) };
    Object.assign(it, { hidden: false, enabled: true, page: curPage(), added: Date.now() });   // every new element starts visible and enabled, on this page ('added' = for Sort ▸ Time added)
    if (['button', 'macro', 'slider', 'knob', 'icon'].includes(kind)) it.trans = D.trans;           // solid until the Transparency slider is moved (or the Defaults say otherwise)
    if (D.col && ['button', 'macro', 'slider', 'knob', 'icon'].includes(kind)) it.color = D.col;
    if (kind === 'button') it.mode = D.bmode;
    if (kind === 'slider' || kind === 'knob') it.showValue = D.sv;
    if (kind === 'slider' || kind === 'knob' || kind === 'icon') Object.assign(it, odef(D));
    if (kind === 'text') Object.assign(it, { size: D.tsz, bold: D.tbold, align: D.talign });
    items.push(it);
    fireSel = it.id;
    if (!S.ui.fireEdit) S.ui.fireEdit = true;
    renderFire(); scheduleSave();
  }
  function deleteFireItem(id) {
    const it = fireItem(id);
    if (it && it.sub) {                     // a Stream Deck key / knob: clear it, the deck stays
      const deck = deckOf(it), n = subIndex(it);
      if (deck) { if (it.sub === 'key') dkeys(deck)[n] = blankKey(deck.id, n); else ddials(deck)[n] = blankDial(deck.id, n); }
      renderFire(); scheduleSave(); return;
    }
    S.fire.items = S.fire.items.filter((i) => i.id !== id);
    for (const m of S.fire.items) if (m.kind === 'macro') m.targets = m.targets.filter((t) => t.id !== id && !String(t.id).startsWith(id + SUBSEP));   // drop it from any macro
    gcMedia();
    if (fireSel === id || (fireSel || '').startsWith(id + SUBSEP)) fireSel = null;
    renderFire(); scheduleSave();
  }

  // ---- edit mode: list of every element, with show / hide (eye) and enable / disable
  // The Elements list is the layer stack of the page: top of the list is drawn in front, bottom is at the back.
  // A folder is one block in that stack (its elements stay together).
  function layerEntries() {
    const arr = S.fire.items.filter(onPage), folders = (S.fire.folders || []).filter((f) => f.page === curPage());
    const top = [], seen = new Set();
    for (let i = arr.length - 1; i >= 0; i--) {
      const it = arr[i], f = folders.find((x) => x.id === it.folder);
      if (!f) top.push({ it });
      else if (!seen.has(f.id)) { seen.add(f.id); top.push({ f, mem: arr.filter((x) => x.folder === f.id).reverse() }); }
    }
    return folders.filter((f) => !seen.has(f.id)).map((f) => ({ f, mem: [] })).concat(top);   // empty folders sit at the top
  }
  function commitLayers(top) {                       // write the list order back as the drawing order
    const seq = top.slice().reverse().flatMap((e) => (e.f ? e.mem.slice().reverse() : [e.it]));
    const idx = []; S.fire.items.forEach((it, k) => { if (onPage(it)) idx.push(k); });
    if (seq.length !== idx.length) return;
    idx.forEach((k, n) => { S.fire.items[k] = seq[n]; });
  }
  // ---- Surface Edit zoom + pan: Ctrl + wheel / Ctrl + - / numpad + - / buttons zoom around the pointer; middle mouse drag pans
  function fireZoomTo(z, mx, my) {
    const scr = $('#fireScroll'); if (!scr) return;
    z = clamp(Math.round(z * 100) / 100, FZ_MIN, FZ_MAX);
    if (z === fireZoom) return;
    const r = scr.getBoundingClientRect(), ax = (mx == null ? r.left + r.width / 2 : mx) - r.left, ay = (my == null ? r.top + r.height / 2 : my) - r.top;
    const oc = fireCell(), cx = (scr.scrollLeft + ax) / oc, cy = (scr.scrollTop + ay) / oc;     // the point under the pointer, in cells
    fireZoom = z; renderFire();
    const nc = fireCell(); scr.scrollLeft = cx * nc - ax; scr.scrollTop = cy * nc - ay;
    paintFireZoom();
  }
  function fireFit() {
    const scr = $('#fireScroll'); if (!scr) return;
    const g = gridN(), O = ORGC(g), mine = S.fire.items.filter(onPage), fr = S.fire.frame, frOn = fr.ratio !== 'off';
    const xs = mine.flatMap((i) => [i.x, i.x + i.w]).concat(frOn ? [fr.x, fr.x + fr.w] : []), ys = mine.flatMap((i) => [i.y, i.y + i.h]).concat(frOn ? [fr.y, fr.y + fr.h] : []);
    const x1 = xs.length ? Math.min(...xs) - g : O - 8 * g, x2 = xs.length ? Math.max(...xs) + g : O + 8 * g, y1 = ys.length ? Math.min(...ys) - g : O - 4 * g, y2 = ys.length ? Math.max(...ys) + g : O + 4 * g;
    const base = fireCell() / fireZoom;
    fireZoomTo(Math.min((scr.clientWidth - 12) / ((x2 - x1) * base), (scr.clientHeight - 12) / ((y2 - y1) * base)));
    const cell = fireCell();
    scr.scrollLeft = x1 * cell - ((scr.clientWidth - (x2 - x1) * cell) / 2); scr.scrollTop = y1 * cell - ((scr.clientHeight - (y2 - y1) * cell) / 2);
  }
  function fireFitFrame() {              // zoom so the page's frame fills the window (no frame: same as Show all)
    const scr = $('#fireScroll'), fr = S.fire.frame; if (!scr) return;
    if (!fr || fr.ratio === 'off') { fireFit(); return; }
    const g = gridN(), pad = g / 2, x1 = fr.x - pad, x2 = fr.x + fr.w + pad, y1 = fr.y - pad, y2 = fr.y + fr.h + pad;
    const base = fireCell() / fireZoom;
    fireZoomTo(Math.min((scr.clientWidth - 12) / ((x2 - x1) * base), (scr.clientHeight - 12) / ((y2 - y1) * base)));
    const cell = fireCell();
    scr.scrollLeft = x1 * cell - ((scr.clientWidth - (x2 - x1) * cell) / 2); scr.scrollTop = y1 * cell - ((scr.clientHeight - (y2 - y1) * cell) / 2);
  }
  function paintFireZoom() { $$('[data-pzv]').forEach((n) => { n.textContent = Math.round(fireZoom * 100) + '%'; }); }
  function bindFireZoom() {
    const scr = $('#fireScroll'); if (!scr) return;
    scr.addEventListener('wheel', (e) => {
      if (!S.ui.fireEdit || !e.deltaY) return;      // Edit: the plain wheel zooms (Windows and Mac); Ctrl / Cmd + wheel and a trackpad pinch land here too
      e.preventDefault();
      fireZoomTo(fireZoom * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0009), e.clientX, e.clientY);      // a mouse notch is about 10 %, a trackpad swipe is smooth
    }, { passive: false });
    scr.addEventListener('mousedown', (e) => { if (e.button === 1 && S.ui.fireEdit) e.preventDefault(); }, true);       // no auto-scroll cursor
    scr.addEventListener('pointerdown', (e) => {
      if (e.button !== 1 || !S.ui.fireEdit) return;
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX, y0 = e.clientY, sl = scr.scrollLeft, st = scr.scrollTop;
      scr.classList.add('panning');
      const mv = (ev) => { scr.scrollLeft = sl - (ev.clientX - x0); scr.scrollTop = st - (ev.clientY - y0); };
      const up = () => { scr.classList.remove('panning'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    }, true);
  }
  // ---- Elements list ▸ Sort and Filter: VIEW ONLY. They change what the list shows and in which order; folders, the real layer order
  // and what is drawn on the Surface are never touched (dragging in the list still re-stacks the layers, so it is off while a view is active).
  const LV = { sort: '', text: '', kinds: new Set() };
  const SORT_NAMES = { az: 'A → Z', za: 'Z → A', old: 'oldest first', new: 'newest first', type: 'by type' };
  const SORT_KINDS = ['button', 'macro', 'icon', 'text', 'image', 'slider', 'knob', 'monitor', 'tlinsp', 'deck'];
  const listFiltered = () => !!LV.text.trim() || LV.kinds.size > 0;
  const listViewActive = () => !!LV.sort || listFiltered();
  function listView(entries) {                         // the entries as the list should show them: filtered, then sorted
    const q = LV.text.trim().toLowerCase();
    const ok = (it) => (!LV.kinds.size || LV.kinds.has(it.kind)) && (!q || itemName(it).toLowerCase().includes(q) || KIND_NAME[it.kind].toLowerCase().includes(q));
    let out = entries.map((e) => (e.f ? { f: e.f, mem: e.mem.filter(ok) } : { it: e.it }))
      .filter((e) => (e.f ? (listFiltered() ? e.mem.length > 0 : true) : (!listFiltered() || ok(e.it))));
    if (!LV.sort) return out;
    const nm = (e) => String(e.f ? e.f.name : itemName(e.it)).toLowerCase();
    const cmpName = (a, b) => nm(a).localeCompare(nm(b), undefined, { numeric: true, sensitivity: 'base' });
    const mem = (e) => (e.f ? e.mem : [e.it]);
    const when = (e) => { const t = mem(e).map((i) => i.added || 0).filter((x) => x > 0); return t.length ? Math.min(...t) : 0; };
    const kind = (it) => { const k = SORT_KINDS.indexOf(it.kind); return k < 0 ? 99 : k; };
    const cmp = {
      az: cmpName, za: (a, b) => cmpName(b, a),
      old: (a, b) => (when(a) && when(b) ? when(a) - when(b) : 0), new: (a, b) => (when(a) && when(b) ? when(b) - when(a) : 0),
      type: (a, b) => (a.f ? -1 : 0) - (b.f ? -1 : 0) || (a.f ? 0 : kind(a.it) - kind(b.it)) || cmpName(a, b)
    }[LV.sort];
    const stable = (arr, c) => arr.map((v, i) => [v, i]).sort((x, y) => c(x[0], y[0]) || x[1] - y[1]).map((p) => p[0]);
    out = stable(out, cmp);
    for (const e of out) if (e.f) e.mem = stable(e.mem.map((it) => ({ it })), cmp).map((w) => w.it);
    return out;
  }
  function paintListBar() {
    const sb = $('#fireSort'), fb = $('#fireFilter'); if (!sb || !fb) return;
    sb.classList.toggle('on', !!LV.sort); sb.textContent = LV.sort ? `Sort: ${SORT_NAMES[LV.sort]} ▾` : 'Sort ▾';
    const n = (LV.text.trim() ? 1 : 0) + LV.kinds.size;
    fb.classList.toggle('on', listFiltered()); fb.textContent = listFiltered() ? `Filter (${n}) ▾` : 'Filter ▾';
    const bar = $('#fireListView'); if (!bar) return;
    bar.classList.toggle('hidden', !listViewActive());
    if (listViewActive()) {
      const all = S.fire.items.filter(onPage).length, shown = listView(layerEntries()).reduce((s, e) => s + (e.f ? e.mem.length : 1), 0);
      bar.querySelector('span').textContent = `${listFiltered() ? `Showing ${shown} of ${all}` : 'Sorted view'}${LV.sort ? ` · sorted ${SORT_NAMES[LV.sort]}` : ''} · view only, layers unchanged`;
    }
  }
  function setListView(patch) { Object.assign(LV, patch); renderFireList(); }
  function sortMenu(btn) {
    const r = btn.getBoundingClientRect(), pick = (k) => () => setListView({ sort: k });
    ctxMenu(r.left, r.bottom + 2, [
      { label: 'Only changes the list view, not the layers', off: true }, '-',
      { label: `${LV.sort === '' ? '✓ ' : ''}Layer order (no sorting)`, fn: pick('') },
      { label: `${LV.sort === 'az' ? '✓ ' : ''}Alphabetical  A → Z`, fn: pick('az') }, { label: `${LV.sort === 'za' ? '✓ ' : ''}Alphabetical inverted  Z → A`, fn: pick('za') },
      { label: `${LV.sort === 'old' ? '✓ ' : ''}Time added: oldest first`, fn: pick('old') }, { label: `${LV.sort === 'new' ? '✓ ' : ''}Time added: newest first`, fn: pick('new') },
      { label: `${LV.sort === 'type' ? '✓ ' : ''}Element type`, fn: pick('type') }]);
  }
  function filterPop(btn) {
    document.querySelectorAll('.ctxmenu').forEach((n) => n.remove());
    const m = document.createElement('div'); m.className = 'menu ctxmenu filterpop';
    const kinds = SORT_KINDS.filter((k) => S.fire.items.some((i) => i.kind === k && onPage(i)) || LV.kinds.has(k));
    m.innerHTML = `<input type="text" class="flt-text" placeholder="Filter by name…" value="${esc(LV.text)}" spellcheck="false">
      <div class="flt-kinds">${(kinds.length ? kinds : SORT_KINDS).map((k) => `<label class="check"><input type="checkbox" data-fk="${k}"${LV.kinds.has(k) ? ' checked' : ''}> ${esc(KIND_NAME[k])}</label>`).join('')}</div>
      <p class="hint">Only changes what the list shows. Folders, layers and the Surface stay as they are.</p>
      <div class="acts"><button class="btn small" data-fclear>Clear filter</button></div>`;
    document.body.appendChild(m);
    const r = btn.getBoundingClientRect(), b = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(r.left, innerWidth - b.width - 4)) + 'px'; m.style.top = Math.min(r.bottom + 2, innerHeight - b.height - 4) + 'px';
    const close = () => { m.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc2, true); };
    const away = (ev) => { if (!m.contains(ev.target) && ev.target !== btn) close(); };
    const esc2 = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    m.addEventListener('input', (ev) => { if (ev.target.classList.contains('flt-text')) setListView({ text: ev.target.value }); });
    m.addEventListener('change', (ev) => { const k = ev.target.dataset.fk; if (!k) return; const s = new Set(LV.kinds); if (ev.target.checked) s.add(k); else s.delete(k); setListView({ kinds: s }); });
    m.addEventListener('click', (ev) => { if (ev.target.closest('[data-fclear]')) { setListView({ text: '', kinds: new Set() }); m.querySelector('.flt-text').value = ''; m.querySelectorAll('[data-fk]').forEach((c) => { c.checked = false; }); } });
    setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc2, true); m.querySelector('.flt-text').focus(); }, 0);
  }
  function renderFireList() {
    const el = $('#fireList');
    $('#fireListDock').classList.toggle('hidden', !S.ui.fireEdit);
    if (!el || !S.ui.fireEdit) return;
    const items = S.fire.items.filter(onPage);
    $('#fireListCount').textContent = (S.fire.pages.length > 1 ? pageName(curPage()) + (items.length ? ' · ' : '') : '') + (items.length ? `${items.length}` : '');
    const folders = (S.fire.folders || []).filter((f) => f.page === curPage());
    const inF = (it) => folders.some((f) => f.id === it.folder);
    const dg = listViewActive() ? 'false' : 'true';        // dragging re-stacks the layers: off while the list is filtered or sorted
    const row = (it) => `
      <div class="frow${fireSel === it.id || inMulti(it.id) ? ' sel' : ''}${it.hidden ? ' hid' : ''}${it.enabled ? '' : ' off'}${inF(it) ? ' infold' : ''}" data-id="${it.id}" draggable="${dg}">
        <button class="ibtn eye${it.hidden ? '' : ' on'}" data-fl="eye" title="${it.hidden ? 'Hidden — click to show' : 'Visible — click to hide'}" aria-pressed="${!it.hidden}">${it.hidden ? EYE_OFF : EYE}</button>
        <button class="ibtn lk${it.locked ? ' on' : ''}" data-fl="lock" title="${it.locked ? 'Locked — click to unlock' : 'Unlocked — click to lock (cannot be dragged by accident)'}" aria-pressed="${!!it.locked}">${it.locked ? LOCK_SVG : UNLOCK_SVG}</button>
        <label class="check" title="${it.enabled ? 'Enabled — untick to disable' : 'Disabled — tick to enable'}"><input type="checkbox" data-fl="en"${it.enabled ? ' checked' : ''} aria-label="Enabled"></label>
        <i class="fdot" style="background:${it.color}"></i>
        <span class="fname${it.label || it.kind === 'text' ? '' : ' noname'}" title="${it.label || it.kind === 'text' ? '' : 'No label: nothing is written on this element'}">${esc(itemName(it))}</span>
        <span class="fend"><small class="fkind">${KIND_NAME[it.kind]}</small></span>
      </div>`;
    const folderRow = (f, shownMem) => {
      const mem = shownMem || items.filter((i) => i.folder === f.id).reverse(), allHid = mem.length > 0 && mem.every((i) => i.hidden);
      return `<div class="ffold${f.open ? ' open' : ''}" data-fid="${f.id}" draggable="${dg}">
        <button class="ibtn chev" data-fl="fopen" title="${f.open ? 'Collapse' : 'Expand'}" aria-expanded="${f.open}">▸</button>
        <button class="ibtn eye${allHid ? '' : ' on'}" data-fl="feye" title="${allHid ? 'Everything in this folder is hidden — click to show it' : 'Hide everything in this folder'}">${allHid ? EYE_OFF : EYE}</button>
        <span class="fname" title="Double-click to rename">${esc(f.name)}</span><small class="fkind">${mem.length}</small>
        <button class="ibtn" data-fl="fren" title="Rename this folder">✎</button>
        <button class="ibtn" data-fl="fdel" title="Delete this folder (its elements stay, outside any folder)">✕</button>
      </div>${f.open ? mem.map(row).join('') : ''}`;
    };
    const shownEntries = listView(layerEntries());
    el.innerHTML = items.length || folders.length ? (shownEntries.length ? shownEntries.map((e) => (e.f ? folderRow(e.f, e.mem) : row(e.it))).join('') : '<div class="muted pad">Nothing matches the filter.</div>') : (S.fire.pages.length > 1 ? '<div class="muted pad">No elements on this page yet. Add a button, macro, fader or knob.</div>' : '<div class="muted pad">No elements yet. Add a button, macro, fader or knob.</div>');
    paintListBar();
    syncListSel();
  }
  // Selecting on the Surface highlights the same element in the Elements list and scrolls to it.
  // Inside a collapsed folder: the folder pulses softly (it is not opened).
  let listSelKey = '';
  const listFlash = new Map();            // folder id -> time the pulse ends
  function syncListSel() {
    const list = $('#fireList'); if (!list || !S.ui.fireEdit) return;
    const ids = multiIds().length ? multiIds() : (fireSel ? [fireSel] : []);
    list.querySelectorAll('.frow').forEach((r) => r.classList.toggle('sel', ids.includes(r.dataset.id)));
    for (const [fid, until] of listFlash) {            // the list was drawn again while a folder was pulsing: that wiped the class, so put it back
      if (until < Date.now()) { listFlash.delete(fid); continue; }
      const fe = list.querySelector(`.ffold[data-fid="${fid}"]`); if (fe && !fe.classList.contains('flash')) fe.classList.add('flash');
    }
    const key = ids.join(',') + '|' + curPage();
    if (key === listSelKey) return;
    listSelKey = key;
    let first = null;
    for (const id of ids) {
      const row = list.querySelector(`.frow[data-id="${id}"]`);
      if (row) { first = first || row; continue; }
      const it = fireItem(id), fr = it && it.folder ? list.querySelector(`.ffold[data-fid="${it.folder}"]`) : null;
      if (fr) { fr.classList.toggle('flash', false); void fr.offsetWidth; fr.classList.toggle('flash', true); listFlash.set(it.folder, Date.now() + 3300); first = first || fr; }
    }
    if (first && first.scrollIntoView) first.scrollIntoView({ block: 'nearest' });
  }
  function setFireFlag(it, key, val) {
    it[key] = val;
    renderFire(); scheduleSave();
    setStatus(`“${itemName(it)}”: ${key === 'hidden' ? (val ? 'hidden' : 'shown') : key === 'locked' ? (val ? 'locked' : 'unlocked') : (val ? 'enabled' : 'disabled')}`);
  }
  // ---- Monitor pane: online / ready / feedback status of the machines set up in Devices
  // The checks run in the main process (monitor.js); results are cached here by device key and painted into every monitor.
  const MON = { st: {}, busy: false, last: 0, timer: 0, again: false };
  const MON_SIZES = { S: ['Small', 1], M: ['Medium', 1.3], L: ['Large', 1.65], XL: ['Extra large', 2.1] };
  // checks run while Surface is on screen, or while the web remote is on (an iPad may be showing the monitor)
  const devMons = () => S.fire.items.filter((i) => i.kind === 'monitor' && i.mode !== 'wo');
  const dmWatching = () => !!E.devMap || Date.now() < (E.dmRemoteUntil || 0);          // the Device map is on screen here, or open on an iPad
  const monLive = () => (devMons().length > 0 || dmWatching()) && ((S.ui.page === 'fire' && !document.hidden) || (!!E.devMap && !document.hidden) || remLive());
  function monDevices() {                 // every machine in Devices -> [{ key, kind, group, name, ip, …probe settings }]
    const D = S.devices, out = [];
    D.wo.directors.forEach((h) => out.push({ key: 'wodir:' + h.id, kind: 'wodir', group: 'WATCHOUT', name: h.name || 'Director', ip: h.ip, proto: D.wo.proto }));
    D.wo.nodes.forEach((h) => out.push({ key: 'wonode:' + h.id, kind: 'wonode', group: 'WATCHOUT', name: h.name || 'Node', ip: h.ip }));
    D.res.pcs.forEach((h) => out.push({ key: 'respc:' + h.id, kind: 'respc', group: 'Resolume', name: h.name || 'Resolume', ip: h.ip, port: D.res.port, webPort: D.res.webPort }));
    D.pj.forEach((h) => out.push({ key: 'pj:' + h.id, kind: 'pj', group: 'PJLink', name: h.name || 'Projector', ip: h.ip, port: h.port, password: h.password }));
    D.vmix.pcs.forEach((h) => out.push({ key: 'vmix:' + h.id, kind: 'vmix', group: 'vMix', name: h.name || 'vMix', ip: h.ip, port: D.vmix.port }));
    D.stw.pcs.forEach((h) => out.push({ key: 'stw:' + h.id, kind: 'stw', group: 'StageWall', name: h.name || 'StageWall', ip: h.ip, port: D.stw.port, webPort: D.stw.webPort }));
    D.mil.pcs.forEach((h) => out.push({ key: 'mil:' + h.id, kind: 'mil', group: 'Millumin', name: h.name || 'Millumin', ip: h.ip, port: D.mil.port }));
    D.kom.pcs.forEach((h) => out.push({ key: 'kom:' + h.id, kind: 'kom', group: 'Kommander', name: h.name || 'Kommander', ip: h.ip, port: D.kom.port }));
    D.hive.queens.forEach((h) => out.push({ key: 'hive:' + h.id, kind: 'hive', group: 'Hive', name: h.name || 'Hive queen', ip: h.ip, port: D.hive.port }));
    D.sw.forEach((h) => out.push({ key: 'sw:' + h.id, kind: 'sw', group: SW_MODELS[h.model].short, model: h.model, name: h.name || SW_MODELS[h.model].short, ip: h.ip, port: h.port }));
    D.lx.forEach((h) => out.push({ key: 'lx:' + h.id, kind: 'lx', group: LX_MODELS[h.model].short, model: h.model, name: h.name || LX_MODELS[h.model].short, ip: h.ip, port: h.port, user: h.user, password: h.pass }));
    D.au.forEach((h) => out.push({ key: 'au:' + h.id, kind: 'au', group: AU_MODELS[h.model].brand, model: h.model, name: h.name || AU_MODELS[h.model].short, ip: h.ip, port: h.port }));
    D.custom.forEach((h) => out.push({ key: 'cu:' + h.id, kind: 'custom', group: 'Custom', proto: h.proto, name: h.name || 'Custom device', ip: h.ip, port: h.port }));
    return out;
  }
  const monShown = (it) => { const all = monDevices(); return it.all ? all : all.filter((d) => it.devs.includes(d.key)); };
  const monSig = (d) => [d.kind, d.ip, d.port, d.webPort, d.proto, d.password, d.model].join('|');       // a result only counts for the settings it was checked with
  function monState(d) {
    const r = MON.st[d.key];
    if (!ipOk(d.ip)) return { cls: 'off', text: 'No IP', r: { net: false, cmd: false, fb: false, detail: 'no IP address set (open Devices)' } };
    if (!r || r.sig !== monSig(d)) return { cls: 'wait', text: 'Checking…', r: null };
    if (!r.net) return { cls: 'off', text: 'Offline', r };
    if (r.cmd === true) return { cls: 'ok', text: 'Ready', r };
    if (r.cmd === null) return { cls: 'warn', text: 'Online', r };
    return { cls: 'warn', text: 'Online', r };
  }
  const monLed = (v, name, tip) => `<i class="mled ${v === true ? 'y' : v === false ? 'n' : 'q'}" title="${tip}: ${v === true ? 'yes' : v === false ? 'no' : 'can’t tell'}">${name}</i>`;
  // plain data for one monitor (also sent to the web remote, which draws it with the same markup)
  function monData(it) {
    const list = monShown(it);
    const rows = list.map((d) => {
      const m = monState(d), r = m.r;
      const L = d.kind === 'wodir' ? WO.links[d.ip] : null;     // a WATCHOUT director line opens to show its hardware
      return { key: d.key, hw: L && L.show ? { ok: !!L.ok, hw: L.show.hw, info: L.info } : null, name: d.name, ip: d.ip || '', group: d.group, cls: m.cls, text: m.text, net: r ? r.net : null, cmd: r ? r.cmd : null, fb: r ? r.fb : null, detail: r && r.detail ? r.detail : '' };
    });
    const ready = rows.filter((r) => r.cls === 'ok').length;
    const when = MON.last ? new Date(MON.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
    const empty = monDevices().length ? 'No devices chosen. Select this monitor in ✎ Edit to choose which ones to show.' : 'No devices yet. Add WATCHOUT, Resolume, Hive, vMix, Millumin, StageWall, PJLink or other machines in Devices.';
    return { rows, sum: (rows.length ? `${ready}/${rows.length} ready` : '') + (MON.busy ? ' · checking' : when ? ' · ' + when : ''), empty };
  }
  function monInnerHtml(it) {
    if (it.mode === 'wo') return WOTL.html(woModel(it), Date.now());
    const m = monData(it);
    const rows = m.rows.map((r) => { const open = !!(r.hw && woUi(it.id).fold['hw:' + r.key]); return `<div class="mrow ${r.cls}${r.hw ? ' mx' : ''}${open ? ' open' : ''}"${r.hw ? ` data-mk="${esc(r.key)}"` : ''} title="${esc(r.group)} · ${esc(r.ip || 'no IP')}${r.detail ? '\n' + esc(r.detail) : ''}">
        <i class="mdot"></i><span class="mname">${r.hw ? '<i class="mcar">▾</i>' : ''}${esc(r.name)}<small>${esc(r.ip || '—')}</small></span>
        <span class="mstate">${esc(r.text)}</span>
        <span class="mleds">${monLed(r.net, 'NET', 'On the network')}${monLed(r.cmd, 'CMD', 'Ready to accept commands')}${monLed(r.fb, 'FB', 'Sends feedback')}</span>
        ${it.detail && r.detail ? `<small class="mdetail">${esc(r.detail)}</small>` : ''}</div>${open ? WOTL.hwDetail(r.hw) : ''}`; }).join('');
    return `<div class="mhead"><span class="flabel">${esc(it.label)}</span><span class="msum">${esc(m.sum)}</span></div>
      <div class="mlist">${rows || `<div class="mempty">${esc(m.empty)}</div>`}</div>`;
  }
  function paintMonitors() {
    dmPaint();
    for (const it of S.fire.items) {
      if (it.kind !== 'monitor' || it.mode === 'wo') continue;
      remoteEvt('monitor', { id: it.id, mon: monData(it) });         // keep iPads / browsers in step
      const el = fireEl(it.id); if (!el) continue;
      const list = $('.mlist', el), top = list ? list.scrollTop : 0;
      const rz = $('.rz', el);
      el.innerHTML = monInnerHtml(it) + (rz ? '<i class="rz"></i>' : '');
      const l2 = $('.mlist', el); if (l2) l2.scrollTop = top;
    }
  }
  function monInspHtml(it) {
    const modeSel = `<div class="mk-head"><h2>Monitor</h2></div>
      <label><select data-ff="mmode"><option value="dev"${it.mode === 'wo' ? '' : ' selected'}>Devices (online / ready status)</option><option value="wo"${it.mode === 'wo' ? ' selected' : ''}>WATCHOUT timelines</option></select></label>`;
    const dens = `<label>Density <select data-ff="density">${[['compact', 'Compact'], ['cozy', 'Cozy'], ['airy', 'Airy']].map(([k, l]) => `<option value="${k}"${(it.density || 'cozy') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (it.mode === 'wo') return modeSel + dens + woInspHtml(it);
    return modeSel + dens + monDevInspHtml(it);
  }
  function monDevInspHtml(it) {
    const all = monDevices();
    const groups = [...new Set(all.map((d) => d.group))];
    const picks = groups.map((g) => `<div class="devsub">${esc(g)}</div>` + all.filter((d) => d.group === g).map((d) =>
      `<label class="check"><input type="checkbox" data-mdev="${esc(d.key)}"${it.devs.includes(d.key) ? ' checked' : ''}> ${esc(d.name)} <span class="muted">${esc(d.ip || 'no IP')}</span></label>`).join('')).join('');
    return `
      <div class="mk-head"><h2>Devices to show</h2><span class="muted">${it.all ? all.length : it.devs.filter((k) => all.some((d) => d.key === k)).length} of ${all.length}</span></div>
      <label><select data-ff="mall"><option value="all"${it.all ? ' selected' : ''}>All devices (new ones appear automatically)</option><option value="pick"${it.all ? '' : ' selected'}>Only the devices I choose</option></select></label>
      ${it.all ? '' : (all.length ? `<div class="mpicks">${picks}</div><div class="acts"><button class="btn small" data-fa="mpick" data-v="all">Tick all</button><button class="btn small" data-fa="mpick" data-v="none">Untick all</button></div>` : '')}
      ${all.length ? '' : '<p class="hint">No devices yet.</p>'}
      <div class="acts"><button class="btn small" data-fa="devices">Devices…</button><button class="btn small" data-fa="mcheck">↻ Check now</button></div>
      <div class="mk-head"><h2>Checking</h2></div>
      <label>Check every (seconds) <input type="number" min="2" max="120" data-ff="every" value="${it.every}"></label>
      <label>Text size <select data-ff="fsz">${Object.keys(MON_SIZES).map((k) => `<option value="${k}"${it.fsz === k ? ' selected' : ''}>${MON_SIZES[k][0]}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" data-ff="detail"${it.detail ? ' checked' : ''}> Show details under each device</label>
      <p class="hint"><b>NET</b> the machine answers on the network · <b>CMD</b> its control port / software is up and will take commands · <b>FB</b> it replied to a status query. A dimmed light means it can’t be told: Resolume and Hive take OSC over UDP, which never answers, so they are checked through their web server instead. Millumin has no web server, so only NET can be shown for it. StageWall is checked through its web port. Click a monitor in ▶ Show to check again.</p>`;
  }
  // one poller for all monitors: checks the union of their devices at the fastest interval they ask for, only while Surface is showing
  async function monRun() {
    clearTimeout(MON.timer); MON.timer = 0;
    const mons = devMons();
    if (!monLive()) return;
    if (MON.busy) { MON.again = true; return; }
    const seen = new Set(), devs = [];
    for (const it of mons) for (const d of monShown(it)) if (ipOk(d.ip) && !seen.has(d.key)) { seen.add(d.key); devs.push(d); }
    if (dmWatching()) for (const d of monDevices()) if (ipOk(d.ip) && !seen.has(d.key)) { seen.add(d.key); devs.push(d); }
    MON.busy = true; paintMonitors();
    try {
      const res = await window.native.monCheck({ devices: devs.map((d) => ({ key: d.key, kind: d.kind, ip: d.ip, port: d.port, webPort: d.webPort, proto: d.proto, password: d.password, model: d.model })), timeout: 1500 });
      const bySig = Object.fromEntries(devs.map((d) => [d.key, monSig(d)]));
      for (const r of res || []) if (r && r.key) MON.st[r.key] = Object.assign(r, { sig: bySig[r.key] });
    } catch (err) { setStatus('Monitor: ' + err.message, 'err'); }
    MON.busy = false; MON.last = Date.now();
    paintMonitors();
    if (MON.again) { MON.again = false; monRun(); return; }
    monKick();
  }
  function monKick() {                    // make sure the next check is scheduled
    if (MON.timer || MON.busy) return;
    const mons = devMons();
    if (!monLive()) return;
    const every = Math.min(...(dmWatching() ? [5] : []), ...mons.map((i) => i.every)) * 1000;
    MON.timer = setTimeout(monRun, Math.max(0, MON.last + every - Date.now()));
  }
  function monCheckNow() { monRun(); }
  let monDevT = 0;
  function monDevicesChanged() {          // Devices edited: repaint now, re-check shortly after typing stops
    woSync();
    if (!S.fire.items.some((i) => i.kind === 'monitor') && !dmWatching()) return;
    paintMonitors(); if (S.ui.fireEdit && fireSel && fireItem(fireSel) && fireItem(fireSel).kind === 'monitor') renderFireInsp();
    clearTimeout(monDevT); monDevT = setTimeout(monRun, 1200);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) monKick(); });


  // ---- Device map: a picture of the machines Show Captain talks to, with the Monitor's live status (renderer/devmap.js draws it;
  // the iPad / browser remote draws the same model, read-only). Click a device: a side pane opens with Status and Settings tabs.
  // Status comes from the same checks as the Monitor pane (monDevices / monState / monRun); Settings reuses the Devices drawer's rows and handlers.
  const DMAP = { sel: '', filter: 'all', q: '', tab: 'status', msg: {} };
  let dmSetNode = null;
  const dmSetEl = () => dmSetNode || (dmSetNode = Object.assign(document.createElement('div'), { className: 'dmset' }));
  const DM_LIST = { wodir: ['wodir', () => S.devices.wo.directors], wonode: ['wonode', () => S.devices.wo.nodes], respc: ['respc', () => S.devices.res.pcs], hive: ['hivepc', () => S.devices.hive.queens], vmix: ['vmixpc', () => S.devices.vmix.pcs], mil: ['milpc', () => S.devices.mil.pcs], stw: ['stwpc', () => S.devices.stw.pcs], kom: ['kompc', () => S.devices.kom.pcs], pj: ['pj', () => S.devices.pj], sw: ['sw', () => S.devices.sw], lx: ['lx', () => S.devices.lx], au: ['au', () => S.devices.au], custom: ['custom', () => S.devices.custom] };
  function dmProto(d) {
    const D = S.devices;
    switch (d.kind) {
      case 'wodir': return D.wo.proto === 'wo6' ? 'WATCHOUT 6 · TCP' : 'WATCHOUT 7 · HTTP';
      case 'wonode': return 'WATCHOUT node';
      case 'respc': case 'hive': case 'mil': case 'stw': return 'OSC';
      case 'vmix': return 'TCP API';
      case 'kom': return 'WebSocket';
      case 'pj': return 'PJLink';
      case 'sw': return SW_MODELS[d.model] ? SW_MODELS[d.model].short : 'Switcher';
      case 'lx': return LX_MODELS[d.model] ? LX_MODELS[d.model].short : 'Console';
      case 'au': return AU_MODELS[d.model] ? AU_MODELS[d.model].short : 'Audio console';
      default: return (CUSTOM_PROTOS[d.proto] || 'Custom').toString();
    }
  }
  const dmProbe = (d) => ({ key: d.key, kind: d.kind, ip: d.ip, port: d.port, webPort: d.webPort, proto: d.proto, password: d.password, model: d.model });
  function dmModel() {
    const devs = monDevices().map((d) => {
      const m = monState(d), r = m.r;
      let cls = m.cls, text = m.text;
      if (cls === 'warn' && r && r.cmd === null) { cls = 'na'; text = 'Online · can’t confirm'; }      // OSC / UDP never answer: shown hollow, not as a fault
      return { key: d.key, name: d.name, ip: d.ip || '', group: d.group, side: 'out', proto: dmProto(d), cls, text, net: r ? r.net : null, cmd: r ? r.cmd : null, fb: r ? r.fb : null };
    });
    const ins = [], ch = S.manual && S.manual.mode === 'ext';
    ins.push({ key: 'in:tc', name: ch ? 'External TC · ' + chaseSrcName() : (S.manual && S.manual.mode === 'native' ? 'Generator' : 'Audio file'), ip: '', group: 'Timecode in', side: 'in', proto: ch ? 'LTC / MTC / Art-Net' : 'inside Show Captain', cls: ch ? (E.chaseT != null ? 'ok' : 'warn') : 'ok', text: ch ? (E.chaseT != null ? 'Locked' : 'Waiting for timecode') : 'Ready', net: null, cmd: null, fb: null });
    deckDevs().forEach((d) => ins.push({ key: 'in:deck:' + d.serial, name: d.name || 'Stream Deck', ip: '', group: 'Control in', side: 'in', proto: 'USB', cls: 'ok', text: 'Connected', net: null, cmd: null, fb: null }));
    if (E.remote && E.remote.ok) ins.push({ key: 'in:remote', name: 'iPad / browser remote', ip: 'port ' + S.remote.port, group: 'Control in', side: 'in', proto: 'Web', cls: 'ok', text: E.remClients ? E.remClients + ' connected' : 'On · none connected', net: null, cmd: null, fb: null });
    const all = ins.concat(devs), ready = devs.filter((d) => d.cls === 'ok').length;
    const when = MON.last ? new Date(MON.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
    return { devs: all, tc: { text: ($('#tcDisplay') || {}).textContent || '--:--:--:--', sub: ($('#metaSource') || {}).textContent || '' },
      sum: (devs.length ? `${ready}/${devs.length} ready` : '') + (MON.busy ? ' · checking' : when ? ' · ' + when : ''), busy: MON.busy,
      empty: 'No devices yet. Add WATCHOUT, vMix, Millumin, PJLink, switchers and more in Devices.' };
  }
  function devMapPageEl() {
    let el = $('#devMapPage');
    if (el) return el;
    el = document.createElement('main');
    el.id = 'devMapPage'; el.className = 'dmpage dmfloat hidden';        // a floating panel over the current view, not a mode (Edgar 2026-12-17)
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Device map');
    el.innerHTML = '<div class="dmfhead"><b>Device map</b><span class="dmfacts"><button class="btn small" data-dm="print" title="Print the device list and the map">Print…</button><button class="btn small" data-dm="pdf" title="Save the device list and the map as a PDF">Save PDF…</button><button class="dmfx" data-dm="hide" title="Close (Esc)" aria-label="Close the Device map">✕</button></span></div><div class="dmwrap"><div class="dmmain" id="dmMain"></div><aside class="dmpane" id="dmPane" aria-label="Device"></aside></div>';
    const foot = $('footer.statusbar');
    if (foot) foot.before(el); else document.body.appendChild(el);
    let dmRaf = 0;
    new ResizeObserver(() => { if (E.devMap && !dmRaf) dmRaf = requestAnimationFrame(() => { dmRaf = 0; dmPaint(); }); }).observe($('#dmMain', el));        // the map redraws as the side pane slides in and out
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dm]'); if (!b) return;
      const a = b.dataset.dm;
      if (a === 'sel') { DMAP.sel = b.dataset.key; DMAP.tab = 'status'; dmPane(); dmPaint(); }
      else if (a === 'close') { DMAP.sel = ''; dmPane(); dmPaint(); }
      else if (a === 'hide') closeDevMap();
      else if (a === 'print' || a === 'pdf') dmPrint(a === 'pdf');
      else if (a === 'filter') { DMAP.filter = b.dataset.v; dmPaint(); }
      else if (a === 'testall') monCheckNow();
      else if (a === 'tab') { DMAP.tab = b.dataset.v; dmPane(); }
      else if (a === 'test') dmTest(b.dataset.key || DMAP.sel);
      else if (a === 'devices') openDevices();
    });
    el.addEventListener('input', (e) => {
      if (e.target.dataset.dm === 'q') { DMAP.q = e.target.value; dmPaint(); }
      if (e.target.dataset.dm === 'note') { const h = dmHost(dmFind(DMAP.sel)); if (h) { if (e.target.value.trim()) h.note = e.target.value.slice(0, 200); else delete h.note; scheduleSave(); } }
    });
    return el;
  }
  function dmPaint() {
    if (remLive()) remoteEvt('devmap', dmModel());
    if (!E.devMap) return;
    const el = $('#dmMain'); if (!el) return;
    const q = $('.dmq', el), hadFocus = q && document.activeElement === q, caret = hadFocus ? q.selectionStart : 0, top = el.scrollTop;
    el.innerHTML = DM.html(Object.assign(dmModel(), { w: el.clientWidth - 24, narrow: !!DMAP.sel, sel: DMAP.sel, filter: DMAP.filter, q: DMAP.q }));
    el.scrollTop = top;
    if (hadFocus) { const n = $('.dmq', el); if (n) { n.focus(); try { n.setSelectionRange(caret, caret); } catch (_) { /* */ } } }
    if (DMAP.sel && DMAP.tab === 'status') dmPane();
  }
  const dmFind = (key) => monDevices().find((d) => d.key === key);
  const dmHost = (d) => { const L = d && DM_LIST[d.kind], id = d ? d.key.slice(d.key.indexOf(':') + 1) : ''; return L ? L[1]().find((h) => h.id === id) || null : null; };
  const dmIn = (key) => dmModel().devs.find((d) => d.key === key);
  function dmPane() {                       // the side pane: header + tabs, then Status or Settings
    const pane = $('#dmPane'); if (!pane) return;
    const d = dmFind(DMAP.sel), inp = !d && DMAP.sel ? dmIn(DMAP.sel) : null;
    pane.classList.toggle('open', !!(d || inp));
    if (!d && !inp) { DMAP.sel = ''; pane.classList.remove('open'); if (dmSetNode && dmSetNode.parentNode) dmSetNode.remove(); pane.innerHTML = ''; return; }
    const m = d ? dmState(d) : inp;
    pane.innerHTML = `<div class="dmph"><span class="dmpk">${d ? 'Controlled gear' : 'Input'}</span><button class="dmx" data-dm="close" title="Close">✕</button></div>
      <h3>${esc(d ? d.name : inp.name)}</h3><div class="dmps ${m.cls}">${esc(m.text)}</div>
      ${d ? `<div class="dmtabs"><button class="${DMAP.tab === 'status' ? 'on' : ''}" data-dm="tab" data-v="status">Status</button><button class="${DMAP.tab === 'settings' ? 'on' : ''}" data-dm="tab" data-v="settings">Settings</button></div>` : '<div class="dmtabs"></div>'}
      <div class="dmpb"></div>`;
    if (d && DMAP.tab === 'settings') dmSettings(d); else dmPaneBody();
  }
  const dmState = (d) => { const x = dmModel().devs.find((v) => v.key === d.key); return x || { cls: 'wait', text: 'Checking…' }; };
  function dmPaneBody() {
    const body = $('#dmPane .dmpb'); if (!body || DMAP.tab === 'settings' && dmFind(DMAP.sel)) return;
    const d = dmFind(DMAP.sel);
    if (!d) {
      const inp = dmIn(DMAP.sel); if (!inp) return;
      body.innerHTML = `<div class="dmkv"><span>Kind</span><span>${esc(inp.proto)}</span>${inp.ip ? `<span>Address</span><span class="mono">${esc(inp.ip)}</span>` : ''}</div><p class="dmhint">${inp.key === 'in:tc' ? 'Change the timecode source in TC Timeline ▸ Source.' : inp.key === 'in:remote' ? 'The remote is switched on and off in the toolbar (Remote).' : 'Stream Decks are set up on the Surface page.'}</p>`;
      return;
    }
    const m = monState(d), r = m.r, at = r && r.at ? new Date(r.at).toLocaleTimeString() : '—';
    const yn = (v) => (v === true ? 'yes' : v === false ? 'no' : 'can’t tell');
    const chk = (v, name, txt) => `<div class="dmchk"><i class="dmp ${v === true ? 'y' : v === false ? 'n' : 'q'}"></i><b>${name}</b><span>${esc(txt)}</span></div>`;
    const nf = document.activeElement && document.activeElement.dataset.dm === 'note' ? document.activeElement : null, caret = nf ? nf.selectionStart : 0;
    body.innerHTML = `<div class="dmkv"><span>Address</span><span class="mono">${esc(d.ip || 'no IP')}${d.port ? ' · ' + d.port : ''}</span><span>Protocol</span><span>${esc(dmProto(d))}</span><span>Last check</span><span>${at}${r && r.ms ? ' · ' + r.ms + ' ms' : ''}</span></div>
      ${r ? chk(r.net, 'Network', yn(r.net)) + chk(r.cmd, 'Commands', yn(r.cmd)) + chk(r.fb, 'Feedback', yn(r.fb)) : '<p class="dmhint">Checking…</p>'}
      ${r && r.detail ? `<p class="dmhint">${esc(r.detail)}</p>` : ''}
      <div class="dmacts"><button class="btn primary" data-dm="test" data-key="${esc(d.key)}">${DMAP.msg[d.key] === 'busy' ? 'Testing…' : 'Test connection'}</button><button class="btn" data-dm="tab" data-v="settings">Open settings</button></div>
      ${DMAP.msg[d.key] && DMAP.msg[d.key] !== 'busy' ? `<p class="dmhint">${esc(DMAP.msg[d.key])}</p>` : ''}`;
    body.querySelector('.dmkv').insertAdjacentHTML('afterend', `<label class="dmnote"><span>Notes</span><input type="text" data-dm="note" maxlength="200" spellcheck="false" placeholder="Shown on the printout, e.g. LED wall left" value="${esc((dmHost(d) || {}).note || '')}"></label>`);
    if (nf) { const n = body.querySelector('[data-dm="note"]'); n.focus(); try { n.setSelectionRange(caret, caret); } catch (_) { /* */ } }
  }
  async function dmTest(key) {
    const d = dmFind(key); if (!d) return;
    if (!ipOk(d.ip)) { DMAP.msg[key] = 'Set an IP address first (Settings tab).'; dmPane(); return; }
    DMAP.msg[key] = 'busy'; dmPaneBody();
    try {
      const res = await window.native.monCheck({ devices: [dmProbe(d)], timeout: 2500 });
      for (const r of res || []) if (r && r.key) MON.st[r.key] = Object.assign(r, { sig: monSig(d) });
      const r = (res || [])[0];
      DMAP.msg[key] = r ? (r.net ? (r.cmd === true ? 'Test passed: ' : 'Test: ') : 'Test failed: ') + (r.detail || '') + ' (' + new Date().toLocaleTimeString() + ')' : 'No reply from the check.';
    } catch (err) { DMAP.msg[key] = 'Test failed: ' + err.message; }
    MON.last = Date.now(); dmPaint(); if (DMAP.sel === key && DMAP.tab === 'status') dmPaneBody();
  }
  function dmSettings(d) {                  // the device's own rows from the Devices drawer, editable in place
    const body = $('#dmPane .dmpb'); if (!body) return;
    const [kind, list] = DM_LIST[d.kind] || [], id = d.key.split(':')[1], n = list ? list().findIndex((h) => h.id === id) : -1;
    const tmp = document.createElement('div'); renderDevicesInto(tmp);
    const rows = n < 0 ? '' : d.kind === 'custom' ? ($(`.cdev[data-cn="${n}"]`, tmp) || {}).outerHTML || '' : $$(`.devrow[data-kind="${kind}"][data-n="${n}"]`, tmp).map((r) => r.outerHTML).join('');
    const node = dmSetEl();
    node.innerHTML = `${rows || '<p class="dmhint">This device’s settings are in Devices.</p>'}<p class="dmhint">Shared settings (ports, the WATCHOUT protocol) are in Devices.</p>
      <div class="dmacts"><button class="btn primary" data-dm="test" data-key="${esc(d.key)}">Test connection</button><button class="btn" data-dm="tab" data-v="status">Back to status</button><button class="btn" data-dm="devices">All devices…</button></div>`;
    body.replaceChildren(node);
  }
  function dmRefreshPane() {                // Devices changed (type, removed…): keep the pane in step
    if (!E.devMap || !DMAP.sel) return;
    const d = dmFind(DMAP.sel);
    if (!d && !dmIn(DMAP.sel)) { DMAP.sel = ''; dmPane(); dmPaint(); return; }
    if (d && DMAP.tab === 'settings') dmSettings(d);
  }
  // Print / Save PDF (Edgar 2026-12-18): landscape IP patch sheet with the show details, then the map diagram (renderer/devprint.js)
  const DM_SECT = { wodir: 'Media servers', wonode: 'Media servers', respc: 'Media servers', hive: 'Media servers', vmix: 'Media servers', mil: 'Media servers', stw: 'Media servers', kom: 'Media servers', sw: 'Video switchers', lx: 'Lighting consoles', au: 'Audio consoles', pj: 'Projectors', custom: 'Custom' };
  const DM_TYPE = { wodir: 'WATCHOUT director', wonode: 'WATCHOUT node', respc: 'Resolume Arena / Avenue', hive: 'Hive queen', vmix: 'vMix', mil: 'Millumin', stw: 'StageWall Production', kom: 'Kommander', pj: 'Projector (PJLink)', custom: 'Custom device' };
  const dmPrintS = (c) => ({ ok: 'ok', warn: 'warn', off: 'err', na: 'na' })[c] || 'na';
  async function dmPrintData(pdf) {
    const m = dmModel(), byKey = Object.fromEntries(m.devs.map((d) => [d.key, d]));
    const pt = (v) => ({ s: dmPrintS(v.cls), x: v.text, net: v.net, cmd: v.cmd, fb: v.fb });
    const groups = [['Timecode and control in', m.devs.filter((d) => d.side === 'in').map((d) => Object.assign({ n: d.name, t: d.proto, ip: d.ip, p: '' }, pt(d)))]];
    for (const d of monDevices()) {
      const g = DM_SECT[d.kind]; let grp = groups.find((x) => x[0] === g); if (!grp) groups.push(grp = [g, []]);
      const port = d.kind === 'wodir' ? (S.devices.wo.proto === 'wo6' ? 3040 : 3019) : d.kind === 'wonode' ? 3017 : d.port;
      grp[1].push(Object.assign({ n: d.name, t: DM_TYPE[d.kind] || d.group, sub: dmProto(d), ip: d.ip, p: port ? String(port) : '', note: (dmHost(d) || {}).note || '' }, pt(byKey[d.key] || { cls: 'wait', text: 'Not checked' })));
    }
    const order = ['Timecode and control in', 'Media servers', 'Video switchers', 'Lighting consoles', 'Audio consoles', 'Projectors', 'Custom'];
    groups.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    const info = await (window.native.about ? window.native.about() : Promise.resolve({})).catch(() => ({}));
    const url = E.remote && E.remote.ok && E.remote.urls && E.remote.urls[0] ? E.remote.urls[0].url.replace(/\/$/, '') : '';
    const cues = S.timelines.reduce((n, t) => n + (t.id === S.tlActive ? S.cues.length : (t.cues || []).length), 0);
    const now = new Date(), off = -now.getTimezoneOffset(), tz = 'UTC' + (off >= 0 ? '+' : '−') + Math.floor(Math.abs(off) / 60) + (off % 60 ? ':' + String(Math.abs(off) % 60).padStart(2, '0') : '');
    const stamp = `${pdf ? 'Exported' : 'Printed'} ${now.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${tz})`;
    const tc = `${(($('#metaSource') || {}).textContent || '').trim()} · ${E.rate.label}`;
    return { stamp, data: { stamp, groups, show: { name: S.project.name, ver: String(info.version || '').split(' · ')[0], tc, pc: url ? url.replace(/^https?:\/\//, '').replace(/:\d+$/, '') : '', details: [
      ['Show file', S.project.path || 'Not saved yet', true], ['Saved', S.project.dirty ? 'Has unsaved changes' : 'Yes'], ['Timecode', tc],
      ['Remote', url || 'Off', !!url], ['Content', `${cues} TC cues · ${S.timelines.length} timeline${S.timelines.length === 1 ? '' : 's'} · ${S.fire.pages.length} Surface page${S.fire.pages.length === 1 ? '' : 's'}`]] } } };
  }
  async function dmPrint(pdf) {
    if (!window.native.printHtml) return;
    const { stamp, data } = await dmPrintData(pdf);
    setStatus(pdf ? 'Making the PDF…' : 'Opening the print dialog…');
    const r = await window.native.printHtml({ html: SCDevPrint.html(data), pdf, name: S.project.name, footer: stamp, title: S.project.name + ' · Device map' }).catch((err) => ({ ok: false, error: err.message }));
    if (r.ok) setStatus(pdf ? 'Saved ' + r.path : 'Sent to the printer', 'ok');
    else if (r.canceled) setStatus('');
    else setStatus((pdf ? 'Could not save the PDF: ' : 'Could not print: ') + (r.error || 'unknown error'), 'err');
  }
  function closeDevMap() { E.devMap = false; const el = $('#devMapPage'); if (el) el.classList.add('hidden'); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && E.devMap && !document.querySelector('.modal')) { e.stopPropagation(); closeDevMap(); } }, true);
  function openDevMap() {
    const el = devMapPageEl();
    closeDevices();
    E.schedView = false; { const sp = $('#schedPanel'); if (sp) sp.classList.add('hidden'); markSchedTab(false); }
    E.devMap = true;
    el.classList.remove('hidden');
    dmPane(); dmPaint(); monRun();
    requestAnimationFrame(() => { W11.refresh(); dmPaint(); });
  }

  // ---- Monitor pane, WATCHOUT timelines mode: timeline list (folders, play / pause / stop, always on top, autorun) and
  // a live timeline view (eye icon). The main process (wo7.js) keeps one connection per WATCHOUT 7 director and sends
  // the show and the playback state here; renderer/wo-tl.js draws it (the iPad remote uses the same file).
  const WO = { links: {}, ui: {}, sig: '' };
  function woDirOf(it) {
    const dirs = S.devices.wo.directors.filter((h) => ipOk(h.ip));
    return dirs.find((h) => h.id === it.woDir) || dirs.find((h) => h.on) || dirs[0] || null;
  }
  const woUi = (id) => WO.ui[id] || (WO.ui[id] = { view: '', zoom: 1, follow: true, fold: {} });
  const isWo = (it) => !!it && ((it.kind === 'monitor' && it.mode === 'wo') || it.kind === 'tlinsp');
  function woModel(it) {
    const dir = woDirOf(it), L = dir ? WO.links[dir.ip] : null, ui = woUi(it.id);
    if (it.kind === 'tlinsp') {
      const tls = L && L.show ? L.show.tls : [];
      const t = tls.find((x) => x.id === it.tl);
      const empty = !dir ? 'No WATCHOUT director yet. Add one in Devices ▸ Media servers.' : !L || (!L.ok && !L.show) ? `Connecting to ${dir.name || dir.ip}…`
        : it.tl && !t ? 'That timeline is no longer in the WATCHOUT show.' : 'Click the eye next to a timeline in a WATCHOUT timeline list to show it here.';
      return { insp: true, label: t ? `${it.label || 'Timeline inspector'}` : it.label, link: dir ? (L ? { ok: L.ok, err: L.err, name: (L.show && L.show.name) || '' } : { ok: false, err: 'connecting…' }) : { ok: false, err: 'no director' },
        tls, st: L ? L.state : {}, view: t ? t.id : '', zoom: ui.zoom, follow: ui.follow, fold: {}, empty };
    }
    const all = L && L.show ? L.show.tls : [];
    const tls = it.woAll ? all : all.filter((t) => it.woTls.includes(t.id));
    const empty = !dir ? 'No WATCHOUT director yet. Add one in Devices ▸ Media servers.'
      : !L || (!L.ok && !L.show) ? `Connecting to ${dir.name || dir.ip}…`
      : !all.length ? 'WATCHOUT reports no timelines.' : 'No timelines chosen. Select this monitor in ✎ Edit to choose which ones to show.';
    if (ui.view && !tls.some((t) => t.id === ui.view)) ui.view = '';
    return { label: it.label, link: dir ? (L ? { ok: L.ok, err: L.err, name: (L.show && L.show.name) || '' } : { ok: false, err: 'connecting…' }) : { ok: false, err: 'no director' },
      tls, folders: L && L.show ? L.show.folders : [], sort: it.woSort, st: L ? L.state : {}, view: ui.view, zoom: ui.zoom, follow: ui.follow, fold: ui.fold, empty };
  }
  // watch the directors that WATCHOUT-mode monitors point at (or none)
  // a button (or Stream Deck key) that runs / halts / kills / jumps a WATCHOUT timeline
  const isTlStep = (a) => !!a && a.type === 'watchout' && WO_TL_ACTS.includes(a.act);
  function woNeededForDeck() {       // watch the director when a Stream Deck shows the status of a timeline
    const its = S.fire.items;
    return its.some((i) => i.kind === 'deck') && its.some((i) => (i.kind === 'button' && i.actions.some(isTlStep)) || (i.kind === 'deck' && deckAllKeys(i).some((k) => k && !k.link && (k.actions || []).some(isTlStep))));
  }
  function tlStatus(actions) {       // 'run' | 'pause' | 'stop' for the timeline this button controls, '' when unknown
    const a = (actions || []).find(isTlStep); if (!a) return '';
    const dir = woDirOf({}), L = dir && WO.links[dir.ip], tls = L && L.show ? L.show.tls : [];
    const q = String(a.tl || '').trim().toLowerCase();
    const tl = q ? tls.find((x) => String(x.id).toLowerCase() === q || String(x.name || '').toLowerCase() === q) : (tls.find((x) => /^main timeline$/i.test(x.name || '')) || tls[0]);
    if (!tl || !L.state) return '';
    return (L.state[tl.id] || { st: 'stop' }).st;
  }
  const TL_COL = { run: '#3fc380', pause: '#f0a020', stop: '#f2555a' };     // playing green, paused orange, stopped red
  function woSync() {
    const devDirs = S.fire.items.filter((i) => i.kind === 'monitor' && i.mode !== 'wo').flatMap((i) => monShown(i).filter((d) => d.kind === 'wodir' && ipOk(d.ip)).map((d) => d.ip));    // the Devices monitor's Hardware status needs the director's data
    const hosts = [...new Set(S.fire.items.filter(isWo).map(woDirOf).filter(Boolean).map((h) => h.ip).concat(woNeededForDeck() ? [(woDirOf({}) || {}).ip].filter(Boolean) : []).concat(devDirs))].sort();
    const sig = hosts.join(',');
    if (sig === WO.sig) return;
    WO.sig = sig; window.native.woWatch(hosts);
  }
  const woLocal = (snap, L) => {                       // playback times -> this window's clock
    const off = Date.now() - (snap.now || Date.now()), st = {};
    for (const [id, v] of Object.entries(snap.state || {})) st[id] = { st: v.st, time: v.time || 0, at: (v.at || 0) + off };
    L.state = st;
  };
  function woPaint(host, full) {
    const now = Date.now();
    for (const it of S.fire.items) {
      if (!isWo(it)) continue;
      const d = woDirOf(it); if (host && (!d || d.ip !== host)) continue;
      const el = fireEl(it.id); if (!el) continue;
      if (!full && el.querySelector('.wlist, .wtv')) { WOTL.tick(el, woModel(it), now); continue; }
      woRedraw(it, el);
    }
  }
  function woRedraw(it, el) {
    el = el || fireEl(it.id); if (!el) return;
    const keep = ['.mlist', '.wtvscroll', '.wtvbody'].map((q) => { const n = $(q, el); return n ? [q, n.scrollTop, n.scrollLeft] : null; }).filter(Boolean);
    const rz = $('.rz', el);
    el.innerHTML = WOTL.html(woModel(it), Date.now()) + (rz ? '<i class="rz"></i>' : '');
    for (const [q, t, l] of keep) { const n = $(q, el); if (n) { n.scrollTop = t; n.scrollLeft = l; } }
  }
  function woOnShow(snap) {
    const L = WO.links[snap.host] || (WO.links[snap.host] = {});
    Object.assign(L, { ok: snap.ok, err: snap.err, via: snap.via, info: snap.info || L.info || null, show: snap.show || L.show || null });
    woLocal(snap, L);
    woPaint(snap.host, true);
    paintMonitors();                                   // the Devices monitors show the director's hardware
    deckTlRefresh();
    if (S.ui.fireEdit && fireSel && isWo(fireItem(fireSel)) && !$('#fireInsp').contains(document.activeElement)) renderFireInsp();
  }
  function deckTlRefresh() {          // timeline status stripes: the picture on the Surface and the keys on the device
    for (const it of S.fire.items) {
      if (it.kind !== 'deck') continue;
      const el = fireEl(it.id); if (!el) continue;
      dkeys(it).forEach((_, i) => {
        const kel = $(`.dkey[data-sub="k${i}"]`, el), v = keyView(it, i); if (!kel || !v) return;
        kel.classList.toggle('tl', !!v.tl);
        if (v.tl) kel.style.setProperty('--tl', TL_COL[v.tl]); else kel.style.removeProperty('--tl');
      });
    }
    deckPaintSoon();
  }
  function woOnState(snap) {
    const L = WO.links[snap.host] || (WO.links[snap.host] = {});
    Object.assign(L, { ok: snap.ok, err: snap.err, via: snap.via });
    woLocal(snap, L);
    woPaint(snap.host, false);
    deckTlRefresh();
  }
  async function woTransport(it, tl, act, time, final = true) {
    const dir = woDirOf(it); if (!dir) { setStatus('No WATCHOUT director set (Devices)', 'err'); return; }
    const t = woModel(it).tls.find((x) => x.id === String(tl)); if (!t) return;
    const r = await window.native.woCmd({ host: dir.ip, id: t.id, act, time });
    if (r && r.ok === false) setStatus(`WATCHOUT ${act} “${t.name}”: ${r.error}`, 'err');
    else if (final) setStatus(`WATCHOUT ${act === 'seek' ? 'jump to ' + WOTL.fmt(time) : act} “${t.name}”`);
  }
  // a click on a data-wa part of a WATCHOUT monitor (Surface ▶ Show)
  // eye in a timeline list: show that timeline in the Timeline inspector(s) (those on this page first); none = open it in the list itself
  function woToInspector(mon, tl) {
    const all = S.fire.items.filter((i) => i.kind === 'tlinsp' && !i.hidden);
    if (!all.length) return false;
    const here = all.filter((i) => i.page === mon.page), targets = here.length ? here : all;
    const dir = woDirOf(mon);
    for (const ti of targets) { ti.tl = String(tl); ti.woDir = dir ? dir.id : ti.woDir; }
    const t = woModel(mon).tls.find((x) => x.id === String(tl));
    renderFire(); scheduleSave();
    setStatus(`Timeline inspector: “${t ? t.name : tl}”`);
    return true;
  }
  function woClick(it, b) {
    if (it.kind === 'monitor' && b.dataset.wa === 'eye' && woToInspector(it, b.dataset.tl)) return;
    const ui = woUi(it.id), m = woModel(it);
    const cmd = WOTL.act(m, b.dataset.wa, b.dataset.tl, b.dataset.fk);
    Object.assign(ui, { view: m.view, zoom: m.zoom, follow: m.follow, fold: m.fold });
    if (cmd) woTransport(it, cmd.tl, cmd.act); else woRedraw(it);
  }
  function tliInspHtml(it) {
    const dirs = S.devices.wo.directors.filter((h) => ipOk(h.ip)), dir = woDirOf(it);
    const L = dir ? WO.links[dir.ip] : null, all = L && L.show ? L.show.tls : [];
    return `
      <div class="mk-head"><h2>Timeline</h2></div>
      ${dirs.length > 1 ? `<label>WATCHOUT director <select data-ff="wodir">${dirs.map((h) => `<option value="${esc(h.id)}"${dir && dir.id === h.id ? ' selected' : ''}>${esc(h.name || 'Director')} · ${esc(h.ip)}</option>`).join('')}</select></label>` : ''}
      <label><select data-ff="tlsel"><option value="">— none: waiting for an eye click —</option>${all.map((t) => `<option value="${esc(t.id)}"${t.id === it.tl ? ' selected' : ''}>${esc((t.path.length ? t.path.join(' ▸ ') + ' ▸ ' : '') + t.name)}</option>`).join('')}${it.tl && !all.some((t) => t.id === it.tl) ? `<option value="${esc(it.tl)}" selected>Timeline ${esc(it.tl)} (not in the show now)</option>` : ''}</select></label>
      <p class="hint">Click the eye next to a timeline in a WATCHOUT timeline list (a Monitor set to WATCHOUT timelines) and it shows here, live: layers, cues with their names, the moving playhead. In ▶ Show you can play, pause and stop it, and drag the playhead to move WATCHOUT to that time. With several inspectors, the eye fills the ones on the same page.</p>
      <div class="mk-head"><h2>Look</h2></div>
      <label>Text size <select data-ff="fsz">${Object.keys(MON_SIZES).map((k) => `<option value="${k}"${it.fsz === k ? ' selected' : ''}>${MON_SIZES[k][0]}</option>`).join('')}</select></label>
      <p class="hint">Not yet tried on a real WATCHOUT system.</p>`;
  }
  function woInspHtml(it) {
    const dirs = S.devices.wo.directors.filter((h) => ipOk(h.ip)), dir = woDirOf(it);
    const L = dir ? WO.links[dir.ip] : null, all = L && L.show ? L.show.tls : [];
    const groups = new Map();                          // one group per folder, in WATCHOUT order
    for (const t of all) { const p = t.path.join(' ▸ '); if (!groups.has(p)) groups.set(p, []); groups.get(p).push(t); }
    let picks = '';
    for (const [p, list] of groups) {
      picks += `<div class="devsub">${esc(p || 'Not in a folder')}</div>`;
      for (const t of list) picks += `<label class="check"><input type="checkbox" data-wotl="${esc(t.id)}"${it.woTls.includes(t.id) ? ' checked' : ''}> ${esc(t.name)} <span class="muted">${esc(t.id)} · ${esc(WOTL.fmt(t.dur))}</span></label>`;
    }
    const f = L && L.show ? L.show.found : null;
    const conn = !dir ? 'No WATCHOUT director in Devices.' : !L ? 'Connecting…' : L.ok ? `Connected to ${esc(dir.name || dir.ip)} (${esc(dir.ip)}:3019)${L.via ? ' · live ' + esc(L.via === 'poll' ? 'by polling' : L.via) : ''}${L.show && L.show.name ? ' · show “' + esc(L.show.name) + '”' : ''}` : esc(L.err || 'not connected');
    return `
      <div class="mk-head"><h2>WATCHOUT director</h2></div>
      ${dirs.length > 1 ? `<label><select data-ff="wodir">${dirs.map((h) => `<option value="${esc(h.id)}"${dir && dir.id === h.id ? ' selected' : ''}>${esc(h.name || 'Director')} · ${esc(h.ip)}</option>`).join('')}</select></label>` : ''}
      <p class="hint${L && !L.ok ? ' err' : ''}">${conn}</p>
      <div class="acts"><button class="btn small" data-fa="devices">Devices…</button></div>
      <div class="mk-head"><h2>Timelines to show</h2><span class="muted">${it.woAll ? all.length : it.woTls.filter((k) => all.some((t) => t.id === k)).length} of ${all.length}</span></div>
      <label><select data-ff="woall"><option value="all"${it.woAll ? ' selected' : ''}>All timelines (new ones appear automatically)</option><option value="pick"${it.woAll ? '' : ' selected'}>Only the timelines I choose</option></select></label>
      ${it.woAll ? '' : (all.length ? `<div class="mpicks">${picks}</div><div class="acts"><button class="btn small" data-fa="wopick" data-v="all">Tick all</button><button class="btn small" data-fa="wopick" data-v="none">Untick all</button></div>` : '<p class="hint">The list fills in once WATCHOUT answers.</p>')}
      <label>Order <select data-ff="wosort"><option value="wo"${it.woSort === 'id' ? '' : ' selected'}>As in WATCHOUT (with its folders)</option><option value="id"${it.woSort === 'id' ? ' selected' : ''}>By timeline ID</option></select></label>
      <div class="mk-head"><h2>Look</h2></div>
      <label>Text size <select data-ff="fsz">${Object.keys(MON_SIZES).map((k) => `<option value="${k}"${it.fsz === k ? ' selected' : ''}>${MON_SIZES[k][0]}</option>`).join('')}</select></label>
      <p class="hint">In ▶ Show: ▶ / ❚❚ plays or pauses a timeline and ■ stops it. The eye opens the live timeline view; ‹ goes back to the list. <b>TOP</b> = always on top, <b>AUTO</b> = autorun (a dashed tag means WATCHOUT did not report it).</p>
      <div class="mk-head"><h2>Check against WATCHOUT</h2></div>
      <p class="hint">${f ? `Found in this show: folders ${f.folders ? 'yes' : 'no'} · always on top ${f.onTop ? 'yes' : 'no'} · autorun ${f.auto ? 'yes' : 'no'}.` : ''} Built from WATCHOUT 7’s published API, not yet tried on a real system. If something is missing, save what WATCHOUT sends and share the file.</p>
      <div class="acts"><button class="btn small" data-fa="woraw"${dir ? '' : ' disabled'}>Save WATCHOUT data…</button></div>`;
  }
  setInterval(() => { if (S.ui.page === 'fire' && !document.hidden && S.fire.items.some(isWo)) woPaint('', false); }, 100);
  WOTL.injectCss();
  window.native.onWoShow(woOnShow); window.native.onWoState(woOnState);
  // ---- nothing selected: the page's own properties (background picture)
  // Page background video: one muted, looping <video> kept across redraws. In a screen frame it sits in the frame box (in the grid);
  // with no frame it fills the visible Surface area (a sticky layer at the top of the scroll area, under the grid).
  // Center / Top left show it at its own size for a 60 px cell, like a picture; Lightness is a see-through layer over it.
  function bgVideo(bg, m, inFrame, scr, k) {
    let host = scr.querySelector(':scope > .fbgvl');
    if (!bg) { if (E.bgVid) { E.bgVid.pause(); E.bgVid.remove(); E.bgVid.removeAttribute('src'); E.bgVid.load(); E.bgVid = null; E.bgVidId = ''; } if (host) host.remove(); return; }
    if (inFrame) { if (host) host.remove(); host = $('#fireGrid .fbgv'); }
    else if (!host) { host = document.createElement('div'); host.className = 'fbgvl'; scr.prepend(host); }
    if (!inFrame) { const w = scr.clientWidth, h = scr.clientHeight; Object.assign(host.style, { width: w + 'px', height: h + 'px', marginBottom: -h + 'px' }); }
    let v = E.bgVid;
    if (!v) { v = E.bgVid = document.createElement('video'); v.className = 'fbgvid'; v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.disablePictureInPicture = true; }
    if (E.bgVidId !== bg.media) { E.bgVidId = bg.media; v.src = mediaUrl(bg.media); }
    const fit = bg.fit === 'stretch' ? 'left:0;top:0;width:100%;height:100%;object-fit:fill'
      : `width:${Math.round(m.w * k)}px;height:${Math.round(m.h * k)}px;object-fit:fill;` + (bg.fit === 'center' ? 'left:50%;top:50%;transform:translate(-50%,-50%)' : 'left:0;top:0');
    v.style.cssText = fit;
    let sh = host.querySelector(':scope > .fbgshade'); if (!sh) { sh = document.createElement('i'); sh.className = 'fbgshade'; host.appendChild(sh); }
    sh.style.background = shadeCol(bg.shade);
    host.prepend(v);
    bgVidSeen();
  }
  // the background video plays only while someone can see it: the Surface is the page showing and the window is not
  // hidden (tray) or minimised. Decoding it behind TC Timeline or a hidden window only cost CPU / GPU during the show.
  function bgVidSeen() {
    const v = E.bgVid; if (!v) return;
    const on = !ENGINE && S.ui.page === 'fire' && E.winSeen !== false;      // the hidden Surface engine (TC Cue) never shows it
    v.autoplay = on;
    if (on) { if (v.paused) v.play().catch(() => { /* not ready yet: autoplay starts it */ }); }
    else if (!v.paused) v.pause();
  }
  function pageInspHtml() {
    const pg = S.fire.pages.find((p) => p.id === curPage()), bg = pg && pg.bg, m = bg && S.fire.media[bg.media];
    return `<div class="ihead">Page · ${esc(pg ? pg.name : '')}</div>
      <div class="mk-head"><h2>Background</h2></div>
      ${m ? `<div class="imgthumb">${isVid(m) ? `<video src="${esc(mediaUrl(bg.media))}" muted playsinline preload="auto"></video>` : `<img src="${esc(mediaUrl(bg.media))}" alt="">`}<small>${isVid(m) ? 'Video · ' : ''}${esc(m.name)} · ${m.w} × ${m.h}</small></div>` : '<p class="hint">No background picture or video on this page.</p>'}
      <div class="acts"><button class="btn small" data-pgbg="pick">${m ? 'Replace…' : '＋ Upload picture or video…'}</button>${m ? '<button class="btn small" data-pgbg="clear">✕ Remove</button>' : ''}</div>
      ${m ? `<label>Fit <select data-pgbg="fit">${Object.keys(BG_FITS).map((k) => `<option value="${k}"${bg.fit === k ? ' selected' : ''}>${BG_FITS[k]}</option>`).join('')}</select></label>
      <label>Blur <span class="rangev"><input type="range" min="0" max="40" step="1" data-pgbg="blur" value="${bg.blur || 0}"><b>${bg.blur || 0}</b></span></label>
      <label title="Left: darker, right: lighter, middle: as the picture is. Double-click to reset">Lightness <span class="rangev"><input type="range" min="-100" max="100" step="1" data-pgbg="shade" value="${bg.shade || 0}"><b>${bg.shade || 0}</b></span></label>
      ${S.fire.pages.length > 1 ? '<div class="acts"><button class="btn small" data-pgbg="all">Use on every page</button></div>' : ''}` : ''}
      <p class="hint">PNG, JPEG, WebP or SVG, or a video (MP4 with H.264 is best: it plays on every PC, Mac and iPad; WebM also works; up to 50 MB, plays muted and loops). Fills the screen frame when one is set (Frame, in the page bar), otherwise the whole Surface area. The picture is saved inside the project file. Center and Top left show it at its own size (it grows and shrinks with the grid).</p>`;
  }
  // the Mode + actions part shared by a button and a text that acts as a button
  function btnBodyHtml(it, deck) {
    return `
        <div class="mk-head"><h2>Mode</h2></div>
        <div class="seg bmode" role="tablist">${[['momentary', 'Momentary'], ['release', 'Release'], ['toggle', 'Toggle']].map(([k, l]) => `<button data-bmode="${k}" class="${it.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <p class="hint">${it.mode === 'momentary' ? 'Fires the commands the moment the button is pressed.' : it.mode === 'release' ? 'Fires the commands when the button is released (slide off to cancel).' : 'Each press alternates between the ON and the OFF value, sent in every command’s value field: OSC arguments, WATCHOUT variable value, Resolume / Hive value or on/off, Hive play mode, PJLink parameter (POWR 1 / 0, AV mute on / off), TCP / UDP text, or {value} in an HTTP URL or body. Actions with an On / Off setting (switcher Freeze, Fade to black, test pattern, console Flash / Blackout) follow the button by themselves, and pairs like Mute / Unmute, Lock / Unlock, Run / Halt or Play / Pause swap with it. For anything else, tick “Different commands for ON and OFF”.'}</p>
        ${it.mode === 'toggle' ? `<label class="check"><input type="checkbox" data-ff="split"${it.split ? ' checked' : ''}> Different commands for ON and OFF <span class="muted">(for example Freeze and Unfreeze)</span></label>
        ${it.split ? `<div class="tstate">Now: <b class="${it.state ? 'on' : ''}">${it.state ? 'ON' : 'OFF'}</b> · next press runs the <b>${it.state ? 'OFF' : 'ON'}</b> commands <button class="btn small" data-fa="treset">Set to OFF</button></div>` : `<div class="grid2"><label>ON value <input type="text" data-ff="tOn" value="${esc(it.tOn)}" spellcheck="false"></label><label>OFF value <input type="text" data-ff="tOff" value="${esc(it.tOff)}" spellcheck="false"></label></div>
        <div class="tstate">Now: <b class="${it.state ? 'on' : ''}">${it.state ? 'ON' : 'OFF'}</b> · next press switches it <b>${it.state ? 'OFF' : 'ON'}</b> <span class="muted">(sends ${esc(it.state ? it.tOff : it.tOn)})</span> <button class="btn small" data-fa="treset">Set to OFF</button></div>`}` : ''}
        ${it.mode === 'toggle' && it.split ? '' : `<div class="mk-head"><h2>${it.mode === 'release' ? 'When released' : 'When pressed'}</h2><span class="muted">${it.actions.length} action${it.actions.length === 1 ? '' : 's'}</span></div>`}
        <label>Quick link to a cue <select data-role="quickcue"><option value="">— choose a cue —</option>${S.cues.map((c, i) => `<option value="${esc(c.id)}">${i + 1}. ${esc(c.name || 'Untitled')}</option>`).join('')}</select></label>
        ${it.mode === 'toggle' && it.split ? `<div class="mk-head"><h2>When switched ON</h2><span class="muted">${it.actions.length} action${it.actions.length === 1 ? '' : 's'}</span></div>
        ${stepsSectionHtml(it.actions, 'No commands yet. Add the commands that switch it ON (for example Freeze), or insert a preset.', { fire: true, deck: !!deck })}
        <div class="mk-head"><h2>When switched OFF</h2><span class="muted">${(it.offActions || []).length} action${(it.offActions || []).length === 1 ? '' : 's'}</span></div>
        ${stepsSectionHtml(it.offActions || [], 'No commands yet. Add the commands that switch it OFF (for example Unfreeze), or insert a preset.', { fire: true, off: true, deck: !!deck })}` : stepsSectionHtml(it.actions, 'No actions yet. Link a cue above, or add WATCHOUT / Resolume / Hive / PJLink / OSC / TCP / UDP / HTTP / transport steps and waits below.', { fire: true, toggle: it.mode === 'toggle', deck: !!deck })}
        <i class="isec-m" data-s="end"></i><div class="acts"><button class="btn gocue" data-fa="test">▶ Fire now</button><button class="btn" data-fa="savepreset">★ Save as preset</button>${deck ? '<button class="btn" data-fa="del">✕ Clear this key</button>' : it.kind === 'text' ? '' : '<button class="btn" data-fa="dup">⧉ Duplicate</button><button class="btn" data-fa="del">✕ Delete</button>'}</div>${companionHtml(it)}
        <datalist id="pjCmds">${PJ_COMMANDS.map((x) => `<option value="${x}"></option>`).join('')}</datalist>`;
  }
  // ---- Text and Graphic elements
  function decoInspHtml(it, pageSel) {
    const sizes = `<div class="grid2">
        <label>Width (cells) <input type="number" min="1" max="${maxW(it)}" data-ff="w" value="${it.w}"></label>
        <label>Height (cells) <input type="number" min="1" max="${maxH(it)}" data-ff="h" value="${it.h}"></label>
        <label title="Distance from the centre (0,0), in cells. Negative = left of it">X <input type="number" step="1" data-ff="px" value="${it.x - ORGC()}"></label>
        <label title="Distance from the centre (0,0), in cells. Negative = above it">Y <input type="number" step="1" data-ff="py" value="${it.y - ORGC()}"></label>
      </div>`;
    const tail = `<i class="isec-m" data-s="design"></i><div class="mk-head"><h2>Layer</h2></div>
      <div class="acts"><button class="btn small" data-fa="front" title="Draw it on top of the other elements">Bring to front</button><button class="btn small" data-fa="back" title="Draw it behind the other elements">Send to back</button></div>
      <p class="hint">${isBtn(it) ? 'This ' + KIND_NAME[it.kind].toLowerCase() + ' works as a button in Show mode and on the remote.' : KIND_NAME[it.kind] + ' elements are only drawn: in Show mode and on the remote, presses go straight through to the buttons and faders under them.'}</p>
      <i class="isec-m" data-s="end"></i><div class="acts"><button class="btn" data-fa="dup">⧉ Duplicate</button><button class="btn" data-fa="del">✕ Delete</button></div>`;
    const vis = `<label class="check"><input type="checkbox" data-ff="visible"${it.hidden ? '' : ' checked'}> Visible</label>`;
    if (it.kind === 'text') {
      const cols = ['#ffffff', '#000000', ...FIRE_COLORS];
      const sw = cols.map((c) => `<button class="swatch${it.color === c ? ' on' : ''}" data-col="${c}" style="background:${c}" title="${c}"></button>`).join('');
      const seg = (key, opts) => `<div class="seg tseg" role="group">${opts.map(([v, l, t]) => `<button data-tset="${key}" data-v="${v}" class="${String(it[key]) === String(v) ? 'on' : ''}" title="${t}">${l}</button>`).join('')}</div>`;
      return `<div class="ihead">Text</div><i class="isec-m" data-s="design"></i>
        <label>Text <textarea data-ff="text" rows="3" spellcheck="false">${esc(it.text)}</textarea></label>
        ${pageSel}${vis}
        <div class="mk-head"><h2>Style</h2></div>
        <div class="grid2 wide-first">
          <label>Font <button type="button" class="fontpick" data-fa="fontpick" title="Choose a font (type to search, ↑ ↓ to try them out)" style="font-family:${fontCss(it.font)}"><span>${esc(it.font || 'Theme font')}</span><i>▾</i></button></label>
          <label>Size <input type="number" min="6" max="400" data-ff="size" value="${it.size}"></label>
        </div>
        <div class="tstyle">
          <div class="seg tseg" role="group"><button data-tset="bold" class="tb${it.bold ? ' on' : ''}" title="Bold"><b>B</b></button><button data-tset="italic" class="ti${it.italic ? ' on' : ''}" title="Italic"><i>I</i></button></div>
          ${seg('align', [['left', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h14"/></svg>', 'Align left'], ['center', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M5 18h14"/></svg>', 'Centre'], ['right', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M10 12h10M6 18h14"/></svg>', 'Align right']])}
          ${seg('valign', [['top', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4h16M8 9h8v6H8z"/></svg>', 'Top'], ['middle', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 9h8v6H8zM4 12h2M18 12h2"/></svg>', 'Middle'], ['bottom', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 20h16M8 9h8v6H8z"/></svg>', 'Bottom']])}
        </div>
        <div class="swatches">${sw}<input type="color" data-ff="color" value="${it.color}" title="Custom colour"></div>
        <p class="hint">The font list shows every text font installed on this PC, each in its own face (symbol and icon fonts are left out). The iPad uses the same font if it has it, otherwise its own.</p>
        <i class="isec-m" data-s="func"></i><div class="mk-head"><h2>Button</h2></div>
        <label class="check" title="In Show mode and on the remote, a tap on this text runs the actions below"><input type="checkbox" data-ff="btn"${it.btn ? ' checked' : ''}> Acts as button</label>
        ${it.btn ? btnBodyHtml(it, null) + '<datalist id="pjCmds">' + PJ_COMMANDS.map((x) => `<option value="${x}"></option>`).join('') + '</datalist>' : '<p class="hint">Tick to make this text press like a button: pick what it does (cue, WATCHOUT, Resolume, OSC…) just like a button.</p>'}
        <i class="isec-m" data-s="design"></i>${sizes}${tail}`;
    }
    const m = S.fire.media[it.media];
    return `<div class="ihead">Graphic</div><i class="isec-m" data-s="design"></i>
      <label>Name <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false"></label>
      ${m ? `<div class="imgthumb"><img src="${esc(mediaUrl(it.media))}" alt=""><small>${esc(m.name)} · ${m.w} × ${m.h}</small></div>` : '<p class="hint">No picture yet.</p>'}
      <div class="acts"><button class="btn small" data-fa="imgpick">${m ? 'Replace picture…' : '＋ Choose picture…'}</button>${m ? '<button class="btn small" data-fa="imgratio" title="Set the height so the box has the picture’s shape">Match picture shape</button>' : ''}</div>${xfCtlHtml(it)}
      ${pageSel}${vis}
      <label>Fit <select data-ff="fit">${Object.keys(IMG_FITS).map((k) => `<option value="${k}"${it.fit === k ? ' selected' : ''}>${IMG_FITS[k]}</option>`).join('')}</select></label>
      <label>Opacity <span class="rangev"><input type="range" min="0" max="100" step="5" data-ff="opacity" value="${it.opacity}"><b>${it.opacity}%</b></span></label>
      <label>Blur <span class="rangev"><input type="range" min="0" max="40" step="1" data-ff="blur" value="${it.blur || 0}"><b>${it.blur || 0}</b></span></label>
      <label class="check" title="Behind everything. In Edit mode clicks and the drag-box go through it, so you can select the elements on top. Select it from the Elements list to change it."><input type="checkbox" data-ff="bg"${it.bg ? ' checked' : ''}> Background</label>
      <i class="isec-m" data-s="func"></i><div class="mk-head"><h2>Button</h2></div>
      <label class="check" title="In Show mode and on the remote, a tap on this graphic runs the actions below"><input type="checkbox" data-ff="btn"${it.btn ? ' checked' : ''}> Acts as button</label>
      ${it.btn ? btnBodyHtml(it, null) + '<datalist id="pjCmds">' + PJ_COMMANDS.map((x) => `<option value="${x}"></option>`).join('') + '</datalist>' : '<p class="hint">Tick to make this graphic press like a button: pick what it does just like a button.</p>'}
      <i class="isec-m" data-s="design"></i><p class="hint">PNG, SVG, JPEG or WebP. The picture is saved inside the project file. Blur softens the picture (Gaussian), e.g. behind buttons.</p>
      ${sizes}${tail}`;
  }
  // ---- font picker (like Word's): a scrolling list of the installed text fonts, each drawn in its own face.
  // Type to search, ↑ ↓ / hover to try a font on the element, Enter or click to keep it, Esc to go back.
  const SYMBOL_NAME = /wingding|webding|dingbat|symbol|marlett|mdl2|fluent icons|assets|emoji|\bicons?\b|bookshelf|reference specialty|mt extra|holo|opensymbol|zapf|fontawesome|font awesome|material/i;
  let FONTS = null;                       // [family names], filled once
  async function isSymbolFont(fd) {       // a font whose character map is the Windows "symbol" one (Wingdings, Webdings, Marlett …)
    try {
      const blob = await fd.blob(), u8 = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
      let base = 0, h = await u8(0, 12);
      if (h.getUint32(0) === 0x74746366) { base = (await u8(12, 16)).getUint32(0); h = await u8(base, base + 12); }     // 'ttcf' collection: first font
      const n = h.getUint16(4), dir = await u8(base + 12, base + 12 + n * 16);
      for (let i = 0; i < n; i++) {
        if (dir.getUint32(i * 16) !== 0x636d6170) continue;                               // 'cmap'
        const off = dir.getUint32(i * 16 + 8), head = await u8(off, off + 4), cnt = head.getUint16(2), rec = await u8(off + 4, off + 4 + cnt * 8);
        let sym = false, uni = false;
        for (let k = 0; k < cnt; k++) { const pl = rec.getUint16(k * 8), en = rec.getUint16(k * 8 + 2); if (pl === 3 && en === 0) sym = true; if ((pl === 3 && (en === 1 || en === 10)) || pl === 0) uni = true; }
        return sym && !uni;
      }
    } catch (_) { /* unreadable: keep it */ }
    return false;
  }
  async function loadFonts() {
    if (FONTS) return FONTS;
    let fams = [];
    try {
      if (window.queryLocalFonts) {
        const by = new Map();
        for (const f of await window.queryLocalFonts()) if (f.family && !by.has(f.family)) by.set(f.family, f);
        let known = {}; try { known = JSON.parse(localStorage.getItem('sc-symfonts') || '{}'); } catch (_) { /* */ }
        for (const [fam, fd] of by) {
          if (SYMBOL_NAME.test(fam) || fam.startsWith('.') || fam.startsWith('@')) continue;
          if (!(fam in known)) known[fam] = await isSymbolFont(fd);
          if (!known[fam]) fams.push(fam);
        }
        try { localStorage.setItem('sc-symfonts', JSON.stringify(known)); } catch (_) { /* */ }
      }
    } catch (_) { fams = []; }
    if (!fams.length) fams = TEXT_FONTS.slice();
    FONTS = Array.from(new Set(fams)).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    return FONTS;
  }
  const recentFonts = () => { try { return JSON.parse(localStorage.getItem('sc-recentfonts') || '[]').filter((f) => typeof f === 'string').slice(0, 6); } catch (_) { return []; } };
  function openFontPicker(btn, it) {
    closeFontPicker();
    const was = it.font, pop = document.createElement('div');
    pop.id = 'fontPop'; pop.className = 'fontpop';
    pop.innerHTML = '<input type="search" class="fp-q" placeholder="Search fonts…" spellcheck="false" aria-label="Search fonts"><div class="fp-list" role="listbox"><div class="fp-msg">Loading fonts…</div></div>';
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(), H = Math.min(420, window.innerHeight - 40);
    Object.assign(pop.style, { left: Math.max(8, Math.min(r.left, window.innerWidth - 300)) + 'px', width: Math.max(260, r.width) + 'px', height: H + 'px', top: (r.bottom + H + 8 < window.innerHeight ? r.bottom + 4 : Math.max(8, r.top - H - 4)) + 'px' });
    const q = $('.fp-q', pop), list = $('.fp-list', pop);
    let rows = [], at = -1;
    const preview = (f) => { const el = $(`#fireGrid .ftext[data-id="${it.id}"]`); if (el) el.style.fontFamily = fontCss(f); };
    const draw = () => {
      const t = q.value.trim().toLowerCase(), all = FONTS || [];
      const hit = all.filter((f) => !t || f.toLowerCase().includes(t)), rec = t ? [] : recentFonts().filter((f) => all.includes(f));
      const row = (f, i) => `<div class="fp-row${f === it.font ? ' cur' : ''}" role="option" data-i="${i}" style="font-family:${fontCss(f)}" title="${esc(f || 'Theme font')}">${esc(f || 'Theme font')}</div>`;
      rows = [...(t ? [] : ['']), ...rec, ...hit];
      let i = 0, html = '';
      if (!t) html += row('', i++);
      if (rec.length) html += '<div class="fp-sec">Recently used</div>' + rec.map((f) => row(f, i++)).join('') + '<div class="fp-sec">All fonts</div>';
      html += hit.map((f) => row(f, i++)).join('');
      list.innerHTML = html || '<div class="fp-msg">No font matches</div>';
      at = t ? (rows.length ? 0 : -1) : rows.indexOf(it.font, it.font ? 1 + rec.length : 0);
      mark(true);
    };
    const mark = (scroll) => {
      $$('.fp-row', list).forEach((n) => n.classList.toggle('on', Number(n.dataset.i) === at));
      const n = $(`.fp-row[data-i="${at}"]`, list);
      if (n && scroll) n.scrollIntoView({ block: 'nearest' });
    };
    const pick = (f) => {
      it.font = cleanFont(f);
      if (it.font) { const rc = [it.font, ...recentFonts().filter((x) => x !== it.font)].slice(0, 6); try { localStorage.setItem('sc-recentfonts', JSON.stringify(rc)); } catch (_) { /* */ } }
      closeFontPicker(true); renderFire(); scheduleSave(); setStatus(`Font: ${it.font || 'theme font'}`);
    };
    pop.cancel = () => { it.font = was; preview(was); };
    q.addEventListener('input', draw);
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault();
        const d = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
        at = clamp(at + d, 0, rows.length - 1); mark(true); if (rows.length) preview(rows[at]);
      } else if (e.key === 'Enter') { e.preventDefault(); if (at >= 0 && rows.length) pick(rows[at]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFontPicker(); }
    });
    list.addEventListener('mouseover', (e) => { const n = e.target.closest('.fp-row'); if (n) { at = Number(n.dataset.i); mark(false); preview(rows[at]); } });
    list.addEventListener('mouseleave', () => preview(was));
    list.addEventListener('mousedown', (e) => e.preventDefault());       // keep the search box focused
    list.addEventListener('click', (e) => { const n = e.target.closest('.fp-row'); if (n) pick(rows[Number(n.dataset.i)]); });
    setTimeout(() => document.addEventListener('pointerdown', pop.outside = (e) => { if (!pop.contains(e.target)) closeFontPicker(); }, true), 0);
    q.focus();
    loadFonts().then(() => { if (pop.isConnected) draw(); });
    if (FONTS) draw();
  }
  function closeFontPicker(kept) {
    const pop = $('#fontPop');
    if (!pop) return;
    if (!kept && pop.cancel) pop.cancel();
    if (pop.outside) document.removeEventListener('pointerdown', pop.outside, true);
    pop.remove();
  }

  function setPageBg(fn) {
    const pg = S.fire.pages.find((p) => p.id === curPage());
    if (!pg) return;
    fn(pg); gcMedia(); renderFire(); scheduleSave();
  }

  let multiKeep = false;
  const MULTI_FIELDS = [
    { k: 'hidden', l: 'Visible', t: 'bool', inv: true }, { k: 'enabled', l: 'Enabled', t: 'bool' },
    { k: 'color', l: 'Colour', t: 'color' }, { k: 'trans', l: 'Transparency % (0 25 50 75 100)', t: 'num', lo: 0, hi: 100 },
    { k: 'w', l: 'Width (cells)', t: 'num', lo: 1 }, { k: 'h', l: 'Height (cells)', t: 'num', lo: 1 },
    { k: 'density', l: 'Density', t: 'sel', opts: () => [['compact', 'Compact'], ['cozy', 'Cozy'], ['airy', 'Airy']] },
    { k: 'fsz', l: 'Text size', t: 'sel', opts: () => Object.entries(MON_SIZES).map(([k, v]) => [k, v[0]]) },
    { k: 'size', l: 'Text size (px)', t: 'num', lo: 6, hi: 400 },
    { k: 'bold', l: 'Bold', t: 'bool' }, { k: 'italic', l: 'Italic', t: 'bool' },
    { k: 'align', l: 'Align', t: 'sel', opts: () => [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] },
    { k: 'valign', l: 'Vertical align', t: 'sel', opts: () => [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']] },
    { k: 'opacity', l: 'Opacity %', t: 'num', lo: 0, hi: 100 }, { k: 'blur', l: 'Blur', t: 'num', lo: 0, hi: 40 },
    { k: 'showValue', l: 'Show value', t: 'bool' },
    { k: 'min', l: 'Minimum', t: 'num', free: true }, { k: 'max', l: 'Maximum', t: 'num', free: true }, { k: 'def', l: 'Start value', t: 'num', free: true },
    { k: 'every', l: 'Check every (s)', t: 'num', lo: 2, hi: 120 }, { k: 'detail', l: 'Show details', t: 'bool' }
  ];
  // ---- guide lines while moving: a line appears when an edge or the centre of what you drag lines up with another element on the
  // page, and a different coloured one when it lines up with the centre of the frame (horizontally or vertically)
  function clearGuides() { $$('#fireGrid .fguide').forEach((n) => n.parentNode && n.parentNode.removeChild(n)); }
  let guideKey = '';                     // the guides showing now: the MX Master taps once each time a new line-up appears
  function paintGuides(movers, cell) {
    try { return paintGuides0(movers, cell); } finally { const k = $$('#fireGrid .fguide').map((n) => n.className + n.style.cssText).sort().join('|'); if (k && k !== guideKey && window.SCHaptic) SCHaptic.tap('snap'); guideKey = k; }
  }
  function paintGuides0(movers, cell) {
    clearGuides();
    const grid = $('#fireGrid'); if (!grid || !movers.length) return;
    const ids = new Set(movers.map((m) => m.id)), eps = 0.01;
    const bb = { x1: Math.min(...movers.map((m) => m.x)), y1: Math.min(...movers.map((m) => m.y)), x2: Math.max(...movers.map((m) => m.x + m.w)), y2: Math.max(...movers.map((m) => m.y + m.h)) };
    const others = S.fire.items.filter((o) => onPage(o) && !ids.has(o.id) && !o.hidden && !o.sub);
    const f = S.fire.frame, frame = f && f.ratio !== 'off' ? { x: f.x, y: f.y, w: f.w, h: f.h } : null;
    const seen = new Set(), add = (cls, x1, y1, x2, y2) => {
      const k = cls + [x1, y1, x2, y2].join(','); if (seen.has(k)) return; seen.add(k);
      const d = document.createElement('i'); d.className = 'fguide ' + cls;
      Object.assign(d.style, { left: x1 * cell + 'px', top: y1 * cell + 'px', width: Math.max(1, (x2 - x1) * cell) + 'px', height: Math.max(1, (y2 - y1) * cell) + 'px' });
      grid.appendChild(d);
    };
    const mx = [bb.x1, (bb.x1 + bb.x2) / 2, bb.x2], my = [bb.y1, (bb.y1 + bb.y2) / 2, bb.y2];
    for (const o of others) {
      const ox = [o.x, o.x + o.w / 2, o.x + o.w], oy = [o.y, o.y + o.h / 2, o.y + o.h];
      for (const a of mx) for (const b of ox) if (Math.abs(a - b) < eps) add('v', a, Math.min(bb.y1, o.y), a, Math.max(bb.y2, o.y + o.h));
      for (const a of my) for (const b of oy) if (Math.abs(a - b) < eps) add('h', Math.min(bb.x1, o.x), a, Math.max(bb.x2, o.x + o.w), a);
    }
    if (frame) {        // lining up with the Screen frame (edges and centre): cyan, instead of pink for other elements
      const fx = [frame.x, frame.x + frame.w / 2, frame.x + frame.w], fy = [frame.y, frame.y + frame.h / 2, frame.y + frame.h];
      for (const a of mx) for (const b of fx) if (Math.abs(a - b) < eps) add('v fc', a, Math.min(frame.y, bb.y1), a, Math.max(frame.y + frame.h, bb.y2));
      for (const a of my) for (const b of fy) if (Math.abs(a - b) < eps) add('h fc', Math.min(frame.x, bb.x1), a, Math.max(frame.x + frame.w, bb.x2), a);
    }
  }
  // ---- Align, Distribute and Gap for several selected elements (like Microsoft Office)
  let alignUndo = null;                  // positions before the last Align / Spacing: [{ id, x, y }]
  let alignGap = '';                     // Spacing value, in grid cells ('' = none: just line up)
  const ALIGN_ICON = {
    left: '<path d="M4 3v18" /><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>',
    hc: '<path d="M12 3v18" /><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
    right: '<path d="M20 3v18" /><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="10" y="14" width="7" height="4" rx="1"/>',
    top: '<path d="M3 4h18" /><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="7" rx="1"/>',
    vc: '<path d="M3 12h18" /><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
    bottom: '<path d="M3 20h18" /><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="10" width="4" height="7" rx="1"/>'
  };
  const ALIGN_NAME = { left: 'Align left', hc: 'Align centre horizontally', right: 'Align right', top: 'Align top', vc: 'Align centre vertically', bottom: 'Align bottom' };
  let alignTo = 'sel';                   // 'sel' = Align to selected objects, 'frame' = Align to the screen frame (like Align to Slide)
  function alignHtml() {
    const btn = (k) => `<button class="btn alg" data-alg="${k}" title="${ALIGN_NAME[k]}" aria-label="${ALIGN_NAME[k]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${ALIGN_ICON[k]}</svg></button>`;
    const fr = S.fire.frame && S.fire.frame.ratio !== 'off';
    return `<div class="lbl">Align</div>
      <div class="algrow">${['left', 'hc', 'right', 'top', 'vc', 'bottom'].map(btn).join('')}</div>
      <label>Align to <select data-algto><option value="sel"${alignTo === 'sel' || !fr ? ' selected' : ''}>Selected elements</option><option value="frame"${fr ? (alignTo === 'frame' ? ' selected' : '') : ' disabled'}>Screen frame${fr ? '' : ' (set a Frame first)'}</option></select></label>
      <div class="lbl">Distribute</div>
      <div class="algrow"><button class="btn" data-alg="distx" title="Equal gaps from left to right (needs 3 or more)">↔ Horizontally</button><button class="btn" data-alg="disty" title="Equal gaps from top to bottom (needs 3 or more)">↕ Vertically</button></div>
      <div class="lbl">Set the gap <small>(cells)</small></div>
      <div class="algrow"><input type="number" data-algv min="0" max="40" step="${1 / gridN()}" value="${alignGap === '' ? 1 : alignGap}" title="Space between elements, in grid cells">
        <button class="btn" data-alg="rowgap" title="Line them up in a row from the leftmost one, with this gap">↔ In a row</button><button class="btn" data-alg="colgap" title="Stack them in a column from the top one, with this gap">↕ In a column</button></div>
      <div class="algrow"><button class="btn" data-alg="undo"${alignUndo ? '' : ' disabled'} title="Undo the last align / distribute (Ctrl+Z)">Undo</button></div>`;
  }
  // Works like Microsoft Office. left | hc | right | top | vc | bottom line the elements up to the edges / centre of the whole selection
  // (or of the screen frame). distx | disty: the two outermost stay and the ones between get equal gaps.
  // rowgap | colgap (gap in cells): elements sit one after the other in their current order, starting where the first one is, with that gap.
  // Locked elements are never moved. Returns false when nothing changed.
  function fireAlign(act, gap) {
    const items = multiIds().map(fireItem).filter(Boolean);
    const f = S.fire.frame, useFrame = alignTo === 'frame' && f && f.ratio !== 'off';
    if (items.length < 2 && !(useFrame && items.length)) return false;
    const n = gridN(), max = 120 * n, before = items.map((i) => ({ id: i.id, x: i.x, y: i.y }));
    const put = (it, x, y) => { if (it.locked) return; it.x = clamp(Math.round(x), 0, max); it.y = clamp(Math.round(y), 0, max); };
    const B = useFrame ? { x1: f.x, y1: f.y, x2: f.x + f.w, y2: f.y + f.h }
      : { x1: Math.min(...items.map((i) => i.x)), y1: Math.min(...items.map((i) => i.y)), x2: Math.max(...items.map((i) => i.x + i.w)), y2: Math.max(...items.map((i) => i.y + i.h)) };
    if (act === 'left') items.forEach((i) => put(i, B.x1, i.y));
    else if (act === 'right') items.forEach((i) => put(i, B.x2 - i.w, i.y));
    else if (act === 'hc') items.forEach((i) => put(i, (B.x1 + B.x2) / 2 - i.w / 2, i.y));
    else if (act === 'top') items.forEach((i) => put(i, i.x, B.y1));
    else if (act === 'bottom') items.forEach((i) => put(i, i.x, B.y2 - i.h));
    else if (act === 'vc') items.forEach((i) => put(i, i.x, (B.y1 + B.y2) / 2 - i.h / 2));
    else if (act === 'distx' || act === 'disty') {
      const row = act === 'distx', order = items.slice().sort((a, b) => (row ? a.x - b.x : a.y - b.y));
      if (order.length < 3) return false;
      const len = (i) => (row ? i.w : i.h), first = order[0], last = order[order.length - 1];
      const span = (row ? last.x + last.w - first.x : last.y + last.h - first.y), total = order.reduce((s, i) => s + len(i), 0), gg = (span - total) / (order.length - 1);
      let p = (row ? first.x : first.y) + len(first) + gg;
      for (const i of order.slice(1, -1)) { if (row) put(i, p, i.y); else put(i, i.x, p); p += len(i) + gg; }
    } else if (act === 'rowgap' || act === 'colgap') {
      const row = act === 'rowgap', g = Math.max(0, Number(gap) || 0) * n, order = items.slice().sort((a, b) => (row ? a.x - b.x : a.y - b.y));
      let p = row ? order[0].x : order[0].y;
      for (const i of order) { if (row) put(i, p, i.y); else put(i, i.x, p); p += (row ? i.w : i.h) + g; }
    } else return false;
    if (!items.some((i, k) => i.x !== before[k].x || i.y !== before[k].y)) return false;
    alignUndo = before;
    renderFire(); scheduleSave();
    return true;
  }
  function fireAlignUndo() { return doUndo(false); }   // the Align "Undo" button uses the shared undo
  const multiFields = (items) => MULTI_FIELDS.filter((f) => items.every((i) => i[f.k] !== undefined));
  function multiInspHtml(items) {
    const kinds = [...new Set(items.map((i) => KIND_NAME[i.kind]))].join(', ');
    const rows = multiFields(items).map((f) => {
      const vals = items.map((i) => (f.inv ? !i[f.k] : i[f.k])), same = vals.every((v) => v === vals[0]), v = vals[0];
      if (f.t === 'bool') return `<label class="check"><input type="checkbox" data-mm="${f.k}"${same ? (v ? ' checked' : '') : ' data-ind="1"'}> ${f.l}</label>`;
      if (f.t === 'color') return `<div class="lbl">${f.l}</div><div class="swatches">${FIRE_COLORS.map((c) => `<button class="swatch${same && v === c ? ' on' : ''}" data-mmcol="${c}" style="background:${c}" title="${c}"></button>`).join('')}<input type="color" data-mm="color" value="${same ? v : '#3b8eea'}" title="Custom colour"></div>`;
      if (f.t === 'sel') return `<label>${f.l} <select data-mm="${f.k}">${same ? '' : '<option value="" selected>— mixed —</option>'}${f.opts().map(([o, n]) => `<option value="${o}"${same && v === o ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
      return `<label>${f.l} <input type="number" data-mm="${f.k}" value="${same ? v : ''}" placeholder="${same ? '' : 'mixed'}"${f.lo !== undefined ? ` min="${f.lo}"` : ''}${f.hi !== undefined ? ` max="${f.hi}"` : ''}${f.free ? ' step="any"' : ''}></label>`;
    }).join('');
    return `<div class="ihead">${items.length} elements selected</div>
      <p class="hint">${esc(kinds)}. Ctrl / Shift + click adds or removes an element. Only properties that every selected element has are shown; changes apply to all of them. Drag one to move them together.</p>
      ${(S.fire.folders || []).some((f) => f.page === curPage()) ? `<label>Folder <select data-mmfolder><option value="" selected>— move all to… —</option><option value="none">— none (out of folders) —</option>${(S.fire.folders || []).filter((f) => f.page === curPage()).map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>` : ''}
      <div class="multigrid">${alignHtml()}${rows}</div>
      <div class="acts"><button class="btn" data-mmact="one">Select only the first</button><button class="btn" data-mmact="del">✕ Remove ${items.length}</button></div>`;
  }
  // Properties of an element in two folding sections, Design (look, size, place) and Function (what it does). The HTML marks where each
  // part starts with an <i class="isec-m"> marker; parts marked "end" (Duplicate / Delete…) stay below both.
  // Both start folded for every element (Edgar 2026-12-13); a card you open stays open for that element while the app runs.
  const isecOpen = new Set();
  function inspSections(el) {
    const id = fireSel || '';
    const marks = $$(':scope > .isec-m', el); if (!marks.length) return;
    const sec = {}, mk = (k, title) => { const d = document.createElement('details'); d.className = 'isec'; d.dataset.isec = k; d.open = isecOpen.has(id + '|' + k);
      d.innerHTML = `<summary>${title}</summary><div class="isec-body"></div>`; d.addEventListener('toggle', () => { if (d.open) isecOpen.add(id + '|' + k); else isecOpen.delete(id + '|' + k); }); return d; };
    let into = null;
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 1 && n.classList.contains('isec-m')) {
        const k = n.dataset.s;
        if (k === 'end') into = null;
        else { if (!sec[k]) { sec[k] = mk(k, k === 'design' ? 'Design' : 'Function'); n.before(sec[k]); } into = sec[k].lastChild; }
        n.remove(); continue;
      }
      if (into) into.appendChild(n);
    }
  }
  function renderFireInsp() { renderFireInsp0(); const el = $('#fireInsp'); if (el) inspSections(el); }
  function renderFireInsp0() {
    if ($('#fontPop') && !(fireSel && fireItem(fireSel) && fireItem(fireSel).kind === 'text')) closeFontPicker();
    const el = $('#fireInsp');
    const it = S.ui.fireEdit && fireSel ? fireItem(fireSel) : null;
    $('#fireInspDock').classList.toggle('hidden', !S.ui.fireEdit);
    if (!S.ui.fireEdit) return;
    if (multiIds().length > 1) { const ae = document.activeElement; if (multiKeep || (ae && el.contains(ae) && /^(INPUT|SELECT)$/.test(ae.tagName) && ae.type !== 'checkbox')) return; el.innerHTML = multiInspHtml(multiIds().map(fireItem)); $$('[data-ind]', el).forEach((c) => { c.indeterminate = true; }); return; }
    if (!it) { el.innerHTML = pageInspHtml() + '<div class="empty">Select an element to edit it.<br><br>Drag to move · drag the corner to resize.</div>'; return; }
    const pageSel = !it.sub && S.fire.pages.length > 1 ? `<label>Page <select data-ff="page">${S.fire.pages.map((p) => `<option value="${esc(p.id)}"${p.id === it.page ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : '';
    const myFolders = (S.fire.folders || []).filter((f) => f.page === it.page);
    const folderSel = !it.sub && it.kind !== 'deck' && myFolders.length ? `<label>Folder <select data-ff="folder"><option value="">— none —</option>${myFolders.map((f) => `<option value="${esc(f.id)}"${f.id === it.folder ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>` : '';
    if (it.kind === 'deck') { el.innerHTML = deckInspHtml(it) + pageSel; return; }
    if (isDeco(it)) { el.innerHTML = decoInspHtml(it, pageSel); return; }
    const sw = FIRE_COLORS.map((c) => `<button class="swatch${it.color === c ? ' on' : ''}" data-col="${c}" style="background:${c}" title="${c}"></button>`).join('');
    const deck = it.sub ? deckOf(it) : null;
    if (deck && it.link) { el.innerHTML = subHeadHtml(it, deck) + linkedSubHtml(it, deck); return; }
    if (deck && it.nav) { el.innerHTML = subHeadHtml(it, deck) + navKeyHtml(it, deck, sw); return; }
    const common = deck ? subHeadHtml(it, deck) + `
      <label>Label <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false"${it.sub === 'key' ? ' placeholder="text on the key"' : ''}></label>
      <div class="swatches">${sw}<input type="color" data-ff="color" value="${it.color}" title="Custom colour"></div>` : `
      <div class="ihead">${KIND_NAME[it.kind]}</div>
      <label>Label <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false"></label>
      ${pageSel}${folderSel}
      <div class="grid2">
        <label class="check"><input type="checkbox" data-ff="visible"${it.hidden ? '' : ' checked'}> Visible</label>
        <label class="check"><input type="checkbox" data-ff="enabled"${it.enabled ? ' checked' : ''}> Enabled</label>
        <label class="check" title="A locked element cannot be dragged or resized by accident"><input type="checkbox" data-ff="locked"${it.locked ? ' checked' : ''}> Locked</label>
      </div>
      <i class="isec-m" data-s="design"></i><div class="swatches">${sw}<input type="color" data-ff="color" value="${it.color}" title="Custom colour"></div>
      ${it.trans !== undefined ? `<label title="How see-through the element is: 0 = solid, 100 = invisible. Snaps to 0 / 25 / 50 / 75 / 100">Transparency <span class="rangev"><input type="range" min="0" max="100" step="25" list="transTicks" data-ff="trans" value="${it.trans}"><b>${it.trans}%</b></span><datalist id="transTicks"><option value="0"></option><option value="25"></option><option value="50"></option><option value="75"></option><option value="100"></option></datalist></label>` : ''}
      ${iconPickHtml(it)}
      ${['button', 'macro', 'slider', 'knob', 'icon'].includes(it.kind) ? `<label title="Where the label is drawn: on the button, or outside it above / below">Label position <select data-ff="lpos"><option value=""${it.lpos ? '' : ' selected'}>Inside</option><option value="top"${it.lpos === 'top' ? ' selected' : ''}>Above the button</option><option value="bottom"${it.lpos === 'bottom' ? ' selected' : ''}>Below the button</option></select></label><div class="grid2">${it.kind === 'button' || it.kind === 'macro' ? `<label title="Label text size, % of the button height (this element only)">Label size % <input type="number" min="5" max="40" data-ff="lsz" value="${it.lsz || 15}"></label><label title="Icon size, % of the button height (this element only)">Icon size % <input type="number" min="20" max="100" data-ff="isz" value="${it.isz || 60}"></label>` : ''}<label title="Gap between button and an outside label, % of the button height">Label gap % <input type="number" min="0" max="15" data-ff="lpd" value="${it.lpd !== undefined ? it.lpd : 3}"></label></div>` : ''}${it.kind === 'button' || it.kind === 'macro' ? `<label class="check" title="A small line under the label naming what the button runs (device, cue, buttons it presses)"><input type="checkbox" data-ff="showSub"${it.showSub ? ' checked' : ''}> Show what it runs</label>` : ''}
      <div class="grid2">
        <label>Width (cells) <input type="number" min="1" max="${maxW(it)}" data-ff="w" value="${it.w}"></label>
        <label>Height (cells) <input type="number" min="1" max="${maxH(it)}" data-ff="h" value="${it.h}"></label>
        <label title="Distance from the centre (0,0), in cells. Negative = left of it">X <input type="number" step="1" data-ff="px" value="${it.x - ORGC()}"></label>
        <label title="Distance from the centre (0,0), in cells. Negative = above it">Y <input type="number" step="1" data-ff="py" value="${it.y - ORGC()}"></label>
      </div>
      <div class="presets">${Object.keys(SIZE_PRESETS).map((k) => `<button class="btn small" data-size="${k}"${it.w === SIZE_PRESETS[k][0] * gridN() && it.h === SIZE_PRESETS[k][1] * gridN() ? ' title="current size"' : ''}>${k} ${SIZE_PRESETS[k][0]}×${SIZE_PRESETS[k][1]}</button>`).join('')}</div>`;
    const foot = '<i class="isec-m" data-s="end"></i>' + (deck ? `<div class="acts"><button class="btn" data-fa="del">✕ Clear this ${it.sub === 'key' ? 'key' : 'knob'}</button></div>` : `<div class="acts"><button class="btn" data-fa="dup">⧉ Duplicate</button><button class="btn" data-fa="del">✕ Delete</button></div>`) + companionHtml(it);
    if (it.kind === 'macro') {
      const btns = S.fire.items.filter((b) => isBtn(b));
      const rows = it.targets.map((t, n) => {
        const b = fireItem(t.id);
        return `<div class="mtrow${t.on ? '' : ' off'}${b && !b.enabled ? ' dis' : ''}" data-n="${n}">
          <label class="check"><input type="checkbox" data-mt="on"${t.on ? ' checked' : ''} title="Include this button"></label>
          <b>${n + 1}</b><i class="fdot" style="background:${b ? b.color : 'transparent'}"></i>
          <span class="fname">${b ? esc(b.label || 'Button') : '<span class="muted">(deleted button)</span>'}</span>
          ${b && !b.enabled ? '<small class="fkind">disabled</small>' : b && b.hidden ? '<small class="fkind">hidden</small>' : ''}
          <span class="spacer"></span>
          <button class="ibtn" data-mt="up" title="Move up">↑</button><button class="ibtn" data-mt="down" title="Move down">↓</button><button class="ibtn" data-mt="del" title="Remove">✕</button>
        </div>`;
      }).join('');
      el.innerHTML = common + `<i class="isec-m" data-s="func"></i>
        <div class="mk-head"><h2>Run</h2></div>
        <div class="seg bmode" role="tablist">${[['seq', 'One after another'], ['all', 'All at once']].map(([k, l]) => `<button data-mrun="${k}" class="${it.run === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${it.run === 'seq' ? `<label>Gap between buttons (ms) <input type="number" min="0" data-ff="gap" value="${it.gap}"></label>` : ''}
        <p class="hint">${it.run === 'seq' ? 'Presses each button in order and waits for its actions (and waits) to finish before the next one.' : 'Presses every button at the same moment; each runs its own actions.'} Disabled buttons are skipped. Hidden buttons still run.</p>
        <div class="mk-head"><h2>Buttons to press</h2><span class="muted">${it.targets.length}</span></div>
        <div class="mtlist">${rows || '<div class="muted pad">No buttons yet. Add Surface buttons below.</div>'}</div>
        <div class="addrow">
          <select data-role="macroAdd" aria-label="Button to add"><option value="">${btns.length ? 'Add a button…' : 'Add some Surface buttons first'}</option>${btns.map((b) => `<option value="${esc(b.id)}">${esc(b.label || 'Button')}${S.fire.pages.length > 1 ? ' · ' + esc(pageName(b.page)) : ''}</option>`).join('')}</select>
          ${btns.length ? '<button class="btn small" data-fa="macroall">＋ All buttons</button>' : ''}
        </div>
        <i class="isec-m" data-s="end"></i><div class="acts"><button class="btn gocue" data-fa="test">▶ Fire now</button><button class="btn" data-fa="dup">⧉ Duplicate</button><button class="btn" data-fa="del">✕ Delete</button></div>`;
    } else if (it.kind === 'monitor') {
      el.innerHTML = common + '<i class="isec-m" data-s="func"></i>' + monInspHtml(it) + foot;
    } else if (it.kind === 'tlinsp') {
      el.innerHTML = common + '<i class="isec-m" data-s="func"></i>' + tliInspHtml(it) + foot;
    } else if (it.kind === 'button' || it.kind === 'icon') {
      el.innerHTML = common + (it.kind === 'icon' ? xfCtlHtml(it) : '') + '<i class="isec-m" data-s="func"></i>' + btnBodyHtml(it, deck);
    } else {
      const T = it.target;
      const opt = (map, v) => Object.keys(map).map((k) => `<option value="${esc(k)}"${String(v) === String(k) ? ' selected' : ''}>${esc(map[k])}</option>`).join('');
      const dest = (() => {
        try {
          if (T === 'wo') { const d = liveHosts(S.devices.wo.directors); if (!d.length) throw new Error('No WATCHOUT director set'); return { ok: true, text: `→ ${d.map(hostName).join(', ')} · ${S.devices.wo.proto === 'http' ? 'HTTP 3019' : 'WO6 · UDP 3040'}` }; }
          if (T === 'res') return { ok: true, text: `→ ${resHosts().map(hostName).join(', ')} · OSC ${S.devices.res.port}` };
          if (T === 'hive') return { ok: true, text: `→ ${hiveHosts(it.hiveDev).map(hostName).join(', ')} · OSC ${S.devices.hive.port}` };
          if (T === 'vmix') return { ok: true, text: `→ ${vmixHosts().map(hostName).join(', ')} · TCP ${S.devices.vmix.port}` };
          if (T === 'stw') return { ok: true, text: `→ ${stwHosts().map(hostName).join(', ')} · OSC ${S.devices.stw.port}` };
          if (T === 'mil') return { ok: true, text: `→ ${milHosts().map(hostName).join(', ')} · OSC ${S.devices.mil.port}` };
          if (T === 'lx') { const M = LX_MODELS[it.lxModel]; return { ok: true, text: `→ ${lxTargets({ model: it.lxModel, dev: it.lxDev }).map(hostName).join(', ')} · ${M.via}` }; }
          if (T === 'comp') { const c = compConn(it.compConn); if (!c) throw new Error('Choose a Companion connection'); if (!c.on) throw new Error(`${c.label || 'That connection'} is switched off in Devices`); const a = compFaderAct(it); return { ok: !!a, text: a ? `→ ${c.label || 'Companion'} · ${a.name} · ${a.label} ${a.min}–${a.max}` : 'Choose an action' }; }
        } catch (err) { return { ok: false, text: err.message }; }
        return null;
      })();
      const lxF = LX_FADER[(LX_MODELS[it.lxModel] || LX_MODELS.ma3).fam] || {}, lxPaged = it.lxAct === 'exec' || (it.lxAct === 'fader' && /^ma[23]$/.test(it.lxModel));
      const targetHtml = T === 'lx' ? `
        <label>Console <select data-ff="lxModel">${opt(Object.fromEntries(Object.entries(LX_MODELS).map(([k, m]) => [k, m.name])), it.lxModel)}</select></label>
        <label>Send to <select data-ff="lxDev">${opt(Object.assign({ '*': `All ${LX_MODELS[it.lxModel].short} consoles` }, ...lxOf(it.lxModel).map((d) => ({ [d.id]: hostName(d) }))), it.lxDev)}</select></label>
        <label>Level <select data-ff="lxAct">${opt(lxF, it.lxAct)}</select></label>
        ${it.lxAct === 'gm' ? '' : `<div class="grid2">${lxPaged ? `<label>${it.lxAct === 'exec' ? 'Execute page' : 'Page'} <input type="number" min="1" data-ff="lxPage" value="${it.lxPage}"></label>` : ''}<label>${{ ma2: 'Executor', ma3: 'Executor', mq: it.lxAct === 'exec' ? 'Item' : 'Playback', titan: 'Playback (user number)', onyx: 'Cue list' }[(LX_MODELS[it.lxModel] || LX_MODELS.ma3).fam]} <input type="number" min="1" data-ff="lxNum" value="${it.lxNum}"></label></div>`}
        <p class="hint">Level in % (0–100), the same command as the console’s Level action in a button. While you move it, Show Captain sends the newest value as soon as the console has taken the last one, and always the final value.</p>`
        : T === 'comp' ? `
        <label>Connection <select data-ff="compConn">${opt(Object.assign({ '': '— choose —' }, ...S.devices.comp.conns.map((c) => ({ [c.id]: c.label || 'Connection' }))), it.compConn)}</select></label>
        <label>Action <select data-ff="compAct">${opt(Object.assign({ '': compFaderActs(it.compConn).length ? '— choose —' : 'No action with a number range' }, ...compFaderActs(it.compConn).map((a) => ({ [a.id]: a.name }))), it.compAct)}</select></label>
        <p class="hint">Only actions with one number setting that has a minimum and maximum are listed; their other settings keep the module’s defaults. Found automatically from the module, <b>not hand-checked</b>: try it before the show. Up to 20 updates a second while moving, always the final value.</p>`
        : T === 'osc' ? `
        <div class="grid2 wide-first"><label>Host / IP <input type="text" data-ff="host" value="${esc(it.host)}" spellcheck="false"></label><label>Port <input type="number" min="1" max="65535" data-ff="port" value="${it.port}"></label></div>
        <label>Address <input type="text" data-ff="address" value="${esc(it.address)}" spellcheck="false"></label>`
        : T === 'wo' ? `
        <label>Variable (input) name <input type="text" data-ff="woKey" value="${esc(it.woKey)}" spellcheck="false" placeholder="as named in WATCHOUT"></label>
        <label>Fade time (ms) <input type="number" min="0" data-ff="woFade" value="${it.woFade}"></label>
        <p class="hint">Each move sets the variable, gliding to the new value over the fade time.</p>`
        : T === 'res' ? `
        <label>Parameter <select data-ff="resAct">${opt(RES_FADER, it.resAct)}</select></label>
        <div class="grid2">
          ${/^(clip|lay)/.test(it.resAct) ? `<label>Layer <input type="number" min="1" data-ff="resLayer" value="${it.resLayer}"></label>` : ''}
          ${/^clip/.test(it.resAct) ? `<label>Clip (column) <input type="number" min="1" data-ff="resClip" value="${it.resClip}"></label>` : ''}
          ${/^grp/.test(it.resAct) ? `<label>Group <input type="number" min="1" data-ff="resGroup" value="${it.resGroup}"></label>` : ''}
        </div>
        <p class="hint">Resolume takes 0–1 for the full range of the parameter.</p>`
        : T === 'vmix' ? `
        <label>Parameter <select data-ff="vmixAct">${opt(VMIX_FADER, it.vmixAct)}</select></label>
        ${it.vmixAct === 'volume' ? `<label>Input (number, name or key) <input type="text" data-ff="vmixInput" value="${esc(it.vmixInput)}" spellcheck="false" placeholder="e.g. 1"></label>` : ''}
        <p class="hint">${it.vmixAct === 'tbar' ? 'Moves the vMix T-bar: 0 = A, 255 = B. Reaching the end completes the transition, like the real T-bar.' : 'Volume in vMix’s 0–100 scale. While you move it, Show Captain sends up to 20 updates a second, and always the final value.'}</p>`
        : T === 'stw' ? `
        <label>Parameter <select data-ff="stwAct">${opt(STW_FADER, it.stwAct)}</select></label>
        ${it.stwAct === 'dvolume' ? `<label>Display number <input type="text" data-ff="stwDisplay" value="${esc(it.stwDisplay)}" spellcheck="false" placeholder="1 = Display 1"></label>` : ''}
        <p class="hint">StageWall takes 0–1 (0 = silent, 1 = full).</p>`
        : T === 'mil' ? `
        <label>Parameter <select data-ff="milAct">${opt(MIL_FADER, it.milAct)}</select></label>
        ${['opacity', 'mspeed'].includes(it.milAct) ? `<label>Layer name <input type="text" data-ff="milLayer" value="${esc(it.milLayer)}" spellcheck="false" placeholder="empty = the layer selected in Millumin"></label>` : ''}
        <p class="hint">${it.milAct === 'mspeed' ? 'Media speed: 1 = normal, 0.5 = half, 2 = double.' : 'Millumin takes 0–1 (0 = off, 1 = full).'}</p>`
        : `
        <label>Send to <select data-ff="hiveDev">${opt(hiveDevOpts(), it.hiveDev)}</select></label>
        <label>Parameter <select data-ff="hiveAct">${opt(HIVE_FADER, it.hiveAct)}</select></label>
        ${['mix', 'master'].includes(it.hiveAct) ? '' : `<label>Layer <select data-ff="hiveLayer"><option value="1"${it.hiveLayer === 1 ? ' selected' : ''}>Layer 1</option><option value="2"${it.hiveLayer === 2 ? ' selected' : ''}>Layer 2</option></select></label>`}
        <p class="hint">${it.hiveAct === 'mix' ? 'Crossfades layer 1 → layer 2 (0 = all layer 1, 1 = all layer 2).' : it.hiveAct === 'volume' ? 'Volume in % (0–100).' : 'Hive takes 0–1; many parameters sit at 0.5 when unchanged.'}</p>`;
      el.innerHTML = common + `<i class="isec-m" data-s="func"></i>
        <div class="mk-head"><h2>Sends to</h2></div>
        <label title="Fills in the settings below for a common fader / knob job">Preset <select data-ff="fpreset"><option value="" selected>Choose a preset…</option>${S.devices.comp.conns.filter((c) => c.on).map((c) => [c, compFaderActs(c.id)]).filter(([, l]) => l.length).map(([c, l]) => `<optgroup label="From Companion · ${esc(c.label || 'Connection')} (found automatically)">${l.map((a) => `<option value="c|${encodeURIComponent(c.id)}|${encodeURIComponent(a.id)}">${esc((c.label || 'Companion') + ' · ' + a.name)}</option>`).join('')}</optgroup>`).join('')}${FADER_PRESETS.map(([g, l], gi) => (!faderPresetHas(g) ? '' : `<optgroup label="${esc(g)}">${l.map(([n], i) => `<option value="${gi}.${i}">${esc(g + ' · ' + n)}</option>`).join('')}</optgroup>`)).join('')}${FADER_PRESETS.some(([g]) => faderPresetHas(g)) || S.devices.comp.conns.some((c) => c.on && compFaderActs(c.id).length) ? '' : '<option value="" disabled>Add a media server or lighting console in Devices to see presets</option>'}</select></label>
        <label><select data-ff="target">${opt({ osc: 'OSC message (any device)', wo: 'WATCHOUT variable', res: 'Resolume parameter', hive: 'Hive parameter', vmix: 'vMix (volume / T-bar)', mil: 'Millumin parameter', stw: 'StageWall volume', lx: 'Lighting console level', comp: 'Companion module action' }, T)}</select></label>
        ${dest ? `<div class="sdev${dest.ok ? '' : ' bad'}"><span>${esc(dest.text)}</span><button class="linkbtn" data-fa="devices">Devices…</button></div>` : ''}
        ${targetHtml}
        ${it.kind === 'slider' ? `<label title="Two way: the fader rests in the middle at 0 and goes to minus on the left (or bottom) and plus on the right (or top)">Fader type <select data-ff="bipolar"><option value="0"${it.bipolar ? '' : ' selected'}>One way (minimum to maximum)</option><option value="1"${it.bipolar ? ' selected' : ''}>Two way (centre is 0)</option></select></label>` : ''}
        ${it.bipolar ? `<label title="The fader goes from minus this value on the left to plus this value on the right">Range ± <input type="number" step="any" min="0" data-ff="range" value="${it.max}"></label>` : `<div class="grid2">
          <label>Minimum <input type="number" step="any" data-ff="min" value="${it.min}"></label>
          <label>Maximum <input type="number" step="any" data-ff="max" value="${it.max}"></label>
        </div>`}
        <div class="grid2">
          ${T === 'osc' ? `<label>Value type <select data-ff="type"><option value="f"${it.type === 'f' ? ' selected' : ''}>Float (0.5)</option><option value="i"${it.type === 'i' ? ' selected' : ''}>Integer (50)</option></select></label>` : ''}
          <label title="Where it starts, and where a double-click (or double-tap on the remote) and a Reset faders command bring it back to">Default value <input type="number" step="any" data-ff="def" value="${it.def}"></label>
        </div>
        ${it.kind === 'knob' ? `<div class="grid2">
          <label>Behaviour <select data-ff="wrap"><option value="0"${it.wrap ? '' : ' selected'}>Min–max (stops at the ends)</option><option value="1"${it.wrap ? ' selected' : ''}>Circular (wraps round)</option></select></label>
          <label>Send <select data-ff="onRelease"><option value="0"${it.onRelease ? '' : ' selected'}>While turning</option><option value="1"${it.onRelease ? ' selected' : ''}>On release only</option></select></label>
        </div>
        ${it.sub === 'dial' ? `<label>Clicks for the full range <input type="number" min="4" max="2000" data-ff="ticks" value="${it.ticks}"></label>
        <label>Acceleration <select data-ff="accel">${DECK_ACCEL.map((a) => `<option value="${a}"${it.accel === a ? ' selected' : ''}>${a === 1 ? 'Off (every click = 1 step)' : 'Up to ' + a + '× when turned fast'}</option>`).join('')}</select></label>
        <p class="hint">Each click of the Stream Deck knob moves the value by 1/${it.ticks} of the range. Pushing the knob (or tapping the touch strip above it) runs the commands below, or jumps back to the reset value when there are none.</p>
        <div class="mk-head"><h2>When pushed</h2><span class="muted">${it.actions.length} action${it.actions.length === 1 ? '' : 's'}</span></div>
        ${stepsSectionHtml(it.actions, 'No commands: pushing the knob jumps back to the reset value.', { fire: true, deck: !!it.sub })}` : `<label class="check"><input type="checkbox" data-ff="centerBtn"${it.centerBtn ? ' checked' : ''}> Centre button (shows ↻ circular / ↔ min–max; press it to switch)</label>
        <label class="check"><input type="checkbox" data-ff="showValue"${it.showValue ? ' checked' : ''}> Show the value</label>
        <p class="hint">Drag up / down (or scroll) to turn it; hold Shift for fine steps. Double-click to jump back to the reset value.</p>`}` : `<div class="grid2">
          <label>Orientation <select data-ff="orient"><option value="auto"${it.orient === 'auto' ? ' selected' : ''}>Auto (follows size)</option><option value="h"${it.orient === 'h' ? ' selected' : ''}>Always horizontal</option><option value="v"${it.orient === 'v' ? ' selected' : ''}>Always vertical</option></select></label>
          <label>Send <select data-ff="onRelease"><option value="0"${it.onRelease ? '' : ' selected'}>While dragging</option><option value="1"${it.onRelease ? ' selected' : ''}>On release only</option></select></label>
        </div>
        <label class="check"><input type="checkbox" data-ff="showValue"${it.showValue ? ' checked' : ''}> Show the value on the slider</label>
        <p class="hint">The fader turns vertical when you make it taller than wide, and horizontal when wider. Double-click a slider in Show mode to jump back to its reset value.</p>`}` + foot;
    }
  }

  // ---- sending
  let sliderWarned = false;
  const enc = new TextEncoder();
  function sliderErr(it, msg) { if (!sliderWarned) { setStatus(`Fader “${it.label}”: ${msg}`, 'err'); sliderWarned = true; } }
  // OSC to several machines: fast fire-and-forget while dragging, confirmed send on release
  function oscOut(it, hosts, port, msgs, final) {
    for (const h of hosts) for (const m of msgs) {
      if (final) window.native.cmdRun({ type: 'osc', host: h.ip, port, address: m.a, args: oscArgStr(m.args) }).then((r) => { if (!r.ok) setStatus(`Fader “${it.label}” → ${h.ip}: ${r.info}`, 'err'); });
      else window.native.udpSend({ kind: 'fader', local: '', host: h.ip, port, data: Array.from(TC.oscMessage(m.a, m.args)) });
    }
  }
  function woFaderSend(it, v, final) {
    const W = S.devices.wo, dirs = liveHosts(W.directors);
    if (!dirs.length) return sliderErr(it, 'no WATCHOUT director set — open Devices');
    if (!it.woKey.trim()) return sliderErr(it, 'enter the WATCHOUT variable name');
    const fade = it.woFade > 0 ? it.woFade : 0;
    if (W.proto === 'http') {          // HTTP: at most ~20 requests a second while dragging, always the final value
      const go = () => { it._woAt = performance.now(); it._woPend = null;
        for (const h of dirs) window.native.cmdRun({ type: 'http', method: 'POST', url: `http://${h.ip}:3019/v0/input/${encodeURIComponent(it.woKey.trim())}?value=${it._woVal}${fade ? '&duration=' + fade : ''}`, headers: '', body: '' })
          .then((r) => { if (!r.ok) setStatus(`Fader “${it.label}” → ${h.ip}: ${r.info}`, 'err'); }); };
      it._woVal = v;
      clearTimeout(it._woPend);
      const since = performance.now() - (it._woAt || 0);
      if (final || since >= 50) go(); else it._woPend = setTimeout(go, 50 - since);
      return;
    }
    const line = `setInput ${woQ(it.woKey.trim())} ${v}${fade ? ' ' + fade : ''}\r\n`;      // WO6 protocol over UDP (fire-and-forget)
    for (const h of dirs) window.native.udpSend({ kind: 'wo6', local: '', host: h.ip, port: 3040, data: Array.from(enc.encode(line)) });
  }
  // vMix: one TCP command per update, at most ~20 a second while moving, always the final value (confirmed on release)
  function compFaderSend(it, v, final) {      // Companion action with the number setting = the fader value; ~20 a second, always the last one
    const c = compStepErr({ conn: it.compConn, act: it.compAct }), a = compFaderAct(it);
    if (!a) return sliderErr(it, 'this Companion action has no number range (or the module is not running)');
    const st = COMP.st[c.id], def = Object.fromEntries(((st.actions.find((x) => x.id === a.id) || {}).options || []).filter((o) => o && o.default !== undefined).map((o) => [o.id, o.default]));
    const go = () => { it._cpAt = performance.now(); it._cpPend = null;
      window.native.cmdRun({ type: 'companion', conn: c.id, act: a.id, opts: Object.assign(def, { [a.opt]: it._cpVal }), timeout: 5000 })
        .then((r) => { if (!r.ok) setStatus(`Fader “${it.label}” → ${c.label || 'Companion'}: ${r.info}`, 'err'); }); };
    it._cpVal = v;
    clearTimeout(it._cpPend);
    const since = performance.now() - (it._cpAt || 0);
    if (final || since >= 50) go(); else it._cpPend = setTimeout(go, 50 - since);
  }
  // Lighting console level: one console command per value. While one is on its way only the newest value waits, so a slow
  // console (grandMA2 Telnet) is never flooded and the last position always arrives.
  function lxFaderSend(it, v) {
    const lanes = expandConsole({ type: 'console', model: it.lxModel, dev: it.lxDev, act: it.lxAct, page: it.lxPage, num: it.lxNum, lvl: clamp(Math.round(v), 0, 100) });
    if (it._lxBusy) { it._lxNext = v; return; }
    it._lxBusy = true;
    runLanes(lanes).then((r) => { if (!r.ok) sliderErr(it, r.info); }, (e) => sliderErr(it, e.message)).finally(() => {
      it._lxBusy = false;
      if (it._lxNext !== undefined) { const n = it._lxNext; it._lxNext = undefined; try { lxFaderSend(it, n); } catch (e) { sliderErr(it, e.message); } }
    });
  }
  function vmixFaderSend(it, v, final) {
    const hosts = vmixHosts();
    if (it.vmixAct === 'volume' && !String(it.vmixInput || '').trim()) return sliderErr(it, 'enter the vMix input');
    const go = () => { it._vxAt = performance.now(); it._vxPend = null;
      const line = vmixLine({ act: it.vmixAct, input: it.vmixInput, value: String(it._vxVal) }) + '\r\n';
      for (const h of hosts) window.native.cmdRun({ type: 'tcp', raw: true, vmix: true, host: h.ip, port: S.devices.vmix.port, payload: line, readMs: it._vxFinal ? 1500 : 0, timeout: 2000 })
        .then((r) => { if (!r.ok) setStatus(`Fader “${it.label}” → ${h.ip}: ${r.info}`, 'err'); }); };
    it._vxVal = it.vmixAct === 'tbar' ? Math.round(v) : Math.round(v * 10) / 10; it._vxFinal = !!final;
    clearTimeout(it._vxPend);
    const since = performance.now() - (it._vxAt || 0);
    if (final || since >= 50) go(); else it._vxPend = setTimeout(go, 50 - since);
  }
  function sliderSend(it, final) {
    const v = it.target === 'osc' && it.type === 'i' ? Math.round(it.value) : Math.round(it.value * 1e6) / 1e6;
    try {
      if (it.target === 'wo') return woFaderSend(it, v, final);
      if (it.target === 'res') return oscOut(it, resHosts(), S.devices.res.port, resMsgs({ act: it.resAct, layer: it.resLayer, clip: it.resClip, group: it.resGroup, value: v }), final);
      if (it.target === 'vmix') return vmixFaderSend(it, v, final);
      if (it.target === 'comp') return compFaderSend(it, v, final);
      if (it.target === 'lx') return lxFaderSend(it, v);
      if (it.target === 'stw') return oscOut(it, stwHosts(), S.devices.stw.port, stwMsgs({ act: it.stwAct, display: it.stwDisplay, value: v }), final);
      if (it.target === 'mil') return oscOut(it, milHosts(), S.devices.mil.port, milMsgs({ act: it.milAct, layer: it.milLayer, value: v }), final);
      if (it.target === 'hive') { const p = HIVE_PARAMS[it.hiveAct]; return oscOut(it, hiveHosts(it.hiveDev), S.devices.hive.port, hiveMsgs(p ? { act: 'param', param: it.hiveAct, layer: it.hiveLayer, value: v } : { act: it.hiveAct, layer: it.hiveLayer, value: v }), final); }
    } catch (err) { return sliderErr(it, err.message + ' — open Devices'); }
    if (!it.address || it.address[0] !== '/') return sliderErr(it, 'OSC address must start with “/”');
    sliderWarned = false;
    if (final) {
      window.native.cmdRun({ type: 'osc', host: it.host, port: it.port, address: it.address, args: `${it.type}:${v}` }).then((r) => { if (!r.ok) setStatus(`Fader “${it.label}”: ${r.info}`, 'err'); });
    } else {
      window.native.udpSend({ kind: 'fader', local: '', host: it.host, port: it.port, data: Array.from(TC.oscMessage(it.address, [{ t: it.type, v }])) });
    }
  }
  const fireEl = (id) => $(`#fireGrid .fitem[data-id="${id}"]`);
  const remLive = () => !!(E.remote && E.remote.ok) || !!E.pop;     // someone shows the remote page: an iPad / browser, or the pop-out Show window
  const remoteEvt = (type, data) => { if (remLive()) window.native.remoteEvent({ type, data }); };
  // Toggle buttons: put the ON / OFF value into each command's value field
  const onish = (v) => !/^(0|off|false|no)?$/i.test(String(v).trim());
  function withToggleValue(steps, val) {
    const num = (d) => (Number.isFinite(Number(val)) ? Number(val) : d);
    return steps.map((st) => {
      const s2 = Object.assign({}, st);
      switch (st.type) {
        case 'osc': s2.args = String(val); break;
        case 'tcp': case 'udp': s2.payload = String(val); break;
        case 'http': s2.url = String(st.url).split('{value}').join(encodeURIComponent(val)); s2.body = String(st.body).split('{value}').join(String(val)); break;
        case 'pjlink': { const c0 = String(st.command).trim().split(/\s+/)[0], v0 = String(val).trim(); s2.command = c0 + ' ' + (/^AVMT$/i.test(c0) && /^(1|0|on|off|true|false)$/i.test(v0) ? (onish(v0) ? '31' : '30') : v0); break; }      // AV mute: 31 = mute on, 30 = off
        case 'switcher':
          if (hasSet(st)) s2.toggle = onish(val) ? '1' : '0';
          else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.switcher[st.act];
          else if (hasNormal(st) && !onish(val)) { if (st.act === 'mode') s2.dmode = '0'; else s2.pat = '00'; }
          break;
        case 'audio':
          if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.audio[st.act];
          else if (st.act === 'level' && !onish(val)) s2.lvl = -100;
          break;
        case 'console':
          if (st.act === 'flash' || st.act === 'dbo') s2.toggle = onish(val) ? '1' : '0';
          else if (hasLevel(st) && !onish(val)) s2.lvl = 0;
          break;
        case 'watchout': if (st.act === 'setinput') s2.value = num(st.value); else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.watchout[st.act]; break;
        case 'resolume':
          if (RES_VALUE_ACTS.includes(st.act)) s2.value = num(st.value);
          else if (/bypass|solo/.test(st.act)) s2.toggle = onish(val) ? '1' : '0';
          else if (st.act === 'clipdir') s2.dir = String(clamp(Math.round(num(2)), 0, 2));
          break;
        case 'hive':
          if (['intensity', 'speed', 'volume', 'mix', 'param', 'master', 'plseek'].includes(st.act)) s2.value = num(st.value);
          else if (st.act === 'pluse' || st.act === 'tcuse') s2.toggle = onish(val) ? '1' : '0';
          else if (st.act === 'playmode') s2.mode = String(Math.round(num(2)));
          else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.hive[st.act];
          break;
        case 'vmix':
          if (VMIX_VALUE_ACTS.includes(st.act)) s2.value = String(num(st.value));
          else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.vmix[st.act];
          break;
        case 'stagewall':
          if (STW_VALUE_ACTS.includes(st.act)) s2.value = num(st.value);
          else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.stagewall[st.act];
          break;
        case 'kommander':
          if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.kommander[st.act];
          break;
        case 'millumin':
          if (MIL_VALUE_ACTS.includes(st.act)) s2.value = num(st.value);
          else if (isPair(st)) s2.act = onish(val) === pairOn(st) ? st.act : PAIR_ACTS.millumin[st.act];
          break;
        default: break;
      }
      return s2;
    });
  }
  async function fireButton(it) {
    if (it.enabled === false) { setStatus(`“${it.label}” is disabled — tick it on in Edit mode to use it`, 'warn'); remoteEvt('result', { id: it.id, ok: false }); return false; }
    syncOff(it);
    const sp = it.mode === 'toggle' && it.split === true, list = sp && it.state ? (it.offActions || []) : it.actions;      // with separate ON / OFF commands the next press runs the other list
    if (!list.some((a) => a.on)) { setStatus(sp ? `“${it.label}” has no ${it.state ? 'OFF' : 'ON'} commands yet — switch to Edit mode to add some` : `“${it.label}” has no actions yet — switch to Edit mode to add some`, 'warn'); remoteEvt('result', { id: it.id, ok: false }); return false; }
    const flash = (cls) => { const e = fireEl(it.id); if (e) { e.classList.add(cls); setTimeout(() => { const e2 = fireEl(it.id); if (e2) e2.classList.remove(cls); }, 650); } };
    const e0 = fireEl(it.id); if (e0) e0.classList.add('busy');
    deckFx(it.id, { busy: true, flash: '' });
    remoteEvt('busy', { id: it.id, on: true });
    let steps = it.actions, name = it.label || itemName(it);   // an Icon without a name is logged as “Icon”
    if (it.mode === 'toggle') {
      it.state = !it.state;
      steps = sp ? (it.state ? it.actions : (it.offActions || [])) : withToggleValue(it.actions, it.state ? it.tOn : it.tOff);
      name = `${name} (${it.state ? 'ON' : 'OFF'})`;
      const el = fireEl(it.id);
      if (el) { el.classList.toggle('on', it.state); const sub = $('.fsub', el); if (sub) sub.textContent = itemSummary(it); const fm = $('.fmode', el); if (fm) fm.textContent = it.state ? 'ON' : 'OFF'; }
      if (S.ui.fireEdit && fireSel === it.id) renderFireInsp();
      queueRemoteLayout(); scheduleSave();
    }
    const ok = await runMarker({ name, steps, delay: 0, fire: true, deck: it.sub ? (deckOf(it) || {}).id : undefined }, 'Fire');
    const e1 = fireEl(it.id); if (e1) e1.classList.remove('busy');
    flash(ok ? 'ok' : 'bad');
    deckFx(it.id, { busy: false, flash: ok ? 'ok' : 'bad' }, 650);
    if (it.mode === 'toggle') { refreshDeckEls(); queueRemoteLayout(); }
    remoteEvt('busy', { id: it.id, on: false });
    remoteEvt('result', { id: it.id, ok });
    return ok;
  }
  // Macro: press other Surface buttons, one after another (each finishes first) or all at once
  async function fireMacro(it) {
    if (it.enabled === false) { setStatus(`“${it.label}” is disabled — tick it on in Edit mode to use it`, 'warn'); remoteEvt('result', { id: it.id, ok: false }); return false; }
    const list = macroTargets(it);
    if (!list.length) { setStatus(`“${it.label}” has no buttons yet — switch to Edit mode to add some`, 'warn'); remoteEvt('result', { id: it.id, ok: false }); return false; }
    const gen = abortGen;
    const e0 = fireEl(it.id); if (e0) e0.classList.add('busy');
    remoteEvt('busy', { id: it.id, on: true });
    cmdLog(true, `▶ Macro · ${it.label} (${list.length} button${list.length === 1 ? '' : 's'}, ${it.run === 'all' ? 'all at once' : 'in order'})`);
    const press = (b) => { if (b.enabled === false) { cmdLog(false, `   skipped “${b.label}” (disabled)`); return Promise.resolve(true); } return fireButton(b); };
    let ok = true;
    if (it.run === 'all') ok = (await Promise.all(list.map(press))).every((r) => r !== false);
    else {
      for (let n = 0; n < list.length; n++) {
        if (n && it.gap > 0) await sleep(it.gap);
        if (gen !== abortGen) { cmdLog(false, '   macro aborted'); ok = false; break; }
        if ((await press(list[n])) === false) ok = false;
      }
    }
    const e1 = fireEl(it.id); if (e1) e1.classList.remove('busy');
    const e2 = fireEl(it.id); if (e2) { const cls = ok ? 'ok' : 'bad'; e2.classList.add(cls); setTimeout(() => { const e3 = fireEl(it.id); if (e3) e3.classList.remove(cls); }, 650); }
    remoteEvt('busy', { id: it.id, on: false });
    remoteEvt('result', { id: it.id, ok });
    return ok;
  }
  const pressItem = (it) => (it.kind === 'macro' ? fireMacro(it) : fireButton(it));
  function updatePlaying() {
    deckPaintSoon();
    const cid = E.active && E.active.kind === 'cue' && S.cues[E.active.index] ? S.cues[E.active.index].id : '';
    $$('#fireGrid .fbtn').forEach((el) => {
      const it = fireItem(el.dataset.id);
      el.classList.toggle('playing', !!(cid && it && it.actions && it.actions.some((a) => a.type === 'cue' && a.cueId === cid)));
    });
  }
  // fader fill: from the start, or from the centre on a two-way fader
  const fillCss = (it, pct) => { const a = it.bipolar ? Math.min(pct, 50) : 0, b = it.bipolar ? Math.abs(pct - 50) : pct; return isVert(it) ? `bottom:${a}%;height:${b}%` : `left:${a}%;width:${b}%`; };
  function paintSliderEl(it) {
    paintDeckDials(it);
    const el = fireEl(it.id); if (!el) return;
    if (it.kind === 'knob') { const sv = $('svg.kn', el); if (sv) sv.outerHTML = knobSvg(it); const fv = $('.fval', el); if (fv) fv.textContent = fmtSlider(it, it.value); return; }
    const pct = ((it.value - it.min) / ((it.max - it.min) || 1)) * 100;
    $('.ffill', el).style.cssText = fillCss(it, pct);
    $('.fthumb', el).style[isVert(it) ? 'bottom' : 'left'] = pct + '%';
    const fv = $('.fval', el); if (fv) fv.textContent = fmtSlider(it, it.value);
  }

  // ================================================================== Stream Deck (USB · every model, incl. the + / + XL / Studio knobs)
  // A "deck" item on the Surface is a picture of one Stream Deck. Each key works like a Surface button (its own commands, or the
  // same as a button already on the Surface); each knob works like a Surface knob (its own target, or the same as a Surface knob /
  // fader). Show Captain draws the key images, the touch strip and the LED rings itself and sends them over USB.
  const deckLayout = (m) => DECK_MODELS.get(m) || null;
  // Size on the Surface: one cell per key + a title row at 1×; the picture scales from ½× to 4× (corner handle or Size buttons)
  const DECK_SCALES = [0.5, 0.75, 1, 1.5, 2, 3];
  const DECK_ACCEL = [1, 2, 5, 10];         // knob acceleration: maximum multiplier when turned fast
  const deckScale = (v) => clamp(Math.round(fnum(v, 1) * 4) / 4, 0.5, 4);
  const deckSize = (L, scale = 1, g = gridN()) => {
    const b = L ? { w: Math.max(2, L.cols), h: L.rows + 1 } : { w: 4, h: 3 };
    return { w: Math.max(1, Math.round(b.w * scale * g)), h: Math.max(2, Math.round(b.h * scale * g)) };
  };
  const deckShape = (L) => (L ? `${L.cols}x${L.rows}:${L.keys.length}:${L.encoders.length}:${L.lcds.length}` : '');
  function blankKey(deckId, i) { return { id: subId(deckId, 'k', i), sub: 'key', kind: 'button', link: '', label: '', color: FIRE_COLORS[0], actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false, nav: '', navTo: 1 }; }
  function blankDial(deckId, i) {
    return { id: subId(deckId, 'd', i), sub: 'dial', kind: 'knob', link: '', label: `Knob ${i + 1}`, color: '#3fc380', host: '127.0.0.1', port: 8000, address: `/knob/${i + 1}`, min: 0, max: 1, def: 0, value: 0, type: 'f', orient: 'auto', onRelease: false, showValue: true,
      target: 'osc', woKey: '', woFade: 0, resAct: 'layopacity', resLayer: 1, resClip: 1, resGroup: 1, hiveAct: 'intensity', hiveLayer: 1, hiveDev: '*', vmixAct: 'mastervol', vmixInput: '', milAct: 'opacity', milLayer: '', stwAct: 'volume', stwDisplay: '1', wrap: false, centerBtn: false, ticks: 100, accel: 1, actions: [] };
  }
  // A deck has one or more pages (like Companion): each page has its own keys and knobs. Which page is showing is a live state
  // (E.deckPg), not saved: a deck always starts on page 1. Key ids are the same on every page, they resolve on the showing page.
  const DECK_MAX_PAGES = 50;
  const NAV_KINDS = ['up', 'down', 'jump', 'num'];
  function cleanDeckPage(src, id, L) {
    const kin = Array.isArray(src && src.keys) ? src.keys : [], din = Array.isArray(src && src.dials) ? src.dials : [];
    const nk = L ? L.keys.length : Math.min(64, kin.length), nd = L ? L.encoders.length : Math.min(8, din.length);
    const keys = [], dials = [];
    for (let i = 0; i < nk; i++) {
      const s = isObj(kin[i]) ? kin[i] : null, k = blankKey(id, i);
      if (s) {
        const c = cleanFire({ items: [Object.assign({}, s, { kind: 'button', id: 'x' })] }).items[0];
        for (const f of ['label', 'color', 'actions', 'mode', 'tOn', 'tOff', 'state', 'split', 'offActions']) k[f] = c[f];
        k.link = typeof s.link === 'string' ? s.link.slice(0, 24) : '';
        k.nav = NAV_KINDS.includes(s.nav) ? s.nav : '';
        k.navTo = clamp(Math.round(fnum(s.navTo, 1)), 1, DECK_MAX_PAGES);
        if (k.nav) { k.link = ''; k.actions = []; k.split = false; k.offActions = []; k.mode = 'momentary'; }
      }
      keys.push(k);
    }
    for (let i = 0; i < nd; i++) {
      const s = isObj(din[i]) ? din[i] : null, d = blankDial(id, i);
      if (s) {
        const c = cleanFire({ items: [Object.assign({}, s, { kind: 'knob', id: 'x' })] }).items[0];
        for (const f of Object.keys(d)) if (!['id', 'sub', 'kind', 'link', 'ticks', 'accel', 'actions', 'centerBtn'].includes(f) && f in c) d[f] = c[f];
        d.link = typeof s.link === 'string' ? s.link.slice(0, 24) : '';
        d.ticks = clamp(Math.round(fnum(s.ticks, 100)), 4, 2000);
        d.accel = DECK_ACCEL.includes(Number(s.accel)) ? Number(s.accel) : 1;
        d.actions = (Array.isArray(s.actions) ? s.actions : []).slice(0, 60).map(cleanStep).filter(Boolean);
      }
      dials.push(d);
    }
    return { name: src && typeof src.name === 'string' ? src.name.slice(0, 40) : '', keys, dials };
  }
  function cleanDeck(it, id) {
    const model = typeof it.model === 'string' && it.model ? it.model.slice(0, 40) : 'original-mk2';
    const L = deckLayout(model);
    // older files keep the keys and knobs straight on the deck: that is page 1
    const pin = Array.isArray(it.dpages) && it.dpages.length ? it.dpages.filter(isObj).slice(0, DECK_MAX_PAGES) : [{ keys: it.keys, dials: it.dials }];
    const dpages = (pin.length ? pin : [{}]).map((p) => cleanDeckPage(p, id, L));
    const scale = deckScale(it.scale), g = gridN(), sz = deckSize(L, scale, g);
    return {
      id, kind: 'deck', scale, label: String(it.label ?? (L ? L.name : 'Stream Deck')).slice(0, 60), color: HEX.test(it.color) ? it.color.toLowerCase() : '#8a8a96',
      x: clamp(Math.round(fnum(it.x, 0)), 0, 120 * g), y: clamp(Math.round(fnum(it.y, 0)), 0, 120 * g), w: sz.w, h: sz.h,
      model, serial: String(it.serial ?? '').slice(0, 80), tcStrip: it.tcStrip !== false, dpages,
      hidden: !!it.hidden, enabled: it.enabled !== false
    };
  }
  // the page showing now (live, not saved) and its keys / knobs
  const dpgOf = (it) => clamp(Math.round(fnum(E.deckPg.get(it.id), 0)), 0, Math.max(0, it.dpages.length - 1));
  const dkeys = (it) => it.dpages[dpgOf(it)].keys;
  const ddials = (it) => it.dpages[dpgOf(it)].dials;
  const deckAllKeys = (it) => it.dpages.flatMap((p) => p.keys);
  const deckAllDials = (it) => it.dpages.flatMap((p) => p.dials);
  const deckOf = (sub) => (sub && sub.sub ? S.fire.items.find((i) => i.kind === 'deck' && sub.id.startsWith(i.id + SUBSEP)) : null);
  const subIndex = (sub) => Number(sub.id.slice(sub.id.lastIndexOf(SUBSEP) + 2));
  const deckPageName = (it, i) => (it.dpages[i] && it.dpages[i].name) || `Page ${i + 1}`;
  const deckTarget = (s) => (s.link ? fireItem(s.link) : s);

  // What a key / knob shows: its own settings, or those of the Surface item it points to
  function keyView(deck, i) {
    const k = dkeys(deck)[i];
    if (!k) return null;
    if (k.nav) {                              // a page key: ▲ / ▼ / jump / page number
      const cur = dpgOf(deck), n = deck.dpages.length, to = clamp(k.navTo, 1, n);
      const auto = k.nav === 'up' ? '▲ Page' : k.nav === 'down' ? '▼ Page' : k.nav === 'jump' ? `Page ${k.navTo}` : `${cur + 1} / ${n}`;
      const lit = k.nav === 'jump' && cur === to - 1;
      return { k, t: k, tl: '', label: (k.nav !== 'num' && k.label) || auto, color: k.color, empty: false, missing: false, toggle: false, on: false, dim: k.nav === 'jump' && !lit, nav: true };
    }
    const t = k.link ? fireItem(k.link) : k;
    if (k.link && (!t || t.kind !== 'button')) return { k, t: null, label: k.label || 'missing', color: '#3a3a3a', empty: false, missing: true, toggle: false, on: false };
    const empty = !k.link && !k.actions.length;
    const tl = t && t.actions ? tlStatus(t.actions) : '';
    return { k, t, tl, label: (k.label || (k.link ? t.label : '')) || (empty ? '' : `Key ${i + 1}`), color: k.link ? t.color : k.color, empty, missing: false, toggle: t.mode === 'toggle', on: t.mode === 'toggle' && !!t.state };
  }
  function dialView(deck, i) {
    const d = ddials(deck)[i];
    if (!d) return null;
    const t = d.link ? fireItem(d.link) : d;
    if (d.link && (!t || (t.kind !== 'knob' && t.kind !== 'slider'))) return { d, t: null, label: d.label || 'missing', color: '#3a3a3a', text: '—', frac: 0, knob: { min: 0, max: 1, value: 0, wrap: false, centerBtn: false } };
    const frac = clamp((t.value - t.min) / ((t.max - t.min) || 1), 0, 1);
    return { d, t, label: (d.link ? t.label : d.label) || `Knob ${i + 1}`, color: t.color, text: fmtSlider(t, t.value), frac, knob: { min: t.min, max: t.max, value: t.value, wrap: !!t.wrap, centerBtn: false } };
  }

  // ---- the picture on the Surface
  const deckDevs = () => ((E.deckSt && E.deckSt.enabled && E.deckSt.devices) || []).filter((d) => !d.error);
  function deckBindings() {             // serial -> deck item. A deck item with a serial takes that unit; otherwise the first free unit of the same layout.
    const map = new Map(), devs = deckDevs(), items = S.fire.items.filter((i) => i.kind === 'deck');
    for (const it of items) if (it.serial) { const d = devs.find((x) => x.serial === it.serial); if (d && !map.has(d.serial)) map.set(d.serial, it); }
    for (const it of items) if (!it.serial && ![...map.values()].includes(it)) {
      const want = deckShape(deckLayout(it.model)), d = devs.find((x) => !map.has(x.serial) && (x.model === it.model || deckShape(deckLayout(x.model)) === want));
      if (d) map.set(d.serial, it);
    }
    return map;
  }
  const deckDevFor = (it, binds) => { for (const [serial, x] of (binds || deckBindings())) if (x === it) return deckDevs().find((d) => d.serial === serial) || null; return null; };
  function deckKeyHtml(it, i, edit) {
    const L = deckLayout(it.model), k = L.keys[i], v = keyView(it, i), sel = edit && fireSel === subId(it.id, 'k', i) ? ' sel' : '';
    const pos = `grid-row:${k.row + 1};grid-column:${k.col + 1}`;
    if (v.empty) return `<div class="dkey empty${sel}" data-sub="k${i}" style="${pos}" title="Key ${i + 1}${edit ? ' · click to programme' : ''}"></div>`;
    const badge = v.missing ? 'LINK?' : v.toggle ? (v.on ? 'ON' : 'OFF') : v.k.link ? '⇢' : '';
    return `<div class="dkey${v.toggle ? ' toggle' : ''}${v.on ? ' on' : ''}${v.dim ? ' dim' : ''}${v.nav ? ' nav' : ''}${v.missing ? ' missing' : ''}${v.tl ? ' tl' : ''}${sel}" data-sub="k${i}" style="${pos};--fc:${v.color};--on:${contrastOn(v.color)}${v.tl ? ';--tl:' + TL_COL[v.tl] : ''}" title="Key ${i + 1}${v.k.link && v.t ? ' · same as “' + esc(v.t.label) + '”' : ''}"><span>${esc(v.label)}</span>${badge ? `<i>${badge}</i>` : ''}</div>`;
  }
  function deckDialHtml(it, i, edit) {
    const L = deckLayout(it.model), e = L.encoders[i], v = dialView(it, i), sel = edit && fireSel === subId(it.id, 'd', i) ? ' sel' : '';
    return `<div class="ddial${sel}${v.t ? '' : ' missing'}" data-sub="d${i}" style="grid-row:${e.row + 1};grid-column:${e.col + 1};--fc:${v.color}" title="Knob ${i + 1}${v.d.link && v.t ? ' · same as “' + esc(v.t.label) + '”' : ''}">${knobSvg(v.knob)}<span>${esc(v.label)}</span></div>`;
  }
  const zoneHtml = (v) => `<b>${esc(v.label)}</b><span>${esc(v.text)}</span><i style="width:${(v.frac * 100).toFixed(1)}%"></i>`;
  function deckHtml(it, st, edit, sel) {
    const L = deckLayout(it.model), dev = deckDevFor(it);
    const status = !E.deckSt || !E.deckSt.available ? 'USB driver missing' : !S.streamdeck.on ? 'USB off' : dev ? 'connected' : 'virtual';
    let body;
    if (!L) body = '<div class="dk-miss">Unknown Stream Deck model</div>';
    else {
      const cells = L.keys.map((_, i) => deckKeyHtml(it, i, edit));
      for (const l of L.lcds) {
        const zones = L.encoders.length ? L.encoders.map((_, i) => `<div class="dzone" data-zone="${i}" data-sub="d${i}">${zoneHtml(dialView(it, i))}</div>`).join('') : `<div class="dzone tc">${it.tcStrip ? 'Timecode' : ''}</div>`;
        cells.push(`<div class="dlcd" style="grid-row:${l.row + 1} / span ${l.rs};grid-column:${l.col + 1} / span ${l.cs}">${zones}</div>`);
      }
      L.encoders.forEach((_, i) => cells.push(deckDialHtml(it, i, edit)));
      body = `<div class="dk-grid${L.pedal ? ' pedal' : ''}" style="grid-template-columns:repeat(${L.cols},1fr);grid-template-rows:repeat(${L.rows},1fr)">${cells.join('')}</div>`;
    }
    return `<div class="fitem fdeck${sel}" data-id="${it.id}" style="${st};--dks:${Math.max(0.7, it.scale)}"><div class="dk-head"><span class="flabel">${esc(it.label || 'Stream Deck')}</span><i class="dk-dot${dev ? ' on' : ''}"></i><small>${esc(status)}</small>${it.dpages.length > 1 ? `<span class="dk-pg" title="${esc(deckPageName(it, dpgOf(it)))}">${edit ? '<button data-dpgn="-1" title="Previous page">◀</button>' : ''}Page ${dpgOf(it) + 1}/${it.dpages.length}${edit ? '<button data-dpgn="1" title="Next page">▶</button>' : ''}</span>` : ''}</div>${body}${edit ? '<i class="rz" title="Drag to scale the Stream Deck"></i>' : ''}</div>`;
  }
  function refreshDeckEls() {             // redraw only the deck pictures (keeps the inspector and its focus)
    const grid = $('#fireGrid');
    if (grid && S.ui.page === 'fire') {
      const cell = fireCell(), edit = S.ui.fireEdit;
      for (const it of S.fire.items) {
        if (it.kind !== 'deck') continue;
        const el = fireEl(it.id);
        if (!el) continue;
        const sel = edit && (fireSel === it.id || (fireSel || '').startsWith(it.id + SUBSEP)) ? ' sel' : '';
        el.outerHTML = deckHtml(it, `left:${it.x * cell}px;top:${it.y * cell}px;width:${it.w * cell}px;height:${it.h * cell}px;--fc:${it.color}`, edit, sel);
      }
    }
    deckPaintSoon();
  }
  function paintDeckDials(t) {           // a knob / fader value moved: update every Stream Deck knob that shows it
    for (const it of S.fire.items) {
      if (it.kind !== 'deck') continue;
      ddials(it).forEach((d, i) => {
        if (d !== t && d.link !== t.id) return;
        const box = fireEl(it.id); if (!box) return;
        const v = dialView(it, i), el = $(`.ddial[data-sub="d${i}"]`, box), z = $(`.dzone[data-zone="${i}"]`, box);
        if (el) { const sv = $('svg.kn', el); if (sv) sv.outerHTML = knobSvg(v.knob); }
        if (z) z.innerHTML = zoneHtml(v);
      });
    }
    deckPaintSoon();
  }
  function addDeckItem(model, serial) {
    const L = deckLayout(model);
    if (!L) return;
    const items = S.fire.items, mine = items.filter(onPage), { w, h } = deckSize(L);
    const hit = (x, y) => mine.some((i) => x < i.x + i.w && x + w > i.x && y < i.y + i.h && y + h > i.y);
    const g = gridN(), O = ORGC(g);
    let px = O - 8 * g, py = O - 6 * g;
    outer: for (let y = O - 6 * g; y < O + 54 * g; y += g) for (let x = O - 8 * g; x <= Math.max(O - 8 * g, O + 8 * g - w); x += g) if (!hit(x, y)) { px = x; py = y; break outer; }
    const id = mkid();
    const same = items.filter((i) => i.kind === 'deck' && i.model === model).length;
    const it = Object.assign(cleanDeck({ model, serial: serial || '', label: L.name + (same ? ' ' + (same + 1) : ''), x: px, y: py }, id), { page: curPage(), added: Date.now() }, E.dkAddShow === false ? { hidden: true } : {});
    items.push(it);
    fireSel = it.id;
    S.ui.fireEdit = true;
    if (S.ui.page !== 'fire') setPage('fire'); else renderFire();
    scheduleSave();
    setStatus(`${L.name} added to the Surface: click a key or knob to programme it`);
  }

  // ---- inspector parts for decks and their keys / knobs
  function deckInspHtml(it) {
    const L = deckLayout(it.model), binds = deckBindings(), dev = deckDevFor(it, binds);
    const shape = deckShape(L);
    const units = deckDevs().filter((d) => d.model === it.model || deckShape(deckLayout(d.model)) === shape);
    const opts = [`<option value="">Any connected ${esc(L ? L.name : 'Stream Deck')}</option>`]
      .concat(units.map((d) => `<option value="${esc(d.serial)}"${it.serial === d.serial ? ' selected' : ''}>${esc(d.name)} · ${esc(d.serial)}${binds.get(d.serial) && binds.get(d.serial) !== it ? ' (used by another deck)' : ''}</option>`));
    if (it.serial && !units.some((d) => d.serial === it.serial)) opts.push(`<option value="${esc(it.serial)}" selected>${esc(it.serial)} (not connected)</option>`);
    const progKeys = dkeys(it).filter((k) => k.link || k.nav || k.actions.length).length, progDials = ddials(it).filter((d) => d.link || d.actions.length || d.address !== blankDial('', 0).address).length;
    return `
      <div class="ihead">Stream Deck</div>
      <label>Label <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false"></label>
      <label class="check" title="Off: the Stream Deck keeps working on the hardware but its picture is not drawn on the Surface"><input type="checkbox" data-ff="visible"${it.hidden ? '' : ' checked'}> Show on the Surface</label>
      <label>Model <select data-ff="model">${[...DECK_MODELS.values()].map((m) => `<option value="${esc(m.id)}"${m.id === it.model ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
      <label>Unit <select data-ff="serial">${opts.join('')}</select></label>
      <div class="mk-head"><h2>Size on the Surface</h2><span class="muted">${it.scale}× · ${it.w}×${it.h} cells</span></div>
      <div class="presets">${DECK_SCALES.map((k) => `<button class="btn small${it.scale === k ? ' on' : ''}" data-dscale="${k}">${k === 0.5 ? '½' : k === 0.75 ? '¾' : k === 1.5 ? '1½' : k}×</button>`).join('')}</div>
      <label>Scale <input type="range" min="0.5" max="4" step="0.25" data-ff="scale" value="${it.scale}"></label>
      <p class="hint">Or drag the corner of the picture in ✎ Edit mode.</p>
      <div class="sdev${dev ? '' : ' bad'}"><span>${dev ? `Live on ${esc(dev.name)} · ${esc(dev.serial)}` : !S.streamdeck.on ? 'USB is off (Stream Deck button above)' : 'Not connected: you can still programme it'}</span><button class="linkbtn" data-fa="deckpop">Stream Deck…</button></div>
      ${deckPagesHtml(it)}
      ${L && L.lcds.length && !L.encoders.length ? `<label class="check"><input type="checkbox" data-ff="tcStrip"${it.tcStrip ? ' checked' : ''}> Show the timecode on the info bar</label>` : ''}
      <p class="hint">Click a key${L && L.encoders.length ? ' or a knob' : ''} in the picture to programme it. A key can run its own commands or do the same as a button already on the Surface; a knob can drive its own target or follow a Surface knob / fader. ${progKeys} of ${dkeys(it).length} keys${L && L.encoders.length ? ` and ${progDials} of ${ddials(it).length} knobs` : ''} programmed on this page.</p>
      <p class="hint">In ▶ Show mode the picture works too: click keys, scroll or drag knobs.</p>
      <div class="acts"><button class="btn" data-fa="dup">⧉ Duplicate</button><button class="btn" data-fa="del">✕ Delete</button></div>`;
  }
  function subHeadHtml(it, deck) {
    const n = subIndex(it), isKey = it.sub === 'key';
    const pool = S.fire.items.filter((i) => (isKey ? i.kind === 'button' : i.kind === 'knob' || i.kind === 'slider'));
    return `
      <div class="ihead">${esc(deck.label)} · ${isKey ? 'key' : 'knob'} ${n + 1} <button class="linkbtn" data-fa="deckback">← whole deck</button></div>
      ${isKey ? `<label title="A page key changes the page of this Stream Deck instead of running commands">Key type <select data-ff="knav">${[['', 'Button (runs commands)'], ['up', 'Page up (next page)'], ['down', 'Page down (previous page)'], ['jump', 'Jump to a page'], ['num', 'Page number (shows the page)']].map(([v, t]) => `<option value="${v}"${(it.nav || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
      ${isKey && !it.nav && deck.dpages.length < 2 ? `<p class="hint">To move between pages, this deck needs a second page first. <button class="linkbtn" data-fa="dpgadd2">＋ Add a page</button>, then set <b>Key type</b> above to <b>Page up</b> or <b>Page down</b>.</p>` : ''}
      ${it.nav ? '' : `<label>${isKey ? 'This key' : 'This knob'} <select data-ff="link">
        <option value="">${isKey ? 'Runs its own commands (below)' : 'Drives its own target (below)'}</option>
        ${pool.length ? `<optgroup label="${isKey ? 'Does the same as Surface button' : 'Turns Surface knob / fader'}">${pool.map((p) => `<option value="${esc(p.id)}"${it.link === p.id ? ' selected' : ''}>${esc(p.label || p.kind)}</option>`).join('')}</optgroup>` : ''}
      </select></label>`}`;
  }
  function navKeyHtml(it, deck, sw) {
    const n = deck.dpages.length;
    const what = it.nav === 'up' ? 'Pressing it shows the next page. After the last page it goes back to page 1.' : it.nav === 'down' ? 'Pressing it shows the previous page. On page 1 it goes to the last page.' : it.nav === 'jump' ? 'Pressing it shows the page below. It is lit while that page is showing.' : 'It shows which page is showing, like “2 / 3”. Pressing it does nothing.';
    return `
      ${it.nav === 'jump' ? `<label>Jump to page <select data-ff="knavTo">${deck.dpages.map((_, i) => `<option value="${i + 1}"${clamp(it.navTo, 1, n) === i + 1 ? ' selected' : ''}>${i + 1} · ${esc(deckPageName(deck, i))}</option>`).join('')}</select></label>` : ''}
      ${it.nav === 'num' ? '' : `<label>Label on the key <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false" placeholder="${it.nav === 'up' ? '▲ Page' : it.nav === 'down' ? '▼ Page' : 'Page ' + it.navTo}"></label>`}
      <div class="swatches">${sw}<input type="color" data-ff="color" value="${it.color}" title="Custom colour"></div>
      <p class="hint">${what} The page you are on is not saved: a Stream Deck always starts on page 1. Put the same page keys at the same place on each page (a new page copies them for you).</p>
      <div class="acts"><button class="btn" data-fa="deckback">← whole deck</button><button class="btn" data-fa="del">✕ Clear this key</button></div>`;
  }
  function deckPagesHtml(it) {
    const n = it.dpages.length, cur = dpgOf(it);
    return `<div class="mk-head"><h2>Pages</h2><span class="muted">${cur + 1} of ${n} showing</span></div>
      <div class="presets">${it.dpages.map((_, i) => `<button class="btn small${i === cur ? ' on' : ''}" data-dpgset="${i}" title="${esc(deckPageName(it, i))}">${i + 1}</button>`).join('')}</div>
      <label>This page's name <input type="text" data-ff="dpgname" value="${esc(it.dpages[cur].name)}" placeholder="Page ${cur + 1}" spellcheck="false" maxlength="40"></label>
      <div class="acts"><button class="btn" data-fa="dpgadd"${n >= DECK_MAX_PAGES ? ' disabled' : ''}>＋ Add page</button><button class="btn" data-fa="dpgdup"${n >= DECK_MAX_PAGES ? ' disabled' : ''}>⧉ Copy this page</button><button class="btn" data-fa="dpgdel"${n < 2 ? ' disabled' : ''}>✕ Delete this page</button></div>
      <div class="acts"><button class="btn" data-fa="dpgkeys" title="Puts Page down and Page up on the last two keys of every page (only keys that are still empty)">⇅ Add Page down / Page up keys to every page</button></div>
      <p class="hint">Each page has its own keys and knobs, like Companion. Add <b>Page up / Page down / Jump</b> keys (click a key, then <b>Key type</b>) to move between pages on the Stream Deck, the Show window and the iPad. In ✎ Edit mode use ◀ ▶ in the title bar of the picture.</p>`;
  }
  function linkedSubHtml(it, deck) {
    const t = fireItem(it.link), isKey = it.sub === 'key';
    const what = t ? `“${esc(t.label)}”` : 'a Surface item that no longer exists';
    return `
      <label>Label ${isKey ? 'on the key' : ''} <input type="text" data-ff="label" value="${esc(it.label)}" spellcheck="false" placeholder="${esc(t ? t.label : '')}"></label>
      <p class="hint">${isKey ? `Pressing this key presses ${what} on the Surface: same commands, same mode and toggle state, same colour. Change the button and the key follows.` : `Turning this knob moves ${what} on the Surface and sends its value. Pushing it jumps back to the reset value.`}</p>
      ${isKey ? '' : `<label>Clicks for the full range <input type="number" min="4" max="2000" data-ff="ticks" value="${it.ticks}"></label>
      <label>Acceleration <select data-ff="accel">${DECK_ACCEL.map((a) => `<option value="${a}"${it.accel === a ? ' selected' : ''}>${a === 1 ? 'Off (every click = 1 step)' : 'Up to ' + a + '× when turned fast'}</option>`).join('')}</select></label>`}
      <div class="acts">${isKey && t ? '<button class="btn gocue" data-fa="test">▶ Fire now</button>' : ''}${t ? `<button class="btn" data-fa="goto" data-id="${esc(t.id)}">Edit ${esc(t.label)}</button>` : ''}<button class="btn" data-fa="del">✕ Clear this ${isKey ? 'key' : 'knob'}</button></div>`;
  }
  function companionHtml(it) {
    const slider = it.kind !== 'button';
    const body = slider ? `{"id":"${it.id}","value":0.5,"final":true}` : `{"id":"${it.id}"}`;
    return `<details class="companion"><summary>Trigger from Bitfocus Companion / HTTP</summary>
      <p class="hint">Turn on <b>Remote</b>, then in Companion add a <b>Generic HTTP</b> connection and a <b>POST</b> action:</p>
      <code>POST ${esc(E.remote && E.remote.ok && E.remote.urls[0] ? E.remote.urls[0].url.replace(/\/$/, '') : 'http://<this PC>:' + S.remote.port)}/api/${slider ? 'slider' : 'press'}</code>
      <code>Header  x-sc: 1${S.remote.pin ? '   x-pin: <your PIN>' : ''}</code>
      <code>Body  ${esc(body)}</code>
      <p class="hint">${it.sub ? 'Use this id: it stays the same when you rename the key.' : `You can also use the label instead of the id: {"id":"${esc(it.label)}"}.`}</p>
      <button class="btn small" data-fa="copybody" data-body="${esc(body)}">Copy body</button></details>`;
  }

  // ---- drawing the hardware (renderer draws, main sends over USB)
  const DECKFX = new Map();               // Surface item id -> { busy, flash }
  const deckCanvases = new Map();
  const deckTimers = new WeakMap();
  function deckFx(id, patch, ms) {
    DECKFX.set(id, Object.assign({}, DECKFX.get(id), patch));
    if (ms) setTimeout(() => { const f = DECKFX.get(id); if (f) { f.flash = ''; deckPaintSoon(); } }, ms);
    deckPaintSoon();
  }
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  const mixHex = (a, b, t) => { const x = hexRgb(a), y = hexRgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  function deckCtx(w, h) {
    const k = w + 'x' + h;
    let c = deckCanvases.get(k);
    if (!c) { c = new OffscreenCanvas(w, h); deckCanvases.set(k, c); }
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    return g;
  }
  function deckRgb(g, w, h) {
    const d = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { out[j++] = d[i]; out[j++] = d[i + 1]; out[j++] = d[i + 2]; }
    return out;
  }
  const DECK_FONT = '"Segoe UI", system-ui, sans-serif';
  function fitLines(g, text, maxW, maxH) {      // largest font where the label fits in at most 3 lines
    const words = String(text).trim().split(/\s+/).filter(Boolean);
    for (let px = Math.round(maxH * 0.3); px >= 9; px -= 1) {
      g.font = `700 ${px}px ${DECK_FONT}`;
      const lines = [];
      let cur = '';
      for (const wd of words) {
        const tryL = cur ? cur + ' ' + wd : wd;
        if (g.measureText(tryL).width <= maxW || !cur) cur = tryL; else { lines.push(cur); cur = wd; }
      }
      if (cur) lines.push(cur);
      if (lines.length * px * 1.15 <= maxH && lines.every((l) => g.measureText(l).width <= maxW)) return { px, lines };
      if (px === 9) return { px, lines: lines.slice(0, 3) };
    }
    return { px: 9, lines: [] };
  }
  function drawKey(w, h, v, fx, down, playing) {
    const g = deckCtx(w, h);
    if (v.empty) return deckRgb(g, w, h);
    const bg = (v.toggle && !v.on) || v.dim ? mixHex(v.color, '#000000', 0.7) : v.color;
    const r = Math.round(w * 0.12);
    g.fillStyle = bg; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r); g.fill();
    if (v.tl) {                                     // timeline status: a stripe across the top 15% of the key
      g.save(); g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r); g.clip();
      g.fillStyle = TL_COL[v.tl] || '#f2555a'; g.fillRect(0, 0, w, Math.round(h * 0.15)); g.restore();
    }
    if (v.toggle) {
      const bh = Math.round(h * 0.2);
      g.fillStyle = v.on ? '#ffffff' : '#00000080'; g.beginPath(); g.roundRect(w * 0.25, h - bh - h * 0.06, w * 0.5, bh, bh / 2); g.fill();
      g.fillStyle = v.on ? '#10141a' : '#ffffffb0'; g.font = `800 ${Math.round(bh * 0.7)}px ${DECK_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(v.on ? 'ON' : 'OFF', w / 2, h - bh / 2 - h * 0.06 + 1);
    }
    const areaH = v.toggle ? h * 0.66 : h * 0.86, top = v.toggle ? h * 0.06 : h * 0.07;
    const { px, lines } = fitLines(g, v.label, w * 0.86, areaH);
    g.fillStyle = v.missing ? '#ff9a9a' : contrastOn(bg); g.textAlign = 'center'; g.textBaseline = 'middle';
    const lh = px * 1.15, y0 = top + areaH / 2 - (lines.length * lh) / 2 + lh / 2;
    lines.forEach((l, n) => g.fillText(l, w / 2, y0 + n * lh));
    if (playing) { g.fillStyle = '#3fc380'; g.fillRect(w * 0.1, h - Math.max(4, h * 0.05), w * 0.8, Math.max(4, h * 0.05)); }
    const ring = fx.flash === 'bad' ? '#f2555a' : fx.flash === 'ok' ? '#3fc380' : fx.busy ? '#ffffff' : '';
    if (ring) { g.lineWidth = Math.max(4, w * 0.06); g.strokeStyle = ring; g.beginPath(); g.roundRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth, r); g.stroke(); }
    if (down) { g.fillStyle = '#ffffff40'; g.fillRect(0, 0, w, h); }
    return deckRgb(g, w, h);
  }
  function drawZone(w, h, v) {
    const g = deckCtx(w, h);
    if (!v) return deckRgb(g, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#b8c0cc'; g.font = `600 ${Math.round(h * 0.2)}px ${DECK_FONT}`;
    let lab = v.label; while (lab.length > 1 && g.measureText(lab).width > w * 0.92) lab = lab.slice(0, -1);
    g.fillText(lab, w / 2, h * 0.2);
    g.fillStyle = v.t ? '#ffffff' : '#ff9a9a'; g.font = `700 ${Math.round(h * 0.34)}px ${DECK_FONT}`;
    g.fillText(v.text, w / 2, h * 0.52);
    const bx = w * 0.1, bw = w * 0.8, by = h * 0.8, bh = Math.max(6, h * 0.1);
    g.fillStyle = '#2a2f38'; g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fill();
    g.fillStyle = v.color; g.beginPath(); g.roundRect(bx, by, Math.max(bh, bw * v.frac), bh, bh / 2); g.fill();
    g.fillStyle = '#ffffff22'; g.fillRect(w - 1, 0, 1, h);          // divider between knobs
    return deckRgb(g, w, h);
  }
  function drawStrip(w, h, text, state) {
    const g = deckCtx(w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = state === 'running' ? '#3fc380' : state === 'paused' ? '#f0a020' : '#e6e9ee';
    g.font = `700 ${Math.round(h * 0.55)}px "Cascadia Mono", Consolas, monospace`;
    let px = Math.round(h * 0.55);
    while (px > 8 && g.measureText(text).width > w * 0.94) { px -= 1; g.font = `700 ${px}px "Cascadia Mono", Consolas, monospace`; }
    g.fillText(text, w / 2, h / 2 + 1);
    return deckRgb(g, w, h);
  }
  let deckPaintT = 0;
  function deckPaintSoon() { if (deckPaintT) return; deckPaintT = setTimeout(() => { deckPaintT = 0; deckPaint(); }, 20); }
  function deckPaint() {
    const devs = deckDevs();
    if (!devs.length) return;
    const binds = deckBindings();
    const cid = E.active && E.active.kind === 'cue' && S.cues[E.active.index] ? S.cues[E.active.index].id : '';
    for (const dev of devs) {
      const L = deckLayout(dev.model);
      if (!L) continue;
      const it = binds.get(dev.serial) || null;
      let cache = E.deckCache.get(dev.serial);
      if (!cache) { cache = new Map(); E.deckCache.set(dev.serial, cache); }
      const ops = [], put = (key, sig, make) => { if (cache.get(key) === sig) return; cache.set(key, sig); const op = make(); if (op) ops.push(op); };
      for (const [i, k] of L.keys.entries()) {
        if (k.fb === 'none') continue;
        const v = it ? keyView(it, i) : null;
        const fx = (v && v.t && DECKFX.get(v.t.id)) || {};
        const down = E.deckDown.has(dev.serial + ':' + i);
        const playing = !!(v && v.t && cid && v.t.actions.some((a) => a.type === 'cue' && a.cueId === cid));
        const sig = v ? JSON.stringify([v.label, v.color, v.empty, v.on, v.toggle, v.dim, v.missing, !!fx.busy, fx.flash || '', down, playing, v.tl]) : '-';
        put('k' + i, sig, () => {
          if (k.fb === 'rgb') { const c = v && !v.empty ? hexRgb((v.toggle && !v.on) || v.dim ? mixHex(v.color, '#000000', 0.75) : v.color) : [0, 0, 0]; return { t: 'color', i: k.i, r: c[0], g: c[1], b: c[2] }; }
          return v && !v.empty ? { t: 'key', i: k.i, rgb: drawKey(k.w, k.h, v, fx, down, playing) } : { t: 'clearkey', i: k.i };
        });
      }
      for (const l of L.lcds) {
        if (L.encoders.length && l.regions) {
          const zw = Math.floor(l.w / L.encoders.length);
          L.encoders.forEach((_, i) => {
            const v = it ? dialView(it, i) : null;
            put(`l${l.i}z${i}`, v ? JSON.stringify([v.label, v.text, v.color, Math.round(v.frac * 200), !!v.t]) : '-', () => ({ t: 'lcd', i: l.i, x: i * zw, y: 0, w: zw, h: l.h, rgb: drawZone(zw, l.h, v) }));
          });
        } else {
          const txt = it && it.tcStrip ? $('#tcDisplay').textContent : '', state = document.body.dataset.state;
          put('l' + l.i, txt + '|' + state, () => ({ t: 'lcd', i: l.i, full: true, rgb: drawStrip(l.w, l.h, txt, state) }));
        }
      }
      L.encoders.forEach((e, i) => {
        if (!e.ring) return;
        const v = it ? dialView(it, i) : null, lit = v ? Math.round(v.frac * e.ring) : 0, c = v ? hexRgb(v.color) : [0, 0, 0];
        put('r' + i, lit + (v ? v.color : ''), () => { const a = []; for (let n = 0; n < e.ring; n++) a.push(...(n < lit ? c : [0, 0, 0])); return { t: 'ring', i: e.i, colors: a }; });
      });
      if (ops.length) window.native.deckDraw({ serial: dev.serial, ops });
    }
  }

  // ---- input: hardware keys / knobs / touch strip (and the picture on screen in Show mode)
  // Show a different page of a deck (live: not saved, not an undo step). Keys, knobs, the picture, the real unit and the remote all follow.
  function deckGoPage(deck, to) {
    const n = deck.dpages.length, cur = dpgOf(deck), next = ((Math.round(to) % n) + n) % n;       // past the last page wraps to the first, and back
    if (next === cur) return;
    E.deckPg.set(deck.id, next);
    for (const dev of deckDevs()) E.deckCache.delete(dev.serial);          // every key / knob / ring is drawn again
    if (fireSel && fireSel.startsWith(deck.id + SUBSEP) && !fireItem(fireSel)) fireSel = deck.id;
    refreshDeckEls();
    if (S.ui.fireEdit && fireSel && (fireSel === deck.id || fireSel.startsWith(deck.id + SUBSEP))) renderFireInsp();
    queueRemoteLayout();
    setStatus(`${deck.label}: ${deckPageName(deck, next)} (${next + 1} of ${n})`);
  }
  function deckNavPress(key, phase) {
    if (phase !== 'down') return;
    const deck = deckOf(key); if (!deck) return;
    const cur = dpgOf(deck);
    deckGoPage(deck, key.nav === 'up' ? cur + 1 : key.nav === 'down' ? cur - 1 : key.nav === 'jump' ? key.navTo - 1 : cur);
  }
  function deckPageOp(deck, op) {
    const n = deck.dpages.length, cur = dpgOf(deck);
    if (op === 'dpgkeys') {
      const L = deckLayout(deck.model), nk = L ? L.keys.length : 0;
      if (nk < 2) return;
      fireSnap();
      let done = 0, skipped = 0;
      if (n < 2) deck.dpages.push(cleanDeckPage({}, deck.id, L));
      for (const pg of deck.dpages) {
        for (const [i, nav] of [[nk - 2, 'down'], [nk - 1, 'up']]) {
          const k = pg.keys[i];
          if (k.nav === nav) continue;
          if (k.link || k.actions.length || k.nav) { skipped++; continue; }
          Object.assign(k, { nav, label: '', color: '#5b6472' }); done++;
        }
      }
      for (const dev of deckDevs()) E.deckCache.delete(dev.serial);
      renderFire(); scheduleSave(); queueRemoteLayout();
      setStatus(done || !skipped ? `Page down / Page up keys put on the last two keys of every page${skipped ? ` (${skipped} keys already in use were left alone)` : ''}` : 'The last two keys are already used: set a key\'s Key type to Page up / Page down yourself', skipped ? 'warn' : undefined);
      return;
    }
    if (op === 'dpgdel') {
      if (n < 2) return;
      fireSnap();
      deck.dpages.splice(cur, 1);
      E.deckPg.set(deck.id, Math.min(cur, n - 2));
      setStatus(`Page ${cur + 1} deleted · Ctrl+Z to undo`);
    } else {
      if (n >= DECK_MAX_PAGES) { setStatus(`${DECK_MAX_PAGES} pages is the most a Stream Deck can have`, 'warn'); return; }
      fireSnap();
      const L = deckLayout(deck.model);
      let np;
      if (op === 'dpgdup') {
        np = cleanDeckPage(JSON.parse(JSON.stringify(deck.dpages[cur])), deck.id, L);
        np.name = np.name ? `${np.name} copy`.slice(0, 40) : '';
      } else {          // a new page starts empty, but keeps the page keys where they are on this page
        np = cleanDeckPage({}, deck.id, L);
        deck.dpages[cur].keys.forEach((k, i) => { if (k.nav && np.keys[i]) np.keys[i] = Object.assign(blankKey(deck.id, i), { nav: k.nav, navTo: k.navTo, label: k.label, color: k.color }); });
      }
      deck.dpages.splice(cur + 1, 0, np);
      E.deckPg.set(deck.id, cur + 1);
      setStatus(`Page ${cur + 2} added · Ctrl+Z to undo`);
    }
    for (const dev of deckDevs()) E.deckCache.delete(dev.serial);
    renderFire(); scheduleSave();
  }
  function deckKeyPress(key, phase) {
    if (key.nav) { deckNavPress(key, phase); return; }
    const t = deckTarget(key);
    if (!t || t.kind !== 'button') { if (phase === 'down') setStatus(`Stream Deck key ${subIndex(key) + 1}: the Surface button it points to no longer exists`, 'warn'); return; }
    if (!key.link && !t.actions.length && !(t.offActions || []).length) return;                  // empty key: nothing to do
    const up = phase === 'up';
    if (t.mode === 'release' ? up : !up) fireButton(t);
  }
  // Acceleration: turn slowly for single steps; the faster the knob turns, the bigger each click, up to the chosen 2× / 5× / 10×
  const deckAccelAt = new WeakMap();
  function deckAccel(d, amount) {
    const max = d.accel || 1, now = performance.now(), last = deckAccelAt.get(d) || 0;
    deckAccelAt.set(d, now);
    if (max <= 1) return 1;
    const dt = now - last;                                     // ms since the previous click
    const f = clamp((160 - dt) / 120, 0, 1);                   // ≥160 ms apart: 1×, ≤40 ms apart: full
    const burst = Math.abs(amount) > 1 ? 1 : 0;                // the deck reports several clicks at once when spun fast
    return 1 + (max - 1) * Math.max(f, burst);
  }
  function deckTurn(d, amount) {
    const t = deckTarget(d);
    if (!t || (t.kind !== 'knob' && t.kind !== 'slider') || !amount) return;
    const span = (t.max - t.min) || 1, ticks = d.ticks || 100;
    const step = t.type === 'i' ? Math.max(1, Math.round(span / ticks)) : span / ticks;
    const k = deckAccel(d, amount), moveBy = t.type === 'i' ? Math.round(amount * k) || Math.sign(amount) : amount * k;
    const v = t.value + moveBy * step;
    t.value = t.kind === 'knob' ? knobStep(t, v) : clamp(t.type === 'i' ? Math.round(v) : v, t.min, t.max);
    paintSliderEl(t);
    const tm = deckTimers.get(t) || {}, now = performance.now();
    if (!t.onRelease && now - (tm.at || 0) >= 30) { tm.at = now; sliderSend(t, false); }
    if (now - (tm.ev || 0) >= 60) { tm.ev = now; remoteEvt('value', { id: t.id, value: t.value }); }
    clearTimeout(tm.end);
    tm.end = setTimeout(() => { sliderSend(t, true); remoteEvt('value', { id: t.id, value: t.value }); scheduleSave(); }, 200);
    deckTimers.set(t, tm);
  }
  async function deckPush(d) {
    const t = deckTarget(d);
    if (!d.link && d.actions.some((a) => a.on)) { await runMarker({ name: d.label, steps: d.actions, delay: 0, fire: true, deck: (deckOf(d) || {}).id }, 'Stream Deck'); return; }
    if (!t || (t.kind !== 'knob' && t.kind !== 'slider')) return;
    t.value = t.def; paintSliderEl(t); sliderSend(t, true); remoteEvt('value', { id: t.id, value: t.value }); scheduleSave();
  }
  function onDeckInput(p) {
    const it = deckBindings().get(p.serial);
    if (!it) return;
    const L = deckLayout(it.model);
    if (!L) return;
    if (p.ctl === 'button') {
      const ki = L.keys.findIndex((k) => k.i === p.index), key = dkeys(it)[ki];
      if (!key) return;
      const dk = p.serial + ':' + ki;
      if (p.type === 'down') E.deckDown.add(dk); else E.deckDown.delete(dk);
      const box = fireEl(it.id), el = box && $(`.dkey[data-sub="k${ki}"]`, box);
      if (el) el.classList.toggle('down', p.type === 'down');
      deckPaintSoon();
      deckKeyPress(key, p.type === 'up' ? 'up' : 'down');
      queueRemoteLayout();          // keep the iPad / Show window picture in step with the real deck
    } else if (p.ctl === 'encoder') {
      const ei = L.encoders.findIndex((e) => e.i === p.index), d = ddials(it)[ei];
      if (!d) return;
      if (p.type === 'rotate') deckTurn(d, Number(p.amount) || 0);
      else if (p.type === 'down') deckPush(d);
    } else if (p.ctl === 'lcd' && p.type === 'tap' && L.encoders.length) {
      const l = L.lcds.find((x) => x.i === p.index) || L.lcds[0];
      const d = ddials(it)[clamp(Math.floor((Number(p.x) || 0) / (l.w / L.encoders.length)), 0, L.encoders.length - 1)];
      if (d) deckPush(d);
    }
  }

  function deckPointer(it, e) {          // Show mode: click keys, drag / click knobs, tap the strip
    const subEl = e.target.closest('[data-sub]');
    if (!subEl) return;
    const sb = subEl.dataset.sub, n = Number(sb.slice(1));
    if (sb[0] === 'k') {
      const key = dkeys(it)[n];
      if (!key) return;
      subEl.classList.add('down');
      deckKeyPress(key, 'down');
      const up = () => { subEl.classList.remove('down'); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); deckKeyPress(key, 'up'); };
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      return;
    }
    const d = ddials(it)[n];
    if (!d) return;
    let lastY = e.clientY, acc = 0, moved = 0;
    const mv = (ev) => { const dy = lastY - ev.clientY; lastY = ev.clientY; acc += dy; moved += Math.abs(dy); const k = Math.trunc(acc / 6); if (k) { acc -= k * 6; deckTurn(d, k); } };
    const up = () => { window.removeEventListener('pointermove', mv); if (moved < 4) deckPush(d); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up, { once: true });
  }

  // ---- the Stream Deck pop-up (USB on/off, brightness, detected units, Companion)
  function renderDeckPanel() {
    const st = E.deckSt || { enabled: false, available: false, devices: [] };
    $('#dkOn').checked = !!S.streamdeck.on;
    $('#dkBri').value = S.streamdeck.brightness;
    $('#dkBriV').textContent = S.streamdeck.brightness + '%';
    const binds = deckBindings();
    const n = deckDevs().length;
    $('#deckBtn').classList.toggle('on', n > 0);
    $('#deckCount').textContent = n ? `· ${n}` : '';
    let h = '';
    if (!st.available) h = `<div class="sdev bad"><span>The USB driver for Stream Deck could not load${st.error ? ': ' + esc(st.error) : ''}. Bitfocus Companion mode below still works.</span></div>`;
    else if (!S.streamdeck.on) h = '<div class="muted">USB is off: Show Captain leaves your Stream Decks alone (for Companion or the Elgato app).</div>';
    else if (!st.devices.length) h = '<div class="muted">No Stream Deck found. Plug one in; it shows up here within a couple of seconds.</div>';
    else h = st.devices.map((d) => {
      if (d.error) return `<div class="dkdev bad"><div><b>${esc(d.name)}</b><small>In use by another app (close the Elgato Stream Deck app, or turn off the device in Companion) · ${esc(d.error)}</small></div><button class="btn small" data-dk="retry">Retry</button></div>`;
      const it = binds.get(d.serial);
      return `<div class="dkdev"><div><b>${esc(d.name)}</b><small>Serial ${esc(d.serial)}${it ? ' · on the Surface as “' + esc(it.label) + '”' : ''}</small></div><label class="check dkvis" title="Draw this Stream Deck on the Surface. Off: it keeps working on the hardware but its picture is hidden"><input type="checkbox" data-dkv="${it ? esc(it.id) : ''}"${(it ? !it.hidden : E.dkAddShow !== false) ? ' checked' : ''}> On Surface</label>${it ? `<button class="btn small" data-dk="show" data-id="${esc(it.id)}">Show</button>` : `<button class="btn small" data-dk="add" data-model="${esc(d.model)}" data-serial="${esc(d.serial)}">＋ Add to Surface</button>`}</div>`;
    }).join('');
    $('#dkList').innerHTML = h;
    if ($('#dkAddVis')) $('#dkAddVis').checked = E.dkAddShow !== false;
    const sel = $('#dkModel');
    if (!sel.options.length) sel.innerHTML = [...DECK_MODELS.values()].map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${m.keys.length} keys${m.encoders.length ? ', ' + m.encoders.length + ' knobs' : ''}${m.lcds.length ? ', touch strip' : ''})</option>`).join('');
    const port = S.remote.port, ip = E.remote && E.remote.ok && E.remote.urls[0] ? E.remote.urls[0].url.replace(/\/$/, '') : `http://<this PC>:${port}`;
    $('#dkCompUrl').textContent = ip + '/api/press';
    $('#dkCompRem').textContent = E.remote && E.remote.ok ? 'The Remote server is on.' : 'Turn on Remote first (the button next to this one): Companion uses the same address.';
  }
  function initDecks() {
    E.deckSt = null; E.deckCache = new Map(); E.deckDown = new Set();
    const pop = $('#deckPop'), btn = $('#deckBtn');
    btn.addEventListener('click', (e) => { e.stopPropagation(); $('#remotePop').classList.add('hidden'); pop.classList.toggle('hidden'); renderDeckPanel(); });
    $('#remoteBtn').addEventListener('click', () => pop.classList.add('hidden'));
    document.addEventListener('click', (e) => { if (!e.target.closest('#deckPop') && !e.target.closest('#deckBtn')) pop.classList.add('hidden'); });
    $('#dkOn').addEventListener('change', (e) => { S.streamdeck.on = e.target.checked; saveUiSoon(); window.native.deckEnable(S.streamdeck.on); renderDeckPanel(); });
    $('#dkBri').addEventListener('input', (e) => { S.streamdeck.brightness = clamp(Math.round(Number(e.target.value) || 0), 0, 100); $('#dkBriV').textContent = S.streamdeck.brightness + '%'; window.native.deckBrightness({ serial: '', value: S.streamdeck.brightness }); saveUiSoon(); });
    pop.addEventListener('change', (e) => {
      const c = e.target.closest('[data-dkv]'), add = e.target.id === 'dkAddVis';
      if (add) { E.dkAddShow = e.target.checked; renderDeckPanel(); return; }
      if (!c) return;
      const it = c.dataset.dkv ? fireItem(c.dataset.dkv) : null;
      if (it) setFireFlag(it, 'hidden', !c.checked); else E.dkAddShow = c.checked;
      renderDeckPanel();
    });
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dk]');
      if (!b) return;
      const a = b.dataset.dk;
      if (a === 'retry') window.native.deckRetry();
      else if (a === 'add') { addDeckItem(b.dataset.model, b.dataset.serial); renderDeckPanel(); }
      else if (a === 'addmodel') { addDeckItem($('#dkModel').value, ''); renderDeckPanel(); }
      else if (a === 'show') { fireSel = b.dataset.id; S.ui.fireEdit = true; if (S.ui.page !== 'fire') setPage('fire'); else renderFire(); pop.classList.add('hidden'); }
      else if (a === 'copybody') { try { navigator.clipboard.writeText('{"id":"Button 1"}'); setStatus('Copied: {"id":"Button 1"}: change the name to your button'); } catch (_) { /* */ } }
    });
    window.native.onDeckDevices((st) => {
      const before = new Set(deckDevs().map((d) => d.serial));
      E.deckSt = st;
      const now = deckDevs();
      for (const s of [...E.deckCache.keys()]) if (!now.some((d) => d.serial === s)) E.deckCache.delete(s);
      for (const d of now) if (!before.has(d.serial)) { E.deckCache.delete(d.serial); window.native.deckBrightness({ serial: d.serial, value: S.streamdeck.brightness }); }
      renderDeckPanel(); refreshDeckEls(); queueRemoteLayout();
    });
    window.native.onDeckInput(onDeckInput);
    setInterval(() => { if (deckDevs().some((d) => { const L = deckLayout(d.model); return L && L.lcds.length && !L.encoders.length; })) deckPaint(); }, 200);   // Neo info bar: timecode
    window.native.deckStatus().then((st) => { E.deckSt = st; renderDeckPanel(); refreshDeckEls(); }).catch(() => { /* */ });
    window.native.deckEnable(!!S.streamdeck.on);
  }

  // ---- remote access (iPad / phone / any browser on the network)
  let remTimer = 0, remRunKey = '', remRunAt = 0;
  function remoteLayoutPayload() {
    return {
      layout: { rpx: cleanDefaults(S.defaults).rpx, pages: S.fire.pages, nav: S.fire.nav, tcbar: S.fire.tcbar !== false, trans: SCPageTrans.clean(S.fire.ptrans), lockfs: S.fire.lockfs !== false, grid: gridN(), org: ORGC(gridN()), frame: S.fire.frame.ratio === 'off' ? null : S.fire.frame,
        media: Object.fromEntries(Object.entries(S.fire.media).map(([k, m]) => [k, { w: m.w, h: m.h, type: m.type }])),     // picture sizes; the pictures themselves come from /media/<id>
        items: S.fire.items.filter((it) => !it.hidden).map((it) => Object.assign({ page: it.page }, it.kind === 'deck'
        ? { id: it.id, kind: 'deck', x: it.x, y: it.y, w: it.w, h: it.h, color: it.color, html: deckHtml(it, '', false, '') }      // a picture of the Stream Deck (labels, colours, knobs) for the Show window / remote
        : it.kind === 'text'
        ? { id: it.id, kind: 'text', x: it.x, y: it.y, w: it.w, h: it.h, text: it.text, color: it.color, size: it.size, align: it.align, valign: it.valign, bold: it.bold, italic: it.italic, font: it.font, press: !!it.btn, mode: it.btn ? it.mode : undefined, state: !!(it.btn && it.state) }
        : it.kind === 'image'
        ? { id: it.id, kind: 'image', x: it.x, y: it.y, w: it.w, h: it.h, media: it.media, fit: it.fit, opacity: it.opacity, blur: it.blur || 0, bg: !!it.bg, rot: it.rot || 0, flipH: !!it.flipH, flipV: !!it.flipV, color: it.color, press: !!it.btn, mode: it.btn ? it.mode : undefined, state: !!(it.btn && it.state) }
        : it.kind === 'tlinsp'
        ? { id: it.id, kind: 'tlinsp', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, fsz: MON_SIZES[it.fsz][1], wo: { host: woDirOf(it) ? woDirOf(it).ip : '', tl: it.tl } }
        : it.kind === 'monitor'
        ? (it.mode === 'wo'
          ? { id: it.id, kind: 'monitor', mode: 'wo', density: it.density || 'cozy', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, fsz: MON_SIZES[it.fsz][1], wo: { host: woDirOf(it) ? woDirOf(it).ip : '', all: it.woAll, tls: it.woTls, sort: it.woSort } }
          : { id: it.id, kind: 'monitor', density: it.density || 'cozy', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, fsz: MON_SIZES[it.fsz][1], detail: it.detail, mon: monData(it) })
        : it.kind === 'macro'
        ? { id: it.id, kind: 'button', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, sub: it.showSub ? macroSummary(it) : '', cues: [], mode: 'momentary', state: false, icon: it.icon || '', lpos: it.lpos || '', lsz: it.lsz || 0, isz: it.isz || 0, lpd: it.lpd, trans: it.trans || 0 }
        : it.kind === 'icon'
        ? { id: it.id, kind: 'icon', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0, flipH: !!it.flipH, flipV: !!it.flipV, icon: it.icon || '', lpos: it.lpos || '', lpd: it.lpd, cues: it.actions.filter((a) => a.type === 'cue' && a.cueId).map((a) => a.cueId), mode: it.mode, state: !!it.state, trans: it.trans || 0 }
        : it.kind === 'button'
        ? { id: it.id, kind: 'button', label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, sub: it.showSub ? itemSummary(it) : '', cues: it.actions.filter((a) => a.type === 'cue' && a.cueId).map((a) => a.cueId), mode: it.mode, state: !!it.state, icon: it.icon || '', lpos: it.lpos || '', lsz: it.lsz || 0, isz: it.isz || 0, lpd: it.lpd, trans: it.trans || 0 }
        : { id: it.id, kind: it.kind, trans: it.trans || 0, icon: it.icon || '', lpos: it.lpos || '', lpd: it.lpd, label: it.label, color: it.color, x: it.x, y: it.y, w: it.w, h: it.h, vertical: isVert(it), bipolar: !!it.bipolar, min: it.min, max: it.max, def: it.def, type: it.type, showValue: it.showValue, onRelease: it.onRelease, value: it.value, wrap: !!it.wrap, centerBtn: !!it.centerBtn }, it.enabled ? {} : { disabled: true })) },
      theme: { vars: themeVars(S.theme), scheme: schemeOf(S.theme), look: LOOKS[S.theme.look] ? S.theme.look : 'classic' }
    };
  }
  function queueRemoteLayout() {
    if (!remLive()) return;
    clearTimeout(remTimer);
    remTimer = setTimeout(() => { pushRemoteMedia(); window.native.remoteLayout(remoteLayoutPayload()); }, 80);
  }
  // pictures go to the remote server only when the set changes (they can be big)
  let remMediaKey = null;
  function pushRemoteMedia(force) {
    const M = S.fire.media, key = Object.keys(M).map((k) => k + ':' + M[k].data.length).join('|');
    if (!force && key === remMediaKey) return;
    remMediaKey = key;
    window.native.remoteMedia(Object.fromEntries(Object.entries(M).map(([k, m]) => [k, m.data])));
  }
  function pushRemoteRun(force) {
    if (!remLive()) return;
    const now = performance.now();
    const run = { state: document.body.dataset.state, tc: $('#tcDisplay').textContent, label: miniLabel(), tod: !!(E.tod && E.active && E.active.tod), activeCueId: E.active && E.active.kind === 'cue' && S.cues[E.active.index] ? S.cues[E.active.index].id : '' };
    const key = run.tc + '|' + run.state + '|' + run.label;
    if (!force && (key === remRunKey || (now - remRunAt < 100 && run.state === E.remState))) return;
    remRunKey = key; remRunAt = now; E.remState = run.state;
    window.native.remoteRun(run);
  }
  async function applyRemote() {
    const r = S.remote;
    if (r.on) {
      const res = await window.native.remoteStart({ port: r.port, pin: r.pin });
      E.remote = res;
      if (!res.ok) { r.on = false; setStatus(res.error, 'err'); }
      else { pushRemoteMedia(true); window.native.remoteLayout(remoteLayoutPayload()); pushRemoteRun(true); monKick(); }
    } else { await window.native.remoteStop(); E.remote = null; }
    renderRemotePanel();
  }
  function renderRemotePanel() {
    const r = S.remote, ok = E.remote && E.remote.ok;
    $('#remOn').checked = r.on; $('#remPort').value = r.port; if (document.activeElement !== $('#remPin')) $('#remPin').value = r.pin;
    $('#remoteBtn').classList.toggle('on', !!ok);
    $('#remUrls').innerHTML = ok ? E.remote.urls.map((u) => `<button class="url" data-url="${esc(u.url)}" title="Click to copy"><span>${esc(u.url)}</span><small>${esc(u.name)}</small></button>`).join('') || '<div class="muted">No network connection found — connect this PC to the same Wi-Fi / LAN as your iPad.</div>' : '';
    $('#remMsg').textContent = ok
      ? (r.pin ? 'PIN protected. ' : '⚠ No PIN: anyone on this network can press your buttons. ') + 'Type one of these addresses into Safari / Chrome on the iPad. On iPad: Share ▸ Add to Home Screen for a full-screen app. The first time, allow Show Captain through the Windows firewall.'
      : 'Off. Turn it on to control the Fire page from any browser on your network.';
    $('#remoteCount').textContent = '';
  }
  // ---- pop-out Show window (PC): it shows the remote page, so it is fed like an iPad
  async function popOpen() {
    const r = await window.native.popOpen().catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
    if (!r || !r.ok) setStatus('Could not open the Show window' + (r && r.error ? ': ' + r.error : ''), 'err');
  }
  function popState(on) {
    E.pop = !!on;
    if (on) { pushRemoteMedia(true); window.native.remoteLayout(remoteLayoutPayload()); pushRemoteRun(true); monKick(); }
  }
  function initRemote() {
    if (window.native.onPopState) { window.native.onPopState((p) => popState(p && p.on)); window.native.popStatus().then((p) => { if (p && p.on) popState(true); }).catch(() => {}); }
    const pop = $('#remotePop'), btn = $('#remoteBtn');
    btn.addEventListener('click', (e) => { e.stopPropagation(); pop.classList.toggle('hidden'); renderRemotePanel(); });
    document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) pop.classList.add('hidden'); });
    $('#remOn').addEventListener('change', (e) => { S.remote.on = e.target.checked; saveUiSoon(); applyRemote(); });
    $('#remPort').addEventListener('change', (e) => { S.remote.port = clamp(Math.round(Number(e.target.value) || 8088), 1024, 65535); saveUiSoon(); if (S.remote.on) applyRemote(); else renderRemotePanel(); });
    $('#remPin').addEventListener('change', (e) => { S.remote.pin = e.target.value.trim().slice(0, 32); saveUiSoon(); if (S.remote.on) applyRemote(); });
    $('#remUrls').addEventListener('click', (e) => {
      const b = e.target.closest('[data-url]'); if (!b) return;
      try { navigator.clipboard.writeText(b.dataset.url); setStatus('Address copied: ' + b.dataset.url); } catch (_) { /* */ }
    });
    // Bitfocus Companion (Generic HTTP) and other tools may name a button by its label instead of its id
    const remoteTarget = (id) => {
      const it = fireItem(id); if (it) return it;
      const n = String(id || '').trim().toLowerCase();
      return n ? S.fire.items.find((i) => i.kind !== 'deck' && String(i.label).trim().toLowerCase() === n) : undefined;
    };
    window.native.onRemotePress(({ id, phase, wo, turn }) => {
      if (id === '__devmap') { E.dmRemoteUntil = Date.now() + 70000; monCheckNow(); return; }       // an iPad has the Device map open: keep checking for a minute
      const it = remoteTarget(id); if (!it || it.hidden) return;
      if (isWo(it)) {                                    // iPad: play / pause / stop / seek a WATCHOUT timeline, or an eye click for the Timeline inspector
        if (!wo || it.enabled === false) return;
        if (wo.act === 'view') { if (it.kind === 'monitor' && woModel(it).tls.some((t) => t.id === wo.tl)) woToInspector(it, wo.tl); return; }
        woTransport(it, wo.tl, wo.act, wo.time); return;
      }   // iPad: play / pause / stop a WATCHOUT timeline
      if (it.kind === 'monitor') { if (phase !== 'up') monCheckNow(); return; }      // tap a monitor on the iPad: check again now
      if (it.sub === 'key') { deckKeyPress(it, phase === 'up' ? 'up' : 'down'); queueRemoteLayout(); return; }      // a virtual Stream Deck key pressed on the iPad / Show window
      if (it.sub === 'dial') { if (turn) deckTurn(it, turn); else if (phase !== 'up') deckPush(it); queueRemoteLayout(); return; }
      if (it.enabled === false) { if (phase !== 'up') remoteEvt('result', { id, ok: false }); return; }
      if (it.kind === 'knob') { if (phase !== 'up') { it.wrap = !it.wrap; renderFire(); scheduleSave(); } return; }      // knob centre button
      if (it.kind === 'macro') { if (phase !== 'up') fireMacro(it); return; }
      if (!isBtn(it)) return;
      const up = phase === 'up';
      if (it.mode === 'release' ? up : !up) fireButton(it);
    });
    window.native.onRemoteSlider(({ id, value, final }) => {
      const it = remoteTarget(id);
      if (!it || (it.kind !== 'slider' && it.kind !== 'knob') || !Number.isFinite(value)) return;
      if (it.enabled === false || it.hidden) { remoteEvt('value', { id, value: it.value }); return; }      // snap the remote's fader back
      it.value = clamp(it.type === 'i' ? Math.round(value) : value, it.min, it.max);
      paintSliderEl(it);
      const el = fireEl(id);
      if (el) { el.classList.add('active'); clearTimeout(el._t); el._t = setTimeout(() => { const e2 = fireEl(id); if (e2) e2.classList.remove('active'); }, final ? 350 : 250); }
      if (!it.onRelease || final) sliderSend(it, !!final);
      if (final) scheduleSave();
      remoteEvt('value', { id, value: it.value });
    });
    setInterval(async () => {
      if (!E.remote || !E.remote.ok) return;
      const st = await window.native.remoteStatus();
      $('#remoteCount').textContent = st.clients ? `· ${st.clients}` : '';
      E.remClients = st.clients || 0;
    }, 2500);
  }

  // ---- interaction
  function initFire() {
    const grid = $('#fireGrid'), insp = $('#fireInsp');
    $('#fireAddBtn').addEventListener('click', () => addFireItem('button'));
    $('#fireAddSlider').addEventListener('click', () => addFireItem('slider'));
    $('#fireAddKnob').addEventListener('click', () => addFireItem('knob'));
    $('#fireAddMacro').addEventListener('click', () => addFireItem('macro'));
    const list = $('#fireList');
    const folderOf = (id) => (S.fire.folders || []).find((f) => f.id === id);
    const renameFolder = async (fo) => {
      const name = await askText('Rename folder', fo.name);
      if (name && name.trim()) { fo.name = name.trim().slice(0, 40); renderFire(); scheduleSave(); setStatus(`Folder renamed to “${fo.name}”`); }
    };
    list.addEventListener('click', (e) => {
      const fr = e.target.closest('.ffold'), fo = fr && folderOf(fr.dataset.fid);
      if (fo) {
        const b = e.target.closest('[data-fl]'), a = b && b.dataset.fl;
        if (a === 'feye') { const mem = S.fire.items.filter((i) => i.folder === fo.id), hide = !mem.every((i) => i.hidden); mem.forEach((i) => { i.hidden = hide; }); renderFire(); scheduleSave(); setStatus(`Folder “${fo.name}”: ${hide ? 'hidden' : 'shown'}`); }
        else if (a === 'fren') { renameFolder(fo); }
        else if (a === 'fdel') { S.fire.items.forEach((i) => { if (i.folder === fo.id) i.folder = ''; }); S.fire.folders = S.fire.folders.filter((f) => f !== fo); renderFire(); scheduleSave(); setStatus(`Folder “${fo.name}” deleted (its elements are still there)`); }
        else { fo.open = !fo.open; renderFireList(); scheduleSave(); }
        return;
      }
      const row = e.target.closest('.frow'), it = row && fireItem(row.dataset.id);
      if (!it) return;
      if (e.target.closest('[data-fl="eye"]')) { setFireFlag(it, 'hidden', !it.hidden); return; }
      if (e.target.closest('[data-fl="lock"]')) { setFireFlag(it, 'locked', !it.locked); return; }
      if (e.target.closest('label.check')) return;            // the enable tick has its own change handler
      if ((e.ctrlKey || e.metaKey || e.shiftKey) && it.kind !== 'deck') {
        // Like Windows: Ctrl+click adds / removes one element; Shift+click (or Ctrl+Shift+click) takes everything between the last clicked row and this one, up or down the list
        const cur0 = fireSel && fireItem(fireSel);
        if (e.shiftKey) {
          const rows = $$('#fireList .frow', list).map((r) => r.dataset.id).filter((id) => { const q = fireItem(id); return q && q.kind !== 'deck' && !q.sub; });
          const a = rows.indexOf(fireAnchor && fireItem(fireAnchor) ? fireAnchor : (fireSel || it.id)), b = rows.indexOf(it.id);
          if (a >= 0 && b >= 0) {
            const range = rows.slice(Math.min(a, b), Math.max(a, b) + 1);
            fireMulti = new Set((e.ctrlKey || e.metaKey) ? [...multiIds(), ...range] : range); fireSel = it.id;
            if (!fireAnchor) fireAnchor = rows[a];
            renderFire(); return;
          }
        }
        if (!multiIds().length) fireMulti = new Set(cur0 && cur0.kind !== 'deck' && !cur0.sub ? [cur0.id] : []);
        if (fireMulti.has(it.id) && fireMulti.size > 1) { fireMulti.delete(it.id); if (fireSel === it.id) fireSel = [...fireMulti][0]; }
        else { fireMulti.add(it.id); fireSel = it.id; }
        fireAnchor = it.id;
        renderFire(); return;
      }
      fireAnchor = it.id;
      fireMulti = new Set([it.id]); fireSel = it.id; renderFire();
      const el = fireEl(it.id); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    list.addEventListener('dblclick', async (e) => {      // rename a folder
      const fr = e.target.closest('.ffold'), fo = fr && folderOf(fr.dataset.fid);
      if (!fo || e.target.closest('button')) return;
      renameFolder(fo);
    });
    // drag an element onto a folder to file it there; drop on the empty part of the list to take it out
    let drag = null;                                    // { kind: 'item' | 'folder', id }
    const clearDrop = () => { list.querySelectorAll('.dropt, .dro-up, .dro-dn').forEach((n) => n.classList.remove('dropt', 'dro-up', 'dro-dn')); list.classList.remove('dropt'); };
    // where would a drop land? { el, mode: 'above' | 'below' | 'into' | 'end' }
    const dropAt = (e) => {
      const t0 = e.target.closest('.frow, .ffold');
      if (!t0 || !list.contains(t0)) return { el: null, mode: 'end' };
      const r = t0.getBoundingClientRect(), q = (e.clientY - r.top) / Math.max(1, r.height);
      if (t0.classList.contains('ffold') && drag.kind === 'item') return { el: t0, mode: q < 0.28 ? 'above' : q > 0.72 && !t0.classList.contains('open') ? 'below' : 'into' };
      return { el: t0, mode: q < 0.5 ? 'above' : 'below' };
    };
    list.addEventListener('dragstart', (e) => {
      if (listViewActive()) { e.preventDefault(); return; }
      const f = e.target.closest('.ffold'), r = !f && e.target.closest('.frow');
      if (!f && !r) return;
      drag = f ? { kind: 'folder', id: f.dataset.fid } : { kind: 'item', id: r.dataset.id };
      e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', drag.id); } catch (_) { /* ok */ }
    });
    list.addEventListener('dragend', () => { drag = null; clearDrop(); });
    list.addEventListener('dragover', (e) => {
      if (!drag) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      clearDrop();
      const d = dropAt(e);
      if (!d.el) list.classList.add('dropt');
      else d.el.classList.add(d.mode === 'into' ? 'dropt' : d.mode === 'above' ? 'dro-up' : 'dro-dn');
    });
    list.addEventListener('drop', (e) => {
      if (!drag) return;
      e.preventDefault();
      const dg = drag, d = dropAt(e);
      drag = null; clearDrop();
      const top = layerEntries();
      const entryOf = (el) => (el.classList.contains('ffold') ? top.findIndex((x) => x.f && x.f.id === el.dataset.fid) : top.findIndex((x) => (x.it && x.it.id === el.dataset.id) || (x.mem && x.mem.some((m) => m.id === el.dataset.id))));
      let msg = '';
      if (dg.kind === 'folder') {
        const from = top.findIndex((x) => x.f && x.f.id === dg.id); if (from < 0) return;
        const [ent] = top.splice(from, 1);
        let at = top.length;
        if (d.el) { const k = entryOf(d.el); if (k >= 0) at = d.mode === 'above' ? k : k + 1; }
        top.splice(at, 0, ent);
        msg = `Folder “${ent.f.name}” moved`;
      } else {
        const its = groupOf(dg.id), it = its[0]; if (!it) return;     // all selected elements travel together, in their current order
        const pieces = () => its.map((x) => ({ it: x }));
        liftOut(top, its);                                      // lift them out of where they are now
        if (!d.el) top.push(...pieces());
        else {
          const k = entryOf(d.el), ent = top[k];
          if (k < 0) top.push(...pieces());
          else if (d.el.classList.contains('ffold')) {
            if (d.mode === 'into') { its.forEach((x) => { x.folder = ent.f.id; }); ent.f.open = true; ent.mem.unshift(...its); }
            else top.splice(d.mode === 'above' ? k : k + 1, 0, ...pieces());
          } else if (ent.mem) {                                 // dropped next to an element inside a folder
            const m = ent.mem.findIndex((x) => x.id === d.el.dataset.id);
            its.forEach((x) => { x.folder = ent.f.id; }); ent.mem.splice(d.mode === 'above' ? m : m + 1, 0, ...its);
          } else top.splice(d.mode === 'above' ? k : k + 1, 0, ...pieces());
        }
        msg = its.length > 1 ? `${its.length} elements moved` : `“${itemName(it)}” moved`;
      }
      commitLayers(top);
      renderFire(); scheduleSave(); setStatus(msg + ' — top of the list is in front, bottom is at the back');
    });
    bindFireZoom();
    $('#fireSort').addEventListener('click', (e) => sortMenu(e.currentTarget));
    $('#fireFilter').addEventListener('click', (e) => filterPop(e.currentTarget));
    $('#fireListView button').addEventListener('click', () => setListView({ sort: '', text: '', kinds: new Set() }));
    $('#fireAddFolder').addEventListener('click', async () => {
      const mine = (S.fire.folders || []).filter((f) => f.page === curPage());
      if (mine.length >= 50) { setStatus('50 folders is the most a page can have', 'warn'); return; }
      let k = mine.length + 1; while (mine.some((f) => f.name === `Folder ${k}`)) k++;
      const name = await askText('New folder', `Folder ${k}`);
      if (!name || !name.trim()) return;
      const f = { id: mkid(), page: curPage(), name: name.trim().slice(0, 40), open: true };
      if (!S.fire.folders) S.fire.folders = [];
      S.fire.folders.push(f);
      const sel = fireSel && fireItem(fireSel);       // selected elements go straight into the new folder
      if (multiIds().length > 1) { renderFire(); moveToFolder(multiIds().filter((id) => { const i = fireItem(id); return i && i.page === f.page; }), f.id); return; }
      if (sel && sel.page === f.page && !sel.sub && sel.kind !== 'deck') sel.folder = f.id;
      renderFire(); scheduleSave(); setStatus(`Folder “${f.name}” added: drag elements onto it`);
    });
    list.addEventListener('change', (e) => {
      if (e.target.dataset.fl !== 'en') return;
      const it = fireItem(e.target.closest('.frow').dataset.id);
      if (it) setFireFlag(it, 'enabled', e.target.checked);
    });
    $('#fireTop').addEventListener('click', () => { S.ui.panelTop = !S.ui.panelTop; applyTop(); saveUiSoon(); setStatus(S.ui.panelTop ? 'Surface stays on top of other windows' : 'Surface no longer stays on top'); });
    if (window.native.winTopGet) window.native.winTopGet().then((v) => { if (v !== null && v !== undefined && !!v !== !!S.ui.panelTop) { S.ui.panelTop = !!v; applyTop(); saveUiSoon(); } }).catch(() => {});      // came from TC Cue: keep its AOT
    { const ab = $('#aotBtn'); if (ab) ab.addEventListener('click', () => { S.ui.panelTop = !S.ui.panelTop; applyTop(); saveUiSoon(); setStatus(S.ui.panelTop ? 'Surface stays on top of other windows' : 'Surface no longer stays on top'); }); }
    $('#fireAddMonitor').addEventListener('click', () => addFireItem('monitor'));
    $('#fireAddTli').addEventListener('click', () => addFireItem('tlinsp'));
    $('#fireAddText').addEventListener('click', () => addFireItem('text'));
    $('#fireAddIcon').addEventListener('click', () => addFireItem('icon'));
    $('#fireAddImage').addEventListener('click', () => addFireItem('image'));
    const pbar = $('#firePages');
    pbar.addEventListener('click', (e) => {
      const pg = e.target.closest('[data-pg]'), pa = e.target.closest('button[data-pa]');
      if (pg) goPage(pg.dataset.pg);
      else if (pa && !pa.disabled) firePageAct(pa.dataset.pa);
    });
    // drag a page tab left / right to reorder the pages (pages keep their elements, numbering and selection; the remote follows the same order)
    let pgDrag = null;
    const pgClear = () => pbar.querySelectorAll('.pg-dl, .pg-dr').forEach((n) => n.classList.remove('pg-dl', 'pg-dr'));
    const pgDrop = (e) => { const t = e.target.closest('[data-pg]'); if (!t || t.dataset.pg === pgDrag) return null; const r = t.getBoundingClientRect(); return { id: t.dataset.pg, after: e.clientX > r.left + r.width / 2, el: t }; };
    pbar.addEventListener('dragstart', (e) => {
      const t = S.ui.fireEdit && e.target.closest && e.target.closest('[data-pg]'); if (!t) return;
      pgDrag = t.dataset.pg; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', pgDrag); } catch (_) { /* ok */ }
      t.classList.add('pg-drag');
    });
    pbar.addEventListener('dragover', (e) => {
      if (!pgDrag) return; e.preventDefault(); pgClear();
      const d = pgDrop(e); if (d) d.el.classList.add(d.after ? 'pg-dr' : 'pg-dl');
    });
    pbar.addEventListener('drop', (e) => {
      if (!pgDrag) return; e.preventDefault();
      const d = pgDrop(e), P = S.fire.pages, from = P.findIndex((p) => p.id === pgDrag);
      pgClear(); pgDrag = null;
      if (!d || from < 0) return;
      const [pg] = P.splice(from, 1);
      let to = P.findIndex((p) => p.id === d.id); if (d.after) to++;
      P.splice(to, 0, pg);
      renderFire(); scheduleSave(); setStatus(`Page “${pg.name}” moved`);
    });
    pbar.addEventListener('dragend', () => { pgClear(); pgDrag = null; pbar.querySelectorAll('.pg-drag').forEach((n) => n.classList.remove('pg-drag')); });
    pbar.addEventListener('click', (e) => {
      const z = e.target.closest('[data-pz]'); if (!z) return;
      const k = z.dataset.pz;
      if (k === 'in') fireZoomTo(fireZoom * 1.25); else if (k === 'out') fireZoomTo(fireZoom / 1.25); else if (k === 'reset') fireZoomTo(1); else if (k === 'fit') fireFit(); else if (k === 'frame') fireFitFrame();
    });
    pbar.addEventListener('dblclick', (e) => { if (S.ui.fireEdit && e.target.closest('[data-pg]')) firePageAct('rename'); });
    pbar.addEventListener('change', (e) => {
      const a = e.target.dataset.pa;
      if (a === 'frame') setFrameRatio(e.target.value);
      else if (a === 'grid') setGrid(e.target.value);
      else if (a === 'ptype' || a === 'pms' || a === 'pangle' || a === 'pfeather') {
        const t = SCPageTrans.clean(S.fire.ptrans), k = { ptype: 'type', pms: 'ms', pangle: 'angle', pfeather: 'feather' }[a];
        t[k] = a === 'ptype' ? e.target.value : Number(e.target.value); S.fire.ptrans = SCPageTrans.clean(t);
        if (a === 'ptype') renderFire(); queueRemoteLayout(); scheduleSave();
        setStatus(`Page transition: ${SCPageTrans.TYPES[S.fire.ptrans.type]}${S.fire.ptrans.type === 'wipe' ? ` at ${S.fire.ptrans.angle}°, feather ${S.fire.ptrans.feather} %` : ''}`);
      }
      else if (a === 'lockfs') { S.fire.lockfs = e.target.checked; queueRemoteLayout(); scheduleSave(); setStatus(S.fire.lockfs ? 'Lock button shown in full screen' : 'Lock button hidden in full screen (Show window, iPad and browser)'); }
      else if (a === 'tcbar') { S.fire.tcbar = e.target.checked; queueRemoteLayout(); scheduleSave(); setStatus(S.fire.tcbar ? 'Timecode shown at the top of the Show window and remote' : 'Timecode hidden in the Show window and remote'); }
      else if (a === 'nav') { S.fire.nav = e.target.checked; renderFire(); scheduleSave(); setStatus(S.fire.nav ? 'Page bar shown in Show mode' : 'Page bar hidden in Show mode (Page Up / Page Down or “Go to a Surface page” buttons still switch pages)'); }
    });
    $$('#fireMode button').forEach((b) => b.addEventListener('click', () => {
      const edit = b.dataset.mode === 'edit';
      if (!edit && !ENGINE && window.native.popOpen) { popOpen(); return; }       // Show opens in a window of its own; this window stays in Edit
      S.ui.fireEdit = edit; if (!edit) fireSel = null; renderFire(); saveUiSoon();
    }));
    // Lock (Show mode): covers the whole window until someone slides to unlock; an optional message shows on the cover
    $('#fireLock').addEventListener('click', () => SCLock.ask((msg) => { SCLock.lock(msg); setStatus(msg ? 'Controls locked: ' + msg : 'Controls locked'); }));
    $$('.pagetab').forEach((b) => b.addEventListener('click', () => setPage(b.dataset.page)));

    const sliderValue = (it, el, ev) => {
      const tr = $('.ftrack', el).getBoundingClientRect();
      let t = isVert(it) ? 1 - (ev.clientY - tr.top) / tr.height : (ev.clientX - tr.left) / tr.width;
      t = clamp(t, 0, 1);
      let v = it.min + t * (it.max - it.min);
      if (it.type === 'i') v = Math.round(v);
      it.value = clamp(v, it.min, it.max);
      const pct = ((it.value - it.min) / ((it.max - it.min) || 1)) * 100;
      $('.ffill', el).style.cssText = fillCss(it, pct);
      $('.fthumb', el).style[isVert(it) ? 'bottom' : 'left'] = pct + '%';
      const fv = $('.fval', el); if (fv) fv.textContent = fmtSlider(it, it.value);
    };

    grid.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const frh = S.ui.fireEdit && e.target.closest('.ffr-tag, .ffr-rz');
      if (frh) { frameDrag(e, frh.classList.contains('ffr-rz')); return; }
      let el = e.target.closest('.fitem');
      if (!el) { if (S.ui.fireEdit) marquee(e); return; }
      const it = fireItem(el.dataset.id);
      if (!it) return;
      e.preventDefault();
      if (S.ui.fireEdit) {                                   // ---- edit: select, move, resize
        const pgBtn = it.kind === 'deck' && e.target.closest('[data-dpgn]');
        if (pgBtn) { deckGoPage(it, dpgOf(it) + Number(pgBtn.dataset.dpgn)); return; }          // ◀ ▶ in the deck's title bar
        const subEl = it.kind === 'deck' && e.target.closest('[data-sub]');
        if (subEl) { const sb = subEl.dataset.sub; fireSel = subId(it.id, sb[0], Number(sb.slice(1))); renderFire(); return; }   // a Stream Deck key / knob
        if ((e.ctrlKey || e.metaKey || e.shiftKey) && it.kind !== 'deck') {      // add to / remove from the selection
          const cur0 = fireSel && fireItem(fireSel);
          if (!multiIds().length) fireMulti = new Set(cur0 && cur0.kind !== 'deck' && !cur0.sub ? [cur0.id] : []);
          if (fireMulti.has(it.id) && fireMulti.size > 1) { fireMulti.delete(it.id); if (fireSel === it.id) fireSel = [...fireMulti][0]; }
          else { fireMulti.add(it.id); fireSel = it.id; }
          renderFire(); return;
        }
        const resize = !!e.target.closest('.rz');
        const group = inMulti(it.id) ? multiIds().map(fireItem).filter((g) => !g.locked || g === it).map((g) => ({ g, o: { x: g.x, y: g.y, w: g.w, h: g.h } })) : null;
        if (!group && fireSel !== it.id) {
          fireMulti = new Set([it.id]);
          fireSel = it.id;
          if (it.kind === 'deck') { renderFire(); el = fireEl(it.id) || el; }
          else { $$('.fitem', grid).forEach((n) => n.classList.toggle('sel', n === el)); renderFireInsp(); syncListSel(); }
        }
        if (it.locked) return;                                  // a locked element only gets selected
        const cell = fireCell(), x0 = e.clientX, y0 = e.clientY, o = { x: it.x, y: it.y, w: it.w, h: it.h };
        let moved = false;
        const mv = (ev) => {
          let dx = Math.round((ev.clientX - x0) / cell), dy = Math.round((ev.clientY - y0) / cell);
          if (!resize && ev.shiftKey) { if (Math.abs(ev.clientX - x0) >= Math.abs(ev.clientY - y0)) dy = 0; else dx = 0; }      // moving with Shift held: only across or only up / down, whichever way the mouse went further
          const v0 = it.kind === 'slider' && isVert(it);
          // while resizing: Shift keeps the shape (aspect ratio), Alt resizes from the centre, Shift + Alt (or Shift + Ctrl) does both
          const keepAR = ev.shiftKey, centre = ev.altKey || (ev.ctrlKey && ev.shiftKey);
          const rbox = (b, g) => {
            const k = centre ? 2 : 1;
            let w = b.w + k * dx, h = b.h + k * dy;
            if (keepAR) { const s = Math.max(w / b.w, h / b.h); w = Math.round(b.w * s); h = Math.round(b.h * s); }
            w = clamp(w, 1, maxW(g)); h = clamp(h, 1, maxH(g));
            return centre ? { x: clamp(b.x - Math.floor((w - b.w) / 2), 0, 120 * gridN()), y: clamp(b.y - Math.floor((h - b.h) / 2), 0, 120 * gridN()), w, h } : { x: b.x, y: b.y, w, h };
          };
          if (resize && it.kind === 'deck') {              // Stream Deck: scale the whole picture, keys stay square
            const L = deckLayout(it.model), b = deckSize(L, 1);
            it.scale = deckScale(Math.max((o.w + dx) / b.w, (o.h + dy) / b.h));
            Object.assign(it, deckSize(L, it.scale));
          }
          else if (resize) Object.assign(it, rbox(o, it));
          else { it.x = clamp(o.x + dx, 0, 120 * gridN()); it.y = clamp(o.y + dy, 0, 120 * gridN()); }
          if (dx || dy) moved = true;
          if (it.kind === 'slider' && isVert(it) !== v0) { renderFire(); el = fireEl(it.id) || el; }   // fader turned the other way as you resized
          if (group) for (const { g, o: go } of group) {          // the rest of the selection moves / resizes with it
            if (g === it) continue;
            if (resize) Object.assign(g, rbox(go, g));
            else { g.x = clamp(go.x + dx, 0, 120 * gridN()); g.y = clamp(go.y + dy, 0, 120 * gridN()); }
            const ge = fireEl(g.id); if (ge) Object.assign(ge.style, { left: g.x * cell + 'px', top: g.y * cell + 'px', width: g.w * cell + 'px', height: g.h * cell + 'px' });
          }
          Object.assign(el.style, { left: it.x * cell + 'px', top: it.y * cell + 'px', width: it.w * cell + 'px', height: it.h * cell + 'px' });
          if (!resize) paintGuides(group ? group.map((q) => q.g) : [it], cell); else clearGuides();
        };
        const up = () => { window.removeEventListener('pointermove', mv); clearGuides(); if (moved) { renderFire(); scheduleSave(); } else if (group) { fireMulti = new Set([it.id]); fireSel = it.id; renderFire(); } };   // a plain click inside a multi-selection narrows it to that element
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', up, { once: true });
        return;
      }
      if (!it.enabled) { setStatus(`“${it.label || KIND_NAME[it.kind]}” is disabled`, 'warn'); return; }
      if (it.kind === 'deck') { deckPointer(it, e); return; }   // ---- run: the Stream Deck picture works like the device
      if (isWo(it)) {                                        // ---- run: WATCHOUT timelines / Timeline inspector (buttons, or drag the playhead / ruler to move the time)
        if (WOTL.drag(el, e, (tl, ms, fin) => woTransport(it, tl, 'seek', ms, fin))) return;
        const b = e.target.closest('[data-wa]'); if (b) woClick(it, b); return;
      }
      if (it.kind === 'monitor') {                           // ---- run: click a monitor to check again now; the Hardware status header opens / closes its pane
        const mk = e.target.closest('.mrow[data-mk]'); if (mk) { const f = woUi(it.id).fold, k = 'hw:' + mk.dataset.mk; f[k] = !f[k]; paintMonitors(); return; }
        monCheckNow(); return;
      }
      if (isBtn(it) || it.kind === 'macro') {     // ---- run: press (momentary / toggle) or release; a macro fires on press (a text that acts as a button too)
        el.classList.add('down'); if (window.SCHaptic) SCHaptic.tap('tap');      // MX Master 4: same moments as the Android tablet buzz
        const up = (ev) => {
          el.classList.remove('down');
          if (it.mode === 'release' && ev.type === 'pointerup') {
            const r = el.getBoundingClientRect();
            if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) pressItem(it);
            else setStatus(`“${it.label}”: released outside the button — not fired`, 'warn');
          }
          window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        };
        window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        if (it.mode !== 'release') pressItem(it);
        return;
      }
      if (it.kind === 'knob') {                              // ---- run: knob (centre button, or drag to turn)
        const svg = $('svg.kn', el);
        if (it.centerBtn && svg && inKnobCentre(svg, e)) { if (window.SCHaptic) SCHaptic.tap('tap'); it.wrap = !it.wrap; renderFire(); scheduleSave(); setStatus(`“${it.label}”: ${it.wrap ? 'circular' : 'min–max'}`); return; }
        el.classList.add('active');
        const tk = window.SCHaptic ? SCHaptic.ticker(it) : null; if (tk) SCHaptic.tap('tap');
        let lastY = e.clientY, lastX = e.clientX, last = 0, lastV = 0;
        const mv = (ev) => {
          const d = (lastY - ev.clientY) + (ev.clientX - lastX) * 0.5;
          lastY = ev.clientY; lastX = ev.clientX;
          if (!d) return;
          it.value = knobStep(it, it.value + d / (ev.shiftKey ? 1600 : 160) * ((it.max - it.min) || 1));
          paintSliderEl(it); if (tk) tk.move(it.value);
          const now = performance.now();
          if (now - lastV >= 60) { lastV = now; remoteEvt('value', { id: it.id, value: it.value }); }
          if (!it.onRelease && now - last >= 30) { last = now; sliderSend(it, false); }
        };
        const up = () => { if (tk) SCHaptic.tap('tap'); window.removeEventListener('pointermove', mv); el.classList.remove('active'); el.classList.add('sent'); setTimeout(() => el.classList.remove('sent'), 350); sliderSend(it, true); remoteEvt('value', { id: it.id, value: it.value }); scheduleSave(); };
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', up, { once: true });
        return;
      }
      // ---- run: slider drag
      let last = 0, lastV = 0;
      el.classList.add('active');
      const tk = window.SCHaptic ? SCHaptic.ticker(it) : null; if (tk) SCHaptic.tap('tap');
      sliderValue(it, el, e);
      remoteEvt('value', { id: it.id, value: it.value }); lastV = performance.now();
      if (!it.onRelease) { sliderSend(it, false); last = performance.now(); }
      const mv = (ev) => {
        sliderValue(it, el, ev); if (tk) tk.move(it.value);
        const now = performance.now();
        if (now - lastV >= 60) { lastV = now; remoteEvt('value', { id: it.id, value: it.value }); }
        if (!it.onRelease && now - last >= 30) { last = now; sliderSend(it, false); }
      };
      const up = () => { if (tk) SCHaptic.tap('tap'); window.removeEventListener('pointermove', mv); el.classList.remove('active'); el.classList.add('sent'); setTimeout(() => el.classList.remove('sent'), 350); sliderSend(it, true); remoteEvt('value', { id: it.id, value: it.value }); scheduleSave(); };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up, { once: true });
    });
    grid.addEventListener('wheel', (e) => {                // scroll a knob to turn it (knobs keep the plain wheel; only entry fields need Ctrl)
      if (S.ui.fireEdit) return;
      const dd = e.target.closest('.fdeck [data-sub^="d"]');
      if (dd) { const dk = fireItem(dd.closest('.fdeck').dataset.id), d = dk && ddials(dk)[Number(dd.dataset.sub.slice(1))]; if (d) { e.preventDefault(); deckTurn(d, e.deltaY < 0 ? 1 : -1); } return; }
      const el = e.target.closest('.fknob'), it = el && fireItem(el.dataset.id);
      if (!it || !it.enabled) return;
      e.preventDefault();
      it.value = knobStep(it, it.value + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.001 : 0.01) * ((it.max - it.min) || 1));
      if (window.SCHaptic) SCHaptic.tap('tick');                     // a light tick per wheel notch (limited, so a fast spin never buzzes)
      paintSliderEl(it); sliderSend(it, true); remoteEvt('value', { id: it.id, value: it.value }); scheduleSave();
    }, { passive: false });
    grid.addEventListener('dblclick', (e) => {
      if (S.ui.fireEdit) {      // Edit: double-click an element brings the Properties panel back (if hidden) with that element in it
        const el = e.target.closest('.fitem[data-id]'); if (!el) return;
        const sub = e.target.closest('[data-sub]'), id = sub && el.classList.contains('fdeck') ? subId(el.dataset.id, sub.dataset.sub[0], Number(sub.dataset.sub.slice(1))) : el.dataset.id;
        if (!fireItem(id)) return;
        if (fireSel !== id) { fireSel = id; fireMulti = new Set([id]); }
        if (S.ui.fireROff > 0) { S.ui.fireROff = 0; applyLayout(); saveUiSoon(); }
        renderFire();
        return;
      }
      const kn = e.target.closest('.fknob');
      if (kn) { const it = fireItem(kn.dataset.id), svg = $('svg.kn', kn); if (it && it.enabled && !(it.centerBtn && svg && inKnobCentre(svg, e))) { it.value = it.def; sliderSend(it, true); renderFire(); scheduleSave(); } return; }
      const el = e.target.closest('.fslider');
      const it = el && fireItem(el.dataset.id);
      if (!it || !it.enabled) return;
      it.value = it.def; sliderSend(it, true); renderFire(); scheduleSave();
    });

    // ---- inspector
    const cur = () => (fireSel ? fireItem(fireSel) : null);
    const applyMulti = (k, raw, live) => {                     // set one shared property on every selected element
      const items = multiIds().map(fireItem), f = MULTI_FIELDS.find((x) => x.k === k);
      if (!f || !items.length) return;
      for (const it of items) {
        let v = raw;
        if (f.t === 'bool') v = f.inv ? !raw : !!raw;
        else if (f.t === 'num') { if (raw === '' || !isFinite(Number(raw))) return; v = Number(raw); if (!f.free) v = Math.round(v); const hi = k === 'w' ? maxW(it) : k === 'h' ? maxH(it) : f.hi; v = f.free ? v : clamp(v, f.lo ?? -1e9, hi ?? 1e9); }
        else if (f.t === 'sel' && !raw) return;
        else if (f.t === 'color') { if (!HEX.test(raw)) return; v = raw.toLowerCase(); }
        if (k === 'trans') v = Math.round(v / 25) * 25;
        it[k] = v;
      }
      multiKeep = !!live; renderFire(); multiKeep = false; scheduleSave();
    };
    insp.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.mm; if (!k) return; e.stopImmediatePropagation(); if (e.target.type === 'color') applyMulti(k, e.target.value, true); }, true);
    insp.addEventListener('change', (e) => { if (e.target.dataset && 'mmfolder' in e.target.dataset) { e.stopImmediatePropagation(); if (e.target.value) moveToFolder(multiIds(), e.target.value === 'none' ? '' : e.target.value); return; } const k = e.target.dataset && e.target.dataset.mm; if (!k) return; e.stopImmediatePropagation(); applyMulti(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value, e.target.type === 'number'); }, true);
    insp.addEventListener('click', (e) => {
      const al = e.target.closest('[data-alg]');
      if (al) { e.stopImmediatePropagation(); const k = al.dataset.alg; if (k === 'undo') fireAlignUndo(); else { const v = $('[data-algv]', insp); if (v) alignGap = v.value !== '' ? Math.max(0, Number(v.value) || 0) : ''; const to = $('[data-algto]', insp); if (to) alignTo = to.value; fireAlign(k, alignGap === '' ? 1 : alignGap); } return; }
      const c = e.target.closest('[data-mmcol]'), a = e.target.closest('[data-mmact]');
      if (!c && !a) return;
      e.stopImmediatePropagation();
      if (c) { applyMulti('color', c.dataset.mmcol, false); return; }
      const ids = multiIds();
      if (a.dataset.mmact === 'one') { fireSel = ids[0]; fireMulti = new Set([fireSel]); renderFire(); }
      else if (a.dataset.mmact === 'del') fireDelete(ids);
    }, true);
    attachStepsEditor(insp, {
      steps: (ev) => { const it = cur(); if (!it || !(isBtn(it) || it.sub === 'dial')) return null; const off = ev && ev.target && ev.target.closest && ev.target.closest('[data-offlist]'); if (off) { if (!Array.isArray(it.offActions)) it.offActions = []; return it.offActions; } return it.actions; },
      edited: (ev, st) => { if (ev && ev.target && ev.target.closest && ev.target.closest('[data-offlist]') && st.of) st.own = true; },
      rerender: () => { syncOff(cur()); renderFire(); }, touch: () => { syncOff(cur()); scheduleSave(); const it = cur(), el = it && $(`.fitem[data-id="${it.id}"] .fsub`, grid); if (el) el.textContent = itemSummary(it); },
      owner: () => { const it = cur(); return it ? it.label : 'Actions'; }
    });
    insp.addEventListener('change', (e) => {      // an ON command was changed: show its new OFF copy too
      const it = cur(); if (!it || it.mode !== 'toggle' || it.split !== true || !e.target.closest('.stepsec') || e.target.closest('[data-offlist]')) return;
      setTimeout(() => { if (cur() === it) renderFire(); }, 0);
    });
    insp.addEventListener('dblclick', (e) => { if (e.target.dataset && e.target.dataset.pgbg === 'shade') { e.target.value = 0; e.target.dispatchEvent(new Event('input', { bubbles: true })); } });      // double-click the Lightness slider: back to 0
    insp.addEventListener('input', (e) => {
      const it = cur(), f = e.target.dataset.ff;
      if (e.target.dataset.pgbg === 'shade') {         // page background lightness: live while dragging
        const pg = S.fire.pages.find((p) => p.id === curPage()), v = clamp(Math.round(Number(e.target.value) || 0), -100, 100);
        if (pg && pg.bg) { pg.bg.shade = v; const vs = $('#fireScroll .fbgshade'); if (vs) vs.style.background = shadeCol(v); const bi = bgCss(pg.bg, 1); if (bi) { const sc = $('#fireScroll'), fb = $('.fbg', grid); if (sc && sc.style.backgroundImage) sc.style.backgroundImage = bi.backgroundImage; if (fb) fb.style.backgroundImage = bi.backgroundImage; } queueRemoteLayout(); scheduleSave(); }
        const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = v;
        return;
      }
      if (e.target.dataset.pgbg === 'blur') {         // page background blur: live while dragging
        const pg = S.fire.pages.find((p) => p.id === curPage()), v = clamp(Math.round(Number(e.target.value) || 0), 0, 40);
        if (pg && pg.bg) { pg.bg.blur = v; const l = $('.fpgblur', grid); if (l) { l.style.cssText = l.style.cssText.replace(/;?\s*(-webkit-)?backdrop-filter:[^;]*/g, '') + ';' + blurCss(v * fireCell() * gridN() / PX_CELL); if (S.ui.fireEdit && v > 0 && !$('.fgridl', grid)) l.insertAdjacentHTML('afterend', '<i class="fgridl"></i>'); } queueRemoteLayout(); scheduleSave(); }
        const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = v;
        return;
      }
      if (!it || !f) return;
      if (f === 'label') { it.label = e.target.value; let l = $(`.fitem[data-id="${it.id}"] .flabel`, grid);
        if (it.kind === 'icon') {       // an Icon has no label box until it gets a label: add it / drop it as you type
          const box = $(`.fitem[data-id="${it.id}"]`, grid);
          if (box && it.label && !l) { l = document.createElement('span'); l.className = 'flabel'; const ic = box.querySelector('.ficon'); if (ic) ic.after(l); else box.prepend(l); }
          if (l && !it.label) { l.remove(); l = null; }
        }
        if (l) l.textContent = it.label || KIND_NAME[it.kind]; const n = $(`#fireList .frow[data-id="${it.id}"] .fname`); if (n) n.textContent = it.label || KIND_NAME[it.kind]; refreshDeckEls(); scheduleSave(); }
      else if (f === 'host' || f === 'address' || f === 'woKey' || f === 'vmixInput' || f === 'milLayer' || f === 'stwDisplay') { it[f] = e.target.value; sliderWarned = false; scheduleSave(); }
      else if (f === 'text' && it.kind === 'text') {
        it.text = e.target.value.slice(0, 2000);
        const t = $(`.fitem[data-id="${it.id}"] .ftx`, grid); if (t) t.textContent = it.text;
        const n = $(`#fireList .frow[data-id="${it.id}"] .fname`); if (n) n.textContent = itemName(it);
        queueRemoteLayout(); scheduleSave();
      }
      else if (f === 'blur' && it.kind === 'image') {
        it.blur = clamp(Math.round(Number(e.target.value) || 0), 0, 40);
        const l = $(`.fitem[data-id="${it.id}"] .fblur`, grid); if (l) l.style.cssText = 'inset:0;' + blurCss(it.blur * fireCell() * gridN() / PX_CELL);
        const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = it.blur;
        queueRemoteLayout(); scheduleSave();
      }
      else if (f === 'trans' && it.trans !== undefined) {
        it.trans = clamp(Math.round((Number(e.target.value) || 0) / 25) * 25, 0, 100);
        const el = fireEl(it.id); if (el) { if (it.trans) el.style.setProperty('--fo', (100 - it.trans) / 100); else el.style.removeProperty('--fo'); }
        const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = it.trans + '%';
        queueRemoteLayout(); scheduleSave();
      }
      else if (f === 'opacity' && it.kind === 'image') {
        it.opacity = clamp(Math.round(Number(e.target.value) || 0), 0, 100);
        const im = $(`.fitem[data-id="${it.id}"] img`, grid); if (im) im.style.opacity = it.opacity / 100;
        const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = it.opacity + '%';
        queueRemoteLayout(); scheduleSave();
      }
      else if (f === 'tOn' || f === 'tOff') { it[f] = e.target.value; scheduleSave(); const n = $('.tstate b:last-of-type', insp); if (n) n.textContent = it.state ? 'OFF' : 'ON'; const m = $('.tstate .muted', insp); if (m) m.textContent = `(sends ${it.state ? it.tOff : it.tOn})`; }
    });
    insp.addEventListener('change', (e) => {
      const it = cur(), f = e.target.dataset.ff;
      if (e.target.dataset.pgbg === 'fit') { const v = e.target.value; setPageBg((pg) => { if (pg.bg && BG_FITS[v]) pg.bg.fit = v; }); return; }
      if (e.target.dataset.role === 'quickcue' && it) {
        const id = e.target.value;
        if (!id) return;
        it.actions.push(Object.assign(newStep('cue'), { cueId: id }));
        const c = S.cues.find((x) => x.id === id);
        if (c && (/^Button \d+$/.test(it.label) || (it.sub && !it.label))) it.label = c.name || it.label;
        renderFire(); scheduleSave();
        return;
      }
      if (e.target.dataset.role === 'macroAdd' && it && it.kind === 'macro') {
        if (e.target.value) { it.targets.push({ id: e.target.value, on: true }); renderFire(); scheduleSave(); }
        return;
      }
      if (e.target.dataset.mt === 'on' && it && it.kind === 'macro') {
        const t = it.targets[Number(e.target.closest('.mtrow').dataset.n)]; if (t) { t.on = e.target.checked; renderFire(); scheduleSave(); }
        return;
      }
      if (it && it.kind === 'monitor' && e.target.dataset.wotl) {           // monitor: tick / untick one WATCHOUT timeline
        const k = e.target.dataset.wotl;
        it.woTls = it.woTls.filter((x) => x !== k);
        if (e.target.checked) it.woTls.push(k);
        renderFire(); scheduleSave();
        return;
      }
      if (it && it.kind === 'monitor' && e.target.dataset.mdev) {           // monitor: tick / untick one device
        const k = e.target.dataset.mdev;
        it.devs = it.devs.filter((x) => x !== k);
        if (e.target.checked) it.devs.push(k);
        renderFire(); scheduleSave(); monCheckNow();
        return;
      }
      if (!it || !f) return;
      const t = e.target;
      if (f === 'folder') { it.folder = (S.fire.folders || []).some((x) => x.id === t.value && x.page === it.page) ? t.value : ''; const fo = (S.fire.folders || []).find((x) => x.id === it.folder); if (fo) fo.open = true; renderFire(); scheduleSave(); return; }
      if (f === 'page') { if (S.fire.pages.some((p) => p.id === t.value) && it.page !== t.value) { it.folder = ''; it.page = t.value; fireSel = null; renderFire(); scheduleSave(); setStatus(`“${it.label || KIND_NAME[it.kind]}” moved to ${pageName(it.page)}`); } return; }
      if (f === 'lsz' || f === 'isz' || f === 'lpd') { const v = Math.round(Number(t.value)); if (Number.isFinite(v)) { it[f] = f === 'lsz' ? clamp(v, 5, 40) : f === 'isz' ? clamp(v, 20, 100) : clamp(v, 0, 15); renderFire(); scheduleSave(); } return; }
      if (f === 'lpos') { if (t.value === 'top' || t.value === 'bottom') it.lpos = t.value; else delete it.lpos; renderFire(); scheduleSave(); return; }
      if (f === 'split') { it.split = t.checked; if (it.split && !Array.isArray(it.offActions)) it.offActions = []; syncOff(it); renderFire(); scheduleSave(); return; }
      if (f === 'visible') { setFireFlag(it, 'hidden', !t.checked); return; }
      if (f === 'enabled') { setFireFlag(it, 'enabled', t.checked); return; }
      if (f === 'locked') { setFireFlag(it, 'locked', t.checked); return; }
      if (f === 'color') it.color = t.value.toLowerCase();
      else if (f === 'gap') it.gap = clamp(Math.round(Number(t.value) || 0), 0, 600000);
      else if (f === 'mall') { it.all = t.value === 'all'; if (!it.all && !it.devs.length) it.devs = monDevices().map((d) => d.key); monCheckNow(); }
      else if (f === 'every') { it.every = clamp(Math.round(Number(t.value) || 5), 2, 120); clearTimeout(MON.timer); MON.timer = 0; }
      else if (f === 'detail') it.detail = t.checked;
      else if (f === 'fsz') it.fsz = MON_SIZES[t.value] ? t.value : 'M';
      else if (f === 'density') it.density = ['compact', 'cozy', 'airy'].includes(t.value) ? t.value : 'cozy';
      else if (f === 'mmode') { it.mode = t.value === 'wo' ? 'wo' : 'dev'; woSync(); monCheckNow(); }
      else if (f === 'wodir') { it.woDir = t.value; woSync(); }
      else if (f === 'tlsel') it.tl = t.value;
      else if (f === 'wosort') it.woSort = t.value === 'id' ? 'id' : 'wo';
      else if (f === 'woall') {
        it.woAll = t.value === 'all';
        if (!it.woAll && !it.woTls.length) { const d = woDirOf(it), L = d && WO.links[d.ip]; it.woTls = L && L.show ? L.show.tls.map((x) => x.id) : []; }
      }
      else if (f === 'bg' && it.kind === 'image') { it.bg = !!t.checked; renderFire(); scheduleSave(); return; }
      else if (f === 'px' || f === 'py') { const v = Math.round(Number(t.value) || 0) + ORGC(); if (f === 'px') it.x = clamp(v, 0, 120 * gridN()); else it.y = clamp(v, 0, 120 * gridN()); }
      else if (f === 'w') it.w = clamp(Math.round(Number(t.value) || 1), 1, maxW(it));
      else if (f === 'h') it.h = clamp(Math.round(Number(t.value) || 1), 1, maxH(it));
      else if (f === 'btn' && (it.kind === 'text' || it.kind === 'image')) { it.btn = !!t.checked; if (it.btn && !Array.isArray(it.actions)) Object.assign(it, { actions: [], mode: 'momentary', tOn: '1', tOff: '0', state: false }); renderFire(); scheduleSave(); return; }
      else if (f === 'size' && it.kind === 'text') it.size = clamp(Math.round(Number(t.value) || 28), 6, 400);
      else if (f === 'font' && it.kind === 'text') it.font = cleanFont(t.value);
      else if (f === 'text' && it.kind === 'text') it.text = t.value.slice(0, 2000);
      else if (f === 'fit' && it.kind === 'image') it.fit = IMG_FITS[t.value] ? t.value : 'contain';
      else if (f === 'opacity' && it.kind === 'image') it.opacity = clamp(Math.round(Number(t.value) || 0), 0, 100);
      else if (f === 'blur' && it.kind === 'image') it.blur = clamp(Math.round(Number(t.value) || 0), 0, 40);
      else if (f === 'port') it.port = clamp(Math.round(Number(t.value) || 8000), 1, 65535);
      else if (f === 'min' || f === 'max' || f === 'def') {
        it[f] = Number(t.value) || 0;
        if (it.min > it.max) { const m = it.min; it.min = it.max; it.max = m; }
        it.def = clamp(it.def, it.min, it.max); it.value = clamp(it.value, it.min, it.max);
      }
      else if (f === 'bipolar' && it.kind === 'slider') {
        it.bipolar = t.value === '1';
        if (it.bipolar) { const X = Math.max(Math.abs(it.min), Math.abs(it.max)) || 1; it.min = -X; it.max = X; it.def = 0; it.value = 0; }   // Default value starts at the centre; it can be changed after
        else { it.min = 0; it.def = clamp(it.def, 0, it.max); it.value = clamp(it.value, 0, it.max); }
      }
      else if (f === 'range' && it.bipolar) { const X = Math.abs(Number(t.value)) || 1; it.min = -X; it.max = X; it.def = clamp(it.def, -X, X); it.value = clamp(it.value, -X, X); }
      else if (f === 'type') { it.type = t.value === 'i' ? 'i' : 'f'; }
      else if (f === 'orient') it.orient = ['h', 'v'].includes(t.value) ? t.value : 'auto';
      else if (f === 'onRelease') it.onRelease = t.value === '1';
      else if (f === 'showValue') it.showValue = t.checked;
      else if (f === 'showSub') { it.showSub = t.checked; renderFire(); }
      else if (f === 'wrap') { it.wrap = t.value === '1'; it.value = knobStep(it, it.value); }
      else if (f === 'centerBtn') it.centerBtn = t.checked;
      else if (f === 'target' || f === 'resAct' || f === 'hiveAct' || f === 'vmixAct' || f === 'milAct' || f === 'stwAct' || f === 'fpreset' || f === 'compConn' || f === 'compAct' || f === 'lxModel' || f === 'lxAct') {
        const autoWas = faderAutoLabel(it);
        if (f === 'fpreset' && t.value.startsWith('c|')) { const [, c, a] = t.value.split('|').map(decodeURIComponent); Object.assign(it, { target: 'comp', compConn: c, compAct: a }); }
        else if (f === 'fpreset') { const [gi, i] = t.value.split('.').map(Number), p = FADER_PRESETS[gi] && FADER_PRESETS[gi][1][i]; if (!p) return; Object.assign(it, p[1]); }
        else it[f] = t.value;
        if (it.target === 'lx') { if (!LX_MODELS[it.lxModel]) it.lxModel = 'ma3'; if (!(LX_FADER[LX_MODELS[it.lxModel].fam] || {})[it.lxAct]) it.lxAct = 'fader'; if (f === 'lxModel' || f === 'fpreset') it.lxDev = '*'; }
        sliderWarned = false;
        const want = faderRange(it);      // sensible range for the new target
        if (want) { it.min = want[0]; it.max = want[1]; it.type = 'f'; it.def = clamp(it.def, it.min, it.max); it.value = clamp(it.value, it.min, it.max); }
        if (/^(Slider|Fader|Knob) \d+$/.test(it.label) || it.label === '' || it.label === autoWas) it.label = faderAutoLabel(it) || it.label;
      }
      else if (f === 'woFade') it.woFade = clamp(Math.round(Number(t.value) || 0), 0, 600000);
      else if (f === 'resLayer' || f === 'resClip' || f === 'resGroup') it[f] = Math.max(1, Math.round(Number(t.value) || 1));
      else if (f === 'hiveLayer') it.hiveLayer = t.value === '2' ? 2 : 1;
      else if (f === 'hiveDev') { it.hiveDev = t.value || '*'; sliderWarned = false; }
      else if (f === 'lxDev') { it.lxDev = t.value || '*'; sliderWarned = false; }
      else if (f === 'lxPage' || f === 'lxNum') it[f] = Math.max(1, Math.round(Number(t.value) || 1));
      else if (f === 'link') it.link = t.value;                                       // Stream Deck key / knob
      else if (f === 'knav' && it.sub === 'key') { it.nav = NAV_KINDS.includes(t.value) ? t.value : ''; if (it.nav) { it.link = ''; it.actions = []; it.split = false; it.offActions = []; it.mode = 'momentary'; } }
      else if (f === 'knavTo' && it.sub === 'key') it.navTo = clamp(Math.round(Number(t.value) || 1), 1, DECK_MAX_PAGES);
      else if (f === 'dpgname' && it.kind === 'deck') { it.dpages[dpgOf(it)].name = String(t.value).slice(0, 40); }
      else if (f === 'ticks') it.ticks = clamp(Math.round(Number(t.value) || 100), 4, 2000);
      else if (f === 'accel') it.accel = DECK_ACCEL.includes(Number(t.value)) ? Number(t.value) : 1;
      else if (f === 'model' && it.kind === 'deck' && deckLayout(t.value)) {
        const was = deckLayout(it.model), label = was && it.label === was.name ? deckLayout(t.value).name : it.label;
        Object.assign(it, cleanDeck(Object.assign({}, it, { model: t.value, label }), it.id));
      }
      else if (f === 'serial' && it.kind === 'deck') it.serial = t.value;
      else if (f === 'scale' && it.kind === 'deck') { it.scale = deckScale(t.value); Object.assign(it, deckSize(deckLayout(it.model), it.scale)); }
      else if (f === 'tcStrip') it.tcStrip = t.checked;
      else return;
      renderFire(); scheduleSave();
    });
    insp.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('icopick')) icoOpen = e.target.open; }, true);
    insp.addEventListener('click', (e) => {
      const it = cur();
      const pb = e.target.closest('button[data-pgbg]');
      if (pb) {
        const a = pb.dataset.pgbg;
        if (a === 'pick') pickImage((id, m) => { setPageBg((pg) => { pg.bg = { media: id, fit: pg.bg ? pg.bg.fit : 'stretch', blur: pg.bg ? pg.bg.blur || 0 : 0, shade: pg.bg ? pg.bg.shade || 0 : 0 }; }); setStatus(`Background: ${m.name}`); }, true);
        else if (a === 'clear') setPageBg((pg) => { delete pg.bg; });
        else if (a === 'all') { const pg = S.fire.pages.find((p) => p.id === curPage()); if (pg && pg.bg) { S.fire.pages.forEach((p) => { p.bg = Object.assign({}, pg.bg); }); renderFire(); scheduleSave(); setStatus('Background used on every page'); } }
        return;
      }
      if (!it) return;
      const ts = e.target.closest('[data-tset]');
      if (ts && it.kind === 'text') {
        const k = ts.dataset.tset;
        if (k === 'bold' || k === 'italic') it[k] = !it[k]; else it[k] = ts.dataset.v;
        renderFire(); scheduleSave(); return;
      }
      const sw = e.target.closest('[data-col]');
      if (sw) { it.color = sw.dataset.col; renderFire(); scheduleSave(); return; }
      const ic = e.target.closest('[data-ico]');
      if (ic) { if (ic.dataset.ico) it.icon = ic.dataset.ico; else delete it.icon; icoOpen = true; renderFire(); scheduleSave(); return; }
      const bm = e.target.closest('[data-bmode]');
      if (bm) { it.mode = bm.dataset.bmode; renderFire(); scheduleSave(); return; }
      const mr = e.target.closest('[data-mrun]');
      if (mr && it.kind === 'macro') { it.run = mr.dataset.mrun; renderFire(); scheduleSave(); return; }
      const mt = e.target.closest('button[data-mt]');
      if (mt && it.kind === 'macro') {
        const n = Number(mt.closest('.mtrow').dataset.n), T = it.targets;
        if (mt.dataset.mt === 'del') T.splice(n, 1);
        else { const k = mt.dataset.mt === 'up' ? n - 1 : n + 1; if (k < 0 || k >= T.length) return; [T[n], T[k]] = [T[k], T[n]]; }
        renderFire(); scheduleSave(); return;
      }
      const dps = e.target.closest('[data-dpgset]');
      if (dps && it.kind === 'deck') { deckGoPage(it, Number(dps.dataset.dpgset)); return; }
      const ds = e.target.closest('[data-dscale]');
      if (ds && it.kind === 'deck') { it.scale = deckScale(ds.dataset.dscale); Object.assign(it, deckSize(deckLayout(it.model), it.scale)); renderFire(); scheduleSave(); return; }
      const sz = e.target.closest('[data-size]');
      if (sz) { [it.w, it.h] = SIZE_PRESETS[sz.dataset.size].map((v) => v * gridN()); renderFire(); scheduleSave(); return; }
      const fa = e.target.closest('[data-fa]');
      if (!fa) return;
      const a = fa.dataset.fa;
      if (a === 'devices') { openDevices(); return; }
      if (a === 'mcheck') { monCheckNow(); return; }
      if (a === 'wopick') { const d = woDirOf(it), L = d && WO.links[d.ip]; it.woTls = fa.dataset.v === 'none' || !L || !L.show ? [] : L.show.tls.map((x) => x.id); renderFire(); scheduleSave(); return; }
      if (a === 'woraw') {
        const d = woDirOf(it); if (!d) return;
        setStatus('Asking WATCHOUT for its data…');
        window.native.woRaw({ host: d.ip }).then((raw) => window.native.jsonSave({ title: 'Save WATCHOUT data', defaultName: 'watchout-data.json', json: JSON.stringify(raw, null, 2) }))
          .then((ok) => setStatus(ok ? 'WATCHOUT data saved' : 'Not saved')).catch((err) => setStatus('WATCHOUT data: ' + err.message, 'err'));
        return;
      }
      if (a === 'mpick') { it.devs = fa.dataset.v === 'none' ? [] : monDevices().map((d) => d.key); renderFire(); scheduleSave(); monCheckNow(); return; }
      if (it.kind === 'deck' && (a === 'dpgadd' || a === 'dpgdup' || a === 'dpgdel' || a === 'dpgkeys')) { deckPageOp(it, a); return; }
      if (a === 'dpgadd2') { const d = deckOf(it); if (d) { deckPageOp(d, 'dpgadd'); fireSel = it.id; renderFire(); } return; }
      if (a === 'deckback') { const d = deckOf(it); if (d) { fireSel = d.id; renderFire(); } return; }
      if (a === 'deckpop') { e.stopPropagation(); $('#deckBtn').click(); return; }
      if (a === 'goto') { fireSel = fa.dataset.id; renderFire(); return; }
      if (a === 'copybody') { try { navigator.clipboard.writeText(fa.dataset.body); setStatus('Copied: ' + fa.dataset.body); } catch (_) { /* */ } return; }
      if (a === 'treset') { it.state = false; renderFire(); scheduleSave(); return; }
      if (a === 'macroall' && it.kind === 'macro') {
        const have = new Set(it.targets.map((t) => t.id));
        S.fire.items.filter((b) => isBtn(b) && !have.has(b.id)).forEach((b) => it.targets.push({ id: b.id, on: true }));
        renderFire(); scheduleSave(); return;
      }
      if (a === 'imgpick' && it.kind === 'image') { pickImage((id, m) => { it.media = id; if (/^Graphic \d+$/.test(it.label) || !it.label) it.label = m.name.replace(/\.[^.]+$/, ''); gcMedia(); renderFire(); scheduleSave(); }); return; }
      if ((it.kind === 'image' || it.kind === 'icon') && xfAct(it, a)) return;
      if (a === 'imgratio' && it.kind === 'image') { const m = S.fire.media[it.media]; if (m) { it.h = clamp(Math.round(it.w * m.h / m.w), 1, maxH(it)); renderFire(); scheduleSave(); } return; }
      if (a === 'fontpick' && it.kind === 'text') { openFontPicker(fa, it); return; }
      if (a === 'front' || a === 'back') {
        const L = S.fire.items, i = L.indexOf(it);
        if (i >= 0) { L.splice(i, 1); if (a === 'front') L.push(it); else L.unshift(it); renderFire(); scheduleSave(); }
        return;
      }
      if (a === 'del') fireDelete([it.id]);
      else if (a === 'dup' && it.kind === 'deck') { fireMulti = new Set(); fireSel = it.id; firePaste(true); }
      else if (a === 'test' && it.sub) { deckKeyPress(it, 'down'); deckKeyPress(it, 'up'); }
      else if (a === 'dup') { const cp = JSON.parse(JSON.stringify(it)); cp.id = mkid(); cp.added = Date.now(); if (cp.kind !== 'text') cp.label += ' copy'; cp.x = Math.min(60, it.x + 1); cp.y = Math.min(60, it.y + 1); S.fire.items.push(cp); fireSel = cp.id; renderFire(); scheduleSave(); }
      else if (a === 'test') pressItem(it);
    });
    new ResizeObserver(() => { if (S.ui.page === 'fire') renderFire(); }).observe($('#fireScroll'));
    {   // the floating Elements / Properties panels start below the add-element row (never over it)
      const fp = document.querySelector('.firepage'), hd = document.querySelector('.fire-dock > .dock-head');
      const sc = document.querySelector('#fireScroll');
      const sync = () => { if (!fp || !hd) return; const f = fp.getBoundingClientRect(), h = hd.getBoundingClientRect().bottom - f.top; if (h > 0) fp.style.setProperty('--fhh', Math.round(h) + 'px');
        if (sc) { const b = f.bottom - sc.getBoundingClientRect().bottom; if (b >= 0) fp.style.setProperty('--fhb', Math.round(b) + 'px'); } };      // panels stay inside the Surface editing area: not over the page bar or the zoom / page buttons
      if (hd && fp) { new ResizeObserver(sync).observe(hd); new ResizeObserver(sync).observe(fp); if (sc) new ResizeObserver(sync).observe(sc); window.addEventListener('resize', sync); setTimeout(sync, 300); }
    }
  }

  // ================================================================== timeline
  const TL = { t0: 3590, pps: 8, drag: null, peaks: new Map(), raf: 0 };
  const trackW = () => Math.max(0, $('#tlRuler').clientWidth);
  const trackLeft = () => $('#tlRuler').getBoundingClientRect().left;
  const xOf = (t) => (t - TL.t0) * TL.pps;
  const tOf = (x) => TL.t0 + x / TL.pps;

  function cueGeom(c) {
    const r = E.rate;
    const sf = TC.parseToFrames(c.start, r);
    if (sf == null) return null;
    const hasEnd = c.end && c.end.trim();
    let ef = hasEnd ? TC.parseToFrames(c.end, r) : null;
    if (ef != null && ef <= sf) ef = null;
    const s = sf / r.fps;
    let e, open = false;
    if (ef != null) { e = ef / r.fps; if (c.mode === 'file' && c.dur) e = Math.min(e, s + c.dur); }
    else if (c.mode === 'file' && c.dur) e = s + c.dur;
    else { e = s + 30; open = true; }
    // an open cue (no end) grows with the playhead while it is the one playing
    if (open && E.active && E.active.kind === 'cue' && S.cues[E.active.index] === c && E.clock.running) e = Math.max(e, clockPos());
    return { sf, ef, s, e, open };
  }
  // what the timeline holds: first cue start .. last cue end (markers count); while playing, the playhead stretches it.
  // The view can't scroll or zoom out past that, so a cue that ends at 40 min gives a 40 min timeline.
  function tlRange() {
    let lo = Infinity, hi = -Infinity;
    for (const c of S.cues) {
      const g = cueGeom(c);
      if (!g) continue;
      lo = Math.min(lo, g.s); hi = Math.max(hi, g.e);
      for (const m of c.markers || []) hi = Math.max(hi, g.s + m.offset);
    }
    if (E.active && E.clock.running) { const p = clockPos(); if (isFinite(lo)) hi = Math.max(hi, p); else { lo = p; hi = p + 60; } }
    if (!isFinite(lo)) { const p = playheadSec(); lo = p; hi = p + 60; }
    return { lo, hi: Math.max(hi, lo + 2) };
  }
  const centreOn = () => !!(S.ui.centre && E.clock.running && !TL.drag && !TL.scrub);
  function clampView(W) {
    const { lo, hi } = tlRange(), span = hi - lo, pad = span * 0.03;
    const minPps = W / (span + 2 * pad);
    if (TL.pps < minPps) TL.pps = minPps;
    if (centreOn()) return;   // centred playhead: the view may show empty space before the first cue / after the last
    // while playing, allow room ahead of the playhead so Follow can page-jump once; without it the view re-pinned (and redrew) on every tick past the end
    const ahead = E.active && E.clock.running ? clockPos() + 0.9 * W / TL.pps : hi;
    const maxT0 = Math.max(hi, ahead) + pad - W / TL.pps;
    TL.t0 = Math.max(lo - pad, Math.min(maxT0, TL.t0));
  }
  function playheadSec(now) {
    if (E.active) return clockPos(now);
    const m = S.manual;
    const fr = TC.parseToFrames(m.mode === 'file' ? m.fileStart : m.start, E.rate);
    return (fr || 0) / E.rate.fps;
  }

  const NICE = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800];
  function rulerStep() {
    const fps = E.rate.fps;
    const small = [1, 2, 5, 10].map((n) => n / fps);
    for (const st of small.concat(NICE)) if (st * TL.pps >= 96) return st;
    return NICE[NICE.length - 1];
  }
  function cssv(n, d) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d; }
  function drawRuler(W) {
    const cv = $('#tlRulerCv');
    const dpr = window.devicePixelRatio || 1;
    const H = $('#tlRuler').clientHeight;
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const step = rulerStep(), r = E.rate;
    const line = cssv('--hoverline', '#555'), txt = cssv('--muted', '#999');
    g.font = `11px ${cssv('--mono', 'monospace')}`;
    g.textBaseline = 'top';
    const sub = 5;
    const first = Math.floor(TL.t0 / step) * step;
    for (let t = first; xOf(t) <= W + 100; t += step) {
      const x = Math.round(xOf(t)) + .5;
      g.strokeStyle = line; g.beginPath(); g.moveTo(x, H - 11); g.lineTo(x, H); g.stroke();
      g.fillStyle = txt;
      g.fillText(TC.framesToString(Math.max(0, Math.round(t * r.fps)), r), x + 4, 3);
      g.strokeStyle = line; g.globalAlpha = .5;
      for (let k = 1; k < sub; k++) { const xs = Math.round(xOf(t + step * k / sub)) + .5; g.beginPath(); g.moveTo(xs, H - 5); g.lineTo(xs, H); g.stroke(); }
      g.globalAlpha = 1;
    }
  }

  function renderTimeline() {
    const lanes = $('#tlLanes');
    if (!lanes) return;
    const W = trackW();
    if (W <= 0) return;
    fitMarkers();
    clampView(W);
    drawRuler(W);
    const fps = E.rate.fps;
    let html = '';
    S.cues.forEach((c, i) => {
      const g = cueGeom(c);
      let inner = '';
      if (g) {
        const L = xOf(g.s), R = xOf(g.e);
        if (R > -4 && L < W + 4) {
          const cl = L < -2, cr = R > W + 2;
          const l = Math.max(L, -2), w = Math.max(3, Math.min(R, W + 2) - l);
          inner += `<div class="clip${c.mode === 'file' ? ' file' : ''}${g.open ? ' open' : ''}${cl ? ' cl' : ''}${cr ? ' cr' : ''}" data-i="${i}" style="left:${l}px;width:${w}px" title="${esc(c.name)} · ${esc(c.start)}${c.end ? ' → ' + esc(c.end) : ''}">
            ${cl ? '' : '<i class="h l"></i>'}<span class="cl-name">${esc(c.name)}</span>${cr ? '' : '<i class="h r"></i>'}</div>`;
        }
        // markers on the same frame share one line with a + badge; hovering (or clicking) it fans their flags out
        const groups = new Map();
        for (const m of c.markers) { const k = Math.round((g.s + m.offset) * fps); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
        const mkHtml = (m, x) => `<div class="mk${mkSelected(m.id) ? ' sel' : ''}${m.on ? '' : ' off'}${m.auto ? ' outside' : ''}" data-i="${i}" data-mk="${m.id}" style="${x != null ? `left:${x}px` : ''}${m.color ? ';--mk:' + m.color : x == null ? ';--mk:var(--mk-def)' : ''}" title="${esc(m.name)} · ${m.steps.length} step(s)${m.auto ? ' · outside the cue: off until it is back inside' : ''}"><i class="tri"></i><span>${esc(m.name)}</span></div>`;
        for (const [k, ms] of groups) {
          const x = xOf(k / fps);
          if (x < -40 || x > W + 4) continue;
          if (ms.length === 1) { inner += mkHtml(ms[0], x); continue; }
          const key = c.id + '@' + k, open = TL.openGrp === key || ms.some((m) => mkSelected(m.id)), col = ms[0].color;
          inner += `<div class="mkgrp${open ? ' open' : ''}" data-grp="${key}" style="left:${x}px${col ? ';--mk:' + col : ''}"><i class="mkplus" title="${ms.length} markers at this time: point at it (or click) to see them">+${ms.length}</i><div class="mkfan">${ms.map((m) => mkHtml(m, null)).join('')}</div></div>`;
        }
      }
      html += `<div class="lane" data-i="${i}"><div class="lane-head"><span class="fk">${i < 12 ? 'F' + (i + 1) : i + 1}</span><span class="nm">${esc(c.name || 'Untitled')}</span></div><div class="lane-track">${inner}</div></div>`;
    });
    if (!S.cues.length) html = '<div class="empty">Add a cue — each cue gets its own lane here. Drag clips to move, drag their edges to trim, double-click a lane to drop a marker.</div>';
    lanes.innerHTML = html;
    $$('.clip', lanes).forEach(paintWave);
    laneTicker();
    highlightLanes();
    updatePlayhead();
    for (const c of S.cues) if (c.mode === 'file' && c.file && !TL.peaks.has(c.file.path)) loadPeaks(c.file.path);
  }
  // Cue names in the timeline: too long for the column = a rolling ticker (same pace as the Surface ticker).
  // The phase follows one clock, so the frequent timeline redraws don't restart the scrolling.
  let laneTkSheet = null; const laneTkMade = new Set();
  function laneTkFrames(w) {
    const name = 'lntk' + w;
    if (laneTkMade.has(name)) return name;
    if (!laneTkSheet) { const st = document.createElement('style'); document.head.appendChild(st); laneTkSheet = st.sheet; }
    try { laneTkSheet.insertRule(`@keyframes ${name} { 0%,20% { transform: translateX(0); } 80%,100% { transform: translateX(-${w}px); } }`, laneTkSheet.cssRules.length); } catch (_) { /* ok */ }
    laneTkMade.add(name); return name;
  }
  function laneTicker() {
    for (const nm of $$('#tlLanes .lane-head .nm')) {
      const over = Math.ceil(nm.scrollWidth - nm.clientWidth);
      if (over <= 4) continue;
      const inner = document.createElement('span');
      inner.className = 'tk-in'; inner.textContent = nm.textContent;
      nm.textContent = ''; nm.appendChild(inner); nm.classList.add('tk');
      nm.title = inner.textContent;
      const dur = 1600 + over * 28;
      inner.style.animation = `${laneTkFrames(over)} ${dur}ms ease-in-out infinite`;
      inner.style.animationDelay = `-${Math.round(performance.now() % dur)}ms`;
    }
  }
  // width that shows the longest cue name in full (double-click the column edge)
  function headFitW() {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    const ref = $('#tlLanes .lane-head .nm'); if (ref) probe.style.font = getComputedStyle(ref).font;
    document.body.appendChild(probe);
    let w = 0;
    for (const c of S.cues) { probe.textContent = c.name || 'Untitled'; w = Math.max(w, probe.getBoundingClientRect().width); }
    document.body.removeChild(probe);
    return Math.ceil(w) + 64;                     // F-key, gaps and padding
  }

  function highlightLanes() {
    const act = E.active && E.active.kind === 'cue' ? E.active.index : -1;
    $$('#tlLanes .lane, #tlLanes .clip').forEach((el) => {
      const i = Number(el.dataset.i);
      el.classList.toggle('selected', i === selected); el.classList.toggle('sel', i === selected);
      el.classList.toggle('active', i === act); el.classList.toggle('act', i === act);
    });
  }
  const queueTimeline = () => { if (!TL.raf) TL.raf = requestAnimationFrame(() => { TL.raf = 0; renderTimeline(); }); };

  function updatePlayhead(now) {
    const ph = $('#playhead');
    if (!ph) return;
    const W = trackW();
    const pos = playheadSec(now);
    if (centreOn() && W > 0) {   // "Centre playhead": the playhead stays in the middle, the timeline scrolls under it
      const t0 = pos - W / 2 / TL.pps;
      if (!TL.centring && Math.abs(t0 - TL.t0) > 1e-9) { TL.t0 = t0; TL.centring = true; try { renderTimeline(); } finally { TL.centring = false; } }   // renderTimeline calls updatePlayhead again: guard against looping
    } else if (E.clock.running && S.ui.follow && !TL.drag && !TL.scrub && W > 0) {
      const x = xOf(pos);
      if (x > W * 0.92 || x < 0) { const old = TL.t0; TL.t0 = pos - (W * 0.1) / TL.pps; clampView(W); if (Math.abs(TL.t0 - old) > 1e-6) { renderTimeline(); return; } }   // at the end of the timeline already: just move the playhead
    }
    // an open cue that is playing (or a playhead past the last cue) makes the timeline longer: redraw twice a second
    if (E.clock.running && E.active && !TL.drag && (now || performance.now()) - (TL.grewAt || 0) > 2000) {
      const c = E.active.kind === 'cue' ? S.cues[E.active.index] : null, g = c && cueGeom(c);
      if ((g && g.open) || pos > tlRange().hi - 0.6) { TL.grewAt = now || performance.now(); renderTimeline(); }
    }
    ph.style.transform = `translateX(${xOf(pos)}px)`;
    ph.style.display = xOf(pos) < -2 || xOf(pos) > W + 2 ? 'none' : '';
    if (TL.guide) { const g = $('#tlGuide'); if (g) g.style.transform = `translateX(${xOf(TL.guide)}px)`; }   // the snap line follows a zoom / scroll
    $('#tlPos').textContent = TC.framesToString(Math.max(0, Math.round(pos * E.rate.fps)), E.rate);
  }

  // ---- waveforms
  async function loadPeaks(path) {
    TL.peaks.set(path, 'pending');
    try {
      const buf = await window.native.fileRead(path);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const d = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(ab);
      const n = Math.min(24000, Math.max(200, Math.ceil(d.duration * 50)));
      const peaks = new Float32Array(n);
      const per = d.length / n;
      for (let ch = 0; ch < d.numberOfChannels; ch++) {
        const data = d.getChannelData(ch);
        const stride = Math.max(1, Math.floor(per / 48));
        for (let b = 0; b < n; b++) {
          let mx = peaks[b];
          const e = Math.min(d.length, Math.floor((b + 1) * per));
          for (let k = Math.floor(b * per); k < e; k += stride) { const v = Math.abs(data[k]); if (v > mx) mx = v; }
          peaks[b] = mx;
        }
      }
      TL.peaks.set(path, { peaks, dur: d.duration });
      queueTimeline();
    } catch (_) { TL.peaks.set(path, 'fail'); }
  }
  function paintWave(clip) {
    const c = S.cues[Number(clip.dataset.i)];
    if (!c || c.mode !== 'file' || !c.file) return;
    const p = TL.peaks.get(c.file.path);
    if (!p || typeof p === 'string') return;
    const g = cueGeom(c);
    const clipL = xOf(g.s);
    const left = parseFloat(clip.style.left), w = parseFloat(clip.style.width);
    const cw = Math.max(1, Math.min(Math.round(w), 4000));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = 40; cv.style.left = '0'; cv.style.width = cw + 'px';
    const x = cv.getContext('2d');
    x.fillStyle = cssv('--go', '#fa0');
    const n = p.peaks.length;
    for (let px = 0; px < cw; px++) {
      const tIn = (left + px - clipL) / TL.pps;          // seconds into the file
      if (tIn < 0 || tIn > p.dur) continue;
      const b0 = Math.floor(tIn / p.dur * n), b1 = Math.max(b0 + 1, Math.floor((tIn + 1 / TL.pps) / p.dur * n));
      let mx = 0;
      for (let b = b0; b < Math.min(n, b1); b++) if (p.peaks[b] > mx) mx = p.peaks[b];
      const h = Math.max(1, mx * 36);
      x.fillRect(px, 20 - h / 2, 1, h);
    }
    clip.insertBefore(cv, clip.firstChild);
  }

  // ---- zoom / pan / fit
  function setView(t0, pps) {
    TL.pps = clamp(pps, 0.01, 6000);
    TL.t0 = Math.max(-5, t0);
    renderTimeline();
  }
  function zoomAt(factor, x) {
    const W = trackW();
    if (x == null) x = W / 2;
    const t = tOf(x);
    const pps = clamp(TL.pps * factor, 0.01, 6000);
    setView(t - x / pps, pps);
  }
  function fitTimeline() {
    const W = trackW() || 800;
    let lo = Infinity, hi = -Infinity;
    for (const c of S.cues) {
      const g = cueGeom(c);
      if (!g) continue;
      lo = Math.min(lo, g.s); hi = Math.max(hi, g.e);
      for (const m of c.markers) hi = Math.max(hi, g.s + m.offset);
    }
    if (!isFinite(lo)) { const p = playheadSec(); lo = p; hi = p + 60; }
    const span = Math.max(hi - lo, 2);
    const pps = (W * 0.92) / span;
    setView(lo - span * 0.04, pps);
  }

  // ---- snapping
  // Snaps to the playhead, the ruler grid, other cues' start / end and markers. snapInfo also says what it snapped to,
  // so a snap line can be drawn there (not for the grid). skip = the cue being dragged (its own edges and markers
  // don't count) or { mk: id } for a marker being dragged.
  function snapInfo(frames, skip) {
    if (!S.ui.snap) return { f: frames, hit: null };
    const fps = E.rate.fps, thr = 8 / TL.pps * fps;
    const cand = [[Math.round(playheadSec() * fps), 'Playhead']];
    const stepF = Math.max(1, Math.round(rulerStep() * fps));
    cand.push([Math.round(frames / stepF) * stepF, null]);
    S.cues.forEach((c, i) => {
      const g = cueGeom(c);
      if (!g || i === skip) return;
      const nm = c.name || `Cue ${i + 1}`;
      cand.push([g.s * fps, `${nm} · start`], [g.e * fps, `${nm} · end`]);
      c.markers.forEach((m) => { if (!(skip && skip.mk === m.id)) cand.push([Math.round((g.s + m.offset) * fps), `◆ ${m.name || 'Marker'}`]); });
    });
    let best = frames, bd = thr, hit = null;
    for (const [k, what] of cand) { const d = Math.abs(k - frames); if (d <= bd) { bd = d; best = Math.round(k); hit = what; } }
    return { f: best, hit };
  }
  function snapFrames(frames, skip) { const r = snapInfo(frames, skip); snapGuide(r.hit ? r : null); return r.f; }
  // the snap line: a thin line across all lanes where the drag snapped, with what it snapped to
  function snapGuide(r) {
    const el = $('#tlGuide'); if (!el) return;
    TL.guide = r ? r.f / E.rate.fps : null;
    if (!r) { el.hidden = true; return; }
    el.hidden = false;
    el.style.transform = `translateX(${xOf(r.f / E.rate.fps)}px)`;
    el.firstChild.textContent = `${r.hit} · ${TC.framesToString(r.f, E.rate)}`;
  }

  // ---- pointer interaction
  function initTimeline() {
    const lanes = $('#tlLanes'), ruler = $('#tlRuler'), body = $('#tlBody');

    // clips, markers, empty lane = pan
    lanes.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const lane = e.target.closest('.lane');
      if (!lane) return;
      const i = Number(lane.dataset.i);
      const plus = e.target.closest('.mkplus');
      if (plus) { e.preventDefault(); const k = plus.closest('.mkgrp').dataset.grp; TL.openGrp = TL.openGrp === k ? null : k; renderTimeline(); return; }   // + badge: keep the group open / close it
      const mkEl = e.target.closest('.mk');
      const clip = e.target.closest('.clip');
      const c = S.cues[i];
      const g = c && cueGeom(c);
      if (mkEl) {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey || e.shiftKey) {                   // add to / remove from the marker selection
          e.preventDefault();
          if (!mkSet().length) mkMulti = selMk && findMarker(selMk.i, selMk.id) ? [{ i: selMk.i, id: selMk.id }] : [];
          const at = mkMulti.findIndex((x) => x.id === mkEl.dataset.mk);
          if (at >= 0 && mkMulti.length > 1) { mkMulti.splice(at, 1); selMk = { ...mkMulti[mkMulti.length - 1] }; }
          else if (at < 0) { mkMulti.push({ i, id: mkEl.dataset.mk }); selMk = { i, id: mkEl.dataset.mk }; }
          syncPtabs(); setPtab('marker'); highlightCues(); renderTimeline(); renderMarkerPane();
          return;
        }
        selectMarker(i, mkEl.dataset.mk);
        const m = findMarker(i, mkEl.dataset.mk);
        TL.drag = { kind: 'mk', i, id: m.id, x0: e.clientX, off0: m.offset, moved: false };
        startDrag(e);
        return;
      }
      if (clip && g) {
        e.preventDefault();
        if (selMk) { selMk = null; syncPtabs(); }
        selectCue(i, { scroll: false });
        const r = clip.getBoundingClientRect();
        let mode = 'move';
        if (!clip.classList.contains('cr') && r.right - e.clientX < 8) mode = 'r';
        else if (!clip.classList.contains('cl') && e.clientX - r.left < 8 && c.mode !== 'file') mode = 'l';
        TL.drag = { kind: 'clip', mode, i, x0: e.clientX, sf: g.sf, ef: g.ef, ve: Math.round(g.e * E.rate.fps), offs: c.markers.map((m) => m.offset), moved: false };
        startDrag(e);
        return;
      }
      if (e.target.closest('.lane-track')) {
        if (selMk) { selMk = null; syncPtabs(); }
        selectCue(i, { scroll: false });
        TL.drag = { kind: 'pan', x0: e.clientX, t0: TL.t0 };
        startDrag(e);
      } else if (e.target.closest('.lane-head')) selectCue(i, { scroll: false });
    });
    lanes.addEventListener('dblclick', (e) => {
      const lane = e.target.closest('.lane');
      if (!lane || e.target.closest('.lane-head')) return;
      const i = Number(lane.dataset.i);
      if (e.target.closest('.mk')) { selectMarker(i, e.target.closest('.mk').dataset.mk); return; }
      if (e.target.closest('.clip') && !e.target.closest('.h')) {
        // double-click on a clip body: add a marker at that time (Alt = GO this cue instead)
        if (e.altKey) { cueAction(i, 'go'); return; }
      }
      const g = cueGeom(S.cues[i]);
      if (!g) return;
      const t = tOf(e.clientX - trackLeft());
      addMarker(i, clamp(snapInfo(Math.round(t * E.rate.fps), { mk: null }).f / E.rate.fps, g.s, 1e9));
    });

    function startDrag(e) {
      document.body.classList.add('dragging-tl');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, { once: true });
    }
    function onMove(e) {
      const d = TL.drag;
      if (!d) return;
      const dx = e.clientX - d.x0;
      if (Math.abs(dx) > 2) d.moved = true;
      if (d.kind === 'pan') { TL.t0 = Math.max(-5, d.t0 - dx / TL.pps); renderTimeline(); return; }
      if (!d.moved) return;
      const fps = E.rate.fps, r = E.rate;
      if (d.kind === 'mk') {
        const c = S.cues[d.i], m = findMarker(d.i, d.id), g = cueGeom(c);
        if (!m || !g) return;
        const t = tOf(e.clientX - trackLeft());
        let fr = Math.round(t * fps);
        if (!e.altKey) fr = snapFrames(fr, { mk: m.id }); else snapGuide(null);
        m.offset = clamp(fr / fps - g.s, 0, mkSpan(g));            // markers can't leave their cue; dragging one back inside switches it on again
        renderTimeline(); renderList();
        const tcf = $('#pMarker [data-mf="tc"]'); if (tcf && document.activeElement !== tcf) tcf.value = TC.framesToString(Math.round((g.s + m.offset) * fps), r);
        const off = $('#pMarker [data-off]'); if (off) off.textContent = fmtDur(m.offset);
        scheduleSave();
        return;
      }
      const c = S.cues[d.i];
      const df = Math.round(dx / TL.pps * fps);
      const snap = (v) => (e.altKey ? (snapGuide(null), v) : snapFrames(v, d.i));
      let ns = d.sf, ne = d.ef;
      if (d.mode === 'move') {
        const len = (d.ef != null ? d.ef : d.ve) - d.sf;
        let a = Math.max(0, d.sf + df);
        const i1 = e.altKey ? { f: a, hit: null } : snapInfo(a, d.i), i2 = e.altKey ? { f: a + len, hit: null } : snapInfo(a + len, d.i);
        const s1 = i1.f, s2 = i2.f - len;                       // snap either edge, keep whichever is closer
        const first = Math.abs(s1 - a) <= Math.abs(s2 - a);
        ns = first ? s1 : s2;
        const g1 = first ? i1 : i2; snapGuide(g1.hit ? g1 : null);
        ns = Math.max(0, ns);
        ne = d.ef != null ? ns + (d.ef - d.sf) : null;
      } else if (d.mode === 'l') {
        const lim = (d.ef != null ? d.ef : d.ve) - 1;
        ns = clamp(snap(d.sf + df), 0, lim);
        c.markers.forEach((m, k) => { m.offset = d.offs[k] - (ns - d.sf) / fps; });   // markers stay put in absolute time
      } else if (d.mode === 'r') {
        ne = Math.max(d.sf + 1, snap(d.ve + df));
      }
      c.start = TC.framesToString(ns, r);
      c.end = ne != null ? TC.framesToString(ne, r) : '';
      renderList(); renderTimeline(); refreshInspectorValues();
      scheduleSave();
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      document.body.classList.remove('dragging-tl');
      const d = TL.drag; TL.drag = null;
      snapGuide(null);
      if (d && d.moved && d.kind === 'mk') { inspFor = -1; highlightCues(); renderMarkerPane(); }
      if (d && d.moved && d.kind === 'clip') { inspFor = -1; highlightCues(); if (selMk) renderMarkerPane(); }
    }

    // ruler = scrub / locate
    ruler.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      TL.scrub = true;
      document.body.classList.add('scrubbing');
      const go = (ev) => {
        const t = Math.max(0, tOf(ev.clientX - trackLeft()));
        const fr = Math.round(t * E.rate.fps);
        if (E.active) seekTo(fr / E.rate.fps);
        else {
          const key = S.manual.mode === 'file' ? 'fileStart' : 'start';
          S.manual[key] = TC.framesToString(fr, E.rate);
          const inp = $(`[data-bind="manual.${key}"]`); if (inp) inp.value = S.manual[key];
          showIdle(); scheduleSave();
        }
        updatePlayhead();
      };
      go(e);
      const mv = (ev) => go(ev);
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', () => { window.removeEventListener('pointermove', mv); TL.scrub = false; document.body.classList.remove('scrubbing'); }, { once: true });
    });

    // wheel: Ctrl = zoom, Shift/horizontal = pan, plain = scroll lanes
    body.addEventListener('wheel', (e) => {
      const onTrack = e.clientX >= trackLeft();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomAt(Math.pow(1.0018, -e.deltaY), e.clientX - trackLeft());
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const dx = (e.deltaX || e.deltaY);
        TL.t0 = Math.max(-5, TL.t0 + dx / TL.pps);
        renderTimeline();
      } else if (onTrack && e.altKey) { e.preventDefault(); zoomAt(Math.pow(1.0018, -e.deltaY), e.clientX - trackLeft()); }
    }, { passive: false });

    new ResizeObserver(() => queueTimeline()).observe(body);

    $('#tlZoomIn').addEventListener('click', () => zoomAt(1.6));
    $('#tlZoomOut').addEventListener('click', () => zoomAt(1 / 1.6));
    $('#tlFit').addEventListener('click', fitTimeline);
    $('#tlSnap').addEventListener('change', (e) => { S.ui.snap = e.target.checked; saveUiSoon(); });
    $('#tlFollow').addEventListener('change', (e) => { S.ui.follow = e.target.checked; saveUiSoon(); });
    $('#tlCentre').addEventListener('change', (e) => { S.ui.centre = e.target.checked; saveUiSoon(); renderTimeline(); });
    $('#tlAddMk').addEventListener('click', () => addMarker(selected >= 0 ? selected : -1));
  }

  // ---- docks: splitters
  let LAY = null;
  function applyLayout() {
    const root = document.documentElement.style, u = S.ui;
    if (u.leftW > 0) root.setProperty('--lw', u.leftW + 'px'); else root.removeProperty('--lw');
    if (u.rightW > 0) root.setProperty('--rw', u.rightW + 'px'); else root.removeProperty('--rw');
    if (u.tlH > 0) root.setProperty('--th', u.tlH + 'px'); else root.removeProperty('--th');
    if (u.headW > 0) root.setProperty('--head-w', u.headW + 'px'); else root.removeProperty('--head-w');   // TC Timeline cue-name column
    if (u.fireL > 0) root.setProperty('--flw', u.fireL + 'px'); else root.removeProperty('--flw');
    if (u.fireR > 0) root.setProperty('--frw', u.fireR + 'px'); else root.removeProperty('--frw');
    const pf = $('#pageFire'); if (pf) { pf.classList.toggle('loff', u.fireLOff > 0); pf.classList.toggle('roff', u.fireROff > 0); }      // Elements / Properties hidden (they float over the Surface)
  }
  function saveUiSoon() { if (ENGINE) return; clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
  function initSplitters() {
    const bind = (id, axis, get, set) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('drag');
        const start = axis === 'x' ? e.clientX : e.clientY, v0 = get();
        const mv = (ev) => { set(v0 + ((axis === 'x' ? ev.clientX : ev.clientY) - start)); applyLayout(); queueTimeline(); };
        const up = () => { window.removeEventListener('pointermove', mv); el.classList.remove('drag'); saveUiSoon(); };
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', up, { once: true });
      });
      el.addEventListener('dblclick', () => { set(0); applyLayout(); queueTimeline(); saveUiSoon(); });
    };
    bind('#splitL', 'x', () => $('.dock-left').getBoundingClientRect().width, (v) => { S.ui.leftW = v ? clamp(v, 180, 560) : 0; });
    bind('#splitR', 'x', () => $('.dock-right').getBoundingClientRect().width, (v) => { S.ui.rightW = v ? clamp(v, 260, 700) : 0; });
    bind('#fsplitL', 'x', () => $('#fireListDock').getBoundingClientRect().width, (v) => { S.ui.fireL = v ? clamp(v, 160, 520) : 0; });
    // the right splitter drags *left* to grow Properties
    {
      const el = $('#fsplitR');
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); el.classList.add('drag');
        const x0 = e.clientX, w0 = $('#fireInspDock').getBoundingClientRect().width;
        const mv = (ev) => { S.ui.fireR = clamp(w0 - (ev.clientX - x0), 240, 760); applyLayout(); };
        const up = () => { window.removeEventListener('pointermove', mv); el.classList.remove('drag'); saveUiSoon(); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up, { once: true });
      });
      el.addEventListener('dblclick', () => { S.ui.fireR = 0; applyLayout(); saveUiSoon(); });
    }
    // TC Timeline cue-name column: drag its right edge wider / narrower; double-click = fit the longest name (again = default)
    {
      const el = $('#tlHeadGrip');
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); el.classList.add('drag');
        const x0 = e.clientX, w0 = $('.ruler-head').getBoundingClientRect().width;
        const mv = (ev) => { S.ui.headW = clamp(Math.round(w0 + ev.clientX - x0), 90, 700); applyLayout(); queueTimeline(); };
        const up = () => { window.removeEventListener('pointermove', mv); el.classList.remove('drag'); saveUiSoon(); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up, { once: true });
      });
      el.addEventListener('dblclick', () => {
        const fit = clamp(headFitW(), 90, 700);
        S.ui.headW = Math.abs((S.ui.headW || 0) - fit) < 2 ? 0 : fit;
        applyLayout(); queueTimeline(); saveUiSoon();
      });
    }
    bind('#splitB', 'y', () => $('#tlDock').getBoundingClientRect().height, (v) => { S.ui.tlH = v ? clamp(v, 120, window.innerHeight - 260) : 0; });
    // the bottom splitter drags *up* to grow the timeline
    const sb = $('#splitB');
    sb.addEventListener('pointerdown', (e) => {
      e.stopImmediatePropagation(); e.preventDefault();
      sb.classList.add('drag');
      const y0 = e.clientY, h0 = $('#tlDock').getBoundingClientRect().height;
      const mv = (ev) => { S.ui.tlH = clamp(h0 - (ev.clientY - y0), 120, window.innerHeight - 260); applyLayout(); queueTimeline(); };
      const up = () => { window.removeEventListener('pointermove', mv); sb.classList.remove('drag'); saveUiSoon(); };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up, { once: true });
    }, true);
    $$('.ptab').forEach((b) => b.addEventListener('click', () => setPtab(b.dataset.ptab)));
  }

  // ---- menus
  // Keyboard shortcuts & mouse: grouped list shown by Help > Keyboard shortcuts
  const KEYS_GROUPS = [
    ['Cues and transport', [['F1 – F12', 'Fire cues 1–12'], ['Shift + F1 – F12', 'Select a cue without firing it'], ['Enter', 'GO the selected cue'], ['↑ / ↓', 'Select the previous / next cue'], ['Space', 'Pause / resume'], ['Esc', 'Deselect cues (stops playback when nothing is selected)']]],
    ['Timeline', [['Drag a clip', 'Move it'], ['Drag a clip edge', 'Trim it'], ['Double-click a lane', 'Add a marker'], ['Drag a marker', 'Change its time'], ['Delete', 'Remove the selected marker'], ['Click the ruler', 'Scrub / locate'], ['Ctrl + wheel', 'Zoom'], ['Shift + wheel', 'Scroll sideways'], ['Home', 'Fit all cues'], ['Alt + drag', 'No snapping'], ['Ctrl + E', 'Select every marker right of the playhead'], ['Ctrl + 8 / numpad *', 'Jump the view to the playhead']]],
    ['Surface (Edit)', [['Page Up / Page Down', 'Previous / next page'], ['Ctrl / Shift + click', 'Select several elements (the first one is the Align reference)'], ['Ctrl + wheel', 'Zoom the edit view (Ctrl + / − also)'], ['Shift + drag the corner', 'Resize and keep the shape (aspect ratio)'], ['Alt + drag the corner', 'Resize from the centre'], ['Shift + Alt + drag the corner', 'Both together (Shift + Ctrl works too)'], ['Alt + 1 – 5', 'View ▸ Layouts: save the pane layout in that slot'], ['Ctrl + 1 – 5', 'Bring that layout back'], ['Ctrl + 0', 'Fit frame: zoom to the page\'s frame'], ['Shift + Z', 'Show all: zoom to every element on the page (zoom extents)'], ['Ctrl + F', 'Go to Show mode, full screen (the Show window covers the taskbar)'], ['Ctrl + W', 'In the Show window: leave full screen; press again to close the window'], ['Middle button + drag', 'Pan the edit view'], ['Delete', 'Remove the selected elements']]],
    ['Entry fields', [['Ctrl + wheel', 'Change a timecode, number or list field (a plain wheel only scrolls; Surface knobs still turn with the plain wheel)'], ['↑ / ↓', 'Change the part of a timecode under the cursor'], ['Shift', '× 10']]],
    ['Project', [['Ctrl + S', 'Save'], ['Ctrl + O', 'Open'], ['Ctrl + N', 'New project'], ['Ctrl + K', 'Devices (open / close)'], ['Ctrl + Z', 'Undo'], ['Ctrl + Y / Ctrl + Shift + Z', 'Redo']]]
  ];
  function openDefaults() {
    if (document.querySelector('.modal-back, .dflback')) return;
    closeTheme();
    const D = cleanDefaults(S.defaults), wrap = document.createElement('div');
    wrap.className = 'devback open dflback'; wrap.setAttribute('aria-hidden', 'false');
    const num = (k, l, lo, hi, tip) => `<label title="${tip}">${l} <input type="number" min="${lo}" max="${hi}" data-d="${k}" value="${D[k]}"></label>`;
    const lpSel = (k) => `<select data-d="${k}"><option value=""${D[k] ? '' : ' selected'}>Inside</option><option value="top"${D[k] === 'top' ? ' selected' : ''}>Above</option><option value="bottom"${D[k] === 'bottom' ? ' selected' : ''}>Below</option></select>`;
    const chk = (k, l) => `<label class="check"><input type="checkbox" data-d="${k}"${D[k] ? ' checked' : ''}> ${l}</label>`;
    const sz = (a, b, l) => `<label>${l} (cells) <span class="grid2" style="gap:4px"><input type="number" min="1" max="40" data-d="${a}" value="${D[a]}" aria-label="${l} width"><input type="number" min="1" max="40" data-d="${b}" value="${D[b]}" aria-label="${l} height"></span></label>`;
    wrap.innerHTML = `<div class="devwin" role="dialog" aria-modal="true" aria-labelledby="dflTitle" style="width:min(720px,100%)"><div class="devwin-head"><h2 id="dflTitle">Defaults for new elements</h2><div><button class="btn small" data-x="reset">Reset</button> <button class="btn small primary" data-x="ok">Close</button></div></div><div class="devwin-body">
      <p class="muted">New elements start with these values. Elements you already made are not changed, and every value can still be changed per element in Properties.</p>
      <h4>Buttons and macros</h4>
      <div class="grid2"><label>Label position ${lpSel('lpos')}</label>${num('lsz', 'Label size %', 5, 40, 'Label text size as % of the button height')}${num('isz', 'Icon size %', 20, 100, 'Icon size as % of the button height')}${num('lpd', 'Label gap %', 0, 15, 'Space between element and an outside label, % of its height')}
      ${num('bw', 'Width (cells)', 1, 20, 'Starting width')}${num('bh', 'Height (cells)', 1, 20, 'Starting height')}
      <label>Button mode <select data-d="bmode">${[['momentary', 'Momentary'], ['release', 'Release'], ['toggle', 'Toggle']].map(([k, l]) => `<option value="${k}"${D.bmode === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <h4>Faders, knobs and Icon elements</h4>
      <div class="grid2"><label>Label position ${lpSel('lposO')}</label>${chk('sv', 'Show the value (faders, knobs)')}
      ${sz('fw', 'fh', 'Fader size')}${sz('kw', 'kh', 'Knob size')}${sz('iw', 'ih', 'Icon size')}</div>
      <h4>Text elements</h4>
      <div class="grid2">${num('tsz', 'Text size', 6, 400, 'Starting text size')}${chk('tbold', 'Bold')}
      <label>Align <select data-d="talign">${['left', 'center', 'right'].map((k) => `<option value="${k}"${D.talign === k ? ' selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label>${sz('tw', 'th', 'Size')}</div>
      <h4>Look (buttons, macros, faders, knobs, icons)</h4>
      <div class="grid2"><label class="check"><input type="checkbox" data-dcol-auto${D.col ? '' : ' checked'}> Cycle through the colour palette</label><label>Colour <input type="color" data-d="col" value="${D.col || '#3b8eea'}"></label>
      <label class="rnd" title="Corner radius in pixels (0 = square 90° corners). Applies to every element on the Surface, the Show window and the remote">Roundness (px) <span class="grid2" style="gap:6px;grid-template-columns:1fr 4.5rem"><input type="range" min="0" max="60" step="1" data-d="rpx" value="${D.rpx}" aria-label="Roundness in pixels"><input type="number" min="0" max="60" data-dr value="${D.rpx}" aria-label="Roundness in pixels, number"></span></label>
      <label title="0 = solid, 100 = invisible">Transparency <select data-d="trans">${[0, 25, 50, 75, 100].map((v) => `<option value="${v}"${D.trans === v ? ' selected' : ''}>${v}%</option>`).join('')}</select></label></div>
      </div></div>`;
    const save = () => { const o = {}; wrap.querySelectorAll('[data-d]').forEach((e) => { o[e.dataset.d] = e.type === 'checkbox' ? e.checked : e.value; }); if (wrap.querySelector('[data-dcol-auto]').checked) o.col = ''; S.defaults = cleanDefaults(o); saveUiSoon(); };
    wrap.addEventListener('input', (e) => {
      if (e.target.dataset && e.target.dataset.d === 'col') wrap.querySelector('[data-dcol-auto]').checked = false;
      if (e.target.dataset && (e.target.dataset.d === 'rpx' || e.target.hasAttribute('data-dr'))) {      // slider and number field move together; the Surface follows at once
        const v = clamp(Math.round(Number(e.target.value)) || 0, 0, 60), sl = wrap.querySelector('[data-d=rpx]'), nf = wrap.querySelector('[data-dr]');
        if (e.target === sl) nf.value = v; else sl.value = v;
        S.defaults = cleanDefaults(Object.assign({}, S.defaults, { rpx: v })); saveUiSoon(); renderFire(); queueRemoteLayout();
      }
    });
    wrap.addEventListener('change', save);
    wrap.addEventListener('click', (e) => { const b = e.target.closest('[data-x]');
      if (b && b.dataset.x === 'reset') { S.defaults = cleanDefaults(DEF0); saveUiSoon(); wrap.remove(); openDefaults(); }
      else if ((b && b.dataset.x === 'ok') || e.target === wrap) { save(); wrap.remove(); } });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); save(); wrap.remove(); } });
    document.body.appendChild(wrap);
    wrap.querySelector('[data-x="ok"]').focus();
  }
  // Help ▸ About ▸ Thanks to (keep in step with the "Thanks to" list in tools/make-licenses.js)
  const ABOUT_THANKS = [
    ['Electron, Chromium and Node.js', 'the open-source base Show Captain runs on'],
    ['Julian Waller and the Stream Deck library contributors', '@elgato-stream-deck, used for Stream Deck support (MIT)'],
    ['Bitfocus Companion and its module authors', 'their free, open-source (MIT) modules showed how to talk to NovaStar, PixelHue, WATCHOUT 7, grandMA2, grandMA3, ChamSys MagicQ and Avolites Titan'],
    ['The novastar-coex library authors', 'details of the NovaStar COEX (MX series) API (MIT)'],
    ['Logitech', 'the free Haptic Web Plugin, used for MX Master 4 haptics (not included)'],
    ['Device makers who publish their control protocols', 'Dataton, Resolume, Hive, StudioCoast (vMix), Anomes (Millumin), Clinton Due (StageWall), Analog Way, Barco, PixelHue, IDK, Lightware, WyreStorm, NovaStar, MA Lighting, ChamSys, Avolites, and JBMIA for PJLink']
  ];
  async function showAbout() {
    const info = await (window.native.about ? window.native.about() : Promise.resolve({})).catch(() => ({}));
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = `<div class="modal about-modal" role="dialog" aria-modal="true" aria-label="About Show Captain"><h2>Show Captain</h2><div class="about-ver">Version ${esc(String(info.version || ''))}</div>
      <p>Show Captain is a show control app for live events. It reads and generates timecode (LTC, MTC, Art-Net), and runs cues, timelines, schedules and a touch Surface of buttons, faders and knobs that you can also use from an iPad or any web browser. It talks to media servers, lighting, video switchers and other gear over OSC, UDP, TCP and HTTP.</p>
      <p>Created by <b>Edgar Pulido</b></p>
      <p>A hobby project, and free to use for now.</p>
      <p class="about-disc">Provided as is, without warranty or guarantee. Use at your own risk. The author is not responsible for any malfunction, loss or damage that comes from using it.</p>
      <p class="about-disc">Shared under the MIT License. Includes open-source software (Electron and others) under their own licences: <a href="#" class="about-lic">Licences</a></p>
      <div class="about-thanks" aria-label="Thanks to"><div class="about-roll">${[0, 1].map((k) => `<div class="about-roll-set"${k ? ' aria-hidden="true"' : ''}><h3>Thanks to</h3>${ABOUT_THANKS.map(([w, why]) => `<p><b>${w}</b><br>${why}</p>`).join('')}</div>`).join('')}</div></div>
      <p><a href="#" class="about-link">github.com/vx-edgar</a></p>
      <p>Found a bug? Please email <a href="#" class="about-mail">ednalla.92988@gmail.com</a></p>
      <div class="modal-actions"><button class="btn small primary">Close</button></div></div>`;
    // the Thanks to list rolls slowly upward like film credits (flat), in a fixed-size box: it pauses while the mouse is on it,
    // the wheel scrolls it by hand, and it loops (the list is there twice). Stays still if Windows asks for less motion.
    const box = wrap.querySelector('.about-thanks'), set = wrap.querySelector('.about-roll-set');
    let pos = 0, hover = false, last = 0, raf = 0;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const loop = () => set.offsetHeight || 1;
    const tick = (t) => {
      const dt = last ? Math.min(100, t - last) : 0; last = t;
      if (!hover && !still) { pos = (pos + dt * 0.02) % loop(); box.scrollTop = pos; }
      raf = requestAnimationFrame(tick);
    };
    box.addEventListener('mouseenter', () => { hover = true; });
    box.addEventListener('mouseleave', () => { hover = false; pos = box.scrollTop; });
    box.addEventListener('wheel', (e) => { e.preventDefault(); const h = loop(); pos = ((box.scrollTop + e.deltaY) % h + h) % h; box.scrollTop = pos; }, { passive: false });
    raf = requestAnimationFrame(tick);
    const done = () => { cancelAnimationFrame(raf); wrap.remove(); };
    wrap.querySelector('.modal-actions button').addEventListener('click', done);
    wrap.querySelector('.about-link').addEventListener('click', (e) => { e.preventDefault(); if (window.native.openGithub) window.native.openGithub(); });
    wrap.querySelector('.about-lic').addEventListener('click', (e) => { e.preventDefault(); if (window.native.openLicenses) window.native.openLicenses(); });
    wrap.querySelector('.about-mail').addEventListener('click', (e) => { e.preventDefault(); if (window.native.openMail) window.native.openMail(); });
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    document.body.appendChild(wrap);
    wrap.querySelector('.modal-actions button').focus();
  }
  // Help ▸ Check for updates: asks GitHub's Releases page (main.js / updater.js). Installed Windows copy can download and install;
  // portable .exe and Mac only open the download page. Nothing is installed or closed without a click.
  async function showUpdate(found) {
    const n = window.native;
    if (!n.updateCheck || document.querySelector('.update-modal')) return;
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = '<div class="modal update-modal" role="dialog" aria-modal="true" aria-label="Check for updates"><h2>Updates</h2><p class="upd-msg">Checking…</p><div class="upd-bar hidden"><div></div></div><div class="modal-actions"></div></div>';
    const msg = wrap.querySelector('.upd-msg'), bar = wrap.querySelector('.upd-bar'), act = wrap.querySelector('.modal-actions');
    const done = () => wrap.remove();
    const btn = (label, fn, primary) => { const b = document.createElement('button'); b.className = 'btn small' + (primary ? ' primary' : ''); b.textContent = label; b.addEventListener('click', fn); act.appendChild(b); return b; };
    const only = (text, ...bs) => { msg.textContent = text; act.innerHTML = ''; bs.forEach((x) => btn(...x)); const f = act.querySelector('.primary') || act.querySelector('button'); if (f) f.focus(); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    document.body.appendChild(wrap);
    const showNew = (r) => {
      const label = 'Show Captain ' + r.version + (r.run ? ' (build ' + r.run + ')' : '');
      if (!r.canInstall) { only(label + ' is available. Open the download page to get it.', ['Download page', () => { n.updatePage(); done(); }, true], ['Later', done]); return; }
      const mb = r.size ? ' (' + Math.round(r.size / 1048576) + ' MB)' : '';
      only(label + ' is available' + mb + '. It is installed over this copy; your settings and projects stay.', ['Download and install', async () => {
        only('Downloading…'); bar.classList.remove('hidden');
        if (n.onUpdateProgress && !showUpdate.hooked) { showUpdate.hooked = true; n.onUpdateProgress((f) => { const b = document.querySelector('.upd-bar div'); if (b) b.style.width = Math.round(f * 100) + '%'; }); }
        const d = await n.updateDownload().catch((e) => ({ ok: false, message: e.message }));
        bar.classList.add('hidden');
        if (!d.ok) { only('The download did not work: ' + (d.message || 'unknown error'), ['Download page', () => { n.updatePage(); done(); }], ['Close', done, true]); return; }
        only('Ready. Show Captain will close and the installer opens (Windows asks for permission once). Save your project first.', ['Install now', async () => {
          const r2 = await n.updateRun().catch((e) => ({ ok: false, message: e.message }));
          if (!r2.ok) only(r2.message || 'Could not start the installer.', ['Close', done, true]);
        }, true], ['Later', done]);
      }, true], ['Download page', () => { n.updatePage(); done(); }], ['Later', done]);
    };
    if (found) { showNew(found); return; }
    const r = await n.updateCheck().catch((e) => ({ status: 'error', message: e.message }));
    if (r.status === 'new') showNew(r);
    else if (r.status === 'current') only('Show Captain is up to date.', ['Close', done, true]);
    else if (r.status === 'off') only('This test build does not check for updates.', ['Close', done, true]);
    else only('Could not reach GitHub (' + (r.message || 'no connection') + '). Check the internet connection and try again.', ['Close', done, true]);
  }
  // Edit ▸ Mouse haptics: the Logitech MX Master 4 taps in Show mode, on GO / Fire now / Test, view switches and alignment snaps
  async function showHaptics() {
    const n = window.native;
    if (!n.hapticStatus) return;
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = `<div class="modal hap-modal" role="dialog" aria-modal="true" aria-label="Mouse haptics"><h3>Mouse haptics (MX Master 4)</h3>
      <label class="hap-on"><input type="checkbox" data-h="on"> Tap the mouse when I use Show Captain</label>
      <div class="hap-st" data-h="st"></div>
      <p class="hint">It taps on: every Surface button press in ▶ Show, a light tick as a slider or knob moves, GO, ▶ Fire now and ▶ Test buttons, switching views or Edit / Show, and when a Surface element lines up with a guide while you drag it.</p>
      <p class="hint"><b>One-time setup:</b> open <b>Logi Options+</b> ▸ <b>Marketplace</b>, search <b>Haptic Web Plugin</b> and install it (free). Keep Logi Options+ running. How strong the taps are is set in Logi Options+ (Haptic feedback).</p>
      <div class="modal-actions"><button class="btn small" data-h="mkt">Open the plugin page</button><button class="btn small" data-h="test">Test tap</button><button class="btn small primary" data-h="close">Close</button></div></div>`;
    const ST = { off: 'Off.', connecting: 'Looking for the Haptic Web Plugin…', ok: '● Connected to Logi Options+. Try “Test tap”.', missing: 'Haptic Web Plugin not found. Install it in Logi Options+ (see below) and keep Logi Options+ running. Show Captain keeps looking.' };
    const paint = (st) => { if (!st) return; $('[data-h="on"]', wrap).checked = !!st.on; const el = $('[data-h="st"]', wrap); el.textContent = ST[st.status] || ''; el.classList.toggle('ok', st.status === 'ok'); $('[data-h="test"]', wrap).disabled = !st.on; };
    const done = () => { wrap.remove(); document.removeEventListener('sc-mxh', onSt); };
    const onSt = (e) => paint(e.detail);
    document.addEventListener('sc-mxh', onSt);
    wrap.addEventListener('change', async (e) => { if (e.target.dataset.h === 'on') paint(await n.hapticSet(e.target.checked)); });
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-h]'); if (e.target === wrap) { done(); return; } if (!b) return;
      if (b.dataset.h === 'close') done();
      else if (b.dataset.h === 'test') n.haptic('test');
      else if (b.dataset.h === 'mkt' && n.hapticHelp) n.hapticHelp();
    });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    document.body.appendChild(wrap);
    paint(await n.hapticStatus().catch(() => null));
    $('[data-h="close"]', wrap).focus();
  }
  if (window.native && window.native.onHapticStatus) window.native.onHapticStatus((st) => document.dispatchEvent(new CustomEvent('sc-mxh', { detail: st })));
  function showKeys() {
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    const isKey = (t) => /^(F\d+|[↑↓←→]|[A-Z][A-Za-z]*( [A-Z][a-z]*)?|[A-Z] – F\d+)$/.test(t) && !/^(Drag|Double-click|Click)/.test(t);
    const kb = (k) => k.split(/( \+ | \/ | – | or )/).map((t) => (/^ (\+|\/|–|or) $/.test(t) ? `<span class="kplus">${esc(t.trim())}</span>` : isKey(t) ? `<kbd>${esc(t)}</kbd>` : `<span class="kmouse">${esc(t)}</span>`)).join('');
    wrap.innerHTML = `<div class="modal keys-modal" role="dialog" aria-modal="true"><h3>Keyboard shortcuts &amp; mouse</h3><div class="keys-grid">${
      KEYS_GROUPS.map(([g, rows]) => `<section><h4>${esc(g)}</h4><table>${rows.map(([k, d]) => `<tr><td class="kk">${kb(k)}</td><td>${esc(d)}</td></tr>`).join('')}</table></section>`).join('')
    }</div><div class="modal-actions"><button class="btn small primary">Close</button></div></div>`;
    const done = () => wrap.remove();
    wrap.querySelector('.modal-actions button').addEventListener('click', done);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    document.body.appendChild(wrap);
    wrap.querySelector('.modal-actions button').focus();
  }
  function doCmd(cmd) {
    switch (cmd) {
      case 'devmap': goView('devmap'); break;
      case 'devices': if ($('#devPanel').classList.contains('open')) closeDevices(); else openDevices(); break;
      case 'add': addCue(); break;
      case 'dup': if (S.cues.length) cueAction(selected, 'dup'); break;
      case 'del': if (S.cues.length) cueAction(selected, 'del'); break;
      case 'go': goSelected(); break;
      case 'addmk': if (S.cues.length) addMarker(selected); break;
      case 'import': $('#cueImport').click(); break;
      case 'export': $('#cueExport').click(); break;
      case 'theme': openTheme(); break;
      case 'defaults': openDefaults(); break;
      case 'mini': $('#miniBtn').click(); break;
      case 'mode': changeMode(); break;
      case 'fit': fitTimeline(); break;
      case 'zin': zoomAt(1.6); break;
      case 'zout': zoomAt(1 / 1.6); break;
      case 'resetlayout': S.ui.leftW = S.ui.rightW = S.ui.tlH = S.ui.fireL = S.ui.fireR = S.ui.fireLOff = S.ui.fireROff = 0; applyLayout(); queueTimeline(); saveUiSoon(); break;
      case 'keys': showKeys(); break;
      case 'about': showAbout(); break;
      case 'update': showUpdate(); break;
      case 'manual': if (window.native.openManual) window.native.openManual(); break;
      case 'licenses': if (window.native.openLicenses) window.native.openLicenses(); break;
      case 'haptics': showHaptics(); break;
      default: break;
    }
  }
  // ------------------------------------------------------------------ scheduling
  function modPanel(id, title, bodyId) {
    let el = $('#' + id);
    if (el) return el;
    el = document.createElement('div');
    el.id = id; el.className = 'devback'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="devwin modwin" role="dialog" aria-modal="true"><div class="devwin-head"><h2>${esc(title)}</h2><span class="sinfo-wrap" data-role="info"></span><span class="spacer"></span><span class="modhead" data-role="head"></span><button class="btn small" data-role="close">Close</button></div><div class="devwin-body" id="${bodyId}"></div></div>`;
    document.body.appendChild(el);
    const close = () => { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); };
    $('[data-role=close]', el).addEventListener('click', close);
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('open')) { e.stopPropagation(); close(); } }, true);
    return el;
  }
  // ---- Scheduling: at set times, presses a Surface button / macro, plays a cue (TC Cue / TC Timeline) or runs its own commands.
  // Runs in the Surface page (in TC Cue: the hidden Surface engine), so it works in every view, popped out or minimised.
  // The Schedule window is a Day view: Column (time runs down, like Outlook) or Row (time runs across, one row per action, like Hive).
  const schedTargets = () => S.fire.items.filter((i) => isBtn(i) || i.kind === 'macro');
  const schedCue = (t) => (typeof t === 'string' && t.startsWith('cue:') ? S.cues.find((c) => c.id === t.slice(4)) || null : null);
  const schedWhat = (e) => {                         // what a line does, in words, plus a colour family
    if (e.kind === 'cmds') return { key: 'cmds:' + e.id, text: (e.name || 'Own commands'), sub: `${e.actions.filter((a) => a.on).length} command${e.actions.length === 1 ? '' : 's'}`, cls: 'k-cmds', tag: 'CMD' };
    const c = schedCue(e.target); if (c) return { key: e.target, text: 'GO ' + (c.name || 'cue'), sub: 'cue ' + (S.cues.indexOf(c) + 1), cls: 'k-cue', tag: 'CUE' };
    const it = fireItem(e.target); if (it) return { key: e.target, text: it.label || '(no name)', sub: it.kind === 'macro' ? 'macro' : 'Surface button', cls: it.kind === 'macro' ? 'k-macro' : 'k-btn', tag: it.kind === 'macro' ? 'MAC' : 'BTN' };
    return { key: 'none:' + e.id, text: e.target && e.target !== 'cue:' ? '(deleted)' : '(nothing chosen)', sub: '', cls: 'k-none', tag: '?' };
  };
  const schedName = (e) => e.name || schedWhat(e).text;
  const p2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const fmtWhen = (t) => { const d = new Date(t), n = new Date(Date.now() + E.ntpOffsetMs); const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: d.getSeconds() ? '2-digit' : undefined }); if (d.toDateString() === n.toDateString()) return hm; const tm = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return (d.toDateString() === tm.toDateString() ? 'tomorrow ' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ' ') + hm; };
  const schedNow = () => Date.now() + E.ntpOffsetMs;
  function schedLog(e, ok, info) {
    E.schedLog = E.schedLog || [];
    E.schedLog.unshift({ at: schedNow(), name: schedName(e), ok, info });
    if (E.schedLog.length > 50) E.schedLog.length = 50;
    if (schedOpen()) renderSchedLog();
  }
  async function schedFire(e) {
    if (e.kind === 'cmds') {                          // its own commands, like a Surface button's actions
      if (!e.actions.some((a) => a.on)) { schedLog(e, false, 'no commands yet'); return; }
      setStatus(`Schedule: running “${schedName(e)}”`);
      const ok = await runMarker({ name: schedName(e), steps: e.actions, delay: 0, fire: true }, 'Schedule');
      schedLog(e, ok !== false, ok !== false ? 'commands sent' : 'a command failed');
      return;
    }
    if (typeof e.target === 'string' && e.target.startsWith('cue:')) {      // GO a cue (in TC Cue the window itself plays it)
      setStatus(`Schedule: ${schedWhat(e).text}`);
      const r = await execStep({ type: 'cue', on: true, cueId: e.target.slice(4) });
      schedLog(e, !!r.ok, r.ok ? r.info || 'GO cue' : r.info || 'cue failed');
      if (!r.ok) setStatus(`Schedule “${schedName(e)}”: ${r.info}`, 'err');
      return;
    }
    const it = fireItem(e.target);
    if (!it || (!isBtn(it) && it.kind !== 'macro')) { schedLog(e, false, 'button not found (was it deleted?)'); setStatus(`Schedule “${schedName(e)}”: its button was not found`, 'err'); return; }
    if (it.enabled === false) { schedLog(e, false, 'button is switched off'); setStatus(`Schedule: “${it.label}” is switched off, not pressed`, 'warn'); return; }
    setStatus(`Schedule: pressing “${it.label}”`);
    const ok = await pressItem(it);
    schedLog(e, ok !== false, ok !== false ? 'pressed' : 'pressed, an action failed');
  }
  function schedTick() {
    const now = schedNow(), prev = E.schedPrev;
    E.schedPrev = now;
    const r = SCSched.check(S.fire.schedule, prev == null ? null : prev, now);
    E.schedDone = E.schedDone || new Set();
    for (const { e, t } of r.fire) { const k = e.id + '@' + t; if (E.schedDone.has(k)) continue; E.schedDone.add(k); schedFire(e); }
    for (const { e, t } of r.missed) { const k = e.id + '@' + t; if (E.schedDone.has(k)) continue; E.schedDone.add(k); schedLog(e, false, `missed ${fmtWhen(t)} (PC asleep or app closed longer than the late time)`); }
    if (E.schedDone.size > 500) E.schedDone = new Set([...E.schedDone].slice(-200));
    if (!E.schedBtnAt || now - E.schedBtnAt > 15000) { renderSchedBtn(); placeNowLine(); }
  }
  function schedSetOn(on) {
    S.fire.schedule.on = !!on;
    E.schedPrev = schedNow();                          // resuming never fires what was due while paused
    scheduleSave(); renderSchedBtn();
    const c = $('#schedPanel [data-sh=on]'); if (c) c.checked = S.fire.schedule.on;
    return S.fire.schedule.on;
  }
  function renderSchedBtn() {
    const b = $('#viewSw [data-v="schedule"]'); if (!b) return;      // the Schedule tab carries the status dot: green = running, grey = paused
    E.schedBtnAt = schedNow();
    const sc = S.fire.schedule;
    const nx = SCSched.upcoming(sc, schedNow(), 1)[0];
    let dot = b.querySelector('.sdot'); if (!dot) { dot = document.createElement('i'); dot.className = 'rdot sdot'; dot.setAttribute('aria-hidden', 'true'); b.appendChild(dot); }
    dot.classList.toggle('on', !!sc.on);
    b.title = !sc.on ? 'Schedule paused: nothing runs until you resume it (open Schedule and tick “Schedule running”)' : nx ? `Schedule running · next: ${schedName(nx.e)} · ${fmtWhen(nx.t)}` : 'Schedule running: run Surface buttons, cues or commands at set times and days';
  }
  const schedOpen = () => !!E.schedView;
  function renderSchedLog() {
    const el = $('#schedLog'); if (!el) return;
    const L = E.schedLog || [];
    el.innerHTML = L.length ? L.slice(0, 12).map((l) => `<div class="slog ${l.ok ? 'ok' : 'bad'}"><span>${esc(new Date(l.at).toLocaleTimeString())}</span><b>${esc(l.name)}</b><small>${esc(l.info)}</small></div>`).join('') : '<div class="muted small">Nothing has run since Show Captain started.</div>';
  }

  // ---- the Day view
  const SV = { day: null, sel: null, sels: [] };     // day shown (local midnight, ms), the selected line, and all selected (multi-select)
  const selIds = () => (SV.sels && SV.sels.length > 1 && SV.sels.includes(SV.sel) ? SV.sels : SV.sel ? [SV.sel] : []).filter((id) => S.fire.schedule.items.some((x) => x.id === id));
  const selEntries = () => selIds().map((id) => S.fire.schedule.items.find((x) => x.id === id));
  const selectOne = (id) => { SV.sel = id || null; SV.sels = id ? [id] : []; };
  const RES = [1, 5, 15, 30, 60];
  const SPANS = ['day', 'week', 'month', 'year'];
  const svSpan = () => (SPANS.includes(S.ui.schedSpan) ? S.ui.schedSpan : 'day');
  const svLayout = () => (svSpan() === 'week' ? 'col' : S.ui.schedLayout === 'row' ? 'row' : 'col');
  const svRes = () => (RES.includes(S.ui.schedRes) ? S.ui.schedRes : 15);
  const svDay = () => { if (SV.day == null) { const d = new Date(schedNow()); d.setHours(0, 0, 0, 0); SV.day = d.getTime(); } return SV.day; };
  const dayEnd = (d0) => { const d = new Date(d0); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
  const minOfDay = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  const svPxMin = () => (svLayout() === 'col' ? 26 : 56) / svRes();   // one grid step = 26 px tall (Column) / 56 px wide (Row)
  const dayAdd = (d0, n) => { const d = new Date(d0); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
  const weekStart = (d0) => { const d = new Date(d0); return dayAdd(d0, -((d.getDay() + 6) % 7)); };   // weeks start on Monday
  function svRange() {                             // [first day, day after the last] the current view shows
    const d0 = svDay(), d = new Date(d0), sp = svSpan();
    if (sp === 'week') { const w = weekStart(d0); return [w, dayAdd(w, 7)]; }
    if (sp === 'month') { const f = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); return [f, new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]; }
    if (sp === 'year') return [new Date(d.getFullYear(), 0, 1).getTime(), new Date(d.getFullYear() + 1, 0, 1).getTime()];
    return [d0, dayEnd(d0)];
  }
  function occIn(a, b) {                           // every time a line runs from day a to day b (switched-off lines too, greyed), day by day
    const out = [];
    for (let d = a; d < b; d = dayAdd(d, 1)) { const e1 = dayAdd(d, 1); for (const e of S.fire.schedule.items) for (const t of SCSched.dueTimes(e, d - 1, e1 - 1)) out.push({ e, t, day: d, m: minOfDay(t), once: !!e.date, w: schedWhat(e) }); }
    return out.sort((x, y) => x.t - y.t);
  }
  function svOccurrences() { const [a, b] = svSpan() === 'year' ? [svDay(), dayEnd(svDay())] : svRange(); return occIn(a, b); }
  const blockHtml = (o, style) => `<div class="sblk ${o.w.cls}${o.once ? ' once' : ' rep'}${o.e.on ? '' : ' off'}${selIds().includes(o.e.id) ? ' sel' : ''}" data-id="${esc(o.e.id)}" data-day="${o.day || ''}" style="${style}" title="${esc(`${o.e.time.replace(/:00$/, '')} ${schedName(o.e)} · ${o.w.text} · ${SCSched.describe(o.e)}${o.e.on ? '' : ' · switched off'}`)}">
      <span class="sico">${o.once ? '●' : '↻'}</span><b>${esc(o.e.time.replace(/:00$/, ''))}</b> ${esc(schedName(o.e))}<small>${esc(o.e.name ? o.w.text + ' · ' : '')}${o.once ? 'one time' : esc(SCSched.describe(o.e).replace(/ at [\d:]+/, ''))}</small></div>`;
  function renderDayGrid() {
    const cal = $('#schedCal'); if (!cal) return;
    cal.dataset.span = svSpan();
    if (svSpan() === 'week') return renderWeekGrid(cal);
    if (svSpan() === 'month') return renderMonthGrid(cal);
    if (svSpan() === 'year') return renderYearGrid(cal);
    const res = svRes(), px = svPxMin(), occ = svOccurrences(), col = svLayout() === 'col';
    const keepTop = cal.scrollTop, oldRow = $('.srow-scroll', cal), keepLeft = oldRow ? oldRow.scrollLeft : 0, wasCol = !!$('.scald.col', cal);
    const lab = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
    let h = '';
    if (col) {
      const H = 1440 * px, blkH = Math.max(24, Math.min(res * px, 40));
      const lanes = [];                              // blocks that overlap sit side by side
      occ.forEach((o) => { let l = 0; while (lanes[l] != null && lanes[l] > o.m * px - 1) l++; lanes[l] = o.m * px + blkH; o.lane = l; });
      const nL = Math.max(1, lanes.length);
      for (let m = 0; m < 1440; m += res) h += `<div class="sgl${m % 60 ? '' : ' hr'}" style="top:${m * px}px" data-m="${m}">${m % 60 && px * res < 18 ? '' : `<span>${lab(m)}</span>`}</div>`;
      h += occ.map((o) => blockHtml(o, `top:${o.m * px}px;height:${blkH}px;left:calc(64px + (100% - 76px) * ${o.lane / nL});width:calc((100% - 76px) / ${nL} - 4px)`)).join('');
      cal.innerHTML = `<div class="scald col" style="height:${H}px;--hr:${60 * px}px">${h}<div class="snow"></div></div>`;
      if (wasCol) cal.scrollTop = keepTop;          // redrawing (select, edit, drag) keeps the view where it was
    } else {
      const W = 1440 * px, rows = [];
      const rowOf = new Map();
      occ.forEach((o) => { if (!rowOf.has(o.w.key)) { rowOf.set(o.w.key, rows.length); rows.push(o.w); } o.row = rowOf.get(o.w.key); });
      let ruler = '';
      for (let m = 0; m < 1440; m += res) ruler += `<div class="srl${m % 60 ? '' : ' hr'}" style="left:${m * px}px">${m % 60 && px * res < 44 ? '' : `<span>${lab(m)}</span>`}</div>`;
      E.schedRowIds = new Map(rows.map((w) => [w.key, [...new Set(occ.filter((o) => o.w.key === w.key).map((o) => o.e.id))]]));
      const sid = selIds();
      const names = rows.map((w) => `<div class="srow-n${E.schedRowIds.get(w.key).every((id) => sid.includes(id)) ? ' sel' : ''}" data-key="${esc(w.key)}" title="Click to select these times (Ctrl / Shift + click adds). Delete key or ✕ deletes them."><span class="stag ${w.cls}">${w.tag}</span><div>${esc(w.text)}<small>${esc(w.sub)}</small></div><button class="srow-del ibtn" data-sx="rowdel" data-key="${esc(w.key)}" title="Delete these times">✕</button></div>`).join('') || '<div class="srow-n muted small">Nothing on this day</div>';
      const blkW = Math.max(90, res * px);
      h = occ.map((o) => blockHtml(o, `left:${o.m * px}px;top:${o.row * 48 + 8}px;width:${blkW}px;height:32px`)).join('');
      cal.scrollTop = 0;
      cal.innerHTML = `<div class="scald row"><div class="srow-names"><div class="srow-hd"></div>${names}</div>
        <div class="srow-scroll"><div class="srow-in" style="width:${W}px"><div class="sruler">${ruler}</div>
        <div class="srow-body" style="height:${Math.max(1, rows.length) * 48}px">${rows.map((_, i) => `<div class="srow-line" style="top:${i * 48}px"></div>`).join('')}${h}</div><div class="snow"></div></div></div></div>`;
    }
    if (!col && oldRow) { const sc = $('.srow-scroll', cal); if (sc) sc.scrollLeft = keepLeft; }
    placeNowLine();
    const selB = SV.sel && $(`.sblk[data-id="${CSS.escape(SV.sel)}"]`, cal);
    if (selB && SV.focus) { SV.focus = false; selB.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }   // bring the picked one into view, without jumping
  }
  const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayMs = () => { const d = new Date(schedNow()); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function renderWeekGrid(cal) {
    const res = svRes(), px = svPxMin(), [w0] = svRange(), occ = occIn(w0, dayAdd(w0, 7)), td = todayMs();
    const keep = $('.scald.wk', cal) ? cal.scrollTop : null;
    const H = 1440 * px, blkH = Math.max(22, Math.min(res * px, 34));
    const lab = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
    let lines = '';
    for (let m = 0; m < 1440; m += res) lines += `<div class="sgl${m % 60 ? '' : ' hr'}" style="top:${m * px}px">${m % 60 && px * res < 18 ? '' : `<span>${lab(m)}</span>`}</div>`;
    let hd = '<div class="swk-hd"><div></div>', cols = '';
    for (let i = 0; i < 7; i++) {
      const d = dayAdd(w0, i), dt = new Date(d), mine = occ.filter((o) => o.day === d), lanes = [];
      mine.forEach((o) => { let l = 0; while (lanes[l] != null && lanes[l] > o.m * px - 1) l++; lanes[l] = o.m * px + blkH; o.lane = l; });
      const nL = Math.max(1, lanes.length);
      hd += `<button class="swk-d${d === td ? ' today' : ''}${d === svDay() ? ' cur' : ''}" data-sx="openday" data-day="${d}" title="Open this day">${DAYN[dt.getDay()]}<b>${dt.getDate()}</b></button>`;
      cols += `<div class="swk-col${dt.getDay() % 6 === 0 ? ' we' : ''}${d === svDay() ? ' cur' : ''}" data-day="${d}" style="left:calc(56px + (100% - 56px) * ${i / 7});width:calc((100% - 56px) / 7)">`
        + mine.map((o) => blockHtml(o, `top:${o.m * px}px;height:${blkH}px;left:calc(2px + (100% - 4px) * ${o.lane / nL});width:calc((100% - 4px) / ${nL} - 2px)`)).join('')
        + (d === td ? '<div class="snow"></div>' : '') + '</div>';
    }
    cal.innerHTML = hd + '</div>' + `<div class="scald wk" style="height:${H}px;--hr:${60 * px}px">${lines}${cols}</div>`;
    if (keep != null) cal.scrollTop = keep;
    const n = $('.swk-col .snow', cal); if (n) n.style.top = minOfDay(schedNow()) * px + 'px';
    const selB = SV.sel && $(`.sblk[data-id="${CSS.escape(SV.sel)}"]`, cal);
    if (selB && SV.focus) { SV.focus = false; selB.scrollIntoView({ block: 'nearest' }); }
  }
  function renderMonthGrid(cal) {
    const d = new Date(svDay()), f = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), g0 = weekStart(f);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), weeks = Math.ceil((last - g0) / 86400000 / 7 - 1e-9);
    const g1 = dayAdd(g0, weeks * 7), occ = occIn(g0, g1), td = todayMs(), sid = selIds();
    let h = `<div class="smo" style="grid-template-rows:26px repeat(${weeks}, minmax(92px, 1fr))">` + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<div class="smo-wd">${x}</div>`).join('');
    for (let k = 0; k < weeks * 7; k++) {
      const day = dayAdd(g0, k), dt = new Date(day), mine = occ.filter((o) => o.day === day), out = dt.getMonth() !== d.getMonth();
      const vis = mine.slice(0, 3);
      h += `<div class="smo-c${out ? ' out' : ''}${day === td ? ' today' : ''}${day === svDay() ? ' cur' : ''}" data-day="${day}">
        <button class="smo-n" data-sx="openday" data-day="${day}" title="Open this day">${dt.getDate() === 1 ? dt.toLocaleDateString([], { month: 'short' }) + ' ' : ''}${dt.getDate()}</button>
        ${vis.map((o) => `<div class="sblk mini ${o.w.cls}${o.once ? ' once' : ' rep'}${o.e.on ? '' : ' off'}${sid.includes(o.e.id) ? ' sel' : ''}" data-id="${esc(o.e.id)}" data-day="${day}" title="${esc(`${o.e.time.replace(/:00$/, '')} ${schedName(o.e)} · ${SCSched.describe(o.e)}`)}">${o.once ? '●' : '↻'} ${esc(o.e.time.slice(0, 5))} ${esc(schedName(o.e))}</div>`).join('')}
        ${mine.length > 3 ? `<button class="smo-more" data-sx="pickday" data-day="${day}">+${mine.length - 3} more</button>` : ''}</div>`;
    }
    cal.innerHTML = h + '</div>';
  }
  function renderYearGrid(cal) {
    const y = new Date(svDay()).getFullYear(), a = new Date(y, 0, 1).getTime(), b = new Date(y + 1, 0, 1).getTime(), td = todayMs();
    const cnt = new Map(), names = new Map();
    for (const o of occIn(a, b)) { cnt.set(o.day, (cnt.get(o.day) || 0) + 1); const l = names.get(o.day) || []; if (l.length < 8) l.push(`${o.e.time.slice(0, 5)} ${schedName(o.e)}`); names.set(o.day, l); }
    let h = '<div class="syr">';
    for (let m = 0; m < 12; m++) {
      const f = new Date(y, m, 1), lead = (f.getDay() + 6) % 7, L = new Date(y, m + 1, 0).getDate();
      h += `<div class="syr-m"><button class="syr-t" data-sx="openmonth" data-day="${f.getTime()}">${esc(f.toLocaleDateString([], { month: 'long' }))}</button><div class="syr-g">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span class="h">${x}</span>`).join('')}${'<span></span>'.repeat(lead)}`;
      for (let dd = 1; dd <= L; dd++) {
        const day = new Date(y, m, dd).getTime(), n = cnt.get(day) || 0, lv = !n ? '' : n <= 2 ? ' l1' : n <= 5 ? ' l2' : ' l3';
        h += `<button class="syr-d${lv}${day === td ? ' today' : ''}${day === svDay() ? ' cur' : ''}" data-sx="openday" data-day="${day}" title="${esc(new Date(day).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + (n ? ` · ${n} time${n > 1 ? 's' : ''}\n` + names.get(day).join('\n') + (n > 8 ? '\n…' : '') : ' · nothing'))}">${dd}</button>`;
      }
      h += '</div></div>';
    }
    cal.innerHTML = h + '</div>';
  }
  function placeNowLine() {
    const n = $('#schedCal .snow'); if (!n) return;
    const now = schedNow(), d0 = svDay();
    if (svSpan() === 'week') { const c = $('#schedCal .swk-col .snow'); if (c) c.style.top = minOfDay(now) * svPxMin() + 'px'; return; }
    if (now < d0 || now >= dayEnd(d0)) { n.style.display = 'none'; return; }
    n.style.display = '';
    const v = minOfDay(now) * svPxMin();
    if (svLayout() === 'col') n.style.top = v + 'px'; else n.style.left = v + 'px';
  }
  function scrollToNow() {
    const cal = $('#schedCal'); if (!cal) return;
    if (svSpan() === 'month' || svSpan() === 'year') { cal.scrollTop = 0; return; }
    if (svSpan() === 'week') { const [w0, w1] = svRange(), now = schedNow(), occ = occIn(w0, w1); const m = now >= w0 && now < w1 ? minOfDay(now) - 60 : occ.length ? Math.min(...occ.map((o) => o.m)) - 30 : 8 * 60; cal.scrollTop = Math.max(0, m * svPxMin()); return; }
    const occ = svOccurrences(), now = schedNow(), d0 = svDay();
    const m = now >= d0 && now < dayEnd(d0) ? minOfDay(now) - 60 : occ.length ? occ[0].m - 30 : 8 * 60;
    const v = Math.max(0, m * svPxMin());
    if (svLayout() === 'col') cal.scrollTop = v; else { cal.scrollTop = 0; const s = $('.srow-scroll', cal); if (s) s.scrollLeft = v; }
  }
  // Ctrl+8 / numpad *: back to today, the current time in the middle of the view
  function schedGoNow() {
    SV.day = null; SV.focus = false; renderSchedHead(); renderDayGrid(); if (svSpan() !== 'day') renderSchedSide();
    const cal = $('#schedCal'); if (!cal) return;
    if (svSpan() === 'month' || svSpan() === 'year') { setStatus('Schedule: today'); return; }
    const v = Math.max(0, minOfDay(schedNow()) * svPxMin());
    if (svLayout() === 'col') cal.scrollTop = Math.max(0, v - cal.clientHeight / 2);
    else { cal.scrollTop = 0; const sc = $('.srow-scroll', cal); if (sc) sc.scrollLeft = Math.max(0, v - sc.clientWidth / 2); }
    setStatus('Schedule: now');
  }
  function renderSchedHead() {
    const head = $('#schedPanel [data-role=head]'); if (!head) return;
    const d = new Date(svDay()), today = new Date(schedNow()); today.setHours(0, 0, 0, 0);
    const sp = svSpan(), [r0, r1] = svRange(), unit = { day: 'day', week: 'week', month: 'month', year: 'year' }[sp];
    const inRange = today.getTime() >= r0 && today.getTime() < r1;
    const title = sp === 'week' ? (() => { const a = new Date(r0), b = new Date(r1 - 1); return `${a.toLocaleDateString([], { day: 'numeric', month: 'short' })} – ${b.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`; })()
      : sp === 'month' ? d.toLocaleDateString([], { month: 'long', year: 'numeric' }) : sp === 'year' ? String(d.getFullYear()) : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    head.innerHTML = `<span class="snav"><button class="btn small" data-sx="prev" title="Previous ${unit}">◀</button><button class="btn small${inRange ? ' on' : ''}" data-sx="today">Today</button><button class="btn small" data-sx="next" title="Next ${unit}">▶</button>
      <input type="date" class="sdate" data-sx="day" value="${ymd(d)}" title="Go to a date"><b class="sdaytxt">${esc(title)}</b></span>
      <span class="spacer"></span>
      <span class="seg sseg sspan">${SPANS.map((k) => `<button class="btn small${sp === k ? ' on' : ''}" data-sx="span" data-v="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</span>
      ${sp === 'day' ? `<span class="seg sseg"><button class="btn small${svLayout() === 'col' ? ' on' : ''}" data-sx="col" title="Time runs down the page (like Outlook)">▥ Column</button><button class="btn small${svLayout() === 'row' ? ' on' : ''}" data-sx="row" title="Time runs across, one row per button, cue or command (like Hive)">☰ Row</button></span>` : ''}
      ${sp === 'day' || sp === 'week' ? `<button class="btn small szoom" data-sx="zout" title="Zoom out: bigger grid steps (− key, Ctrl −)">−</button>
      <label class="slate" title="Size of one grid step">Every <select data-sx="res">${RES.map((r) => `<option value="${r}"${r === svRes() ? ' selected' : ''}>${r === 60 ? '1 hour' : r + ' min'}</option>`).join('')}</select></label>
      <button class="btn small szoom" data-sx="zin" title="Zoom in: smaller grid steps (+ key, Ctrl +)">+</button>` : ''}
      <button class="btn small" data-sx="new" title="Add a time (or double-click the calendar)">＋ New</button>
      <label class="check"><input type="checkbox" data-sh="on"${S.fire.schedule.on ? ' checked' : ''}> Schedule running</label>
      ${E.autoState && E.autoState.supported ? `<label class="check" title="${esc(autoTip())}"><input type="checkbox" data-sh="auto"${E.autoState.on ? ' checked' : ''}> Start with Windows</label>` : ''}`;
  }
  function renderSchedInfo() {
    const info = $('#schedPanel [data-role=info]'); if (!info) return;
    const help = `A Day view of everything scheduled. Each time presses a Surface button or macro, plays a cue from TC Cue / TC Timeline, or runs its own commands. ● = one time, ↻ = repeats (every day, weekdays, weekends or chosen days, from a start date, forever or until an end date). Double-click the calendar to add a time, drag a block to move it, click it to edit. ▶ Fire now tests it straight away. It works in every view (TC Cue too), with the Surface popped out or the window minimised, as long as Show Captain is open. Times follow this PC's clock${E.ntpOffsetMs ? ' corrected by the atomic clock' : ''}. Turn Windows sleep off on a show PC.`;
    const open = !!$('.sinfo-pop:not(.hidden)', info);
    info.innerHTML = `<button class="sinfo" data-sx="info" title="${esc(help)}" aria-label="About the schedule" aria-expanded="${open}">i</button><div class="sinfo-pop${open ? '' : ' hidden'}">${esc(help)}</div>`;
  }
  function renderSchedSide() {
    const side = $('#schedSide'); if (!side) return;
    const e = S.fire.schedule.items.find((x) => x.id === SV.sel);
    const logHtml = `<div class="slogwrap"><h3>What ran</h3><div id="schedLog" class="slogs"></div></div>`;
    const many = selEntries();
    if (many.length > 1) { renderSchedSideMulti(side, many, logHtml); return; }
    if (!e && svSpan() !== 'day') {
      const day = svDay(), mine = occIn(day, dayEnd(day));
      side.innerHTML = `<h3>${esc(new Date(day).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>
        ${mine.length ? mine.map((o) => `<button class="snext-i" data-sx="pickocc" data-id="${esc(o.e.id)}" data-day="${day}"><span>${o.once ? '●' : '↻'} ${esc(o.e.time.slice(0, 5))}</span><b>${esc(schedName(o.e))}</b></button>`).join('') : '<p class="muted small">Nothing on this day.</p>'}
        <div class="sbtns"><button class="btn small" data-sx="openday" data-day="${day}">Open in Day view</button><button class="btn small" data-sx="newday" data-day="${day}">＋ New on this day</button></div>
        <p class="hint">Click a day to list its times here, click a time to edit it, double-click a day to add a time on it.</p>${logHtml}`;
      renderSchedLog(); return;
    }
    if (!e) {
      const nx = SCSched.upcoming(S.fire.schedule, schedNow(), 6);
      side.innerHTML = `<h3>Coming up</h3>${!S.fire.schedule.on ? '<p class="muted small">Schedule paused: nothing runs until you tick “Schedule running”.</p>' : ''}
        ${nx.length ? nx.map((x) => `<button class="snext-i" data-sx="pick" data-id="${esc(x.e.id)}"><span>${esc(fmtWhen(x.t))}</span><b>${esc(schedName(x.e))}</b></button>`).join('') : '<p class="muted small">Nothing due.</p>'}
        <p class="hint">Double-click the calendar to add a time, or press ＋ New. Click a block to edit it.</p>${logHtml}`;
      renderSchedLog(); return;
    }
    const T = schedTargets(), order = [1, 2, 3, 4, 5, 6, 0], rep = SCSched.repeatOf(e);
    const what = e.kind === 'cmds' ? 'cmds' : schedCue(e.target) || (e.target || '').startsWith('cue:') ? 'cue' : 'press';
    const btnOpts = `<option value="">— choose a button —</option>` + T.map((i) => `<option value="${esc(i.id)}"${i.id === e.target ? ' selected' : ''}>${esc(i.label || '(no name)')}${i.kind === 'macro' ? ' (macro)' : ''} · ${esc(pageName(i.page))}</option>`).join('') + (what === 'press' && e.target && !fireItem(e.target) ? '<option value="" selected>(deleted button)</option>' : '');
    const cueOpts = `<option value="">— choose a cue —</option>` + S.cues.map((c, k) => `<option value="cue:${esc(c.id)}"${'cue:' + c.id === e.target ? ' selected' : ''}>GO cue ${k + 1} · ${esc(c.name || 'cue')}</option>`).join('') + (what === 'cue' && e.target !== 'cue:' && !schedCue(e.target) ? '<option value="" selected>(deleted cue)</option>' : '');
    const nd = e.on && S.fire.schedule.on ? SCSched.nextDue(e, schedNow()) : null;
    side.innerHTML = `
      <div class="sside-hd"><span class="sico big ${schedWhat(e).cls}">${rep === 'once' ? '●' : '↻'}</span><input type="text" data-se="name" value="${esc(e.name)}" placeholder="${esc(schedWhat(e).text)}" spellcheck="false"><button class="ibtn" data-sx="desel" title="Close">✕</button></div>
      <label class="check"><input type="checkbox" data-se="on"${e.on ? ' checked' : ''}> On</label>
      <div class="sgrid2"><label>Time<input type="time" step="1" data-se="time" value="${esc(e.time)}"></label>
        <label title="If the PC was asleep or Show Captain was closed at that time, still run it when it comes back within this many minutes (0 = only on time)">Late (min)<input type="number" min="0" max="720" data-se="late" value="${e.late}"></label></div>
      <label>What it does<select data-se="what"><option value="press"${what === 'press' ? ' selected' : ''}>Press a Surface button or macro</option><option value="cue"${what === 'cue' ? ' selected' : ''}>Play a cue (TC Cue / TC Timeline)</option><option value="cmds"${what === 'cmds' ? ' selected' : ''}>Run its own commands</option></select></label>
      ${what === 'press' ? `<label>Button<select data-se="target">${btnOpts}</select></label>` : what === 'cue' ? `<label>Cue<select data-se="target">${cueOpts}</select></label>`
        : `<div class="scmds">${stepsSectionHtml(e.actions, 'No commands yet. Add WATCHOUT / Resolume / Hive / PJLink / OSC / TCP / UDP / HTTP steps and waits below, or insert a preset.', { fire: true })}</div>`}
      <label>Repeat<select data-se="repeat">${Object.entries({ once: 'One time', daily: 'Every day', weekdays: 'Weekdays (Mon–Fri)', weekends: 'Weekends (Sat, Sun)', days: 'Weekly on chosen days' }).map(([k, v]) => `<option value="${k}"${rep === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      ${rep === 'once' ? `<label>Date<input type="date" data-se="date" value="${esc(e.date)}"></label>` : `
      <div class="sdays">${order.map((d) => `<button class="sday${e.days.includes(d) ? ' on' : ''}" data-sday="${d}">${SCSched.DAY_SHORT[d].slice(0, 2)}</button>`).join('')}</div>
      <div class="sgrid2"><label title="First day it runs (empty = from now on)">Starts<input type="date" data-se="from" value="${esc(e.from)}"></label>
        <label>Ends<select data-se="ends"><option value="never"${e.until ? '' : ' selected'}>Never</option><option value="on"${e.until ? ' selected' : ''}>On a date</option></select></label></div>
      ${e.until ? `<label>Last day<input type="date" data-se="until" value="${esc(e.until)}"></label>` : ''}`}
      <div class="muted small">${esc(SCSched.describe(e))}${nd ? ' · next ' + esc(fmtWhen(nd)) : e.on ? '' : ' · switched off'}</div>
      <div class="sbtns"><button class="btn small primary" data-sx="test" title="Run it now, to test it without waiting for the time">▶ Fire now</button><button class="btn small" data-sx="dup">Duplicate</button><button class="btn small" data-sx="del">✕ Delete</button></div>
      ${logHtml}`;
    renderSchedLog();
  }
  // Several times selected: only the settings they share are filled in ("different" otherwise); a change applies to all of them
  const whatOf = (x) => (x.kind === 'cmds' ? 'cmds' : schedCue(x.target) || (x.target || '').startsWith('cue:') ? 'cue' : 'press');
  function renderSchedSideMulti(side, list, logHtml) {
    const same = (fn) => { const v = JSON.stringify(fn(list[0])); return list.every((x) => JSON.stringify(fn(x)) === v) ? fn(list[0]) : undefined; };
    const on = same((x) => x.on), time = same((x) => x.time), late = same((x) => x.late), what = same(whatOf), target = same((x) => x.target);
    const rep = same((x) => SCSched.repeatOf(x)), date = same((x) => x.date), from = same((x) => x.from), until = same((x) => x.until), ends = same((x) => (x.until ? 'on' : 'never'));
    const allRep = list.every((x) => SCSched.repeatOf(x) !== 'once'), order = [1, 2, 3, 4, 5, 6, 0];
    const diff = '<small class="sdiff">different</small>', dOpt = (v) => (v === undefined ? '<option value="" selected>— different —</option>' : '');
    const T = schedTargets();
    const btnOpts = (target === undefined ? dOpt() : '<option value="">— choose a button —</option>') + T.map((i) => `<option value="${esc(i.id)}"${i.id === target ? ' selected' : ''}>${esc(i.label || '(no name)')}${i.kind === 'macro' ? ' (macro)' : ''} · ${esc(pageName(i.page))}</option>`).join('');
    const cueOpts = (target === undefined ? dOpt() : '<option value="">— choose a cue —</option>') + S.cues.map((c, k) => `<option value="cue:${esc(c.id)}"${'cue:' + c.id === target ? ' selected' : ''}>GO cue ${k + 1} · ${esc(c.name || 'cue')}</option>`).join('');
    side.innerHTML = `
      <div class="sside-hd"><span class="sico big smulti-n">${list.length}</span><b class="smulti-t">${list.length} times selected</b><button class="ibtn" data-sx="desel" title="Close">✕</button></div>
      <div class="smulti-l">${list.map((x) => `<span>${esc(x.time.replace(/:00$/, ''))} ${esc(schedName(x))}</span>`).join('')}</div>
      <p class="muted small">Only the settings they share are shown. A change here applies to all ${list.length}.</p>
      <label class="check"><input type="checkbox" data-se="on"${on ? ' checked' : ''}> On ${on === undefined ? diff : ''}</label>
      <div class="sgrid2"><label>Time ${time === undefined ? diff : ''}<input type="time" step="1" data-se="time" value="${esc(time || '')}"></label>
        <label>Late (min) ${late === undefined ? diff : ''}<input type="number" min="0" max="720" data-se="late" value="${late ?? ''}" placeholder="different"></label></div>
      <label>What it does<select data-se="what">${dOpt(what)}<option value="press"${what === 'press' ? ' selected' : ''}>Press a Surface button or macro</option><option value="cue"${what === 'cue' ? ' selected' : ''}>Play a cue (TC Cue / TC Timeline)</option><option value="cmds"${what === 'cmds' ? ' selected' : ''}>Run its own commands</option></select></label>
      ${what === 'press' ? `<label>Button<select data-se="target">${btnOpts}</select></label>` : what === 'cue' ? `<label>Cue<select data-se="target">${cueOpts}</select></label>` : what === 'cmds' ? '<p class="muted small">Own commands: select one time to edit its commands.</p>' : ''}
      <label>Repeat<select data-se="repeat">${dOpt(rep)}${Object.entries({ once: 'One time', daily: 'Every day', weekdays: 'Weekdays (Mon–Fri)', weekends: 'Weekends (Sat, Sun)', days: 'Weekly on chosen days' }).map(([k, v]) => `<option value="${k}"${rep === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      ${rep === 'once' ? `<label>Date ${date === undefined ? diff : ''}<input type="date" data-se="date" value="${esc(date || '')}"></label>` : ''}
      ${allRep ? `<div class="sdays">${order.map((d) => { const n = list.filter((x) => x.days.includes(d)).length; return `<button class="sday${n === list.length ? ' on' : n ? ' part' : ''}" data-sday="${d}">${SCSched.DAY_SHORT[d].slice(0, 2)}</button>`; }).join('')}</div>
      <div class="sgrid2"><label>Starts ${from === undefined ? diff : ''}<input type="date" data-se="from" value="${esc(from || '')}"></label>
        <label>Ends<select data-se="ends">${dOpt(ends)}<option value="never"${ends === 'never' ? ' selected' : ''}>Never</option><option value="on"${ends === 'on' ? ' selected' : ''}>On a date</option></select></label></div>
      ${ends !== 'never' ? `<label>Last day ${until === undefined ? diff : ''}<input type="date" data-se="until" value="${esc(until || '')}"></label>` : ''}` : ''}
      <div class="sbtns"><button class="btn small primary" data-sx="test" title="Run them all now, to test">▶ Fire now</button><button class="btn small" data-sx="dup">Duplicate</button><button class="btn small" data-sx="del">✕ Delete</button></div>
      ${logHtml}`;
    const cb = $('[data-se=on]', side); if (cb && on === undefined) cb.indeterminate = true;
    renderSchedLog();
  }
  // Delete the given times. A repeating one asks first: leave out only the day shown, or delete the whole entry. Ctrl+Z undoes it.
  async function schedDelete(list) {
    list = (list || []).filter(Boolean);
    if (!list.length) return;
    const d0 = new Date(svDay()), day = ymd(d0), dayTxt = d0.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    const reps = list.filter((x) => SCSched.repeatOf(x) !== 'once');
    let mode = 'all';
    if (reps.length) {
      const txt = list.length === 1 ? `“${schedName(list[0])}” is a repeating time (${SCSched.describe(list[0])}), so it has more events on other days.`
        : reps.length === list.length ? `All ${list.length} selected times repeat, so they have more events on other days.`
        : `${reps.length} of the ${list.length} selected times ${reps.length === 1 ? 'repeats, so it has' : 'repeat, so they have'} more events on other days.`;
      mode = await askChoice('Delete', `${txt} Delete only the one on ${dayTxt}, or the whole entry with all its days?`,
        [{ label: `Only ${dayTxt}`, value: 'day', primary: true }, { label: 'Delete the whole entry', value: 'all' }, { label: 'Cancel', value: 'cancel' }]);
      if (mode !== 'day' && mode !== 'all') return;
    }
    undoLabel('Delete schedule time');
    const ids = new Set(list.map((x) => x.id));
    if (mode === 'day') {
      S.fire.schedule.items = S.fire.schedule.items.filter((x) => !ids.has(x.id) || SCSched.repeatOf(x) !== 'once');
      for (const x of reps) x.skip = [...new Set([...(x.skip || []), day])].sort();
    } else S.fire.schedule.items = S.fire.schedule.items.filter((x) => !ids.has(x.id));
    selectOne(null);
    scheduleSave(); renderSchedBtn(); renderDayGrid(); renderSchedSide();
    setStatus(`${mode === 'day' ? `Left out ${dayTxt} for` : 'Deleted'} ${list.length === 1 ? '“' + schedName(list[0]) + '”' : list.length + ' times'} · Ctrl+Z to undo`);
  }
  function schedUndo() { return doUndo(false); }   // Schedule uses the shared undo
  // click on a block / row name: plain = only that, Ctrl = add or remove, Shift = everything between it and the last one picked (in time order)
  function schedClickSel(ids, ev) {
    if (!ids.length) return;
    const now = selIds();
    if (ev && (ev.ctrlKey || ev.metaKey)) {
      const allIn = ids.every((id) => now.includes(id));
      const next = allIn ? now.filter((id) => !ids.includes(id)) : [...new Set([...now, ...ids])];
      SV.sels = next; SV.sel = allIn ? next[next.length - 1] || null : ids[ids.length - 1];
      if (SV.sels.length <= 1) selectOne(SV.sel);
    } else if (ev && ev.shiftKey && SV.sel) {
      const order = [...new Set(svOccurrences().map((o) => o.e.id))], a = order.indexOf(SV.sel), b = Math.max(...ids.map((id) => order.indexOf(id)));
      const range = a < 0 || b < 0 ? ids : order.slice(Math.min(a, b), Math.max(a, b) + 1);
      SV.sels = [...new Set([...now, ...range, ...ids])];
    } else if (ids.length > 1) { SV.sels = ids.slice(); SV.sel = ids[ids.length - 1]; }
    else selectOne(ids[0]);
    renderDayGrid(); renderSchedSide();
  }
  // ---- copy / cut / paste / duplicate (Ctrl+C / X / V / D and the right-click menu). Goes through the system clipboard as text,
  // so times can be pasted on another day or into another project; an in-app copy is kept too in case the clipboard can't be read.
  const SCLIP = 'showcaptain-schedule';
  const copyName = (n) => (/ copy( \d+)?$/.test(n) ? n : (n || 'New') + ' copy');
  function schedCopy(list, cut) {
    list = (list || []).filter(Boolean); if (!list.length) return false;
    const data = { sc: SCLIP, v: 1, items: JSON.parse(JSON.stringify(list)) };
    E.schedClip = data;
    try { const t = JSON.stringify(data); const r = window.native && window.native.clipWrite ? window.native.clipWrite(t) : navigator.clipboard.writeText(t); if (r && r.catch) r.catch(() => {}); } catch (_) { /* in-app copy still works */ }
    if (cut) {
      undoLabel('Cut schedule time');
      const ids = new Set(list.map((x) => x.id));
      S.fire.schedule.items = S.fire.schedule.items.filter((x) => !ids.has(x.id));
      selectOne(null); scheduleSave(); renderSchedBtn(); renderDayGrid(); renderSchedSide();
    }
    setStatus(`${cut ? 'Cut' : 'Copied'} ${list.length === 1 ? '“' + schedName(list[0]) + '”' : list.length + ' times'}${cut ? ' · Ctrl+V to paste, Ctrl+Z to undo' : ' · Ctrl+V to paste'}`);
    return true;
  }
  async function schedClipData() {
    try {
      const t = window.native && window.native.clipRead ? await window.native.clipRead() : '';
      if (t && t.includes(SCLIP)) { const d = JSON.parse(t); if (d && d.sc === SCLIP && Array.isArray(d.items)) return d; }
    } catch (_) { /* fall back to the in-app copy */ }
    return E.schedClip || null;
  }
  // put copies on the day shown: the earliest at atMin (or the time it had, when atMin is null), the others keeping their distance from it
  function schedPlace(src, atMin, rename) {
    const d0 = svDay(), day = ymd(new Date(d0));
    const mins = src.map((x) => { const t = SCSched.parseTime(x.time) || { h: 9, mi: 0, s: 0 }; return t.h * 60 + t.mi; });
    const first = Math.min(...mins), shift = atMin == null ? 0 : Math.round(atMin) - first;
    undoLabel('Paste schedule time');
    const ids = src.map((x, i) => {
      const m = Math.min(1439, Math.max(0, mins[i] + shift));
      const c = SCSched.cleanEntry(Object.assign(JSON.parse(JSON.stringify(x)), { id: '', name: rename ? copyName(x.name) : x.name, time: `${p2(Math.floor(m / 60))}:${p2(m % 60)}:${atMin == null ? (x.time || '').slice(6, 8) || '00' : '00'}` }));
      if (!c) return null;
      if (c.date) c.date = day;                       // a one-time time lands on the day shown; repeating ones keep their days
      c.actions = (Array.isArray(x.actions) ? x.actions : []).map((a) => cleanStep(a)).filter(Boolean);
      S.fire.schedule.items.push(c);
      return c.id;
    }).filter(Boolean);
    if (!ids.length) return [];
    if (ids.length > 1) { SV.sels = ids; SV.sel = ids[ids.length - 1]; } else selectOne(ids[0]);
    SV.focus = true; scheduleSave(); renderSchedBtn(); renderDayGrid(); renderSchedSide();
    return ids;
  }
  async function schedPaste(atMin) {
    const d = await schedClipData();
    if (!d || !d.items.length) { setStatus('Nothing to paste: copy a time first (Ctrl+C)', 'warn'); return []; }
    if (atMin == null) {                             // the empty spot clicked last on this day, else the next grid step after now (today), else the times they had
      const now = schedNow(), d0 = svDay();
      const clicked = E.schedClickMin != null && E.schedClickAt && Date.now() - E.schedClickAt < 600000 && E.schedClickDay === d0;
      atMin = clicked ? E.schedClickMin : now >= d0 && now < dayEnd(d0) ? Math.ceil((minOfDay(now) + 1) / svRes()) * svRes() : null;
    }
    const ids = schedPlace(d.items.slice(0, 200), atMin, true);
    if (ids.length) setStatus(`Pasted ${ids.length === 1 ? 'one time' : ids.length + ' times'} · Ctrl+Z to undo`);
    return ids;
  }
  function schedDuplicate(list) {
    list = (list || []).filter(Boolean); if (!list.length) return [];
    const ids = schedPlace(list, null, true);
    setStatus(`Duplicated ${ids.length === 1 ? 'one time' : ids.length + ' times'} · Ctrl+Z to undo`);
    return ids;
  }
  // right-click menu on the calendar
  function schedMenu(ev, atMin) {
    closeSchedMenu();
    const has = selIds().length > 0, canPaste = true;   // the system clipboard may hold times from another window
    const m = document.createElement('div');
    m.className = 'sctx'; m.setAttribute('role', 'menu');
    const it = (act, label, keys, on) => `<button role="menuitem" data-ctx="${act}"${on ? '' : ' disabled'}><span>${label}</span><kbd>${keys}</kbd></button>`;
    m.innerHTML = it('copy', 'Copy', 'Ctrl+C', has) + it('cut', 'Cut', 'Ctrl+X', has) + it('paste', atMin != null ? `Paste at ${p2(Math.floor(atMin / 60))}:${p2(atMin % 60)}` : 'Paste', 'Ctrl+V', canPaste)
      + it('dup', 'Duplicate', 'Ctrl+D', has) + '<hr>' + it('new', atMin != null ? `New time at ${p2(Math.floor(atMin / 60))}:${p2(atMin % 60)}` : 'New time', 'double-click', true) + it('del', 'Delete', 'Del', has);
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(ev.clientX, innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(ev.clientY, innerHeight - r.height - 6) + 'px';
    m.addEventListener('click', (e2) => {
      const b = e2.target.closest('[data-ctx]'); if (!b || b.disabled) return;
      closeSchedMenu();
      const a = b.dataset.ctx;
      if (a === 'copy') schedCopy(selEntries());
      else if (a === 'cut') schedCopy(selEntries(), true);
      else if (a === 'paste') { if (atMin != null) { E.schedClickMin = atMin; E.schedClickAt = Date.now(); E.schedClickDay = svDay(); } schedPaste(atMin); }
      else if (a === 'dup') schedDuplicate(selEntries());
      else if (a === 'new') schedNew(atMin);
      else if (a === 'del') schedDelete(selEntries());
    });
    setTimeout(() => { const first = $('button:not([disabled])', m); if (first) first.focus(); }, 0);
  }
  function closeSchedMenu() { $$('.sctx').forEach((x) => x.remove()); }
  function renderSchedule() {
    if (!$('#schedBody')) return;
    if (!$('#schedCal')) $('#schedBody').innerHTML = '<div class="sview"><div id="schedCal" class="scal"></div><aside id="schedSide" class="sside"></aside></div>';
    renderSchedHead(); renderSchedInfo(); renderDayGrid(); renderSchedSide();
  }
  // The Schedule is a view of its own (like Surface / TC Timeline), in this window: the view switch and the Surface's ⏰ button open it
  function schedPageEl() {
    let el = $('#schedPanel');
    if (el) return el;
    el = document.createElement('main');
    el.id = 'schedPanel'; el.className = 'schedpage schedwin hidden';
    el.innerHTML = `<div class="schedframe"><div class="devwin-head"><h2>Schedule</h2><span class="sinfo-wrap" data-role="info"></span><span class="spacer"></span><span class="modhead" data-role="head"></span></div><div class="devwin-body" id="schedBody"></div></div>`;
    const foot = $('footer.statusbar');
    if (foot) foot.before(el); else document.body.appendChild(el);
    return el;
  }
  const markSchedTab = (on) => { const b = $('#viewSw [data-v="schedule"]'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
  function closeSchedule() { if (E.schedView) setPage(S.ui.page); }
  function openSchedule() {
    const el = schedPageEl();
    closeDevices();
    E.devMap = false; { const dp = $('#devMapPage'); if (dp) dp.classList.add('hidden'); }
    E.schedView = true;
    $('#pageMain').classList.add('hidden'); $('#pageFire').classList.add('hidden'); el.classList.toggle('hidden', false);
    document.body.dataset.page = 'sched'; applyTcVis();
    $$('#viewSw [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === 'schedule'));
    markSchedTab(true);
    autoRefresh();
    renderSchedule(); scrollToNow();
    requestAnimationFrame(() => W11.refresh());
  }
  // zoom: change the grid step (5 / 15 / 30 / 60 min), keeping the time in the middle of the view where it is
  function schedZoom(dir) {
    const i = RES.indexOf(svRes()), j = Math.max(0, Math.min(RES.length - 1, i + (dir > 0 ? -1 : 1)));
    if (j === i) return;
    const cal = $('#schedCal'), col = svLayout() === 'col', sc = col ? cal : $('.srow-scroll', cal);
    const span = col ? cal.clientHeight : sc ? sc.clientWidth : 0;
    const mid = sc ? ((col ? sc.scrollTop : sc.scrollLeft) + span / 2) / svPxMin() : null;
    S.ui.schedRes = RES[j]; saveUiSoon();
    renderSchedHead(); renderDayGrid();
    const sc2 = col ? cal : $('.srow-scroll', cal);
    if (sc2 && mid != null) { const v = Math.max(0, mid * svPxMin() - span / 2); if (col) sc2.scrollTop = v; else sc2.scrollLeft = v; }
    setStatus(`Schedule grid: every ${RES[j] === 60 ? 'hour' : RES[j] + ' min'}`);
  }
  // Start with Windows: a schedule only runs while Show Captain is open, so the first time the Schedule is used we offer to start the app
  // with Windows (once per run; "Don't ask again" is remembered). The same choice stays in the Schedule header as a tick box.
  const autoTip = () => `Opens Show Captain when this PC starts (Windows login), so the schedule runs after a restart or power cut. Uses: ${E.autoState && E.autoState.path || ''}${E.autoState && E.autoState.portable ? ' (if you move this .exe, start it once from its new place: it then updates itself)' : ''}`;
  async function autoRefresh() {
    const n = window.native;
    if (ENGINE || !n || !n.autoStartState) return null;
    try { E.autoState = await n.autoStartState(); } catch (_) { E.autoState = null; }
    if (E.schedView) renderSchedHead();
    return E.autoState;
  }
  function askAutoStart(st) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-back';
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="asT"><h3 id="asT">Start Show Captain with Windows?</h3>
        <p>The schedule only runs while Show Captain is open. If this PC restarts (for example after a power cut), the schedule would stay silent until someone opens the app. Start Show Captain automatically when Windows starts?</p>
        <p class="small">It starts from: <b>${esc(st.path)}</b>. Keep the .exe in a fixed folder. If you move it, start it once from the new place and it updates itself. You can change this any time with “Start with Windows” in the Schedule.</p>
        <div class="modal-actions"><button class="btn small" data-v="never">Don’t ask again</button><button class="btn small" data-v="later">Not now</button><button class="btn small primary" data-v="yes">Start with Windows</button></div></div>`;
      const done = (v) => { wrap.remove(); resolve(v); };
      wrap.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) done(b.dataset.v); });
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done('later'); } });
      document.body.appendChild(wrap);
      $('button[data-v="yes"]', wrap).focus();
    });
  }
  async function offerAutoStart() {
    if (E.autoOffered) return;
    const st = await autoRefresh();
    if (!st || !st.supported || st.on || st.asked) return;
    E.autoOffered = true;
    const v = await askAutoStart(st);
    const n = window.native;
    if (v === 'yes') { E.autoState = await n.autoStartSet(true).catch(() => st); setStatus(E.autoState.on ? 'Show Captain will start with Windows' : 'Could not set Start with Windows', E.autoState.on ? undefined : 'warn'); }
    else if (v === 'never') E.autoState = await n.autoStartNever().catch(() => st);
    if (E.schedView) renderSchedHead();
  }
  function schedNew(min, onDay) {                    // a new line on the day shown (or onDay), at min (minutes) or the next whole grid step
    if (onDay != null) SV.day = onDay;
    const res = svRes(), d0 = svDay(), now = schedNow();
    if (min == null) min = now >= d0 && now < dayEnd(d0) ? Math.ceil((minOfDay(now) + 1) / res) * res : 9 * 60;
    min = Math.min(1439, Math.max(0, Math.round(min)));
    const dd = new Date(d0);           // starts as "New" with nothing chosen: pick a button, a cue or its own commands on the right
    const e = SCSched.newEntry({ name: 'New', time: `${p2(Math.floor(min / 60))}:${p2(min % 60)}:00`, date: ymd(dd), target: '', kind: 'press' });
    const first = !S.fire.schedule.items.length;
    S.fire.schedule.items.push(e);
    SV.sel = e.id; scheduleSave(); renderSchedBtn(); renderSchedule();
    if (first) offerAutoStart();
    return e;
  }
  function initSchedule() {
    S.fire.schedule = SCSched.clean(S.fire.schedule);
    const sp = schedPageEl();
    try { if (!ENGINE && localStorage.getItem('sc-open-sched') === '1') { localStorage.removeItem('sc-open-sched'); setTimeout(openSchedule, 300); } } catch (_) { /* ok */ }   // asked for from the Schedule tab in TC Cue
    const cur = () => S.fire.schedule.items.find((x) => x.id === SV.sel) || null;
    const changed = (side) => { scheduleSave(); renderSchedBtn(); renderDayGrid(); if (side) renderSchedSide(); };
    attachStepsEditor(sp, {                          // the "own commands" of the selected line (same editor as Surface buttons)
      steps: () => { const e = cur(); return e && e.kind === 'cmds' ? e.actions : null; },
      rerender: () => renderSchedSide(), touch: () => { scheduleSave(); renderDayGrid(); },
      owner: () => { const e = cur(); return e ? schedName(e) : 'Schedule'; }
    });
    sp.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.closest('.step')) return;                // a command's own fields: the steps editor handles them
      if (t.dataset.sh === 'on') { schedSetOn(t.checked); renderSchedSide(); if (t.checked) offerAutoStart(); return; }
      if (t.dataset.sh === 'auto') { window.native.autoStartSet(t.checked).then((st) => { E.autoState = st; setStatus(st.on ? 'Show Captain will start with Windows' : 'Show Captain will not start with Windows'); renderSchedHead(); }).catch(() => renderSchedHead()); return; }
      if (t.dataset.sx === 'res') { S.ui.schedRes = Number(t.value); saveUiSoon(); renderDayGrid(); scrollToNow(); return; }
      if (t.dataset.sx === 'day') { if (SCSched.parseDate(t.value)) { const p = SCSched.parseDate(t.value); SV.day = new Date(p.y, p.mo, p.da).getTime(); renderSchedHead(); renderDayGrid(); scrollToNow(); } return; }
      const f = t.dataset.se, list = selEntries(); if (!list.length || !f) return;
      if (list.length > 1 && ((t.tagName === 'SELECT' && t.value === '') || (f === 'late' && t.value === '') || (/^(time|date)$/.test(f) && !t.value))) return;   // "different" left as it is
      for (const e of list) applyField(e, f, t);
      changed(f !== 'name');
    });
    function applyField(e, f, t) {
      if (f === 'on') e.on = t.checked;
      else if (f === 'name') e.name = t.value.slice(0, 60);
      else if (f === 'target') e.target = t.value;
      else if (f === 'time') { if (SCSched.parseTime(t.value)) e.time = SCSched.cleanEntry({ time: t.value }).time; }
      else if (f === 'late') e.late = SCSched.cleanEntry({ late: t.value }).late;
      else if (f === 'date') { if (SCSched.parseDate(t.value)) e.date = t.value; }
      else if (f === 'from' || f === 'until') e[f] = SCSched.parseDate(t.value) ? t.value : '';
      else if (f === 'ends') { if (t.value === 'never') e.until = ''; else { const d = new Date(svDay()); e.until = ymd(new Date(d.getFullYear(), d.getMonth() + 1, d.getDate())); } }
      else if (f === 'what') {
        if (t.value === 'cmds') e.kind = 'cmds';
        else { e.kind = 'press'; e.target = t.value === 'cue' ? 'cue:' : ''; }      // nothing picked yet
      } else if (f === 'repeat') {
        if (t.value === 'once') e.date = e.date || ymd(new Date(svDay()));
        else { e.date = ''; if (SCSched.REPEAT_DAYS[t.value]) e.days = SCSched.REPEAT_DAYS[t.value].slice(); else if (!e.days.length) e.days = [new Date(svDay()).getDay()]; }
      }
    }
    sp.addEventListener('click', (ev) => {
      if (ev.target.closest('.step, .addrow, .ppick')) return;     // steps editor
      const cell = ev.target.closest('#schedCal .smo-c[data-day]');
      if (cell && !ev.target.closest('.sblk, button')) { SV.day = Number(cell.dataset.day); if (!(ev.ctrlKey || ev.shiftKey)) selectOne(null); renderSchedHead(); renderDayGrid(); renderSchedSide(); return; }
      const rn = ev.target.closest('#schedCal .srow-n[data-key]');
      if (rn && !ev.target.closest('.srow-del')) { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); SV.focus = true; schedClickSel((E.schedRowIds && E.schedRowIds.get(rn.dataset.key)) || [], ev); return; }
      const t = ev.target.closest('button'); if (!t) return;
      const e = cur(), a = t.dataset.sx, list = selEntries();
      if (t.dataset.sday != null && list.length) {
        const d = Number(t.dataset.sday), all = list.every((x) => x.days.includes(d));
        for (const x of list) if (SCSched.repeatOf(x) !== 'once' || list.length === 1) x.days = all ? x.days.filter((y) => y !== d) : [...new Set([...x.days, d])].sort();
        changed(true); return;
      }
      if (a === 'rowdel') { const ids = (E.schedRowIds && E.schedRowIds.get(t.dataset.key)) || []; schedDelete(ids.map((id) => S.fire.schedule.items.find((x) => x.id === id))); return; }
      if (a === 'info') { const pop = t.nextElementSibling; if (pop) { pop.classList.toggle('hidden'); t.setAttribute('aria-expanded', String(!pop.classList.contains('hidden'))); } }
      else if (a === 'prev' || a === 'next') {
        const d = new Date(svDay()), k = a === 'next' ? 1 : -1, sp = svSpan();
        SV.day = sp === 'week' ? dayAdd(svDay(), 7 * k) : sp === 'month' ? new Date(d.getFullYear(), d.getMonth() + k, 1).getTime() : sp === 'year' ? new Date(d.getFullYear() + k, d.getMonth(), 1).getTime() : dayAdd(svDay(), k);
        renderSchedHead(); renderDayGrid(); scrollToNow(); if (sp !== 'day') renderSchedSide();
      }
      else if (a === 'span') { S.ui.schedSpan = t.dataset.v; saveUiSoon(); renderSchedule(); scrollToNow(); setStatus(`Schedule: ${t.dataset.v} view`); }
      else if (a === 'openday') { SV.day = Number(t.dataset.day); S.ui.schedSpan = 'day'; saveUiSoon(); renderSchedule(); scrollToNow(); }
      else if (a === 'openmonth') { SV.day = Number(t.dataset.day); S.ui.schedSpan = 'month'; saveUiSoon(); renderSchedule(); }
      else if (a === 'pickday') { SV.day = Number(t.dataset.day); selectOne(null); renderSchedHead(); renderDayGrid(); renderSchedSide(); }
      else if (a === 'newday') schedNew(null, Number(t.dataset.day));
      else if (a === 'pickocc') { SV.day = Number(t.dataset.day); selectOne(t.dataset.id); renderSchedHead(); renderDayGrid(); renderSchedSide(); }
      else if (a === 'today') { SV.day = null; renderSchedHead(); renderDayGrid(); scrollToNow(); if (svSpan() !== 'day') renderSchedSide(); }
      else if (a === 'col' || a === 'row') { S.ui.schedLayout = a; saveUiSoon(); renderSchedHead(); renderDayGrid(); scrollToNow(); }
      else if (a === 'new') schedNew();
      else if (a === 'zin' || a === 'zout') schedZoom(a === 'zin' ? 1 : -1);
      else if (a === 'pick') { SV.sel = t.dataset.id; const x = cur(); if (x && x.date) { const p = SCSched.parseDate(x.date); SV.day = new Date(p.y, p.mo, p.da).getTime(); } else if (x) { const nd = SCSched.nextDue(x, schedNow()); if (nd) { const d = new Date(nd); d.setHours(0, 0, 0, 0); SV.day = d.getTime(); } } SV.focus = true; renderSchedule(); }
      else if (a === 'desel') { selectOne(null); renderDayGrid(); renderSchedSide(); }
      else if (a === 'test' && list.length) list.forEach((x) => schedFire(x));
      else if (a === 'dup' && list.length) schedDuplicate(list);
      else if (a === 'del' && list.length) schedDelete(list);
    });
    // calendar: click a block = edit it; drag it = move its time (snaps to the grid step); double-click empty space = new time there
    const posMin = (ev) => {
      const col = svLayout() === 'col', host = col ? $('#schedCal .scald') : $('#schedCal .srow-in');
      if (!host) return null;
      const r = host.getBoundingClientRect();
      return ((col ? ev.clientY - r.top : ev.clientX - r.left)) / svPxMin();
    };
    // + / − (numpad too, with or without Ctrl) zoom the grid while the Schedule is open; Ctrl + mouse wheel too
    document.addEventListener('keydown', (ev) => {
      if (!schedOpen() || ev.altKey || ev.metaKey || $('.modal-back')) return;
      const tg0 = ev.target, typing0 = tg0 && (tg0.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(tg0.tagName) && !/^(checkbox|radio|button)$/.test(tg0.type || '')));
      if (/^Arrow(Up|Down|Left|Right)$/.test(ev.key) && SV.sel) {     // arrows move the selected time(s) by one grid step
        const tg = ev.target;
        if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
        const list = selEntries(); if (!list.length) return;
        ev.preventDefault(); ev.stopPropagation();
        const res = svRes(), back = ev.key === 'ArrowUp' || ev.key === 'ArrowLeft';
        let any = false;
        for (const e of list) {
          const t = SCSched.parseTime(e.time), m = t.h * 60 + t.mi;
          const m1 = Math.min(1440 - res, Math.max(0, back ? Math.ceil(m / res) * res - res : Math.floor(m / res) * res + res));
          if (m1 === m && !t.s) continue;
          e.time = `${p2(Math.floor(m1 / 60))}:${p2(m1 % 60)}:00`; any = true;
        }
        if (!any) return;
        SV.focus = true; changed(true);
        setStatus(list.length > 1 ? `${list.length} times moved ${back ? 'earlier' : 'later'}` : `“${schedName(list[0])}” at ${list[0].time.slice(0, 5)}`);
        return;
      }
      if (!typing0 && (ev.key === 'Delete' || ev.key === 'Backspace') && selIds().length) { ev.preventDefault(); ev.stopPropagation(); schedDelete(selEntries()); return; }
      if (!typing0 && ev.ctrlKey && !ev.shiftKey && /^[cxvd]$/i.test(ev.key)) {
        const k = ev.key.toLowerCase();
        if (k !== 'v' && !selIds().length) return;
        ev.preventDefault(); ev.stopPropagation(); closeSchedMenu();
        if (k === 'c') schedCopy(selEntries()); else if (k === 'x') schedCopy(selEntries(), true); else if (k === 'd') schedDuplicate(selEntries()); else schedPaste();
        return;
      }
      if (ev.key === 'Escape' && $('.sctx')) { ev.preventDefault(); ev.stopPropagation(); closeSchedMenu(); return; }
      if (!typing0 && ev.ctrlKey && ev.key.toLowerCase() === 'a') { ev.preventDefault(); ev.stopPropagation(); const ids = [...new Set(svOccurrences().map((o) => o.e.id))]; if (ids.length) { SV.sels = ids; SV.sel = ids[ids.length - 1]; if (ids.length === 1) selectOne(ids[0]); renderDayGrid(); renderSchedSide(); } return; }
      if (!typing0 && ev.key === 'Escape' && selIds().length) { ev.preventDefault(); ev.stopPropagation(); selectOne(null); renderDayGrid(); renderSchedSide(); return; }
      if (ev.code === 'NumpadMultiply' || (ev.ctrlKey && (ev.code === 'Digit8' || ev.key === '8' || ev.key === '*'))) {   // jump to now
        const tg = ev.target;
        if (tg && (tg.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) && !/^(checkbox|radio|button)$/.test(tg.type || '')))) return;
        ev.preventDefault(); ev.stopPropagation();
        schedGoNow(); return;
      }
      const zin = ev.key === '+' || ev.key === '=' || ev.code === 'NumpadAdd', zout = ev.key === '-' || ev.key === '_' || ev.code === 'NumpadSubtract';
      if (!zin && !zout) return;
      if (svSpan() === 'month' || svSpan() === 'year') return;
      const tg = ev.target, typing = tg && (tg.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) && !/^(checkbox|radio|button)$/.test(tg.type || '')));
      if (typing && !ev.ctrlKey) return;              // typing a minus sign in a field stays a minus sign
      ev.preventDefault(); ev.stopPropagation();       // no page zoom
      schedZoom(zin ? 1 : -1);
    }, true);
    sp.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey || !ev.target.closest('#schedCal') || svSpan() === 'month' || svSpan() === 'year') return;
      ev.preventDefault();
      const now = Date.now(); if (E.schedWheelAt && now - E.schedWheelAt < 180) return; E.schedWheelAt = now;
      schedZoom(ev.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    sp.addEventListener('mousedown', (ev) => {                 // a click on empty calendar space marks where Paste goes
      if (ev.button !== 0 && ev.button !== 2) return;
      if (!ev.target.closest('#schedCal') || ev.target.closest('.sblk, .srow-names')) return;
      if (svSpan() === 'month' || svSpan() === 'year') return;
      const wc = ev.target.closest('.swk-col[data-day]');
      if (wc && Number(wc.dataset.day) !== svDay()) { SV.day = Number(wc.dataset.day); $$('#schedCal .swk-col.cur, #schedCal .swk-d.cur').forEach((x) => x.classList.remove('cur')); wc.classList.add('cur'); const hd = $(`#schedCal .swk-d[data-day="${wc.dataset.day}"]`); if (hd) hd.classList.add('cur'); if (!selIds().length) renderSchedSide(); }
      const m = posMin(ev); if (m == null || m < 0 || m >= 1440) return;
      E.schedClickMin = Math.floor(m / svRes()) * svRes(); E.schedClickAt = Date.now(); E.schedClickDay = svDay();
    });
    sp.addEventListener('contextmenu', (ev) => {
      if (!ev.target.closest('#schedCal')) return;
      ev.preventDefault();
      const b = ev.target.closest('.sblk');
      if (b && !selIds().includes(b.dataset.id)) schedClickSel([b.dataset.id], null);   // right-click a time that isn't selected: select it
      let m = b ? null : posMin(ev);
      if (m != null) m = m >= 0 && m < 1440 ? Math.floor(m / svRes()) * svRes() : null;
      schedMenu(ev, m);
    });
    document.addEventListener('mousedown', (ev) => { if (!ev.target.closest('.sctx')) closeSchedMenu(); }, true);
    window.addEventListener('blur', closeSchedMenu);
    sp.addEventListener('dblclick', (ev) => {
      if (!ev.target.closest('#schedCal') || ev.target.closest('.sblk, .srow-names, .swk-hd, .smo-n, .smo-more')) return;
      const span = svSpan();
      if (span === 'year') return;
      if (span === 'month') { const c = ev.target.closest('.smo-c[data-day]'); if (c) schedNew(null, Number(c.dataset.day)); return; }
      const m = posMin(ev); if (m == null) return;
      if (span === 'week') { const c = ev.target.closest('.swk-col[data-day]'); if (!c) return; schedNew(Math.floor(m / svRes()) * svRes(), Number(c.dataset.day)); return; }
      schedNew(Math.floor(m / svRes()) * svRes());
    });
    sp.addEventListener('mousedown', (ev) => {
      const b = ev.target.closest('#schedCal .sblk'); if (!b || ev.button !== 0) return;
      ev.preventDefault();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // so the arrow keys move this time, not a box on the right
      const e = S.fire.schedule.items.find((x) => x.id === b.dataset.id); if (!e) return;
      const mods = { ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, shiftKey: ev.shiftKey };
      if (b.dataset.day) SV.day = Number(b.dataset.day);
      if (svSpan() === 'month') { schedClickSel([e.id], mods); renderSchedHead(); return; }
      const fromCol = b.closest('.swk-col');
      const col = svLayout() === 'col', start = col ? ev.clientY : ev.clientX, t0 = SCSched.parseTime(e.time), m0 = t0.h * 60 + t0.mi, res = svRes(), px = svPxMin();
      let moved = false, m1 = m0;
      const move = (mv) => {
        const dpx = (col ? mv.clientY : mv.clientX) - start;
        if (!moved && Math.abs(dpx) < 4 && !(fromCol && Math.abs(mv.clientX - ev.clientX) >= 8)) return;
        moved = true;
        m1 = Math.min(1440 - res, Math.max(0, Math.round((m0 + dpx / px) / res) * res));
        b.classList.add('drag');
        if (col) b.style.top = m1 * px + 'px'; else b.style.left = m1 * px + 'px';
        if (fromCol) b.style.transform = `translateX(${mv.clientX - ev.clientX}px)`;   // Week: follow the pointer to another day
        const lb = $('b', b); if (lb) lb.textContent = `${p2(Math.floor(m1 / 60))}:${p2(m1 % 60)}`;
      };
      const up = (uev) => {
        window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
        if (!moved) { schedClickSel([e.id], mods); if (fromCol) renderSchedHead(); return; }
        if (fromCol && uev) {                          // Week: dropped on another day = a one-time time moves to that day
          const over = document.elementFromPoint(uev.clientX, uev.clientY), col = over && over.closest('.swk-col[data-day]');
          if (col && col !== fromCol && e.date) { e.date = ymd(new Date(Number(col.dataset.day))); SV.day = Number(col.dataset.day); }
          else if (col && col !== fromCol && !e.date) setStatus('A repeating time keeps its weekdays: change them on the right', 'warn');
        }
        const group = selIds().includes(e.id) ? selEntries() : [e];
        if (!group.includes(e)) group.push(e);
        if (group.length === 1) selectOne(e.id); else SV.sel = e.id;
        if (m1 !== m0) {
          const dm = m1 - m0;
          for (const x of group) { const t = SCSched.parseTime(x.time), m = Math.min(1440 - res, Math.max(0, t.h * 60 + t.mi + dm)); x.time = `${p2(Math.floor(m / 60))}:${p2(m % 60)}:00`; }
          setStatus(group.length > 1 ? `${group.length} times moved` : `“${schedName(e)}” moved to ${e.time.slice(0, 5)}`); changed(true);
        } else if (fromCol) { scheduleSave(); renderSchedBtn(); renderSchedHead(); renderDayGrid(); renderSchedSide(); }
        else { renderDayGrid(); renderSchedSide(); }
      };
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    });
    renderSchedBtn();
    setInterval(schedTick, 500);
    schedTick();
  }

  // ---- views: TC Cue / TC Timeline / Surface all work on the same show (one shared session + project)
  const VIEW = new URLSearchParams(location.search).get('view') || '';
  const running = () => document.body.dataset.state !== 'stopped';
  function changeMode() { saveNow(); window.native.changeMode(); }      // start screen
  async function goView(v) {
    if (v === 'schedule') { openSchedule(); return; }
    if (v === 'devmap') { if (!ONLY) openDevMap(); return; }
    if (ONLY && v !== ONLY) return;
    if (v === 'home') return changeMode();
    if (v === 'timeline' || v === 'panel') { setPage(v === 'panel' ? 'fire' : 'main'); window.native.modeGo(v); return; }
    if (v === 'cue') {
      if (running()) {
        const c = await askChoice('Switch to TC Cue', 'Timecode is running. Opening TC Cue reloads the window and stops it.', [{ label: 'Stop and switch', value: 'go', primary: true }, { label: 'Cancel', value: 'cancel' }]);
        if (c !== 'go') return;
        stopNow();
      }
      saveNow();
      window.native.modeGo('cue');
    }
  }
  function closeMenus() {
    $$('.menu:not(.ctxmenu)').forEach((m) => m.classList.add('hidden'));
    $$('.mbtn').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  function initMenus() {
    $$('#viewSw [data-v]').forEach((b) => b.addEventListener('click', () => goView(b.dataset.v)));
    window.native.onModeView((v) => { if (v === 'schedule') openSchedule(); else setPage(v === 'panel' ? 'fire' : 'main'); });
    window.native.onModeSave(() => saveNow());
    window.native.onTray((c) => {
      if (c.devmap) goView('devmap');
      if ('remote' in c && !!c.remote !== !!S.remote.on) { S.remote.on = !!c.remote; saveUiSoon(); applyRemote(); }
    });
    const tbTc = $('#tbTc');      // small timecode readout in the toolbar (visible in Surface, where the big clock is hidden)
    new MutationObserver(() => { tbTc.textContent = $('#tcDisplay').textContent; }).observe($('#tcDisplay'), { childList: true, characterData: true, subtree: true });
    for (const b of $$('.mbtn[data-menu]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = $('#' + b.dataset.menu);
        const open = menu.classList.contains('hidden');
        closeMenus();
        if (open) { menu.classList.remove('hidden'); b.setAttribute('aria-expanded', 'true'); }
      });
    }
    $$('.menu[id$="Menu"]:not(#projMenu)').forEach((menu) => menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cmd]');
      if (!b) return;
      closeMenus();
      doCmd(b.dataset.cmd);
    }));
    document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) closeMenus(); });
  }

  // ------------------------------------------------------------------ timecode field editing (arrow keys / mouse wheel)
  const measureCtx = document.createElement('canvas').getContext('2d');
  function charWidth(el) {
    const cs = getComputedStyle(el);
    measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return measureCtx.measureText('0').width + (parseFloat(cs.letterSpacing) || 0);
  }
  function segAtPointer(el, e) {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const cw = charWidth(el);
    const textW = (el.value.length || 11) * cw;
    const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const inner = rect.width - padL - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    const start = rect.left + padL + Math.max(0, (inner - textW) / 2);
    return clamp(Math.floor(Math.floor((e.clientX - start) / cw) / 3), 0, 3);
  }
  function stepField(el, seg, delta) {
    const r = E.rate;
    const cur = TC.parseToFrames(el.value, r) ?? 0;
    el.value = TC.framesToString(TC.stepSegment(cur, seg, delta, r), r);
    el.classList.remove('bad');
    el.setSelectionRange(seg * 3, seg * 3 + 2);
    el.dispatchEvent(new Event('change', { bubbles: true }));   // lets the bound field / cue row store the new value
    el.setSelectionRange(seg * 3, seg * 3 + 2);
  }
  function initTcInputs() {
    document.addEventListener('keydown', (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || !el.classList.contains('tcin')) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      const seg = clamp(Math.floor((el.selectionStart ?? 0) / 3), 0, 3);
      stepField(el, seg, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    }, true);

    let acc = 0, accAt = 0;
    document.addEventListener('wheel', (e) => {
      const el = e.target.closest ? e.target.closest('.tcin') : null;
      if (!el || el.disabled || el.readOnly) return;
      if (!e.ctrlKey) return;                    // only Ctrl + wheel changes the value; a plain wheel just scrolls the page
      e.preventDefault();
      const now = performance.now();
      if (now - accAt > 300) acc = 0;
      accAt = now;
      let dy = e.deltaY || e.deltaX;            // Shift+wheel arrives as horizontal on Windows
      if (e.deltaMode === 1) dy *= 33;
      acc += dy;
      const steps = Math.trunc(acc / 100);       // one mouse-wheel notch = one step; touchpads accumulate
      if (!steps) return;
      acc -= steps * 100;
      if (document.activeElement !== el) el.focus();
      stepField(el, segAtPointer(el, e), -steps * (e.shiftKey ? 10 : 1));
    }, { passive: false });

    // number boxes and drop-down lists: Chromium changes a focused one with a plain wheel. Here only Ctrl + wheel does
    // (Shift = ×10 on numbers); a plain wheel just scrolls the page. Same rule as timecode fields (Surface knobs keep the plain wheel).
    document.addEventListener('wheel', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('input[type="number"], select') : null;
      if (!el || el.disabled || el.readOnly || (el.tagName === 'SELECT' && (el.multiple || el.size > 1))) return;
      if (!e.ctrlKey) { if (document.activeElement === el) el.blur(); return; }
      e.preventDefault();
      const dy = (e.deltaY || e.deltaX);
      if (!dy) return;
      if (el.tagName === 'SELECT') {
        let i = el.selectedIndex;
        do { i += dy < 0 ? -1 : 1; } while (i >= 0 && i < el.options.length && el.options[i].disabled);
        if (i < 0 || i >= el.options.length || i === el.selectedIndex) return;
        el.selectedIndex = i;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      for (let k = 0; k < (e.shiftKey ? 10 : 1); k++) { if (dy < 0) el.stepUp(); else el.stepDown(); }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, { passive: false, capture: true });
  }

  // ------------------------------------------------------------------ bindings
  function readEl(el) {
    if (el.type === 'checkbox') return el.checked;
    if (el.type === 'number' || el.type === 'range') { const n = Number(el.value); return Number.isFinite(n) ? n : 0; }
    return el.value;
  }
  function writeEl(el, v) {
    if (el.type === 'checkbox') el.checked = !!v; else if (v !== undefined) el.value = v;
  }

  function bindAll() {
    for (const el of $$('[data-bind]')) {
      const p = el.dataset.bind;
      writeEl(el, getPath(S, p));
      const evt = (el.type === 'range' || el.type === 'number' || (el.type === 'text' && !el.hasAttribute('data-tc'))) ? 'input' : 'change';
      el.addEventListener(evt, () => {
        if (el.hasAttribute('data-tc')) {
          const fr = TC.parseToFrames(el.value, E.rate);
          if (fr == null) { el.classList.add('bad'); setStatus('Not a valid timecode for ' + E.rate.label + ' (use HH:MM:SS:FF)', 'err'); return; }
          el.classList.remove('bad');
          el.value = TC.framesToString(fr, E.rate);
        }
        setPath(S, p, readEl(el));
        scheduleSave();
        onBound(p);
      });
    }
  }

  function onBound(p) {
    switch (p) {
      case 'out.ltc.on':
        if (S.out.ltc.on) { initLTC().then(() => { if (E.clock.running) ltcStart(clockPos()); }); } else ltcStop();
        break;
      case 'out.ltc.deviceId': S.out.ltc.deviceLabel = labelOf($('#ltcDevice')); applyLtcDevice(); break;
      case 'out.ltc.channel': case 'out.ltc.level': applyLtcParams(); break;
      case 'out.ltc.offsetFrames': if (E.clock.running) ltcStart(clockPos()); break;
      case 'out.chase.src': case 'out.chase.midiIn': case 'out.chase.ltcIn': chaseLabels(); chaseListen(true); break;
      case 'out.offset.sign': case 'out.offset.tc': showOffset(); if (E.clock.running) anchorOutputs(); break;
      case 'out.mtc.portId': S.out.mtc.portLabel = labelOf($('#mtcPort')); rebuildDeviceSelects(); if (E.clock.running) anchorOutputs(); break;
      case 'out.mtc.on': if (S.out.mtc.on && E.clock.running) anchorOutputs(); break;
      case 'out.artnet.local': window.native.udpReset(); break;
      case 'fileDeviceId': S.fileDeviceLabel = labelOf($('#fileDevice')); if (E.audio && E.audio.setSinkId) E.audio.setSinkId(S.fileDeviceId || '').catch(() => {}); break;
      case 'fileVolume': if (E.audio) E.audio.volume = S.fileVolume; break;
      case 'manual.start': case 'manual.fileStart': if (!E.active) showIdle(); break;
      case 'ui.floatAuto': miniAutoCfg(); break;
      default: break;
    }
  }

  function setRate(key) {
    if (!RATES[key]) return;
    S.rateKey = key;
    E.rate = RATES[key];
    $('#rate').value = key;
    const r = E.rate;
    S.manual.start = softFormat(S.manual.start, r);
    S.manual.fileStart = softFormat(S.manual.fileStart, r);
    S.out.offset.tc = softFormat(S.out.offset.tc, r);
    S.out.chase.offTc = softFormat(S.out.chase.offTc, r);
    for (const c of [S.cues, ...S.timelines.map((t) => t.cues || [])].flat()) { c.start = softFormat(c.start, r); if (c.end) c.end = softFormat(c.end, r); }
    for (const el of $$('[data-tc]')) writeEl(el, getPath(S, el.dataset.bind));
    $('#jumpTo').value = softFormat($('#jumpTo').value, r);
    renderCues();
    refreshState();
    scheduleSave();
  }

  function setMode(mode) {
    if (mode !== 'ext' && S.manual.mode === 'ext' && E.active && E.active.chase) stopNow();
    S.manual.mode = mode;
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
    $('#paneExt').classList.toggle('hidden', mode !== 'ext');
    chaseListen();
    $('#paneNative').classList.toggle('hidden', mode !== 'native');
    $('#paneFile').classList.toggle('hidden', mode !== 'file');
    $('#fileOutRow').classList.toggle('hidden', mode !== 'file');   // audio-file output + volume only matter when Audio file is the source
    if (!E.active) showIdle();
    scheduleSave();
  }

  function showManualFile() {
    const f = S.manual.file;
    const el = $('#fileName');
    el.textContent = f ? `${f.name}${S.manual.dur ? '  ·  ' + fmtDur(S.manual.dur) : ''}` : 'No file selected';
    el.classList.toggle('set', !!f);
  }

  // Push the whole state object into every control (used at start-up, New and Open).
  function syncUiFromState() {
    const wasLoading = E.loading;
    E.loading = true;
    E.rate = RATES[S.rateKey] || RATES['25'];
    S.rateKey = E.rate.key;
    $('#rate').value = S.rateKey;
    rebuildDeviceSelects();
    for (const el of $$('[data-bind]')) writeEl(el, getPath(S, el.dataset.bind));
    setMode(['file', 'ext'].includes(S.manual.mode) ? S.manual.mode : 'native');
    showManualFile();
    selected = clamp(selected, 0, Math.max(0, S.cues.length - 1));
    selMk = null; syncPtabs(); fireSel = null;
    $('#tlSnap').checked = S.ui.snap; $('#tlFollow').checked = S.ui.follow; $('#tlCentre').checked = !!S.ui.centre;
    applyLayout();
    applyTheme(S.theme);
    renderCues();
    refreshThemePanel();
    if (!ENGINE) {
      window.native.udpReset();
      if (S.out.ltc.on) { initLTC().then(() => { applyLtcParams(); return applyLtcDevice(); }); }
      else { ltcStop(); applyLtcParams(); applyLtcDevice(); }
    }
    showIdle();
    refreshState();
    updateProjectUi();
    E.loading = wasLoading;
    if (HIST) HIST.reset();       // start-up, New and Open start a fresh undo history
  }

  function initControls() {
    fillSelect($('#rate'), Object.values(RATES).map((r) => ({ value: r.key, label: r.label })), S.rateKey);
    $('#rate').addEventListener('change', (e) => setRate(e.target.value));

    $$('.tab').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
    $('#btnPlay').addEventListener('click', playManual);
    $('#btnPause').addEventListener('click', () => { if (E.active && E.clock.running) pauseNow(); else if (E.active && E.paused) resumeNow(); });
    $('#btnStop').addEventListener('click', stopNow);
    $('#btnGo').addEventListener('click', goSelected);

    $('#btnTod').addEventListener('click', () => setTod(!E.tod));
    $('#btnChaseOffReset').addEventListener('click', () => {   // External TC input offset back to zero
      S.out.chase.offSign = '+'; S.out.chase.offTc = TC.framesToString(0, E.rate);
      writeEl($('[data-bind="out.chase.offSign"]'), '+'); writeEl($('[data-bind="out.chase.offTc"]'), S.out.chase.offTc);
      scheduleSave(); setStatus('Input offset reset to 00:00:00:00');
    });
    $('#btnOffReset').addEventListener('click', () => {      // Send offset back to zero
      S.out.offset = { sign: '+', tc: TC.framesToString(0, E.rate) };
      writeEl($('[data-bind="out.offset.sign"]'), '+'); writeEl($('[data-bind="out.offset.tc"]'), S.out.offset.tc);
      $('[data-bind="out.offset.tc"]').classList.remove('bad');
      onBound('out.offset.tc'); scheduleSave(); setStatus('Send offset reset to 00:00:00:00');
    });   // a toggle: Time of day overrides every cue while it is on
    showTod();
    $('#btnNtp').addEventListener('click', async () => {
      const b = $('#btnNtp'), msg = $('#ntpMsg');
      b.disabled = true; msg.textContent = 'Contacting time server…'; msg.classList.remove('bad');
      const r = await window.native.ntpSync('');
      b.disabled = false;
      if (!r.ok) { msg.textContent = r.error + ' — check your internet connection.'; msg.classList.add('bad'); return; }
      E.ntpOffsetMs = r.offsetMs;
      E.ntpServer = r.server;
      const off = Math.abs(r.offsetMs) < 1000 ? `${r.offsetMs >= 0 ? '+' : '−'}${Math.abs(r.offsetMs).toFixed(0)} ms` : `${r.offsetMs >= 0 ? '+' : '−'}${(Math.abs(r.offsetMs) / 1000).toFixed(2)} s`;
      msg.textContent = `Atomic clock via ${r.server} (${r.tz}): this PC is ${r.offsetMs >= 0 ? 'behind by' : 'ahead by'} ${off.slice(1)} · round trip ${r.delayMs.toFixed(0)} ms. “Time of day” now uses the corrected time.`;
      $('#btnNtpSys').classList.remove('hidden');
      setStatus('Atomic clock checked: ' + off);
    });
    $('#btnNtpSys').addEventListener('click', async () => {
      const r = await window.native.ntpSetSystem(E.ntpServer || '');
      if (r.ok) { $('#ntpMsg').textContent = 'Windows clock resynchronised. ' + (r.info || ''); setStatus('Windows clock synchronised'); }
      else { $('#ntpMsg').textContent = r.error; $('#ntpMsg').classList.add('bad'); }
    });
    $('#btnJump').addEventListener('click', () => {
      const fr = TC.parseToFrames($('#jumpTo').value, E.rate);
      if (fr == null) { setStatus('Not a valid timecode for ' + E.rate.label, 'err'); return; }
      if (E.active) seekTo(fr / E.rate.fps);
      else { S.manual.start = TC.framesToString(fr, E.rate); writeEl($('[data-bind="manual.start"]'), S.manual.start); showIdle(); scheduleSave(); }
    });
    $('#jumpTo').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJump').click(); });
    $('#btnPick').addEventListener('click', () => pickFileFor((file, dur) => { S.manual.file = file; S.manual.dur = dur; showManualFile(); if (!E.active) showIdle(); }));
    $('#artAuto').addEventListener('click', () => {
      const n = E.nets.find((x) => x.address === S.out.artnet.local);
      S.out.artnet.host = n ? n.broadcast : '255.255.255.255';
      writeEl($('[data-bind="out.artnet.host"]'), S.out.artnet.host);
      scheduleSave();
    });

    const seek = $('#seek');
    seek.addEventListener('pointerdown', () => { seeking = true; });
    seek.addEventListener('pointerup', () => { seeking = false; });
    seek.addEventListener('input', () => {
      const s = E.active;
      if (!s || !isFinite(s.endPos)) return;
      seekTo(s.startPos + (Number(seek.value) / 1000) * (s.endPos - s.startPos));
    });

    document.addEventListener('keydown', onGlobalKey);
    if (window.native.onMenuKey) window.native.onMenuKey((k) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + String(k).toUpperCase(), metaKey: true, bubbles: true, cancelable: true })));      // Mac: Cmd+F comes through the app menu
  }


  // ---- copy / cut / paste: the system clipboard carries a Show Captain format { app, v, kind, data } so it works between windows and projects
  const CLIP_APP = 'showcaptain-clip';
  function clipPut(kind, data) {
    const s = JSON.stringify({ app: CLIP_APP, v: 1, kind, data });
    try { window.native.clipWrite(s); } catch (_) { try { navigator.clipboard.writeText(s); } catch (__) { /* ok */ } }
  }
  async function clipGet(kind) {
    try { const o = JSON.parse(await window.native.clipRead()); return o && o.app === CLIP_APP && (!kind || o.kind === kind) ? o.data : null; } catch (_) { return null; }
  }
  // a small right-click menu: entries = [{ label, key, fn, off }] ('-' = separator)
  function ctxMenu(x, y, entries) {
    document.querySelectorAll('.ctxmenu').forEach((n) => n.remove());
    const m = document.createElement('div');
    m.className = 'menu ctxmenu'; m.setAttribute('role', 'menu');
    m.innerHTML = entries.map((e, i) => (e === '-' ? '<div class="menu-sep"></div>' : `<button role="menuitem" data-i="${i}"${e.off ? ' disabled' : ''}><span>${esc(e.label)}</span>${e.key ? `<kbd>${esc(e.key)}</kbd>` : ''}</button>`)).join('');
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    const close = () => { m.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc2, true); };
    const away = (ev) => { if (!m.contains(ev.target)) close(); };
    const esc2 = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    m.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-i]'); if (!b || b.disabled) return; close(); entries[Number(b.dataset.i)].fn(); });
    setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc2, true); }, 0);
  }

  // ---- Surface elements (several at once, folders kept): Ctrl+C / X / V / D and the right-click menu
  let clipPasteN = 0;
  function fireClipItems() {
    const ids = multiIds().length > 1 ? multiIds() : (fireSel ? [fireSel] : []);
    return ids.map(fireItem).filter((i) => i && !i.sub);
  }
  // ---- delete / cut / paste / duplicate start a step of their own in the shared undo (Ctrl+Z)
  function fireSnap() { if (HIST) HIST.commit(); }
  function fireDelete(ids, quiet) {
    const list = (ids || []).map(fireItem).filter(Boolean);
    if (!list.length) return false;
    fireSnap();
    const keySel = list.length === 1 && list[0].sub ? list[0].id : null;
    fireMulti = new Set(); list.map((i) => i.id).forEach((id) => deleteFireItem(id));
    fireSel = keySel; renderFire();
    if (!quiet) setStatus(`${keySel ? 'Cleared' : 'Deleted'} ${list.length === 1 ? '“' + itemName(list[0]) + '”' : list.length + ' elements'} · Ctrl+Z to undo`);
    return true;
  }
  function fireDelUndoRun() { return doUndo(false); }
  // ---- one Stream Deck key or knob: copy / cut / paste onto another key (keys to keys, knobs to knobs)
  function deckSubCopy(cut) {
    const sub = fireSel && fireItem(fireSel); if (!sub || !sub.sub) return false;
    const data = JSON.parse(JSON.stringify(sub)); delete data.id;
    clipPut('deckkey', { sub: sub.sub, data });
    if (cut) fireDelete([sub.id], true);
    setStatus(`${cut ? 'Cut' : 'Copied'} ${sub.sub === 'key' ? 'key' : 'knob'} “${itemName(sub)}”`);
    return true;
  }
  async function deckSubPaste() {
    const sub = fireSel && fireItem(fireSel); if (!sub || !sub.sub) return false;
    const c = await clipGet('deckkey');
    if (!c || !isObj(c.data) || c.sub !== sub.sub) { setStatus(sub.sub === 'key' ? 'Nothing to paste: copy a Stream Deck key first' : 'Nothing to paste: copy a Stream Deck knob first', 'warn'); return true; }
    const deck = deckOf(sub); if (!deck) return true;
    fireSnap();
    const n = subIndex(sub), src = JSON.parse(JSON.stringify(c.data));
    const pi = dpgOf(deck), cp = JSON.parse(JSON.stringify(deck));
    cp.dpages[pi] = sub.sub === 'key' ? { keys: cp.dpages[pi].keys.map((k, i) => (i === n ? src : k)), dials: cp.dpages[pi].dials } : { keys: cp.dpages[pi].keys, dials: cp.dpages[pi].dials.map((d, i) => (i === n ? src : d)) };
    const fresh = cleanDeck(cp, deck.id).dpages[pi], list = sub.sub === 'key' ? dkeys(deck) : ddials(deck);
    list[n] = (sub.sub === 'key' ? fresh.keys : fresh.dials)[n];
    if (list[n].link === sub.id) list[n].link = '';
    renderFire(); scheduleSave();
    setStatus(`Pasted onto ${sub.sub === 'key' ? 'key' : 'knob'} ${n + 1} · Ctrl+Z to undo`);
    return true;
  }
  async function renameItemCtx(it) {
    if (!it) return;
    const name = await askText(it.sub ? (it.sub === 'key' ? 'Rename key' : 'Rename knob') : 'Rename', it.label || '');
    if (name == null) return;
    it.label = String(name).slice(0, 60); renderFire(); scheduleSave();
  }
  function firePack(items) {
    const fol = {}, media = {};
    for (const it of items) {
      const f = (S.fire.folders || []).find((x) => x.id === it.folder); if (f) fol[f.id] = f.name;
      if (it.kind === 'image' && it.media && S.fire.media[it.media]) media[it.media] = S.fire.media[it.media];
    }
    return { items: JSON.parse(JSON.stringify(items)), folders: fol, media };
  }
  function fireCopy(cut, items) {
    items = items || fireClipItems();
    if (!items.length) return false;
    clipPut('fire', firePack(items)); clipPasteN = 0;
    if (cut) fireDelete(items.map((i) => i.id), true);
    setStatus(`${cut ? 'Cut' : 'Copied'} ${items.length === 1 ? '“' + itemName(items[0]) + '”' : items.length + ' elements'}${cut ? ' · Ctrl+Z to undo' : ''}`);
    return true;
  }
  async function firePaste(dup) {
    const data = dup ? (fireClipItems().length ? firePack(fireClipItems()) : null) : await clipGet('fire');
    if (!data || !Array.isArray(data.items) || !data.items.length) { setStatus('Nothing to paste: copy an element first', 'warn'); return; }
    if (S.fire.items.length + data.items.length > 300) { setStatus('A project can hold 300 Surface elements', 'warn'); return; }
    const page = curPage(), g = gridN(), n = dup ? 1 : ++clipPasteN, map = {}, newIds = [];
    for (const [id, m] of Object.entries(data.media || {})) if (!S.fire.media[id] && isObj(m)) S.fire.media[id] = m;
    if (!S.fire.folders) S.fire.folders = [];
    const folderFor = {};
    for (const [fid, name] of Object.entries(data.folders || {})) {
      let f = S.fire.folders.find((x) => x.page === page && x.name === name);
      if (!f) { f = { id: mkid(), page, name: String(name).slice(0, 40), open: true }; S.fire.folders.push(f); }
      folderFor[fid] = f.id;
    }
    const made = data.items.filter(isObj).map((src) => {
      const it = JSON.parse(JSON.stringify(src)), old = it.id;
      it.id = mkid(); map[old] = it.id; newIds.push(it.id); it.added = Date.now() + newIds.length;
      it.page = page; it.folder = folderFor[src.folder] || '';
      it.x = clamp(Math.round((Number(it.x) || 0) + g * n), 0, 120 * g); it.y = clamp(Math.round((Number(it.y) || 0) + g * n), 0, 120 * g);
      if (it.kind === 'deck') {                     // a Stream Deck: its keys and knobs get new ids, and it waits to be given a unit
        const keep = { page: it.page, folder: it.folder, added: it.added, x: it.x, y: it.y };
        const d = Object.assign(cleanDeck(Object.assign(it, { serial: '' }), it.id), keep);
        const sp = Array.isArray(src.dpages) && src.dpages.length ? src.dpages : [src];
        sp.forEach((pg, pi) => {
          ((pg && pg.keys) || []).forEach((k, i) => { if (isObj(k) && d.dpages[pi] && d.dpages[pi].keys[i]) map[k.id] = d.dpages[pi].keys[i].id; });
          ((pg && pg.dials) || []).forEach((k, i) => { if (isObj(k) && d.dpages[pi] && d.dpages[pi].dials[i]) map[k.id] = d.dpages[pi].dials[i].id; });
        });
        return d;
      }
      return it;
    });
    for (const it of made) if (it.kind === 'macro' && Array.isArray(it.targets)) it.targets = it.targets.map((t) => (map[t.id] ? Object.assign({}, t, { id: map[t.id] }) : t));
    for (const it of made) if (it.kind === 'deck') for (const s of [...deckAllKeys(it), ...deckAllDials(it)]) if (s.link && map[s.link]) s.link = map[s.link];
    fireSnap(); S.fire.items.push(...made);
    fireMulti = new Set(newIds); fireSel = newIds[newIds.length - 1];
    renderFire(); scheduleSave();
    setStatus(`Pasted ${made.length === 1 ? '“' + itemName(made[0]) + '”' : made.length + ' elements'} on ${pageName(page)} · Ctrl+Z to undo`);
  }
  function fireCtx(e) {
    if (S.ui.page !== 'fire' || !S.ui.fireEdit || E.schedView) return false;
    const fold = e.target.closest('#fireList .ffold'), row = e.target.closest('#fireList .frow, #fireGrid .fitem');
    if (!fold && !row && !e.target.closest('#fireGrid, #fireList')) return false;
    e.preventDefault();
    if (fold) {
      const fid = fold.dataset.fid, fo = (S.fire.folders || []).find((f) => f.id === fid), mem = S.fire.items.filter((i) => i.folder === fid && !i.sub);
      ctxMenu(e.clientX, e.clientY, [
        { label: 'Rename folder', fn: () => renameFolderCtx(fo) }, '-',
        { label: 'Cut folder', fn: () => fireCopy(true, mem), off: !mem.length }, { label: 'Copy folder', fn: () => fireCopy(false, mem), off: !mem.length },
        { label: 'Paste', key: 'Ctrl+V', fn: () => firePaste(false) }]);
      return true;
    }
    const subEl = row && row.matches('#fireGrid .fitem') && e.target.closest('[data-sub]');
    if (subEl) {                                    // a key / knob on a Stream Deck picture
      const deck = fireItem(row.dataset.id), sb = subEl.dataset.sub;
      if (!deck || deck.kind !== 'deck') return true;
      const sid = subId(deck.id, sb[0], Number(sb.slice(1))), sub = fireItem(sid);
      if (!sub) return true;
      fireMulti = new Set(); fireSel = sid; renderFire();
      const what = sub.sub === 'key' ? 'key' : 'knob';
      ctxMenu(e.clientX, e.clientY, [
        { label: `Rename ${what}`, fn: () => renameItemCtx(sub) }, '-',
        { label: `Cut ${what}`, key: 'Ctrl+X', fn: () => deckSubCopy(true) }, { label: `Copy ${what}`, key: 'Ctrl+C', fn: () => deckSubCopy(false) },
        { label: `Paste onto this ${what}`, key: 'Ctrl+V', fn: () => deckSubPaste() }, '-',
        { label: `Clear ${what}`, key: 'Del', fn: () => fireDelete([sid]) },
        { label: 'Delete Stream Deck', fn: () => fireDelete([deck.id]) }]);
      return true;
    }
    if (row) {
      const id = row.dataset.id, it = fireItem(id);
      if (it && !inMulti(id)) { fireMulti = new Set([id]); fireSel = id; renderFire(); }
    }
    const sel = fireClipItems(), has = sel.length > 0;
    ctxMenu(e.clientX, e.clientY, [
      { label: 'Rename', fn: () => renameItemCtx(sel[0]), off: sel.length !== 1 },
      { label: sel.length && sel.every((i) => i.locked) ? 'Unlock' : 'Lock', fn: () => { const to = !sel.every((i) => i.locked); sel.forEach((i) => { i.locked = to; }); renderFire(); scheduleSave(); setStatus(to ? 'Locked: cannot be dragged' : 'Unlocked'); }, off: !has }, '-',
      { label: 'Cut', key: 'Ctrl+X', fn: () => fireCopy(true), off: !has }, { label: 'Copy', key: 'Ctrl+C', fn: () => fireCopy(false), off: !has },
      { label: 'Paste', key: 'Ctrl+V', fn: () => firePaste(false) }, { label: 'Duplicate', key: 'Ctrl+D', fn: () => firePaste(true), off: !has }, '-',
      { label: 'Delete', key: 'Del', fn: () => fireDelete(sel.map((i) => i.id)), off: !has }]);
    return true;
  }
  async function renameFolderCtx(fo) {
    if (!fo) return;
    const name = await askText('Rename folder', fo.name);
    if (name && name.trim()) { fo.name = name.trim().slice(0, 40); renderFire(); scheduleSave(); }
  }

  // ---- cues (TC Cue / TC Timeline): pasted after the selected cue
  function cueCopy(cut) {
    const c = S.cues[selected]; if (!c) return;
    clipPut('cues', { cues: [JSON.parse(JSON.stringify(c))] });
    if (cut) cueAction(selected, 'del');
    setStatus(`${cut ? 'Cut' : 'Copied'} “${c.name || 'cue'}”`);
  }
  async function cuePaste(dup) {
    const data = dup ? { cues: S.cues[selected] ? [JSON.parse(JSON.stringify(S.cues[selected]))] : [] } : await clipGet('cues');
    if (!dup && !data && S.cues[selected] && await clipGet('markers')) { markerPaste(false); return; }   // markers copied: they go into the selected cue
    if (!data || !Array.isArray(data.cues) || !data.cues.length) { setStatus('Nothing to paste: copy a cue first', 'warn'); return; }
    if (S.cues.length + data.cues.length > 500) { setStatus('A cue list can hold 500 cues', 'warn'); return; }
    const add = data.cues.map((c) => { const cp = JSON.parse(JSON.stringify(c)); cp.id = mkid(); (cp.markers || []).forEach((m) => { m.id = mkid(); }); const n = cleanCue(cp); if (S.cues.some((x) => x.name === n.name)) n.name += ' copy'; return n; });
    const at = S.cues.length ? selected + 1 : 0;
    S.cues.splice(at, 0, ...add);
    selected = at + add.length - 1; selMk = null; mkMulti = []; syncPtabs();
    renderCues(); scheduleSave();
    setStatus(`Pasted ${add.length} cue${add.length === 1 ? '' : 's'}`);
  }
  function cueCtx(e) {
    const row = e.target.closest('.cue-item'); if (!row || S.ui.page !== 'main') return false;
    e.preventDefault();
    if (row.dataset.tl) tlOpen(row.dataset.tl, Number(row.dataset.j)); else selectCue(Number(row.dataset.i));
    const others = S.timelines.filter((t) => t.id !== S.tlActive);
    ctxMenu(e.clientX, e.clientY, [
      { label: 'Cut', key: 'Ctrl+X', fn: () => cueCopy(true) }, { label: 'Copy', key: 'Ctrl+C', fn: () => cueCopy(false) },
      { label: 'Paste', key: 'Ctrl+V', fn: () => cuePaste(false) }, { label: 'Duplicate', key: 'Ctrl+D', fn: () => cuePaste(true) },
      ...(others.length ? ['-', ...others.slice(0, 12).map((t) => ({ label: `Copy to timeline “${t.name}”`, fn: () => cueCopyTo(t.id) }))] : []), '-',
      { label: 'Delete', fn: () => cueAction(selected, 'del') }]);
    return true;
  }

  // ---- timeline markers: pasted at the playhead, spacing kept
  function markerSelection() {
    const set = mkSet().length > 1 ? mkSet() : (selMk ? [selMk] : []);
    return set.map((x) => ({ x, m: findMarker(x.i, x.id) })).filter((o) => o.m);
  }
  function markerCopy(cut) {
    const sel = markerSelection(); if (!sel.length) return;
    const list = sel.map(({ x, m }) => { const g = cueGeom(S.cues[x.i]); return Object.assign(JSON.parse(JSON.stringify(m)), { abs: (g ? g.s : 0) + m.offset }); });
    clipPut('markers', { markers: list });
    if (cut) deleteMarkers(sel.map((o) => o.x));
    setStatus(`${cut ? 'Cut' : 'Copied'} ${list.length === 1 ? '“' + (list[0].name || 'marker') + '”' : list.length + ' markers'}`);
  }
  async function markerPaste(dup) {
    let data;
    if (dup) { const sel = markerSelection(); data = { markers: sel.map(({ x, m }) => { const g = cueGeom(S.cues[x.i]); return Object.assign(JSON.parse(JSON.stringify(m)), { abs: (g ? g.s : 0) + m.offset }); }) }; }
    else data = await clipGet('markers');
    if (!data || !Array.isArray(data.markers) || !data.markers.length) { setStatus('Nothing to paste: copy a marker first', 'warn'); return; }
    const i = selMk ? selMk.i : selected, c = S.cues[i], g = c && cueGeom(c);
    if (!c || !g) { setStatus('Select a cue to paste the markers into', 'warn'); return; }
    const base = Math.min(...data.markers.map((m) => Number(m.abs) || 0)), ph = playheadSec();
    const inCue = ph >= g.s - 1e-6 && ph <= g.e + 1e-6;
    const fresh = data.markers.map((src) => {
      const cp = JSON.parse(JSON.stringify(src)); delete cp.abs; cp.id = mkid();
      if (dup) cp.offset = Math.max(0, (Number(src.abs) || 0) + 1 - g.s);          // Duplicate: 1 s later
      else if (inCue) cp.offset = Math.max(0, ph - g.s + ((Number(src.abs) || 0) - base));   // at the playhead, spacing kept
      else cp.offset = Math.max(0, Number(src.offset) || 0);                        // playhead not in this cue: same place inside the cue as before
      return cp;
    });
    c.markers.push(...cleanMarkers(fresh));
    const added = c.markers.slice(-fresh.length);
    selected = i; inspFor = -1; renderList(); renderTimeline();
    mkMulti = added.map((m) => ({ i, id: m.id })); selMk = Object.assign({}, mkMulti[mkMulti.length - 1]);
    syncPtabs(); setPtab('marker'); highlightCues(); renderMarkerPane(); scheduleSave();
    setStatus(`Pasted ${added.length === 1 ? '“' + (added[0].name || 'marker') + '”' : added.length + ' markers'}`);
  }
  function markerCtx(e) {
    const el = e.target.closest('.lane-track .mk'); if (!el || S.ui.page !== 'main') return false;
    e.preventDefault();
    if (!mkSelected(el.dataset.mk)) selectMarker(Number(el.dataset.i), el.dataset.mk);
    ctxMenu(e.clientX, e.clientY, [
      { label: 'Cut', key: 'Ctrl+X', fn: () => markerCopy(true) }, { label: 'Copy', key: 'Ctrl+C', fn: () => markerCopy(false) },
      { label: 'Paste at playhead', key: 'Ctrl+V', fn: () => markerPaste(false) }, { label: 'Duplicate', key: 'Ctrl+D', fn: () => markerPaste(true) }, '-',
      { label: 'Delete', key: 'Del', fn: () => { const set = markerSelection().map((o) => o.x); if (set.length > 1) deleteMarkers(set); else if (set.length) deleteMarker(set[0].i, set[0].id); } }]);
    return true;
  }
  document.addEventListener('contextmenu', (e) => { if (e.defaultPrevented) return; if (tlCtx(e) || cueCtx(e) || markerCtx(e) || fireCtx(e)) e.stopPropagation(); });
  // which thing do Ctrl+C / X / V / D act on? the Surface elements, the selected markers, or the selected cue
  function clipTarget() {
    if (E.schedView) return '';
    if (S.ui.page === 'fire') return S.ui.fireEdit ? 'fire' : '';
    if (S.ui.page === 'main') return selMk && E.ptab === 'marker' ? 'marker' : 'cue';
    return '';
  }
  function clipKey(k) {
    const t = clipTarget(); if (!t) return false;
    if (t === 'fire' && fireSel && (fireItem(fireSel) || {}).sub) { if (k === 'v') { deckSubPaste(); return true; } if (k === 'd') return false; return deckSubCopy(k === 'x'); }
    if (t === 'fire') { if (k === 'v') firePaste(false); else if (k === 'd') firePaste(true); else if (!fireCopy(k === 'x')) return false; return true; }
    if (t === 'marker') { if (k === 'v') markerPaste(false); else if (k === 'd') markerPaste(true); else markerCopy(k === 'x'); return true; }
    if (k === 'v') cuePaste(false); else if (k === 'd') cuePaste(true); else cueCopy(k === 'x');
    return true;
  }

  // Esc: nothing selected (cues and markers). GO / Enter then plays the cue that was selected last.
  function deselectAll() {
    if (selected >= 0) E.lastSel = selected;
    selected = -1; selMk = null; mkMulti = [];
    syncPtabs(); setPtab('cue');
    highlightCues(); renderTimeline();
    setStatus('Nothing selected · Esc again stops');
  }
  // Ctrl+E: select every marker at or to the right of the playhead (all cues)
  function selectMarkersRight() {
    const ph = playheadSec() - 0.5 / E.rate.fps, list = [];
    S.cues.forEach((c, i) => { const g = cueGeom(c); if (g) for (const m of c.markers) if (g.s + m.offset >= ph) list.push({ i, id: m.id, t: g.s + m.offset }); });
    if (!list.length) { setStatus('No markers to the right of the playhead', 'warn'); return; }
    list.sort((a, b) => a.t - b.t);
    if (list.length === 1) selectMarker(list[0].i, list[0].id);
    else {
      mkMulti = list.map(({ i, id }) => ({ i, id }));
      selMk = { ...mkMulti[0] };
      syncPtabs(); setPtab('marker'); highlightCues(); renderTimeline(); renderMarkerPane();
    }
    setStatus(`Selected ${list.length === 1 ? '1 marker' : list.length + ' markers'} to the right of the playhead`);
  }
  // Ctrl+8 / numpad *: scroll the timeline so the playhead is in the middle
  function tlToPlayhead() {
    const W = trackW();
    if (W <= 0) return;
    TL.t0 = playheadSec() - W / 2 / TL.pps;
    clampView(W);
    renderTimeline();
    const ln = $('#tlLanes .lane.act') || $('#tlLanes .lane.sel'); if (ln) ln.scrollIntoView({ block: 'nearest' });
  }

  // ------------------------------------------------------------------ keyboard
  function onGlobalKey(e) {
    if ($('.modal-back')) return;                                  // a dialog is open
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'select' || tag === 'textarea';

    // Surface Edit page: Ctrl + / Ctrl − / numpad + − zoom the view, Ctrl+0 resets it (the timeline keeps its own below)
    if (S.ui.page === 'fire' && S.ui.fireEdit && !E.schedView && !typing && !e.altKey) {
      const ctrl = e.ctrlKey || e.metaKey, np = e.code === 'NumpadAdd' || e.code === 'NumpadSubtract';
      const zin = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd', zout = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract';
      if ((ctrl && (zin || zout)) || (!ctrl && np)) { e.preventDefault(); fireZoomTo(fireZoom * (zin ? 1.15 : 1 / 1.15)); return; }
      if (ctrl && !e.shiftKey && e.key === '0') { e.preventDefault(); fireFitFrame(); return; }
      if (!ctrl && e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); fireFit(); return; }      // Shift+Z: zoom extents (Show all)
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'f' && !ENGINE && window.native.popOpen) {      // straight into Show mode, full screen (kiosk)
        e.preventDefault();      // the Show window opens full screen; this window stays in Edit
        window.native.popOpen(true).then((r) => { if (!r || !r.ok) setStatus('Could not open the Show window' + (r && r.error ? ': ' + r.error : ''), 'err'); }).catch(() => {});
        return;
      }
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'a') {      // Select all: every shown element on this page (locked ones too, so they can be copied or aligned); not hidden ones, Stream Decks or Background graphics
        e.preventDefault();
        const ids = S.fire.items.filter((i) => onPage(i) && !i.hidden && !i.sub && i.kind !== 'deck' && !(i.kind === 'image' && i.bg)).map((i) => i.id);
        fireMulti = new Set(ids); fireSel = ids.length ? ids[ids.length - 1] : null; renderFire();
        setStatus(ids.length ? `${ids.length} element${ids.length === 1 ? '' : 's'} selected` : 'Nothing to select on this page');
        return;
      }
    }

    // Project shortcuts work everywhere
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
      if (k === 'o') { e.preventDefault(); openProject(); return; }
      if (k === 'n') { e.preventDefault(); newProject(); return; }
      if (k === 'k' && !e.shiftKey) { e.preventDefault(); doCmd('devices'); return; }
      if (!typing && !e.shiftKey && (k === 'c' || k === 'x' || k === 'v' || k === 'd') && !window.getSelection().toString() && clipKey(k)) { e.preventDefault(); return; }
      const zin = k === '+' || k === '=' || e.code === 'NumpadAdd', zout = k === '-' || k === '_' || e.code === 'NumpadSubtract';
      if ((zin || zout) && S.ui.page === 'main') {            // Ctrl + / Ctrl − zoom the timeline (not the whole window)
        e.preventDefault();
        const W = trackW(), x = xOf(playheadSec());
        zoomAt(zin ? 1.5 : 1 / 1.5, x >= 0 && x <= W ? x : W / 2);
        return;
      }
    }

    // F1–F12 fire cues 1–12 (Shift+F-key only selects). Works even while a field has focus.
    const fm = /^F(\d{1,2})$/.exec(e.key);
    if (fm && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const n = Number(fm[1]);
      if (n >= 1 && n <= 12) {
        e.preventDefault();
        if (e.repeat) return;
        const i = n - 1;
        if (i >= S.cues.length) { setStatus(`There is no cue ${n} (F${n})`, 'warn'); return; }
        if (typing && document.activeElement) document.activeElement.blur();
        selectCue(i);
        if (!e.shiftKey) goSelected();
        return;
      }
    }
    if (E.schedView) return;                                        // Schedule view: its own keys (arrows, + / −)

    if (!typing && S.ui.page === 'main' && !e.altKey && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'e') { e.preventDefault(); selectMarkersRight(); return; }
    if (!typing && S.ui.page === 'main' && !e.altKey && (e.code === 'NumpadMultiply' || ((e.ctrlKey || e.metaKey) && (e.code === 'Digit8' || e.key === '8')))) { e.preventDefault(); tlToPlayhead(); return; }

    if (!typing && (e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') && S.ui.page === 'main') {
      e.preventDefault();
      const W = trackW(), x = xOf(playheadSec());
      zoomAt(e.code === 'NumpadAdd' ? 1.5 : 1 / 1.5, x >= 0 && x <= W ? x : W / 2);
      return;
    }

    if (e.key === 'Escape') {
      if ($('.menu:not(.hidden)')) { closeMenus(); return; }
      if ($('#themePanel').classList.contains('open')) { closeTheme(); return; }
      if (typing) { e.target.blur(); return; }
      if (S.ui.page === 'main' && (selected >= 0 || selMk)) { deselectAll(); return; }   // Esc deselects cues / markers; Esc with nothing selected stops, as before
      stopNow();
      return;
    }
    if (typing) return;
    if (e.key === ' ') { e.preventDefault(); togglePause(); }
    else if (e.key === 'Enter') { e.preventDefault(); goSelected(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); selectCue(selected + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selectCue(selected - 1); }
    else if (e.key === 'Home') { e.preventDefault(); fitTimeline(); }
    else if ((e.key === 'PageDown' || e.key === 'PageUp') && S.ui.page === 'fire') { e.preventDefault(); stepPage(e.key === 'PageDown' ? 1 : -1); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && S.ui.page === 'fire' && S.ui.fireEdit && fireSel) { e.preventDefault(); const ids = multiIds(); fireDelete(ids.length > 1 ? ids : [fireSel]); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selMk) { e.preventDefault(); const set = mkSet(); if (set.length > 1) deleteMarkers(set); else deleteMarker(selMk.i, selMk.id); }
  }

  // ------------------------------------------------------------------ dialogs
  function askChoice(title, text, buttons) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-back';
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="modal-actions"></div></div>`;
      const acts = $('.modal-actions', wrap);
      const done = (v) => { wrap.remove(); resolve(v); };
      let primary = null;
      for (const b of buttons) {
        const btn = document.createElement('button');
        btn.className = 'btn small' + (b.primary ? ' primary' : '');
        btn.textContent = b.label;
        btn.addEventListener('click', () => done(b.value));
        acts.appendChild(btn);
        if (b.primary) primary = btn;
      }
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done('cancel'); } });
      document.body.appendChild(wrap);
      (primary || acts.lastElementChild).focus();
    });
  }

  // ------------------------------------------------------------------ projects
  function updateProjectUi() {
    const p = S.project;
    $('#projName').textContent = p.name;
    $('#projDirty').classList.toggle('hidden', !p.dirty);
    document.title = `${p.dirty ? '● ' : ''}${p.name} — Show Captain`;
    const box = $('#projRecent');
    box.innerHTML = '';
    if (!S.recent.length) { box.innerHTML = '<div class="none">No recent projects</div>'; return; }
    S.recent.forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'recent-item';
      b.title = r.path;
      b.innerHTML = `<span>${esc(r.name)}</span><span class="muted">${i === 0 && r.path === p.path ? 'current' : ''}</span>`;
      b.addEventListener('click', () => { closeProjMenu(); openProject(r.path); });
      box.appendChild(b);
    });
  }
  function addRecent(path, name) {
    S.recent = [{ path, name }].concat(S.recent.filter((r) => r.path.toLowerCase() !== path.toLowerCase())).slice(0, 10);
  }
  const closeProjMenu = () => closeMenus();

  function serializeProject() {
    return JSON.stringify({ app: 'timecode-station', kind: 'project', version: 1, name: S.project.name, savedAt: new Date().toISOString(), settings: projectPayload() }, null, 2);
  }

  // Save a copy: a dated copy of the project; the open project stays open and is not switched to the copy
  async function saveCopy() {
    try {
      const res = await window.native.projectSave({ path: S.project.path, name: S.project.name, copy: true, json: serializeProject() });
      if (res) setStatus(`Saved a copy: “${res.name}”`);
    } catch (err) { setStatus('Could not save a copy: ' + err.message, 'err'); }
  }
  async function saveProject(saveAs) {
    try {
      const res = await window.native.projectSave({ path: S.project.path, name: S.project.name, saveAs: !!saveAs || !S.project.path, json: serializeProject() });
      if (!res) return false;                       // dialog cancelled
      S.project = { name: res.name, path: res.path, dirty: false };
      addRecent(res.path, res.name);
      updateProjectUi();
      saveNow();
      setStatus(`Saved project “${res.name}”`);
      return true;
    } catch (err) {
      setStatus('Could not save project: ' + err.message, 'err');
      return false;
    }
  }

  // Resolves true when it is OK to replace the current project.
  async function confirmDiscard() {
    if (!S.project.dirty) return true;
    const c = await askChoice('Unsaved changes', `“${S.project.name}” has changes that are not saved to a project file.`, [
      { label: 'Save', value: 'save', primary: true }, { label: "Don't save", value: 'discard' }, { label: 'Cancel', value: 'cancel' }
    ]);
    if (c === 'save') return saveProject(false);
    return c === 'discard';
  }

  // A project saved on the other platform with the stock look opens in this computer's own look (Windows 11 <-> macOS),
  // unless someone here picked a look by hand in Theme & fonts (then the project's theme is used as saved).
  function platformTheme(t, ui) {
    if (!t || (ui && ui.lookPicked)) return t;
    const m = /^(Windows 11|macOS) (Light|Dark)$/.exec(t.base || ''); if (!m) return t;
    const want = (IS_MAC ? 'macOS ' : 'Windows 11 ') + m[2];
    return want === t.base ? t : Object.assign({ base: want }, cloneTheme(THEME_PRESETS[want]));
  }
  function applyProjectState(obj, opts) {
    const keep = { themes: S.themes, ui: S.ui, recent: S.recent, project: S.project, theme: S.theme, cmdPresets: S.cmdPresets, remote: S.remote, streamdeck: S.streamdeck, defaults: S.defaults, layouts: S.layouts };
    const fresh = buildState(obj);
    fresh.layouts = SCLayouts.merge(keep.layouts, fresh.layouts);          // layouts saved in the project replace the same slots on this PC
    fresh.themes = keep.themes; fresh.ui = keep.ui; fresh.recent = keep.recent; fresh.project = keep.project; fresh.cmdPresets = keep.cmdPresets; fresh.remote = keep.remote; fresh.streamdeck = keep.streamdeck; fresh.defaults = keep.defaults;
    if (opts && opts.fromProject && !keep.ui.themeFromProject) fresh.theme = keep.theme;
    else fresh.theme = platformTheme(fresh.theme, keep.ui);
    S = fresh;
    compPush();          // a project came in: start / stop its Companion connections
  }

  async function openProject(path) {
    if (!(await confirmDiscard())) return;
    const res = await window.native.projectOpen(path || '');
    if (!res) return;
    if (res.error) {
      S.recent = S.recent.filter((r) => r.path !== path);
      updateProjectUi();
      setStatus(res.error, 'err');
      return;
    }
    try {
      const data = JSON.parse(res.json);
      const settings = isObj(data) && isObj(data.settings) ? data.settings : data;
      if (!isObj(settings) || !('cues' in settings || 'out' in settings)) throw new Error('this is not a Show Captain project');
      stopNow();
      E.loading = true;
      applyProjectState(settings, { fromProject: true });
      selected = clamp(Number(settings.selected) || 0, 0, Math.max(0, S.cues.length - 1));
      S.project = { name: res.name, path: res.path, dirty: false };
      addRecent(res.path, res.name);
      syncUiFromState();
      E.loading = false;
      updateProjectUi();
      saveNow();
      setStatus(`Opened project “${res.name}”`);
    } catch (err) {
      E.loading = false;
      setStatus('Could not open project: ' + err.message, 'err');
    }
  }

  async function newProject() {
    if (!(await confirmDiscard())) return;
    stopNow();
    E.loading = true;
    const keep = { themes: S.themes, ui: S.ui, recent: S.recent, theme: S.theme, cmdPresets: S.cmdPresets, remote: S.remote, streamdeck: S.streamdeck, defaults: S.defaults, layouts: S.layouts };
    S = DEFAULTS();
    S.layouts = keep.layouts;
    S.themes = keep.themes; S.ui = keep.ui; S.recent = keep.recent; S.theme = keep.theme; S.cmdPresets = keep.cmdPresets; S.remote = keep.remote; S.streamdeck = keep.streamdeck; S.defaults = keep.defaults;
    selected = 0;
    syncUiFromState();
    E.loading = false;
    updateProjectUi();
    saveNow();
    setStatus('New project');
  }

  function initProjectUi() {
    const btn = $('#projBtn'), menu = $('#projMenu');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasHidden = menu.classList.contains('hidden');
      closeMenus();
      menu.style.position = menu.style.left = menu.style.top = '';      // back under File in the title bar
      if (wasHidden) { menu.classList.remove('hidden'); btn.setAttribute('aria-expanded', 'true'); }
    });
    // the project bar in the toolbar (same as TC Cue) opens the same menu, just below it
    const pick = $('#projPick');
    if (pick) pick.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasHidden = menu.classList.contains('hidden') || menu.style.position !== 'fixed';
      closeMenus(); pick.setAttribute('aria-expanded', 'false');
      if (!wasHidden) { menu.style.position = menu.style.left = menu.style.top = ''; return; }
      const r = pick.getBoundingClientRect();
      Object.assign(menu.style, { position: 'fixed', left: Math.round(r.left) + 'px', top: Math.round(r.bottom + 6) + 'px' });
      menu.classList.remove('hidden'); pick.setAttribute('aria-expanded', 'true');
    });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-p]');
      if (!b) return;
      closeProjMenu();
      ({ new: newProject, open: () => openProject(), save: () => saveProject(false), saveas: () => saveProject(true), copy: saveCopy })[b.dataset.p]();
    });
    $('#projSave').addEventListener('click', () => saveProject(false));
  }

  // ------------------------------------------------------------------ theme panel
  function isBuiltin(name) { return !!THEME_PRESETS[name]; }
  function themeModified() {
    const ref = getPreset(S.theme.base);
    if (!ref) return true;
    return JSON.stringify([S.theme.colors, S.theme.fonts, S.theme.sizes, S.theme.look || 'classic', !!S.theme.sysAccent]) !== JSON.stringify([ref.colors, ref.fonts, ref.sizes, ref.look || 'classic', !!ref.sysAccent]);
  }

  function buildThemePanel() {
    const colors = $('#themeColors');
    colors.innerHTML = '';
    for (const [key, label] of COLOR_FIELDS) {
      const row = document.createElement('div');
      row.className = 'colorrow';
      row.innerHTML = `<span>${esc(label)}</span><input type="color" data-ck="${key}" aria-label="${esc(label)}"><input type="text" data-ct="${key}" maxlength="7" spellcheck="false" aria-label="${esc(label)} hex">`;
      colors.appendChild(row);
    }
    colors.addEventListener('input', (e) => {
      const k = e.target.dataset.ck;
      if (!k) return;
      S.theme.colors[k] = e.target.value.toLowerCase();
      themeChanged();
    });
    colors.addEventListener('change', (e) => {
      const k = e.target.dataset.ct;
      if (!k) return;
      let v = e.target.value.trim();
      if (!v.startsWith('#')) v = '#' + v;
      if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v.slice(1).split('').map((c) => c + c).join('');
      if (!HEX.test(v)) { setStatus('Colours are written like #1a2b3c', 'err'); refreshThemePanel(); return; }
      S.theme.colors[k] = v.toLowerCase();
      themeChanged();
    });

    const fonts = $('#themeFonts');
    fonts.innerHTML = '';
    for (const [key, label] of FONT_FIELDS) {
      const d = document.createElement('div');
      d.className = 'fontrow';
      d.innerHTML = `<label>${esc(label)}<input type="text" list="fontList" data-fk="${key}" spellcheck="false" placeholder="Type or pick a font name"></label>`;
      fonts.appendChild(d);
    }
    fonts.addEventListener('change', (e) => {
      const k = e.target.dataset.fk;
      if (!k) return;
      const v = e.target.value.replace(/["\\]/g, '').trim();
      if (!v) { refreshThemePanel(); return; }
      S.theme.fonts[k] = v;
      themeChanged();
    });
    fonts.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.fk) e.target.blur(); });

    const sizes = $('#themeSizes');
    sizes.innerHTML = '';
    for (const [key, label, unit, lo, hi, step] of SIZE_FIELDS) {
      const d = document.createElement('div');
      d.className = 'sliderrow';
      d.innerHTML = `<span>${esc(label)}</span><input type="range" min="${lo}" max="${hi}" step="${step}" data-sk="${key}" aria-label="${esc(label)}"><output data-so="${key}">0${unit}</output>`;
      sizes.appendChild(d);
    }
    sizes.addEventListener('input', (e) => {
      const k = e.target.dataset.sk;
      if (!k) return;
      S.theme.sizes[k] = Number(e.target.value);
      themeChanged();
    });

    const lk = $('#themeLook');
    lk.innerHTML = Object.keys(LOOKS).map((k) => `<option value="${k}">${esc(LOOKS[k])}</option>`).join('');
    lk.addEventListener('change', (e) => { if (e.isTrusted) S.ui.lookPicked = true; S.theme.look = LOOKS[lk.value] ? lk.value : 'classic'; themeChanged(); });
    $('#themeBackdrop').addEventListener('change', (e) => { S.ui.backdrop = e.target.value === 'acrylic' ? 'acrylic' : 'mica'; saveUiSoon(); applyTheme(S.theme); });
    $('#themeSysAccent').addEventListener('change', (e) => { S.theme.sysAccent = e.target.checked; themeChanged(); });

    const dl = $('#fontList');
    dl.innerHTML = COMMON_FONTS.map((f) => `<option value="${esc(f)}"></option>`).join('');
  }

  function themeChanged() {
    applyTheme(S.theme);
    refreshThemePanel();
    scheduleSave();
  }

  function refreshThemePanel() {
    const t = S.theme;
    for (const [key] of COLOR_FIELDS) {
      const c = $(`[data-ck="${key}"]`), h = $(`[data-ct="${key}"]`);
      if (c && document.activeElement !== c) c.value = t.colors[key];
      if (h && document.activeElement !== h) h.value = t.colors[key];
    }
    for (const [key] of FONT_FIELDS) { const el = $(`[data-fk="${key}"]`); if (el && document.activeElement !== el) el.value = t.fonts[key]; }
    for (const [key, , unit] of SIZE_FIELDS) {
      const s = $(`[data-sk="${key}"]`), o = $(`[data-so="${key}"]`);
      if (s && document.activeElement !== s) s.value = t.sizes[key];
      if (o) o.textContent = t.sizes[key] + unit;
    }
    $('#themeLook').value = LOOKS[t.look] ? t.look : 'classic';
    $('#themeSysAccent').checked = !!t.sysAccent;
    $('#themeSysAccentRow').classList.toggle('hidden', !SYS.accent);
    $('#themeBackdrop').value = S.ui.backdrop === 'acrylic' ? 'acrylic' : 'mica';
    $('#themeBackdropRow').classList.toggle('hidden', t.look !== 'win11');
    const sel = $('#themePreset');
    const mod = themeModified();
    sel.innerHTML = '';
    const add = (parent, value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; parent.appendChild(o); };
    if (mod) add(sel, 'cur', `${t.base} (modified)`);
    const g1 = document.createElement('optgroup'); g1.label = 'Built-in';
    Object.keys(THEME_PRESETS).forEach((n) => add(g1, 'p:' + n, n));
    sel.appendChild(g1);
    if (S.themes.length) {
      const g2 = document.createElement('optgroup'); g2.label = 'My themes';
      S.themes.forEach((th) => add(g2, 'c:' + th.name, th.name));
      sel.appendChild(g2);
    }
    sel.value = mod ? 'cur' : (isBuiltin(t.base) ? 'p:' + t.base : 'c:' + t.base);
    const custom = S.themes.some((th) => th.name === t.base);
    $('#themeDelete').disabled = !custom;
    $('#themeReset').disabled = !mod;
    if (document.activeElement !== $('#themeName')) $('#themeName').value = '';
    $('#themeName').placeholder = custom ? `Save as… (currently “${t.base}”)` : 'Name your custom theme';
  }

  function setThemeFrom(name, source) {
    S.theme = { base: name, look: source.look || 'classic', sysAccent: !!source.sysAccent, colors: Object.assign({}, source.colors), fonts: Object.assign({}, source.fonts), sizes: Object.assign({}, source.sizes) };
    themeChanged();
  }

  function openTheme() { $('#themePanel').classList.add('open'); $('#themePanel').setAttribute('aria-hidden', 'false'); refreshThemePanel(); }
  function closeTheme() { $('#themePanel').classList.remove('open'); $('#themePanel').setAttribute('aria-hidden', 'true'); }

  function initThemePanel() {
    buildThemePanel();
    $('#themeClose').addEventListener('click', closeTheme);

    $('#themePreset').addEventListener('change', (e) => {
      const v = e.target.value;
      if (e.isTrusted) S.ui.lookPicked = true;      // a look picked by hand wins over the platform default
      if (v === 'cur') return;
      const name = v.slice(2);
      const src = getPreset(name);
      if (src) setThemeFrom(name, src);
    });
    $('#themeReset').addEventListener('click', () => {
      const ref = getPreset(S.theme.base) || THEME_PRESETS[DEFAULT_PRESET];
      setThemeFrom(getPreset(S.theme.base) ? S.theme.base : DEFAULT_PRESET, ref);
    });
    $('#themeSave').addEventListener('click', () => {
      let name = $('#themeName').value.trim();
      if (!name) { const cur = S.themes.find((th) => th.name === S.theme.base); name = cur ? cur.name : ''; }
      if (!name) { setStatus('Type a name for your theme first', 'warn'); $('#themeName').focus(); return; }
      if (isBuiltin(name)) { setStatus(`“${name}” is a built-in theme — choose another name`, 'warn'); return; }
      const entry = { name, look: S.theme.look || 'classic', sysAccent: !!S.theme.sysAccent, colors: Object.assign({}, S.theme.colors), fonts: Object.assign({}, S.theme.fonts), sizes: Object.assign({}, S.theme.sizes) };
      const i = S.themes.findIndex((th) => th.name === name);
      if (i >= 0) S.themes[i] = entry; else S.themes.push(entry);
      S.theme.base = name;
      refreshThemePanel();
      scheduleSave();
      setStatus(`Saved theme “${name}”`);
    });
    $('#themeName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); $('#themeSave').click(); } });     // Enter in the name box saves too
    $('#themeDelete').addEventListener('click', async () => {
      const name = S.theme.base;
      if (!S.themes.some((th) => th.name === name)) return;
      const c = await askChoice('Delete theme', `Delete the saved theme “${name}”? The look stays as it is now.`, [{ label: 'Delete', value: 'yes', primary: true }, { label: 'Cancel', value: 'cancel' }]);
      if (c !== 'yes') return;
      S.themes = S.themes.filter((th) => th.name !== name);
      S.theme.base = DEFAULT_PRESET;
      refreshThemePanel();
      scheduleSave();
    });
    $('#themeExport').addEventListener('click', async () => {
      const name = S.theme.base;
      const ok = await window.native.jsonSave({
        title: 'Export theme', defaultName: `${name}.theme.json`,
        json: JSON.stringify({ app: 'timecode-station', kind: 'theme', version: 1, name, theme: { look: S.theme.look || 'classic', sysAccent: !!S.theme.sysAccent, colors: S.theme.colors, fonts: S.theme.fonts, sizes: S.theme.sizes } }, null, 2)
      });
      if (ok) setStatus('Theme exported');
    });
    $('#themeImport').addEventListener('click', async () => {
      const txt = await window.native.jsonOpen({ title: 'Import theme' });
      if (!txt) return;
      try {
        const data = JSON.parse(txt);
        if (!isObj(data) || data.kind !== 'theme' || !isObj(data.theme)) throw new Error('not a Show Captain theme file');
        const name = String(data.name || 'Imported theme').trim().slice(0, 40) || 'Imported theme';
        const clean = sanitizeTheme(data.theme);
        const entry = { name: isBuiltin(name) ? name + ' (imported)' : name, colors: clean.colors, fonts: clean.fonts, sizes: clean.sizes };
        const i = S.themes.findIndex((th) => th.name === entry.name);
        if (i >= 0) S.themes[i] = entry; else S.themes.push(entry);
        setThemeFrom(entry.name, entry);
        setStatus(`Imported theme “${entry.name}”`);
      } catch (err) { setStatus('Could not import theme: ' + err.message, 'err'); }
    });
    $('#fontScan').addEventListener('click', async () => {
      const msg = $('#fontScanMsg');
      if (!window.queryLocalFonts) { msg.textContent = 'Not available here — just type a font name.'; return; }
      try {
        const list = await window.queryLocalFonts();
        const fams = Array.from(new Set(list.map((f) => f.family))).sort((a, b) => a.localeCompare(b));
        $('#fontList').innerHTML = fams.map((f) => `<option value="${esc(f)}"></option>`).join('');
        msg.textContent = `${fams.length} fonts loaded — click a font box to choose.`;
      } catch (err) { msg.textContent = 'Could not read installed fonts (' + err.message + '). Type a name instead.'; }
    });
  }

  // ------------------------------------------------------------------ floating mini window
  function miniLabel() {
    const st = document.body.dataset.state;
    if (E.active) return `${E.active.label} · ${E.rate.label}`;
    return st === 'stopped' ? `Ready · ${E.rate.label}` : E.rate.label;
  }
  // The timecode is only shown while a timecode view is in use (TC Timeline) or timecode is actually running; in Surface, idle, it is hidden
  function tcShown() { return (S.ui.page === 'main' && !E.schedView) || document.body.dataset.state !== 'stopped'; }
  function applyTcVis() {
    document.body.classList.toggle('notc', !tcShown());
    pushMini();
  }
  function pushMini(force) {
    if (!E.miniOpen) return;
    const p = { tc: $('#tcDisplay').textContent, state: document.body.dataset.state, label: miniLabel(), idle: !tcShown() };
    const key = p.tc + '|' + p.state + '|' + p.label + '|' + p.idle;
    if (!force && key === E.miniKey) return;
    E.miniKey = key;
    window.native.miniState(p);
  }
  function pushMiniTheme() {
    window.native.miniTheme({ vars: themeVars(S.theme), scheme: schemeOf(S.theme), look: LOOKS[S.theme.look] ? S.theme.look : 'classic' });
  }
  function initMini() {
    const btn = $('#miniBtn');
    btn.addEventListener('click', () => {
      if (E.miniOpen) { S.ui.miniKeep = false; window.native.miniClose(); }
      else { S.ui.miniKeep = true; window.native.miniOpen(); }
      scheduleSave();
    });
    window.native.onMiniStatus((s) => {
      E.miniOpen = !!s.open;
      btn.classList.toggle('on', E.miniOpen);
      btn.textContent = E.miniOpen ? 'Close mini window' : 'Mini window';
      if (s.open) { E.miniKey = ''; }
      if (!s.open && s.by === 'user') { S.ui.miniKeep = false; scheduleSave(); }
    });
    window.native.onMiniCmd((cmd) => {
      if (cmd === 'ready') { pushMiniTheme(); pushMini(true); }
      else if (cmd === 'play') playManual();
      else if (cmd === 'pause') pauseNow();
      else if (cmd === 'stop') stopNow();
      else if (cmd === 'toggle') togglePause();
    });
    miniAutoCfg();
    if (S.ui.miniKeep) window.native.miniOpen();
  }

  // ------------------------------------------------------------------ boot

  // Windows 11 is the default look: new installs, and untouched "Producer Dark" / "Amber Night" users, move to it once
  // (dark or light like Windows itself); anything the user picked or changed is left alone.
  function w11Default(saved) {
    const light = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    const ref = THEME_PRESETS[S.theme.base], same = ref && JSON.stringify(S.theme.colors) === JSON.stringify(ref.colors);
    if (IS_MAC && !S.ui.macdefault) {           // once per Mac: untouched themes (the old default included) move to the macOS look; own themes stay
      S.ui.macdefault = true; S.ui.w11default = true;
      if (!(saved && saved.theme) || (same && ['Producer Dark', 'Amber Night', 'Windows 11 Dark', 'Windows 11 Light'].includes(S.theme.base))) {
        const name = 'macOS ' + (light ? 'Light' : 'Dark');
        S.theme = Object.assign({ base: name }, cloneTheme(THEME_PRESETS[name]));
      }
      return;
    }
    if (S.ui.w11default) return;
    S.ui.w11default = true;
    if (saved && saved.theme && !(same && ['Producer Dark', 'Amber Night'].includes(S.theme.base))) return;
    const name = 'Windows 11 ' + (light ? 'Light' : 'Dark');
    S.theme = Object.assign({ base: name }, cloneTheme(THEME_PRESETS[name]));
  }
  (async function init() {
    E.loading = true;
    try { for (const m of await window.native.deckModels()) DECK_MODELS.set(m.id, m); } catch (_) { /* Stream Deck layouts unavailable */ }
    const saved = await window.native.loadSettings();
    S = buildState(saved);
    // first launch of the Producer layout: move untouched "Amber Night" users to the matching Producer look
    if (saved && saved.layoutV !== 2 && S.theme.base === 'Amber Night' && JSON.stringify(S.theme.colors) === JSON.stringify(THEME_PRESETS['Amber Night'].colors)) {
      S.theme = Object.assign({ base: 'Producer Dark' }, cloneTheme(THEME_PRESETS['Producer Dark']));
    }
    w11Default(saved);
    E.rate = RATES[S.rateKey];
    applyTheme(S.theme);
    if (window.native.getAccent) {           // Windows accent colour, for the Windows 11 look (follows changes in Windows settings)
      const useAccent = (c) => { const v = typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : ''; if (v === SYS.accent) return; SYS.accent = v; applyTheme(S.theme); if ($('#themePanel').classList.contains('open')) refreshThemePanel(); };
      window.native.getAccent().then(useAccent).catch(() => {});
      window.native.onAccent(useAccent);
    }
    window.native.onUdpError((m) => setStatus(m, 'err'));
    if (window.native.onAppWarn) window.native.onAppWarn((m) => setStatus(m, 'err'));
    if (window.native.onUpdateFound) window.native.onUpdateFound((r) => setStatus('Show Captain ' + r.version + ' is available: Help ▸ Check for updates', 'ok'));
    window.native.onChaseTc((t) => chaseIn(t, 0, ART_FPS[t.type & 3]));
    window.native.onChaseError((m) => { setStatus(m, 'err'); chaseShow(m); });

    initControls();
    initTcInputs();
    initProjectUi();
    if (!ENGINE && window.native.launchTakeOpen) window.native.launchTakeOpen().then((p) => { if (p !== null && p !== undefined) setTimeout(() => openProject(p), 600); }).catch(() => {});      // picked on the start screen
    initMenus();
    initSplitters();
    { const setOff = (k, v) => () => { S.ui[k] = v; applyLayout(); saveUiSoon(); };
      $('#fireLHide').addEventListener('click', setOff('fireLOff', 1)); $('#fireLTab').addEventListener('click', setOff('fireLOff', 0));
      $('#fireRHide').addEventListener('click', setOff('fireROff', 1)); $('#fireRTab').addEventListener('click', setOff('fireROff', 0)); }
    applyLayout();
    LAY = SCLayouts.attach({
      group: 'main', keys: ['leftW', 'rightW', 'tlH', 'headW', 'fireL', 'fireR', 'fireLOff', 'fireROff'],
      ui: () => S.ui, store: () => S.layouts, list: $('#layoutList'),
      apply: () => { applyLayout(); queueTimeline(); }, changed: () => saveUiSoon(), status: (m) => setStatus(m),
    });
    initTimeline();
    initMarkerPane();
    initFire();
    initDevices();
    if (window.native.onCompEvent) { window.native.onCompEvent(compOnEvent); compPush(); }
    initSchedule();
    {   // wide windows: Schedule / Edit / Show / Always on top / Stream Deck / Remote sit on the right of the Save / Mini window / Devices row (under the state badge); narrower ones keep them in the Surface toolbar
      const tools = document.querySelector('.fire-dock .fh-right'), dockHead = document.querySelector('.fire-dock > .dock-head'), right = document.querySelector('.toolbar-bar'), mq = window.matchMedia('(min-width: 1000px)');
      const place = () => { if (!tools || !dockHead || !right) return; if (mq.matches) right.insertBefore(tools, $('#tbTc')); else dockHead.appendChild(tools); };
      place(); mq.addEventListener('change', place);
    }
    if (new URLSearchParams(location.search).get('test') === '1') window.__sc = { tlOpen, tlAdd, tlDuplicate, tlDelete, tlMove, cueCopyTo, cueCopy, cuePaste, markerCopy, markerPaste, renderList, marquee, doUndo, get HIST() { return HIST; }, cueAction, addCue, deleteFireItem, devChanged, paintGuides, clearGuides, fireAlign, fireAlignUndo, get fireMulti() { return fireMulti; }, set fireMulti(v) { fireMulti = v; }, get fireSel() { return fireSel; }, set fireSel(v) { fireSel = v; }, fireZoomTo, fireFit, get fireZoom() { return fireZoom; }, syncListSel, LV, setListView, listView, layerEntries, get S() { return S; }, get selected() { return selected; }, get selMk() { return selMk; }, mkSet, chaseIn, chaseSpecAt, setMode, onMtcIn, selectMarkersRight, tlToPlayhead, deselectAll, fitMarkers, setTod, sendOff, outPos, execStep, expandDeviceStep, mediaPresetErrors: () => BUILTIN_PRESETS.filter((g) => /^(vMix|Millumin|StageWall|Kommander)/.test(g.group)).flatMap((g) => g.items.flatMap((it) => (it.steps || [it.step]).filter((st) => st.type !== 'wait').map((st) => { try { if (st.type === 'vmix') vmixLine(st); else if (st.type === 'kommander') komMsg(st); else if (st.type === 'stagewall') stwMsgs(st); else milMsgs(st); return null; } catch (e) { return `${g.group} · ${it.name}: ${e.message}`; } }))).filter(Boolean), vmixLine, milMsgs, stwMsgs, komMsg, cleanDevices, audioPresetErrors: () => AUDIO_PRESETS.flatMap((g) => g.items.map((it) => { try { auLine(it.step); return null; } catch (e) { return `${g.group} · ${it.name}: ${e.message}`; } })).filter(Boolean), lightingPresetErrors: () => LIGHTING_PRESETS.flatMap((g) => g.items.map((it) => { try { lxLine(it.step); return null; } catch (e) { return `${g.group} · ${it.name}: ${e.message}`; } })).filter(Boolean), sliderSend, runMarker, addMarker, handleEnd, cueSpec, tlStatus, keyView, deckTlRefresh, get WO() { return WO; }, renderFire, openDevices, fireItem, fireButton, fireMacro, addFireItem, addDeckItem, goPage, firePageAct, setFrameRatio, setGrid, remoteLayoutPayload, curPage, addMedia, loadFonts, isSymbolFont, pageInspHtml, gcMedia, mediaUrl, setPage, miniAutoCfg, onDeckInput, deckBindings, deckPageOp, dpgOf, dkeys, deckKeyPress, cleanDeck, deckGoPage, queueRemoteLayout, get E() { return E; }, DECK_MODELS, get TL() { return TL; }, zoomAt, trackW, renderTimeline, tlRange, openSchedule, schedNew, schedZoom, schedGoNow, schedDelete, schedUndo, selIds, schedCopy, schedPaste, schedDuplicate, get SV() { return SV; }, schedTick, schedSetOn, renderSchedule, get schedLog() { return E.schedLog || []; }, SCSched, withToggleValue, toggleSuited, openDefaults, compSyncNow, compPresetGroups, stepFieldsHtml, cleanStep, get COMP() { return COMP; }, dmPrintData, set presetAll(v) { presetAllGear = !!v; } };   // automated tests only (--sc-test)
    initRemote();
    initDecks();
    initThemePanel();
    if (!ENGINE) initMini();
    E.nets = await window.native.listNets();
    if (!ENGINE) { await fetchAudioDevices(true); await initMIDI(); }
    rebuildDeviceSelects();
    bindAll();
    initCueTable();
    syncUiFromState();
    if (!ENGINE) { worker.postMessage('start'); SCTcSend.start(); }
    if (window.native.onWinSeen) window.native.onWinSeen((v) => { E.winSeen = v; bgVidSeen(); });
    fitTimeline();
    setPage(VIEW === 'panel' ? 'fire' : VIEW === 'timeline' ? 'main' : S.ui.page);
    if (VIEW === 'schedule' && !ENGINE) openSchedule();      // "Start in" Schedule
    if (ENGINE) { E.remote = { ok: true, urls: [] }; window.native.remoteLayout(remoteLayoutPayload()); monKick(); }   // main already serves the remote
    else if (S.remote.on) await applyRemote(); else renderRemotePanel();
    E.loading = false;
    setStatus('Ready');
    requestAnimationFrame(() => requestAnimationFrame(() => { if (window.native.uiReady) window.native.uiReady(); }));      // the first page is drawn: the window may show now
  })();
})();
