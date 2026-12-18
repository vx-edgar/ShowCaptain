'use strict';
// Host for Bitfocus Companion connection modules (Devices ▸ Companion modules). Runs in the main process.
//
// A Companion module is a Node program that talks to its host over Node's child-process IPC ("nodejs-ipc").
// Show Captain starts each connection as its own child process (the app's own Node, ELECTRON_RUN_AS_NODE) and speaks the
// host side of that protocol, written from the public @companion-module/base 1.x sources (host-api/api.d.ts, ipc-wrapper.js,
// entrypoint.js, module-api/base.js). Supported: module API 1.x and 2.x. A 2.x module exports its instance class instead of
// talking IPC itself, so for those the child process is companion2-host.mjs, which loads the module with the official
// @companion-module/host library and speaks the same IPC as a 1.x module.
//
// What is done: start / stop, init with the saved config, config fields, config changes, the module's action list,
// the module's presets (button "down" actions), status, log, run one action.
// What is NOT done (shown to the user as limits): feedbacks and variables (read, never shown), Bonjour search, module
// HTTP handler, action recorder, shared UDP sockets, sending OSC through the host, upgrade scripts for steps saved with an
// older module version, $(variables) in action options (text goes through as typed).
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_LOG = 200;

// ---- module packages on disk ------------------------------------------------------------------------------------
function readManifest(dir) {
  const manifestPath = path.join(dir, 'companion', 'manifest.json');
  let m;
  try { m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch (_) { throw new Error('No companion/manifest.json in that folder: it is not a Companion module'); }
  if (!m || typeof m !== 'object' || (m.type && m.type !== 'connection')) throw new Error('This is not a Companion connection module');
  const rt = m.runtime || {};
  if (rt.api !== 'nodejs-ipc') throw new Error('This module does not use the Node.js module API');
  let apiVersion = String(rt.apiVersion || ''), major = Number(apiVersion.split('.')[0]);
  if (major === 0 || !apiVersion) {          // "0.0.0" = a module used straight from its source folder ("dev mode"): the real version is the module library it carries
    try { apiVersion = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', '@companion-module', 'base', 'package.json'), 'utf8')).version || ''; major = Number(apiVersion.split('.')[0]); }
    catch (_) { apiVersion = ''; major = NaN; }
  }
  const entry = path.resolve(path.dirname(manifestPath), String(rt.entrypoint || '../main.js'));
  const rel = path.relative(dir, entry);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('The module entry file is outside its folder');
  if (!fs.existsSync(entry)) throw new Error(`The module's program file is missing (${path.basename(entry)}). Use the packaged module, not the source code`);
  return {
    id: String(m.id || path.basename(dir)), name: String(m.name || m.id || path.basename(dir)), manufacturer: String(m.manufacturer || ''),
    products: Array.isArray(m.products) ? m.products.map(String).slice(0, 20) : [], version: String(m.version || ''), description: String(m.description || '').slice(0, 400),
    dir, entry, manifestPath, apiVersion,
    supported: major === 1 || major === 2, api2: major === 2, why: major === 1 || major === 2 ? '' : (apiVersion ? `This module uses Companion module API ${apiVersion}; Show Captain supports API 1.x and 2.x` : 'The module says its API version is 0.0.0 (a source copy) and has no node_modules folder to tell which one: run yarn install in the module folder first')
  };
}
function findRoot(dir) {          // the folder that holds companion/manifest.json: the folder itself, or one folder inside it (packages unpack to "pkg/")
  const tries = [dir];
  try { for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); if (fs.statSync(p).isDirectory()) tries.push(p); } } catch (_) { /* */ }
  for (const d of tries) if (fs.existsSync(path.join(d, 'companion', 'manifest.json'))) return d;
  throw new Error('No companion/manifest.json found: it is not a Companion module');
}
// src = a folder (used where it is) or a .tgz package (unpacked into destRoot with the system tar: Windows 10+, macOS)
function install(src, destRoot) {
  return new Promise((resolve, reject) => {
    try {
      const st = fs.statSync(src);
      if (st.isDirectory()) return resolve(readManifest(findRoot(src)));
      if (!/\.(tgz|tar\.gz)$/i.test(src)) throw new Error('Choose a module folder or a .tgz module package');
      const dest = path.join(destRoot, path.basename(src).replace(/\.(tgz|tar\.gz)$/i, '').replace(/[^\w.-]/g, '_') + '-' + Date.now().toString(36));
      fs.mkdirSync(dest, { recursive: true });
      cp.execFile('tar', ['-xzf', src, '-C', dest], { windowsHide: true }, (err, _o, se) => {
        if (err) return reject(new Error('Could not unpack the package: ' + String(se || err.message).trim().slice(0, 200)));
        try { resolve(readManifest(findRoot(dest))); } catch (e) { reject(e); }
      });
    } catch (e) { reject(e); }
  });
}

