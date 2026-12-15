'use strict';
// WATCHOUT 7 show parsing, with data shaped like a real WATCHOUT 7.8 /v0/show reply:  node test/wo7-parse.js
const assert = require('assert');
const { normShow, normState, parseKeepOrder } = require('../wo7.js');

const body = JSON.stringify({
  show: {
    compositions: { 0: { name: 'Intro comp' } },
    timelineFolders: { 0: { color: '', order: 4, path: ['SHOW'] } },
    timelines: {
      0: { name: 'Venetian', order: 3, path: [], stackingOrder: 'OnTop', autoRun: true, duration: 5000, layers: { 1: { name: null, order: 1 }, 0: { name: null, order: 0 } },
        cues: { 0: { type: 'media', start: 0, duration: 5000, layer: 1, mediaSource: { asset: 'u-1' } },
          1: { type: 'control', start: 3825, layer: 0, name: null, state: 'pause', timeline: '' },
          2: { type: 'control', start: 2138, layer: 0, name: null, state: 'stop', timeline: { all: { excludeTimelines: [], excludeFolders: [], skipSelf: true } } } } },
      1: { name: 'Patterns', order: 0, path: [], stackingOrder: 'Default', autoRun: false, duration: 600000, layers: {}, cues: { 0: { type: 'media', start: 0, duration: 100, layer: 0, mediaSource: { composition: '0' } } } },
      2: { name: 'ProjectionShow', order: 1, path: ['SHOW'], stackingOrder: 'OnTop', autoRun: false, duration: 113100, layers: {},
        cues: { 0: { type: 'variable', start: 0, duration: 1625, layer: 4, name: 'MV' }, 1: { type: 'control', start: 110416, layer: 3, name: null, state: 'run', timeline: { list: { timelines: ['0'], folders: [], skipSelf: false } } } } },
      3: { name: 'Reset', order: 2, path: [], stackingOrder: 'OnTop', autoRun: false, duration: 2000, layers: {}, cues: {} }
    }
  },
  revision: { revision: 35 }, showName: '',
  assetInfos: { infos: { 'u-1': { key: 'u-1', orig_name: 'Stone.jpg', kind: 'image' } } }
});
const s = normShow(parseKeepOrder(body));
const T = Object.fromEntries(s.tls.map((t) => [t.name, t]));
assert.deepStrictEqual(s.folders, [{ path: ['SHOW'], order: 4 }]);
assert.deepStrictEqual(T.ProjectionShow.path, ['SHOW']);
assert.strictEqual(T.Venetian.onTop, true); assert.strictEqual(T.Patterns.onTop, false);
assert.strictEqual(T.Venetian.auto, true); assert.strictEqual(T.Reset.auto, false);
assert.deepStrictEqual(T.Venetian.cues.map((c) => c.name), ['Stone.jpg', 'Pause', 'Stop all']);
assert.strictEqual(T.Patterns.cues[0].name, 'Intro comp');
assert.deepStrictEqual(T.ProjectionShow.cues.map((c) => [c.kind, c.name]), [['var', 'MV'], ['ctl', 'Play Venetian']]);
assert.strictEqual(T.Venetian.cues[0].layer, 1);
assert.deepStrictEqual(s.tls.map((t) => t.name), ['Patterns', 'ProjectionShow', 'Reset', 'Venetian']);    // by WATCHOUT order (the list puts the SHOW folder at its own order, 4)
const st = normState({ clockTime: 1, timelines: [{ id: '0', running: false, timelineTime: 3825 }, { id: '2', running: true, timelineTime: 100 }] });
assert.deepStrictEqual(st.list.map((x) => [x.id, x.st, x.time]), [['0', 'pause', 3825], ['2', 'run', 100]]);
console.log('wo7 parse checks: all ok');
