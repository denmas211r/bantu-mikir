// Tes kecil: reservasi sebelum 2026 tidak masuk web (data karangan). Jalankan: node tools/test-reservasi.js
const assert = require('assert');
const Trace = require('../js/trace.js');
const l = (reqDate, diff) => ({ material: 'A', plant: 'W101', reqDate, diff, finalIssue: false, deleted: false });
const out = Trace.mergeMB25([['PEP', { lines: [l(new Date(2025, 11, 31), 7), l(new Date(2026, 0, 1), 2), l(null, 1)] }]]);
assert.strictEqual(out.lines.length, 2);
assert.strictEqual(out.open.get('A|W101'), 3);
console.log('ok');