// The actions a preset runs when its button is pressed: the first step that has any, its "down" actions, then the actions the step
// holds under a delay number (step[500] = { actions: [...] } or an array) with that delay added. Release, rotate and feedback are not used.
function pressActions(p) {
  const out = [], add = (a, extra) => { if (a && typeof a.actionId === 'string') out.push({ actionId: a.actionId, options: a.options && typeof a.options === 'object' ? a.options : {}, delay: Math.max(0, (Number(a.delay) || 0) + extra) }); };
  for (const st of Array.isArray(p.steps) ? p.steps : []) {
    if (!st || typeof st !== 'object') continue;
    (Array.isArray(st.down) ? st.down : []).forEach((a) => add(a, 0));
    Object.keys(st).filter((k) => /^\d+$/.test(k)).sort((a, b) => a - b).forEach((k) => { const g = st[k], arr = Array.isArray(g) ? g : g && Array.isArray(g.actions) ? g.actions : []; arr.forEach((a) => add(a, Number(k))); });
    if (out.length) break;
  }
  return out;
}

// ---- the IPC wire format (same as @companion-module/base 1.x host-api/ipc-wrapper.js; payloads are EJSON, plain JSON + $binary / $date) ----
const dec = (s) => (s ? JSON.parse(s, (_k, v) => (v && typeof v === 'object' ? (typeof v.$binary === 'string' ? Buffer.from(v.$binary, 'base64') : (typeof v.$date === 'number' ? new Date(v.$date) : v)) : v)) : undefined);
class Ipc {
  constructor(handlers, send) { this.h = handlers; this.send = send; this.n = 1; this.pending = new Map(); }
  call(name, payload, ms) {
    return new Promise((resolve, reject) => {
      const id = this.n++; if (this.n > 1 << 28) this.n = 1;
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error(`${name}: no answer from the module`)); }, ms || 5000);
      this.pending.set(id, { resolve, reject, t });
      this.send({ direction: 'call', name, payload: JSON.stringify(payload), callbackId: id });
    });
  }
  notify(name, payload) { this.send({ direction: 'call', name, payload: JSON.stringify(payload), callbackId: undefined }); }
  failAll(why) { for (const [id, p] of this.pending) { clearTimeout(p.t); p.reject(new Error(why)); this.pending.delete(id); } }
  receive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.direction === 'call') {
      const h = this.h[msg.name], reply = (ok, payload) => { if (msg.callbackId) this.send({ direction: 'response', callbackId: msg.callbackId, success: ok, payload }); };
      if (!h) return reply(false, JSON.stringify({ message: `Unknown command "${msg.name}"` }));
      let data; try { data = dec(msg.payload); } catch (_) { return reply(false, JSON.stringify({ message: 'bad payload' })); }
      Promise.resolve().then(() => h(data)).then((r) => reply(true, r === undefined ? undefined : JSON.stringify(r)), (e) => reply(false, JSON.stringify({ message: String((e && e.message) || e) })));
    } else if (msg.direction === 'response') {
      const p = this.pending.get(msg.callbackId); if (!p) return;
      this.pending.delete(msg.callbackId); clearTimeout(p.t);
      let data; try { data = dec(msg.payload); } catch (_) { /* */ }
      if (msg.success) p.resolve(data); else p.reject(new Error((data && data.message) || (typeof data === 'string' ? data : 'the module reported an error')));
    }
  }
}

