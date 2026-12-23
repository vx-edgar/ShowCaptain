/* Device map: a picture of what Show Captain talks to, plus a status list.
   Pure HTML strings, shared by the Surface window (renderer/app.js) and the iPad / browser remote (remote/index.html).
   Model m = {
     w: width in px of the drawing area, narrow: true while the side pane is open (list shows dots instead of NET / CMD / FB words),
     tc: { text, sub }                                  (the centre box)
     devs: [{ key, name, ip, group, side: 'in' | 'out', proto, cls: ok | warn | off | wait | na, text, net, cmd, fb }]   (net / cmd / fb: true, false or null = can't be known)
     sel: key of the selected device, filter: 'all' | 'problems', q: search text, busy: bool, sum: text, empty: text
   }
   Clickable parts carry data-dm="sel | filter | testall" plus data-key or data-v. Drawing only; the caller owns state and clicks. */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const GROUP_ORDER = ['Timecode in', 'Control in', 'WATCHOUT', 'Resolume', 'Hive', 'vMix', 'Millumin', 'StageWall', 'Kommander'];
  const pip = (v) => `<i class="dmp ${v === true ? 'y' : v === false ? 'n' : 'q'}"></i>`;
  const dot = (d) => `<i class="dmd ${d.cls}"></i>`;
  const wirePath = (x1, y1, x2, y2) => { const mx = (x2 - x1) * 0.55; return `M${x1} ${y1} C${x1 + mx} ${y1} ${x2 - mx} ${y2} ${x2} ${y2}`; };

  function svg(m, ins, outs) {
    const W = Math.max(480, m.w - 40), rows = Math.max(ins.length, outs.length, 5);
    const H = Math.max(196, rows * 19 + 24), hw = Math.min(260, Math.max(170, W * 0.2)), hh = 66, hx = (W - hw) / 2, hy = (H - hh) / 2;
    const lx = Math.min(190, W * 0.17), rx = W - Math.min(200, W * 0.2);
    const yAt = (i, n) => (n <= 1 ? H / 2 : 14 + i * ((H - 28) / (n - 1)));
    const path = (d, p) => `<path class="dmw ${d.cls}${d.key === m.sel ? ' sel' : ''}" d="${p}"/>`;
    const label = (d, x, y, cls) => `<div class="dml ${cls}${d.key === m.sel ? ' sel' : ''}" data-dm="sel" data-key="${esc(d.key)}" style="left:${x}px;top:${y - 9}px">${dot(d)}<span>${esc(d.name)}</span></div>`;
    let w = '', l = '';
    ins.forEach((d, i) => { const y = yAt(i, ins.length); w += path(d, wirePath(lx, y, hx, H / 2)); l += label(d, 12, y, 'in'); });
    outs.forEach((d, i) => { const y = yAt(i, outs.length); w += path(d, wirePath(hx + hw, H / 2, rx - 6, y)); l += label(d, rx, y, 'out'); });
    return `<div class="dmmap" style="width:${W}px;height:${H}px"><svg width="${W}" height="${H}" aria-hidden="true">${w}</svg>${l}
      <div class="dmhub" style="left:${hx}px;top:${hy}px;width:${hw}px;height:${hh}px"><b>Show Captain</b><span class="dmtc">${esc((m.tc && m.tc.text) || '--:--:--:--')}</span>${m.tc && m.tc.sub ? `<small>${esc(m.tc.sub)}</small>` : ''}</div></div>`;
  }

  function list(m, devs) {
    const nw = !!m.narrow;
    const cell = (d) => `<div class="dmrow${d.key === m.sel ? ' sel' : ''}" data-dm="sel" data-key="${esc(d.key)}">${dot(d)}<b>${esc(d.name)}</b><span class="dmip">${esc(d.ip || '—')}</span>${nw ? '' : '<span class="dmprot">' + esc(d.proto || '') + '</span>'}<span class="dmpips">${pip(d.net)}${pip(d.cmd)}${pip(d.fb)}</span><span class="dmst ${d.cls}">${esc(d.text)}</span></div>`;
    const head = `<div class="dmrow dmh"><span></span><span>Device</span><span>Address</span>${nw ? '' : '<span>Protocol</span>'}<span class="dmpips"><i>N</i><i>C</i><i>F</i></span><span>State</span></div>`;
    const groups = [];
    for (const d of devs) { let g = groups.find((x) => x.name === d.group); if (!g) groups.push(g = { name: d.group, items: [] }); g.items.push(d); }
    groups.sort((a, b) => { const i = GROUP_ORDER.indexOf(a.name), j = GROUP_ORDER.indexOf(b.name); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.name.localeCompare(b.name); });
    const body = groups.map((g) => `<div class="dmsec">${esc(g.name)} <i>${g.items.filter((d) => d.cls === 'ok').length}/${g.items.length} ready</i></div>${g.items.map(cell).join('')}`).join('');
    return `<div class="dmlist${nw ? ' narrow' : ''}">${head}${body || `<div class="dmempty">${esc(m.empty || 'Nothing to show.')}</div>`}</div>`;
  }

  const isProblem = (d) => d.cls === 'off' || d.cls === 'warn';
  function html(m) {
    const all = m.devs || [], q = String(m.q || '').trim().toLowerCase();
    const shown = all.filter((d) => (m.filter !== 'problems' || isProblem(d)) && (!q || (d.name + ' ' + d.ip + ' ' + d.group).toLowerCase().includes(q)));
    const ins = all.filter((d) => d.side === 'in'), outs = all.filter((d) => d.side !== 'in');
    const prob = all.filter(isProblem).length;
    return `<div class="dm">${svg(m, ins, outs)}
      <div class="dmtool"><input class="dmq" type="search" data-dm="q" placeholder="Search devices…" value="${esc(m.q || '')}" spellcheck="false">
        <button class="dmchip${m.filter !== 'problems' ? ' on' : ''}" data-dm="filter" data-v="all">All ${all.length}</button><button class="dmchip${m.filter === 'problems' ? ' on' : ''}" data-dm="filter" data-v="problems">Problems ${prob}</button>
        <span class="dmsum">${esc(m.sum || '')}</span><button class="dmchip" data-dm="testall">${m.busy ? 'Checking…' : 'Test all'}</button></div>
      ${list(m, shown)}</div>`;
  }
  const api = { html, esc, isProblem };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DM = api;
})(typeof window !== 'undefined' ? window : globalThis);
