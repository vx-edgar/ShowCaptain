/* WATCHOUT timeline monitor: drawing shared by the Surface (renderer/app.js) and the iPad / browser remote (remote/index.html).
   Pure HTML strings + a tick() that moves times and playheads without redrawing.
   Model m = {
     label, link: { ok, err, via, name }, tls: [{ id, name, path: [folders], onTop, auto, dur, layers: [names], cues: [{ id, name, start, dur, layer, kind: media|ctl|mark, ctl }] }],
     st: { <timeline id>: { st: run|pause|stop, time, at } }   (at = this device's clock)
     view: '' or a timeline id (eye: show its timeline view), zoom: 1 (fit) … 64, follow: bool, fold: { <folder key>: true = collapsed }, empty: text
   }
   Clickable parts carry data-wa="eye|back|play|pause|stop|zin|zout|zfit|follow|fold" plus data-tl (timeline id) or data-fk (folder key). */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function fmt(ms) {
    if (ms == null || !Number.isFinite(ms)) return '--:--';
    const neg = ms < 0, t = Math.floor(Math.abs(ms) / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    const p = (n) => String(n).padStart(2, '0');
    return (neg ? '-' : '') + (h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`);
  }
  const stOf = (m, id) => (m.st && m.st[id]) || { st: 'stop', time: 0, at: 0 };
  function cur(s, now) {
    if (!s || s.st === 'stop') return null;
    return s.st === 'run' ? s.time + Math.max(0, now - s.at) : s.time;
  }
  const ST_TEXT = { run: 'Playing', pause: 'Paused', stop: 'Stopped' };
  const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>';
  const I_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>';
  const I_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" fill="currentColor"/></svg>';
  const I_STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="1.5" fill="currentColor"/></svg>';
  const I_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // timeline lock state (WATCHOUT 7): locked, open (unlocked) or hands off; nothing is drawn when WATCHOUT did not report it
  const I_LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const I_OPEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 7.4-2.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const I_HANDS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-4a1.5 1.5 0 0 1 3 0v6.5c0 3.6-2.4 6-5.5 6-2.4 0-3.7-1-5-3l-2-3.2a1.4 1.4 0 0 1 2.3-1.5L8 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const LOCK_TXT = { locked: ['Locked: the timeline cannot be edited', I_LOCK], open: ['Open (unlocked): the timeline can be edited', I_OPEN], hands: ['Hands off', I_HANDS] };
  const lockIcon = (t) => (LOCK_TXT[t.lock] ? `<i class="wlock ${t.lock}" title="${esc(LOCK_TXT[t.lock][0])}">${LOCK_TXT[t.lock][1]}</i>` : '<i class="wslot"></i>');
  const flag = (v, txt, tip) => v !== true && v !== false ? '<i class="wslot"></i>' : `<i class="wflag ${v === true ? 'y' : v === false ? 'n' : 'q'}" title="${esc(tip)}: ${v === true ? 'yes' : v === false ? 'no' : 'WATCHOUT did not report it'}">${txt}</i>`;
  // play/pause in one button (shows pause while playing), stop next to it
  const transport = (id) => `<button class="wbtn wpp" data-wa="pp" data-tl="${esc(id)}" title="Play / pause">${I_PLAY}${I_PAUSE}</button><button class="wbtn wstop" data-wa="stop" data-tl="${esc(id)}" title="Stop (back to the start)">${I_STOP}</button>`;

  function summary(m, now) {
    if (!m.link) return '';
    if (!m.link.ok) return m.link.err || 'not connected';
    if (m.insp) { const t = m.tls.find((x) => x.id === m.view); return t ? (m.link.name ? m.link.name + ' · ' : '') + ST_TEXT[stOf(m, t.id).st].toLowerCase() : (m.link.name || ''); }
    const n = m.tls.filter((t) => stOf(m, t.id).st === 'run').length;
    return (m.link.name ? m.link.name + ' · ' : '') + (n ? `${n} playing` : 'nothing playing');
  }
  function head(m, now) {
    return `<div class="mhead"><span class="flabel">${esc(m.label || 'Monitor')}</span><span class="msum wsum${m.link && !m.link.ok ? ' bad' : ''}">${esc(summary(m, now))}</span></div>`;
  }

  // ---- hardware: collapsed by default, opened with the header (m.fold.__hw === true = open). Only what WATCHOUT reports is drawn.
  const hwKV = (o) => Object.entries(o || {}).filter(([, v]) => typeof v === 'string' || typeof v === 'number').slice(0, 8);
  function hwDetail(e) {
    // e: { ok, hw: { director, assetManager, nodes, displays }, info } for one WATCHOUT director; the rows that open right under its line in the Devices monitor
    const h = e.hw || {}, info = hwKV(e.info), ver = info.find(([k]) => /version/i.test(k));
    const row = (dot, name, sub) => `<div class="whw"><i class="wdot hw${dot}"></i><span class="whn">${esc(name)}</span><small>${esc(sub || '')}</small></div>`;
    let body = row(e.ok ? 'ok' : 'bad', 'Director' + (h.director ? ' · ' + h.director : ''), e.ok ? 'online' + (ver ? ' · v' + ver[1] : '') : 'not reachable');
    if (h.assetManager) body += row('', 'Asset Manager · ' + h.assetManager, '');
    for (const n of h.nodes || []) body += row('', n.name || n.id, [n.address, n.mac].filter(Boolean).join(' · '));
    for (const d of h.displays || []) body += row(d.enabled ? '' : 'off', 'Display ' + d.id, [d.address, d.colorSpace].filter(Boolean).join(' · '));
    for (const [k, v] of info) if (k !== (ver && ver[0])) body += `<div class="whkv"><small>${esc(k)}</small><b>${esc(v)}</b></div>`;
    if (!(h.nodes || []).length && !(h.displays || []).length) body += '<div class="mempty">WATCHOUT sent no machine list.</div>';
    return `<div class="mhw">${body}</div>`;
  }

  // ---- list: timelines grouped in their WATCHOUT folders
  function rowHtml(m, t, now, depth, showId) {
    const s = stOf(m, t.id);
    return `<div class="wrow" data-st="${s.st}" data-tl="${esc(t.id)}" style="--wd:${depth}">
        <button class="wbtn weye" data-wa="eye" data-tl="${esc(t.id)}" title="Open the timeline view">${EYE}</button>
        <i class="wdot" title="${ST_TEXT[s.st]}"></i>
        <span class="wname">${showId ? `<small class="wid">${esc(t.id)}</small>` : ''}${esc(t.name)}</span>
        <span class="wflags">${lockIcon(t)}${flag(t.onTop, 'TOP', 'Always on top')}${flag(t.auto, 'AUTO', 'Autorun')}</span>
        <span class="wtime"><small>CURRENT</small><b data-wcur="${esc(t.id)}">${fmt(cur(s, now))}</b></span>
        <span class="wtime"><small>LENGTH</small><b>${fmt(t.dur)}</b></span>
        ${transport(t.id)}</div>`;
  }
  // m.sort: 'wo' = as in WATCHOUT (its order, inside its folders) · 'id' = one flat list by timeline ID
  function listHtml(m, now) {
    if (!m.tls.length) return `<div class="mlist wlist"><div class="mempty">${esc(m.empty || 'No timelines.')}</div></div>`;
    if (m.sort === 'id') {
      const byId = m.tls.slice().sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
      return `<div class="mlist wlist">${byId.map((t) => rowHtml(m, t, now, 0, true)).join('')}</div>`;
    }
    // folder tree in WATCHOUT order: each folder sits where its first timeline is, and holds all of its timelines
    const root = { kids: [] }, nodes = { '': root };
    for (const t of m.tls) {
      let parent = root, key = '';
      (t.path || []).forEach((name, d) => {
        key = key ? key + '/' + name : name;
        if (!nodes[key]) { nodes[key] = { name, key, depth: d, kids: [], n: 0 }; parent.kids.push(nodes[key]); }
        nodes[key].n++; parent = nodes[key];
      });
      parent.kids.push({ t });
    }
    // WATCHOUT 7 gives folders and timelines one shared 'order' at each level: sort by it (folders without one sit at their first timeline)
    const fOrder = {}; for (const f of m.folders || []) if (f && Array.isArray(f.path) && Number.isFinite(f.order)) fOrder[f.path.join('/')] = f.order;
    const ord = (k) => (k.t ? (Number.isFinite(k.t.order) ? k.t.order : null) : fOrder[k.key] ?? null);
    const sortKids = (node) => {
      if (!node.kids) return;
      const idx = new Map(node.kids.map((k, i) => [k, i]));
      if (node.kids.every((k) => ord(k) !== null)) node.kids.sort((a, b) => ord(a) - ord(b) || idx.get(a) - idx.get(b));
      node.kids.forEach(sortKids);
    };
    sortKids(root);
    const draw = (node, depth) => node.kids.map((k) => (k.t ? rowHtml(m, k.t, now, depth, false)
      : `<div class="wfold${m.fold[k.key] ? ' shut' : ''}" data-wa="fold" data-fk="${esc(k.key)}" style="--wd:${k.depth}"><i class="wcar">▾</i><span>${esc(k.name)}</span><small>${k.n}</small></div>` + (m.fold[k.key] ? '' : draw(k, depth + 1)))).join('');
    return `<div class="mlist wlist">${draw(root, 0)}</div>`;
  }

  // ---- timeline view: layers, cues, ruler and a moving playhead (positions in % so it needs no measuring)
  function niceStep(ms) {
    const steps = [1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000, 900000, 1800000, 3600000];
    return steps.find((s) => s >= ms) || 7200000;
  }
  function viewHtml(m, t, now) {
    const s = stOf(m, t.id), z = Math.max(1, m.zoom || 1);
    // the view ends at the last cue (not WATCHOUT's own timeline length); no cues: WATCHOUT's length
    const end = Math.max(t.cues.length ? Math.max(...t.cues.map((c) => c.start + c.dur)) : (t.dur || 0), 1000);
    const span = end * 1.02;
    const pct = (ms) => (ms / span * 100).toFixed(4) + '%';
    const step = niceStep(span / z / 7);
    let ticks = '';
    for (let x = 0; x <= span; x += step) ticks += `<i class="wtick" style="left:${pct(x)}"><span>${fmt(x)}</span></i>`;
    const nl = Math.max(1, t.layers.length);
    const order = Array.from({ length: nl }, (_, i) => nl - 1 - i);         // highest layer on top, as in WATCHOUT
    const rowOf = (layer) => order.indexOf(layer == null ? 0 : layer);
    const cues = t.cues.map((c) => {
      const row = rowOf(c.layer);
      const tip = `${c.name || ''}\n${fmt(c.start)}${c.dur ? ' → ' + fmt(c.start + c.dur) : ''}`;
      if (c.kind === 'media') return `<div class="wcue media" style="left:${pct(c.start)};width:${pct(c.dur)};--wr:${row}" title="${esc(tip)}"><span>${esc(c.name)}</span></div>`;
      if (c.kind === 'ctl') {
        const generic = !c.name || /^(play|pause|stop)$/i.test(c.name);
        return `<div class="wcue ctl ${c.ctl}" style="left:${pct(c.start)};--wr:${row}" title="${esc(tip)}"><i>${c.ctl === 'run' ? I_PLAY : c.ctl === 'pause' ? I_PAUSE : I_STOP}</i>${generic && c.dur === 0 ? '' : `<span>${esc(c.name)}</span>`}</div>`;
      }
      return `<div class="wcue mark" style="left:${pct(c.start)};--wr:${row}" title="${esc(tip)}"><span>${esc(c.name || '')}</span></div>`;
    }).join('');
    const lanes = order.map((li, r) => `<div class="wlane" style="--wr:${r}"></div>`).join('');
    const names = order.map((li) => `<div class="wlname" title="${esc(t.layers[li] || '')}"><span>${esc(t.layers[li] || `Layer ${li + 1}`)}</span></div>`).join('');
    const c0 = cur(s, now);
    return `<div class="wtv" data-st="${s.st}" data-tl="${esc(t.id)}" style="--wn:${nl}">
      <div class="wtvhead">
        ${m.insp ? '' : `<button class="wbtn" data-wa="back" title="Back to the timeline list">${I_BACK}</button>`}
        <span class="wtvname"><i class="wdot"></i>${esc(t.name)}<span class="wflags">${lockIcon(t)}${flag(t.onTop, 'TOP', 'Always on top')}${flag(t.auto, 'AUTO', 'Autorun')}</span></span>
        ${transport(t.id)}
        <span class="wtvtime"><b data-wcur="${esc(t.id)}">${fmt(c0)}</b> / ${fmt(end)}</span>
        <span class="wzoom"><button class="wbtn wz wzpm" data-wa="zout" title="Zoom out">−</button><button class="wbtn wz wzpm" data-wa="zin" title="Zoom in">+</button><button class="wbtn wz wfit${z === 1 ? ' on' : ''}" data-wa="zfit" title="Whole timeline">FIT</button><button class="wbtn wz${m.follow ? ' on' : ''}" data-wa="follow" title="Keep the playhead in view">FOLLOW</button></span>
      </div>
      <div class="wtvbody">
        <div class="wtvlay" title=""><div class="wlname wrulsp"></div>${names}</div>
        <div class="wtvscroll"><div class="wtvcanvas" style="width:${z * 100}%">
          <div class="wruler">${ticks}</div>
          <div class="wlanes">${lanes}${cues}</div>
          <i class="wph" data-wph="${esc(t.id)}" data-span="${span}" style="left:${Math.min(100, (c0 || 0) / span * 100).toFixed(4)}%"></i>
        </div></div>
      </div>
      ${t.cues.length ? '' : '<div class="wtvempty">WATCHOUT sent no cues for this timeline.</div>'}
    </div>`;
  }

  function html(m, now) {
    const t = m.view ? m.tls.find((x) => x.id === m.view) : null;
    if (m.insp) return head(m, now) + (t ? viewHtml(m, t, now) : `<div class="mlist"><div class="mempty">${esc(m.empty || 'Click the eye next to a timeline in a WATCHOUT timeline list to show it here.')}</div></div>`);
    return head(m, now) + (t ? viewHtml(m, t, now) : listHtml(m, now));
  }
  // move the clocks and playheads; update play/pause looks (call ~10× a second)
  function tick(el, m, now) {
    if (!el) return;
    for (const b of el.querySelectorAll('[data-wcur]')) { const v = fmt(cur(stOf(m, b.dataset.wcur), now)); if (b.textContent !== v) b.textContent = v; }
    for (const r of el.querySelectorAll('.wrow[data-tl], .wtv[data-tl]')) { const st = stOf(m, r.dataset.tl).st; if (r.dataset.st !== st) r.dataset.st = st; }
    const sum = el.querySelector('.wsum'); if (sum) { const v = summary(m, now); if (sum.textContent !== v) sum.textContent = v; }
    const ph = el.querySelector('[data-wph]');
    if (ph && !ph.classList.contains('drag')) {
      const s = stOf(m, ph.dataset.wph), c = cur(s, now) || 0, span = Number(ph.dataset.span) || 1;
      ph.style.left = Math.min(100, c / span * 100).toFixed(4) + '%';       // past the last cue: waits at the right edge
      const sc = el.querySelector('.wtvscroll');
      if (m.follow && s.st === 'run' && sc && sc.scrollWidth > sc.clientWidth + 2) {
        const x = c / span * sc.scrollWidth;
        if (x < sc.scrollLeft + sc.clientWidth * 0.1 || x > sc.scrollLeft + sc.clientWidth * 0.85) sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.2);
      }
    }
  }
  // what a click on data-wa does to the view state (shared so both surfaces behave the same); returns a transport command or null
  function act(m, a, tl, fk) {
    if (a === 'eye') { m.view = tl; m.zoom = 1; return null; }
    if (a === 'back') { m.view = ''; return null; }
    if (a === 'zin') { m.zoom = Math.min(64, (m.zoom || 1) * 2); return null; }
    if (a === 'zout') { m.zoom = Math.max(1, (m.zoom || 1) / 2); return null; }
    if (a === 'zfit') { m.zoom = 1; return null; }
    if (a === 'follow') { m.follow = !m.follow; return null; }
    if (a === 'fold') { m.fold[fk] = !m.fold[fk]; return null; }
    if (a === 'pp') return { tl, act: stOf(m, tl).st === 'run' ? 'pause' : 'play' };
    if (a === 'stop') return { tl, act: 'stop' };
    return null;
  }

  // drag the playhead (or press / drag on the ruler) to move the timeline: onSeek(timelineId, ms, final) runs while dragging
  // (at most every 150 ms) and once more on release. Returns false when the press was not on the ruler / playhead.
  function drag(el, e, onSeek) {
    const grab = e.target.closest && e.target.closest('.wruler, .wph');
    const ph = el.querySelector('[data-wph]'), cv = el.querySelector('.wtvcanvas');
    if (!grab || !ph || !cv) return false;
    const id = ph.dataset.wph, span = Number(ph.dataset.span) || 1, label = el.querySelector(`.wtvtime [data-wcur]`);
    let last = 0, ms = 0;
    const at = (ev) => { const r = cv.getBoundingClientRect(); return Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / (r.width || 1))) * span); };
    const show = (ev) => { ms = at(ev); ph.style.left = (ms / span * 100).toFixed(4) + '%'; if (label) label.textContent = fmt(ms); };
    ph.classList.add('drag');
    try { el.setPointerCapture && el.setPointerCapture(e.pointerId); } catch (_) { /* */ }
    show(e);
    const mv = (ev) => { show(ev); const n = Date.now(); if (n - last >= 150) { last = n; onSeek(id, ms, false); } };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (ev.type === 'pointerup') show(ev);
      onSeek(id, ms, true);
      setTimeout(() => ph.classList.remove('drag'), 400);        // let WATCHOUT's answer arrive before the clock takes over again
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return true;
  }

  const CSS = `
.wsum.bad { color: var(--danger); }
.fmon > .wtv, .fmon .wbtn, .fmon .wfold, .fmon .wlist { pointer-events:auto; }
.wtvscroll, .wtvbody, .wlist { touch-action:pan-x pan-y; }
.wbtn.sent { box-shadow:0 0 0 2px var(--ok); }
.wlist { gap: 2px; }
.wfold { display:flex; align-items:center; gap:.4em; padding:.2em .4em .2em calc(.4em + var(--wd,0) * 1.1em); font-weight:600; font-size:.8em; color:var(--muted); cursor:pointer; user-select:none; text-transform:none; }
.wfold small { font:.85em var(--mono); opacity:.7; }
.wfold .wcar { font-style:normal; display:inline-block; transition:transform .15s; }
.wfold.shut .wcar { transform:rotate(-90deg); }
.mrow.mx { cursor:pointer; }
.mrow.mx .mcar { font-style:normal; display:inline-block; margin-right:.35em; color:var(--muted); transition:transform .15s; }
.mrow.mx:not(.open) .mcar { transform:rotate(-90deg); }
.mhw { margin:-.15em 0 .35em; padding:.2em 0 .3em; border-left:2px solid var(--line); margin-left:.9em; }
.whw { display:flex; align-items:center; gap:.6em; padding:.25em .5em .25em 1.6em; font-size:.85em; }
.whw .whn { font-weight:600; } .whw small, .whkv small { color:var(--muted); font:.85em var(--mono); }
.whw .wdot.hwok { background:var(--ok, #35c46a); } .whw .wdot.hwbad { background:var(--danger, #f2555a); } .whw .wdot.hwoff { opacity:.3; }
.whkv { display:flex; justify-content:space-between; gap:1em; padding:.1em .5em .1em 1.6em; font-size:.8em; }
.wrow { display:grid; grid-template-columns:auto auto minmax(0,1fr) auto auto auto auto auto; align-items:center; column-gap:.45em; padding:.25em .4em .25em calc(.4em + var(--wd,0) * 1.1em); border-radius:6px; background:var(--inset, color-mix(in srgb, var(--bg) 55%, var(--panel))); }
.wdot { width:.6em; height:.6em; border-radius:50%; background:var(--muted); opacity:.55; display:inline-block; flex:none; }
[data-st="run"] .wdot { background:var(--ok); opacity:1; box-shadow:0 0 6px var(--ok); }
[data-st="pause"] .wdot { background:var(--go); opacity:1; }
.wname { font-weight:600; font-size:.9em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
.wflags { display:inline-grid; grid-template-columns:2.1em 3em 3.9em; gap:.3em; align-items:center; justify-items:stretch; margin-left:.45em; flex:none; font:700 .62em/1 var(--mono); letter-spacing:.06em; text-transform:uppercase; }
.wtvname .wflags { margin-left:.6em; }
.wrow .wflags { margin-right:1.1em; }
.wslot { height:1.9em; }
.wflag { padding-top:.3em; }
.wflag, .wlock { box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; height:1.9em; border-radius:5px; border:1px solid var(--line); background:transparent; color:var(--muted); font-style:normal; }
.wflag.n { opacity:.5; }
.wflag.y { color:var(--fc, var(--accent)); border-color:currentColor; background:color-mix(in srgb, currentColor 14%, transparent); }
.wlock svg { width:1.5em; height:1.5em; display:block; }
.wlock.open { opacity:.5; }
.wlock.locked { color:var(--danger, #f2555a); border-color:currentColor; background:color-mix(in srgb, currentColor 14%, transparent); }
.wlock.hands { color:var(--go, #f0a020); border-color:currentColor; background:color-mix(in srgb, currentColor 14%, transparent); }
.wid { font:500 .75em var(--mono); color:var(--muted); margin-right:.5em; }
.wtime { display:flex; flex-direction:column; align-items:flex-end; line-height:1.05; }
.wtime small { font:600 .5em var(--sans); letter-spacing:.08em; color:var(--muted); opacity:.8; }
.wtime b { font:500 .85em var(--mono); white-space:nowrap; }
.wbtn { display:inline-grid; place-items:center; min-width:2em; height:2em; padding:0 .35em; border-radius:6px; border:1px solid var(--line); background:color-mix(in srgb, var(--panel-2, var(--panel)) 80%, transparent); color:var(--text); cursor:pointer; font:600 .7em var(--sans); }
.wbtn svg { width:1.15em; height:1.15em; display:block; pointer-events:none; }
.wbtn:hover { border-color:var(--muted); }
.wbtn:active { transform:translateY(1px); }
.weye { border-color:transparent; background:transparent; color:var(--muted); min-width:1.8em; }
.weye:hover { color:var(--text); }
.wpp svg:last-child { display:none; }
[data-st="run"] > .wpp, [data-st="run"] .wtvhead > .wpp { color:var(--ok); border-color:color-mix(in srgb, var(--ok) 60%, transparent); }
[data-st="run"] > .wpp svg:first-child, [data-st="run"] .wtvhead > .wpp svg:first-child { display:none; }
[data-st="run"] > .wpp svg:last-child, [data-st="run"] .wtvhead > .wpp svg:last-child { display:block; }
[data-st="pause"] > .wpp, [data-st="pause"] .wtvhead > .wpp { color:var(--go); }
.wstop { color:var(--muted); }
.wtv { flex:1; min-height:0; display:flex; flex-direction:column; gap:4px; position:relative; }
.wtvhead { display:flex; align-items:center; gap:.35em; flex-wrap:wrap; }
.wtvname { display:flex; align-items:center; gap:.4em; font-weight:700; font-size:.95em; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.wzoom { display:inline-flex; align-items:center; gap:2px; }
.wbtn.wz { font-size:.62em; min-width:2.2em; }
.wbtn.wz.wzpm { font-size:1.24em; min-width:1.6em; height:1.6em; padding:0; line-height:1; }   /* − / + twice as big */
.wbtn.on { background:color-mix(in srgb, var(--fc, var(--accent)) 35%, transparent); border-color:var(--fc, var(--accent)); }
.wtvtime { font:500 .8em var(--mono); color:var(--muted); white-space:nowrap; margin-left:auto; }   /* time, then zoom, pushed to the right */
.wtvtime b { color:var(--text); font-weight:500; }
.wtvbody { flex:1; min-height:0; display:flex; border:1px solid var(--line); border-radius:6px; overflow-x:hidden; overflow-y:auto; -webkit-overflow-scrolling:touch; align-items:flex-start; background:color-mix(in srgb, var(--bg) 70%, black); --wrh:1.7em; --wrul:1.3em; }
.wtvlay { flex:none; width:5.5em; min-height:100%; border-right:1px solid var(--line); overflow:hidden; }
.wlname { height:var(--wrh); line-height:var(--wrh); padding:0 .45em; color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; border-bottom:1px solid color-mix(in srgb, var(--line) 50%, transparent); box-sizing:border-box; }
.wlname span { font-size:.68em; }
.wtvlay .wrulsp { height:var(--wrul); border-bottom:1px solid var(--line); }
.wtvscroll { flex:1; min-width:0; min-height:100%; overflow-x:auto; overflow-y:hidden; -webkit-overflow-scrolling:touch; position:relative; }
.wtvcanvas { position:relative; height:calc(var(--wrul) + var(--wn) * var(--wrh)); }
.wruler { position:absolute; left:0; right:0; top:0; height:var(--wrul); border-bottom:1px solid var(--line); }
.wtick { position:absolute; top:0; bottom:0; border-left:1px solid var(--line); }
.wtick span { position:absolute; left:3px; top:.15em; font:.55em var(--mono); color:var(--muted); white-space:nowrap; }
.wlanes { position:absolute; left:0; right:0; top:var(--wrul); bottom:0; }
.wlane { position:absolute; left:0; right:0; top:calc(var(--wr) * var(--wrh)); height:var(--wrh); border-bottom:1px solid color-mix(in srgb, var(--line) 50%, transparent); box-sizing:border-box; }
.wcue { position:absolute; top:calc(var(--wr) * var(--wrh) + .2em); height:calc(var(--wrh) - .4em); box-sizing:border-box; display:flex; align-items:center; white-space:nowrap; overflow:hidden; }
.wcue.media { min-width:3px; background:color-mix(in srgb, var(--accent) 30%, var(--panel)); border:1px solid color-mix(in srgb, var(--accent) 65%, var(--panel)); border-radius:3px; padding:0 .4em; color:var(--text); }
.wcue span { font-size:.62em; }
.wcue.media span { overflow:hidden; text-overflow:ellipsis; }
.wcue.ctl { gap:.3em; overflow:visible; }
.wcue.ctl i { display:grid; place-items:center; width:calc(var(--wrh) - .4em); height:100%; border-radius:3px; color:#fff; background:var(--ok); }
.wcue.ctl i svg { width:70%; height:70%; }
.wcue.ctl.pause i { background:var(--go); } .wcue.ctl.stop i { background:var(--danger); }
.wcue.ctl span { font-size:.62em; background:color-mix(in srgb, var(--ok) 70%, black); padding:0 .4em; border-radius:3px; color:#fff; height:100%; display:flex; align-items:center; }
.wcue.ctl.pause span { background:color-mix(in srgb, var(--go) 70%, black); } .wcue.ctl.stop span { background:color-mix(in srgb, var(--danger) 70%, black); }
.wcue.mark { border-left:2px solid var(--danger); padding-left:.25em; font-weight:700; overflow:visible; }
.wph { position:absolute; top:0; bottom:0; width:2px; margin-left:-1px; background:var(--danger); z-index:3; cursor:ew-resize; touch-action:none; pointer-events:auto; }
.wph::after { content:""; position:absolute; top:0; bottom:0; left:-9px; width:20px; }
.wph.drag { background:#fff; box-shadow:0 0 6px var(--danger); }
.wruler { cursor:ew-resize; touch-action:none; pointer-events:auto; }
.wph::before { content:""; position:absolute; top:0; left:-4px; width:10px; height:.55em; border-radius:2px; background:var(--danger); }
.wtvempty { position:absolute; left:50%; top:60%; transform:translate(-50%,-50%); color:var(--muted); font-size:.8em; pointer-events:none; }
/* very small Monitor / Timeline inspector: keep everything inside the box, drop the least important parts as it shrinks */
.fmon { overflow:hidden; container-type:size; container-name:mon; }
.fmon > .mhead, .fmon > .wtv > .wtvhead { flex:none; min-width:0; }
.fmon .mhead { overflow:hidden; }
.fmon .msum { min-width:0; overflow:hidden; text-overflow:ellipsis; flex:0 1 auto; }
.fmon .mlist { min-height:0; overflow-x:hidden; }
.wtv { overflow:hidden; min-width:0; }
.wtvhead { overflow:hidden; max-height:4.2em; }
.wtvname { flex:0 1 auto; max-width:100%; }
.wtvbody { min-width:0; }
.wrow .wname { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
@container mon (max-width: 480px) { .wtvname .wflags, .wrow .wflags, .wrow .wtime small { display:none; } .wzoom .wfit { display:none; } }
@container mon (max-width: 340px) { .wtvtime, .wzoom, .fmon .msum { display:none; } .wrow .wtime:last-of-type { display:none; } }
@container mon (max-height: 170px) { .wtvbody, .wtvempty { display:none; } }
@container mon (max-height: 100px) { .fmon > .mhead { display:none; } .wtvhead { max-height:none; } .mempty { display:none; } }

`;
  function injectCss(doc) {
    doc = doc || document;
    if (doc.getElementById('wotl-css')) return;
    const st = doc.createElement('style'); st.id = 'wotl-css'; st.textContent = CSS; doc.head.appendChild(st);
  }
  root.WOTL = { html, tick, act, drag, fmt, injectCss, cur, hwDetail };
})(typeof window !== 'undefined' ? window : globalThis);