// ---- one connection = one module process -----------------------------------------------------------------------
class Conn {
  constructor(spec, emit) {
    this.id = spec.id; this.emit = emit;
    this.spec = spec;                       // { id, label, mod:{dir,entry,manifestPath,apiVersion}, config, secrets, upIdx }
    this.state = 'stopped';                 // starting | running | stopped | failed
    this.status = { status: null, message: null };
    this.fields = []; this.actions = []; this.presets = []; this.varCount = 0;
    this.log = []; this.child = null; this.ipc = null; this.wanted = false; this.crashes = [];
    this.token = crypto.randomBytes(12).toString('hex');
  }
  note(level, text) { for (const l of String(text).split(/\r?\n/)) if (l.trim()) { this.log.push(`[${level}] ${l.slice(0, 400)}`); if (this.log.length > MAX_LOG) this.log.shift(); } }
  set(state, message) { this.state = state; if (message !== undefined) this.status = { status: state === 'failed' ? 'unknown_error' : this.status.status, message }; this.emit({ id: this.id, kind: 'state', state, status: this.status }); }
  start() {
    if (this.child) return;
    this.wanted = true; this.fields = []; this.actions = []; this.presets = []; this.status = { status: null, message: null };
    this.set('starting', 'starting…');
    const mod = this.spec.mod;
    let child;
    try {
      // API 2.x: our own wrapper program (unpacked from the app archive in a built app), which then loads the module
      const prog = mod.api2 ? path.join(__dirname, 'companion2-host.mjs').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1') : mod.entry;
      child = cp.fork(prog, [], {
        cwd: mod.dir, execPath: process.execPath, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1', MODULE_MANIFEST: mod.manifestPath, CONNECTION_ID: this.id, VERIFICATION_TOKEN: this.token })
      });
    } catch (e) { this.child = null; this.wanted = false; this.set('failed', 'could not start: ' + e.message); return; }
    this.child = child;
    const ipc = this.ipc = new Ipc(this.handlers(), (m) => { try { if (child.connected) child.send(m); } catch (_) { /* the process is gone */ } });
    child.on('message', (m) => { if (this.child === child) ipc.receive(m); });
    child.stdout.on('data', (d) => this.note('out', d));
    child.stderr.on('data', (d) => this.note('err', d));
    child.on('error', (e) => this.note('err', e.message));
    child.on('exit', (code, sig) => {
      if (this.child !== child) return;
      this.child = null; ipc.failAll('the module stopped');
      const gone = `module stopped (${sig || 'code ' + code})`;
      this.note('err', gone);
      if (!this.wanted) { this.set('stopped', 'stopped'); return; }
      const now = Date.now(); this.crashes = this.crashes.filter((t) => now - t < 60000); this.crashes.push(now);
      if (this.crashes.length > 3) { this.wanted = false; this.set('failed', gone + ' · stopped trying after 3 restarts'); return; }
      this.set('failed', gone + ' · restarting…');
      setTimeout(() => { if (this.wanted && !this.child) this.start(); }, 2000 * this.crashes.length).unref();
    });
  }
  handlers() {
    const ev = (k, o) => this.emit(Object.assign({ id: this.id, kind: k }, o));
    return {
      register: async (m) => {
        if (!m || m.connectionId !== this.id || m.verificationToken !== this.token) throw new Error('registration refused');
        setImmediate(() => this.init().catch((e) => { this.note('err', 'init failed: ' + e.message); this.set('failed', 'the module did not start: ' + e.message); }));
        return {};
      },
      'log-message': async (m) => { this.note((m && m.level) || 'info', (m && m.message) || ''); },
      'set-status': async (m) => { this.status = { status: (m && m.status) || null, message: (m && m.message) || null }; ev('state', { state: this.state, status: this.status }); },
      setActionDefinitions: async (m) => {
        this.actions = ((m && m.actions) || []).slice(0, 2000).map((a) => ({ id: String(a.id), name: String(a.name || a.id), description: String(a.description || ''), options: Array.isArray(a.options) ? a.options : [] }));
        ev('actions', { actions: this.actions });
      },
      setPresetDefinitions: async (m) => {
        const list = ((m && m.presets) || []);
        this.presets = list.slice(0, 3000).map((p) => ({ id: String(p.id), category: String(p.category || ''), name: String(p.name || p.id), acts: pressActions(p) }));
        this.note('info', `${list.length} presets received, ${this.presets.filter((p) => p.acts.length).length} with press actions`);
        ev('presets', { presets: this.presets });
      },
      setFeedbackDefinitions: async () => undefined,
      setVariableDefinitions: async (m) => { this.varCount = ((m && m.variables) || []).length; },
      setVariableValues: async () => undefined, updateFeedbackValues: async () => undefined, upgradedItems: async () => undefined, recordAction: async () => undefined, setCustomVariable: async () => undefined,
      saveConfig: async (m) => {
        if (!m) return;
        if (m.config) this.spec.config = m.config;
        if (m.secrets) this.spec.secrets = m.secrets;
        ev('config', { config: this.spec.config, secrets: this.spec.secrets });
      },
      parseVariablesInString: async (m) => ({ text: m && m.text, variableIds: undefined }),      // $(variables) are not available: the text goes through as typed
      'send-osc': async () => { this.note('warn', 'The module tried to send OSC through the host (not supported)'); },
      sharedUdpSocketJoin: async () => { throw new Error('Shared UDP sockets are not supported by Show Captain'); },
      sharedUdpSocketLeave: async () => undefined, sharedUdpSocketSend: async () => undefined
    };
  }
  async init() {
    const s = this.spec, first = s.upIdx === undefined || s.upIdx === null;
    const r = await this.ipc.call('init', { label: s.label, isFirstInit: first, config: s.config || {}, secrets: s.secrets || {}, lastUpgradeIndex: first ? -1 : s.upIdx, feedbacks: {}, actions: {} }, 30000);
    if (r && typeof r.newUpgradeIndex === 'number') s.upIdx = r.newUpgradeIndex;
    if (r && r.updatedConfig) s.config = r.updatedConfig;
    if (r && r.updatedSecrets) s.secrets = r.updatedSecrets;
    this.set('running');
    this.emit({ id: this.id, kind: 'config', config: s.config, secrets: s.secrets, upIdx: s.upIdx });
    await this.loadFields();
  }
  async loadFields() {
    try { const r = await this.ipc.call('getConfigFields', {}, 10000); this.fields = ((r && r.fields) || []).slice(0, 200); } catch (e) { this.note('err', 'config fields: ' + e.message); this.fields = []; }
    this.emit({ id: this.id, kind: 'fields', fields: this.fields });
  }
  async setConfig(label, config, secrets) {
    Object.assign(this.spec, { label, config, secrets });
    if (this.state !== 'running') return;
    await this.ipc.call('updateConfigAndLabel', { label, config, secrets }, 30000);
    await this.loadFields();
  }
  async run(actionId, options, ms) {
    if (this.state !== 'running') throw new Error(`${this.spec.label}: ${this.state === 'starting' ? 'still starting' : 'not running'}${this.status.message ? ' (' + this.status.message + ')' : ''}`);
    const action = { id: 'sc-' + crypto.randomBytes(4).toString('hex'), controlId: 'show-captain', actionId, options: options || {}, upgradeIndex: null, disabled: false };
    const r = await this.ipc.call('executeAction', { action, surfaceId: undefined }, Math.max(1000, Number(ms) || 5000));
    if (r && r.success === false) throw new Error(r.errorMessage || 'the module reported a failure');
  }
  async stop() {
    this.wanted = false;
    const child = this.child; if (!child) { this.set('stopped', 'stopped'); return; }
    try { await this.ipc.call('destroy', {}, 3000); } catch (_) { /* kill it anyway */ }
    await new Promise((res) => { const t = setTimeout(() => { try { child.kill(); } catch (_) { /* */ } res(); }, 800); child.once('exit', () => { clearTimeout(t); res(); }); try { child.disconnect(); } catch (_) { /* */ } });
    this.set('stopped', 'stopped');
  }
}

