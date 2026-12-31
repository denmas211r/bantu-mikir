const assert = require('assert');
const J = require('../js/jembatan.js');
const L = 'K180900117', B = 'Z38046025900';
const mv = (material, qty, o = {}) => Object.assign({ material, qty, mt: '309', matDoc: '1', year: '2026', plant: 'W105', uom: 'PCS' }, o);
const pakai = mv(L, -400, { mt: '291', matDoc: '0' });
const item = (material, soh) => ({ material, plant: 'W105', soh, sohNormal: soh, value: soh, byVal: { ZNORMAL: soh }, locs: [] });
const raw = { mb51: { PEP: { moves: [pakai, mv(L, -2000), mv(B, 2000)] } }, mb52: { PEP: { items: [item(L, 5), item(B, 2000)] } } };
const S = { raw, me2n: { lines: [], ospo: new Map([[L + '|W105', 3]]), lastPrice: new Map() }, me3n: { items: [{ material: L }], pick: new Map([[L, 1]]), pickWK: {} } };
J.apply(S); J.apply(S);
assert.strictEqual(pakai.material, B); assert.strictEqual(pakai.asli, L);
assert.strictEqual(raw.mb52.PEP.items.length, 1); assert.strictEqual(raw.mb52.PEP.items[0].sohNormal, 2005);
assert.strictEqual(S.me2n.ospo.get(B + '|W105'), 3);
assert.strictEqual(S.me3n.items[0].material, B); assert.strictEqual(S.me3n.pick.get(B), 1);
assert.strictEqual(J.teksLama(S, 'x ' + B), L);
// 309 biasa (bukan lama -> baru) tidak boleh menggabungkan apa pun
assert.strictEqual(J.pairs([mv('890000000001', -1), mv('890000000002', 1)]).size, 0);
// plant tanpa 309: stok nol ikut digabung, masih ada stok tidak, tujuan beda antar plant tidak
const nol = mv(L, -1, { mt: '291', plant: 'W803' }), sisa = mv(L, -1, { mt: '291', plant: 'W809' });
const S2 = { raw: { mb51: { PEP: { moves: [mv(L, -2), mv(B, 2), nol, sisa] } }, mb52: { PEP: { items: [{ material: L, plant: 'W809', soh: 10 }] } } } };
J.apply(S2); J.apply(S2);
assert.strictEqual(nol.material, B); assert.strictEqual(nol.asli, L); assert.deepStrictEqual(nol.lama, [L]);
assert.strictEqual(sisa.material, L);
assert.strictEqual(nol.asumsi, 'W105'); assert.ok(!sisa.asumsi);
const beda = mv(L, -1, { mt: '291', plant: 'W803' });
J.apply({ raw: { mb51: { PEP: { moves: [mv(L, -2), mv(B, 2), mv(L, -1, { matDoc: '2', plant: 'W101' }), mv('890000000001', 1, { matDoc: '2', plant: 'W101' }), beda] } }, mb52: { PEP: { items: [] } } } });
assert.strictEqual(beda.material, L);
// posting balik: pasangan yang dibatalkan tidak dipakai, posting ulang ke kode lain yang menang
const C2 = '890000000001', balik = [mv(L, 5, { mt: '310', matDoc: '2' }), mv(B, -5, { mt: '310', matDoc: '2' })];
assert.strictEqual(J.pairs([mv(L, -5), mv(B, 5), ...balik]).size, 0);
assert.strictEqual(balik[0].jembatan, true);
assert.strictEqual(J.pairs([mv(L, -5), mv(B, 5), ...balik, mv(L, -5, { matDoc: '3' }), mv(C2, 5, { matDoc: '3' })]).get('W105|' + L).baru, C2);
console.log('ok');
