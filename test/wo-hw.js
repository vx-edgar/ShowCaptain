'use strict';
// WATCHOUT hardware status: read from /v0/show + /info, drawn as a section that is collapsed until opened:  node test/wo-hw.js
const assert = require('assert');
const { normShow } = require('../wo7.js');
require('../renderer/wo-tl.js');
const show = normShow({ show: { timelines: {}, hosts: { director: 'PC-A', asset_manager: 'PC-A' }, nodesCache: { 1: { machineId: 'm1', mac: 'aa:bb', lastKnownAddress: '10.0.0.5' } }, displays: { 0: { address: 'PC-A', colorSpace: 'Rec. 2020' }, 1: { address: '10.0.0.5' } } }, showName: 'T' });
assert.strictEqual(show.hw.director, 'PC-A');
assert.strictEqual(show.hw.nodes.length, 1); assert.strictEqual(show.hw.displays.length, 2);
const model = { label: 'M', link: { ok: true }, tls: [], st: {}, fold: {}, view: null, hw: Object.assign({}, show.hw, { info: { version: '7.8.6', name: 'PC-A' } }) };
const shut = globalThis.WOTL.html(model, Date.now());
assert.ok(/Hardware status/.test(shut) && !/class="whw[ ]/.test(shut), 'collapsed by default');
globalThis.WOTL.act(model, 'hw');
const open = globalThis.WOTL.html(model, Date.now());
assert.ok(/v7\.8\.6/.test(open) && /10\.0\.0\.5/.test(open) && /Display 1/.test(open), 'opened rows');
globalThis.WOTL.act(model, 'hw');
assert.ok(!/class="whw[ ]/.test(globalThis.WOTL.html(model, Date.now())), 'closes again');
console.log('all wo-hw checks passed');
