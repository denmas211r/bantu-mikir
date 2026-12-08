// ============ Mesin MRP — rumus sama dengan file "MRP PEP Zona 1" (sheet MRP & Rules) ============
// Input per Material+Plant: histori pemakaian bulanan, Lead Time, Has Contract, Stock, OS PO/RO, MB25.
// Rumus (lihat sheet Rules):
//   AMU      = rata-rata pemakaian bulanan 3 tahun terakhir (36 bulan), dijumlah untuk baris Material+Plant yang sama
//   Freq.3Y  = jumlah bulan ada pemakaian dalam 36 bulan / 3
//   Aging    = FS (>=1) · MD (>=0.5) · SP (>=0.2) · DS (lainnya)
//   SS       = FS ? ROUNDUP(AMU×3) : 0
//   Min      = AMU×LT + SS + (Has Contract = Yes ? 0 : AMU×5)
//   Max      = LT<5 ? AMU×6 + SS : AMU×12 + SS
//   Min2     = FS/MD ? ROUNDUP(Min) : kosong            (Min final)
//   Max2     = FS/MD ? ROUNDUP(Max) + (Yes ? 0 : AMU×5) : kosong   (Max final)
//   To Order = SP/DS ? max(0, MB25 − Stock − OSPO)
//              : (Stock − MB25) <= Min2 ? max(0, Max2 − OSPO − (Stock − MB25)) : 0   → ROUNDUP
(function (root) {
  const EPS = 1e-9;
  const roundup = (x) => (x > 0 ? Math.ceil(x - EPS) : x < 0 ? Math.floor(x + EPS) : 0); // ROUNDUP Excel (menjauhi nol)
  const isMonth = (h) => /^\d\d-\d\d$/.test(String(h == null ? '' : h).trim());

  function agingOf(freq3) { return freq3 >= 1 ? 'FS' : freq3 >= 0.5 ? 'MD' : freq3 >= 0.2 ? 'SP' : 'DS'; }

  // Hitung satu baris. r = {usage:[36 angka, bulan terlama→terbaru], lt, hasContract:'Yes'|'No'|'', stock, ospo, mb25}
  function calc(r, opt = {}) {
    const u = r.usage36 || [];
    const avg3 = u.reduce((a, b) => a + (b || 0), 0) / 36;
    const freq3 = u.filter((v) => v).length / 3;
    const aging = r.agingOverride || agingOf(r.freq3 != null ? r.freq3 : freq3);
    let amuHist = Math.abs(r.amuSum != null ? r.amuSum : avg3);
    const amu = amuHist, useAging = aging;
    const lt = r.lt;
    const out = { amu, amuHist, avg3, freq3, aging, agingUsed: useAging, lt, ss: 0, min: null, max: null, min2: null, max2: null, toOrder: 0, note: '' };
    if (lt == null || lt === '' || !isFinite(lt)) { out.note = 'LT tidak ada'; return out; }
    const yes = r.hasContract === 'Yes';
    out.ss = useAging === 'FS' ? roundup(amu * 3) : 0;
    out.min = amu * lt + out.ss + (yes ? 0 : amu * 5);
    out.max = (lt < 5 ? amu * 6 : amu * 12) + out.ss;
    if (useAging === 'FS' || useAging === 'MD') { out.min2 = roundup(out.min); out.max2 = roundup(out.max) + (yes ? 0 : amu * 5); }
    const stock = r.stock || 0, ospo = r.ospo || 0, mb25 = r.mb25 || 0, net = stock - mb25;
    let order;
    if (useAging === 'SP' || useAging === 'DS') order = Math.max(0, mb25 - stock - ospo);
    else order = net <= out.min2 ? Math.max(0, out.max2 - ospo - net) : 0;
    out.toOrder = roundup(order);
    out.surplus = Math.max(0, stock - (out.max2 != null ? out.max2 : amu * 24));
    return out;
  }

  // ================= Metode TKO (disempurnakan sesuai pedoman & TKO perusahaan) =================
  // Ringkasan aturan (detail di dokumen privat Project, bukan di repo):
  //   Aging   : FS = ada pemakaian ≤12 bln · MD ≤24 bln · SP ≤60 bln · DS >60 bln (dari pemakaian terakhir)
  //   AMU     : rata-rata |pemakaian| N bulan terakhir (default 24)
  //   T       : lead time + tambahan lead time pengadaan bila item tidak punya kontrak (default 5 bln)
  //   Kategori: Project → Program (BOM − (O+S)); FS chemical/catalyst; FS maintenance; MD → rutin slow; SP/DS → on demand
  //   SS      : chemical = n bln × AMU (default 3) · maintenance & slow = z × SdMI × √T (service level 95%/99%), maks 3 bln × AMU
  //   Min(ROP): FS = AMU×T + SS · MD = SS
  //   Max     : chemical = AMU×(P+T) + SS · maintenance = ROP + ROQ×AMU (default 6) · MD = SS; Max ≥ Min, dibulatkan
  //   Order   : tersedia = Stok + OS PO − Reservasi(MB25); bila tersedia < Min → Max − tersedia
  //             Program/on demand: Reservasi − (Stok + OS PO)
  //   Berlebih: cakupan stok > batas bulan (umum 12, chemical 5)
  const TKO_DEFAULT = { amuMonths: 24, z: 1.645, zCrit: 2.326, nonContractLT: 5.5, roqMonths: 6, maxFormula: 'BC', mdAsFS: true, chemSSMonths: 3, ssCapMonths: 3, chemP: 1, excessGeneral: 12, excessChem: 5,
    chemRegex: '^(?!.*BATTERY).*(CHEMICAL|CATALYST|SULFATE|SULPHATE|KAPORIT|CHLORINE|HYPOCHLORITE|HYDROXIDE|DEMULSIFIER|CORROSION INHIBITOR|SCALE INHIBITOR|BIOCIDE|SURFACTANT|SCAVENGER|DEFOAM|SOLVENT|POLYMER|COAGULANT|FLOCCULANT|HYDROCHLORIC|CAUSTIC|SODA ASH)' };
  function stdev(a) { if (a.length < 2) return 0; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); }
  function agingTKO(usageAll) {
    let last = -1; for (let i = usageAll.length - 1; i >= 0; i--) if (usageAll[i]) { last = i; break; }
    if (last < 0) return { aging: 'DS', since: Infinity };
    const since = usageAll.length - 1 - last; // 0 = bulan terakhir data
    return { aging: since < 12 ? 'FS' : since < 24 ? 'MD' : since < 60 ? 'SP' : 'DS', since };
  }
  function calcTKO(r, opt = {}) {
    const P = Object.assign({}, TKO_DEFAULT, opt.tko || {});
    const u = (r.usageAll || []).map((v) => Math.abs(v || 0));
    const win = u.slice(-P.amuMonths);
    let { aging, since } = agingTKO(u);
    if (r.nowYM != null) { // aging dari gerakan keluar terakhir (MB51, termasuk GI proyek) atau pemakaian histori, mana yang lebih baru, dihitung sampai bulan ini
      let li = -1; for (let i = u.length - 1; i >= 0; i--) if (u[i]) { li = i; break; }
      const l = Math.max(li >= 0 && r.endYM != null ? r.endYM - (u.length - 1 - li) : -1, r.lastExtYM != null ? r.lastExtYM : -1);
      since = l >= 0 ? Math.max(0, r.nowYM - l) : Infinity; aging = since < 12 ? 'FS' : since < 24 ? 'MD' : since < 60 ? 'SP' : 'DS';
    }
    const amuHist = win.reduce((a, b) => a + b, 0) / (P.amuDivisor || P.amuMonths); // amuDivisor: histori pendek (MB51) dibagi jumlah bulan sebenarnya
    const sdmi = stdev(win);
    const amu = amuHist;
    const isProject = /^project$/i.test(String(r.cat || '').trim());
    const isChem = !!r.chem || new RegExp(P.chemRegex, 'i').test(r.desc || ''); // r.chem = Material Group 89 (CHEMICALS)
    let effAging = aging;
    const mdFS = effAging === 'MD' && P.mdAsFS; if (mdFS) effAging = 'FS';            // Moderate diperlakukan seperti FS (perlu konfirmasi user)
    const cls = isProject ? 'Program' : effAging === 'FS' ? (isChem ? 'Rutin chemical' : 'Rutin maintenance') : effAging === 'MD' ? 'Rutin slow (ROP manual)' : 'On Demand';
    const out = { method: 'tko', amu, amuHist, sdmi, aging, since, agingUsed: effAging, cls, lt: r.lt, tEff: null, ss: 0, min: null, max: null, min2: null, max2: null, toOrder: 0, surplus: 0, cover: null, berlebih: false, note: '' };
    const stock = r.stock || 0, ospo = r.ospo || 0, res = r.mb25 || 0, avail = stock + ospo - res;
    out.cover = amu > 0 ? stock / amu : stock > 0 ? Infinity : 0;
    if (cls === 'Program' || cls === 'On Demand') {
      out.toOrder = roundup(Math.max(0, res - stock - ospo));
      out.surplus = Math.max(0, stock - res);
      if (aging === 'DS' && stock > 0) out.note = r.histShort ? 'Belum ada pemakaian di histori MB51 yang tersedia' : 'Kandidat dead stock (cek prospek & peralatan induk)';
      return out;
    }
    if (r.lt == null || r.lt === '' || !isFinite(r.lt)) { out.note = 'LT tidak ada'; return out; }
    const T = r.lt + (r.hasContract === 'Yes' ? 0 : P.nonContractLT); out.tEff = T;
    const z = r.critical ? P.zCrit : P.z;
    if (cls === 'Rutin chemical') {
      out.ss = roundup(P.chemSSMonths * amu);
      out.min = amu * T + out.ss; out.max = amu * (P.chemP + T) + out.ss;
    } else if (cls === 'Rutin maintenance') {
      out.ss = roundup(Math.min(z * sdmi * Math.sqrt(T), P.ssCapMonths * amu)); // dibatasi agar tidak berlebih untuk pemakaian tak rutin
      out.min = amu * T + out.ss;
      // 3 pilihan rumus Max (lihat Pengaturan): A = 2×(AMU×T)+SS · B = AMU×T+2×SS · C = ROP + ROQ×AMU
      const fB = amu * T + 2 * out.ss, fC = out.min + P.roqMonths * amu;
      // 'BC' = segmentasi: item kontrak (RO cepat) pakai B, item non-kontrak (PR+OE 5–6 bln) pakai C
      out.max = P.maxFormula === 'A' ? 2 * amu * T + out.ss : P.maxFormula === 'B' ? fB : P.maxFormula === 'BC' ? (r.hasContract === 'Yes' ? fB : fC) : fC;
      if (r.hasContract !== 'Yes') out.kandidatKontrak = true;
    } else { // MD → rutin slow moving: ROP = SS, order lot-for-lot sampai SS
      out.ss = roundup(Math.min(z * sdmi * Math.sqrt(T), P.ssCapMonths * amu));
      out.min = out.ss; out.max = out.ss; out.note = 'ROP manual: review dengan user';
    }
    out.min2 = roundup(out.min); out.max2 = Math.max(roundup(out.max), out.min2);
    if (mdFS) out.note = 'Moderate → dihitung sebagai FS (konfirmasi user)';
    out.toOrder = avail < out.min2 ? roundup(Math.max(0, out.max2 - avail)) : 0;
    out.surplus = Math.max(0, stock - out.max2);
    out.berlebih = isFinite(out.cover) && out.cover > (cls === 'Rutin chemical' ? P.excessChem : P.excessGeneral);
    return out;
  }

  // Baca file MRP: sheet MRP (histori + stock/OSPO/MB25) dan LeadTime (LT, contract, OA)
  function parseWorkbook(XLSX, buf) {
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array', sheets: ['MRP', 'LeadTime'] });
    if (!wb.Sheets.MRP) throw new Error('Sheet "MRP" tidak ditemukan.');
    const aoa = (n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null });
    const s = (v) => (v == null ? '' : String(v).trim());
    const n = (v) => { const x = typeof v === 'number' ? v : Number(v); return isFinite(x) ? x : 0; };

    // --- LeadTime (master material) ---
    const lt = new Map(), ltByKimap = new Map();
    if (wb.Sheets.LeadTime) {
      const a = aoa('LeadTime'); const hi = a.findIndex((r) => r && r.map(s).includes('Material') && r.map(s).includes('Lead Time'));
      const H = a[hi].map(s); const c = (k) => H.indexOf(k);
      for (const r of a.slice(hi + 1)) {
        const mat = s(r[c('Material')]); if (!mat) continue;
        const rec = { material: mat, kimap: s(r[c('KIMAP Final')]), desc: s(r[c('Description')]), lt: r[c('Lead Time')] === '' || r[c('Lead Time')] == null ? null : n(r[c('Lead Time')]),
          cat: s(r[c('Mat Category')]), hasContract: s(r[c('Has Contract?')]), oa: s(r[c('No.OA')]).replace(/^#.*$/, ''), pic: s(r[c('PIC Kontrak')]).replace(/^#.*$/, ''),
          sisaHari: typeof r[c('Sisa Hari')] === 'number' ? r[c('Sisa Hari')] : null };
        if (!lt.has(mat)) lt.set(mat, rec);
        if (rec.kimap && !ltByKimap.has(rec.kimap)) ltByKimap.set(rec.kimap, rec);
      }
    }

    // --- MRP ---
    const a = aoa('MRP'); const hi = a.findIndex((r) => r && r.map(s).includes('Plnt') && r.map(s).includes('Material'));
    if (hi < 0) throw new Error('Header sheet MRP tidak ditemukan.');
    const H = a[hi].map(s); const c = (k) => H.indexOf(k);
    const monthIdx = H.map((h, i) => (isMonth(h) ? i : -1)).filter((i) => i >= 0);
    const last36 = monthIdx.slice(-36); const monthLabels = monthIdx.map((i) => H[i]);
    const rows = [];
    for (const r of a.slice(hi + 1)) {
      const mat = s(r[c('Material')]), plant = s(r[c('Plnt')]); if (!mat || !plant) continue;
      rows.push({
        material: mat, plant, kimap: s(r[c('KIMAP Final')]), desc: s(r[c('Description')]), uom: s(r[c('UoE')]), field: s(r[c('Field')]), cat: s(r[c('Cat')]),
        usage36: last36.map((i) => n(r[i])), usageAll: monthIdx.map((i) => n(r[i])),
        stock: n(r[c('Stock')]), ospo: n(r[c('OS PO/RO')]), mb25: n(r[c('MB25')]),
        excel: { amu: n(r[c('AMU')]), aging: s(r[c('Aging')]), min2: r[c('Min2')], max2: r[c('Max2')], toOrder: n(r[c('To Order')]) },
      });
    }
    return { rows, lt, ltByKimap, monthLabels, window: [H[last36[0]], H[last36[last36.length - 1]]] };
  }

  // Jalankan mesin untuk semua baris. stockMap (opsional) = stok dari MB52 upload
  function run(wbData, opt = {}) {
    const { rows, lt } = wbData;
    const sumAvg = new Map();
    const dupUsage = new Map();
    rows.forEach((r) => {
      const k = r.material + '|' + r.plant; sumAvg.set(k, (sumAvg.get(k) || 0) + r.usage36.reduce((x, y) => x + y, 0) / 36);
      const prev = dupUsage.get(k); dupUsage.set(k, prev ? prev.map((v, i) => v + (r.usageAll[i] || 0)) : r.usageAll.slice());
    });
    const out = new Map(), L = wbData.monthLabels || [], endYM = L.length ? (() => { const [y, m] = String(L[L.length - 1]).split('-').map(Number); return (2000 + y) * 12 + m - 1; })() : null;
    for (let r of rows) {
      const key = r.material + '|' + r.plant;
      if (out.has(key)) continue; // baris duplikat → satu hasil (AMU sudah dijumlah)
      const master = lt.get(r.material); const ltRow = r.kimap ? wbData.ltByKimap.get(r.kimap) : null;
      const stock = opt.stockMap && opt.stockMap.has(key) ? opt.stockMap.get(key) : opt.stockMap ? 0 : r.stock;
      // Kontrak & OS PO terbaru: kalau file ME3N/ME2N dimuat, pakai itu (lebih baru dari isi file MRP)
      const kp = opt.contractPick ? opt.contractPick.get(r.material) || (r.kimap && opt.contractPick.get(r.kimap)) : null;
      const set = opt.ltSet || {}, lm = (set.mat || {})[r.material], lo = kp ? (set.oa || {})[kp.doc] : null; // isian di halaman Kontrak
      const ltv = lm ?? lo ?? (ltRow ? ltRow.lt : master ? master.lt : null), ltSrc = lm != null ? 'isian material' : lo != null ? 'isian kontrak' : master && master.ltDefault ? 'bawaan' : 'file MRP', hc = opt.contractPick ? (kp ? 'Yes' : 'No') : master ? master.hasContract : '';
      if (opt.ospoMap) r = Object.assign({}, r, { ospo: opt.ospoMap.get(r.material + '|' + r.plant) || 0 });
      if (opt.mb25Map) r = Object.assign({}, r, { mb25: opt.mb25Map.get(r.material + '|' + r.plant) || 0 });
      const cat = r.cat || (master && master.cat) || '';
      const ex = calc({ usage36: r.usage36, amuSum: sumAvg.get(key), lt: ltv, hasContract: hc, stock, ospo: r.ospo, mb25: r.mb25 }, opt);
      // histori bulanan digabung untuk baris duplikat Material+Plant
      const usageAll = (dupUsage.get(key) || r.usageAll);
      const tk = calcTKO({ nowYM: opt.nowYM, endYM, usageAll, lt: ltv, hasContract: hc, cat, desc: r.desc, chem: opt.chemFn ? opt.chemFn(r.material) : false, histShort: !!wbData.histShort, stock, ospo: r.ospo, mb25: r.mb25, critical: opt.criticalSet ? opt.criticalSet.has(key) : false }, opt);
      ex.method = 'excel';
      const res = opt.method === 'excel' ? ex : tk;
      out.set(key, Object.assign({ key, material: r.material, plant: r.plant, kimap: r.kimap, desc: r.desc, uom: r.uom, field: r.field, cat,
        stock, ospo: r.ospo, mb25: r.mb25, oa: kp ? kp.doc : opt.contractPick ? '' : master ? master.oa : '', pic: kp ? kp.pic : master ? master.pic : '', sisaHari: kp ? kp.sisaHari : master ? master.sisaHari : null,
        contract: kp || null,
        hasContract: hc, excel: r.excel, usageAll, wk: wbData.wk || 'PEP', histShort: !!wbData.histShort, ltDefault: ltSrc === 'bawaan', ltSrc, alt: { excel: ex, tko: tk }, auto: !!r.auto, rutin: res.aging === 'FS' || res.aging === 'MD' }, res));
    }
    return out;
  }

  // Bangun input MRP dari MB52 + MB51 (untuk WK yang belum punya file MRP, mis. WK PHE).
  // usage = gerakan yang lolos isUsage (default: Own Use + Return tanpa network/proyek), dijumlah per bulan per Material+Plant.
  // LT: dari master LeadTime file MRP lain (kalau kode material sama), selain itu ltDefault.
  function fromMoves({ items = [], moves = [], ltMaster = null, ltDefault = 3, isUsage, wk = 'PHE', nowYM = null }) {
    const ym = (d) => String(d.getFullYear() % 100).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const use = moves.filter((m) => m.date && m.material && (isUsage ? isUsage(m) : false));
    const dates = moves.map((m) => m.date).filter(Boolean).sort((a, b) => a - b);
    const labels = [];
    if (dates.length) { const d = new Date(dates[0].getFullYear(), dates[0].getMonth(), 1), end = dates[dates.length - 1]; while (d <= end) { labels.push(ym(d)); d.setMonth(d.getMonth() + 1); } }
    const li = new Map(labels.map((l, i) => [l, i]));
    const rows = new Map();
    const get = (mat, plant, desc, uom) => {
      const k = mat + '|' + plant; let r = rows.get(k);
      if (!r) rows.set(k, (r = { material: mat, plant, kimap: '', desc: desc || '', uom: uom || '', field: '', cat: '', usage36: new Array(36).fill(0), usageAll: new Array(labels.length).fill(0), stock: 0, ospo: 0, mb25: 0, excel: {} }));
      if (!r.desc && desc) r.desc = desc; if (!r.uom && uom) r.uom = uom; return r;
    };
    items.forEach((i) => { const r = get(i.material, i.plant, i.desc, i.uom); r.stock += (i.sohNormal != null ? i.sohNormal : i.soh) || 0; }); // stok ZNORMAL
    use.forEach((m) => { const r = get(m.material, m.plant, m.desc, m.uom); const i = li.get(ym(m.date)); if (i != null) r.usageAll[i] += -(m.qty || 0); });
    rows.forEach((r) => { r.usageAll = r.usageAll.map((v) => Math.max(0, v)); r.usage36 = new Array(Math.max(0, 36 - labels.length)).fill(0).concat(r.usageAll.slice(-36)); });
    // daftar MRP = material dengan pemakaian rutin 24 bulan terakhir (FS/MD)
    if (nowYM != null) { const base = dates.length ? dates[0].getFullYear() * 12 + dates[0].getMonth() : 0;
      rows.forEach((r, k) => { if (r.usageAll.some((v, i) => v > 0 && nowYM - (base + i) < 24)) { r.cat = 'MRO'; r.auto = true; } else rows.delete(k); }); }
    const lt = new Map();
    rows.forEach((r) => { if (lt.has(r.material)) return; const m = ltMaster && ltMaster.get(r.material);
      lt.set(r.material, m && m.lt != null ? { material: r.material, lt: m.lt, cat: '', hasContract: '', ltFrom: 'master' } : { material: r.material, lt: ltDefault, cat: '', hasContract: '', ltDefault: true }); });
    const span = dates.length ? Math.max(1, (dates[dates.length - 1] - dates[0]) / 86400000 / 30.44) : 1;
    return { rows: [...rows.values()], lt, ltByKimap: new Map(), monthLabels: labels, window: [labels[0] || '-', labels[labels.length - 1] || '-'], wk, source: 'MB51',
      monthsSpan: span, histShort: span < 12, usageMoves: use.length };
  }

  // SAP sebagai sumber utama histori (WK PEP): bulan yang ada di MB51 memakai pemakaian MB51, bulan lain tetap dari file MRP (Excel).
  // File MRP hanya acuan: material di luar file yang punya pemakaian rutin 24 bulan terakhir (FS/MD) ikut ditambahkan.
  // Bulan pertama MB51 yang tanggal awalnya lewat tanggal 7 dianggap belum penuh, jadi tidak dipakai.
  function overlayMB51(wb, moves, isUsage, ltDefault = 3, nowYM = null) {
    const ok = moves.filter((m) => m.date); if (!wb.monthLabels.length || !ok.length) return wb;
    const key = (d) => d.getFullYear() * 12 + d.getMonth(), lk = (l) => { const [y, mo] = String(l).split('-').map(Number); return (2000 + y) * 12 + mo - 1; };
    const lab = (k) => String((Math.floor(k / 12)) % 100).padStart(2, '0') + '-' + String((k % 12) + 1).padStart(2, '0');
    let min = ok[0].date, max = ok[0].date; ok.forEach((m) => { if (m.date < min) min = m.date; if (m.date > max) max = m.date; });
    const k0 = key(min) + (min.getDate() > 7 ? 1 : 0), k1 = key(max); if (k0 > k1) return wb;
    const ada = new Set(ok.filter((m) => key(m.date) >= k0).map((m) => m.plant + '|' + key(m.date))), bulan = new Set([...ada].map((x) => +x.split('|')[1])); // plant-bulan yang tidak ditarik tidak boleh dianggap nol
    const labels = wb.monthLabels.slice(); let last = lk(labels[labels.length - 1]); while (last < k1) { last++; labels.push(lab(last)); }
    const base = last - labels.length + 1, at = (k) => k - base, pad = labels.length - wb.monthLabels.length;
    const rows = new Map(), lt = new Map(wb.lt);
    wb.rows.forEach((r, n) => { const k = r.material + '|' + r.plant, u = r.usageAll.map(Math.abs).concat(new Array(pad).fill(0)); // file MRP menulis pemakaian sebagai minus
      bulan.forEach((q) => { if (at(q) >= 0 && ada.has(r.plant + '|' + q)) u[at(q)] = 0; }); rows.set(k + '#' + n, Object.assign({}, r, { usageAll: u })); });
    const head = new Map(); rows.forEach((r, id) => { const k = id.split('#')[0]; if (!head.has(k)) head.set(k, r); });
    let used = 0; const baru = new Map();
    moves.forEach((m) => { if (!m.date || !m.material || !isUsage(m)) return; const q = key(m.date); if (!ada.has(m.plant + '|' + q) || at(q) < 0) return; const k = m.material + '|' + m.plant; let r = head.get(k) || baru.get(k);
      if (!r) baru.set(k, (r = { material: m.material, plant: m.plant, kimap: '', desc: '', uom: '', field: '', cat: 'MRO', usageAll: new Array(labels.length).fill(0), stock: 0, ospo: 0, mb25: 0, excel: {}, auto: true }));
      if (r.auto) { if (!r.desc || !m.kodeLama) r.desc = m.desc || r.desc; r.uom = r.uom || m.uom || ''; } // nama kode baru diutamakan
      r.usageAll[at(q)] += -(m.qty || 0); used++; });
    const rapi = (r) => { r.usageAll = r.usageAll.map((v) => Math.max(0, v)); r.usage36 = new Array(Math.max(0, 36 - r.usageAll.length)).fill(0).concat(r.usageAll.slice(-36)); return r; };
    const now = nowYM != null ? nowYM : k1, tambah = [...baru.values()].map(rapi).filter((r) => r.usageAll.some((v, i) => v > 0 && now - (base + i) < 24));
    tambah.forEach((r) => { if (!lt.has(r.material)) lt.set(r.material, { material: r.material, lt: ltDefault, cat: 'MRO', hasContract: '', ltDefault: true }); });
    const out = [...rows.values()].map(rapi).concat(tambah);
    return Object.assign({}, wb, { rows: out, lt, monthLabels: labels, window: [labels[Math.max(0, labels.length - 36)], labels[labels.length - 1]], sap: { dari: lab(k0), sampai: lab(k1), baris: used, tambahan: tambah.length, kosong: Array.from({ length: k1 - k0 + 1 }, (_, i) => k0 + i).filter((q) => !bulan.has(q)).map(lab) } });
  }

  root.MRP = { fromMoves, overlayMB51, calc, calcTKO, agingTKO, TKO_DEFAULT, parseWorkbook, run, agingOf, roundup };
  if (typeof module !== 'undefined') module.exports = root.MRP;
})(typeof window !== 'undefined' ? window : globalThis);
