/* Sakelar website dari dasbor pemilik (#website): pengumuman, layanan, dan bagian halaman yang disembunyikan. Butuh situs.css.
   Pakai: <script src="../bersama/situs.js" data-tempat="tamu"></script> sesudah config.js. data-tempat: website | tamu. Tanpa data-tempat = hanya menyediakan DK_SITUS (dasbor).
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
      document.querySelector(`#form-tanya [name=layanan][value="${CSS.escape(id)}"]`)?.closest('label').remove();
    }
    if (!layanan.length) return;
    const n = document.querySelectorAll('.lay').length, kata = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima'][n], h = document.querySelector('#layanan h2'), b = document.querySelector('#nama-kalian button');
    if (h) h.textContent = n > 1 ? `${kata} layanan, satu gaya acara` : 'Layanan kami';
    if (n === 1) document.querySelector('#layanan .sh p')?.remove();
    if (b) b.textContent = n > 1 ? `Pasang di ${kata.toLowerCase()} layanan` : 'Pasang nama kalian';
  }
  function terapkan(s) {
    const isi = s?.isi || {};
    if (TEMPAT === 'website') sembunyikan(isi);
    umumkan(isi.pengumuman, s?.versi);
  }

  async function mulai() {
    if (new URLSearchParams(location.search).get('lihat') === 'draf') { // "Lihat dulu" di dasbor: draf hanya ada di HP pemilik ini
      const d = baca('dk-situs-draf');
      if (d) { terapkan({ isi: d.isi, versi: 'draf' }); document.body.append(el('p', { className: 'dk-pratinjau', textContent: 'Pratinjau. Pengunjung belum melihat ini.' })); return; }
    }
    const C = window.UNDANGAN_CONFIG || {}; if (!C.SUPABASE_URL) return;
    let s;
    try {
      const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/sakelar_baca`, { signal: AbortSignal.timeout?.(5000), headers: { ...C.SKEMA, apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}` } });
      if (!r.ok) throw 0;
      s = await r.json();
      try { localStorage.setItem('dk-situs', JSON.stringify(s)); } catch {}
    } catch { s = baca('dk-situs'); }
    terapkan(s);
  }
  window.DK_SITUS = { papan };
  if (TEMPAT) mulai();
})();
