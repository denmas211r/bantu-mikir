// Tes kecil: deadstock menghitung gerakan kode lama dan kode baru, daftar DS tetap kode lama (data karangan). Jalankan: node tools/test-kimap-ds.js
const assert = require('assert');
const KM = require('../js/kimap.js'), DS = require('../js/ds.js');
const pair = (lama, baru, ul, ub, faktor) => ({ lama, baru, plant: '', ul, ub, faktor, pakai: true, alasan: '', sumber: '', desk: '' });
const parsed = { peta: [pair('X000000001', '900000000001', 'PCS', 'PCS', null), pair('X000000002', '900000000001', 'BOX', 'PCS', 10)], faktor: [], tidak: [], oa: [] };
const row = (material, qty, uom, unit) => ({ key: 'W101|' + material, dup: 1, wk: 'PEP', plant: 'W101', material, qty, uom, unit, total: qty * unit });
const move = (material, qty, uom) => ({ matDoc: '1', material, plant: 'W101', mt: '201', qty, uom, date: new Date(2026, 0, 5), grp: 'OWN USE' });
const moves = [move('X000000001', -3, 'PCS'), move('X000000002', -1, 'BOX'), move('900000000001', -4, 'PCS')];
const id = DS.moveId(moves[1]);
const list = [row('X000000001', 5, 'PCS', 20), row('X000000002', 2, 'BOX', 100)];
const S = { kimap: KM.build(parsed, []), ds: { rows: list.map((r) => Object.assign({}, r)) }, mb51: { moves } };
const used = () => DS.optimize(S.ds, moves, {}).rows.map((r) => Math.round(r.used * 1000) / 1000);

KM.apply(S); KM.apply(S); // diulang tidak boleh mengubah hasil
assert.deepStrictEqual(S.ds.rows.map((r) => [r.material, r.qty, r.unit]), list.map((r) => [r.material, r.qty, r.unit])); // kode lama tidak diganti atau digabung
// X1: 3 miliknya + 2 dari gerakan kode baru (sampai kuota 5). X2: 1 BOX miliknya + sisa 2 PCS = 0,2 BOX.
assert.deepStrictEqual(used(), [5, 1.2]);
assert.strictEqual(DS.moveId(moves[1]), id);

S.kimap = null; KM.apply(S); // peta dilepas: hanya kode lama yang dihitung
assert.deepStrictEqual(used(), [3, 1]);
// ---------- pasangan bertentangan: dipilih dari stok ----------
const per = (baru) => Object.assign(pair('X000000003', baru, 'PCS', 'PCS', null), { pakai: false, plant: 'W101', alasan: 'antar file bertentangan' });
const raw = { peta: [per('900000000002'), per('900000000003')], faktor: [], tidak: [], oa: [] };
const stok = (material, soh) => ({ material, plant: 'W101', soh, uom: 'PCS' });
const T1 = { kimap: KM.build(raw, []), mb52: { items: [stok('900000000002', 8), stok('X000000003', 1)] } };
KM.apply(T1);
assert.deepStrictEqual(T1.mb52.items.map((i) => [i.material, i.soh]), [['900000000002', 9]]); // satu kandidat berstok: digabung
assert(/900000000003/.test(T1.kimapGabung.get('900000000002').catatan)); // dengan catatan pertentangannya
const T2 = { kimap: KM.build(raw, []), mb52: { items: [stok('900000000002', 8), stok('900000000003', 2), stok('X000000003', 1)] } };
KM.apply(T2);
assert(T2.mb52.items.some((i) => i.material === 'X000000003')); // dua-duanya berstok: tidak digabung
assert.strictEqual(KM.tanda(T2, 'X000000003', 'W101').teks, 'Kode baru berstok');
assert.strictEqual(KM.tanda(T2, 'X000000009', 'W101').teks, 'Tanpa pasangan');
assert.strictEqual(KM.tanda(T2, '900000000002', 'W101'), null);
// ---------- sheet "Isian Faktor" menimpa satuan dan faktor ----------
const XLSX = require('../vendor/' + require('fs').readdirSync(__dirname + '/../vendor').find((f) => /^xlsx.*\.js$/i.test(f)));
const wb = XLSX.utils.book_new(), sheet = (n, a) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), n);
sheet('Peta KIMAP', [['KIMAP Lama', 'KIMAP Baru', 'Status', 'UoM Lama', 'UoM Baru'], ['X000000004', '900000000004', 'PAKAI', 'PCS', 'PCS']]);
sheet('Isian Faktor', [['KIMAP Lama', 'KIMAP Baru', 'Faktor', 'UoM Lama', 'UoM Baru', 'Plant'], ['X000000004', '900000000004', 1, 'BAG', 'PCS', '']]);
const isi = KM.parse(XLSX, XLSX.write(wb, { type: 'array', bookType: 'xlsx' })).peta[0];
assert.deepStrictEqual([isi.ul, isi.ub, isi.faktor], ['BAG', 'PCS', 1]);
console.log('ok');
