// Device map print / PDF (Edgar's pick, 2026-12-18), landscape: page 1 = IP patch sheet (show details + every device with
// its checks, notes and an On site tick box); next page = the map diagram. Pure: takes plain data, returns a whole HTML document.
// The page footer (time stamp, show name, page numbers) comes from Electron's print / printToPDF header-footer options.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const COL = { ok: '#0f7b0f', warn: '#b26b00', err: '#c42b1c', na: '#8a8a8a' };
  const CSS = `
@page { size: A4 landscape; margin: 12mm 12mm 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; }
body { font: 10.5px/1.4 "Segoe UI", -apple-system, "SF Pro Text", Inter, system-ui, sans-serif; color: #1b1b1b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.mono { font-family: "Cascadia Mono", Consolas, Menlo, "JetBrains Mono", monospace; font-size: 10px; }
.mute { color: #5f6368; }
h1 { font-size: 22px; margin: 0; font-weight: 650; letter-spacing: -.3px; }
h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .8px; color: #5f6368; margin: 18px 0 6px; font-weight: 600; }
.brand { display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 11px; color: #5f6368; }
.brand svg { width: 16px; height: 16px; }
.top { display: grid; grid-template-columns: 1fr auto; gap: 20px; align-items: start; border-bottom: 2px solid #1b1b1b; padding-bottom: 10px; margin-bottom: 10px; }
.top .t { display: flex; gap: 14px; align-items: baseline; }
.top .r { text-align: right; } .top .r div:first-child { font-size: 9px; text-transform: uppercase; letter-spacing: .6px; color: #5f6368; }
.top .r div + div { font-weight: 600; font-size: 11px; margin-top: 4px; }
.kv3 { display: grid; grid-template-columns: auto 1fr auto 1fr auto 1fr; gap: 3px 12px; margin-top: 6px; }
.kv3 > span:nth-child(odd) { color: #5f6368; }
.diagram { break-before: page; }
.legend { display: flex; gap: 18px; margin-top: 8px; font-size: 9.5px; color: #5f6368; }
.tick { width: 12px; height: 12px; border: 1.3px solid #1b1b1b; border-radius: 2px; display: inline-block; }
.head { display: flex; justify-content: space-between; align-items: center; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; vertical-align: middle; margin-right: 3px; }
.dot.na { background: transparent !important; border: 1.5px solid #8a8a8a; }
.st { white-space: nowrap; }
.map { border: 1px solid #d6d6d6; border-radius: 6px; display: block; width: 100%; height: auto; break-inside: avoid; }
table { border-collapse: collapse; width: 100%; }
th { text-align: left; font-weight: 600; font-size: 9.5px; color: #5f6368; text-transform: uppercase; letter-spacing: .4px; padding: 5px 6px; border-bottom: 1.5px solid #1b1b1b; }
td { padding: 5px 6px; border-bottom: 1px solid #d6d6d6; vertical-align: top; }
tr { break-inside: avoid; }
tr.grp td { background: #f3f3f3; font-weight: 650; padding-top: 7px; }
.chk { display: inline-flex; gap: 3px; align-items: center; margin-right: 8px; white-space: nowrap; }
.chk i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; border: 1px solid #8a8a8a; }
.chk i.y { background: #0f7b0f; border-color: #0f7b0f; } .chk i.n { background: #c42b1c; border-color: #c42b1c; }
.small { font-size: 9px; }`;
  const LOGO = '<svg viewBox="0 0 16 16"><path d="M3 3l4 5-4 5M7 3l4 5-4 5" fill="none" stroke="#0067c0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const dot = (s) => `<span class="dot ${s}" style="background:${COL[s] || COL.na}"></span>`;
  const st = (d) => `<span class="st" style="color:${COL[d.s] || COL.na}">${dot(d.s)}${esc(d.x)}</span>`;
  const yn = (v) => `<i class="${v === true ? 'y' : v === false ? 'n' : ''}"></i>`;
  const checks = (d) => (d.net == null && d.cmd == null && d.fb == null ? '<span class="mute">—</span>' : `<span class="chk">${yn(d.net)}Net</span><span class="chk">${yn(d.cmd)}Cmd</span><span class="chk">${yn(d.fb)}Feedback</span>`);
  function map(ins, outs, pc) {           // inputs left, Show Captain in the middle, controlled gear right
    // shortcut: past ~30 devices the diagram grows taller than a landscape page and carries on to the next one
    const w = 1040, bw = 230, h = Math.max(520, outs.length * 24 + 30, ins.length * 40 + 30), cx = w * 0.4, mid = h / 2;
    const gi = (h - 30) / Math.max(1, ins.length), go = (h - 30) / Math.max(1, outs.length), bh = Math.min(32, go - 5, gi - 5);
    const box = (x, y, d, sub) => `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="5" fill="#fff" stroke="${d.s === 'err' ? COL.err : '#bdbdbd'}"/>`
      + `<circle cx="${x + 12}" cy="${y + bh / 2}" r="4" fill="${d.s === 'na' ? '#fff' : COL[d.s] || COL.na}" stroke="${d.s === 'na' ? COL.na : 'none'}"/>`
      + (bh >= 24 ? `<text x="${x + 23}" y="${y + bh / 2 - 2}" font-size="10" font-weight="600" fill="#1b1b1b">${esc(d.n)}</text><text x="${x + 23}" y="${y + bh / 2 + 9}" font-size="8.5" fill="#5f6368">${esc(sub)}</text>`
        : `<text x="${x + 23}" y="${y + bh / 2 + 3.5}" font-size="9" fill="#1b1b1b"><tspan font-weight="600">${esc(d.n)}</tspan> · ${esc(sub)}</text>`);
    let s = `<svg class="map" viewBox="0 0 ${w} ${h}" font-family="Segoe UI, -apple-system, Inter, sans-serif">`;
    ins.forEach((d, i) => { const y = 15 + i * gi + (gi - bh) / 2; s += `<path d="M${14 + bw} ${y + bh / 2} C ${cx - 40} ${y + bh / 2}, ${cx - 70} ${mid}, ${cx - 60} ${mid}" fill="none" stroke="#9e9e9e" stroke-width="1.2"/>` + box(14, y, d, d.t); });
    outs.forEach((d, i) => {
      const y = 15 + i * go + (go - bh) / 2, bad = d.s === 'err';
      s += `<path d="M${cx + 60} ${mid} C ${cx + 130} ${mid}, ${w - bw - 110} ${y + bh / 2}, ${w - bw - 14} ${y + bh / 2}" fill="none" stroke="${bad ? COL.err : '#9e9e9e'}"${bad ? ' stroke-dasharray="4 3"' : ''} stroke-width="1.2"/>` + box(w - bw - 14, y, d, d.t + (d.ip ? ' · ' + d.ip : ''));
    });
    s += `<rect x="${cx - 60}" y="${mid - 24}" width="120" height="48" rx="8" fill="#0067c0"/><text x="${cx}" y="${mid - 3}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">Show Captain</text>`
      + `<text x="${cx}" y="${mid + 12}" text-anchor="middle" font-size="9" fill="#dbe9f7">${esc(pc || '')}</text>`;
    return s + '</svg>';
  }
  // data: { show: { name, ver, pc, details: [[label, value, mono?]] }, stamp, groups: [[title, [device]]] }
  // device: { n, t, sub, ip, p, s: ok|warn|err|na, x, net, cmd, fb, note }; the first group is the inputs (timecode, Stream Deck, remote)
  function html(data) {
    const G = data.groups.filter((g) => g[1].length), ins = (data.groups[0] || [, []])[1], outs = data.groups.slice(1).flatMap((g) => g[1]);
    const n = (s) => outs.filter((d) => d.s === s).length;
    const sum = `${n('ok')} ready · ${n('warn')} warning · ${n('err')} not answering · ${n('na')} can’t confirm`;
    const brand = `<div class="brand">${LOGO}Show Captain ${esc(data.show.ver || '')}</div>`;
    const top = (sub, label) => `<div class="top"><div><div class="t"><h1>${esc(data.show.name)}</h1>${brand}</div>${sub}</div><div class="r"><div>${label}</div><div>${esc(data.stamp)}</div></div></div>`;
    const kv = data.show.details.concat([['Status', sum]]).map(([k, v, mono]) => `<span>${esc(k)}</span><span${mono ? ' class="mono"' : ''}>${esc(v)}</span>`).join('');
    const rows = G.map(([g, l]) => `<tr class="grp"><td colspan="8">${esc(g)} <span class="mute" style="font-weight:400">· ${l.length}</span></td></tr>`
      + l.map((d) => `<tr><td><b>${esc(d.n)}</b></td><td>${esc(d.t)}${d.sub ? `<div class="mute small">${esc(d.sub)}</div>` : ''}</td><td class="mono">${esc(d.ip || '—')}</td><td class="mono">${esc(d.p || '—')}</td><td>${st(d)}</td><td>${checks(d)}</td><td class="mute">${esc(d.note || '')}</td><td><span class="tick"></span></td></tr>`).join('')).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(data.show.name)} · Device map</title><style>${CSS}</style></head><body>
<section class="sheet">
  ${top(`<div class="kv3">${kv}</div>`, 'IP patch sheet')}
  <table><thead><tr><th>Device</th><th>Type</th><th>Address</th><th>Port</th><th>Status</th><th>Checks</th><th>Notes</th><th>On site</th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="mute">No devices yet.</td></tr>'}</tbody></table>
</section>
<section class="diagram">
  ${top(`<div class="mute" style="margin-top:3px">${esc(data.show.tc || '')}${data.show.tc ? ' · ' : ''}${sum}</div>`, 'Device map diagram')}
  ${map(ins, outs, data.show.pc)}
  <div class="legend"><span>${dot('ok')} ready</span><span>${dot('warn')} warning</span><span>${dot('err')} not answering (dashed line)</span><span>${dot('na')} online, can’t confirm (OSC / UDP never answer)</span></div>
</section>
</body></html>`;
  }
  const api = { html };
  if (typeof window !== 'undefined') window.SCDevPrint = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
