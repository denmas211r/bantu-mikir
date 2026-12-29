// Tes kecil: daftar MRP dari MB52 + MB51, file MRP hanya untuk lead time (data karangan). Jalankan: node tools/test-mrp-daftar.js
const assert = require('assert');
const MRP = require('../js/mrp.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const move = (material, y, m, qty) => ({ material, plant: 'W101', date: new Date(y, m - 1, 5), qty: -qty, uom: 'PCS', desc: material });
const now = 2026 * 12 + 11; // Des 2026

// file MRP: hanya lead time yang diambil, sheet MRP diabaikan
const book = XLSX.utils.book_new(), sheet = (n, a) => XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(a), n);
sheet('MRP', [['Plnt', 'Material', 'Stock', '26-01'], ['W101', 'Z', 99, -99]]);
sheet('LeadTime', [['Material', 'KIMAP Final', 'Lead Time'], ['B', 'BBARU', 4]]);
const file = MRP.parseWorkbook(XLSX, XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
assert.deepStrictEqual(Object.keys(file), ['lt']);
assert.strictEqual(file.lt.get('BBARU').lt, 4);

const moves = [move('A', 2022, 1, 24), move('A', 2026, 11, 2), move('B', 2026, 3, 4), move('C', 2022, 1, 9)];
const wb = MRP.fromMoves({ items: [{ material: 'C', plant: 'W101', soh: 5 }], moves, ltMaster: file.lt, isUsage: () => true, nowYM: now, wk: 'PEP' });
assert.deepStrictEqual(wb.rows.map((r) => r.material).sort(), ['A', 'B']); // C terakhir dipakai > 24 bulan
assert.strictEqual(wb.lt.get('B').lt, 4);
assert.strictEqual(wb.lt.get('A').lt, 3); // tidak ada di file: bawaan

// LT: isian material > isian kontrak > file
const pick = new Map([['B', { doc: 'OA1' }]]), lt = (ltSet) => MRP.run(wb, { nowYM: now, method: 'tko', contractPick: pick, ltSet }).get('B|W101');
assert.strictEqual(lt().lt, 4);
assert.strictEqual(lt({ oa: { OA1: 7 } }).lt, 7);
assert.deepStrictEqual([lt({ oa: { OA1: 7 }, mat: { B: 2 } }).lt, lt({ mat: { B: 2 } }).ltSrc], [2, 'isian material']);

// AMU 2 atau 5 tahun mengubah rata-rata, bukan kelas FS/MD
const amu = (amuMonths) => MRP.run(wb, { nowYM: now, method: 'tko', tko: { amuMonths } }).get('A|W101');
assert.notStrictEqual(amu(24).amu, amu(59).amu);
assert.strictEqual(amu(24).aging, amu(59).aging);
console.log('ok');
