/* Sakelar website dari dasbor pemilik (#website): pengumuman, layanan, dan bagian halaman yang disembunyikan. Butuh situs.css.
   Pakai: <script src="../bersama/situs.js" data-tempat="tamu"></script> sesudah config.js. data-tempat: website | tamu | wa (hanya nomor WhatsApp). Tanpa data-tempat = hanya menyediakan DK_SITUS (dasbor).
   Tutup sementara (penjaganya di server, supabase/tutup.sql): data-tutup="qr-digicam" = kartu "sedang tutup" muncul dan pergi sendiri; data-teks = kunci kalimat lain;
   data-saat = hanya saat elemen ini tampil (jangan memotong tamu yang sedang merekam); data-ganti = kartu menggantikan elemen ini, tanpa itu memenuhi layar. Butuh gagal.css.
   data-pantau = tanpa kartu (TV, proyektor): halaman bertanya lewat DK_SITUS.tutup(id) dan mendengar acara 'dk-situs'.
   Server mati atau lambat = isi terakhir yang tersimpan di HP ini, kalau tidak ada = halaman bawaan. Teks pemilik hanya lewat textContent. */
(() => {
  const skrip = document.currentScript, AKAR = new URL('.', skrip.src).href, TEMPAT = skrip.dataset.tempat;
  const JENIS = { kabar: 'surat', libur: 'kalender', gangguan: 'waktu' };
  const el = (t, a = {}, ...isi) => { const e = Object.assign(document.createElement(t), a); e.append(...isi); return e; };
  const baca = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

  function papan(g) {
    const p = el('aside', { className: 'dk-papan' }, el('img', { src: `${AKAR}gambar/jelas-${JENIS[g.jenis] || 'surat'}.webp`, width: 330, height: 390, alt: '' }),
      el('div', {}, el('strong', { textContent: g.judul }), g.isi ? el('p', { textContent: g.isi }) : ''));
    p.setAttribute('role', 'status'); p.setAttribute('aria-label', 'Pengumuman');
    return p;
  }
  function umumkan(g, versi) {
    if (!g?.nyala || !g.judul || !(g.tempat || []).includes(TEMPAT) || !(Date.parse(g.sampai) > Date.now())) return;
    const kunci = 'dk-papan-tutup';
    try { if (sessionStorage.getItem(kunci) === String(versi)) return; } catch {}
    const p = papan(g), tutup = el('button', { type: 'button', textContent: '×' });
    tutup.setAttribute('aria-label', 'Tutup pengumuman');
    tutup.onclick = () => { p.remove(); document.documentElement.classList.remove('ada-papan'); try { sessionStorage.setItem(kunci, versi); } catch {} };
    p.append(tutup);
    if (TEMPAT === 'website') { p.classList.add('melayang'); document.body.append(p); document.documentElement.classList.add('ada-papan'); document.documentElement.style.setProperty('--papan', `${p.offsetHeight}px`); }
    else document.body.prepend(p); // halaman tamu: ikut mengalir di atas, supaya tidak menutupi tombol jawaban atau rana
  }

  const LAYANAN = { 'undangan-digital': 'lay-undangan', 'telepon-pesan-suara': 'lay-telepon', 'ipadbooth-acara': 'lay-booth', 'qr-digicam': 'lay-digicam', 'buku-tamu-digital': 'lay-bukutamu' };
  function sembunyikan({ layanan = [], bagian = [] }) {
    for (const id of bagian) {
      const s = document.getElementById(id); if (!s) continue;
      if (s.nextElementSibling?.matches('.lis')) s.nextElementSibling.remove();
      s.remove(); document.querySelectorAll(`a[href="#${CSS.escape(id)}"]`).forEach((a) => a.remove());
    }
    for (const id of layanan) {
      document.querySelector(`.lay img[src*="${LAYANAN[id] || '?'}"]`)?.closest('.lay').remove();
      document.querySelector(`.pilih [data-layanan="${CSS.escape(id)}"]`)?.remove();
      document.querySelector(`#form-tanya [name=layanan][value="${CSS.escape(id)}"]`)?.closest('label').remove();
    }
    if (!layanan.length) return;
    const n = document.querySelectorAll('.lay').length, kata = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima'][n], h = document.querySelector('#layanan h2'), b = document.querySelector('#nama-kalian button');
    if (h) h.textContent = n > 1 ? `${kata} layanan, satu gaya acara` : 'Layanan kami';
    if (n === 1) document.querySelector('#layanan .sh p')?.remove();
    if (b) b.textContent = n > 1 ? `Pasang di ${kata.toLowerCase()} layanan` : 'Pasang nama kalian';
  }
  const WA = '6285609299888'; // nomor bawaan; hanya tautan ke nomor ini yang diganti, nomor klien tidak tersentuh
  let wa = WA;
  const kontak = () => { if (wa !== WA) document.querySelectorAll(`a[href*="wa.me/${WA}"]`).forEach((a) => { a.href = a.href.replace(WA, wa); }); };
  function terapkan(s) {
    const isi = s?.isi || {}, nomor = isi.isian?.['kontak.wa'];
    if (/^628\d{8,11}$/.test(nomor)) { wa = nomor; kontak(); }
    if (TEMPAT === 'website') { if (isi.isian) window.DK_ISIAN?.(isi.isian); sembunyikan(isi); }
    umumkan(isi.pengumuman, s?.versi);
  }

  // ---------- Tutup sementara ----------
  const W = '../../website/assets/img/';
  const TEKS = {
    'telepon-pesan-suara': [`${W}lay-telepon.webp`, 'Teleponnya sedang istirahat', 'Pesan yang sudah direkam aman di tablet ini. Layarnya menyala lagi sendiri.'],
    'pesan-jauh': [`${W}lay-telepon.webp`, 'Belum bisa merekam', 'Simpan tautan ini dan buka lagi nanti. Undangan kalian tetap berlaku.'],
    'qr-digicam': [`${W}lay-digicam.webp`, 'Kameranya tutup sebentar', 'Foto yang sudah kalian ambil tetap ada di HP ini. Yang belum terkirim menyusul begitu kamera dibuka.'],
    'kuis-pengantin': ['../kuis-pengantin/piala.webp', 'Kuisnya jeda dulu', 'Nama dan skor kalian tersimpan. Tunggu di sini, kuis lanjut sendiri.'],
  };
  const INI = skrip.dataset.tutup, { saat, ganti } = skrip.dataset;
  let ditutup = [], kartu = null;
  const tutup = (id) => ditutup.includes(id);
  function kartuTutup() {
    const [gambar, judul, ket] = TEKS[skrip.dataset.teks || INI];
    const k = el('section', { className: 'dk-gagal' }, el('img', { src: AKAR + gambar, width: 900, height: 473, alt: '' }), el('h1', { textContent: judul }), el('p', { textContent: ket }));
    k.setAttribute('role', 'status');
    if (INI === 'qr-digicam' && document.querySelector('#strip-items img')) k.append(el('div', {}, el('button', { type: 'button', textContent: 'Lihat foto saya', onclick: () => document.querySelector('#strip').click() })));
    if (ganti) k.classList.add('ganti');
    return ganti ? k : el('div', { className: 'dk-tutup' }, k);
  }
  function pasang() {
    if (!INI) return;
    const perlu = tutup(INI) && (!saat || !!document.querySelector(saat)), asal = ganti && document.querySelector(ganti);
    if (perlu === !!kartu) return;
    if (perlu) {
      kartu = kartuTutup();
      if (asal) { asal.after(kartu); asal.style.display = 'none'; } else { for (const e of document.body.children) e.inert = true; document.body.append(kartu); }
      for (const v of document.querySelectorAll('video')) for (const t of v.srcObject?.getTracks?.() || []) t.stop(); // lampu kamera tidak menyala di balik kartu
    } else {
      kartu.remove(); kartu = null;
      if (asal) asal.style.display = ''; else for (const e of document.body.children) e.inert = false;
      if (!tutup(INI) && document.querySelector('video')?.srcObject) location.reload(); // kamera dinyalakan ulang dari awal
    }
  }
  function catatTutup(s) {
    const baru = s?.isi?.tutup || [], beda = String(baru) !== String(ditutup);
    ditutup = baru; pasang();
    if (beda) dispatchEvent(new Event('dk-situs'));
  }
  async function ambil() {
    const C = window.UNDANGAN_CONFIG || {}; if (!C.SUPABASE_URL) return null;
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/sakelar_baca`, { signal: AbortSignal.timeout?.(5000), headers: { ...C.SKEMA, apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}` } });
    if (!r.ok) throw 0;
    const s = await r.json();
    try { localStorage.setItem('dk-situs', JSON.stringify(s)); } catch {}
    return s;
  }
  // Yang dipakai hanya jawaban server di kunjungan ini, bukan simpanan lama: tablet tanpa sinyal tidak boleh terkunci oleh "tutup" yang sudah dibuka lagi.
  function pantau() {
    const segarkan = () => { if (!document.hidden) ambil().then((s) => s && catatTutup(s)).catch(() => {}); };
    setInterval(segarkan, 60000); document.addEventListener('visibilitychange', segarkan);
    if (saat) new MutationObserver(pasang).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }

  async function mulai() {
    if (new URLSearchParams(location.search).get('lihat') === 'draf') { // "Lihat dulu" di dasbor: draf hanya ada di HP pemilik ini
      const d = baca('dk-situs-draf');
      if (d) { terapkan({ isi: d.isi, versi: 'draf' }); document.body.append(el('p', { className: 'dk-pratinjau', textContent: 'Pratinjau. Pengunjung belum melihat ini.' })); return; }
    }
    let s;
    try { s = await ambil(); if (!s) return; catatTutup(s); } catch { s = baca('dk-situs'); }
    terapkan(s);
  }
  window.DK_SITUS = { papan, tutup, kontak, get wa() { return wa; } };
  const memantau = INI || 'pantau' in skrip.dataset;
  if (TEMPAT || memantau) mulai();
  if (memantau) pantau();
})();
