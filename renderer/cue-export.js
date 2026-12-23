'use strict';
/* Show Captain — the cue list as a table, for the Excel / CSV export (TC Cue and TC Timeline).
 * One row per cue, and one row per marker under its cue. Plain words, so other departments can read it.
 * No screen code here: SCCueTable.build(timelines, rate) -> { header, rows }   (rate = a TC.RATES entry)
 */
(function (root, factory) {
  const api = factory(root.TC || (typeof require === 'function' ? require('../tc.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SCCueTable = api;
})(typeof self !== 'undefined' ? self : this, function (TC) {
  const HEADER = ['Timeline', '#', 'Type', 'Name', 'Start TC', 'End TC', 'Length', 'At end', 'Source', 'On', 'Commands', 'Notes'];
  const WIDTHS = [16, 6, 8, 28, 13, 13, 13, 14, 22, 5, 60, 30];
  const LABEL = { watchout: 'WATCHOUT', resolume: 'Resolume', hive: 'Hive', vmix: 'vMix', millumin: 'Millumin', stagewall: 'StageWall', kommander: 'Kommander', companion: 'Companion', pjlink: 'PJLink', switcher: 'Switcher', console: 'Lighting', custom: 'Custom', osc: 'OSC', tcp: 'TCP', udp: 'UDP', http: 'HTTP', wait: 'Wait', cue: 'Cue', transport: 'Transport', page: 'Page', schedule: 'Schedule' };
  // the fields worth showing for each device command (after its action)
  const KEYS = {
    watchout: ['tl', 'cue', 'time'], resolume: ['layer', 'clip', 'column'], hive: ['layer', 'folder', 'file'], vmix: ['input', 'name'],
    millumin: ['target', 'layer'], stagewall: ['target', 'display'], kommander: ['num', 'group', 'plan', 'name'], companion: ['act'], switcher: ['num', 'inp', 'out', 'screen'], console: ['page', 'num', 'cue', 'cmd'], custom: ['cmd']
  };
  const AT_END = { stop: 'Stop', next: 'Next cue', loop: 'Loop' };
  const str = (v) => (v == null ? '' : String(v)).trim();

  function stepText(s, cueName) {
    if (!s || typeof s !== 'object') return '';
    const lbl = LABEL[s.type] || str(s.type);
    let t;
    switch (s.type) {
      case 'wait': t = `Wait ${Number(s.ms) || 0} ms`; break;
      case 'osc': t = `OSC ${str(s.host)}:${str(s.port)} ${str(s.address)} ${str(s.args)}`; break;
      case 'tcp': case 'udp': t = `${lbl} ${str(s.host)}:${str(s.port)} "${str(s.payload)}"`; break;
      case 'http': t = `HTTP ${str(s.method) || 'GET'} ${str(s.url)}`; break;
      case 'pjlink': t = `PJLink ${str(s.dev) || str(s.host)} ${str(s.command)}`; break;
      case 'cue': t = `Go to cue ${cueName(s.cueId) || str(s.cueId)}`; break;
      case 'transport': case 'schedule': t = `${lbl} ${str(s.op)}`; break;
      case 'page': t = `Surface page ${str(s.op)}`; break;
      default: {
        const bits = (KEYS[s.type] || []).map((k) => (str(s[k]) ? `${k} ${str(s[k])}` : '')).filter(Boolean);
        t = [lbl, str(s.act) || str(s.model)].filter(Boolean).join(' ') + (bits.length ? ' · ' + bits.join(', ') : '');
      }
    }
    t = t.replace(/\s+/g, ' ').trim();
    return s.on === false ? t + ' (off)' : t;
  }

  function build(timelines, rate) {
    const r = rate || TC.RATES['25'];
    const fmt = (fr) => (fr == null || !isFinite(fr) ? '' : TC.framesToString(Math.max(0, Math.round(fr)), r));
    const names = new Map();
    for (const tl of timelines) for (const c of tl.cues || []) if (c && c.id) names.set(c.id, str(c.name));
    const cueName = (id) => names.get(id) || '';
    const rows = [];
    for (const tl of timelines) {
      (tl.cues || []).forEach((c, i) => {
        const sf = TC.parseToFrames(str(c.start), r);
        let ef = c.end ? TC.parseToFrames(str(c.end), r) : null;
        if (ef != null && sf != null && ef <= sf) ef = null;
        let len = sf != null && ef != null ? ef - sf : null;
        if (c.mode === 'file' && Number(c.dur) > 0 && sf != null) { const d = Number(c.dur) * r.fps; len = len == null ? d : Math.min(len, d); }
        const atEnd = c.onEnd === 'goto' ? `Go to cue ${Number(c.gotoCue) || ''}`.trim() : AT_END[c.onEnd] || 'Stop';
        const src = c.mode === 'file' ? `Audio file${c.file && c.file.name ? ': ' + c.file.name : ''}` : 'Generator';
        rows.push([str(tl.name), String(i + 1), 'Cue', str(c.name), sf == null ? str(c.start) : fmt(sf), ef == null ? '' : fmt(ef), fmt(len), atEnd, src, '', [], '']);
        const mks = (Array.isArray(c.markers) ? c.markers : []).slice().sort((a, b) => (Number(a.offset) || 0) - (Number(b.offset) || 0));
        mks.forEach((m, k) => {
          const at = sf == null ? null : sf + Math.round((Number(m.offset) || 0) * r.fps);
          const steps = (Array.isArray(m.steps) ? m.steps : []).map((s) => stepText(s, cueName)).filter(Boolean);
          rows.push([str(tl.name), `${i + 1}.${k + 1}`, 'Marker', str(m.name), fmt(at), '', '', '', '', m.on === false ? 'No' : 'Yes', steps, '']);
        });
      });
    }
    return { header: HEADER.slice(), widths: WIDTHS.slice(), rows };
  }
  return { build, stepText, HEADER };
});
