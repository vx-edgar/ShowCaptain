'use strict';
// WATCHOUT 7 timeline monitor (main process): show structure + live playback state from a WATCHOUT 7 director.
//
// Uses the WATCHOUT 7 HTTP API on port 3019 (docs.dataton.com, "HTTP REST API"):
//   GET  /v0/show                 the whole show as JSON ({ show: { timelines: { <id>: { name, cues: { <id>: { name, start, … } } } } }, showName, … })
//   GET  /v0/state                playback state of every timeline
//   GET  /v2/sse (/v1, /v0)       Server-Sent Events: { kind: 'playbackState' | 'showRevision' | …, value: … }
//   POST /v0/play|pause|stop/<id> transport for one timeline
// Dataton documents the endpoints but not the JSON inside them. The field names used here come from the
// Bitfocus Companion WATCHOUT 7 module (playbackStatus 'run' | 'pause' | 'stop', cue.start in ms) and are read
// tolerantly. Folders, "always on top" and "autorun" are not documented at all: they are searched for under the
// likely names and reported as unknown (null) when not found. NOT YET TRIED ON A REAL WATCHOUT 7 SYSTEM.
const http = require('http');

const HOST_OK = /^[A-Za-z0-9][A-Za-z0-9.\-:_%]*$/;
const PORT = (process.argv.includes('--sc-test') && Number(process.env.SC_WO_PORT)) || 3019;   // tests point it at a fake director

function request(host, path, { method = 'GET', ms = 3000, max = 32 * 1024 * 1024, port = PORT } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, path, method, timeout: ms, headers: { Accept: 'application/json' } }, (res) => {
      const chunks = []; let n = 0;
      res.on('data', (d) => { n += d.length; if (n > max) { req.destroy(new Error('reply too large')); return; } chunks.push(d); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('no answer from WATCHOUT (port 3019)')));
    req.on('error', (e) => reject(e && e.code === 'ECONNREFUSED' ? new Error('port 3019 closed: turn on the WATCHOUT 7 protocol on the director') : e));
    req.end();
  });
}
const parse = (s) => { try { return JSON.parse(s); } catch (_) { return null; } };
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const num = (...vs) => { for (const v of vs) { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; if (typeof n === 'number' && Number.isFinite(n)) return n; } return null; };
const str = (...vs) => { for (const v of vs) if (typeof v === 'string' && v.trim()) return v.trim(); return ''; };
// JSON.parse puts number-like keys ("0", "12") first in ascending order, which loses WATCHOUT's own order of timelines.
// The show is parsed with those keys marked (KEYMARK + key) so the file order survives; entries() / pick() take the mark off.
const KEYMARK = '\u2060';   // invisible word joiner (control characters are not allowed in JSON strings)
const parseKeepOrder = (s) => parse(String(s).replace(/"(\d+)"(\s*:)/g, `"${KEYMARK}$1"$2`));
const unmark = (k) => (typeof k === 'string' && k[0] === KEYMARK ? k.slice(1) : k);
const pick = (o, k) => (isObj(o) ? (o[k] !== undefined ? o[k] : o[KEYMARK + k]) : undefined);
const entries = (v) => (Array.isArray(v) ? v.map((x, i) => [x && x.id != null ? String(x.id) : String(i), x]) : isObj(v) ? Object.entries(v).map(([k, x]) => [unmark(k), x]) : []);

