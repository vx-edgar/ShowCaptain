'use strict';
/* Show Captain (Basic mode) — renderer, from v1.1.0.
 * One master clock (native or following an audio file) drives every output:
 *   LTC (AudioWorklet), MIDI Timecode (Web MIDI, look-ahead scheduled), Art-Net / OSC / UDP (via main process).
 * Plus: cue list with F1–F12 hotkeys, Ctrl+wheel / arrow editing of timecode fields, theme editor, project files.
 */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const RATES = TC.RATES;
  // TC Cue-only test build: Surface / TC Timeline are switched off.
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
    // macOS look: the default on a Mac (same presets as the Surface / Timeline renderer)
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
    st.fontSize = t.sizes.ui + 'px';
    st.colorScheme = schemeOf(t);
    applyLook(t);
    if (typeof E !== 'undefined' && E.miniOpen) pushMiniTheme();
  }
  // Look: classic, or Windows 11 (Fluent controls + Mica / Acrylic backdrop that takes its tint from the wallpaper)
  let lookKey = '';
  const lookOf = (t) => (LOOKS[t.look] ? t.look : 'classic');
  function applyLook(t) {
    const de = document.documentElement, look = lookOf(t), scheme = schemeOf(t);
    de.dataset.ui = look === 'mac' ? 'win11' : look; de.dataset.scheme = scheme;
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
      offset: { sign: '+', tc: '00:00:00:00' }   // send offset: shifts the time sent on every output (00:00:00:00 = as it is)
    },
    cues: [
      { name: 'Pre-show', mode: 'native', start: '00:59:50:00', end: '01:00:00:00', onEnd: 'next', file: null, dur: 0 },
      { name: 'Act 1', mode: 'native', start: '01:00:00:00', end: '01:10:00:00', onEnd: 'stop', file: null, dur: 0 }
    ],
    theme: Object.assign({ base: DEFAULT_PRESET }, cloneTheme(THEME_PRESETS[DEFAULT_PRESET])),
    // --- app-wide (never stored inside a project) ---
    themes: [],                         // saved custom themes
    ui: { themeFromProject: true, floatAuto: true, miniKeep: false, backdrop: 'mica', w11default: false, macdefault: false, lookPicked: false, outW: 0, clockH: 0, srcH: 0, leftW: 0, rightW: 0, tlH: 0, headW: 0, fireL: 0, fireR: 0, fireLOff: 0, fireROff: 0 },
    layouts: SCLayouts.empty(),         // pane layout presets (also saved in the project)
    recent: [],                         // recent project files
    project: { name: 'Untitled', path: '', dirty: false }
  });
  let S = DEFAULTS();
  let selected = 0;

  const E = {
    rate: RATES['25'],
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
    miniKey: ''
  };

  // ------------------------------------------------------------------ helpers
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

  // ---- Audio file playlist: the files to play, in order; only ticked ones play. Older projects: their one file becomes the list.
  function plClean(m, r) {
    const list = (Array.isArray(m.playlist) ? m.playlist : []).filter((x) => isObj(x) && typeof x.path === 'string' && x.path).slice(0, 500)
      .map((x) => ({ path: x.path, name: String(x.name || x.path.split(/[\\/]/).pop()), dur: Number(x.dur) > 0 ? Number(x.dur) : 0, on: x.on !== false, start: softFormat(String(x.start || m.fileStart || '00:00:00:00'), r) }));
    if (!list.length && m.file && m.file.path) list.push({ path: m.file.path, name: String(m.file.name || m.file.path), dur: Number(m.dur) || 0, on: true, start: softFormat(String(m.fileStart || '00:00:00:00'), r) });
    m.playlist = list;
    m.plIdx = clamp(Math.round(Number(m.plIdx) || 0), 0, Math.max(0, list.length - 1));
    m.plPos = Math.max(0, Number(m.plPos) || 0);
    m.plAuto = m.plAuto !== false;
    plMirror(m);
  }
  // file / dur / fileStart always describe the selected playlist file (TC Timeline's Audio file source reads them)
  function plMirror(m) {
    const cur = m.playlist[m.plIdx];
    m.file = cur ? { path: cur.path, name: cur.name } : null;
    m.dur = cur ? cur.dur : 0;
    if (cur) m.fileStart = cur.start;
  }

  function cleanCue(c, r) {
    r = r || E.rate;
    return {
      name: String((c && c.name) ?? ''),
      mode: c && c.mode === 'file' ? 'file' : 'native',
      start: softFormat(String((c && c.start) ?? '00:00:00:00'), r),
      end: c && c.end ? softFormat(String(c.end), r) : '',
      onEnd: c && ['stop', 'next', 'loop', 'goto'].includes(c.onEnd) ? c.onEnd : 'stop',
      gotoCue: Math.max(0, Math.min(9999, Math.round(Number(c && c.gotoCue) || 0))),     // "At end: go to cue #" (1-based, any cue in the list)
      file: c && c.file && c.file.path ? { path: String(c.file.path), name: String(c.file.name || c.file.path) } : null,
      dur: Number(c && c.dur) || 0,
      // Advanced-mode fields: not used here, carried through untouched so saving in Basic never loses them
      id: c && typeof c.id === 'string' && c.id ? c.id.slice(0, 24) : 'c' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4),
      ...(c && Array.isArray(c.markers) && c.markers.length ? { markers: c.markers } : {})
    };
  }

  // ------------------------------------------------------------------ persistence: session + projects
  function projectPayload() {
    const { rateKey, manual, fileDeviceId, fileDeviceLabel, fileVolume, fileTrimMs, out, cues, theme } = S;
    const p = { rateKey, manual, fileDeviceId, fileDeviceLabel, fileVolume, fileTrimMs, out, cues, theme, selected };
    if (S.fire !== undefined) p.fire = S.fire;            // Advanced Fire page, kept as-is
    if (S.devices !== undefined) p.devices = S.devices;   // Advanced Devices settings, kept as-is
    if (S.timelines !== undefined) { p.timelines = S.timelines; p.tlActive = S.tlActive; }   // TC Timeline's timelines, kept as-is ("cues" is the open one)
    p.layouts = S.layouts;
    return p;
  }
  function sessionPayload() {
    return Object.assign(projectPayload(), { themes: S.themes, ui: S.ui, recent: S.recent, project: S.project });
  }

  let saveTimer = null;
  function scheduleSave() {
    if (HIST && !E.loading) HIST.note();
    if (!E.loading && !S.project.dirty) { S.project.dirty = true; updateProjectUi(); }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }
  function saveNow() { window.native.saveSettings(JSON.stringify(sessionPayload())); }
  window.addEventListener('beforeunload', saveNow);

  // ------------------------------------------------------------------ undo / redo (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z) — renderer/undo.js
  // TC Cue: the cue list (names, times, at-end, files, order, added / deleted cues) and the frame rate. Output settings are left out on purpose.
  const HIST = window.SCUndo ? SCUndo.create({
    capture: () => ({ cues: JSON.stringify(S.cues), rate: S.rateKey, pl: JSON.stringify(S.manual.playlist) }),
    restore: (snap) => {
      S.cues.splice(0, S.cues.length, ...JSON.parse(snap.cues));
      if (snap.pl && snap.pl !== JSON.stringify(S.manual.playlist)) { S.manual.playlist = JSON.parse(snap.pl); S.manual.plIdx = clamp(S.manual.plIdx, 0, Math.max(0, S.manual.playlist.length - 1)); plMirror(S.manual); writeEl($('[data-bind="manual.fileStart"]'), S.manual.fileStart); renderPlaylist(); if (!E.active) showIdle(); }
      if (RATES[snap.rate] && snap.rate !== S.rateKey) setRate(snap.rate);   // the cue times above already match it
      selected = Math.max(0, Math.min(selected, S.cues.length - 1));
      renderCues(); scheduleSave();
    },
    names: { cues: 'Cue list', rate: 'Frame rate', pl: 'Playlist' }
  }) : null;
  function undoLabel(l) { if (HIST) HIST.label(l); }
  function doUndo(redo) {
    if (!HIST || $('.modal-back')) return false;
    const lbl = redo ? HIST.redo() : HIST.undo();
    if (lbl == null) { setStatus(redo ? 'Nothing to redo' : 'Nothing to undo'); return false; }
    setStatus(`${redo ? 'Redone' : 'Undone'}: ${lbl}${redo ? '' : ' · Ctrl+Y to redo'}`);
    return true;
  }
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
    plClean(fresh.manual, r);
    fresh.theme = sanitizeTheme(obj.theme);
    fresh.layouts = SCLayouts.clean(obj.layouts);
    if (isObj(obj.fire)) fresh.fire = obj.fire;          // Advanced Fire page, kept as-is
    if (isObj(obj.devices)) fresh.devices = obj.devices; // Advanced Devices settings, kept as-is
    if (Array.isArray(obj.timelines) && typeof obj.tlActive === 'string') { fresh.timelines = obj.timelines; fresh.tlActive = obj.tlActive; }   // TC Timeline's timelines, kept as-is
    if (Array.isArray(obj.themes)) {
      fresh.themes = obj.themes.filter((t) => isObj(t) && typeof t.name === 'string' && t.name.trim())
        .map((t) => Object.assign({ name: t.name.trim() }, sanitizeTheme(t), { base: undefined })).map((t) => { delete t.base; return t; });
    }
    if (Array.isArray(obj.recent)) fresh.recent = obj.recent.filter((x) => x && typeof x.path === 'string').slice(0, 10).map((x) => ({ path: x.path, name: String(x.name || x.path) }));
    if (typeof obj.selected === 'number') selected = clamp(obj.selected | 0, 0, Math.max(0, fresh.cues.length - 1));
    return fresh;
  }

  // ------------------------------------------------------------------ clock
  const clockPos = (now = performance.now()) => (E.clock.running ? E.clock.p0 + (now - E.clock.t0) / 1000 : E.clock.p0);
  function clockSet(pos, running) { E.clock.p0 = pos; E.clock.t0 = performance.now(); E.clock.running = running; }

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
    try { E.audioDevs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput'); } catch (_) { E.audioDevs = []; }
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
  const encoder = new TextEncoder();
  function sendFrameOutputs(t, frame) {
    const r = E.rate;
    const o = S.out;
    if (o.artnet.on) window.native.udpSend({ kind: 'artnet', local: o.artnet.local, host: o.artnet.host, port: o.artnet.port, data: TC.artTimeCode(t, r) });
    if (o.osc.on) {
      let args;
      switch (o.osc.fmt) {
        case 'ints': args = [{ t: 'i', v: t.h }, { t: 'i', v: t.m }, { t: 'i', v: t.s }, { t: 'i', v: t.f }]; break;
        case 'frames': args = [{ t: 'i', v: frame }]; break;
        case 'seconds': args = [{ t: 'f', v: frame / r.fps }]; break;
        default: args = [{ t: 's', v: TC.formatTC(t, r) }];
      }
      const addr = o.osc.address.startsWith('/') ? o.osc.address : '/' + o.osc.address;
      window.native.udpSend({ kind: 'osc', local: '', host: o.osc.host, port: o.osc.port, data: TC.oscMessage(addr, args) });
    }
    if (o.udp.on) {
      const txt = TC.formatTC(t, r);
      const body = o.udp.fmt === 'json'
        ? JSON.stringify({ timecode: txt, h: t.h, m: t.m, s: t.s, f: t.f, frame, fps: r.fps, dropFrame: r.df }) + '\n'
        : o.udp.fmt === 'textnl' ? txt + '\r\n' : txt;
      window.native.udpSend({ kind: 'udp', local: '', host: o.udp.host, port: o.udp.port, data: encoder.encode(body) });
    }
  }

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
    E.lastFrame = -1;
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
      return { kind: 'manual', mode: 'native', startFrame: sf, endFrame: null, label: 'Manual · Native generator' };
    }
    if (!m.playlist.length) throw new Error('Add an audio file to the playlist first');
    let k = m.plIdx;
    if (!m.playlist[k] || !m.playlist[k].on) { k = plNext(k - 1); if (k < 0) throw new Error('Tick at least one file in the playlist'); plSelect(k); }
    const cur = m.playlist[k];
    const sf = TC.parseToFrames(cur.start, r);
    if (sf == null) throw new Error('File start timecode is not valid for ' + r.label);
    const from = cur.dur && m.plPos >= cur.dur - 0.05 ? 0 : m.plPos;            // stopped at the very end: start again
    const n = m.playlist.filter((x) => x.on).length, pos = m.playlist.slice(0, k + 1).filter((x) => x.on).length;
    return { kind: 'manual', mode: 'file', startFrame: sf, endFrame: null, file: { path: cur.path, name: cur.name }, plIdx: k, from, label: `Manual · ${cur.name}${n > 1 ? ` (${pos} of ${n})` : ''}` };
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
    return { kind: 'cue', index: i, mode: c.mode, startFrame: sf, endFrame: ef, file: c.file, onEnd: c.onEnd, gotoCue: c.gotoCue, label: `Cue ${i + 1} · ${c.name || 'untitled'}` };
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
        if (spec.from > 0 && spec.from < a.duration) { try { a.currentTime = spec.from; } catch (_) { /* ignore */ } }   // playlist: continue where it stopped
        if (spec.plIdx != null) { const it = S.manual.playlist[spec.plIdx]; if (it && isFinite(a.duration) && Math.abs((it.dur || 0) - a.duration) > 0.05) { it.dur = a.duration; plMirror(S.manual); } }
        await a.play();
        clockSet(spec.startPos + a.currentTime + S.fileTrimMs / 1000, true);
      } else {
        clockSet(spec.startPos, true);
      }
      E.active = spec;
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
    if (E.active && E.active.plIdx != null) {   // playlist: a run that ended by itself keeps its place in the file; Stop sends it back to the file start
      const a = E.active, p = Math.max(0, Math.min(clockPos(), isFinite(a.endPos) ? a.endPos : Infinity));
      S.manual.plPos = atEnd === true && a.plIdx === S.manual.plIdx ? Math.max(0, p - a.startPos - S.fileTrimMs / 1000) : 0;
      scheduleSave();
    } else if (atEnd === true && E.active && !E.active.tod) {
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
    refreshState();
    showIdle();
  }

  function pauseNow() {
    if (!E.active || !E.clock.running) return;
    if (E.active.tod) { todBlock(); return; }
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

  // ---- Time of day: a toggle. While on, the clock follows this PC's clock (atomic-clock corrected) and overrides every cue.
  const todSec = () => { const d = new Date(Date.now() + (E.ntpOffsetMs || 0)); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
  function todBlock() {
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
      else if (a.plIdx != null && S.manual.plAuto && plNext(a.plIdx) > a.plIdx) { plSelect(plNext(a.plIdx)); await begin(manualSpec()); }   // playlist: the next ticked file
      else if (a.plIdx != null) { stopNow(true); const f = plNext(-1); if (f >= 0) plSelect(f); setStatus(S.manual.plAuto ? 'Playlist finished' : a.label + ' finished'); }
      else { stopNow(true); setStatus(a.label + ' finished'); }
    } catch (err) { setStatus(err.message, 'err'); stopNow(); }
    finally { ending = false; highlightCues(); }
  }

  function seekTo(pos) {
    const spec = E.active;
    if (!spec || spec.tod) return;
    const max = isFinite(spec.endPos) ? spec.endPos - 0.01 : Infinity;
    pos = Math.max(spec.startPos, Math.min(pos, max));
    if (E.audio) { try { E.audio.currentTime = Math.max(0, pos - spec.startPos - S.fileTrimMs / 1000); } catch (_) { /* ignore */ } }
    clockSet(pos, E.clock.running);
    if (E.clock.running) anchorOutputs();
  }

  // ------------------------------------------------------------------ main tick
  function tick() {
    if (E.busy) return;
    const now = performance.now();
    if (E.clock.running) {
      if (E.audio) syncToAudio(now);
      if (E.active && E.active.tod) syncToTod(now);
      const pos = clockPos(now);
      if (E.active && pos >= E.active.endPos) { handleEnd(); return; }
      showTcFrame(pos);                                           // clock display follows every frame, not the 40 ms UI tick (that made it stutter)
      const frame = Math.floor(outPos(pos) * E.rate.fps + 1e-9);   // what is sent (send offset included)
      if (frame !== E.lastFrame) {
        E.lastFrame = frame;
        sendFrameOutputs(TC.framesToTC(frame, E.rate), frame);
      }
      scheduleMtc(now, outPos(pos));
      if (S.out.ltc.on && E.ltcNode && now - E.ltcLastSync > 1000 && E.ltcRep && E.ltcRep.running) {
        const est = E.ltcRep.pos + (now - E.ltcRep.at) / 1000 * E.rate.fps;
        if (Math.abs(est - ltcX(pos)) > 1.0) ltcStart(pos);   // drifted by more than a frame: re-align
      }
    }
    if (now - E.lastUi > 40) { E.lastUi = now; updateUi(now); showSysClock(); if (E.miniOpen) pushMini(false); if (E.remoteOn) pushRemoteRun(false); }
  }

  // ------------------------------------------------------------------ UI updates
  let seeking = false;
  function showIdle() {
    const r = E.rate;
    const m = S.manual;
    const fr = (TC.parseToFrames(m.mode === 'native' ? m.start : m.fileStart, r) || 0) + (m.mode === 'file' ? Math.round((m.plPos || 0) * r.fps) : 0);
    E.shownFrame = -2;
    $('#tcDisplay').textContent = TC.framesToString(fr, r);
    $('#seek').disabled = true;
    $('#seek').value = 0;
    $('#seekCur').textContent = '0:00.00';
    $('#seekEnd').textContent = '—';
    $('#metaRemain').textContent = '';
    showOffset();
    $('#metaSource').textContent = m.mode === 'native' ? 'Manual · Native generator' : 'Manual · ' + (m.file ? m.file.name : 'no file');
    highlightCues();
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
    { const pk = E.active && E.active.plIdx != null ? E.active.plIdx : -1; if (pk !== refreshState.pk) { refreshState.pk = pk; renderPlaylist(); } }   // playlist: mark the file that plays
    if (window.native.runState && state !== refreshState.last) { refreshState.last = state; window.native.runState(state); }   // main keeps Windows awake while running
    $('#statePill').textContent = E.tod && E.active && E.active.tod ? 'TIME OF DAY' : state.toUpperCase();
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
    const tb = $('#cueBody');
    tb.innerHTML = '';
    if (!S.cues.length) {
      tb.innerHTML = '<tr><td colspan="10" class="empty">No cues yet — add one to build a show.</td></tr>';
      return;
    }
    S.cues.forEach((c, i) => {
      const tr = document.createElement('tr');
      tr.dataset.i = i;
      const len = cueLen(c);
      tr.innerHTML = `
        <td class="idx">${i + 1}</td>
        <td class="fk">${i < 12 ? `<kbd>F${i + 1}</kbd>` : ''}</td>
        <td><input type="text" data-f="name" value="${esc(c.name)}" spellcheck="false"></td>
        <td><select data-f="mode">
          <option value="native"${c.mode === 'native' ? ' selected' : ''}>Native</option>
          <option value="file"${c.mode === 'file' ? ' selected' : ''}>Audio file</option></select></td>
        <td><input class="tcin" data-f="start" value="${esc(c.start)}" spellcheck="false"></td>
        <td><input class="tcin" data-f="end" value="${esc(c.end)}" placeholder="${c.mode === 'file' ? 'file end' : 'open'}" spellcheck="false"></td>
        <td class="len${len.bad ? ' bad' : ''}">${esc(len.text)}</td>
        <td><select data-f="onEnd">
          <option value="stop"${c.onEnd === 'stop' ? ' selected' : ''}>Stop</option>
          <option value="next"${c.onEnd === 'next' ? ' selected' : ''}>Next cue</option>
          <option value="loop"${c.onEnd === 'loop' ? ' selected' : ''}>Loop</option>
          <option value="goto"${c.onEnd === 'goto' ? ' selected' : ''}>Go to cue #</option></select>
          <input type="number" class="num gonum" data-f="gotoCue" min="1" max="${S.cues.length}" value="${c.gotoCue || ''}" placeholder="#" title="Number of the cue to start when this one ends (any cue in the list)"${c.onEnd === 'goto' ? '' : ' hidden'}></td>
        <td class="filecell">${c.mode === 'file'
          ? `<button class="btn small" data-act="pick">${c.file ? 'Change' : 'Choose…'}</button><span title="${esc(c.file ? c.file.path : '')}">${esc(c.file ? c.file.name : 'no file')}</span>` : ''}</td>
        <td class="acts">
          <button class="btn gocue" data-act="go" title="Start this cue">GO</button>
          <button class="btn" data-act="up" title="Move up">↑</button>
          <button class="btn" data-act="down" title="Move down">↓</button>
          <button class="btn" data-act="dup" title="Duplicate">⧉</button>
          <button class="btn" data-act="del" title="Delete">✕</button>
        </td>`;
      tb.appendChild(tr);
    });
    highlightCues();
  }

  function highlightCues() {
    $$('#cueBody tr[data-i]').forEach((tr) => {
      const i = Number(tr.dataset.i);
      tr.classList.toggle('selected', i === selected);
      tr.classList.toggle('active', !!(E.active && E.active.kind === 'cue' && E.active.index === i));
    });
  }
  function scrollSelectedIntoView() {
    const tr = $(`#cueBody tr[data-i="${selected}"]`);
    if (tr) tr.scrollIntoView({ block: 'nearest' });
  }

  function updateLenCell(tr) {
    const c = S.cues[Number(tr.dataset.i)];
    const len = cueLen(c);
    const td = $('.len', tr);
    td.textContent = len.text;
    td.classList.toggle('bad', !!len.bad);
  }

  async function pickFileFor(setter) {
    const f = await window.native.openAudio();
    if (!f) return;
    const info = await window.native.fileInfo(f.path);
    const dur = info.exists ? await probeDuration(info.url) : 0;
    setter({ path: f.path, name: f.name }, dur);
    scheduleSave();
  }

  function initCueTable() {
    const tb = $('#cueBody');
    tb.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-i]');
      if (!tr) return;
      const i = Number(tr.dataset.i);
      if (!e.target.closest('input, select')) { selected = i; highlightCues(); }
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      selected = i;
      const act = btn.dataset.act;
      if (act === 'go') { await goCue(i); selected = i; highlightCues(); }
      else if (act === 'del') { S.cues.splice(i, 1); selected = Math.max(0, Math.min(selected, S.cues.length - 1)); renderCues(); scheduleSave(); }
      else if (act === 'dup') { const cp = JSON.parse(JSON.stringify(S.cues[i])); cp.id = 'c' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); S.cues.splice(i + 1, 0, cp); selected = i + 1; renderCues(); scheduleSave(); }
      else if (act === 'up' && i > 0) { [S.cues[i - 1], S.cues[i]] = [S.cues[i], S.cues[i - 1]]; selected = i - 1; renderCues(); scheduleSave(); }
      else if (act === 'down' && i < S.cues.length - 1) { [S.cues[i + 1], S.cues[i]] = [S.cues[i], S.cues[i + 1]]; selected = i + 1; renderCues(); scheduleSave(); }
      else if (act === 'pick') {
        await pickFileFor((file, dur) => { S.cues[i].file = file; S.cues[i].dur = dur; if (!S.cues[i].name || /^Cue \d+$/.test(S.cues[i].name)) S.cues[i].name = file.name.replace(/\.[^.]+$/, ''); renderCues(); });
      }
    });
    tb.addEventListener('input', (e) => {
      const f = e.target.dataset.f;
      if (f === 'name') { S.cues[Number(e.target.closest('tr').dataset.i)].name = e.target.value; scheduleSave(); }
    });
    tb.addEventListener('change', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      const tr = e.target.closest('tr');
      const c = S.cues[Number(tr.dataset.i)];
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
        updateLenCell(tr);
      } else if (f === 'mode') {
        c.mode = e.target.value;
        renderCues();
      } else if (f === 'onEnd') { c.onEnd = e.target.value; if (c.onEnd === 'goto' && !c.gotoCue) c.gotoCue = Math.min(S.cues.length, Number(tr.dataset.i) + 2); renderCues(); }
      else if (f === 'gotoCue') { c.gotoCue = Math.max(1, Math.min(S.cues.length, Math.round(Number(e.target.value) || 1))); e.target.value = c.gotoCue; }
      scheduleSave();
    });

    $('#cueAdd').addEventListener('click', () => {
      const last = S.cues[S.cues.length - 1];
      const start = last && last.end && last.end.trim() ? last.end : (last ? last.start : '01:00:00:00');
      S.cues.push({ name: `Cue ${S.cues.length + 1}`, mode: 'native', start: softFormat(start, E.rate), end: '', onEnd: 'stop', file: null, dur: 0 });
      selected = S.cues.length - 1;
      renderCues(); scheduleSave();
      $('.table-wrap').scrollTop = 1e6;
    });
    $('#cueExport').addEventListener('click', async () => {
      // Excel / CSV for other departments (cues + markers), or JSON to import again
      const cur = Array.isArray(S.timelines) ? S.timelines.find((t) => t && t.id === S.tlActive) : null;
      const table = Object.assign(SCCueTable.build([{ name: cur && cur.name ? cur.name : 'Cue list', cues: S.cues }], E.rate), { sheet: 'Cue list' });
      const res = await window.native.exportCues({ json: JSON.stringify({ app: 'timecode-station', version: 1, rateKey: S.rateKey, cues: S.cues }, null, 2), table, name: (S.project.name && S.project.name !== 'Untitled' ? S.project.name + ' ' : '') + 'cue list' });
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
        selected = 0;
        renderCues(); scheduleSave();
        setStatus(`Imported ${S.cues.length} cues`);
      } catch (err) { setStatus('Could not import cue list: ' + err.message, 'err'); }
    });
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
      case 'out.offset.sign': case 'out.offset.tc': showOffset(); if (E.clock.running) anchorOutputs(); break;
      case 'out.mtc.portId': S.out.mtc.portLabel = labelOf($('#mtcPort')); rebuildDeviceSelects(); if (E.clock.running) anchorOutputs(); break;
      case 'out.mtc.on': if (S.out.mtc.on && E.clock.running) anchorOutputs(); break;
      case 'out.artnet.local': window.native.udpReset(); break;
      case 'fileDeviceId': S.fileDeviceLabel = labelOf($('#fileDevice')); if (E.audio && E.audio.setSinkId) E.audio.setSinkId(S.fileDeviceId || '').catch(() => {}); break;
      case 'fileVolume': if (E.audio) E.audio.volume = S.fileVolume; break;
      case 'manual.fileStart': { const cur = S.manual.playlist[S.manual.plIdx]; if (cur) { cur.start = S.manual.fileStart; renderPlaylist(); } if (!E.active) showIdle(); break; }   // the selected file's start time
      case 'manual.start': if (!E.active) showIdle(); break;
      case 'ui.floatAuto': window.native.miniConfig({ auto: S.ui.floatAuto }); break;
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
    for (const it of S.manual.playlist) it.start = softFormat(it.start, r);
    S.out.offset.tc = softFormat(S.out.offset.tc, r);
    for (const c of S.cues) { c.start = softFormat(c.start, r); if (c.end) c.end = softFormat(c.end, r); }
    for (const el of $$('[data-tc]')) writeEl(el, getPath(S, el.dataset.bind));
    $('#jumpTo').value = softFormat($('#jumpTo').value, r);
    renderCues();
    refreshState();
    scheduleSave();
  }

  function setMode(mode) {
    S.manual.mode = mode;
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
    $('#paneNative').classList.toggle('hidden', mode !== 'native');
    $('#paneFile').classList.toggle('hidden', mode !== 'file');
    $('#fileOutRow').classList.toggle('hidden', mode !== 'file');   // audio-file output + volume only matter when Audio file is the source
    if (!E.active) showIdle();
    scheduleSave();
  }

  function showManualFile() { renderPlaylist(); }
  const plNext = (k) => S.manual.playlist.findIndex((x, n) => n > k && x.on);       // next ticked file after k (-1: none)
  function plSelect(k) {
    const m = S.manual;
    if (k !== m.plIdx) m.plPos = 0;
    m.plIdx = clamp(k, 0, Math.max(0, m.playlist.length - 1));
    plMirror(m);
    writeEl($('[data-bind="manual.fileStart"]'), m.fileStart);
    renderPlaylist();
    if (!E.active) showIdle();
  }
  function renderPlaylist() {
    const el = $('#playlist'); if (!el) return;
    const m = S.manual, playing = E.active && E.active.plIdx != null ? E.active.plIdx : -1;
    const n = m.playlist.filter((x) => x.on).length;
    $('#plCount').textContent = m.playlist.length ? `${n} of ${m.playlist.length} ticked to play` : '';
    if (!m.playlist.length) { el.innerHTML = '<div class="pl-empty">No files yet. Click <b>＋ Add audio files…</b> (you can pick several at once).</div>'; return; }
    el.innerHTML = m.playlist.map((x, k) => `<div class="pl-row${k === m.plIdx ? ' sel' : ''}${k === playing ? ' playing' : ''}${x.on ? '' : ' off'}" data-k="${k}" title="${esc(x.path)}">
        <input type="checkbox" data-pa="on"${x.on ? ' checked' : ''} title="Tick to play this file">
        <span class="pl-n">${k === playing ? '▶' : k + 1}</span>
        <span class="pl-name">${esc(x.name)}</span>
        <span class="pl-tc mono" title="Timecode at the start of this file">${esc(x.start)}</span>
        <span class="pl-dur mono">${x.dur ? fmtDur(x.dur) : '—'}</span>
        <button class="pl-b" data-pa="up" title="Move up"${k === 0 ? ' disabled' : ''}>↑</button><button class="pl-b" data-pa="down" title="Move down"${k === m.playlist.length - 1 ? ' disabled' : ''}>↓</button><button class="pl-b" data-pa="del" title="Remove from the playlist">✕</button>
      </div>`).join('');
  }
  async function plAddFiles() {
    const files = await window.native.openAudios();
    if (!files || !files.length) return;
    const m = S.manual, wasEmpty = !m.playlist.length;
    for (const f of files) {
      if (m.playlist.length >= 500) { setStatus('A playlist can hold 500 files', 'warn'); break; }
      const info = await window.native.fileInfo(f.path);
      const dur = info.exists ? await probeDuration(info.url) : 0;
      m.playlist.push({ path: f.path, name: f.name, dur, on: true, start: m.fileStart || '00:00:00:00' });
    }
    if (wasEmpty) { m.plIdx = 0; m.plPos = 0; }
    plMirror(m); writeEl($('[data-bind="manual.fileStart"]'), m.fileStart);
    renderPlaylist(); if (!E.active) showIdle();
    undoLabel(files.length === 1 ? 'Add file to playlist' : `Add ${files.length} files to playlist`); scheduleSave();
    setStatus(`Added ${files.length} file${files.length === 1 ? '' : 's'} to the playlist`);
  }
  function plAction(k, act, el) {
    const m = S.manual, list = m.playlist, it = list[k]; if (!it) return;
    const playing = E.active && E.active.plIdx != null;
    if (act === 'on') { it.on = !!el.checked; undoLabel(it.on ? 'Tick playlist file' : 'Untick playlist file'); }
    else if (act === 'del') {
      if (playing && E.active.plIdx === k) { setStatus('Stop first: this file is playing', 'warn'); renderPlaylist(); return; }
      list.splice(k, 1);
      if (playing && E.active.plIdx > k) E.active.plIdx--;
      if (m.plIdx > k || m.plIdx >= list.length) { m.plIdx = Math.max(0, m.plIdx - 1); }
      else if (m.plIdx === k) m.plPos = 0;
      undoLabel('Remove file from playlist');
    } else if (act === 'up' || act === 'down') {
      const j = act === 'up' ? k - 1 : k + 1; if (j < 0 || j >= list.length) return;
      [list[k], list[j]] = [list[j], list[k]];
      const fix = (x) => (x === k ? j : x === j ? k : x);
      m.plIdx = fix(m.plIdx); if (playing) E.active.plIdx = fix(E.active.plIdx);
      undoLabel('Move playlist file');
    }
    plMirror(m); writeEl($('[data-bind="manual.fileStart"]'), m.fileStart);
    renderPlaylist(); if (!E.active) showIdle();
    scheduleSave();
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
    setMode(S.manual.mode === 'file' ? 'file' : 'native');
    showManualFile();
    selected = clamp(selected, 0, Math.max(0, S.cues.length - 1));
    renderCues();
    applyTheme(S.theme);
    refreshThemePanel();
    window.native.udpReset();
    if (S.out.ltc.on) { initLTC().then(() => { applyLtcParams(); return applyLtcDevice(); }); }
    else { ltcStop(); applyLtcParams(); applyLtcDevice(); }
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
    $('#btnOffReset').addEventListener('click', () => {      // Send offset back to zero
      S.out.offset = { sign: '+', tc: TC.framesToString(0, E.rate) };
      writeEl($('[data-bind="out.offset.sign"]'), '+'); writeEl($('[data-bind="out.offset.tc"]'), S.out.offset.tc);
      $('[data-bind="out.offset.tc"]').classList.remove('bad');
      onBound('out.offset.tc'); scheduleSave(); setStatus('Send offset reset to 00:00:00:00');
    });   // a toggle: Time of day overrides every cue while it is on
    showTod();
    $('#btnJump').addEventListener('click', () => {
      const fr = TC.parseToFrames($('#jumpTo').value, E.rate);
      if (fr == null) { setStatus('Not a valid timecode for ' + E.rate.label, 'err'); return; }
      if (E.active) seekTo(fr / E.rate.fps);
      else { S.manual.start = TC.framesToString(fr, E.rate); writeEl($('[data-bind="manual.start"]'), S.manual.start); showIdle(); scheduleSave(); }
    });
    $('#jumpTo').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJump').click(); });
    $('#btnPlAdd').addEventListener('click', plAddFiles);
    $('#playlist').addEventListener('click', (e) => {
      const row = e.target.closest('.pl-row'); if (!row) return;
      const k = Number(row.dataset.k), b = e.target.closest('[data-pa]');
      if (b && b.dataset.pa !== 'on') { plAction(k, b.dataset.pa, b); return; }
      if (b) return;                                                 // the tick box: handled on change
      if (E.active && E.active.plIdx != null) { setStatus('Stop first to pick another file (or let the playlist go on)', 'warn'); return; }
      plSelect(k); scheduleSave();
    });
    $('#playlist').addEventListener('change', (e) => { const b = e.target.closest('[data-pa="on"]'); if (b) plAction(Number(b.closest('.pl-row').dataset.k), 'on', b); });
    $('#playlist').addEventListener('dblclick', async (e) => {      // double-click a file: play it from the start
      const row = e.target.closest('.pl-row'); if (!row || e.target.closest('[data-pa]') || E.busy || todBlock()) return;
      const k = Number(row.dataset.k);
      if (E.active) stopNow();
      if (!S.manual.playlist[k].on) { S.manual.playlist[k].on = true; }
      plSelect(k); S.manual.plPos = 0; showIdle();
      try { await begin(manualSpec()); } catch (err) { setStatus(err.message, 'err'); }
    });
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

  // cues: Ctrl+C / X / V / D and the right-click menu (pasted after the selected cue)
  function cueCopy(cut) {
    const c = S.cues[selected]; if (!c) return;
    clipPut('cues', { cues: [JSON.parse(JSON.stringify(c))] });
    if (cut) { S.cues.splice(selected, 1); selected = Math.max(0, Math.min(selected, S.cues.length - 1)); renderCues(); scheduleSave(); }
    setStatus(`${cut ? 'Cut' : 'Copied'} “${c.name || 'cue'}”`);
  }
  async function cuePaste(dup) {
    const data = dup ? { cues: S.cues[selected] ? [JSON.parse(JSON.stringify(S.cues[selected]))] : [] } : await clipGet('cues');
    if (!data || !Array.isArray(data.cues) || !data.cues.length) { setStatus('Nothing to paste: copy a cue first', 'warn'); return; }
    if (S.cues.length + data.cues.length > 500) { setStatus('A cue list can hold 500 cues', 'warn'); return; }
    const add = data.cues.map((c) => { const n = cleanCue(c); if (S.cues.some((x) => x.name === n.name)) n.name = n.name + ' copy'; return n; });
    const at = S.cues.length ? selected + 1 : 0;
    S.cues.splice(at, 0, ...add);
    selected = at + add.length - 1;
    renderCues(); scheduleSave();
    setStatus(`Pasted ${add.length} cue${add.length === 1 ? '' : 's'}`);
  }
  function cueCtx(e) {
    const row = e.target.closest('#cueBody tr[data-i]'); if (!row) return;
    e.preventDefault();
    selected = Number(row.dataset.i); highlightCues();
    ctxMenu(e.clientX, e.clientY, [
      { label: 'Cut', key: 'Ctrl+X', fn: () => cueCopy(true) }, { label: 'Copy', key: 'Ctrl+C', fn: () => cueCopy(false) },
      { label: 'Paste', key: 'Ctrl+V', fn: () => cuePaste(false) }, { label: 'Duplicate', key: 'Ctrl+D', fn: () => cuePaste(true) }, '-',
      { label: 'Delete', fn: () => { S.cues.splice(selected, 1); selected = Math.max(0, Math.min(selected, S.cues.length - 1)); renderCues(); scheduleSave(); } }]);
  }
  document.addEventListener('contextmenu', cueCtx);

  // ------------------------------------------------------------------ keyboard
  function onGlobalKey(e) {
    if ($('.modal-back')) return;                                  // a dialog is open
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'select' || tag === 'textarea';

    // Project shortcuts work everywhere
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
      if (!typing && !e.shiftKey && (k === 'c' || k === 'x' || k === 'v' || k === 'd') && !window.getSelection().toString()) { e.preventDefault(); if (k === 'v') cuePaste(false); else if (k === 'd') cuePaste(true); else cueCopy(k === 'x'); return; }
      if (k === 'o') { e.preventDefault(); openProject(); return; }
      if (k === 'n') { e.preventDefault(); newProject(); return; }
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
        selected = i;
        highlightCues();
        scrollSelectedIntoView();
        if (!e.shiftKey) goSelected();
        return;
      }
    }

    if (e.key === 'Escape') {
      if (!$('#projMenu').classList.contains('hidden')) { closeProjMenu(); return; }
      if ($('#themePanel').classList.contains('open')) { closeTheme(); return; }
      if (typing) { e.target.blur(); return; }
      if (selected >= 0) { E.lastSel = selected; selected = -1; highlightCues(); setStatus('Nothing selected · Esc again stops'); return; }   // Esc deselects; Esc with nothing selected stops, as before
      stopNow();
      return;
    }
    if (typing) return;
    if (e.key === ' ') { e.preventDefault(); togglePause(); }
    else if (e.key === 'Enter') { e.preventDefault(); goSelected(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); selected = selected < 0 ? clamp(E.lastSel || 0, 0, S.cues.length - 1) : Math.min(selected + 1, S.cues.length - 1); highlightCues(); scrollSelectedIntoView(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selected = Math.max(selected < 0 ? (E.lastSel || 0) : selected - 1, 0); highlightCues(); scrollSelectedIntoView(); }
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
    document.title = `${p.dirty ? '● ' : ''}${p.name} — Show Captain Basic`;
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
  const closeProjMenu = () => { $('#projMenu').classList.add('hidden'); $('#projBtn').setAttribute('aria-expanded', 'false'); };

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
    const keep = { themes: S.themes, ui: S.ui, recent: S.recent, project: S.project, theme: S.theme, layouts: S.layouts };
    const fresh = buildState(obj);
    fresh.themes = keep.themes; fresh.ui = keep.ui; fresh.recent = keep.recent; fresh.project = keep.project;
    fresh.layouts = SCLayouts.merge(keep.layouts, fresh.layouts);
    if (opts && opts.fromProject && !keep.ui.themeFromProject) fresh.theme = keep.theme;
    else fresh.theme = platformTheme(fresh.theme, keep.ui);
    S = fresh;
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
    const keep = { themes: S.themes, ui: S.ui, recent: S.recent, theme: S.theme, layouts: S.layouts };
    S = DEFAULTS();
    S.themes = keep.themes; S.ui = keep.ui; S.recent = keep.recent; S.theme = keep.theme; S.layouts = keep.layouts;
    selected = 0;
    syncUiFromState();
    E.loading = false;
    updateProjectUi();
    saveNow();
    setStatus('New project');
  }

  // ---- pane sizes (drag the splitters; double-click resets) and layout presets
  function applyPanes() {
    const root = document.documentElement.style, u = S.ui;
    if (u.outW > 0) root.setProperty('--ow', u.outW + 'px'); else root.removeProperty('--ow');
    if (u.clockH > 0) root.setProperty('--ch', u.clockH + 'px'); else root.removeProperty('--ch');
    if (u.srcH > 0) root.setProperty('--sh', u.srcH + 'px'); else root.removeProperty('--sh');
  }
  function initPanes() {
    const saveUi = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); };      // pane sizes are not a project edit
    applyPanes();
    const bind = (id, axis, get, set, sign) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); el.classList.add('drag');
        const start = axis === 'x' ? e.clientX : e.clientY, v0 = get();
        const mv = (ev) => { set(Math.round(v0 + sign * ((axis === 'x' ? ev.clientX : ev.clientY) - start))); applyPanes(); };
        const up = () => { window.removeEventListener('pointermove', mv); el.classList.remove('drag'); saveUi(); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up, { once: true });
      });
      el.addEventListener('dblclick', () => { set(0); applyPanes(); saveUi(); });
    };
    bind('#splitO', 'x', () => $('.col-out').getBoundingClientRect().width, (v) => { S.ui.outW = v ? clamp(v, 280, Math.round(window.innerWidth * 0.7)) : 0; }, -1);     // drags left to grow the outputs
    bind('#splitC', 'y', () => $('.panel.clock').getBoundingClientRect().height, (v) => { S.ui.clockH = v ? clamp(v, 110, window.innerHeight - 300) : 0; }, 1);
    bind('#splitS', 'y', () => $('.panel.source').getBoundingClientRect().height, (v) => { S.ui.srcH = v ? clamp(v, 90, window.innerHeight - 300) : 0; }, 1);
    const reset = () => { S.ui.outW = S.ui.clockH = S.ui.srcH = 0; applyPanes(); saveUi(); };
    const lay = SCLayouts.attach({
      group: 'cue', keys: ['outW', 'clockH', 'srcH'], ui: () => S.ui, store: () => S.layouts, list: $('#layoutList'),
      apply: applyPanes, changed: () => saveUi(), status: (m) => setStatus(m)
    });
    const btn = $('#layBtn'), menu = $('#layMenu');
    btn.addEventListener('click', (e) => { e.stopPropagation(); const open = menu.classList.toggle('hidden') === false; btn.setAttribute('aria-expanded', String(open)); if (open) lay.refresh(); });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target) && e.target !== btn) { menu.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); } });
    $('#layReset').addEventListener('click', () => { menu.classList.add('hidden'); reset(); });
  }
  function initProjectUi() {
    const btn = $('#projBtn'), menu = $('#projMenu');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle('hidden') === false;
      btn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target) && e.target !== btn) closeProjMenu(); });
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
    $('#themeBtn').addEventListener('click', () => ($('#themePanel').classList.contains('open') ? closeTheme() : openTheme()));
    $('#themeClose').addEventListener('click', closeTheme);

    const lk = $('#themeLook');
    lk.innerHTML = Object.keys(LOOKS).map((k) => `<option value="${k}">${esc(LOOKS[k])}</option>`).join('');
    lk.addEventListener('change', (e) => { if (e.isTrusted) S.ui.lookPicked = true; S.theme.look = LOOKS[lk.value] ? lk.value : 'classic'; themeChanged(); });
    $('#themeBackdrop').addEventListener('change', (e) => { S.ui.backdrop = e.target.value === 'acrylic' ? 'acrylic' : 'mica'; scheduleSave(); applyTheme(S.theme); });
    $('#themeSysAccent').addEventListener('change', (e) => { S.theme.sysAccent = e.target.checked; themeChanged(); });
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
        const entry = { name: isBuiltin(name) ? name + ' (imported)' : name, look: clean.look, sysAccent: clean.sysAccent, colors: clean.colors, fonts: clean.fonts, sizes: clean.sizes };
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
  function pushMini(force) {
    if (!E.miniOpen) return;
    const p = { tc: $('#tcDisplay').textContent, state: document.body.dataset.state, label: miniLabel() };
    const key = p.tc + '|' + p.state + '|' + p.label;
    if (!force && key === E.miniKey) return;
    E.miniKey = key;
    window.native.miniState(p);
  }
  function pushMiniTheme() {
    window.native.miniTheme({ vars: themeVars(S.theme), scheme: schemeOf(S.theme), look: lookOf(S.theme) });
  }
  // ---- Surface remote (iPad / browser) while TC Cue is on screen
  // The Surface's buttons keep working from the remote: main runs them in a hidden Surface page. That page hands
  // GO cue / transport actions here, and sends back the Surface's live state (toggle ON / OFF, slider values).
  function pushRemoteRun(force) {
    const run = { state: document.body.dataset.state, tc: $('#tcDisplay').textContent, label: miniLabel(), tod: !!(E.tod && E.active && E.active.tod), activeCueId: E.active && E.active.kind === 'cue' && S.cues[E.active.index] ? S.cues[E.active.index].id : '' };
    const key = run.tc + '|' + run.state + '|' + run.label + '|' + run.activeCueId;
    if (!force && key === E.remoteKey) return;
    E.remoteKey = key;
    window.native.remoteRun(run);
  }
  async function engineStep(s) {
    if (s.type === 'cue') {
      const i = S.cues.findIndex((c) => c.id === s.cueId);
      if (i < 0) return { ok: false, info: 'cue not found (was it deleted?)' };
      selected = i; await goCue(i); selected = i; highlightCues(); scrollSelectedIntoView();
      return { ok: true, info: `GO cue ${i + 1} · ${S.cues[i].name}` };
    }
    if (s.type === 'transport') {
      const op = s.op;
      if (op === 'toggle') await togglePause();
      else if (op === 'play') await playManual();
      else if (op === 'pause') pauseNow();
      else if (op === 'stop') stopNow();
      else if (op === 'go') await goSelected();
      else if (op === 'next' || op === 'prev') { selected = clamp(selected + (op === 'next' ? 1 : -1), 0, Math.max(0, S.cues.length - 1)); highlightCues(); scrollSelectedIntoView(); }
      return { ok: true, info: 'transport: ' + op };
    }
    return { ok: false, info: 'not a cue / transport action' };
  }
  function initRemote(saved) {
    E.remoteOn = !!(saved && saved.remote && saved.remote.on);
    window.native.onEngineCue(async ({ id, step }) => {
      let r;
      try { r = await engineStep(step || {}); } catch (err) { r = { ok: false, info: String(err.message || err) }; }
      window.native.engineCueDone({ id, ok: r.ok, info: r.info });
    });
    window.native.onFireSync((json) => { try { S.fire = JSON.parse(json); } catch (_) { /* ignore */ } });
    if (E.remoteOn) pushRemoteRun(true);
  }

  // ---- views: TC Cue / TC Timeline / Surface all work on the same show (one shared session + project)
  async function goView(v) {
    if (v === 'cue') return;
    if (ONLY) return;
    if (v === 'schedule') { try { localStorage.setItem('sc-open-sched', '1'); } catch (_) { /* ok */ } v = 'panel'; }   // the Schedule lives in Surface: open it there
    if (v === 'home') { saveNow(); window.native.changeMode(); return; }
    if (document.body.dataset.state !== 'stopped') {
      const c = await askChoice(v === 'panel' ? 'Switch to Surface' : 'Switch to TC Timeline', 'Timecode is running. Switching reloads the window and stops it.', [{ label: 'Stop and switch', value: 'go', primary: true }, { label: 'Cancel', value: 'cancel' }]);
      if (c !== 'go') return;
      stopNow();
    }
    saveNow();
    window.native.modeGo(v);
  }
  function initMini() {
    $$('#viewSw [data-v]').forEach((b) => b.addEventListener('click', () => goView(b.dataset.v)));
    window.native.onModeSave(() => saveNow());
    window.native.onTray((c) => { if ('remote' in c) { E.remoteOn = !!c.remote; if (E.remoteOn) pushRemoteRun(true); } });      // remote switched from the tray (main starts / stops it)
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
    window.native.miniConfig({ auto: S.ui.floatAuto });
    if (S.ui.miniKeep) window.native.miniOpen();
  }

  // ------------------------------------------------------------------ boot
  // Windows 11 is the default look: new installs, and untouched "Producer Dark" / "Amber Night" users, move to it once
  // (dark or light like Windows itself); anything the user picked or changed is left alone.
  function w11Default(saved) {
    const light = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
    const ref = THEME_PRESETS[S.theme.base], same = ref && JSON.stringify(S.theme.colors) === JSON.stringify(ref.colors);
    if (IS_MAC && !S.ui.macdefault) {           // once per Mac (shared with the Surface renderer): untouched themes move to the macOS look
      S.ui.macdefault = true; S.ui.w11default = true;
      if (!(saved && saved.theme) || (same && ['Producer Dark', 'Amber Night', 'Windows 11 Dark', 'Windows 11 Light'].includes(S.theme.base))) S.theme = Object.assign({ base: 'macOS ' + (light ? 'Light' : 'Dark') }, cloneTheme(THEME_PRESETS['macOS ' + (light ? 'Light' : 'Dark')]));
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
    const saved = await window.native.loadSettings();
    S = buildState(saved);
    w11Default(saved);
    E.rate = RATES[S.rateKey];
    applyTheme(S.theme);
    window.native.onUdpError((m) => setStatus(m, 'err'));
    if (window.native.onAppWarn) window.native.onAppWarn((m) => setStatus(m, 'err'));

    initControls();
    initTcInputs();
    initProjectUi();
    initPanes();
    if (window.native.getAccent) {           // Windows accent colour, for the Windows 11 look (follows changes in Windows settings)
      const useAccent = (c) => { const v = typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : ''; if (v === SYS.accent) return; SYS.accent = v; applyTheme(S.theme); if ($('#themePanel').classList.contains('open')) refreshThemePanel(); };
      window.native.getAccent().then(useAccent).catch(() => {});
      window.native.onAccent(useAccent);
    }
    initThemePanel();
    initMini();
    initRemote(saved);
    E.nets = await window.native.listNets();
    await fetchAudioDevices(true);
    await initMIDI();
    rebuildDeviceSelects();
    bindAll();
    initCueTable();
    syncUiFromState();
    worker.postMessage('start');
    E.loading = false;
    setStatus('Ready');
    // AOT (always on top) next to Minimize: one setting for the window, shared with the Surface and TC Timeline
    { const b = $('#aotBtn');
      const show = (on) => { if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
      if (b && window.native.winTop) {
        Promise.resolve(window.native.winTopGet ? window.native.winTopGet() : null).then((v) => show(!!v)).catch(() => {});
        b.addEventListener('click', () => { const on = !b.classList.contains('on'); window.native.winTop(on); show(on); setStatus(on ? 'Window stays on top of other windows' : 'Window no longer stays on top'); });
      } }
  })();
})();
