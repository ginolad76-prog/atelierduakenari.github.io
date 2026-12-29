// Kuis Pengantin · HP kru (?e=<slug>). Satu tombol besar memajukan kuis; clicker presentasi (→, PageDown, spasi) sama dengan tombol.
// Kode kuis dibuat pemilik di dasbor (tab Kuis), disimpan di HP/laptop ini. Laptop TV yang pernah membuka halaman ini
// juga bisa memakai clicker langsung di layar TV kuis (kode yang sama, alamat situs yang sama).
(() => {
  'use strict';
  const K = window.KUIS, { el, lokal } = K, $ = (s) => document.querySelector(s);
  const main = $('#isi'), sinyal = $('#sinyal'), simpan = `kuis-kunci:${K.slug}`;
  let st = null, sibuk = false, juara = null, kunciTampil = '';
  const kode = () => lokal.baca(simpan, '');

  function formKode(galatTeks = '') {
    const inp = el('input', { id: 'kode', maxlength: '40', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'Contoh: ab12cd34…' });
    const galat = el('p', { class: 'galat', role: 'alert' }, galatTeks);
    main.replaceChildren(el('form', { class: 'kartu dk-pintu', on: { submit: async (e) => {
      e.preventDefault();
      const k = inp.value.trim().toLowerCase();
      if (k.length < 6) { galat.textContent = 'Kode kuis 8 huruf/angka. Mintakan ke pemilik.'; return; }
      lokal.tulis(simpan, k);
      try { await K.rpc('kuis_juara', { p_kunci: k }); kunciTampil = ''; await muat(); }
      catch (er) { lokal.hapus(simpan); galat.textContent = er.jaringan ? er.message : 'Kode kuis salah. Cek lagi ke pemilik (dasbor → acara → Kuis).'; }
    } } },
      el('h1', {}, 'Masuk sebagai kru kuis'),
      el('label', { for: 'kode' }, 'Kode kuis'), inp, galat,
      el('button', { class: 'tombol utama', type: 'submit' }, 'Masuk')));
    inp.focus();
  }

  // Label tombol = apa yang akan terjadi di TV.
  function label() {
    if (!st.siap) return 'Soal belum diisi';
    return { tutup: 'Tampilkan QR kuis di TV', tunggu: 'Mulai soal 1', soal: 'Tutup jawaban, lihat skor',
      kunci: st.soal_ke < st.total ? `Lanjut ke soal ${st.soal_ke + 1}` : 'Umumkan juara', juara: 'Selesai, kembali ke Digicam', selesai: 'Kuis selesai' }[st.tahap];
  }
  const KEADAAN = { tutup: 'TV menampilkan Digicam', tunggu: 'TV menampilkan QR kuis', soal: 'Soal sedang dijawab', kunci: 'TV menampilkan kunci jawaban & 5 besar', juara: 'TV menampilkan juara', selesai: 'Kuis sudah selesai' };

  async function maju() {
    if (sibuk || !st || st.tahap === 'selesai' || !st.siap) return;
    sibuk = true; const b = $('#maju'); if (b) { b.disabled = true; b.textContent = 'Memproses…'; }
    try { st = await K.rpc('kuis_maju', { p_kunci: kode(), p_dari: `${st.tahap}:${st.soal_ke}` }); sinyal.hidden = true; navigator.vibrate?.(20); }
    catch (e) { sinyal.textContent = e.jaringan ? 'Sinyal putus. Tekan lagi setelah sinyal kembali (soal tidak akan terlewat).' : e.message; sinyal.hidden = false; }
    sibuk = false; kunciTampil = ''; tampil();
  }
  async function ulang() {
    if (!confirm('Mulai ulang kuis dari awal? Semua peserta dan skor dihapus, TV kembali ke Digicam.')) return;
    try { st = await K.rpc('kuis_ulang', { p_kunci: kode() }); juara = null; kunciTampil = ''; tampil(); }
    catch (e) { sinyal.textContent = e.message; sinyal.hidden = false; }
  }

  function tampil() {
    const k = [st.tahap, st.soal_ke, st.peserta, st.dijawab, sibuk, (juara || []).length].join(':');
    if (k !== kunciTampil) {
      kunciTampil = k;
      const isi = [el('p', { class: 'keadaan', role: 'status', 'aria-live': 'polite' }, KEADAAN[st.tahap]),
        el('div', { class: 'angka' }, el('span', {}, el('b', {}, String(st.peserta)), 'peserta'),
          st.soal_ke ? el('span', {}, el('b', {}, `${st.soal_ke}/${st.total}`), 'soal') : el('span', {}, el('b', {}, String(st.total)), 'soal'),
          st.dijawab != null && el('span', {}, el('b', {}, String(st.dijawab)), 'sudah jawab'))];
      if (st.soal) isi.push(el('p', { class: 'tengah' }, st.soal.teks), el('p', { class: 'jam', id: 'jam' }));
      isi.push(el('button', { id: 'maju', class: 'tombol utama maju', type: 'button', disabled: sibuk || st.tahap === 'selesai' || !st.siap, on: { click: maju } }, sibuk ? 'Memproses…' : label()));
      if (juara?.length) isi.push(el('section', { class: 'kartu' }, el('h1', {}, 'Juara (cocokkan kode di HP)'),
        el('ol', { class: 'daftar' }, juara.map((j) => el('li', {}, `${j.nama} · ${j.skor.toLocaleString('id-ID')} poin`, el('span', { class: 'kode-kecil' }, j.kode))))));
      isi.push(el('p', { class: 'kecil' }, 'Clicker presentasi: tombol kanan = tombol besar di atas.'),
        el('div', { class: 'baris' },
          el('button', { class: 'tombol', type: 'button', on: { click: ulang } }, 'Mulai ulang dari awal'),
          el('button', { class: 'tombol', type: 'button', on: { click: () => { lokal.hapus(simpan); formKode(); } } }, 'Ganti kode')));
      main.replaceChildren(el('section', { class: 'kartu' }, ...isi));
    }
    const jam = $('#jam');
    if (jam && st.tahap === 'soal') { const w = K.waktu(st); jam.textContent = w.baca > 0 ? 'Tamu membaca soal…' : w.sisa > 0 ? `${Math.ceil(w.sisa)} detik lagi` : 'Waktu habis, tekan tombol untuk lihat skor'; }
  }
  setInterval(() => { if (st && kode()) tampil(); }, 500);

  async function muat() {
    if (!kode()) return formKode();
    try {
      st = await K.rpc('kuis_status', {});
      if (!st) { main.replaceChildren(el('section', { class: 'kartu tengah' }, el('h1', {}, 'Kuis tidak aktif'), el('p', {}, 'Acara ini belum memakai paket Kuis Pengantin. Cek dasbor pemilik.'))); return; }
      if ((st.tahap === 'juara' || st.tahap === 'selesai') && !juara) juara = await K.rpc('kuis_juara', { p_kunci: kode() });
      if (st.tahap !== 'juara' && st.tahap !== 'selesai') juara = null;
      if (!sibuk) { sinyal.hidden = !window.DK_SITUS?.tutup('kuis-pengantin'); if (!sinyal.hidden) sinyal.textContent = 'Kuis Pengantin sedang ditutup sementara oleh pemilik. TV kembali ke layar biasa.'; }
      tampil();
    } catch (e) {
      if (!e.jaringan && /kode/i.test(e.message)) { lokal.hapus(simpan); return formKode('Kode kuis sudah diganti. Minta kode baru ke pemilik.'); }
      sinyal.textContent = e.jaringan ? 'Sinyal lemah. Mencoba lagi…' : e.message; sinyal.hidden = false;
    }
  }
  document.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key) && !/INPUT|BUTTON|TEXTAREA/.test(e.target.tagName) && st && kode()) { e.preventDefault(); maju(); }
  });
  muat();
  setInterval(() => { if (!document.hidden && !sibuk) muat(); }, 1500);
})();