// ---- the set of connections ---------------------------------------------------------------------------------------
const conns = new Map();
let emitFn = () => {};
function setEmitter(fn) { emitFn = fn; }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// list = [{ id, label, on, mod:{dir,entry,manifestPath,apiVersion,supported}, config, secrets, upIdx }]; starts, stops and updates to match
async function sync(list) {
  const want = new Map();
  for (const s of list || []) {
    if (!s || typeof s.id !== 'string' || !s.mod || typeof s.mod.dir !== 'string') continue;
    try { const mod = readManifest(s.mod.dir); if (mod.supported) want.set(s.id, Object.assign({}, s, { mod })); else emitFn({ id: s.id, kind: 'state', state: 'failed', status: { status: 'unknown_error', message: mod.why } }); }      // the program file always comes from the module's own manifest, never from the window
    catch (e) { emitFn({ id: s.id, kind: 'state', state: 'failed', status: { status: 'unknown_error', message: e.message } }); }
  }
  for (const [id, c] of conns) if (!want.has(id) || !want.get(id).on) { conns.delete(id); c.stop().catch(() => {}); }
  for (const [id, s] of want) {
    if (!s.on) continue;
    const c = conns.get(id);
    if (!c) { const n = new Conn(s, emitFn); conns.set(id, n); n.start(); continue; }
    if (c.spec.mod.entry !== s.mod.entry) { conns.delete(id); c.stop().catch(() => {}); const n = new Conn(s, emitFn); conns.set(id, n); n.start(); continue; }
    if (c.spec.label !== s.label || !same(c.spec.config, s.config) || !same(c.spec.secrets, s.secrets)) c.setConfig(s.label, s.config || {}, s.secrets || {}).catch((e) => c.note('err', 'config update: ' + e.message));
  }
}
async function run(step) {
  const c = conns.get(step && step.conn);
  if (!c) return { ok: false, info: 'That Companion connection is not running — open Devices ▸ Companion modules' };
  const a = c.actions.find((x) => x.id === step.act);
  try { await c.run(step.act, step.opts, step.timeout); } catch (e) { return { ok: false, info: String(e.message || e) }; }
  return { ok: true, info: `${a ? a.name : step.act} → ${c.spec.label}` };
}
function snapshot() { const o = {}; for (const [id, c] of conns) o[id] = { state: c.state, status: c.status, fields: c.fields, actions: c.actions, presets: c.presets, config: c.spec.config, secrets: c.spec.secrets, upIdx: c.spec.upIdx }; return o; }
function logOf(id) { const c = conns.get(id); return c ? c.log.slice() : []; }
function stopAll() { for (const c of conns.values()) { c.wanted = false; try { if (c.child) c.child.kill(); } catch (_) { /* */ } } conns.clear(); }

module.exports = { readManifest, install, sync, run, snapshot, logOf, stopAll, setEmitter, _Ipc: Ipc };
