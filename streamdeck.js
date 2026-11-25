'use strict';
// Stream Deck over USB: every Elgato model (Original / MK.2 / Mini / XL / Neo / Pedal / Studio / Modules,
// and the ones with knobs and a touch strip: Stream Deck + and + XL).
// Show Captain drives the keys itself; the renderer draws each key / strip image and sends it here as raw RGB.
//
// The model table comes from @elgato-stream-deck/core (plain JS), so layouts work even with no device and
// even if the USB driver (node-hid, native) fails to load. Hot-plug: we re-scan every couple of seconds.

let core = null;
try { core = require('@elgato-stream-deck/core'); } catch (_) { /* reported via status() */ }
let lib = null, libErr = '';
function loadLib() {
  if (lib || libErr) return lib;
  try { lib = require('@elgato-stream-deck/node'); } catch (err) { libErr = String(err && err.message || err); }
  return lib;
}

// Reduce a model's control list to what the app needs: a grid with keys, encoders (knobs) and LCD strips.
function simplifyModel(info) {
  if (!info || !Array.isArray(info.controls) || !info.controls.length) return null;
  const C = info.controls;
  const keys = [], encoders = [], lcds = [];
  for (const c of C) {
    if (c.type === 'button') keys.push({ i: c.index, row: c.row, col: c.column, fb: c.feedbackType, w: c.pixelSize ? c.pixelSize.width : 0, h: c.pixelSize ? c.pixelSize.height : 0 });
    else if (c.type === 'encoder') encoders.push({ i: c.index, row: c.row, col: c.column, led: !!c.hasLed, ring: c.ledRingSteps || 0 });
    else if (c.type === 'lcd-segment') lcds.push({ i: c.index, row: c.row, col: c.column, cs: c.columnSpan || 1, rs: c.rowSpan || 1, w: c.pixelSize.width, h: c.pixelSize.height, regions: !!c.drawRegions });
  }
  keys.sort((a, b) => a.i - b.i); encoders.sort((a, b) => a.i - b.i);
  const cols = Math.max(...C.map((c) => c.column + (c.columnSpan || 1)));
  const rows = Math.max(...C.map((c) => c.row + (c.rowSpan || 1)));
  return { id: info.id, name: info.name, pedal: info.category === 'pedal', cols, rows, keys, encoders, lcds };
}

function modelList() {
  if (!core || !core.DEVICE_MODEL_INFO) return [];
  return Object.values(core.DEVICE_MODEL_INFO).map(simplifyModel).filter(Boolean);
}

