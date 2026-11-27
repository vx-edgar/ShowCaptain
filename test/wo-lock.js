'use strict';
// WATCHOUT 7 timeline lock state: parsed from /v0/show and drawn as icons in the Monitor:  node test/wo-lock.js
const assert = require('assert');
const { normShow } = require('../wo7.js');
require('../renderer/wo-tl.js');           // defines globalThis.WOTL when there is no window

const tl = (name, extra) => Object.assign({ name, order: 0, path: [], stackingOrder: 'Default', autoRun: false, duration: 1000, layers: {}, cues: {} }, extra);
const show = normShow({ show: { timelines: { 0: tl('Open one', { locked: false }), 1: tl('Locked one', { locked: true }), 2: tl('Hands one', { locked: 'HandsOff' }), 3: tl('Unknown one', {}), 4: tl('Flag hands', { handsOff: true }) } }, showName: 'T' });
const by = Object.fromEntries(show.tls.map((t) => [t.name, t.lock]));
assert.deepStrictEqual(by, { 'Open one': 'open', 'Locked one': 'locked', 'Hands one': 'hands', 'Unknown one': null, 'Flag hands': 'hands' });
assert.strictEqual(show.found.lock, true);

const model = { label: 'M', link: { ok: true }, tls: show.tls, st: {}, fold: {}, view: null };
const list = globalThis.WOTL.html(model, Date.now());
assert.ok(/class="wlock locked"/.test(list), 'locked icon in the list');
assert.ok(/class="wlock open"/.test(list), 'open icon in the list');
assert.ok(/class="wlock hands"/.test(list), 'hands-off icon in the list');
assert.strictEqual((list.match(/class="wlock /g) || []).length, 4, 'a timeline that did not report it gets no icon');
assert.ok(/title="Locked: the timeline cannot be edited"/.test(list) && /title="Hands off"/.test(list), 'tooltips');
const one = globalThis.WOTL.html(Object.assign({}, model, { view: show.tls.find((t) => t.name === 'Locked one').id }), Date.now());
assert.ok(/class="wtvname"[^]*class="wlock locked"/.test(one), 'icon in the single-timeline view');
console.log('all wo-lock checks passed');