// ---- playback state
function normStatus(t) {
  const s = t.playbackStatus ?? t.status ?? t.state ?? t.playState;
  if (typeof s === 'string') {
    if (/run|play/i.test(s)) return 'run';
    if (/pause|halt/i.test(s)) return 'pause';
    if (/stop|kill|idle/i.test(s)) return 'stop';
  }
  if (typeof t.running === 'boolean') return t.running ? 'run' : 'pause';     // older builds: listed + not running = paused
  if (typeof t.playing === 'boolean') return t.playing ? 'run' : 'pause';
  return 'stop';
}
// -> { full: bool, list: [{ id, st, time }] }
function normState(v) {
  const root = isObj(v) && isObj(v.value) ? v.value : v;
  const src = isObj(root) && (root.timelines !== undefined) ? root.timelines : root;
  const list = [];
  for (const [k, t] of entries(src)) {
    if (!isObj(t)) continue;
    const id = String(t.id ?? t.timelineId ?? k);
    list.push({ id, st: normStatus(t), time: num(t.timelineTime, t.time, t.position, t.currentTime, t.playheadTime, t.ms) });
  }
  return { list, clock: isObj(root) ? num(root.clockTime) : null };
}

// ---- show structure
const FLAG_ONTOP = /^(is_?)?(always_?on_?top|on_?top|top_?most|always_?top|keep_?on_?top|stay_?on_?top)(_?enabled)?$/i;
const FLAG_AUTO = /^(is_?)?(auto_?run|auto_?start(ed)?|auto_?play|play_?on_?(load|start|open)|run_?on_?(load|start|open)|start_?on_?(load|open)|autorun_?on_?load)(_?enabled)?$/i;
function findFlag(obj, re, depth = 0) {
  if (!isObj(obj) || depth > 2) return null;
  for (const [k, v] of Object.entries(obj)) {
    if (!re.test(k)) continue;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return /^(true|yes|on|1)$/i.test(v);
    if (isObj(v) && typeof v.enabled === 'boolean') return v.enabled;
  }
  for (const k of ['settings', 'properties', 'props', 'options', 'playback', 'config', 'data', 'flags']) {
    const r = findFlag(obj[k], re, depth + 1); if (r !== null) return r;
  }
  return null;
}
const FOLDER_KEYS = ['timelineFolders', 'timelineGroups', 'folders', 'groups', 'timelineTree', 'tree'];
// folder maps: { id -> { name, parent } }, and timeline id -> folder path from a tree, when the show has one
function folderInfo(show) {
  const byId = {}, tlPath = {}, folders = [];
  for (const key of FOLDER_KEYS) {
    const src = show[key]; if (!src) continue;
    const flat = !/tree/i.test(key);                  // timelineFolders / folders / groups: a list of folders (parent links), maybe nested
    const walk = (nodes, path, inFolderList) => {
      for (const [k, n] of entries(nodes)) {
        if (!isObj(n)) { if (typeof n === 'string' || typeof n === 'number') tlPath[String(n)] = path; continue; }
        const kids = n.children ?? n.items ?? n.timelines ?? n.contents ?? n.nodes ?? n.folders;
        const leaf = n.timelineId !== undefined || /timeline/i.test(String(n.type ?? n.kind ?? ''));
        const isFolder = !leaf && (inFolderList || kids !== undefined || /folder|group/i.test(String(n.type ?? n.kind ?? '')));
        if (isFolder) {
          const name = str(n.name, n.title, n.label) || (Array.isArray(n.path) && n.path.length ? String(n.path[n.path.length - 1]) : '') || 'Folder';
          if (Array.isArray(n.path) && n.path.length) folders.push({ path: n.path.map(String), order: num(n.order) });   // WATCHOUT 7: timelineFolders { id: { path: [names], order } }
          byId[String(n.id ?? k)] = { name, parent: n.parent ?? n.parentId ?? null };
          if (kids !== undefined) walk(kids, path.concat(name), false);
        } else {
          const id = n.timelineId ?? n.timeline ?? n.id ?? k;
          tlPath[String(id)] = path;
        }
      }
    };
    walk(src, [], flat);
  }
  return { byId, tlPath, folders };
}
function folderPath(t, id, fi) {
  if (fi.tlPath[id] && fi.tlPath[id].length) return fi.tlPath[id];
  const p = t.folderPath ?? t.path ?? t.folderName;
  if (Array.isArray(p)) return p.map((x) => (fi.byId[String(x)] ? fi.byId[String(x)].name : isObj(x) ? str(x.name) : String(x))).filter(Boolean);
  if (typeof p === 'string' && p.trim()) return p.split(/[\\/]/).map((s) => s.trim()).filter(Boolean);
  const ref = t.folderId ?? t.parentId ?? t.parent ?? t.folder ?? t.group ?? t.groupId;
  if (typeof ref === 'string' && !fi.byId[ref] && ref.trim() && !/^\d+$/.test(ref)) return ref.split(/[\\/]/).map((s) => s.trim()).filter(Boolean);
  if (isObj(ref) && str(ref.name)) return [str(ref.name)];
  if (ref != null && fi.byId[String(ref)]) {
    const out = []; let cur = String(ref), guard = 0;
    while (cur != null && fi.byId[cur] && guard++ < 20) { out.unshift(fi.byId[cur].name); cur = fi.byId[cur].parent == null ? null : String(fi.byId[cur].parent); }
    return out;
  }
  return [];
}
function assetName(show, ref) {
  if (ref == null) return '';
  if (isObj(ref)) return str(ref.name, ref.fileName, ref.file && String(ref.file).split(/[\\/]/).pop());
  const known = show.__assets && show.__assets[String(ref)];      // names fetched from the Asset Manager (asset_infos)
  if (known) return known;
  const maps = [show.assets, show.media, show.mediaAssets, show.assetLibrary];
  for (const m of maps) {
    if (!m) continue;
    const a = Array.isArray(m) ? m.find((x) => x && String(x.id) === String(ref)) : pick(m, ref);
    if (isObj(a)) return str(a.name, a.fileName, a.path && String(a.path).split(/[\\/]/).pop());
  }
  return '';
}
// a media file name anywhere in the cue ("video.mp4", "C:\\media\\loop.mov" -> "loop.mov"), for cues that carry no name of their own
const MEDIA_EXT = /\.(mp4|mov|m4v|avi|mkv|mxf|webm|wmv|mpg|mpeg|hap|png|jpe?g|webp|gif|tiff?|bmp|exr|dpx|svg|psd|wav|mp3|aiff?|flac|ogg|aac|m4a|wo7|watch)$/i;
function fileIn(o, depth = 0) {
  if (typeof o === 'string') { const v = o.trim(); return MEDIA_EXT.test(v) ? v.split(/[\\/]/).pop() : ''; }
  if (!o || typeof o !== 'object' || depth > 3) return '';
  for (const v of Object.values(o)) { const r = fileIn(v, depth + 1); if (r) return r; }
  return '';
}
const CTL = (s) => (typeof s !== 'string' ? '' : /run|play/i.test(s) ? 'run' : /pause|halt/i.test(s) ? 'pause' : /stop|kill/i.test(s) ? 'stop' : '');
function normCue(show, id, c, layerIds, tlNames) {
  const f = Object.assign({}, isObj(c.data) ? c.data : {}, isObj(c.props) ? c.props : {}, isObj(c.properties) ? c.properties : {}, c);
  const start = num(f.start, f.startTime, f.time, f.at) ?? 0;
  let dur = num(f.duration, f.length, f.dur);
  if (dur == null && num(f.end, f.endTime) != null) dur = num(f.end, f.endTime) - start;
  const type = String(f.type ?? f.kind ?? f.cueType ?? '').toLowerCase();
  const ctl = CTL(f.state) || CTL(f.action) || (/control/.test(type) ? CTL(f.command) || 'run' : '');
  let kind = ctl ? 'ctl' : /marker|comment|label|note/.test(type) ? 'mark' : /variable|input|tween/.test(type) ? 'var' : (dur && dur > 0 ? 'media' : 'mark');
  let lay = f.layer ?? f.layerId ?? f.layerIndex ?? f.track ?? f.trackId ?? f.trackIndex ?? f.row;
  if (isObj(lay)) lay = lay.id ?? lay.index;
  let li = layerIds.indexOf(String(lay));
  if (li < 0 && num(lay) != null && layerIds.length === 0) li = num(lay);
  const target = f.timelineId ?? f.targetTimeline ?? f.target;
  // WATCHOUT 7 control cue: timeline "" = this one, { all: {…} } = every timeline, { list: { timelines: [ids], folders } }
  const tgt = f.timeline;
  const ctlWhat = !ctl ? '' : tgt === '' || tgt == null ? '' : isObj(tgt) && tgt.all ? ' all' : isObj(tgt) && isObj(tgt.list) ? ' ' + [...(tgt.list.timelines || []).map((x) => tlNames[String(x)] || 'timeline ' + x), ...(tgt.list.folders || []).map((x) => 'folder ' + (Array.isArray(x) ? x.join('/') : x))].join(', ') : typeof tgt === 'string' || typeof tgt === 'number' ? ' ' + (tlNames[String(tgt)] || tgt) : '';
  const ms = isObj(f.mediaSource) ? f.mediaSource : null;           // WATCHOUT 7 show file: mediaSource { asset: <uuid> } or { composition: <id> }
  const comp = ms && ms.composition != null ? pick(show.compositions, String(ms.composition)) : null;
  const name = str(f.name, f.label, f.title) || (ms && ms.asset != null ? assetName(show, ms.asset) : '') || (isObj(comp) ? str(comp.name) : '') || assetName(show, f.asset ?? f.assetId ?? f.media ?? f.mediaId ?? f.mediaAsset ?? f.source ?? f.content) ||
    str(f.assetName, f.mediaName, f.fileName) || fileIn(f) || (ctl ? ({ run: 'Play', pause: 'Pause', stop: 'Stop' })[ctl] + (ctlWhat.trim() ? ctlWhat : target != null && tlNames[String(target)] ? ' ' + tlNames[String(target)] : '') : '');
  const nm = name || (kind === 'media' ? (comp ? 'Composition' : ms && ms.asset != null ? 'Media (name not available)' : 'Media') : '');
  return { id: String(id), name: nm.slice(0, 120), asset: ms && ms.asset != null ? String(ms.asset) : undefined, start: Math.max(0, start), dur: dur && dur > 0 ? dur : 0, layer: li < 0 ? null : li, kind, ctl };
}
function normTimeline(show, id, t, fi, tlNames) {
  const layersSrc = t.layers ?? t.tracks;
  const layerIds = [], layerNames = [];
  const ls = entries(layersSrc).map(([k, l], i) => ({ k, l, o: isObj(l) ? num(l.order, l.index) ?? i : i }));
  ls.sort((a, b) => a.o - b.o);                                   // WATCHOUT 7: layers { <id>: { name|null, order } }, order 0 = bottom
  for (const { k, l } of ls) {
    layerIds.push(String(isObj(l) ? l.id ?? k : k));
    layerNames.push(isObj(l) ? str(l.name, l.title, l.label) : typeof l === 'string' ? l : '');
  }
  const cues = [];
  for (const [k, c] of entries(t.cues ?? t.items)) { if (isObj(c) && cues.length < 3000) cues.push(normCue(show, k, c, layerIds, tlNames)); }
  // layers: from the show, else from the cues' layer numbers
  let nLayers = layerNames.length;
  for (const c of cues) if (c.layer != null) nLayers = Math.max(nLayers, c.layer + 1);
  const unplaced = cues.filter((c) => c.layer == null);
  if (unplaced.length) { unplaced.forEach((c) => { c.layer = nLayers; }); nLayers += 1; }
  const layers = Array.from({ length: Math.min(nLayers, 200) }, (_, i) => layerNames[i] || `Layer ${i + 1}`);
  const end = cues.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
  const dur = num(t.duration, t.length, t.end, t.totalDuration) ?? end;
  return {
    id, name: str(t.name, t.title) || `Timeline ${id}`, path: folderPath(t, id, fi),
    order: num(t.order, t.index, t.sortIndex, t.sortOrder), dur: Math.max(dur || 0, 0),
    onTop: typeof t.stackingOrder === 'string' ? /top/i.test(t.stackingOrder) : findFlag(t, FLAG_ONTOP),      // WATCHOUT 7: stackingOrder 'Default' | … on top
    auto: findFlag(t, FLAG_AUTO), lock: lockState(t), layers, cues
  };
}
// Timeline lock state. WATCHOUT 7.8 stores it as `locked`: false = open (unlocked), true = locked, 'HandsOff' = hands off
// (confirmed from a real show file with all three). Other spellings are read leniently; null = not reported (no icon is drawn).
function lockState(t) {
  const v = t.locked;
  if (t.handsOff === true || t.handOff === true || t.handsoff === true || t.hands_off === true) return 'hands';
  if (typeof v === 'string') {
    if (/hand/i.test(v)) return 'hands';
    if (/^(lock|true|yes|on)/i.test(v)) return 'locked';
    if (!v || /^(open|unlock|false|no|off|none)/i.test(v)) return 'open';
    return null;
  }
  if (v === true) return 'locked';
  if (v === false) return 'open';
  return null;
}
// Hardware as the show file lists it: the machines (hosts), the display computers (nodesCache) and the displays. Whether each one is
// online right now is not in the show; the live /info of the director is added by the Link. Missing parts stay empty.
function hardwareOf(show) {
  const hosts = isObj(show.hosts) ? show.hosts : {};
  const nodes = entries(show.nodesCache).filter(([, n]) => isObj(n)).map(([k, n]) => ({ id: String(n.machineId ?? k), name: str(n.name, n.hostname, n.machineName), address: str(n.lastKnownAddress, n.address), mac: str(n.mac) }));
  const displays = entries(show.displays).filter(([, d]) => isObj(d)).map(([k, d]) => ({ id: String(k), address: str(d.address), colorSpace: str(d.colorSpace), enabled: d.enabled !== false }));
  return { director: str(hosts.director), assetManager: str(hosts.asset_manager), nodes, displays };
}
// /v0/show JSON -> { name, tls: [...], found: { folders, onTop, auto } }
function normShow(j, assets) {
  const show = isObj(j) && isObj(j.show) ? j.show : (j || {});
  show.__assets = Object.assign({}, isObj(j) && j.assetInfos ? assetNames(j.assetInfos) : null, assets || null);   // /v0/show carries assetInfos (WATCHOUT 7.8)
  const fi = folderInfo(show);
  const raw = entries(show.timelines ?? (isObj(j) ? j.timelines : null));
  const tlNames = {};
  for (const [k, t] of raw) if (isObj(t)) tlNames[String(t.id ?? k)] = str(t.name, t.title);
  const tls = [];
  raw.forEach(([k, t], i) => { if (isObj(t)) { const tl = normTimeline(show, String(t.id ?? k), t, fi, tlNames); if (tl.order == null) tl.order = i; tls.push(tl); } });
  // WATCHOUT order: tree order when there is a tree, else the show's order / numeric ID
  const treeOrder = Object.keys(fi.tlPath);
  tls.sort((a, b) => {
    const ia = treeOrder.indexOf(a.id), ib = treeOrder.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    return (a.order - b.order) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
  });
  return {
    name: str(isObj(j) ? j.showName : '', show.name, show.showName),
    rev: isObj(j) ? (j.revision ?? show.revision ?? null) : null,
    tls,
    folders: fi.folders,
    hw: hardwareOf(show),
    found: { folders: tls.some((t) => t.path.length), onTop: tls.some((t) => t.onTop !== null), auto: tls.some((t) => t.auto !== null), lock: tls.some((t) => t.lock !== null) }
  };
}