class DeckManager {
  constructor(emit) {
    this.emit = emit;                 // (channel, payload) -> renderer
    this.enabled = false;
    this.devs = new Map();            // path -> { deck, serial, model, name, layout, q }
    this.opening = new Set();
    this.errors = new Map();          // path -> message (could not open)
    this.timer = null;
    this.scanning = false;
    this.lastKey = '';
  }
  status() {
    return {
      enabled: this.enabled,
      available: !!loadLib(),
      error: libErr,
      devices: [...this.devs.values()].map((d) => ({ serial: d.serial, model: d.model, name: d.name, path: d.path }))
        .concat([...this.errors.entries()].map(([p, e]) => ({ serial: '', model: e.model, name: e.name, path: p, error: e.msg })))
    };
  }
  _changed() {
    const s = this.status();
    const key = JSON.stringify(s);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.emit('deck:devices', s);
  }
  async setEnabled(on) {
    on = !!on;
    if (on === this.enabled) { this._changed(); return; }
    this.enabled = on;
    if (on) {
      if (!loadLib()) { this._changed(); return; }
      await this.scan();
      this.timer = setInterval(() => this.scan(), 2000);
    } else {
      clearInterval(this.timer); this.timer = null;
      await this.closeAll();
    }
    this._changed();
  }
  async scan() {
    if (!this.enabled || this.scanning || !loadLib()) return;
    this.scanning = true;
    try {
      const found = await lib.listStreamDecks();
      const paths = new Set(found.map((f) => f.path));
      for (const p of [...this.devs.keys()]) if (!paths.has(p)) await this._drop(p);
      for (const p of [...this.errors.keys()]) if (!paths.has(p)) this.errors.delete(p);
      for (const f of found) {
        if (this.devs.has(f.path) || this.opening.has(f.path) || this.errors.has(f.path)) continue;
        const info = f.modelInfo || (core && core.DEVICE_MODEL_INFO[f.model]);
        if (!info || info.category === 'network-dock') continue;
        await this._open(f, info);
      }
    } catch (err) {
      libErr = libErr || String(err && err.message || err);
    } finally {
      this.scanning = false;
      this._changed();
    }
  }
  async _open(f, info) {
    this.opening.add(f.path);
    try {
      const deck = await lib.openStreamDeck(f.path, { resetToLogoOnClose: true });
      let serial = f.serialNumber || '';
      if (!serial) { try { serial = await deck.getSerialNumber(); } catch (_) { /* some models can't say */ } }
      const d = { deck, path: f.path, serial: serial || f.path, model: info.id, name: info.name, layout: simplifyModel(info), q: Promise.resolve() };
      this.devs.set(f.path, d);
      const send = (type, extra) => this.emit('deck:input', Object.assign({ serial: d.serial, type }, extra));
      deck.on('down', (c) => send('down', { ctl: c.type, index: c.index }));
      deck.on('up', (c) => send('up', { ctl: c.type, index: c.index }));
      deck.on('rotate', (c, amount) => send('rotate', { ctl: 'encoder', index: c.index, amount }));
      deck.on('lcdShortPress', (c, pos) => send('tap', { ctl: 'lcd', index: c.index, x: pos.x, y: pos.y }));
      deck.on('lcdLongPress', (c, pos) => send('tap', { ctl: 'lcd', index: c.index, x: pos.x, y: pos.y, long: true }));
      deck.on('lcdSwipe', (c, from, to) => send('swipe', { ctl: 'lcd', index: c.index, x: from.x, x2: to.x }));
      deck.on('error', () => { this._drop(f.path).then(() => this._changed()); });
      try { await deck.clearPanel(); } catch (_) { /* */ }
    } catch (err) {
      // usually: the Elgato Stream Deck app or Bitfocus Companion has the device open
      this.errors.set(f.path, { msg: String(err && err.message || err), model: info.id, name: info.name });
    } finally {
      this.opening.delete(f.path);
    }
  }
  async _drop(p) {
    const d = this.devs.get(p);
    if (!d) return;
    this.devs.delete(p);
    try { d.deck.removeAllListeners(); await d.deck.close(); } catch (_) { /* unplugged */ }
  }
  async closeAll() {
    for (const p of [...this.devs.keys()]) await this._drop(p);
    this.errors.clear();
  }
  retry() { this.errors.clear(); return this.scan(); }
  _bySerial(serial) { for (const d of this.devs.values()) if (d.serial === serial) return d; return null; }
  // Queue per device so images arrive in order and a slow write never piles up on the USB bus.
  _run(d, fn) { d.q = d.q.then(fn).catch(() => { /* device gone or bad op: ignore */ }); return d.q; }
  draw(serial, ops) {
    const d = this._bySerial(serial);
    if (!d || !Array.isArray(ops)) return;
    for (const op of ops) {
      if (!op) continue;
      this._run(d, async () => {
        const deck = d.deck;
        switch (op.t) {
          case 'key': return deck.fillKeyBuffer(op.i, Buffer.from(op.rgb), { format: 'rgb' });
          case 'color': return deck.fillKeyColor(op.i, op.r, op.g, op.b);
          case 'clearkey': return deck.clearKey(op.i);
          case 'lcd': return op.full
            ? deck.fillLcd(op.i, Buffer.from(op.rgb), { format: 'rgb' })
            : deck.fillLcdRegion(op.i, op.x, op.y, Buffer.from(op.rgb), { format: 'rgb', width: op.w, height: op.h });
          case 'ring': return deck.setEncoderRingColors(op.i, Uint8Array.from(op.colors));
          case 'encled': return deck.setEncoderColor(op.i, op.r, op.g, op.b);
          case 'clear': return deck.clearPanel();
          default: return undefined;
        }
      });
    }
  }
  brightness(serial, pct) {
    const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    for (const d of this.devs.values()) if (!serial || d.serial === serial) this._run(d, () => d.deck.setBrightness(v));
  }
}

module.exports = { DeckManager, simplifyModel, modelList };
