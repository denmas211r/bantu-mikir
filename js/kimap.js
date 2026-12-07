// ============ Migrasi KIMAP lama -> baru ============
// Peta dibaca dari file lokal "Peta KIMAP ...xlsx" di folder data. Data peta TIDAK disimpan di repo ini.
// Aturan (keputusan Digi): pasangan mengikuti plant; yang berstatus PERIKSA tidak digabung.
// Beda UoM digabung hanya kalau ada faktor (1 satuan lama = faktor x satuan baru) dan diberi tanda; tanpa faktor tetap di kode lama.
(function (root) {
  const KM = {};
  const T0 = (v) => (v == null ? '' : String(v).trim());
  const up = (v) => T0(v).toUpperCase();

  KM.parse = (XLSX, buf) => {
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    const rows = (name, must) => {
      if (!wb.Sheets[name]) return null;
      const a = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null }), hi = a.findIndex((r) => r && must.every((m) => r.map(T0).includes(m)));
      if (hi < 0) throw new Error(`Kolom ${must.join(', ')} tidak ditemukan di sheet "${name}".`);
      const H = a[hi].map(T0);
      return a.slice(hi + 1).filter((r) => r && r.some((v) => T0(v))).map((r) => Object.fromEntries(H.map((h, i) => [h, r[i]])));
    };
    const peta = rows('Peta KIMAP', ['KIMAP Lama', 'KIMAP Baru', 'Status']);
    if (!peta) throw new Error('Sheet "Peta KIMAP" tidak ditemukan.');
    const num = (v) => { const x = Number(T0(v).replace(',', '.')); return T0(v) !== '' && isFinite(x) && x > 0 ? x : null; };
    const out = {
      peta: peta.map((r) => ({ lama: up(r['KIMAP Lama']), baru: up(r['KIMAP Baru']), plant: up(r.Plant), ul: up(r['UoM Lama']), ub: up(r['UoM Baru']), faktor: num(r.Faktor), pakai: up(r.Status) === 'PAKAI', alasan: T0(r.Alasan), sumber: T0(r.Sumber), desk: T0(r['Deskripsi Lama']) })).filter((r) => r.lama && r.baru),
      faktor: (rows('Faktor UoM', ['UoM Lama', 'UoM Baru']) || []).map((r) => [up(r['UoM Lama']) + '>' + up(r['UoM Baru']), num(r.Faktor)]).filter((x) => x[1]),
      tidak: (rows('Tidak Migrasi', ['KIMAP']) || []).map((r) => ({ code: up(r.KIMAP), plant: up(r.Plant), alasan: T0(r.Alasan), desk: T0(r.Deskripsi) })),
      oa: (rows('Peta OA', ['OA Lama', 'OA Baru']) || []).map((r) => [T0(r['OA Lama']), T0(r['OA Baru'])]).filter((x) => x[0] && x[1]),
    };
    // sheet opsional "Isian Faktor": faktor (dan satuan) per pasangan, diisi tangan; menimpa isi sheet peta
    (rows('Isian Faktor', ['KIMAP Lama', 'KIMAP Baru', 'Faktor']) || []).forEach((r) => {
      const f = num(r.Faktor), lama = up(r['KIMAP Lama']), baru = up(r['KIMAP Baru']), plant = up(r.Plant);
      if (f) out.peta.filter((p) => p.lama === lama && p.baru === baru && (!plant || p.plant === plant)).forEach((p) => { p.faktor = f; p.ul = up(r['UoM Lama']) || p.ul; p.ub = up(r['UoM Baru']) || p.ub; });
    });
    return out;
  };

  // pilih = pilihan Digi di pop-up material (disimpan di browser): [{lama, baru, f, ul, ub}]. Pasangan yang dipilih dipakai walau di file berstatus periksa,
  // dan menyingkirkan pasangan lain untuk kode lama + plant yang sama.
  KM.build = (parsed, pilih) => {
    const fk = new Map(parsed.faktor), by = new Map(), alias = new Map();
    const link = (a, b) => (alias.get(a) || alias.set(a, new Set()).get(a)).add(b);
    let peta = parsed.peta.map((r) => Object.assign({}, r, { f: r.faktor || fk.get(r.ul + '>' + r.ub) || (r.ul === r.ub ? 1 : null) }));
    (pilih || []).forEach((p) => {
      const hit = peta.filter((r) => r.lama === p.lama && r.baru === p.baru);
      if (hit.length) hit.forEach((r) => { r.pakai = true; r.manual = true; if (p.f > 0) r.f = p.f; });
      else peta.push({ lama: p.lama, baru: p.baru, plant: p.plant || '', ul: p.ul || '', ub: p.ub || '', faktor: null, pakai: true, manual: true, f: p.f > 0 ? p.f : p.ul && p.ub && p.ul !== p.ub ? null : 1, alasan: 'Dipilih di web', sumber: 'Pilihan di web', desk: '' });
    });
    const dipilih = peta.filter((r) => r.manual);
    peta = peta.filter((r) => r.manual || !dipilih.some((c) => c.lama === r.lama && c.plant === r.plant));
    peta.forEach((r) => { by.set(r.lama + '|' + r.plant, (by.get(r.lama + '|' + r.plant) || []).concat(r)); link(r.lama, r.baru); link(r.baru, r.lama); });
    const oaNew = new Map(parsed.oa), oaOld = new Map(); parsed.oa.forEach(([a, b]) => (oaOld.get(b) || oaOld.set(b, []).get(b)).push(a));
    const rows = new Map(); peta.forEach((r) => (rows.get(r.lama) || rows.set(r.lama, []).get(r.lama)).push(r));
    return { peta, by, alias, rows, tidak: parsed.tidak, tidakKode: new Set(parsed.tidak.map((t) => t.code)), oaNew, oaOld, stok: new Set(), dipilih: new Set() };
  };

  // Pasangan yang dipakai untuk satu kode di satu plant (plant '' = tanpa plant).
  // PERIKSA atau ganda: dipakai kalau hanya SATU kandidat kode baru yang berstok di MB52 (keputusan Digi), dengan catatan.
  KM.find = (M, code, plant) => {
    plant = plant || '';
    const own = plant ? M.by.get(code + '|' + plant) : null, gen = M.by.get(code + '|'), a = own || gen;
    if (a && a.length === 1 && a[0].pakai) return a[0];
    const all = plant ? (own || []).concat(gen || []) : M.rows.get(code) || [];
    if (!all.length) return null;
    if (!plant && !gen && all.every((r) => r.pakai && r.baru === all[0].baru && r.ul === all[0].ul)) return all[0]; // kontrak tanpa plant, semua plant sepakat
    const hit = new Map(all.filter((r) => M.stok.has(r.baru + '|' + plant)).map((r) => [r.baru, r]));
    if (hit.size !== 1) return null;
    const r = hit.values().next().value, lain = [...new Set(all.map((x) => x.baru))].filter((x) => x !== r.baru);
    M.dipilih.add(code + '|' + r.baru);
    return Object.assign({}, r, { catatan: 'Dipilih dari stok. ' + (lain.length ? 'File lain menyebut ' + lain.join(', ') : r.alasan) });
  };
  // Faktor untuk satu catatan: satuan catatan boleh sama dengan UoM lama (pakai faktor) atau sudah UoM baru (faktor 1). null = jangan digabung.
  KM.factorFor = (e, uom, uomBaruData) => {
    const u = up(uom);
    if (!e.ul && !e.ub) return !u || !uomBaruData || u === uomBaruData ? 1 : null;
    if (u && u === e.ub) return 1;
    if (!u || u === e.ul) return e.f;
    return null;
  };

  // Ubah satu catatan di tempat; nilai asli disimpan supaya bisa dikembalikan (peta diganti atau hitung ulang).
  KM.remap = (rec, M, spec, uomBaru) => {
    if (rec._asli) { Object.assign(rec, rec._asli); delete rec._asli; delete rec.kodeLama; delete rec.konversi; delete rec.catatanKimap; }
    if (!M || !rec.material) return rec;
    const e = KM.find(M, up(rec.material), spec.noPlant ? '' : up(rec.plant));
    if (!e) return rec;
    const f = KM.factorFor(e, rec[spec.uom || 'uom'], uomBaru && uomBaru.get(e.baru));
    if (f == null) return rec;
    const keys = ['material', spec.uom || 'uom'].concat(spec.qty || [], spec.arr || [], spec.price || []).filter((k) => k in rec);
    rec._asli = Object.fromEntries(keys.map((k) => [k, rec[k]]));
    rec.kodeLama = rec.material; rec.material = e.baru;
    if (e.catatan) rec.catatanKimap = e.catatan;
    if (e.ub && rec[spec.uom || 'uom']) rec[spec.uom || 'uom'] = e.ub;
    const beda = e.ul && e.ub && e.ul !== e.ub && up(rec._asli[spec.uom || 'uom']) !== e.ub;
    if (beda) rec.konversi = { ul: e.ul, ub: e.ub, f };
    if (f !== 1) {
      (spec.qty || []).forEach((k) => { if (typeof rec[k] === 'number') rec[k] *= f; });
      (spec.arr || []).forEach((k) => { if (rec[k]) rec[k] = rec[k].map((v) => v * f); });
      (spec.price || []).forEach((k) => { if (typeof rec[k] === 'number') rec[k] /= f; });
    }
    return rec;
  };

  const SPEC = {
    mb52: { qty: ['soh', 'sohNormal', 'sohOther', 'transit'], price: ['price'] }, mb51: { qty: ['qty'] }, me2n: { qty: ['qty', 'openQty'], price: ['price'] },
    mb25: { qty: ['reqQty', 'removed', 'diff'] }, me3n: { qty: ['targetQty', 'openQty', 'releasedQty'], price: ['price'], noPlant: true }, mrp: { qty: ['stock', 'ospo', 'mb25'], arr: ['usage36', 'usageAll'] },
  };
  const add = (a, b) => (a || 0) + (b || 0);
  // dua baris MB52 dengan material + plant yang sama (kode lama dan baru) dijadikan satu, rincian asalnya disimpan
  KM.mergeStock = (items) => {
    const m = new Map();
    items.forEach((i) => {
      const k = i.material + '|' + i.plant, prev = m.get(k), part = { code: i.kodeLama || i.material, qty: i.sohNormal != null ? i.sohNormal : i.soh, konversi: i.konversi || null };
      if (!prev) { m.set(k, { first: i, parts: [part] }); return; }
      if (!prev.sum) { prev.sum = Object.assign({}, prev.first, { locs: (prev.first.locs || []).slice(), byVal: Object.assign({}, prev.first.byVal) }); delete prev.sum.kodeLama; delete prev.sum._asli; } // baris gabungan = kode baru; asal ada di .asal
      const s = prev.sum;
      ['soh', 'sohNormal', 'sohOther', 'transit', 'value'].forEach((f) => { if (s[f] != null || i[f] != null) s[f] = add(s[f], i[f]); });
      s.locs = s.locs.concat(i.locs || []); Object.entries(i.byVal || {}).forEach(([v, q]) => (s.byVal[v] = add(s.byVal[v], q)));
      if (!i.kodeLama) { s.desc = i.desc; s.uom = i.uom; }
      s.price = s.soh ? s.value / s.soh : s.price; s.konversi = s.konversi || i.konversi; prev.parts.push(part);
    });
    return [...m.values()].map((x) => { const out = x.sum || x.first; if (x.sum || out.kodeLama) out.asal = x.parts; return out; });
  };
  // baris MRP kode lama dan baru pada plant yang sama dijumlah (riwayat pemakaian bulanan, stok, OS PO, reservasi)
  KM.mergeMrp = (rows) => {
    const m = new Map();
    rows.forEach((r) => { const k = r.material + '|' + r.plant; (m.get(k) || m.set(k, []).get(k)).push(r); });
    return [...m.values()].map((a) => {
      if (a.length === 1 || !a.some((r) => r.kodeLama)) return a.length === 1 ? a[0] : a;
      const base = a.find((r) => !r.kodeLama) || a[0], sumArr = (k) => base[k].map((_, i) => a.reduce((t, r) => t + (r[k][i] || 0), 0));
      return Object.assign({}, base, { usage36: sumArr('usage36'), usageAll: sumArr('usageAll'), stock: a.reduce((t, r) => t + r.stock, 0), ospo: a.reduce((t, r) => t + r.ospo, 0), mb25: a.reduce((t, r) => t + r.mb25, 0),
        kodeLama: a.map((r) => r.kodeLama).filter(Boolean).join(', '), konversi: (a.find((r) => r.konversi) || {}).konversi });
    }).flat();
  };

  const sumMap = (lines, ok, qty) => { const m = new Map(); lines.forEach((l) => { if (ok(l) && l.material) { const k = l.material + '|' + l.plant; m.set(k, (m.get(k) || 0) + l[qty]); } }); return m; };
  // Terapkan peta ke semua data yang sudah dimuat. Aman dipanggil berulang.
  KM.apply = (S) => {
    const M = S.kimap || null;
    if (!M && !S.kimapDipakai) return;
    // satuan yang dipakai kode baru di data (untuk pasangan yang UoM-nya tidak tertulis di peta)
    const uomBaru = new Map();
    const seen = (r) => { const code = r._asli ? r._asli.material : r.material, u = r._asli ? r._asli.uom : r.uom; if (u && String(code).length === 12 && !uomBaru.has(code)) uomBaru.set(code, up(u)); };
    if (S.mb52) { S.mb52.asli = S.mb52.asli || S.mb52.items; S.mb52.asli.forEach(seen); }
    if (M) { // stok per kode asli, dasar memilih pasangan yang bertentangan
      M.stok = new Set(); M.dipilih = new Set();
      ((S.mb52 && S.mb52.asli) || []).forEach((i) => { const c = up(i._asli ? i._asli.material : i.material), q = i._asli && i._asli.soh != null ? i._asli.soh : i.soh; if (q > 0) { M.stok.add(c + '|' + up(i.plant)); M.stok.add(c + '|'); } });
    }
    const conv = new Map(), note = (r) => { if (r.kodeLama) { const c = conv.get(r.material) || conv.set(r.material, { lama: new Set(), konversi: null }).get(r.material); String(r.kodeLama).split(', ').forEach((x) => c.lama.add(x)); if (r.catatanKimap) c.catatan = r.catatanKimap; if (r.konversi) c.konversi = r.konversi; } };
    const run = (list, spec) => list.forEach((r) => { KM.remap(r, M, spec, uomBaru); note(r); });
    if (S.mb52) { run(S.mb52.asli, SPEC.mb52); S.mb52.asli.forEach((i) => delete i.asal); S.mb52.items = M ? KM.mergeStock(S.mb52.asli) : S.mb52.asli; }
    if (S.mb51) run(S.mb51.moves, SPEC.mb51);
    if (S.me2n) {
      run(S.me2n.lines, SPEC.me2n);
      S.me2n.ospo = sumMap(S.me2n.lines, (l) => !l.deleted && l.openQty > 0, 'openQty');
      const last = new Map(); S.me2n.lines.forEach((l) => { if (l.deleted || !l.material || !l.price) return; const p = last.get(l.material); if (!p || (l.docDate && p.date && l.docDate > p.date)) last.set(l.material, { price: l.price, currency: l.currency, date: l.docDate, vendor: l.vendor, doc: l.doc }); });
      S.me2n.lastPrice = last;
    }
    if (S.mb25) { run(S.mb25.lines, SPEC.mb25); S.mb25.open = sumMap(S.mb25.lines, (l) => !l.finalIssue && !l.deleted && l.diff > 0, 'diff'); }
    if (S.me3n) {
      run(S.me3n.items, SPEC.me3n);
      const rekey = (src) => { const out = new Map(); src.forEach((v, k) => { const e = M && KM.find(M, k, ''), key = e && KM.factorFor(e, v.uom, uomBaru.get(e.baru)) != null ? e.baru : k; if (!out.has(key) || key === k) out.set(key, v); }); return out; };
      S.me3n.pickAsli = S.me3n.pickAsli || { pick: S.me3n.pick, wk: S.me3n.pickWK };
      S.me3n.pick = rekey(S.me3n.pickAsli.pick);
      if (S.me3n.pickAsli.wk) S.me3n.pickWK = Object.fromEntries(Object.entries(S.me3n.pickAsli.wk).map(([w, v]) => [w, rekey(v)]));
    }
    if (S.mrpWB) {
      S.mrpWB.asli = S.mrpWB.asli || S.mrpWB.rows;
      run(S.mrpWB.asli, SPEC.mrp);
      S.mrpWB.rows = M ? KM.mergeMrp(S.mrpWB.asli) : S.mrpWB.asli;
      // lead time dan data induk kode lama diteruskan ke kode baru kalau kode baru belum punya
      conv.forEach((c, baru) => { if (!S.mrpWB.lt.has(baru)) for (const l of c.lama) if (S.mrpWB.lt.has(l)) { S.mrpWB.lt.set(baru, Object.assign({}, S.mrpWB.lt.get(l), { material: baru })); break; } });
    }
    // Deadstock: baris dan kode lama TIDAK diganti (keputusan Digi). Hanya diberi tanda kode baru supaya DS.optimize juga menghitung gerakannya.
    if (S.ds) S.ds.rows.forEach((r) => {
      delete r.baru; delete r.f;
      const e = M && KM.find(M, up(r.material), up(r.plant)), f = e ? KM.factorFor(e, r.uom, uomBaru.get(e.baru)) : null;
      if (f != null) { r.baru = e.baru; r.f = f; } // f: 1 satuan DS = f satuan kode baru
    });
    S.kimapDipakai = !!M; S.kimapGabung = conv;
  };

  // ---------- bantuan tampilan ----------
  // Kode lama yang masih tampil = belum tergabung. null = tidak perlu tanda.
  KM.tanda = (S, code, plant) => {
    const M = S.kimap; if (!M || !/^[A-Z][A-Z0-9]{9}$/.test(code)) return null;
    const all = M.rows.get(code);
    if (!all) return M.tidakKode.has(code) ? null : { teks: 'Tanpa pasangan', ket: 'Belum ada di peta KIMAP' };
    const di = all.filter((r) => !plant || !r.plant || r.plant === plant), a = di.length ? di : all, baru = [...new Set(a.map((r) => r.baru))];
    const sebab = a.every((r) => r.pakai) ? 'plant atau satuan belum cocok' : 'pasangan perlu diperiksa';
    return { teks: baru.some((b) => M.stok.has(b + '|' + (plant || ''))) ? 'Kode baru berstok' : 'Belum gabung', ket: 'Pasangan ' + baru.join(', ') + ': ' + sebab };
  };
  KM.codes = (S, code) => (S.kimap && S.kimap.alias.get(up(code))) || null;                 // semua kode yang tersambung (termasuk yang tidak digabung)
  KM.extra = (S, text) => { if (!S.kimap) return ''; const a = String(text).toUpperCase().match(/\b[A-Z0-9]{10,12}\b/g) || []; return a.map((c) => { const s = S.kimap.alias.get(c); return s ? ' ' + [...s].join(' ') : ''; }).join(''); };

  // Daftar migrasi: status tiap pasangan, yang tidak migrasi, dan kode lama berstok yang belum ada di peta
  KM.report = (S) => {
    const M = S.kimap; if (!M) return [];
    const stock = new Map(), desc = new Map(), uom = new Map();
    ((S.mb52 && (S.mb52.asli || S.mb52.items)) || []).forEach((i) => { const c = i._asli ? i._asli.material : i.material, q = i._asli && i._asli.soh != null ? i._asli.soh : i.soh; const k = c + '|' + i.plant; stock.set(k, (stock.get(k) || 0) + (q || 0)); stock.set(c + '|', (stock.get(c + '|') || 0) + (q || 0)); desc.set(c, i.desc); uom.set(c, i._asli ? i._asli.uom : i.uom); });
    const out = M.peta.map((r) => {
      const beda = r.ul && r.ub && r.ul !== r.ub;
      const dariStok = M.dipilih.has(r.lama + '|' + r.baru), kalah = !r.pakai && !dariStok && (M.rows.get(r.lama) || []).some((x) => M.dipilih.has(r.lama + '|' + x.baru));
      const st = beda && r.f == null ? 'uom' : r.pakai ? (beda ? 'konversi' : 'gabung') : dariStok ? 'stok' : kalah ? 'lain' : 'periksa';
      return { lama: r.lama, baru: r.baru, plant: r.plant, desc: desc.get(r.lama) || r.desk, ul: r.ul, ub: r.ub, f: r.f, tipe: st, alasan: r.alasan, sumber: r.sumber, stok: stock.has(r.lama + '|' + r.plant) ? stock.get(r.lama + '|' + r.plant) : null };
    });
    const tidak = new Set(M.tidak.map((t) => t.code + '|' + t.plant));
    M.tidak.forEach((t) => out.push({ lama: t.code, baru: '', plant: t.plant, desc: desc.get(t.code) || t.desk, ul: uom.get(t.code) || '', ub: '', f: null, tipe: 'tidak', alasan: t.alasan, sumber: 'Tidak Migrasi', stok: stock.has(t.code + '|' + t.plant) ? stock.get(t.code + '|' + t.plant) : null }));
    // kode lama = 10 karakter diawali huruf; dipakai di data (stok MB52, histori MRP, MB51, PO ME2N) tetapi tidak ada di peta maupun daftar tidak migrasi
    const isOld = (c) => /^[A-Z][A-Z0-9]{9}$/.test(c), miss = new Map();
    const seen = (c, p, src, o) => { c = String(c || '').toUpperCase(); p = String(p || '').toUpperCase(); if (!c || !p || !isOld(c) || M.by.has(c + '|' + p) || M.by.has(c + '|') || tidak.has(c + '|' + p)) return;
      const k = c + '|' + p, e = miss.get(k) || miss.set(k, { c, p, src: new Set(), stok: 0, pakai: 0, desc: '', uom: '' }).get(k); e.src.add(src); e.stok += o.stok || 0; e.pakai += o.pakai || 0; e.desc = e.desc || o.desc || ''; e.uom = e.uom || o.uom || ''; };
    stock.forEach((q, k) => { const [c, p] = k.split('|'); if (p && q) seen(c, p, 'MB52', { stok: q, desc: desc.get(c), uom: uom.get(c) }); });
    const code = (r) => (r._asli ? r._asli.material : r.material);
    if (S.mrpWB) (S.mrpWB.asli || S.mrpWB.rows).forEach((r) => { const u = (r.usage36 || []).reduce((a, b) => a + Math.abs(b || 0), 0); if (u || r.stock || r.ospo) seen(code(r), r.plant, 'MRP', { pakai: u, desc: r.desc, uom: r.uom }); });
    if (S.mb51 && S.mb51.moves) S.mb51.moves.forEach((m) => seen(code(m), m.plant, 'MB51', { desc: m.desc }));
    if (S.me2n) S.me2n.lines.forEach((l) => { if (!l.deleted && l.openQty > 0) seen(code(l), l.plant, 'ME2N', { desc: l.desc }); });
    miss.forEach((e) => out.push({ lama: e.c, baru: '', plant: e.p, desc: e.desc, ul: e.uom, ub: '', f: null, tipe: 'belum', alasan: M.alias.has(e.c) ? 'ada pasangan untuk plant lain' : '', sumber: [...e.src].join(', '), stok: e.stok || null, pakai: e.pakai || null }));
    // stok kode baru dan To Order yang masih menempel di kode lama (risiko pesan dobel)
    const order = new Map();
    if (S.mrpRes) for (const r of S.mrpRes.values()) if (r.toOrder > 0) [r.material + '|' + r.plant, r.material + '|'].forEach((k) => order.set(k, (order.get(k) || 0) + r.toOrder));
    out.forEach((r) => {
      const k = '|' + (r.plant || '');
      r.stokBaru = r.baru && stock.has(r.baru + k) ? stock.get(r.baru + k) : null;
      r.order = ['belum', 'periksa', 'uom'].includes(r.tipe) ? order.get(r.lama + k) || null : null;
      r.risiko = r.order > 0 && r.stokBaru > 0;
    });
    return out;
  };

  root.KM = KM;
  if (typeof module !== 'undefined') module.exports = KM;
})(typeof window !== 'undefined' ? window : globalThis);
