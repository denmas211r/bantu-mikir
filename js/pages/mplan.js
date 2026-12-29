// ============ Material Planning: Material Control (Overview, Timeline) dan panel detail material ============
// Memakai data yang sudah dimuat mesin lama (S.mb52, S.mrpRes, S.me2n, S.mb25, S.me3n). Rumus MRP tidak diubah.
// Angka di sini fakta dari file SAP/MRP; tidak ada aturan "transfer vs RO" (belum diputuskan Digi).
// Sub-fitur Overview memakai PAGES.matriks (views.js).
(function () {
  const MP = (window.MP = { zonaHook: null });
  document.addEventListener('zonachange', () => { if (MP.zonaHook) MP.zonaHook(); });
  const ok = (p) => G.zonaOk(p);
  const nrm = (i) => (i.sohNormal != null ? i.sohNormal : i.soh) || 0;
  const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
  const uniq = (a) => [...new Set(a)];
  const fin = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const stCls = (v) => (/^(Terlambat|Perlu order)/.test(v) ? 'st-low' : /^(Pesan sekarang|Berlebih)/.test(v) ? 'st-warn' : /^(Tercukupi|Cukup|Aman)/.test(v) ? 'st-ok' : 'st-mute');

  // ---------- Indeks data (dihitung ulang kalau data berubah) ----------
  const memo = {};
  function idx() {
    const sig = [S.ver, S.mb52, S.me2n, S.me3n, S.mb25, S.mrpRes, S.mb51];
    if (memo.sig && memo.sig.every((x, i) => x === sig[i])) return memo;
    const add = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v), po = new Map(), rs = new Map(), it = new Map(), mr = new Map(), kt = new Map(), mv = new Map();
    if (S.me2n) S.me2n.lines.forEach((l) => { if (!l.deleted && l.openQty > 0 && l.material) add(po, l.material, l); });
    if (S.mb25) S.mb25.lines.forEach((l) => { if (resvOpen(l) && l.material) add(rs, l.material, l); });
    if (S.mb52) S.mb52.items.forEach((i) => add(it, i.material, i));
    if (S.mrpRes) S.mrpRes.forEach((r) => add(mr, r.material, r));
    if (S.me3n) S.me3n.items.forEach((i) => { if (i.material && i.k.aktif) add(kt, i.material, i); });
    Object.assign(memo, { sig, po, rs, it, mr, kt, mv });
    return memo;
  }
  const mvOf = (m) => (S.mb51 ? S.mb51.moves.filter((x) => x.material === m) : []);
  const zonaOfP = (p) => zonaOf(p);
  MP.idx = idx;

  // ---------- Pop-up material (satu untuk seluruh web) ----------
  // Atas: nama, kode, status. Tengah: kartu ringkas (stok, Min-Max, PO, reservasi, To Order, cakupan, nilai, kontrak).
  // Bawah: tab tabel standar (T.table). Hanya fakta dari SAP/MRP, tanpa rekomendasi otomatis.
  const TABS_D = [['stok', 'Stok'], ['mrp', 'MRP'], ['proj', 'Proyeksi'], ['po', 'PO/RO'], ['rsv', 'Reservasi'], ['kon', 'Kontrak'], ['trx', 'Transaksi'], ['pakai', 'Pemakaian']];
  const STAT_PILL = { 'Perlu order': 'low', Kosong: 'low', 'Di bawah Min': 'warn', Surplus: 'info', Aman: 'ok' };
  const D = (v) => (v instanceof Date ? v : null);
  // ---------- Proyeksi stok (keputusan Digi): stok akhir = stok awal - AMU + PO/RO datang. Reservasi tidak dikurangkan; PO/RO terlambat tidak dihitung. ----------
  // Periode ke-i = (hari ini + i-1 bulan, hari ini + i bulan]. Stok tidak minus: kekurangan dicatat, tidak dibawa ke periode berikutnya.
  const addMonths = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth() + n, 1); x.setDate(Math.min(d.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x; };
  MP.project = (stock, amu, pos, months, today) => {
    const day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate()), end = addMonths(day0, months);
    const open = pos.filter((p) => p.qty > 0), dated = open.filter((p) => p.date && p.date >= day0), sumQ = (a) => a.reduce((t, p) => t + p.qty, 0);
    let bal = stock; const rows = [];
    for (let i = 1; i <= months; i++) {
      const a = addMonths(day0, i - 1), b = addMonths(day0, i), inn = sumQ(dated.filter((p) => (i === 1 ? p.date >= a : p.date > a) && p.date <= b)), raw = bal + inn - amu, next = Math.max(0, raw);
      rows.push({ i, to: b, begin: bal, use: amu, inn, end: next, short: amu > 0 && raw <= 0 }); bal = next;
    }
    return { rows, late: sumQ(open.filter((p) => p.date && p.date < day0)), noDate: sumQ(open.filter((p) => !p.date)), beyond: sumQ(dated.filter((p) => p.date > end)), out: rows.find((r) => r.short) || null };
  };
  function drawProj(box, d) {
    const n = store.get('projN') === 6 ? 6 : 12;
    if (!d.mon.length) { box.innerHTML = '<div class="hint">Material ini tidak dipantau MRP pada plant terpilih, jadi tidak ada AMU dan batas stok.</div>'; return; }
    const P = MP.project(d.stock, d.amu, d.pos.map((l) => ({ date: D(l.delivery), qty: l.openQty })), n, new Date()), lim = { ss: d.ss, min2: d.mn, max2: d.mx };
    const stOf = (r) => (r.short ? ['Habis', 'low'] : [POS[MP.pos(r.end, lim) || ''][0], POS[MP.pos(r.end, lim) || ''][1]]), under = P.rows.find((r) => r.end < d.ss);
    const notes = [!d.hasPO ? 'File ME2N belum dimuat, jadi PO/RO datang dihitung nol.' : '', P.late ? `PO/RO terlambat ${fmt(P.late)} ${d.uom} tidak dihitung karena tanggal datangnya tidak pasti.` : '', P.noDate ? `PO/RO tanpa tanggal kirim ${fmt(P.noDate)} ${d.uom} tidak dihitung.` : '', d.mon.length > 1 ? `Gabungan ${fmt(d.mon.length, 0)} plant. Satu plant bisa habis lebih dulu; pilih plant di atas untuk melihatnya.` : ''].filter(Boolean);
    box.innerHTML = `<div class="seg-bar"><span id="pjN"></span></div>
      ${T.kpis([['Perkiraan habis', P.out ? esc(dstr(P.out.to)) : 'Tidak habis', P.out ? 'dalam ' + fmt(P.out.i, 0) + ' bulan' : 'dalam ' + n + ' bulan', P.out ? 'k-low' : ''], ['Turun di bawah SS', d.stock < d.ss ? 'Sekarang' : under ? esc(dstr(under.to)) : 'Tidak', 'SS ' + fmt(d.ss), d.stock < d.ss || under ? 'k-min' : ''], ['PO/RO datang', fmt(P.rows.reduce((a, r) => a + r.inn, 0)) + ' <small>' + esc(d.uom) + '</small>', P.beyond ? fmt(P.beyond) + ' lagi sesudah rentang ini' : 'dalam rentang ini'], ['AMU', fmt(d.amu, 1) + ' <small>' + esc(d.uom) + '/bln</small>', 'reservasi terbuka ' + fmt(d.rsv) + ' (tidak dikurangkan)']])}
      ${notes.map((t) => `<p class="muted small">${esc(t)}</p>`).join('')}<div class="chart" id="pjC"></div><div id="pjT"></div>
      <p class="muted small">Stok akhir = stok awal - AMU + PO/RO datang. Stok mulai dari ${fmt(d.stock)} hari ini. Stok tidak dibuat minus. Ini perkiraan, bukan hasil SAP.</p>`;
    UI.seg(box.querySelector('#pjN'), [['6', '6 bulan'], ['12', '12 bulan']], String(n), (v) => { store.set('projN', +v); drawProj(box, d); });
    T.table(box.querySelector('#pjT'), { rows: P.rows, pageSize: 12, name: 'Proyeksi_' + d.mat, cols: [{ label: 'Sampai tanggal', type: 'date', w: 1.2, get: (r) => r.to }, { label: 'Stok awal', type: 'num', get: (r) => r.begin }, { label: 'Pemakaian (AMU)', type: 'num', get: (r) => r.use }, { label: 'PO/RO datang', type: 'num', get: (r) => r.inn || null },
      { label: 'Stok akhir', type: 'num', get: (r) => r.end, cls: (r) => 'mx-' + (r.short ? 'low' : MP.pos(r.end, lim) || 'none') }, { label: 'Status', type: 'status', w: 1.1, get: (r) => stOf(r)[0], html: (r) => T.pill(...stOf(r)) }] });
    const el = box.querySelector('#pjC');
    window.loadEcharts().then((E) => { if (!el.isConnected) return; const ch = E.init(el, null, { renderer: 'svg' });
      const line = (name, v, color) => ({ name, type: 'line', symbol: 'none', data: P.rows.map(() => v).concat(v), lineStyle: { type: 'dashed', width: 1, color }, itemStyle: { color } });
      ch.setOption({ animation: false, textStyle: { fontFamily: 'inherit' }, grid: { left: 48, right: 12, top: 34, bottom: 24 }, legend: { top: 0 }, tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: ['Hari ini'].concat(P.rows.map((r) => MON[r.to.getMonth()] + ' ' + String(r.to.getFullYear()).slice(2))) }, yAxis: { type: 'value' },
        series: [{ name: 'Stok', type: 'line', data: [d.stock].concat(P.rows.map((r) => r.end)), itemStyle: { color: '#0a6ed1' }, lineStyle: { width: 2.5 }, symbol: 'circle', symbolSize: 6 }, line('SS', d.ss, '#bb0000'), line('Min', d.mn, '#d9a000'), line('Max', d.mx, '#0a4ea3')] });
      G.track(el, () => ch.dispose()); }).catch((e) => { el.textContent = e.message; });
  }

  // Kepala pop-up: stok sebagai angka utama, posisinya terhadap SS / Min / Max, lalu semua angka lain dalam daftar dua kolom
  function mdHead(d) {
    const has = d.mon.length > 0, u = ' ' + esc(d.uom), tone = d.posK === 'low' ? 'low' : d.posK === 'min' ? 'min' : '';
    const gap = d.posK === 'low' ? `kurang ${fmt(d.ss - d.stock)} dari SS` : d.posK === 'min' ? `kurang ${fmt(d.mn - d.stock)} dari Min` : d.posK === 'max' ? `lebih ${fmt(d.stock - d.mx)} dari Max` : '';
    const state = has ? [posText(d.posK, true), gap].filter(Boolean).join(' · ') : 'Tidak dipantau MRP';
    const top = Math.max(d.mx * 1.15, d.stock * 1.05, 1), at = (v) => Math.max(0, Math.min(100, (v / top) * 100)).toFixed(1) + '%';
    const mark = (v, t, cls) => `<i class="mk ${cls || ''}" style="left:${at(v)}"><span>${t} ${fmt(v)}</span></i>`;
    const rows = [['To Order', has ? fmt(d.toOrder) + u : '–', has ? 'metode ' + (S.set.method === 'tko' ? 'TKO' : 'Excel') : ''], ['OS PO/RO', fmt(d.ospo) + u, fmt(d.nPo, 0) + ' baris'], ['Min – Max', has ? `${fmt(d.mn)} – ${fmt(d.mx)}` : '–'], ['Safety stock', has ? fmt(d.ss) : '–'],
      ['Reservasi', fmt(d.rsv) + u, fmt(d.nRsv, 0) + ' baris'], ['Cakupan', d.cover == null ? '–' : fmt(d.cover, 1) + ' bulan'], ['AMU', has ? fmt(d.amu, 1) + ' / bulan' : '–'], ['Nilai stok', esc(money(d.value, 'IDR'))],
      ['Kontrak', d.kt ? esc(d.kt.doc) : 'Tanpa kontrak'], ['Sisa kontrak', d.kt && d.kt.sisaHari != null ? fmt(d.kt.sisaHari, 0) + ' hari' : '–']];
    return `<section class="md-key"><div class="md-big">${fmt(d.stock)}<small>${esc(d.uom)}</small></div><div class="md-state ${tone}">${esc(state)}</div>${d.stockSub ? `<div class="muted small">${esc(d.stockSub)}</div>` : ''}
      ${has ? `<div class="gauge ${tone}" role="img" aria-label="Stok ${fmt(d.stock)}, SS ${fmt(d.ss)}, Min ${fmt(d.mn)}, Max ${fmt(d.mx)}"><b style="width:${at(d.stock)}"></b>${mark(d.ss, 'SS', 'up')}${mark(d.mn, 'Min')}${mark(d.mx, 'Max')}</div>` : ''}
      <dl class="md-kv">${rows.map(([t, v, n]) => `<div><dt>${t}${n ? `<small>${esc(n)}</small>` : ''}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
  }

  // catatan migrasi di kepala pop-up: kode lama yang sudah digabung, konversinya, dan kode tersambung yang belum digabung
  function kimapNote(mat, plant) {
    if (!S.kimap) return '';
    const g = S.kimapGabung && S.kimapGabung.get(mat), pil = S.kimapPilih || [];
    const inP = (r) => !r.plant || !plant || r.plant === plant;
    // baris pasangan yang menyangkut kode ini: sudah digabung (centang) atau tersambung tetapi belum digabung
    const rows = [];
    S.kimap.peta.forEach((r) => {
      if (!inP(r) || (r.baru !== mat && r.lama !== mat)) return;
      const other = r.baru === mat ? r.lama : r.baru, merged = r.baru === mat && g && g.lama.has(r.lama) && (r.pakai || S.kimap.dipilih.has(r.lama + '|' + r.baru)) && !(r.ul && r.ub && r.ul !== r.ub && r.f == null);
      rows.push({ r, other, role: r.baru === mat ? 'Kode lama' : 'Kode baru', on: merged, manual: !!r.manual || pil.some((x) => x.lama === r.lama && x.baru === r.baru) });
    });
    rows.sort((x, y) => Number(y.on) - Number(x.on) || x.other.localeCompare(y.other));
    const status = (x) => { const r = x.r; if (x.on) return x.manual ? 'Digabung, pilihan Anda' : r.pakai ? 'Digabung otomatis dari peta' : 'Digabung dari stok <small>beda antar file</small>'; if (!r.pakai) return 'Perlu diperiksa' + (r.alasan ? ` <small>${esc(r.alasan)}</small>` : '');
      if (r.ul && r.ub && r.ul !== r.ub && r.f == null) return 'Beda satuan, isi faktor dulu'; return 'Belum tergabung <small>plant, satuan, atau datanya belum cocok</small>'; };
    const tr = (x) => { const r = x.r, need = r.ul && r.ub && r.ul !== r.ub;
      return `<tr class="km-item"><td><input type="checkbox" data-pk data-lama="${esc(r.lama)}" data-baru="${esc(r.baru)}" data-plant="${esc(r.plant)}" data-ul="${esc(r.ul)}" data-ub="${esc(r.ub)}" data-need="${need ? 1 : ''}" ${x.on ? 'checked' : ''} ${x.on && !x.manual ? 'disabled title="Berasal dari file peta; ubah di file Peta KIMAP"' : ''} aria-label="Gabungkan ${esc(x.other)}"></td>
        <td>${x.on ? `<span class="mono">${esc(x.other)}</span>` : `<a href="#" data-km="${esc(x.other)}" class="mono">${esc(x.other)}</a>`}<small class="km-role">${x.role}</small></td><td>${esc(r.plant || 'semua plant')}</td><td>${esc(r.ul || '')}${need ? ' → ' + esc(r.ub) : ''}</td><td>${status(x)}</td>
        <td>${need ? `<input class="km-f" type="number" min="0" step="any" placeholder="1 ${esc(r.ul)} = ? ${esc(r.ub)}" value="${r.f > 0 ? r.f : ''}" title="1 ${esc(r.ul)} sama dengan berapa ${esc(r.ub)}">` : ''}</td></tr>`; };
    const oldCode = /^[A-Z][A-Z0-9]{9}$/.test(mat) && !S.kimap.alias.has(mat);
    if (!rows.length && !oldCode) return '';
    return `<section class="km-box"><div class="km-h">Penggabungan KIMAP<small>Centang untuk menggabungkan data kode lama dan baru. ${plant ? 'Plant ' + esc(plant) + '.' : 'Semua plant.'}</small></div>`
      + (rows.length ? `<table class="km-t"><thead><tr><th></th><th>Kode</th><th>Plant</th><th>Satuan</th><th>Status</th><th>Faktor</th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table>` : '')
      + (oldCode ? `<div class="km-form"><span>Kode lama ini belum ada di peta. Gabungkan ke kode baru:</span><input id="kmBaru" class="km-f" style="width:140px" maxlength="12" placeholder="KIMAP baru"><input id="kmF" class="km-f" type="number" min="0" step="any" placeholder="faktor (kosong = 1)"><button class="btn" id="kmGo" type="button">Gabungkan</button></div>` : '')
      + '</section>';
  }

  MP.detail = function (mat, plant, opt = {}) {
    // kode lama yang sudah digabung dibuka sebagai kode barunya
    if (S.kimapGabung && !window.matIndex().map.has(mat)) for (const [baru, g] of S.kimapGabung) if (g.lama.has(mat)) { mat = baru; break; }
    const X = idx(), o = window.matIndex().map.get(mat) || null;
    const its0 = X.it.get(mat) || [], mrs0 = X.mr.get(mat) || [], pos0 = X.po.get(mat) || [], rss0 = X.rs.get(mat) || [];
    const kts0 = S.me3n ? S.me3n.items.filter((i) => i.material === mat) : [], mv0 = mvOf(mat);
    const ref = its0[0] || mrs0[0] || pos0[0] || rss0[0] || {};
    const plantsAll = uniq([...its0, ...mrs0, ...pos0, ...rss0, ...mv0].map((x) => x.plant).filter(Boolean)).sort();
    const body = UI.drawer('', { wide: true, label: 'Detail material ' + mat });
    if (!o && !plantsAll.length) { body.innerHTML = `<div class="md-head"><h2 class="mono">${esc(mat)}</h2></div><p class="muted">Material tidak ada di data yang dimuat.</p>`; return; }
    const uom = (o && o.uom) || ref.uom || '';
    const F = { plant: opt.calc || (plant && plantsAll.includes(plant) ? plant : ''), tab: opt.tab || (opt.calc ? 'mrp' : 'stok'), calc: opt.calc || '' };
    const render = () => {
      const inP = (x) => !F.plant || x.plant === F.plant;
      const its = its0.filter(inP), mrs = mrs0.filter(inP), pos = pos0.filter(inP), rss = rss0.filter(inP), kts = kts0, mv = mv0.filter(inP);
      const mon = mrs.filter((r) => S.mrpPlants.has(r.plant));
      const stock = its.length ? sum(its, nrm) : sum(mrs, (r) => r.stock), other = sum(its, (i) => i.soh - nrm(i)), transit = sum(its, (i) => i.transit);
      const ss = sum(mon, (r) => r.ss), mn = sum(mon, (r) => r.min2), mx = sum(mon, (r) => r.max2), amu = sum(mon, (r) => r.amu), toOrder = sum(mon, (r) => r.toOrder);
      const posK = mon.some((r) => r.rutin !== false) ? mrpPos(stock, { min2: mn, max2: mx, ss }) : '';
      const cover = amu > 0 ? stock / amu : null, value = sum(its, (i) => toIDRv(i.value, stockCur(i.plant))), kt = o && o.contract;
      const tabN = { stok: its.length, mrp: mrs.length, po: pos.length, rsv: rss.length, kon: kts.length, trx: mv.length };
      body.innerHTML = `<div class="md-head"><h2>${esc((o && o.desc) || ref.desc || mat)}</h2><div class="meta"><span class="mono">${esc(mat)}</span><span>${esc(uom)}</span>${o && o.mg ? `<span>MG ${esc(o.mg.mg)} ${esc(o.mg.mgName)}</span>` : ''}${o && o.aging ? agingPill(o.aging) : ''}${o && o.status ? pill(o.status, STAT_PILL[o.status] || 'mute') : ''}</div></div>
        ${kimapNote(mat, F.plant)}<div class="md-bar"><span id="mdP"></span></div>
        ${mdHead({ stock, uom, posK, mon, ss, mn, mx, toOrder, amu, cover, value, kt, stockSub: [other ? 'Val. type lain ' + fmt(other) : '', transit ? 'In transit ' + fmt(transit) : ''].filter(Boolean).join(' · '), ospo: sum(pos, (l) => l.openQty), nPo: pos.length, rsv: sum(rss, (l) => l.diff), nRsv: rss.length })}
        <div class="tabs" id="mdTabs" role="tablist">${TABS_D.map(([k, t]) => `<button class="tab ${k === F.tab ? 'on' : ''}" role="tab" aria-selected="${k === F.tab}" data-t="${k}">${t}${tabN[k] != null ? `<span class="n">${fmt(tabN[k], 0)}</span>` : ''}</button>`).join('')}</div>
        <div id="mdBody"></div>`;
      UI.seg(body.querySelector('#mdP'), [['', 'Semua plant']].concat(plantsAll.map((p) => [p, plantLabel(p)])), F.plant, (v) => { F.plant = v; F.calc = ''; render(); });
      body.querySelectorAll('[data-km]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); MP.detail(a.dataset.km, F.plant || null); }));
      body.querySelectorAll('[data-pk]').forEach((cb) => (cb.onchange = () => {
        const d = cb.dataset, fi = cb.closest('tr').querySelector('.km-f'), f = fi ? parseFloat(fi.value) : null;
        const list = (S.kimapPilih || []).filter((p) => !(p.lama === d.lama && p.baru === d.baru));
        if (cb.checked) { if (d.need && !(f > 0)) { cb.checked = false; fi.focus(); fi.classList.add('bad'); return; } list.push({ lama: d.lama, baru: d.baru, plant: d.plant, f: f > 0 ? f : null, ul: d.ul, ub: d.ub }); }
        window.kimapSetPilih(list); MP.detail(cb.checked ? d.baru : mat, F.plant || d.plant || plant || null); // setelah digabung, buka kode baru di plant yang sama
      }));
      const go = body.querySelector('#kmGo');
      if (go) go.onclick = () => {
        const baru = body.querySelector('#kmBaru').value.trim().toUpperCase(), f = parseFloat(body.querySelector('#kmF').value), ul = String(uom || '').toUpperCase(), nb = window.matIndex().map.get(baru), ub = nb ? String(nb.uom || '').toUpperCase() : '';
        if (!/^[A-Z0-9]{12}$/.test(baru)) { body.querySelector('#kmBaru').classList.add('bad'); return; }
        if (ul && ub && ul !== ub && !(f > 0)) { body.querySelector('#kmF').classList.add('bad'); return; }
        window.kimapSetPilih((S.kimapPilih || []).filter((p) => !(p.lama === mat && p.baru === baru)).concat([{ lama: mat, baru, plant: F.plant || plant || '', f: f > 0 ? f : null, ul, ub }])); MP.detail(baru, F.plant || plant);
      };
      body.querySelectorAll('#mdTabs .tab').forEach((b) => (b.onclick = () => { F.tab = b.dataset.t; render(); }));
      const box = body.querySelector('#mdBody');
      const tbl = (spec, list, name, extra = {}) => { if (!list.length) { box.innerHTML = '<p class="muted pad">Tidak ada data.</p>'; return; }
        // asal kode ditampilkan kalau ada baris yang berasal dari KIMAP lama; angka hasil konversi disorot
        if (list.some((r) => r.kodeLama || r.asal)) { spec = spec.concat([['Kode asal', (r) => (r.asal ? r.asal.map((a) => `${a.code}: ${fmt(a.qty)}${a.konversi ? ' (dikonversi dari ' + a.konversi.ul + ')' : ''}`).join(' + ') : r.kodeLama ? r.kodeLama + (r.konversi ? ' (dikonversi dari ' + r.konversi.ul + ')' : '') : '')]]); extra = Object.assign({}, extra, { cls: Object.assign({ 'Kode asal': (v, r) => (r.konversi || (r.asal && r.asal.some((a) => a.konversi)) ? 'uom-beda' : '') }, extra.cls) }); }
        const cols = spec.map(([label, get]) => { const v = list.map(get).find((x) => x != null && x !== ''), f = extra.cls && extra.cls[label];
          return { label, get, type: v instanceof Date ? 'date' : typeof v === 'number' ? 'num' : 'text', w: /Kode asal/.test(label) ? 2.4 : /Deskripsi|Vendor|Keterangan|Teks|Penerima|Lokasi/.test(label) ? 2 : 1, cls: f ? (r) => f(get(r), r) : undefined }; });
        T.table(box, { cols, rows: list, name: mat + '_' + name, pageSize: extra.pageSize || 10, onRow: extra.onRow }); };
      const t = F.tab;
      if (t === 'stok') tbl([['Plant', (i) => i.plant], ['Zona', (i) => zonaOf(i.plant)], ['Unrestricted', (i) => nrm(i)], ['Val. type lain', (i) => i.soh - nrm(i) || null], ['In transit', (i) => i.transit || null], ['Nilai', (i) => i.value], ['Mata uang', (i) => stockCur(i.plant)],
        ['Lokasi', (i) => uniq(i.locs.map((l) => l.sloc)).join(', ')]], its, 'Stok');
      else if (t === 'mrp') {
        const posCls = (v, r) => 'mx-' + (MP.pos(r.stock, r) || 'none');
        tbl([['Plant', (r) => r.plant], ['Aging', (r) => r.agingMRP || r.aging || ''], ['AMU', (r) => fin(r.amu)], ['LT (bln)', (r) => fin(r.lt)], ['SS', (r) => fin(r.ss)], ['Min', (r) => fin(r.min2)], ['Max', (r) => fin(r.max2)], ['Stok', (r) => r.stock], ['OS PO/RO', (r) => r.ospo], ['Reservasi', (r) => r.mb25], ['To Order', (r) => r.toOrder]],
          mrs, 'MRP', { cls: { SS: () => 'ref', Min: () => 'ref', Max: () => 'ref', Stok: posCls, 'To Order': () => 'b' }, onRow: (r) => { F.calc = F.calc === r.plant ? '' : r.plant; render(); } });
        const cr = mrs.find((r) => r.plant === F.calc);
        box.insertAdjacentHTML('beforeend', cr ? `<div class="calc" id="mrpCalc">${explainMRP(cr)}</div>` : mrs.length ? '<p class="muted small pad">Klik satu baris untuk melihat cara hitungnya.</p>' : '');
        if (cr && opt.calc) setTimeout(() => { const c = box.querySelector('#mrpCalc'); if (c) c.scrollIntoView({ block: 'nearest' }); }, 60);
      } else if (t === 'proj') { const mp = new Set(mon.map((r) => r.plant)), onMon = (x) => mp.has(x.plant);
        drawProj(box, { mat, uom, mon, stock: sum(mon, (r) => r.stock), amu, ss, mn, mx, hasPO: !!S.me2n, pos: pos.filter(onMon), rsv: sum(rss.filter(onMon), (l) => l.diff) });
      } else if (t === 'po') tbl([['Plant', (l) => l.plant], ['Dokumen', (l) => l.doc + '/' + l.item], ['Jenis', (l) => l.type], ['Vendor', (l) => l.vendor], ['Tgl kirim', (l) => D(l.delivery)], ['Qty', (l) => l.qty], ['Sisa kirim', (l) => l.openQty], ['Terlambat (hari)', (l) => l.lateDays || null], ['Kontrak (OA)', (l) => l.oa], ['PR', (l) => l.pr]], pos, 'PO_RO');
      else if (t === 'rsv') tbl([['Plant', (l) => l.plant], ['Reservasi', (l) => l.resv + '/' + l.item], ['Tgl butuh', (l) => D(l.reqDate)], ['Qty butuh', (l) => l.reqQty], ['Sudah diambil', (l) => l.removed], ['Sisa', (l) => l.diff], ['Penerima', (l) => l.recipient || l.costCenter || l.wbs || ''], ['Mvt', (l) => l.mt]], rss, 'Reservasi');
      else if (t === 'kon') tbl([['Kontrak', (i) => i.doc], ['Vendor', (i) => i.k.vendor], ['Berakhir', (i) => D(i.k.end)], ['Sisa hari', (i) => i.k.sisaHari], ['Status', (i) => (i.k.aktif ? 'Aktif' : 'Habis masa')], ['Harga', (i) => i.price], ['Mata uang', (i) => i.k.currency], ['Target qty', (i) => i.targetQty], ['Sisa qty', (i) => i.openQty]], kts, 'Kontrak');
      else if (t === 'trx') tbl([['Tanggal', (x) => D(x.date)], ['Plant', (x) => x.plant], ['Mvt', (x) => x.mt], ['Keterangan Mvt', (x) => x.mtText], ['Kategori', (x) => x.cat], ['Qty', (x) => x.qty], ['Nilai', (x) => x.amount], ['PO/Resv', (x) => x.po || x.resv], ['Teks', (x) => x.header], ['User', (x) => x.user]],
        mv.slice().sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 3000), 'Transaksi', { pageSize: 15 });
      else {
        const mi = window.matIndex(), L = mi.labels || {}, useWK = {};
        mrs.forEach((r) => { const lab = L[r.wk] || []; if (!lab.length) return; const u = useWK[r.wk] || (useWK[r.wk] = new Array(lab.length).fill(0)); (r.usageAll || []).forEach((v, k) => (u[k] += Math.abs(v || 0))); });
        const isGI = (x) => Number(x.qty) < 0 && (x.cat === 'Own Use' || OUT_MT.has(String(x.mt))), yr = new Map();
        mv.filter((x) => x.date).forEach((x) => { const g = yr.get(x.date.getFullYear()) || yr.set(x.date.getFullYear(), { y: x.date.getFullYear(), in: 0, out: 0, gi: 0 }).get(x.date.getFullYear()); if (x.qty > 0) g.in += x.qty; else g.out -= x.qty; if (isGI(x)) g.gi -= x.qty; });
        box.innerHTML = Object.keys(useWK).map((w) => `<section class="d-sec"><h3>Pemakaian bulanan WK ${w} <small>24 bulan terakhir</small></h3><div class="dUse" data-w="${w}"></div></section>`).join('') + '<div id="mdYr"></div>' + (Object.keys(useWK).length || yr.size ? '' : '<p class="muted pad">Tidak ada data pemakaian.</p>');
        box.querySelectorAll('.dUse').forEach((el) => { const w = el.dataset.w, lab = L[w], n = Math.min(24, lab.length); UI.columns(el, lab.slice(-n).map((l) => { const [y, m] = l.split('-'); return MON[+m - 1] + ' 20' + y; }), useWK[w].slice(-n), (v) => fmt(v, 1) + ' ' + uom); });
        const ys = [...yr.values()].sort((a, b) => b.y - a.y); if (ys.length) T.table(box.querySelector('#mdYr'), { rows: ys, pageSize: 10, cols: [{ label: 'Tahun', get: (g) => String(g.y) }, { label: 'Masuk', type: 'num', get: (g) => g.in }, { label: 'Keluar', type: 'num', get: (g) => g.out }, { label: 'Pemakaian GI', type: 'num', get: (g) => g.gi }] });
      }
    };
    render();
  };

  // ---------- Kosakata posisi stok ----------
  // Satu kosakata status untuk seluruh web: posisi stok terhadap SS / Min / Max (sama dengan warna sel Stok).
  const POS = { low: ['Di bawah SS', 'low'], min: ['Di bawah Min', 'warn'], ok: ['Normal', 'ok'], max: ['Di atas Max', 'info'], '': ['Tanpa MRP', 'mute'] };
  const RANK = { low: 0, min: 1, max: 2, ok: 3, '': 4 };
  MP.POS = POS;
  MP.pos = (stock, r) => (r && r.rutin !== false ? mrpPos(stock || 0, r) : ''); // bukan FS/MD: tidak punya batas stok
  const posText = (k, bukan) => (!k && bukan ? 'Bukan FS/MD' : POS[k || ''][0]);
  const posPill = (k, bukan) => T.pill(posText(k, bukan), 'pos ' + POS[k || ''][1]);
  MP.posPill = (k) => T.pill(POS[k || ''][0], 'pos ' + POS[k || ''][1]);
  MP.worst = (ks) => ks.slice().sort((a, b) => RANK[a] - RANK[b])[0] || '';
  // OA aktif per material (dipakai kolom OA di Overview dan Detail)
  MP.oaOf = (m) => { if (!S.me3n) return []; if (!MP._oa || MP._oa.ver !== S.ver) { const map = new Map(); S.me3n.items.forEach((i) => { if (!i.material || KX.kSt(i.k) === 'habis') return; const a = map.get(i.material) || map.set(i.material, []).get(i.material); if (!a.includes(i.doc)) a.push(i.doc); }); MP._oa = { ver: S.ver, map }; } return MP._oa.map.get(m) || []; };
  // ---------- Material Control: Overview (satu baris per material, kolom per plant) | Detail (satu baris per material x plant) | Timeline ----------
  // Timeline memakai MP.project (aturan Proyeksi): reservasi hanya ditampilkan, tidak dikurangkan; PO/RO terlambat tidak dihitung.
  // Detail Timeline: reservasi per periode, dan "Kontrak habis" = tanggal berakhir paling akhir dari OA aktif material itu.
  MP.timeline = (x, months, today) => {
    const P = MP.project(x.stock, x.amu, x.pos, months, today), day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const inP = (d, i) => d instanceof Date && (i ? d > P.rows[i - 1].to : d >= day0) && d <= P.rows[i].to;
    const cells = P.rows.map((c, i) => ({ to: c.to, end: c.end, inn: c.inn, tone: c.short || c.end < x.ss ? 'low' : c.end < x.mn ? 'min' : '', rsv: (x.resv || []).reduce((a, v) => a + (inP(v.date, i) ? v.qty : 0), 0), kontrakHabis: inP(x.contractEnd, i) }));
    // urutan "paling cepat kurang": -1 = sudah di bawah Min hari ini, lalu periode pertama yang di bawah Min
    const now = x.stock < x.ss ? 'low' : x.stock < x.mn ? 'min' : '', first = now ? -1 : cells.findIndex((c) => c.tone);
    const low = x.stock < x.ss ? -1 : cells.findIndex((c) => c.tone === 'low');
    return { cells, now, late: P.late, first: first === -1 && !now ? months : first, firstLow: low === -1 && x.stock >= x.ss ? months : low };
  };
  const sumQ = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0), SIZE = 50;
  // stok per kode asal untuk material gabungan, tampil langsung di baris tabel
  const rinci = (m, p) => { const g = S.kimapGabung && S.kimapGabung.get(m); if (!g) return '';
    const q = new Map([...g.lama].map((c) => [c, 0]).concat([[m, 0]]));
    (MP.idx().it.get(m) || []).filter((i) => !p || i.plant === p).forEach((i) => (i.asal || [{ code: i.material, qty: nrm(i) }]).forEach((a) => q.set(a.code, (q.get(a.code) || 0) + (a.qty || 0))));
    return [...q].map(([c, v]) => (c === m ? 'baru' : c) + ': ' + fmt(v)).join(' · '); };
  PAGES.control = function () {
    if (!S.mb52 && !S.mrpRes) { $('view').innerHTML = needFile('MB52', 'Material Control membaca stok (MB52); MRP dihitung dari MB52 dan MB51.'); return; }
    const tab = ['dt', 'tl'].includes(S.mcTab) ? S.mcTab : 'ov', tlMode = S.tlMode === 'detail' ? 'detail' : 'simple', months = store.get('projN') === 6 ? 6 : 12;
    MP.zonaHook = () => PAGES.control();
    const F = (S.fc = S.fc || { q: '', plant: new Set(), pos: new Set() }), mi = matIndex().map, plants = [...S.mrpPlants].filter((p) => G.zonaOk(p)).sort();
    if (!(F.oa instanceof Set)) F.oa = new Set(F.oa || []);
    const oaDocs = S.me3n ? [...S.me3n.docs.values()].filter((d) => KX.kSt(d) !== 'habis') : [];
    const oaOk = (m) => { if (!F.oa.size) return true; const a = MP.oaOf(m); return a.length ? a.some((d) => F.oa.has(d)) : F.oa.has('~'); };
    $('view').innerHTML = '<div class="seg-bar"><span id="mcTab"></span><label class="chk"><input type="checkbox" id="mcOnly"> Hanya yang dicentang (<b id="mcN2"></b>)</label><button type="button" class="btn ghost small" id="mcClr">Lepas semua</button><span id="mcOpt" class="right-seg"></span><span id="mcN"></span></div><div id="kp"></div><div id="fb"></div><div id="oaBar"></div><div id="tb"></div>';
    UI.seg($('mcTab'), [['ov', 'Overview'], ['dt', 'Detail'], ['tl', 'Timeline']], tab, (v) => { S.mcTab = v; PAGES.control(); });
    if (tab === 'tl') { UI.seg($('mcOpt'), [['simple', 'Simple'], ['detail', 'Detail']], tlMode, (v) => { S.tlMode = v; PAGES.control(); }); UI.seg($('mcN'), [['6', '6 bulan'], ['12', '12 bulan']], String(months), (v) => { store.set('projN', +v); PAGES.control(); }); }
    // centang per material x plant, tersimpan di browser ini
    const pick = new Set(store.get('mcPick') || []), count = () => ($('mcN2').textContent = fmt(pick.size, 0));
    const keys = (x) => (x.at ? [...x.at.keys()] : [x.p]).map((p) => x.m + '|' + p);
    const pickCol = { label: 'Pilih', type: 'status', w: 0.5, get: (x) => (keys(x).every((k) => pick.has(k)) ? 'Ya' : keys(x).some((k) => pick.has(k)) ? 'Sebagian' : ''),
      html: (x) => `<input type="checkbox" aria-label="Pilih ${esc(x.m)}" ${pickCol.get(x) === 'Ya' ? 'checked' : ''}>${pickCol.get(x) === 'Sebagian' ? '<small>sebagian</small>' : ''}`,
      onCell: (x, td) => { const on = pickCol.get(x) !== 'Ya'; keys(x).forEach((k) => (on ? pick.add(k) : pick.delete(k))); store.set('mcPick', [...pick]); td.innerHTML = pickCol.html(x); count(); } };
    const openSim = (doc, p) => KX.contract(doc, 'sim', p || (F.plant.size === 1 ? [...F.plant][0] : ''));
    const oaCol = (get, plantOf) => ({ label: 'OA', w: 1.2, get: (x) => MP.oaOf(get(x)).join(', '), html: (x) => { const a = MP.oaOf(get(x)); if (!a.length) return ''; return `<span class="oa-l" title="Buka Simulasi RO"><b>${esc(a[0])}</b>${a.length > 1 ? ' +' + (a.length - 1) : ''}</span>`; },
      onCell: (x) => { const a = MP.oaOf(get(x)); if (a.length) openSim(a[0], plantOf && plantOf(x)); else MP.detail(get(x)); } });
    count(); $('mcOnly').checked = !!F.only; $('mcOnly').onchange = (e) => { F.only = e.target.checked; draw(); };
    $('mcClr').onclick = () => { if (!pick.size || !confirm(`Lepas ${fmt(pick.size, 0)} centang?`)) return; pick.clear(); store.set('mcPick', []); count(); draw(); };
    const go = (kind) => (x) => MP.detail(x.m, x.p, kind === 'calc' ? { calc: x.p } : { tab: kind });
    const COLS = [{ label: 'Material', w: 3.2, get: (x) => x.desc, html: (x) => T.two(x.desc || x.m, x.m + ' · ' + (x.uom || ''), x.p, rinci(x.m, x.p)), onCell: go('stok') }, oaCol((x) => x.m, (x) => x.p),
      { label: 'Aging', type: 'status', w: 0.85, get: (x) => (x.r ? x.r.agingMRP || x.r.aging : ''), html: (x) => (x.r ? agingPill(x.r.agingMRP || x.r.aging) : ''), onCell: go('mrp') },
      ...[['SS', 'ss'], ['Min', 'min2'], ['Max', 'max2'], ['AMU', 'amu']].map(([label, key]) => ({ label, type: 'num', w: 0.6, get: (x) => (x.r ? fin(x.r[key]) : null), cls: () => 'ref', onCell: go('mrp') })),
      { label: 'Stok', type: 'num', w: 0.7, get: (x) => x.stock, cls: (x) => 'mx-' + (x.k || 'none'), onCell: go('stok') }, { label: 'OS PO/RO', type: 'num', w: 0.7, get: (x) => (x.r ? x.r.ospo : null), onCell: go('po') }, { label: 'Reservasi', type: 'num', w: 0.95, get: (x) => (x.r ? x.r.mb25 : null), onCell: go('rsv') },
      { label: 'To Order', type: 'num', w: 0.7, get: (x) => (x.r && x.r.toOrder) || null, cls: () => 'b', onCell: go('calc') }, { label: 'Status', type: 'status', w: 1.55, get: (x) => posText(x.k, x.r && x.r.rutin === false), html: (x) => posPill(x.k, x.r && x.r.rutin === false), onCell: go('calc') }];
    const excel = (name, head, rows) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head].concat(rows), { cellDates: true }), 'Data'); XLSX.writeFile(wb, name + '.xlsx'); };
    let page = 0;
    const draw = () => {
      page = 0;
      const H = plants.filter((p) => T.has(F, 'plant', p));
      const hitM = (m, desc, r, o) => T.matOk(F, m, desc) && oaOk(m) && T.match(m + ' ' + ((r && r.kimap) || '') + ' ' + desc + (o.namaLama ? ' ' + [...o.namaLama].join(' ') : ''), F.q);
      const open = MP.idx(), jalan = (m, p) => (open.po.get(m) || []).some((l) => l.plant === p) || (open.rs.get(m) || []).some((l) => l.plant === p); // plant dengan PO/RO atau reservasi terbuka ikut tampil
      const base = [];
      mi.forEach((o, m) => H.forEach((p) => { if (F.only && !pick.has(m + '|' + p)) return; const r = o.mrp.get(p); if (!r && !o.stock.has(p) && !jalan(m, p)) return; const desc = (r && r.desc) || o.desc; if (!hitM(m, desc, r, o)) return;
        const stock = r ? r.stock : o.stock.get(p) || 0; base.push({ m, desc, uom: (r && r.uom) || o.uom, p, r, stock, k: MP.pos(stock, r) }); }));
      // Overview menghitung per material (status terburuk antar plant); Detail dan Timeline per material x plant
      const mats0 = tab === 'ov' ? byMaterial(base) : null, counted = mats0 || base, n = (k) => counted.filter((x) => x.k === k).length;
      $('kp').innerHTML = T.kpis([['Di bawah SS', fmt(n('low'), 0), tab === 'ov' ? 'perlu tindakan' : 'material x plant', 'k-low', 'low'], ['Di bawah Min', fmt(n('min'), 0), 'saatnya pesan', 'k-min', 'min'], ['Normal', fmt(n('ok'), 0), 'Min sampai Max', 'k-ok', 'ok'], ['Di atas Max', fmt(n('max'), 0), 'stok berlebih', 'k-max', 'max']], 'Ringkasan posisi stok');
      T.bindKpis($('kp'), F, 'pos', draw);
      // satu OA dipilih: tampilkan sisa kontraknya dan pintu ke Simulasi RO
      const one = F.oa.size === 1 && S.me3n ? S.me3n.docs.get([...F.oa][0]) : null;
      $('oaBar').innerHTML = one ? `<div class="oa-bar"><span><b>OA ${esc(one.doc)}</b> ${esc(one.vendor || '')}</span><span>Sisa nilai <b>${esc(money(one.sisa, one.currency))}</b></span><span>Berakhir <b>${one.end ? esc(dstr(one.end)) : '-'}</b></span><button type="button" class="btn primary small" id="oaSim">Simulasi RO</button></div>` : '';
      if (one) $('oaSim').onclick = () => openSim(one.doc);
      const rows = base.filter((x) => T.has(F, 'pos', x.k)).sort((a, b) => RANK[a.k] - RANK[b.k] || ((b.r && b.r.toOrder) || 0) - ((a.r && a.r.toOrder) || 0));
      if (tab === 'tl') return drawTL(rows.filter((x) => x.r && x.r.rutin !== false && S.mrpPlants.has(x.p)));
      if (tab === 'ov') return drawOverview(mats0, H);
      T.table($('tb'), { rows, name: 'Material_Control_Detail', empty: 'Tidak ada material pada filter ini.', onRow: (x) => MP.detail(x.m, x.p), cols: [pickCol, { label: 'Plant', w: 0.7, get: (x) => x.p }].concat(COLS) });
    };
    const byMaterial = (base) => { const by = new Map(); base.forEach((x) => (by.get(x.m) || by.set(x.m, new Map()).get(x.m)).set(x.p, x));
      return [...by].map(([id, at]) => { const a = [...at.values()]; return { m: id, desc: a[0].desc, uom: a[0].uom, at, k: MP.worst(a.map((x) => x.k)), to: sumQ(a, (x) => x.r && x.r.toOrder) }; }); };
    // ----- Overview: satu baris per material, satu kolom stok per plant -----
    const drawOverview = (all, H) => {
      const bukan = (x) => [...x.at.values()].some((y) => y.r && y.r.rutin === false);
      const list = all.filter((x) => T.has(F, 'pos', x.k)).sort((a, b) => RANK[a.k] - RANK[b.k] || b.to - a.to), single = H.length === 1 ? H[0] : null;
      T.table($('tb'), { rows: list, name: 'Material_Control_Overview', empty: 'Tidak ada material pada filter ini.', onRow: (x) => MP.detail(x.m), cols: [pickCol, { label: 'Material', w: 3, get: (x) => x.desc, html: (x) => T.two(x.desc || x.m, x.m + ' · ' + (x.uom || ''), '', rinci(x.m)) }, oaCol((x) => x.m),
        ...H.map((p) => ({ label: p, type: 'num', w: 0.8, get: (x) => (x.at.has(p) ? x.at.get(p).stock : null), cls: (x) => (x.at.has(p) ? 'mx-' + (x.at.get(p).k || 'none') : ''), onCell: (x) => MP.detail(x.m, p, { tab: 'stok' }) })),
        { label: 'To Order', type: 'num', w: 0.8, get: (x) => x.to || null, cls: () => 'b', onCell: (x) => MP.detail(x.m, single, { tab: 'mrp' }) }, { label: 'Status', type: 'status', w: 1.2, get: (x) => posText(x.k, bukan(x)), html: (x) => posPill(x.k, bukan(x)), onCell: (x) => MP.detail(x.m, single, { tab: 'mrp' }) }] });
    };
    // ----- Timeline -----
    const drawTL = (rows) => {
      if (!rows.length) { $('tb').innerHTML = '<div class="hint">Tidak ada material yang dipantau MRP pada filter ini.</div>'; return; }
      const today = new Date(), open = MP.idx(), docEnd = (m) => { const a = MP.oaOf(m).map((d) => S.me3n.docs.get(d).end); return a.length && a.every((e) => e instanceof Date) ? new Date(Math.max(...a)) : null; };
      const list = rows.map((x) => Object.assign({ t: MP.timeline({ stock: x.stock, amu: x.r.amu || 0, ss: x.r.ss || 0, mn: x.r.min2 || 0, contractEnd: docEnd(x.m),
        pos: (open.po.get(x.m) || []).filter((l) => l.plant === x.p).map((l) => ({ date: D(l.delivery), qty: l.openQty })), resv: (open.rs.get(x.m) || []).filter((l) => l.plant === x.p).map((l) => ({ date: D(l.reqDate), qty: l.diff })) }, months, today) }, x))
        .sort((a, b) => a.t.first - b.t.first || a.t.firstLow - b.t.firstLow || a.m.localeCompare(b.m) || a.p.localeCompare(b.p));
      const detail = tlMode === 'detail', label = (d) => MON[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2);
      const cell = (c) => `<td class="r ${c.tone ? 'mx-' + c.tone : ''}">${fmt(c.end, 0)}${c.inn ? `<span class="ev po" title="PO/RO datang">+${fmt(c.inn)}</span>` : ''}${detail && (c.rsv || c.kontrakHabis) ? `<span class="evs">${c.rsv ? `<span class="ev" title="Reservasi dibutuhkan (tidak dikurangkan)">Resv ${fmt(c.rsv)}</span>` : ''}${c.kontrakHabis ? '<span class="ev end">Kontrak habis</span>' : ''}</span>` : ''}</td>`;
      const paint = () => {
        const total = Math.ceil(list.length / SIZE); page = Math.max(0, Math.min(page, total - 1));
        $('tb').innerHTML = `<div class="t-wrap tl-wrap"><table class="t tl" style="min-width:${300 + (months + 1) * (detail ? 92 : 70)}px"><colgroup><col style="width:280px">${'<col>'.repeat(months + 1)}</colgroup><thead><tr><th>Material</th><th class="r">Hari ini</th>${list[0].t.cells.map((c) => `<th class="r" title="${esc(dstr(c.to))}">${label(c.to)}</th>`).join('')}</tr></thead>
          <tbody>${list.slice(page * SIZE, (page + 1) * SIZE).map((x, i) => `<tr class="click" data-i="${page * SIZE + i}" tabindex="0"><td title="${esc(x.desc)}"><span class="two"><b>${esc(x.desc || x.m)}</b><small>${esc(x.p + ' · ' + x.m)}${x.t.late ? ' · PO terlambat ' + fmt(x.t.late) : ''}</small>${T.flag(x.m)}</span></td><td class="r b ${x.t.now ? 'mx-' + x.t.now : ''}">${fmt(x.stock, 0)}</td>${x.t.cells.map(cell).join('')}</tr>`).join('')}</tbody></table></div>
          <div class="t-foot"><span>${fmt(page * SIZE + 1, 0)}–${fmt(Math.min(list.length, (page + 1) * SIZE), 0)} dari ${fmt(list.length, 0)}</span>${T.pager(page, total)}<button type="button" class="btn ghost small" id="mcXls">Unduh Excel</button></div>
          <p class="muted small">Angka = perkiraan stok di akhir tiap periode bulanan dari hari ini: stok sebelumnya - AMU + PO/RO datang (+). PO/RO terlambat tidak dihitung. Urutan: yang paling cepat kurang di atas.${detail ? ' Resv = reservasi dibutuhkan, tidak dikurangkan dari stok. Kontrak habis = OA aktif terakhir material itu berakhir.' : ''}${S.me2n ? '' : ' File ME2N belum dimuat, jadi PO/RO datang dihitung nol.'}</p>`;
        $('tb').querySelectorAll('tr[data-i]').forEach((tr) => { const open1 = () => { const x = list[+tr.dataset.i]; MP.detail(x.m, x.p, { tab: 'proj' }); }; tr.onclick = open1; tr.onkeydown = (e) => e.key === 'Enter' && open1(); });
        T.bindPager($('tb'), (n) => { page = n; paint(); });
        $('mcXls').onclick = () => excel('Timeline_' + months + '_bulan', ['Plant', 'KIMAP', 'Material', 'AMU', 'SS', 'Min', 'Stok hari ini'].concat(...list[0].t.cells.map((c) => (detail ? [label(c.to) + ' stok', label(c.to) + ' PO datang', label(c.to) + ' reservasi', label(c.to) + ' kontrak habis'] : [label(c.to) + ' stok', label(c.to) + ' PO datang']))),
          list.map((x) => [x.p, x.m, x.desc, x.r.amu, x.r.ss, x.r.min2, x.stock].concat(...x.t.cells.map((c) => (detail ? [c.end, c.inn || 0, c.rsv || 0, c.kontrakHabis ? 'Ya' : ''] : [c.end, c.inn || 0])))));
      };
      paint();
    };
    const mats = [...mi.values()].map((o) => [o.material, o.desc]);
    T.filters($('fb'), { q: 'Cari nama atau kode material. Contoh: laker, flange 3', materials: mats, plants,
      selects: [{ key: 'oa', label: 'OA', options: oaDocs.map((d) => [d.doc, d.doc + ' ' + (d.vendor || '')]).concat([['~', 'Tanpa kontrak']]) }, { key: 'pos', label: 'Status', options: ['low', 'min', 'ok', 'max'].map((k) => [k, POS[k][0]]) }] }, F, draw);
    draw();
  };
})();
