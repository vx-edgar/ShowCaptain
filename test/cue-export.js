'use strict';
// Excel / CSV cue export (node test/cue-export.js): the table, the CSV text and a readable .xlsx zip.
const TC = require('../tc.js');
const T = require('../renderer/cue-export.js');
const { toCsv, toXlsx, crc32 } = require('../sheet.js');
const zlib = require('zlib');
let failed = false;
const check = (n, ok, x) => { console.log((ok ? '  ok  ' : 'FAIL  ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!ok) failed = true; };
const tls = [{ name: 'Main show', cues: [
  { id: 'a', name: 'Opening, "big"', mode: 'native', start: '01:00:00:00', end: '01:01:00:00', onEnd: 'next', markers: [
    { id: 'm2', name: 'Video', offset: 18.5, on: true, steps: [{ type: 'watchout', act: 'run', tl: 'Main', on: true }, { type: 'osc', host: '10.0.0.5', port: 8000, address: '/go', args: '1', on: false }] },
    { id: 'm1', name: 'Lights up', offset: 5, on: false, steps: [{ type: 'cue', cueId: 'b', on: true }] }] },
  { id: 'b', name: 'Speech', mode: 'file', start: '01:02:00:00', end: '', dur: 90, file: { name: 'speech.wav' }, onEnd: 'goto', gotoCue: 1, markers: [] }] },
  { name: 'Encore', cues: [{ id: 'c', name: 'Ünïcode é', mode: 'native', start: '02:00:00:00', end: '02:00:30:00', onEnd: 'stop', markers: [] }] }];
const t = T.build(tls, TC.RATES['25']);
check('header', t.header.join('|') === 'Timeline|#|Type|Name|Start TC|End TC|Length|At end|Source|On|Commands|Notes');
check('rows: 3 cues + 2 markers', t.rows.length === 5, t.rows.map((r) => r[1]));
check('markers sorted by time under their cue', t.rows[1][1] === '1.1' && t.rows[1][3] === 'Lights up' && t.rows[2][3] === 'Video');
check('cue length', t.rows[0][6] === '00:01:00:00' && t.rows[0][7] === 'Next cue');
check('marker time is the absolute TC', t.rows[2][4] === '01:00:18:13', t.rows[2][4]);
check('marker off says No', t.rows[1][9] === 'No' && t.rows[2][9] === 'Yes');
check('commands readable', t.rows[2][10][0] === 'WATCHOUT run · tl Main' && t.rows[2][10][1] === 'OSC 10.0.0.5:8000 /go 1 (off)', t.rows[2][10]);
check('Go to cue uses the cue name', t.rows[1][10][0] === 'Go to cue Speech');
check('audio file cue: length from the file, goto', t.rows[3][6] === '00:01:30:00' && t.rows[3][7] === 'Go to cue 1' && t.rows[3][8] === 'Audio file: speech.wav', t.rows[3]);
check('timeline column', t.rows[4][0] === 'Encore');
const csv = toCsv(t);
check('CSV has BOM and quotes', csv.startsWith('﻿Timeline,#') && csv.includes('"Opening, ""big"""') && csv.includes('WATCHOUT run · tl Main | OSC'));
const x = toXlsx(Object.assign(t, { sheet: 'Cue list' }));
// read the zip back
const files = {}; let p = 0;
while (x.readUInt32LE(p) === 0x04034b50) {
  const csz = x.readUInt32LE(p + 18), nl = x.readUInt16LE(p + 26), el = x.readUInt16LE(p + 28), crc = x.readUInt32LE(p + 14);
  const name = x.slice(p + 30, p + 30 + nl).toString(); const data = zlib.inflateRawSync(x.slice(p + 30 + nl + el, p + 30 + nl + el + csz));
  files[name] = { data: data.toString(), ok: crc32(data) === crc }; p += 30 + nl + el + csz;
}
check('xlsx parts', ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml'].every((n) => files[n] && files[n].ok));
check('xlsx sheet has the text', files['xl/worksheets/sheet1.xml'].data.includes('Opening, &quot;big&quot;') && files['xl/worksheets/sheet1.xml'].data.includes('Ünïcode é'));
check('xlsx central directory', x.readUInt32LE(x.length - 22) === 0x06054b50 && x.readUInt16LE(x.length - 12) === 6);
require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'sc-cue-export.xlsx'), x);
console.log(failed ? '\nSOME CHECKS FAILED' : '\nall cue-export checks passed');
process.exit(failed ? 1 : 0);
