// Jembatan KIMAP lama -> baru, dibaca dari posting 309 cut-over di MB51 (SAP), per plant. K-223.
// Record diubah di tempat: material = kode baru, asli = kode SAP semula. Aman dipanggil berulang.
(function (root) {
  const OLD = /^[A-Z][A-Z0-9]{9}$/, BARU = /^[0-9Z]\d{11}$/; // kode baru: 12 angka, atau Z + 11 angka
  const asal = (m) => m.asli || m.material;

  // Baris 309 cut-over: kode lama keluar, kode baru masuk, dokumen + plant + qty + satuan sama.
  // Posting balik (310, atau 309 baru -> lama) mengurangi pasangan; yang habis dibatalkan tidak dijembatani.
  // Semua baris yang cocok ditandai m.jembatan supaya deadstock tidak menghitungnya sebagai pemakaian.
  function pairs(moves) {
    const docs = new Map();
    moves.forEach((m) => { if (m.mt !== '309' && m.mt !== '310') return; const k = m.matDoc + '|' + m.year + '|' + m.plant; (docs.get(k) || docs.set(k, []).get(k)).push(m); });
    const net = new Map(); // plant|lama|baru -> qty bersih
    docs.forEach((a) => {
      const keluar = a.filter((m) => m.qty < 0), masuk = a.filter((m) => m.qty > 0), used = new Set();
      const jenis = (o, n) => (OLD.test(asal(o)) && BARU.test(asal(n)) ? 1 : BARU.test(asal(o)) && OLD.test(asal(n)) ? -1 : 0);
      const cocok = (o, n) => n && !used.has(n) && jenis(o, n) && Math.abs(n.qty + o.qty) < 1e-6 && n.uom === o.uom;
      keluar.forEach((o, i) => {
        const n = cocok(o, masuk[i]) ? masuk[i] : masuk.find((x) => cocok(o, x));
        if (!n) return;
        used.add(n); o.jembatan = n.jembatan = true;
        const arah = jenis(o, n), [lama, baru] = arah > 0 ? [o, n] : [n, o], k = o.plant + '|' + asal(lama) + '|' + asal(baru);
        net.set(k, (net.get(k) || 0) + arah * n.qty);
      });
    });
    const best = new Map(); // plant|lama -> { baru, qty }
    const tujuan = (best.tujuan = new Map()); // lama -> semua kode baru dari semua plant
    net.forEach((qty, key) => {
      if (!(qty > 1e-6)) return;
      const [plant, lama, baru] = key.split('|'), k = plant + '|' + lama, q = best.get(k);
      (tujuan.get(lama) || tujuan.set(lama, new Set()).get(lama)).add(baru);
      if (!q || qty > q.qty) best.set(k, { baru, qty }); // shortcut: satu lama ke banyak baru dipilih qty terbesar, sampai ada aturan pemecahan
    });
    return best;
  }

  const ganti = (x, baru) => { if (!x.asli) x.asli = x.material; x.material = baru; };

  // stok kode lama yang tersisa dilebur ke baris kode baru di plant yang sama
  function lebur(items, ke) {
    const by = new Map(items.map((i) => [i.plant + '|' + i.material, i])), buang = new Set();
    items.forEach((i) => {
      const baru = ke(i.material, i.plant); if (!baru) return;
      const t = by.get(i.plant + '|' + baru);
      if (!t) { by.delete(i.plant + '|' + i.material); ganti(i, baru); by.set(i.plant + '|' + baru, i); return; }
      ['soh', 'sohNormal', 'sohOther', 'value', 'transit', 'transitValue'].forEach((f) => { t[f] = (t[f] || 0) + (i[f] || 0); });
      Object.entries(i.byVal || {}).forEach(([v, q]) => { (t.byVal = t.byVal || {})[v] = (t.byVal[v] || 0) + q; });
      t.locs = (t.locs || []).concat(i.locs || []); t.price = t.soh > 0 ? t.value / t.soh : 0;
      buang.add(i);
    });
    return buang.size ? items.filter((i) => !buang.has(i)) : items;
  }

  const rekey = (map, fn, gabung) => map && [...map].forEach(([k, v]) => {
    const n = fn(k); if (!n || n === k) return;
    map.delete(k); map.set(n, map.has(n) ? gabung(map.get(n), v) : v);
  });

  // Plant tanpa 309 dan stok kode lamanya nol: histori ikut pasangan plant lain, hanya bila semua 309 sepakat satu kode baru.
  // Hanya gerakan MB51; stok, reservasi, PO, dan kontrak tetap per plant. Tanpa MB52 stok tidak diketahui, jadi dilewati.
  function historiStokNol(S, best) {
    Object.entries((S.raw && S.raw.mb51) || {}).forEach(([wk, p]) => {
      const stok = S.raw.mb52 && S.raw.mb52[wk]; if (!stok) return;
      const ada = new Set(stok.items.filter((i) => i.soh || i.transit).map((i) => i.plant + '|' + asal(i)));
      p.moves.forEach((m) => {
        const t = best.tujuan.get(m.material);
        if (!t || t.size !== 1 || ada.has(m.plant + '|' + m.material)) return;
        const dari = [...best].filter(([k, v]) => k.endsWith('|' + m.material) && v.baru === [...t][0]).map(([k]) => k.split('|')[0]);
        m.asumsi = dari.sort().join(', '); // plant sumber pasangan, ditampilkan sebagai tanda asumsi
        ganti(m, [...t][0]);
      });
    });
  }

  function apply(S) {
    const moves = [];
    Object.values((S.raw && S.raw.mb51) || {}).forEach((p) => p.moves.forEach((m) => moves.push(m)));
    const best = pairs(moves);
    const perKode = new Map(), lama = new Map(); // lama -> baru (tanpa plant), baru -> [lama]
    best.forEach(({ baru }, k) => {
      const old = k.slice(k.indexOf('|') + 1);
      perKode.set(old, perKode.has(old) && perKode.get(old) !== baru ? '' : baru); // beda antar plant: jangan tebak
      const a = lama.get(baru) || lama.set(baru, []).get(baru); if (!a.includes(old)) a.push(old);
    });
    const ke = (mat, plant) => (plant && best.has(plant + '|' + mat) ? best.get(plant + '|' + mat).baru : plant ? '' : perKode.get(mat) || '');
    S.jembatan = { ke, perKode, lama };
    if (!best.size) return;
    const baris = (list) => (list || []).forEach((x) => { const n = ke(x.material, x.plant); if (n) ganti(x, n); });
    baris(moves);
    historiStokNol(S, best);
    moves.forEach((m) => { const l = lama.get(m.material); if (l) m.lama = l; });
    Object.values((S.raw && S.raw.mb52) || {}).forEach((p) => { p.items = lebur(p.items, ke); });
    if (S.mb52) S.mb52.items = lebur(S.mb52.items, ke);
    if (S.mb25) baris(S.mb25.lines);
    if (S.me2n) {
      baris(S.me2n.lines);
      rekey(S.me2n.ospo, (k) => { const [m, p] = k.split('|'); const n = ke(m, p); return n && n + '|' + p; }, (a, b) => a + b);
      rekey(S.me2n.lastPrice, (m) => perKode.get(m), (a, b) => (b.date > a.date ? b : a));
    }
    if (S.me3n) {
      S.me3n.items.forEach((i) => { const n = ke(i.material, i.plant); if (n) ganti(i, n); });
      [S.me3n.pick, ...Object.values(S.me3n.pickWK || {})].forEach((p) => rekey(p, (m) => perKode.get(m), (a) => a));
    }
  }

  // kode lama dari kode baru yang ada di dalam teks, supaya pencarian kode lama tetap ketemu
  const teksLama = (S, text) => (S && S.jembatan ? (String(text).match(/\b[0-9Z]\d{11}\b/g) || []).map((c) => (S.jembatan.lama.get(c) || []).join(' ')).join(' ') : '');

  root.Jembatan = { pairs, apply, teksLama };
  if (typeof module !== 'undefined') module.exports = root.Jembatan;
})(typeof window !== 'undefined' ? window : globalThis);
