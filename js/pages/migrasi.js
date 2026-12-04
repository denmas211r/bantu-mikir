// ============ Data > Migrasi KIMAP: status pasangan kode lama -> baru, termasuk yang belum terdeteksi ============
(function () {
  // [label, warna pill, keterangan kartu, kelas kartu]
  const ST = { belum: ['Belum ada di peta', 'low', 'dipakai di stok, MRP, MB51, PO', 'k-low'], periksa: ['Perlu diperiksa', 'low', 'ganda atau bertentangan', 'k-low'], uom: ['Beda UoM, faktor kosong', 'warn', 'belum digabung', 'k-min'],
    konversi: ['Digabung dengan konversi', 'info', 'beda UoM, pakai faktor', 'k-max'], gabung: ['Digabung', 'mute', 'UoM sama', ''], tidak: ['Tidak migrasi', 'mute', 'sesuai file', ''] };
  PAGES.migrasi = function () {
    MP.zonaHook = () => PAGES.migrasi();
    if (!S.kimap) { $('view').innerHTML = '<div class="hint">Peta KIMAP belum dimuat. Taruh file "Peta KIMAP ... .xlsx" di folder data, atau upload di <a href="#/data">Sumber Data</a>.</div>'; return; }
    $('view').innerHTML = '<div id="kp"></div><div id="fb"></div><div id="tb"></div>';
    const F = (S.fmg = S.fmg || { q: '', plant: new Set(), tipe: new Set() }), all = KM.report(S).filter((r) => !r.plant || G.zonaOk(r.plant));
    const draw = () => {
      const base = all.filter((r) => (!F.plant.size || F.plant.has(r.plant) || !r.plant) && T.match([r.lama, r.baru, r.desc].join(' '), F.q)), n = (k) => base.filter((r) => r.tipe === k).length;
      $('kp').innerHTML = T.kpis(Object.entries(ST).map(([k, v]) => [v[0], fmt(n(k), 0), v[2], v[3], k]), 'Ringkasan migrasi KIMAP');
      T.bindKpis($('kp'), F, 'tipe', draw);
      const order = Object.keys(ST), rows = base.filter((r) => T.has(F, 'tipe', r.tipe)).sort((a, b) => order.indexOf(a.tipe) - order.indexOf(b.tipe) || ((b.stok || 0) + (b.pakai || 0)) - ((a.stok || 0) + (a.pakai || 0)) || a.lama.localeCompare(b.lama));
      T.table($('tb'), { rows, name: 'Migrasi_KIMAP', empty: 'Tidak ada data pada filter ini.', onRow: (r) => MP.detail(r.baru && S.kimapGabung && S.kimapGabung.has(r.baru) ? r.baru : r.lama, r.plant || null), cols: [
        { label: 'KIMAP lama', w: 1.1, get: (r) => r.lama }, { label: 'KIMAP baru', w: 1.2, get: (r) => r.baru }, { label: 'Plant', w: 0.75, get: (r) => r.plant || 'semua' }, { label: 'Deskripsi', w: 2.4, get: (r) => r.desc },
        { label: 'UoM', w: 0.9, get: (r) => (r.ub && r.ul !== r.ub ? r.ul + ' → ' + r.ub : r.ul), cls: (r) => (r.ul && r.ub && r.ul !== r.ub ? 'uom-beda' : '') },
        { label: 'Faktor', type: 'num', w: 0.6, get: (r) => (r.ul !== r.ub ? r.f : null) }, { label: 'Stok kode lama', type: 'num', w: 0.9, get: (r) => r.stok }, { label: 'Pakai 36 bln', type: 'num', w: 0.8, get: (r) => r.pakai },
        { label: 'Status', type: 'status', w: 2.2, get: (r) => ST[r.tipe][0], html: (r) => T.pill(ST[r.tipe][0], ST[r.tipe][1]) }, { label: 'Alasan', w: 1.8, get: (r) => r.alasan }, { label: 'Sumber', w: 1.2, get: (r) => r.sumber }] });
    };
    T.filters($('fb'), { q: 'Cari KIMAP lama, KIMAP baru, atau deskripsi', plants: [...new Set(all.map((r) => r.plant).filter(Boolean))].sort(), selects: [{ key: 'tipe', label: 'Status migrasi', def: ['belum', 'periksa', 'uom'], options: Object.entries(ST).map(([k, v]) => [k, v[0]]) }] }, F, draw);
    draw();
  };
})();
