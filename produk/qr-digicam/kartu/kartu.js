// Cetak QR Digicam: kartu/?e=<slug>&k=<kode khusus digicam dari dasbor>. Tanpa k = CONTOH (QR ke mode coba).
// Ukuran: papan A3/A2 (dibaca ±2 m), kartu meja A6 datar/tenda (±50 cm), kecil A7 & stiker 6 cm (±30 cm).
// Lokasi ikut tercatat di foto lewat &meja= ("Papan", "7", "Sudut 2"), jadi album pengantin bisa menunjukkan QR mana yang dipakai.
(async () => {
  const $ = (s) => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase(), kode = (q.get('k') || '').trim();
  const CFG = window.UNDANGAN_CONFIG || {};
  const LIVE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) { $('#lembar').textContent = 'Alamat belum lengkap. Buka dari dasbor pemilik.'; return; }

  let ev = null;
  if (LIVE) ev = await fetch(`${CFG.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/get_event`, { method: 'POST',
    headers: { ...CFG.SKEMA, apikey: CFG.SUPABASE_ANON_KEY, Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_slug: slug, p_code: null }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ev) ev = await fetch(`../../undangan-digital/events/${slug}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ev) { $('#lembar').textContent = 'Acara tidak ditemukan.'; return; }
  const T = window.DK_TEMA, tema = T.terapkan({ motif: ev.style, ...(ev.theme || {}) });
  const contoh = !kode || !/^[A-Za-z0-9_-]{6,64}$/.test(kode);
  $('#contoh').hidden = !contoh;
  const nama = (ev.names || []).join(' & ') || ev.label || 'Acara';
  $('#nama-acara').textContent = `· ${nama}`;
  document.title = `Kartu meja · ${nama}`;
  const tv = (ev.paket?.['qr-digicam']?.pilihan || (ev.is_sample ? 'album-tv' : '')) === 'album-tv';
  const kredit = ev.kredit !== false;

  const el = (tag, cls, teks) => { const e = document.createElement(tag); if (cls) e.className = cls; if (teks != null) e.textContent = teks; return e; };
  function qrSvg(meja, kecil) { // kecil = A7 dan stiker: gambar sulaman membuat kotaknya terlalu kecil, jadi memakai QR berhias biasa
    const u = new URL('../', location.href);
    u.search = new URLSearchParams({ e: slug, ...(contoh ? { uji: '1' } : { k: kode }), ...(meja ? { meja: String(meja) } : {}) }).toString();
    const g = window.qrcode(0, 'M'); g.addData(u.href); g.make(); // koreksi M: tahan lipatan & sedikit noda
    const d = el('div', kecil ? 'qr' : 'qr benda'); d.innerHTML = (kecil ? window.QR_HIAS : window.QR_BENDA.sulam)((r, k) => g.isDark(r, k), g.getModuleCount(), { label: 'Kode QR' }); d.dataset.url = u.href; // ruang kosong 4 kotak sudah di dalam gambarnya: aman di cahaya redup
    return d;
  }
  function mono() { // inisial dalam bingkai tema acara
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'), t = document.createElementNS(ns, 'text');
    s.setAttribute('viewBox', '0 0 1 1.2'); s.setAttribute('class', 'mono'); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', tema.bingkai || T.BINGKAI); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '.04');
    p.setAttribute('transform', 'translate(.04 .1) scale(.92 1.05)');
    t.setAttribute('x', '.5'); t.setAttribute('y', '.86'); t.setAttribute('text-anchor', 'middle'); t.setAttribute('font-size', '.3');
    t.setAttribute('font-family', getComputedStyle(document.documentElement).getPropertyValue('--tema-huruf-judul')); t.setAttribute('fill', 'currentColor');
    t.textContent = T.inisial(ev.names || []).join('');
    s.append(p, t); return s;
  }
  const AJAK = 'Pinjam kamera jadul kami';
  const LANGKAH = tv ? 'Pindai, jepret, lalu lihat foto kalian muncul di TV.' : 'Pindai, jepret, dan foto kalian masuk album pengantin.';
  function bawah(meja) {
    const b = el('div', 'bawah'); b.append(el('span', '', typeof meja === 'number' && meja ? `Meja ${meja}` : 'Tanpa aplikasi'), el('span', '', kredit ? 'kenari.dkandco.id' : ''));
    return b;
  }
  function muka(meja) {
    const m = el('section', 'muka'); m.append(mono(), el('p', 'nama', nama), qrSvg(meja));
    const a = el('div'); a.append(el('p', 'ajak', AJAK), el('p', 'langkah', LANGKAH)); m.append(a, bawah(meja));
    return m;
  }
  function mukaTenda(meja, kecil) {
    const m = el('section', 'muka'), k = el('div', 'kanan');
    k.append(mono(), el('p', 'nama', nama), el('p', 'ajak', AJAK), el('p', 'langkah', LANGKAH));
    m.append(qrSvg(meja, kecil), k, bawah(meja)); return m;
  }

  function stiker(lok) {
    const m = el('section', 'stiker-isi'); m.append(qrSvg(lok, true), el('p', '', `Kamera acara · ${nama}`)); return m;
  }
  // bentuk → kertas, jumlah per lembar, pembuat muka, label lokasi
  const BENTUK = {
    'datar-4': { page: 'A4 portrait', per: 4, buat: muka, lok: (i) => i }, 'datar-2': { page: 'A4 portrait', per: 2, buat: muka, lok: (i) => i },
    'datar-1': { page: 'A4 portrait', per: 1, buat: muka, lok: (i) => i },
    tenda: { page: 'A4 landscape', per: 2, buat: (l) => { const t = el('div', 'tenda-kartu'); t.append(mukaTenda(l), mukaTenda(l)); return t; }, lok: (i) => i },
    'papan-a3': { page: 'A3 portrait', per: 1, buat: muka, lok: () => 'Papan', kelas: 'papan a3' },
    'papan-a2': { page: 'A2 portrait', per: 1, buat: muka, lok: () => 'Papan', kelas: 'papan a2' },
    'kecil-a7': { page: 'A4 portrait', per: 8, buat: (l) => { const m = mukaTenda(l, true); m.classList.add('a7'); return m; }, lok: (i) => (i ? `Sudut ${i}` : 'Sudut') },
    stiker: { page: 'A4 portrait', per: 12, buat: stiker, lok: (i) => (i ? `Sudut ${i}` : 'Sudut') },
  };
  function gambar() {
    const bentuk = $('#bentuk').value, B = BENTUK[bentuk] || BENTUK['datar-4'];
    const n = Math.max(0, Math.min(80, Math.floor(+$('#meja').value || 0)));
    const daftar = n ? Array.from({ length: n }, (_, i) => B.lok(i + 1)) : Array(B.per).fill(B.lok(0));
    $('#halaman').textContent = `@page { size: ${B.page}; margin: 0; }`;
    const L = $('#lembar'); L.replaceChildren();
    for (let i = 0; i < daftar.length; i += B.per) {
      const lb = el('div', `a4 ${B.kelas || bentuk}`);
      for (const l of daftar.slice(i, i + B.per)) {
        const k = B.buat(l || 0);
        if (B.kelas) { const w = el('div', 'papan-isi'); w.append(k); lb.append(w); } else lb.append(k);
      }
      L.append(lb);
    }
  }
  $('#bentuk').onchange = gambar; $('#meja').oninput = gambar;
  $('#cetak').onclick = () => print();
  await document.fonts?.ready; gambar();
})();
