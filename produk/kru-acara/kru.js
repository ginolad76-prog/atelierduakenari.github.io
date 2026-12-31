// Kru Acara · Atelier Dua Kenari (HP kru). Kode kru = kode Cek Barang (disimpan di HP ini, kunci 'cb-kode', sama dengan Cek Barang).
// Alur: kode → tawaran (Terima/Tolak) → brief H-1 (tersimpan di HP, terbaca tanpa sinyal) → "Saya sudah sampai" (antre bila sinyal hilang).
// Keamanan di server (fungsi kru_* di supabase/kru-acara.sql). Data dari server hanya ditulis lewat textContent, tidak pernah innerHTML.
(() => {
  'use strict';
  const C = window.UNDANGAN_CONFIG || {};
  const WITA = 'Asia/Makassar';
  const PERAN = { booth: 'Operator booth', buku_tamu: 'Buku tamu', checkin: 'Check-in tamu', digicam: 'QR Digicam / foto', telepon: 'Telepon pesan suara', koordinator: 'Koordinator lapangan', lain: 'Kru acara' };
  const GAMBAR = { booth: 'booth', buku_tamu: 'bukutamu', checkin: 'bukutamu', digicam: 'digicam', telepon: 'telepon' }; // lukisan layanan yang sama dengan halaman depan
  const $ = (s) => document.querySelector(s);
  const el = (tag, at = {}, ...anak) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(at)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...anak.flat().filter((x) => x != null && x !== false));
    return e;
  };
  const lokal = { baca: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, tulis: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, hapus: (k) => { try { localStorage.removeItem(k); } catch {} } };
  const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
  const tanggal = (d) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: WITA });
  const jam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: WITA });
  const jarakTeks = (m) => (m == null ? 'lokasi tidak terbaca' : m <= 300 ? 'di lokasi' : `jauh ${m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`}`);
  const waLink = (no, teks) => `https://wa.me/${encodeURIComponent(no)}?text=${encodeURIComponent(teks)}`;
  const amanUrl = (u) => (/^https:\/\//i.test(u || '') ? u : null);

  let data = lokal.baca('kru-data', null);
  const kode = () => lokal.baca('cb-kode', '');
  const antre = () => lokal.baca('kru-antre', []);

  class Gagal extends Error { constructor(m, jaringan) { super(m); this.jaringan = jaringan; } }
  async function rpc(f, args) {
    if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) throw new Gagal('Aplikasi belum tersambung ke server.', false);
    const ab = new AbortController(); const t = setTimeout(() => ab.abort(), 12000);
    let r;
    try {
      r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${f}`, { method: 'POST', signal: ab.signal,
        headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_kode: kode(), ...args }) });
    } catch { throw new Gagal('Sinyal lemah. Coba lagi sebentar.', true); } finally { clearTimeout(t); }
    const isi = await r.json().catch(() => null);
    if (!r.ok) {
      const m = String(isi?.message || '');
      if (/Kode kru salah/.test(m)) throw new Gagal('Kode kru salah atau sudah dicabut. Tanyakan kode ke pemilik.', false);
      if (/tidak ditemukan|tidak bisa diubah/.test(m)) throw new Gagal(m.slice(0, 120), false);
      throw new Gagal(r.status >= 500 ? 'Server sedang sibuk. Coba lagi sebentar.' : 'Permintaan ditolak. Tutup lalu buka lagi halaman ini, atau hubungi pemilik.', r.status >= 500);
    }
    return isi;
  }

  function kabar(teks) { const p = $('#sinyal'); p.textContent = teks || ''; p.hidden = !teks; }
  function fokusIsi() { $('#isi').focus({ preventScroll: true }); }

  // ---------- Layar kode ----------
  function layarKode(salah) {
    $('#keluar').hidden = true;
    const inp = el('input', { id: 'kode', name: 'kode', inputmode: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: '40', required: true, 'aria-describedby': 'kode-ket' });
    const tombol = el('button', { type: 'submit', class: 'tombol utama' }, 'Masuk');
    const form = el('form', { class: 'kartu dk-pintu', on: { submit: async (e) => {
      e.preventDefault();
      const v = inp.value.trim().toLowerCase();
      if (v.length < 6) { inp.focus(); return; }
      tombol.disabled = true; tombol.textContent = 'Memeriksa kode…';
      lokal.tulis('cb-kode', v);
      try { data = await rpc('kru_saya', {}); lokal.tulis('kru-data', data); tampil(); }
      catch (err) { if (!err.jaringan) lokal.hapus('cb-kode'); layarKode(err.message); }
    } } },
    el('label', { for: 'kode' }, 'Kode kru'), inp,
    el('p', { id: 'kode-ket', class: 'kecil' }, 'Kodenya sama dengan kode Cek Barang. Cukup sekali di HP ini.'),
    salah ? el('p', { class: 'salah', role: 'alert' }, salah) : null, tombol);
    $('#isi').replaceChildren(el('h1', {}, 'Masukkan kode kru'), form);
    inp.focus();
  }

  // ---------- Daftar tugas ----------
  function tampil() {
    if (!kode()) return layarKode();
    $('#keluar').hidden = false;
    if (!data) {
      const coba = el('button', { type: 'button', class: 'tombol utama dk-pintu' }, 'Coba lagi');
      coba.onclick = () => { coba.disabled = true; segarkan(); };
      return $('#isi').replaceChildren(el('h1', {}, 'Butuh sinyal sebentar'), el('p', { class: 'catatan' }, 'Cukup sekali. Setelah itu bisa dibaca tanpa sinyal.'), coba);
    }
    const tunggu = new Set(antre().map((a) => a.tugas));
    const kartu = data.tugas.map((t) => kartuTugas(t, tunggu.has(t.id)));
    const riw = data.riwayat?.length ? el('section', { class: 'kartu riwayat', 'aria-labelledby': 'h-riw' }, el('h2', { id: 'h-riw' }, 'Honor acara lalu'),
      el('ul', {}, data.riwayat.map((r) => el('li', {}, el('span', {}, `${tanggal(r.tanggal)} · ${PERAN[r.peran] || 'Kru'}`), el('span', { class: 'honor' }, `${rupiah(r.honor)} · ${r.dibayar ? 'sudah dibayar' : 'belum dibayar'}`))))) : null;
    $('#isi').replaceChildren(
      el('div', { class: 'sapa' }, el('h1', {}, `Halo, ${data.nama}`), el('p', {}, sapaan(data.tugas)), el('a', { class: 'tombol ke-panduan', href: 'panduan.html' }, el('img', { src: '../bersama/gambar/buku.webp', alt: '', width: '36', height: '36' }), 'Panduan kerja')),
      ...(kartu.length ? kartu : [el('p', { class: 'catatan dk-pintu' }, 'Tawaran acara berikutnya muncul di sini. Buka lagi halaman ini nanti.')]),
      riw || '');
  }

  // Satu kalimat sesuai keadaan tugas terdekat; hiasan hanya di sini dan di kepala kartu, bukan di antara data kerja.
  function sapaan([t]) {
    if (!t) return 'Belum ada tugas. Istirahat dulu ya.';
    if (t.status === 'ditawarkan') return 'Kami mau mengajak kamu ke acara ini.';
    if (!t.brief) return 'Terima kasih sudah mau ikut. Sampai ketemu di acara!';
    if (t.brief.laporan_waktu) return `Acara ${t.brief.acara} beres. Terima kasih sudah membantu!`;
    if (t.brief.sampai) return 'Kamu sudah di lokasi. Selamat bertugas!';
    return 'Ini semua yang kamu perlu untuk acara nanti.';
  }
  const lukisan = (t) => el('img', { class: 'lukisan', src: `../../website/assets/img/lay-${GAMBAR[t.peran] || 'undangan'}.webp`, alt: '', width: '900', height: '473', decoding: 'async' });
  // Jam kerja ditulis menurun: jam di kiri, kegiatan di kanan, supaya terbaca sekali lirik saat acara ramai.
  function liniMasa(t, b) {
    const isi = [[t.kumpul, 'Kumpul'], [b.jam_masuk, 'Masuk, pasang alat'], [b.jam_mulai, 'Mulai, alat siap'], [b.jam_bongkar, 'Bongkar alat']].filter(([j]) => j);
    return isi.length ? el('ol', { class: 'lini', 'aria-label': 'Jam kerja, waktu WITA' }, isi.map(([j, k]) => el('li', {}, el('b', {}, j), el('span', {}, k)))) : null;
  }

  function detail(t, brief) {
    return el('dl', {}, el('dt', {}, 'Tanggal'), el('dd', {}, tanggal(t.tanggal)),
      t.tempat ? [el('dt', {}, 'Tempat'), el('dd', {}, t.tempat)] : null,
      el('dt', {}, 'Peran'), el('dd', {}, PERAN[t.peran] || 'Kru acara'),
      t.kumpul && !brief ? [el('dt', {}, 'Kumpul'), el('dd', {}, `${t.kumpul} WITA`)] : null,
      el('dt', {}, 'Honor'), el('dd', { class: 'honor' }, rupiah(t.honor)));
  }

  async function jawab(t, terima, tombol) {
    if (!terima && !confirm(t.status === 'diterima' ? 'Batal datang ke acara ini? Pemilik akan melihat jawabanmu.' : 'Tolak tawaran acara ini?')) return;
    tombol.disabled = true;
    try { await rpc('kru_jawab', { p_tugas: t.id, p_terima: terima }); await segarkan(); }
    catch (err) { tombol.disabled = false; kabar(err.message); }
  }

  function kartuTugas(t, menunggu) {
    const judulId = `h-${t.id}`;
    if (t.status === 'ditawarkan') {
      const tolak = el('button', { type: 'button', class: 'tombol' }, 'Tolak');
      const terima = el('button', { type: 'button', class: 'tombol utama' }, 'Terima');
      tolak.onclick = () => jawab(t, false, tolak); terima.onclick = () => jawab(t, true, terima);
      return el('section', { class: 'kartu', 'aria-labelledby': judulId }, lukisan(t), el('h2', { id: judulId }, 'Tawaran acara'), detail(t), el('div', { class: 'dua' }, tolak, terima),
        el('p', { class: 'kecil' }, t.bisa_ubah ? 'Jawaban masih bisa diubah sampai 2 hari sebelum acara.' : 'Jawab sekarang ya, acaranya sudah dekat.'));
    }
    if (!t.brief) {
      const batal = t.bisa_ubah ? el('button', { type: 'button', class: 'teks' }, 'Batal datang') : null;
      if (batal) batal.onclick = () => jawab(t, false, batal);
      return el('section', { class: 'kartu', 'aria-labelledby': judulId }, lukisan(t), el('h2', { id: judulId }, 'Kamu ikut acara ini'), el('span', { class: 'label ok' }, 'Diterima'), detail(t),
        el('p', { class: 'kecil' }, `Brief lengkap terbuka ${tanggal(t.buka)}.`), batal);
    }
    const b = t.brief;
    const peta = amanUrl(b.peta);
    const tombolSampai = el('button', { type: 'button', class: 'tombol utama besar' }, 'Saya sudah sampai');
    tombolSampai.onclick = () => sampai(t, tombolSampai);
    const hasil = b.sampai ? el('p', { class: 'hasil', role: 'status' }, `Tercatat ${jam(b.sampai_hp || b.sampai)} · ${jarakTeks(b.jarak)}`)
      : menunggu ? el('p', { class: 'hasil antre', role: 'status' }, 'Tercatat di HP. Terkirim sendiri saat ada sinyal.') : tombolSampai;
    return el('section', { class: 'kartu', 'aria-labelledby': judulId },
      lukisan(t), el('h2', { id: judulId }, b.acara), detail(t, true), liniMasa(t, b), hasil,
      b.pakaian ? el('dl', {}, el('dt', {}, 'Pakaian'), el('dd', {}, b.pakaian)) : null,
      (b.posisi || b.colokan || b.sinyal) ? el('dl', {}, b.posisi ? [el('dt', {}, 'Posisi alat'), el('dd', {}, b.posisi)] : null, b.colokan ? [el('dt', {}, 'Colokan'), el('dd', {}, b.colokan)] : null,
        b.sinyal ? [el('dt', {}, 'Sinyal'), el('dd', {}, { bagus: 'Bagus', lemah: 'Lemah: nyalakan MiFi/hotspot', tidak_ada: 'Tidak ada: pakai mode tanpa sinyal' }[b.sinyal])] : null) : null,
      el('div', { class: 'dua' },
        peta ? el('a', { class: 'tombol', href: peta, target: '_blank', rel: 'noopener noreferrer' }, 'Buka peta') : null,
        b.pj_wa ? el('a', { class: 'tombol', href: waLink(b.pj_wa, `Halo ${b.pj_nama || ''}, saya ${data.nama} (kru ${b.acara}).`), target: '_blank', rel: 'noopener noreferrer' }, b.pj_nama ? `WA ${b.pj_nama}` : 'WA penanggung jawab') : null),
      b.catatan ? el('p', { class: 'catatan' }, b.catatan) : null,
      b.tas.length ? el('div', {}, el('p', { class: 'kecil' }, 'Bawa dan cek tas ini:'), b.tas.map((s) => el('div', { class: 'tas' }, el('span', {}, s.nama), el('a', { href: '../cek-barang/' }, 'Cek tas ini')))) : null,
      b.sampai ? laporan(t, b) : null,
      el('a', { class: 'kecil', href: 'rusak.html' }, 'Ada masalah? Lihat lembar "kalau rusak"'));
  }

  // ---------- Laporan selesai (momen tutup): satu pilihan + catatan singkat ----------
  function laporan(t, b) {
    if (b.laporan_waktu) return el('p', { class: 'hasil', role: 'status' }, `Laporan selesai terkirim ${jam(b.laporan_waktu)} · ${b.alat_ok ? 'semua alat kembali ke tas' : 'ada alat kurang/rusak'}`);
    const id = `lap-${t.id}`, pesan = el('p', { class: 'kecil', role: 'alert' });
    const catatan = el('textarea', { id: `${id}-c`, maxlength: '500', rows: '2', placeholder: 'Contoh: kabel HDMI putus, kertas sisa 20 lembar…' });
    const kirim = async (ok, tombol) => {
      tombol.disabled = true; pesan.textContent = '';
      try { Object.assign(b, await rpc('kru_lapor', { p_tugas: t.id, p_alat_ok: ok, p_catatan: catatan.value })); lokal.tulis('kru-data', data); tampil(); }
      catch (e) { tombol.disabled = false; pesan.textContent = e.jaringan ? 'Belum ada sinyal. Coba lagi saat ada sinyal.' : e.message; }
    };
    const ya = el('button', { type: 'button', class: 'tombol utama' }, 'Semua alat kembali ke tas'), tidak = el('button', { type: 'button', class: 'tombol' }, 'Ada alat kurang/rusak');
    ya.onclick = () => kirim(true, ya); tidak.onclick = () => kirim(false, tidak);
    return el('details', { class: 'laporan' }, el('summary', {}, 'Selesai acara? Kirim laporan'),
      el('label', { for: `${id}-c` }, 'Masalah atau alat kurang (boleh kosong)'), catatan, el('div', { class: 'dua' }, ya, tidak), pesan);
  }

  // ---------- Absen ----------
  function posisi() {
    return new Promise((ok) => {
      if (!navigator.geolocation) return ok(null);
      navigator.geolocation.getCurrentPosition((p) => ok(p.coords), () => ok(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    });
  }
  async function sampai(t, tombol) {
    tombol.disabled = true; tombol.textContent = 'Membaca lokasi…';
    const c = await posisi();
    const q = antre().filter((a) => a.tugas !== t.id);
    q.push({ tugas: t.id, lat: c ? c.latitude : null, lng: c ? c.longitude : null, waktu: new Date().toISOString() }); // koordinat hanya dikirim, server menyimpan jaraknya saja
    lokal.tulis('kru-antre', q);
    await kirimAntre();
    tampil();
  }
  let mengirim = false;
  async function kirimAntre() {
    if (mengirim || !antre().length) return;
    mengirim = true;
    try {
      for (const a of antre()) {
        try {
          const r = await rpc('kru_sampai', { p_tugas: a.tugas, p_lat: a.lat, p_lng: a.lng, p_waktu: a.waktu });
          const t = data?.tugas.find((x) => x.id === a.tugas);
          if (t?.brief) Object.assign(t.brief, r);
          lokal.tulis('kru-data', data);
          lokal.tulis('kru-antre', antre().filter((x) => x.tugas !== a.tugas));
        } catch (err) {
          if (err.jaringan) { kabar('Sinyal lemah. Absen tersimpan di HP dan terkirim sendiri nanti.'); break; }
          lokal.tulis('kru-antre', antre().filter((x) => x.tugas !== a.tugas)); kabar(err.message);
        }
      }
    } finally { mengirim = false; }
  }

  async function segarkan() {
    try {
      data = await rpc('kru_saya', {});
      lokal.tulis('kru-data', data);
      kabar('');
    } catch (err) {
      if (!err.jaringan) { lokal.hapus('kru-data'); data = null; return layarKode(err.message); }
      kabar(data ? `Tanpa sinyal · menampilkan data tersimpan (${jam(data.sekarang)})` : err.message);
    }
    tampil();
  }

  $('#keluar').onclick = () => {
    if (!confirm('Keluar dari HP ini? Kode kru perlu dimasukkan lagi (juga untuk Cek Barang).')) return;
    for (const k of ['cb-kode', 'kru-data', 'kru-antre']) lokal.hapus(k);
    data = null; layarKode(); fokusIsi();
  };
  addEventListener('online', async () => { await kirimAntre(); segarkan(); });
  addEventListener('pageshow', (e) => { if (e.persisted) segarkan(); }); // tombol kembali HP: data jangan basi
  setInterval(() => { if (antre().length && !document.hidden) kirimAntre().then(tampil); }, 30000);

  if (!kode()) layarKode();
  else { if (data) tampil(); kirimAntre().then(segarkan); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