// ---- media names: the show only holds asset IDs (mediaSource.asset); names live in the Asset Manager's asset_infos
// ({ infos: { <uuid>: { key, orig_name, path, kind } } } in a .watch file). Where WATCHOUT serves them over HTTP is not
// documented, so a few likely addresses are tried and the first that answers with asset infos is kept. UNTESTED.
// guesses for a live hardware / machine status address (WATCHOUT 7 documents none we could find); "Save WATCHOUT data…" records which answer
const HW_TRIES = ['/v0/nodes', '/v0/hosts', '/v0/machines', '/v0/hardware', '/v0/status', '/v0/displays', '/v0/cluster', '/v0/health', '/v0/diagnostics', '/v0/gpus', '/v0/system', '/v0/license', '/v0/outputs', '/v0/devices', '/v0/midi', '/v0/ltc', '/v0/timecode', '/v0/bridge', '/v0/bridges', '/v0/inputs', '/v0/settings', '/v0/preferences', '/v0/sync'];
const ASSET_TRIES = [[3023, '/asset_infos'], [3023, '/v0/asset_infos'], [3023, '/v0/asset-infos'], [3023, '/api/asset_infos'], [3023, '/v0/assets'], [3023, '/api/assets'], [3023, '/assets'], [3023, '/infos'], [3019, '/v0/asset-infos'], [3019, '/v0/assets']];
function assetNames(j) {
  const out = {}; let n = 0;
  const add = (k, a) => { if (!isObj(a)) return; const nm = str(a.orig_name, a.origName, a.name, a.fileName) || (Array.isArray(a.path) && a.path.length ? String(a.path[a.path.length - 1]) : ''); const key = String(a.key ?? a.id ?? k); if (nm && key) { out[unmark(key)] = nm.split(/[\\/]/).pop(); n++; } };
  const src = isObj(j) ? (j.infos ?? j.assets ?? j.items ?? j) : j;
  for (const [k, a] of entries(src)) add(k, a);
  return n ? out : null;
}

