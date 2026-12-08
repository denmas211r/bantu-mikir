// Tes kecil: daftar MRP dari data pemakaian rutin (data karangan). Jalankan: node tools/test-mrp-daftar.js
const assert = require('assert');
const MRP = require('../js/mrp.js');
const move = (material, y, m, qty) => ({ material, plant: 'W101', date: new Date(y, m - 1, 5), qty: -qty, uom: 'PCS', desc: material });
const now = 2026 * 12 + 11; // Des 2026
// file MRP: Jan 2023 - Des 2026, pemakaian ditulis minus; MB51 hanya punya 2023 dan 2026
const labels = []; for (let y = 23; y <= 26; y++) for (let m = 1; m <= 12; m++) labels.push(y + '-' + String(m).padStart(2, '0'));
const usage = new Array(48).fill(0); usage[24] = -12; // Jan 2025
const wb = { rows: [{ material: 'A', plant: 'W101', usageAll: usage, usage36: usage.slice(-36), cat: 'MRO' }], lt: new Map(), ltByKimap: new Map(), monthLabels: labels };
const out = MRP.overlayMB51(wb, [move('A', 2023, 1, 1), move('B', 2026, 3, 4), move('C', 2023, 1, 9)], () => true, 3, now);
const get = (k) => out.rows.find((r) => r.material === k);
assert.strictEqual(get('A').usageAll[24], 12); // bulan yang tidak ada di MB51 tetap dari file, tanda dirapikan
assert.strictEqual(get('B').auto, true);       // FS/MD di luar file ikut masuk
assert.strictEqual(get('C'), undefined);       // terakhir dipakai > 24 bulan: tidak masuk
assert.strictEqual(out.lt.get('B').lt, 3);
const phe = MRP.fromMoves({ items: [{ material: 'C', plant: 'W101', soh: 5 }], moves: [move('B', 2026, 3, 4), move('C', 2023, 1, 9)], isUsage: () => true, nowYM: now });
assert.deepStrictEqual(phe.rows.map((r) => r.material), ['B']);
const res = MRP.run(out, { nowYM: now, method: 'tko' });
assert.strictEqual(res.get('B|W101').rutin, true);

// bulan MB51 plant lain tidak menghapus histori file plant ini
const dua = MRP.overlayMB51(wb, [Object.assign(move('A', 2025, 1, 5), { plant: 'W999' }), move('B', 2026, 3, 4)], () => true, 3, now);
assert.strictEqual(dua.rows.find((r) => r.material === 'A' && r.plant === 'W101').usageAll[24], 12);

// LT: isian material > isian kontrak > file
const pick = new Map([['B', { doc: 'OA1' }]]), lt = (ltSet) => MRP.run(out, { nowYM: now, method: 'tko', contractPick: pick, ltSet }).get('B|W101');
assert.strictEqual(lt().lt, 3);
assert.strictEqual(lt({ oa: { OA1: 7 } }).lt, 7);
assert.deepStrictEqual([lt({ oa: { OA1: 7 }, mat: { B: 2 } }).lt, lt({ mat: { B: 2 } }).ltSrc], [2, 'isian material']);

// AMU 2 atau 5 tahun mengubah rata-rata, bukan kelas FS/MD
const amu = (amuMonths) => MRP.run(out, { nowYM: now, method: 'tko', tko: { amuMonths } }).get('A|W101');
assert.notStrictEqual(amu(24).amu, amu(48).amu);
assert.strictEqual(amu(24).aging, amu(48).aging);
console.log('ok');
