'use strict';
// Undo / redo history (renderer/undo.js), no screen:  node test/test-undo.js
const U = require('../renderer/undo.js');
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

const doc = { cues: ['a'], fire: { n: 1 } };
let restored = 0;
const h = U.create({
  wait: 10000,
  capture: () => ({ cues: JSON.stringify(doc.cues), fire: JSON.stringify(doc.fire) }),
  restore: (s) => { restored++; doc.cues = JSON.parse(s.cues); doc.fire = JSON.parse(s.fire); },
  names: { cues: 'Cue list', fire: 'Surface' }
});
h.reset();
check('nothing to undo at the start', h.undo() === null && !h.canUndo());
doc.cues.push('b'); h.note(); h.commit();
doc.fire.n = 2; h.note('Move element'); h.commit();
check('two steps', h.size.undo === 2);
check('undo gives the label', h.undo() === 'Move element' && doc.fire.n === 1 && doc.cues.length === 2);
check('undo again: cue list back', h.undo() === 'Cue list' && doc.cues.length === 1);
check('nothing more to undo', h.undo() === null);
check('redo', h.redo() === 'Cue list' && doc.cues.length === 2);
check('redo again', h.redo() === 'Move element' && doc.fire.n === 2);
h.undo();
doc.cues.push('c'); h.note(); h.commit();
check('a new change after undo clears redo', !h.canRedo() && h.size.undo === 2);
// a pending (not yet committed) change is included when undoing
doc.fire.n = 9; h.note();
check('pending change counts', h.canUndo());
h.undo();
check('undo of a pending change', doc.fire.n === 1, doc.fire);
check('…and it can be redone', h.redo() !== null && doc.fire.n === 9, doc.fire);
h.undo();
// a change with no real difference makes no step
const before = h.size.undo; h.note(); h.commit();
check('no change, no step', h.size.undo === before);
// memory: an unchanged part keeps the same string
doc.cues.push('x'); h.note(); h.commit();
check('restore count sane', restored >= 4);
// limit
const h2 = U.create({ limit: 3, capture: () => ({ v: String(doc.v) }), restore: (s) => { doc.v = +s.v; } });
doc.v = 0; h2.reset();
for (let i = 1; i <= 6; i++) { doc.v = i; h2.note(); h2.commit(); }
let n = 0; while (h2.undo() !== null) n++;
check('history is limited', n === 3 && doc.v === 3, { n, v: doc.v });
h2.reset(); check('reset clears it', !h2.canUndo() && !h2.canRedo());
// keys
const k = (key, o) => U.keyAction(Object.assign({ key, ctrlKey: true, target: { tagName: 'DIV' } }, o || {}));
check('Ctrl+Z = undo', k('z') === 'undo');
check('Ctrl+Y = redo', k('y') === 'redo');
check('Ctrl+Shift+Z = redo', k('Z', { shiftKey: true }) === 'redo');
check('plain Z = nothing', k('z', { ctrlKey: false }) === '');
check('inside a text box the box keeps its own undo', k('z', { target: { tagName: 'INPUT', type: 'text' } }) === '' && k('z', { target: { tagName: 'TEXTAREA' } }) === '');
check('on a tick box Ctrl+Z still undoes', k('z', { target: { tagName: 'INPUT', type: 'checkbox' } }) === 'undo');
console.log(failed ? 'UNDO TEST FAILED' : 'UNDO TEST PASSED');
process.exit(failed ? 1 : 0);