// ---- one director connection: show (polled + on showRevision), playback (SSE, else polling)
class Link {
  constructor(host, emit) {
    this.host = host; this.emit = emit;
    this.show = null; this.body = ''; this.rev = null;
    this.info = null; this.state = {}; this.ok = false; this.err = 'connecting…'; this.via = '';
    this.sse = null; this.sseIdx = 0; this.timers = []; this.alive = false; this.pollT = 0; this.stateT = 0;
  }
  start() {
    this.alive = true;
    this.loadShow(); this.loadState(); this.openSse(); this.loadInfo();
    this.timers.push(setInterval(() => this.loadInfo(), 30000));
    this.timers.push(setInterval(() => this.loadShow(), 15000));
    this.timers.push(setInterval(() => this.loadState(), this.via === 'poll' ? 1000 : 10000));
  }
  stop() {
    this.alive = false;
    this.timers.forEach(clearInterval); this.timers = [];
    clearTimeout(this.pollT); clearTimeout(this.reT);
    if (this.sse) { try { this.sse.destroy(); } catch (_) { /* */ } this.sse = null; }
  }
  setErr(err) { const was = this.ok + this.err; this.ok = !err; this.err = err || ''; if (was !== this.ok + this.err) this.emit('status', this); }
  async loadShow() {
    try {
      const r = await request(this.host, '/v0/show', { ms: 5000 });
      if (r.status >= 400) throw new Error('WATCHOUT replied ' + r.status + ' to /v0/show');
      if (r.body === this.body) return this.setErr('');
      const j = parseKeepOrder(r.body); if (!j) throw new Error('WATCHOUT sent a show that is not JSON');
      this.body = r.body; this.json = j; this.show = normShow(j, this.assets); this.rev = this.show.rev;
      this.setErr(''); this.emit('show', this);
      if (this.show.tls.some((t) => t.cues.some((c) => c.asset && !(this.assets && this.assets[c.asset])))) this.loadAssets();
    } catch (e) { if (this.alive) this.setErr(String(e.message || e)); }
  }
  async loadInfo() {
    try {
      const r = await request(this.host, '/info', { ms: 3000 });
      const j = r.status < 400 ? parse(r.body) : null;
      if (isObj(j)) { const s = JSON.stringify(j); if (s !== this.infoS) { this.infoS = s; this.info = j; this.emit('show', this); } }
    } catch (_) { /* reported by loadShow */ }
  }
  async loadAssets() {
    if (this.assetBusy || Date.now() - (this.assetAt || 0) < (this.assetPath ? 10000 : 300000)) return;
    this.assetBusy = true; this.assetAt = Date.now();
    const tries = this.assetPath ? [this.assetPath] : ASSET_TRIES;
    for (const [port, path] of tries) {
      try {
        const r = await request(this.host, path, { ms: 2500, port });
        const names = r.status < 400 ? assetNames(parse(r.body)) : null;
        if (names) {
          this.assetPath = [port, path]; this.assets = names;
          if (this.json) { this.show = normShow(this.json, names); this.emit('show', this); }
          break;
        }
      } catch (_) { /* try the next one */ }
    }
    this.assetBusy = false;
  }
  async loadState() {
    try {
      const r = await request(this.host, '/v0/state', { ms: 2500 });
      if (r.status >= 400) return;
      const j = parse(r.body); if (j) this.applyState(j, true);
    } catch (_) { /* reported by loadShow */ }
  }
  applyState(v, full) {
    const { list } = normState(v);
    const now = Date.now(), seen = new Set();
    for (const t of list) {
      seen.add(t.id);
      const prev = this.state[t.id] || {};
      this.state[t.id] = { st: t.st, time: t.time != null ? t.time : (t.st === 'stop' ? 0 : prev.time || 0), at: now };
    }
    if (full) for (const id of Object.keys(this.state)) if (!seen.has(id)) this.state[id] = { st: 'stop', time: 0, at: now };   // not listed = stopped
    this.emit('state', this);
  }
  openSse() {
    const paths = ['/v2/sse', '/v1/sse', '/v0/sse'];
    if (!this.alive) return;
    if (this.sseIdx >= paths.length) { this.via = 'poll'; this.emit('status', this); this.pollLoop(); return; }
    const path = paths[this.sseIdx];
    const req = http.get({ host: this.host, port: PORT, path, headers: { Accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode === 404 || res.statusCode === 405) { res.resume(); this.sseIdx++; this.openSse(); return; }
      if (res.statusCode >= 400) { res.resume(); this.retrySse(); return; }
      this.via = path.slice(1, 3) + ' events'; this.emit('status', this);
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (d) => {
        buf += d; if (buf.length > 8 * 1024 * 1024) buf = '';
        let i;
        while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
          let ev = '', data = '';
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) data += (data ? '\n' : '') + line.slice(5).replace(/^ /, '');
          }
          if (data) this.onEvent(ev, data, path === '/v2/sse');
        }
      });
      res.on('end', () => this.retrySse());
      res.on('error', () => this.retrySse());
    });
    req.on('error', () => this.retrySse());
    req.setTimeout(0);
    this.sse = req;
  }
  retrySse() { if (!this.alive) return; this.sse = null; clearTimeout(this.reT); this.reT = setTimeout(() => this.openSse(), 2500); }
  pollLoop() { if (!this.alive) return; this.loadState().finally(() => { this.pollT = setTimeout(() => this.pollLoop(), 1000); }); }
  onEvent(ev, data, diff) {
    const j = parse(data); if (!j) return;
    const kind = String(j.kind || ev || '').toLowerCase();
    const value = j.value !== undefined ? j.value : j;
    if (kind === 'playbackstate') this.applyState(value, !diff);
    else if (kind === 'showrevision') { const r = isObj(value) ? value.revision : value; if (r !== this.rev) { this.rev = r; this.loadShow(); } }
  }
  snapshot(withShow) {
    const o = { host: this.host, ok: this.ok, err: this.err, via: this.via, now: Date.now(), state: this.state };
    o.info = this.info;
    if (withShow) o.show = this.show;
    return o;
  }
}

