// ============ Contract & Expediting: Kontrak (kartu), Pesanan (PO/RO dan Reservasi) ============
// Pola halaman standar (js/tbl.js): baris filter -> kartu ringkas -> daftar. Detail lengkap di pop-up; data mentah SAP di Sumber Data > Data.
// Memakai data mesin lama (S.me3n, S.me2n, S.mb25, S.mb51). Ambang: kontrak hampir habis <= 90 hari, sisa nilai < 20%.
(function () {
  const empty = (what, hint) => ($('view').innerHTML = needFile(what, hint));
  const t0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  window.KX = {};

  // ---------- Kontrak (ME3N) ----------
  // Status kontrak (warna: Hampir habis = merah, Sisa nilai < 20% = kuning, Aktif = hijau, Habis = abu-abu)
  const K_ST = { aktif: ['Aktif', 'ok'], soon: ['Hampir habis', 'low'], low: ['Sisa nilai < 20%', 'warn'], habis: ['Habis', 'mute'] };
  const kSt = (d) => (!d.aktif || d.sisa <= 0 ? 'habis' : d.sisaHari != null && d.sisaHari <= 90 ? 'soon' : d.pctSisa < 0.2 ? 'low' : 'aktif');
  Object.assign(KX, { K_ST, kSt });
  PAGES.kontrak = function () {
    if (!S.me3n) return empty('file kontrak ME3N', 'Taruh file ME3N di folder data, atau upload di Sumber Data.');
    const F = (S.fk = S.fk || { q: '', st: new Set(), pg: new Set() }), docs = [...S.me3n.docs.values()], txt = new Map();
    S.me3n.items.forEach((i) => txt.set(i.doc, (txt.get(i.doc) || '') + ' ' + i.material + ' ' + i.desc));
    $('view').innerHTML = '<div class="seg-bar"><span id="kView" class="right-seg"></span></div><div id="kp"></div><div id="fb"></div><div id="tb"></div>';
    const grid = (store.get('kontrakView') || 'grid') === 'grid';
    UI.seg($('kView'), [['grid', 'Grid'], ['list', 'List']], grid ? 'grid' : 'list', (v) => { store.set('kontrakView', v); PAGES.kontrak(); });
    let page = 0; const SIZE = 24; MP.zonaHook = () => PAGES.kontrak();
    const draw = () => {
      const base = docs.filter((d) => T.has(F, 'pg', d.pg || '') && T.match([d.doc, d.vendor, d.pic, d.kel, txt.get(d.doc)].join(' '), F.q)), n = (k) => base.filter((d) => kSt(d) === k).length;
      $('kp').innerHTML = T.kpis([['Aktif', fmt(n('aktif'), 0), 'masih berlaku', 'k-ok', 'aktif'], ['Hampir habis', fmt(n('soon'), 0), 'berakhir ≤ 90 hari', 'k-low', 'soon'], ['Sisa nilai < 20%', fmt(n('low'), 0), 'perlu amandemen', 'k-min', 'low'], ['Habis', fmt(n('habis'), 0), 'lewat masa / nilai habis', '', 'habis']], 'Ringkasan kontrak');
      T.bindKpis($('kp'), F, 'st', () => { page = 0; draw(); });
      const list = base.filter((d) => T.has(F, 'st', kSt(d))).sort((a, b) => (a.sisaHari ?? 1e9) - (b.sisaHari ?? 1e9));
      if (!list.length) { $('tb').innerHTML = '<div class="hint">Tidak ada kontrak pada filter ini.</div>'; return; }
      if (!grid) { T.table($('tb'), { rows: list, name: 'Kontrak', onRow: (d) => KX.contract(d.doc), cols: [{ label: 'Kontrak', w: 2.4, get: (d) => d.doc, html: (d) => T.two(d.doc, d.vendor || '') }, { label: 'Kelompok', w: 1, get: (d) => d.kel || '' }, { label: 'PIC', w: 0.9, get: (d) => d.pic || '' },
          { label: 'Nilai kontrak', type: 'num', w: 1.1, get: (d) => d.target, html: (d) => esc(money(d.target, d.currency)) }, { label: 'Sisa nilai', type: 'num', w: 1.1, get: (d) => d.sisa, html: (d) => esc(money(d.sisa, d.currency)) }, { label: 'Sisa %', type: 'num', w: 0.6, get: (d) => Math.round(d.pctSisa * 100), html: (d) => fmt(d.pctSisa * 100, 0) + '%', cls: (d) => (d.pctSisa < 0.2 ? 'neg' : '') },
          { label: 'Berakhir', type: 'date', w: 0.9, get: (d) => d.end }, { label: 'Sisa hari', type: 'num', w: 0.7, get: (d) => (d.aktif ? d.sisaHari : null), cls: (d) => (d.sisaHari != null && d.sisaHari <= 90 ? 'neg' : '') }, { label: 'Status', type: 'status', w: 1.1, get: (d) => K_ST[kSt(d)][0], html: (d) => T.pill(...K_ST[kSt(d)]) }] }); return; }
      const pages = Math.ceil(list.length / SIZE); page = Math.min(page, pages - 1);
      $('tb').innerHTML = `<div class="kcards">${list.slice(page * SIZE, (page + 1) * SIZE).map((d) => { const s = K_ST[kSt(d)], used = d.target > 0 ? Math.max(0, Math.min(100, (1 - d.pctSisa) * 100)) : 0;
        return `<button type="button" class="kcard" data-oa="${esc(d.doc)}"><div class="k1"><b>${esc(d.doc)}</b>${T.pill(s[0], s[1])}</div><div class="kv2" title="${esc(d.vendor)}">${esc(d.vendor || '-')}</div><div class="kg">${esc(d.kel || '')}${d.pic ? ' · ' + esc(d.pic) : ''}</div>
          <div class="bar" title="Terpakai ${fmt(used, 0)}%"><i style="width:${used.toFixed(1)}%"></i></div>
          <div class="k3"><span>Sisa <b>${esc(money(d.sisa, d.currency))}</b> (${fmt(d.pctSisa * 100, 0)}%)</span><span>${d.end ? esc(dstr(d.end)) : '-'}${d.sisaHari != null && d.aktif ? ' · <b>' + fmt(d.sisaHari, 0) + ' hari</b>' : ''}</span></div></button>`; }).join('')}</div>
        <div class="t-foot"><span>${fmt(page * SIZE + 1, 0)}–${fmt(Math.min(list.length, (page + 1) * SIZE), 0)} dari ${fmt(list.length, 0)}</span>${T.pager(page, pages)}</div>`;
      $('tb').querySelectorAll('.kcard').forEach((c) => (c.onclick = () => KX.contract(c.dataset.oa)));
      T.bindPager($('tb'), (n) => { page = n; draw(); });
    };
    T.filters($('fb'), { q: 'Cari nomor OA, vendor, atau nama barang. Contoh: laker, gasket', selects: [{ key: 'pg', label: 'Purch. Group', options: [...new Set(docs.map((d) => d.pg || ''))].filter(Boolean).sort().map((g) => [g, g + (window.Contract && Contract.PIC && Contract.PIC[g] ? ' ' + Contract.PIC[g] : '')]) }, { key: 'st', label: 'Status', def: ['aktif', 'soon', 'low'], options: [['aktif', 'Aktif'], ['soon', 'Hampir habis'], ['low', 'Sisa nilai < 20%'], ['habis', 'Habis']] }] }, F, () => { page = 0; draw(); });
    draw();
  };
  KX.contract = function (doc, tab, plant) {
    const d = S.me3n && S.me3n.docs.get(doc); if (!d) return;
    const its = S.me3n.items.filter((i) => i.doc === doc), oaPrev = (S.kimap && S.kimap.oaOld.get(doc)) || [], oaNext = S.kimap && S.kimap.oaNew.get(doc), calls = S.me2n ? S.me2n.lines.filter((l) => (l.oa === doc || oaPrev.includes(l.oa)) && !l.deleted).sort((a, b) => (b.docDate || 0) - (a.docDate || 0)) : null, s = K_ST[kSt(d)];
    const body = UI.drawer(`<div class="mhead"><h2>${esc(d.vendor || 'OA ' + doc)}</h2><div class="meta"><span class="mono">OA ${esc(doc)}</span>${oaPrev.length ? `<span class="uom-flag">menggantikan OA ${esc(oaPrev.join(', '))}</span>` : ''}${oaNext ? `<span class="uom-flag">diganti OA ${esc(oaNext)}</span>` : ''}${d.pic ? `<span>${esc(d.pic)}</span>` : ''}${T.pill(s[0], s[1])}</div></div>
      ${T.kpis([['Nilai kontrak', esc(money(d.target, d.currency)), dstr(d.start) + ' s.d. ' + dstr(d.end)], ['Terpakai', esc(money(d.released, d.currency)), fmt((1 - d.pctSisa) * 100, 0) + '%'], ['Sisa nilai', esc(money(d.sisa, d.currency)), fmt(d.pctSisa * 100, 0) + '%', d.pctSisa < 0.2 ? 'k-min' : ''], ['Sisa hari', d.sisaHari != null ? fmt(d.sisaHari, 0) : '–', 'sampai berakhir', d.sisaHari != null && d.sisaHari <= 90 ? 'k-low' : '']])}
      <div class="seg-bar"><span id="kdSeg"></span></div><div id="kdBody"></div>`, { wide: true, label: 'Kontrak ' + doc });
    // ---------- Simulasi Call RO: isi qty RO per material x plant, lihat sisa nilai kontrak dan stok sesudahnya ----------
    // Awal = To Order dari MRP. Qty bisa diubah. Hanya hitungan; tidak membuat RO di SAP. Disimpan di browser per OA.
    const sim = (box, plant0) => {
      const all = store.get('simRO2') || {}, SIM = all[doc] || (all[doc] = { q: {}, plant: '', need: true }); if (plant0) SIM.plant = plant0;
      const mi = matIndex().map, cur = d.currency, rows = [];
      its.forEach((it) => { const o = mi.get(it.material); if (!o) return; o.mrp.forEach((r, p) => { if (S.mrpPlants.has(p) && G.zonaOk(p)) rows.push({ k: it.item + '|' + p, it, p, r, stock: o.stock.get(p) || 0 }); }); });
      rows.sort((a, b) => (b.r.toOrder || 0) - (a.r.toOrder || 0) || a.it.material.localeCompare(b.it.material) || a.p.localeCompare(b.p));
      const plants = [...new Set(rows.map((x) => x.p))].sort(), qty = (x) => (SIM.q[x.k] != null ? SIM.q[x.k] : x.r.toOrder > 0 ? x.r.toOrder : 0);
      const after = (x) => x.stock + (x.r.ospo || 0) + qty(x), val = (x) => qty(x) * (x.it.price || 0);
      const paint = () => {
        const tot = rows.reduce((a, x) => a + val(x), 0), left = d.sisa - tot, warn = [];
        if (tot > d.sisa) warn.push(`Nilai simulasi ${money(tot, cur)} melebihi sisa nilai kontrak ${money(d.sisa, cur)}.`);
        const perItem = new Map(); rows.forEach((x) => perItem.set(x.it, (perItem.get(x.it) || 0) + qty(x)));
        perItem.forEach((q, it) => { if (it.targetQty && q > it.openQty) warn.push(`${it.material}: qty simulasi ${fmt(q)} melebihi sisa qty kontrak ${fmt(it.openQty)}.`); });
        if (d.sisaHari != null && d.sisaHari < 60) warn.push(`Kontrak berakhir ${fmt(d.sisaHari, 0)} hari lagi. Pastikan jadwal kirim masih di dalam masa kontrak.`);
        const per = plants.map((p) => [p, rows.filter((x) => x.p === p).reduce((a, x) => a + val(x), 0)]).filter((x) => x[1] > 0);
        box.querySelector('#sKp').innerHTML = T.kpis([['Sisa nilai kontrak', esc(money(d.sisa, cur)), fmt(d.pctSisa * 100, 0) + '% dari nilai kontrak'], ['Nilai RO simulasi', esc(money(tot, cur)), per.length ? per.map((x) => x[0] + ' ' + money(x[1], cur)).join(' · ') : 'belum ada qty'], ['Sisa sesudah simulasi', esc(money(left, cur)), d.target ? fmt((left / d.target) * 100, 0) + '% dari nilai kontrak' : '', left < 0 ? 'k-low' : 'k-ok']]);
        box.querySelector('#sWarn').innerHTML = warn.map((w) => `<div class="sim-warn">${esc(w)}</div>`).join('');
      };
      // Sheet 1 = baris yang tampil; sheet 2 = ringkasan kontrak (nilai simulasi selalu semua plant)
      const xls = (list) => {
        const rowsX = [['OA', 'Vendor', 'Item', 'Material', 'Deskripsi', 'UoM', 'Plant', 'Stok', 'Min', 'Max', 'To Order', 'OS PO/RO', 'Harga satuan', 'Mata uang', 'Qty RO', 'Nilai RO', 'Stok sesudah', 'Status sesudah', 'Kode SAP']]
          .concat(list.map((x) => [doc, d.vendor || '', x.it.item, x.it.material, x.it.desc, x.it.uom, x.p, x.stock, x.r.min2, x.r.max2, x.r.toOrder || 0, x.r.ospo || 0, x.it.price || 0, cur, qty(x), val(x), after(x), MP.POS[MP.pos(after(x), x.r) || ''][0], x.it.kodeLama || x.it.material]));
        const tot = rows.reduce((a, x) => a + val(x), 0);
        const info = [['OA', doc], ['Vendor', d.vendor || ''], ['Mata uang', cur], ['Nilai kontrak', d.target], ['Sisa nilai kontrak', d.sisa], ['Nilai RO simulasi (semua plant)', tot], ['Nilai RO baris yang diexport', list.reduce((a, x) => a + val(x), 0)], ['Sisa sesudah simulasi', d.sisa - tot], ['Sisa hari', d.sisaHari], []]
          .concat([['Plant', 'Nilai RO simulasi']], plants.map((p) => [p, rows.filter((x) => x.p === p).reduce((a, x) => a + val(x), 0)]), [[]],
            [['Plant tampil', SIM.plant || 'Semua plant'], ['Hanya yang perlu order atau sudah diisi', SIM.need ? 'Ya' : 'Tidak'], ['Tanggal export', new Date().toLocaleString('id-ID')], ['Sumber', 'ME3N (kontrak, harga), MRP (Min/Max, To Order, OS PO/RO), stok MB52/MRP'], ['Asumsi', 'Stok sesudah = stok + OS PO/RO + Qty RO. Hitungan saja, bukan RO di SAP.']],
            [...box.querySelectorAll('.sim-warn')].map((w) => ['Peringatan', w.textContent]));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsX), 'Simulasi RO'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Ringkasan');
        XLSX.writeFile(wb, 'Simulasi_RO_' + doc + '.xlsx');
      };
      const rowCls = (x) => 'mx-' + (MP.pos(after(x), x.r) || 'none');
      const draw = () => {
        const shown = rows.filter((x) => (!SIM.plant || x.p === SIM.plant) && (!SIM.need || x.r.toOrder > 0 || qty(x) > 0));
        box.innerHTML = `<div class="seg-bar"><span id="sSeg"></span><label class="chk"><input type="checkbox" id="sNeed"${SIM.need ? ' checked' : ''}> Hanya yang perlu order atau sudah diisi</label><button class="btn ghost small" id="sMrp" type="button">Isi sesuai MRP</button><button class="btn ghost small" id="sClr" type="button">Kosongkan</button><button class="btn ghost small" id="sXls" type="button">Unduh Excel</button></div>
          <div id="sKp"></div><div id="sWarn"></div>
          <div class="t-wrap simt"><table class="t"><colgroup>${[2.8, 0.7, 0.8, 1, 0.8, 0.8, 1.1, 1, 1.2, 0.9].map((w) => `<col style="width:${w * 7.8}%">`).join('')}</colgroup>
          <thead><tr><th>Material</th><th>Plant</th><th class="r">Stok</th><th class="r">Min – Max</th><th class="r">To Order</th><th class="r">OS PO/RO</th><th class="r">Harga satuan</th><th class="r">Qty RO</th><th class="r">Nilai RO</th><th class="r">Stok sesudah</th></tr></thead>
          <tbody>${shown.length ? shown.map((x, n) => `<tr data-n="${n}"><td>${T.two(x.it.desc || x.it.material, x.it.material + ' · ' + (x.it.uom || '') + (x.it.kodeLama ? ' · SAP ' + x.it.kodeLama : ''), x.p)}</td><td>${esc(x.p)}</td><td class="r mx-${MP.pos(x.stock, x.r) || 'none'}">${fmt(x.stock)}</td><td class="r ref">${fmt(x.r.min2)} – ${fmt(x.r.max2)}</td><td class="r b">${x.r.toOrder > 0 ? fmt(x.r.toOrder) : ''}</td><td class="r">${x.r.ospo ? fmt(x.r.ospo) : ''}</td><td class="r">${x.it.price ? esc(money(x.it.price, cur)) : ''}</td>
            <td class="r"><input class="sq" type="number" min="0" step="any" value="${qty(x) || ''}" placeholder="0" aria-label="Qty RO ${esc(x.it.material)} ${esc(x.p)}"></td><td class="r" data-v>${val(x) ? esc(money(val(x), cur)) : ''}</td><td class="r ${rowCls(x)}" data-a>${fmt(after(x))}</td></tr>`).join('') : '<tr><td class="empty" colspan="10">Tidak ada material kontrak ini yang dipantau MRP di plant terpilih.</td></tr>'}</tbody></table></div>
          <p class="muted small pad">Stok sesudah = stok + OS PO/RO + Qty RO. Qty awal = To Order dari MRP; ubah sesuai rencana. Ini hitungan saja, tidak membuat RO di SAP.</p>`;
        UI.seg(box.querySelector('#sSeg'), [['', 'Semua plant']].concat(plants.map((p) => [p, p])), SIM.plant, (v) => { SIM.plant = v; store.set('simRO2', all); draw(); });
        box.querySelector('#sNeed').onchange = (e) => { SIM.need = e.target.checked; store.set('simRO2', all); draw(); };
        box.querySelector('#sMrp').onclick = () => { SIM.q = {}; store.set('simRO2', all); draw(); };
        box.querySelector('#sClr').onclick = () => { rows.forEach((x) => (SIM.q[x.k] = 0)); store.set('simRO2', all); draw(); };
        box.querySelector('#sXls').onclick = () => xls(shown);
        box.querySelectorAll('input.sq').forEach((inp) => (inp.oninput = () => {
          const tr = inp.closest('tr'), x = shown[+tr.dataset.n]; SIM.q[x.k] = Math.max(0, parseFloat(inp.value) || 0); store.set('simRO2', all);
          tr.querySelector('[data-v]').textContent = val(x) ? money(val(x), cur) : ''; const a = tr.querySelector('[data-a]'); a.textContent = fmt(after(x)); a.className = 'r ' + rowCls(x); paint();
        }));
        paint();
      };
      draw();
    };
    const show = (k, plant) => {
      UI.seg(body.querySelector('#kdSeg'), [['item', `Item (${fmt(its.length, 0)})`], ['his', `PO/RO dari kontrak (${calls ? fmt(calls.length, 0) : '–'})`], ['sim', 'Simulasi RO']], k, (v) => show(v));
      const box = body.querySelector('#kdBody');
      if (k === 'sim') sim(box, plant);
      else if (k === 'item') {
        const set = Object.assign({ oa: {}, mat: {} }, store.get('ltSet'));
        const used = (m) => { const o = matIndex().map.get(m), r = o && [...o.mrp.values()][0]; return r && r.lt != null ? fmt(r.lt) + ' · ' + r.ltSrc : ''; };
        const inp = (key, val, label) => `<input class="sq" type="number" min="0" step="any" data-lt="${esc(key)}" value="${val ?? ''}" placeholder="–" aria-label="${esc(label)}">`;
        box.innerHTML = `<div class="seg-bar"><label class="chk">LT kontrak ini (bulan) ${inp('', set.oa[doc], 'LT kontrak (bulan)')}</label><span class="muted small">Dipakai MRP: isian material, lalu isian kontrak, lalu file MRP. Tersimpan di browser ini.</span></div><div></div>`;
        const tb = box.lastElementChild;
        T.table(tb, { rows: its, pageSize: 10, name: 'OA_' + doc + '_Item', onRow: (i) => i.material && MP.detail(i.material), cols: [{ label: 'Item', w: 0.6, get: (i) => i.item }, { label: 'Material', w: 3, get: (i) => i.desc, html: (i) => T.two(i.desc, i.material + ' · ' + (i.uom || '')) }, ...T.sap(its),
        { label: 'LT isian (bln)', type: 'num', w: 1, get: (i) => set.mat[i.material], html: (i) => (i.material ? inp(i.material, set.mat[i.material], 'LT ' + i.material) : ''), onCell: () => {} }, { label: 'LT dipakai', w: 1.2, get: (i) => used(i.material), html: (i) => `<span data-ltu="${esc(i.material)}">${esc(used(i.material))}</span>` },
        { label: 'Harga', type: 'num', w: 1.1, get: (i) => i.price, html: (i) => esc(money(i.price, d.currency)) }, { label: 'Target qty', type: 'num', w: 0.9, get: (i) => i.targetQty }, { label: 'Terpakai', type: 'num', w: 0.9, get: (i) => i.releasedQty }, { label: 'Sisa qty', type: 'num', w: 0.9, get: (i) => i.openQty }] });
        box.onchange = (e) => { const el = e.target.closest('input[data-lt]'); if (!el) return;
          const v = parseFloat(el.value), to = el.dataset.lt ? set.mat : set.oa, key = el.dataset.lt || doc;
          if (v >= 0) to[key] = v; else delete to[key];
          window.ltSimpan(set); tb.querySelectorAll('[data-ltu]').forEach((s) => (s.textContent = used(s.dataset.ltu))); };
      }
      else if (!calls) box.innerHTML = '<div class="hint">Butuh file ME2N untuk melihat PO/RO dari kontrak ini.</div>';
      else T.table(box, { rows: calls, pageSize: 10, name: 'OA_' + doc + '_PO_RO', onRow: (l) => l.material && MP.detail(l.material, l.plant), cols: [{ label: 'Tgl dokumen', type: 'date', w: 0.9, get: (l) => l.docDate }, { label: 'Dokumen', w: 1.1, get: (l) => l.doc + '/' + l.item },
        { label: 'Plant', w: 0.6, get: (l) => l.plant }, { label: 'Material', w: 2.6, get: (l) => l.desc, html: (l) => T.two(l.desc, l.material, l.plant) }, ...T.sap(calls), { label: 'Nilai', type: 'num', w: 1.1, get: (l) => l.value, html: (l) => esc(money(l.value, l.currency)) }, { label: 'Sisa kirim', type: 'num', w: 0.8, get: (l) => l.openQty },
        { label: 'Status', type: 'status', w: 1, get: (l) => PO_ST[poSt(l)][0], html: (l) => T.pill(...PO_ST[poSt(l)]) }] });
    };
    show(tab || 'item', plant);
  };

  // ---------- Pesanan: PO/RO (ME2N) dan Reservasi (MB25) ----------
  const PO_ST = { late: ['Terlambat', 'low'], open: ['Berjalan', 'info'], done: ['Selesai', 'ok'], del: ['Dihapus', 'mute'] };
  const poSt = (l) => (l.deleted ? 'del' : l.openQty > 0 ? (l.lateDays > 0 ? 'late' : 'open') : 'done');
  const RV_ST = { late: ['Lewat tgl butuh', 'low'], open: ['Terbuka', 'info'], done: ['Selesai', 'ok'], del: ['Dihapus', 'mute'] };
  const rvSt = (l) => (l.deleted ? 'del' : resvOpen(l) ? (l.reqDate && l.reqDate < t0() ? 'late' : 'open') : 'done');
  Object.assign(KX, { PO_ST, poSt, RV_ST, rvSt });
  // ---------- Grid PO/RO: satu kartu per dokumen. Semua dihitung dari baris ME2N; baris terhapus tidak ikut total ----------
  // Diterima = (nilai PO - nilai sisa kirim) / nilai PO; kalau nilai 0, pakai qty. Jatuh tempo = tanggal kirim terdekat yang masih ada sisanya.
  const poDocs = (lines) => {
    const m = new Map(); lines.forEach((l) => (m.get(l.doc) || m.set(l.doc, []).get(l.doc)).push(l));
    return [...m].map(([doc, all]) => {
      const live = all.filter((l) => !l.deleted), add = (f) => live.reduce((a, l) => a + (f(l) || 0), 0), st = live.map(poSt);
      const value = add((l) => l.value), qty = add((l) => l.qty), got = value > 0 ? (value - add((l) => l.openValue)) / value : qty > 0 ? (qty - add((l) => l.openQty)) / qty : 0;
      const pct = Math.max(0, Math.min(1, got)), dues = live.filter((l) => l.openQty > 0 && l.delivery).map((l) => +l.delivery);
      const k = !live.length ? 'del' : st.includes('late') ? 'late' : st.includes('open') ? 'open' : 'done', f = live[0] || all[0];
      return { doc, lines: live.length ? live : all, k, value, pct, due: dues.length ? new Date(Math.min(...dues)) : null, late: Math.max(0, ...live.map((l) => l.lateDays || 0)),
        step: k === 'done' ? 2 : pct > 0 ? 1 : 0, vendor: f.vendor, type: f.type, currency: f.currency, docDate: f.docDate, oa: f.oa, plants: [...new Set(all.map((l) => l.plant))].sort() };
    });
  };
  KX.poDocs = poDocs;
  const STEPS = ['Dibuat', 'Diterima sebagian', 'Diterima penuh'];
  const stepper = (d) => (d.k === 'del' ? '' : `<ol class="steps ${d.k === 'late' ? 'late' : ''}">${STEPS.map((t, i) => `<li class="${i <= d.step ? 'on' : ''}"${i === d.step ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`);
  const dueText = (d) => { if (!d.due) return d.k === 'done' ? 'Sudah diterima' : '-'; const n = Math.round((d.due - t0()) / 864e5); return n < 0 ? `<b class="neg">Terlambat ${fmt(-n, 0)} hari</b>` : n === 0 ? '<b>Hari ini</b>' : `<b>${fmt(n, 0)} hari lagi</b>`; };
  const poCard = (d) => { const s = PO_ST[d.k], pct = Math.round(d.pct * 100);
    return `<button type="button" class="kcard pocard" data-po="${esc(d.doc)}"><span class="k1"><span><b>${esc(d.doc)}</b> <small>${esc(d.type || '')}${d.docDate ? ' · ' + esc(dstr(d.docDate)) : ''}</small></span>${T.pill(s[0], s[1])}</span>
      <span class="po-v" title="${esc(d.vendor)}">${esc(d.vendor || '-')}</span>${stepper(d)}
      <span class="po-items">${d.lines.slice(0, 2).map((l) => `<span><b>${fmt(l.qty)} ${esc(l.uom || '')}</b> ${esc(l.desc || l.material)}</span>`).join('')}${d.lines.length > 2 ? `<span class="muted">+${fmt(d.lines.length - 2, 0)} item lain</span>` : ''}</span>
      <span class="po-meta"><span>Diterima <b>${pct}%</b><span class="bar"><i style="width:${pct}%"></i></span></span><span>${d.due ? 'Jatuh tempo ' + esc(dstr(d.due)) : 'Jatuh tempo'}<br>${dueText(d)}</span></span>
      <span class="k3"><span>${fmt(d.lines.length, 0)} item · ${esc(d.plants.join(', '))}${d.oa ? ' · OA ' + esc(d.oa) : ''}</span><b>${esc(money(d.value, d.currency))}</b></span></button>`; };
  KX.po = function (d) {
    const s = PO_ST[d.k];
    const body = UI.drawer(`<div class="mhead"><h2>${esc(d.vendor || d.doc)}</h2><div class="meta"><span class="mono">${esc(d.type || 'PO')} ${esc(d.doc)}</span>${d.docDate ? `<span>${esc(dstr(d.docDate))}</span>` : ''}${d.oa ? `<span>OA ${esc(d.oa)}</span>` : ''}${T.pill(s[0], s[1])}</div></div>
      ${stepper(d)}${T.kpis([['Nilai', esc(money(d.value, d.currency)), fmt(d.lines.length, 0) + ' item'], ['Diterima', Math.round(d.pct * 100) + '%', 'dari nilai'], ['Jatuh tempo', d.due ? esc(dstr(d.due)) : '–', d.late ? 'terlambat ' + fmt(d.late, 0) + ' hari' : '', d.late ? 'k-low' : '']])}
      <div id="pod"></div>`, { wide: true, label: 'PO ' + d.doc });
    T.table(body.querySelector('#pod'), { rows: d.lines, pageSize: 15, name: 'PO_' + d.doc, onRow: (l) => l.material && MP.detail(l.material, l.plant, { tab: 'po' }), cols: [{ label: 'Item', w: 0.5, get: (l) => l.item }, { label: 'Material', w: 3, get: (l) => l.desc, html: (l) => T.two(l.desc || l.material, l.material + ' · ' + (l.uom || ''), l.plant) }, ...T.sap(d.lines),
      { label: 'Plant', w: 0.6, get: (l) => l.plant }, { label: 'Jatuh tempo', type: 'date', w: 1, get: (l) => l.delivery }, { label: 'Qty', type: 'num', w: 0.7, get: (l) => l.qty }, { label: 'Sisa', type: 'num', w: 0.7, get: (l) => l.openQty }, { label: 'Nilai', type: 'num', w: 1.1, get: (l) => l.value, html: (l) => esc(money(l.value, l.currency)) },
      { label: 'Status', type: 'status', w: 1, get: (l) => PO_ST[poSt(l)][0], html: (l) => T.pill(...PO_ST[poSt(l)]) }] });
  };

  PAGES.po = function () {
    const tab = S.psTab === 'resv' ? 'resv' : 'po'; MP.zonaHook = () => PAGES.po();
    $('view').innerHTML = '<div class="seg-bar"><span id="psTab"></span><span id="psView" class="right-seg"></span></div><div id="kp"></div><div id="fb"></div><div id="tb"></div>';
    UI.seg($('psTab'), [['po', 'PO / RO'], ['resv', 'Reservasi']], tab, (v) => { S.psTab = v; PAGES.po(); });
    const isPO = tab === 'po', src = isPO ? S.me2n && S.me2n.lines : S.mb25 && S.mb25.lines;
    if (!src) { $('tb').innerHTML = needFile(isPO ? 'file ME2N' : 'file MB25', isPO ? 'PO dan RO dibaca dari ME2N.' : 'Reservasi dibaca dari MB25.'); return; }
    const F = isPO ? (S.fp = S.fp || { q: '', plant: new Set(), from: '', to: '', st: new Set() }) : (S.fr = S.fr || { q: '', plant: new Set(), from: '', to: '', st: new Set() });
    const grid = isPO && (store.get('poView') || 'grid') === 'grid'; const SIZE = 20; let page = 0;
    if (isPO && src) UI.seg($('psView'), [['grid', 'Grid'], ['list', 'List']], grid ? 'grid' : 'list', (v) => { store.set('poView', v); PAGES.po(); });
    const ST = isPO ? PO_ST : RV_ST, stOf = isPO ? poSt : rvSt, dOf = isPO ? (l) => l.delivery : (l) => l.reqDate;
    const draw = () => {
      page = 0;
      let base = src.filter((l) => G.zonaOk(l.plant) && T.has(F, 'plant', l.plant) && T.matOk(F, l.material, l.desc) && T.inRange(dOf(l), F) && T.match(isPO ? [l.doc, l.vendor, l.material, l.desc, l.pr, l.oa].join(' ') : [l.resv, l.material, l.desc, l.recipient, l.costCenter, l.wbs].join(' '), F.q));
      // Grid: dokumen tampil kalau ada baris yang cocok filter; isi kartunya seluruh baris dokumen itu (di WK terpilih)
      if (grid) { const hit = new Set(base.map((l) => l.doc)); base = poDocs(src.filter((l) => hit.has(l.doc) && G.zonaOk(l.plant))); }
      const soon = new Date(+t0() + 30 * 864e5), kOf = grid ? (d) => d.k : stOf, dueOf = grid ? (d) => d.due : (l) => l.delivery, dueSoon = (l) => kOf(l) === 'open' && dueOf(l) && dueOf(l) <= soon, n = (k) => base.filter((l) => kOf(l) === k).length;
      $('kp').innerHTML = T.kpis(isPO
        ? [['Berjalan', fmt(n('open'), 0), 'belum diterima penuh', '', 'open'], ['Terlambat', fmt(n('late'), 0), 'lewat jatuh tempo', 'k-low', 'late'], ['Jatuh tempo ≤ 30 hari', fmt(base.filter(dueSoon).length, 0), 'segera dipantau', 'k-min', 'due'], ['Selesai', fmt(n('done'), 0), 'sudah diterima', 'k-ok', 'done']]
        : [['Terbuka', fmt(n('open'), 0), 'belum diambil', '', 'open'], ['Lewat tgl butuh', fmt(n('late'), 0), 'belum diambil', 'k-low', 'late'], ['Selesai', fmt(n('done'), 0), 'sudah diambil / ditutup', 'k-ok', 'done'], ['Dihapus', fmt(n('del'), 0), 'tidak dihitung', '', 'del']], isPO ? 'Ringkasan PO/RO' : 'Ringkasan reservasi');
      T.bindKpis($('kp'), F, 'st', draw);
      const picked = base.filter((l) => !F.st.size || [...F.st].some((k) => (k === 'due' ? dueSoon(l) : kOf(l) === k)));
      if (grid) {
        // urutan: terlambat, berjalan (jatuh tempo terdekat dulu), lalu selesai (terbaru dulu)
        const R = { late: 0, open: 1, done: 2, del: 3 }, list = picked.sort((a, b) => R[a.k] - R[b.k] || (a.due || 9e15) - (b.due || 9e15) || (b.docDate || 0) - (a.docDate || 0));
        const paint = () => {
          const pages = Math.ceil(list.length / SIZE); page = Math.max(0, Math.min(page, pages - 1));
          $('tb').innerHTML = list.length ? `<div class="kcards pogrid">${list.slice(page * SIZE, (page + 1) * SIZE).map(poCard).join('')}</div><div class="t-foot"><span>${fmt(page * SIZE + 1, 0)}–${fmt(Math.min(list.length, (page + 1) * SIZE), 0)} dari ${fmt(list.length, 0)}</span>${T.pager(page, pages)}</div>` : '<div class="hint">Tidak ada PO/RO pada filter ini.</div>';
          $('tb').querySelectorAll('.pocard').forEach((c) => (c.onclick = () => KX.po(list.find((d) => d.doc === c.dataset.po))));
          T.bindPager($('tb'), (n) => { page = n; paint(); });
        };
        paint(); return;
      }
      const rows = picked.sort((a, b) => (dOf(a) || 0) - (dOf(b) || 0));
      const stCol = { label: 'Status', type: 'status', w: 1.1, get: (l) => ST[stOf(l)][0], html: (l) => T.pill(...ST[stOf(l)]) }, mat = { label: 'Material', w: 2.8, get: (l) => l.desc, html: (l) => T.two(l.desc || l.material, l.material, l.plant) };
      T.table($('tb'), isPO
        ? { rows, name: 'PO_RO', empty: 'Tidak ada PO/RO pada filter ini.', onRow: (l) => l.material && MP.detail(l.material, l.plant, { tab: 'po' }), cols: [{ label: 'Dokumen', w: 1.2, get: (l) => l.doc + '/' + l.item, html: (l) => T.two(l.doc + '/' + l.item, l.type) }, mat, ...T.sap(rows),
          { label: 'Vendor', w: 2, get: (l) => l.vendor }, { label: 'Plant', w: 0.6, get: (l) => l.plant }, { label: 'Jatuh tempo', type: 'date', w: 0.9, get: (l) => l.delivery }, { label: 'Sisa', type: 'num', w: 0.7, get: (l) => l.openQty }, stCol] }
        : { rows, name: 'Reservasi', empty: 'Tidak ada reservasi pada filter ini.', onRow: (l) => KX.resv(l), cols: [{ label: 'Reservasi', w: 1.1, get: (l) => l.resv + '/' + l.item }, mat, ...T.sap(rows), { label: 'Plant', w: 0.6, get: (l) => l.plant },
          { label: 'Tgl butuh', type: 'date', w: 0.9, get: (l) => l.reqDate }, { label: 'Sisa', type: 'num', w: 0.7, get: (l) => (resvOpen(l) ? l.diff : 0) }, { label: 'Penerima', w: 1.8, get: (l) => l.recipient || l.costCenter || l.wbs || '' }, stCol] });
    };
    T.filters($('fb'), { q: isPO ? 'Cari nomor PO/RO, vendor, atau nama barang. Contoh: 4500012345, bearing' : 'Cari nomor reservasi, penerima, atau nama barang', materials: src.map((l) => [l.material, l.desc]), plants: [...new Set(src.map((l) => l.plant))].filter((p) => G.zonaOk(p)).sort(), dates: true,
      selects: [{ key: 'st', label: 'Status', def: ['open', 'late'], options: Object.entries(ST).map(([k, v]) => [k, v[0]]).concat(isPO ? [['due', 'Jatuh tempo ≤ 30 hari']] : []) }] }, F, draw);
    draw();
  };
  KX.resv = function (l) {
    const s = RV_ST[rvSt(l)], mv = S.mb51 ? S.mb51.moves.filter((m) => m.resv === l.resv && m.material === l.material).sort((a, b) => (b.date || 0) - (a.date || 0)) : null;
    const body = UI.drawer(`<div class="mhead"><h2>${esc(l.desc || l.material)}</h2><div class="meta"><span class="mono">Reservasi ${esc(l.resv)}/${esc(l.item)}</span><span>${esc(plantLabel(l.plant))}</span>${T.pill(s[0], s[1])}</div></div>
      ${T.kpis([['Diminta', fmt(l.reqQty) + ' <small>' + esc(l.uom || '') + '</small>', 'tgl butuh ' + dstr(l.reqDate)], ['Sudah diambil', fmt(l.removed), 'MB25'], ['Sisa', fmt(resvOpen(l) ? l.diff : 0), '', resvOpen(l) ? 'k-min' : ''], ['Penerima', esc(l.recipient || l.costCenter || '-'), l.wbs || '']])}
      <div class="blk-h"><h3>Pengambilan di MB51</h3></div><div id="rvd"></div>`, { wide: true, label: 'Reservasi' });
    const box = body.querySelector('#rvd');
    if (!mv) { box.innerHTML = '<div class="hint">MB51 belum dimuat.</div>'; return; }
    T.table(box, { rows: mv, pageSize: 10, empty: 'Belum ada gerakan MB51 untuk reservasi ini.', cols: [{ label: 'Tanggal', type: 'date', w: 0.9, get: (m) => m.date }, { label: 'Plant', w: 0.6, get: (m) => m.plant }, { label: 'Mvt', w: 1.6, get: (m) => m.mt + ' ' + (m.mtText || '') },
      { label: 'Qty', type: 'num', w: 0.8, get: (m) => m.qty }, { label: 'Dokumen', w: 1, get: (m) => m.matDoc }, { label: 'Keterangan', w: 2, get: (m) => m.header }] });
  };
})();