// ---- the set of directors the Surface wants to watch
class WoHub {
  constructor(send) { this.send = send; this.links = new Map(); this.t = new Map(); }
  watch(hosts) {
    const want = new Set((Array.isArray(hosts) ? hosts : []).map((h) => String(h || '').trim()).filter((h) => HOST_OK.test(h)).slice(0, 8));
    for (const [h, l] of this.links) if (!want.has(h)) { l.stop(); this.links.delete(h); this.send('wo:gone', { host: h }); }
    for (const h of want) {
      if (this.links.has(h)) { this.send('wo:show', this.links.get(h).snapshot(true)); continue; }
      const l = new Link(h, (what, link) => this.changed(what, link));
      this.links.set(h, l); l.start();
    }
  }
  changed(what, link) {
    if (what === 'show' || what === 'status') { this.send('wo:show', link.snapshot(true)); return; }
    // playback: at most ~12 updates a second
    if (this.t.get(link.host)) return;
    this.t.set(link.host, setTimeout(() => { this.t.delete(link.host); this.send('wo:state', link.snapshot(false)); }, 80));
  }
  async cmd(host, id, act, time) {
    if (!HOST_OK.test(String(host || ''))) throw new Error('no WATCHOUT director');
    if (!['play', 'pause', 'stop', 'seek'].includes(act) || !/^[\w-]+$/.test(String(id))) throw new Error('bad timeline command');
    const l0 = this.links.get(host), s0 = l0 && l0.state[id];
    const ms = Math.max(0, Math.round(Number(time) || 0));
    // seek: jump-to-time keeps it playing if it was playing, otherwise it waits there paused
    const path = act === 'seek' ? `/v0/jump-to-time/${encodeURIComponent(id)}?time=${ms}&state=${s0 && s0.st === 'run' ? 'play' : 'pause'}` : `/v0/${act}/${encodeURIComponent(id)}`;
    const r = await request(host, path, { method: 'POST', ms: 2500 });
    if (r.status >= 400) throw new Error(`WATCHOUT replied ${r.status}${r.body ? ': ' + r.body.slice(0, 120) : ''}`);
    const l = this.links.get(host);
    if (l) {                                                 // show it at once; the next state update confirms
      const s = l.state[id] || { st: 'stop', time: 0, at: Date.now() };
      const now = Date.now(), cur = s.st === 'run' ? s.time + (now - s.at) : s.time;
      l.state[id] = act === 'seek' ? { st: s.st === 'run' ? 'run' : 'pause', time: ms, at: now } : act === 'play' ? { st: 'run', time: cur, at: now } : act === 'pause' ? { st: 'pause', time: cur, at: now } : { st: 'stop', time: 0, at: now };
      this.send('wo:state', l.snapshot(false));
      setTimeout(() => l.loadState(), 300);
    }
    return { ok: true };
  }
  // raw replies, for checking the field names against a real director
  async raw(host) {
    if (!HOST_OK.test(String(host || ''))) throw new Error('no WATCHOUT director');
    const out = { host, at: new Date().toISOString() };
    for (const p of ['/info', '/v0/timelines', '/v0/state', '/v0/show', ...HW_TRIES]) {
      try { const r = await request(host, p, { ms: 5000 }); out[p] = { status: r.status, json: parse(r.body) ?? r.body.slice(0, 20000) }; } catch (e) { out[p] = { error: String(e.message || e) }; }
    }
    // where are the media names? the Asset Manager web page (port 3023) and a few likely addresses
    for (const [port, p] of [[3023, '/'], ...ASSET_TRIES]) {
      const k = `:${port}${p}`;
      try { const r = await request(host, p, { ms: 3000, port }); out[k] = { status: r.status, json: parse(r.body) ?? r.body.slice(0, 30000) }; } catch (e) { out[k] = { error: String(e.message || e) }; }
    }
    return out;
  }
  stopAll() { for (const l of this.links.values()) l.stop(); this.links.clear(); }
}

module.exports = { WoHub, normShow, normState, parseKeepOrder, assetNames };
