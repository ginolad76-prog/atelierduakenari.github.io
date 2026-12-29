// Kuis Pengantin · HP tamu (?e=<slug>). Soal dibaca di TV; di HP hanya tombol jawaban besar (warna + bentuk + teks).
// Alur: nama (sekali, diisi otomatis bila tamu pernah memakai layanan lain) → tunggu → jawab → benar/belum + peringkat → juara.
// Sinyal buruk: jawaban dikirim ulang otomatis selama waktu soal belum habis; tampilan menunggu kabar server, bukan menebak.
(() => {
  'use strict';
  const K = window.KUIS, { el, lokal, BENTUK } = K, $ = (s) => document.querySelector(s);
  const main = $('#isi'), sinyal = $('#sinyal');
  const ingat = window.DK_TAMU?.baca(K.slug) || {};
  let sesi = lokal.baca('kuis-sesi', '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(sesi)) { sesi = crypto.randomUUID?.() || `s-${Date.now()}-${Math.random().toString(36).slice(2)}-x`; lokal.tulis('kuis-sesi', sesi); }
  const kunciNama = `kuis-nama:${K.slug}`;
  let st = null, kunciTampil = '', kirim = null, ubahNama = false, gagalBeruntun = 0;

  const layar = (...anak) => { main.replaceChildren(...anak); };
  const gambar = () => el('img', { class: 'piala', src: 'piala.webp', alt: '', width: '900', height: '473' });
  const pesan = (judul, isi, ...lain) => layar(el('section', { class: 'kartu tengah' }, gambar(), el('h1', {}, judul), isi && el('p', {}, isi), ...lain));

  // ---------- nama ----------
  function formNama() {
    const inp = el('input', { id: 'nama', name: 'nama', maxlength: '30', autocomplete: 'given-name', enterkeyhint: 'go', required: true,
      value: lokal.baca(kunciNama, '') || ingat.nama || '', placeholder: 'Contoh: Budi, atau Meja 3…' });
    const galat = el('p', { class: 'galat', role: 'alert' });
    const f = el('form', { class: 'kartu', on: { submit: async (e) => {
      e.preventDefault();
      const nm = inp.value.trim();
      if (!nm) { galat.textContent = 'Tulis nama dulu, supaya skor kalian muncul di TV.'; inp.focus(); return; }
      const b = f.querySelector('button'); b.disabled = true; b.textContent = 'Masuk…';
      try {
        const r = await K.rpc('kuis_gabung', { p_sesi: sesi, p_nama: nm });
        lokal.tulis(kunciNama, r.nama); window.DK_TAMU?.catat(K.slug, { nama: r.nama });
        ubahNama = false; kunciTampil = ''; await muat();
      } catch (er) { galat.textContent = er.message; b.disabled = false; b.textContent = 'Ikut kuis'; }
    } } },
      gambar(), el('h1', {}, 'Ikut kuis'),
      el('label', { for: 'nama' }, 'Nama yang tampil di TV'),
      inp,
      el('p', { class: 'kecil' }, 'Satu HP boleh dipakai satu meja, misalnya "Meja 3".'),
      galat,
      el('button', { class: 'tombol utama', type: 'submit' }, 'Ikut kuis'));
    layar(f);
    if (!inp.value) inp.focus();
  }

  // ---------- tampilan per tahap ----------
  const tombolGanti = () => el('button', { class: 'teks', type: 'button', on: { click: () => { ubahNama = true; formNama(); } } }, 'Ganti nama');
  const tandaSaya = () => el('p', { class: 'saya' }, 'Kalian: ', el('b', {}, st.saya.nama), ' · ', tombolGanti());

  function tampil() {
    if (ubahNama) return;
    if (!st) return window.DK_GAGAL($('#isi'), { rumah: true, judul: 'Kuis tidak ditemukan', ket: 'Pindai lagi QR kuis di layar TV, atau tanyakan ke kru Dua Kenari.' });
    if (!st.saya) return formNama();
    const s = st.saya, kunci = [st.tahap, st.soal_ke, s.pilih, s.benar, st.tahap === 'kunci' || st.tahap === 'juara' || st.tahap === 'selesai' ? s.peringkat : ''].join(':');
    // Selama soal berjalan server sudah menghitung poin soal ini: jangan diperbarui, supaya jawaban benar tidak bocor sebelum kunci dibuka.
    if (st.tahap !== 'soal') { $('#skor').hidden = !s.skor; $('#skor').textContent = `${s.skor.toLocaleString('id-ID')} poin`; }
    if (kunci === kunciTampil) return;
    kunciTampil = kunci;
    if (st.tahap === 'tutup') return pesan('Kalian sudah terdaftar', 'Kuis belum dimulai. Saat MC memanggil, soal muncul di layar TV dan tombol jawaban muncul di sini.', tandaSaya());
    if (st.tahap === 'tunggu') return pesan('Siap-siap!', `Soal pertama segera tampil di TV. ${st.peserta} tamu sudah ikut.`, tandaSaya());
    if (st.tahap === 'soal') return soal();
    if (st.tahap === 'kunci') {
      const b = s.benar;
      return layar(el('section', { class: `kartu tengah hasil ${b ? 'benar' : 'salah'}` },
        el('p', { class: 'besar' }, b ? 'Benar!' : s.pilih == null ? 'Tidak menjawab' : 'Belum tepat'),
        el('p', {}, b ? 'Jawaban kalian tepat.' : `Jawaban yang benar: ${BENTUK[st.benar].ikon} ${st.soal.pilihan[st.benar]}`),
        el('p', { class: 'peringkat' }, `Peringkat kalian: ${s.peringkat} dari ${st.peserta}`),
        el('p', { class: 'kecil' }, 'Soal berikutnya tampil di TV.')));
    }
    // juara / selesai
    const juara = (st.juara || []).length && s.peringkat <= st.juara.length && s.skor > 0;
    return layar(el('section', { class: `kartu tengah hasil ${juara ? 'juara' : ''}` },
      gambar(), el('h1', {}, juara ? `Kalian juara ${s.peringkat}!` : 'Kuis selesai'),
      juara ? el('p', {}, 'Tunjukkan layar ini ke kru Dua Kenari untuk mengambil hadiah.') : el('p', {}, `Peringkat akhir kalian: ${s.peringkat} dari ${st.peserta}. Terima kasih sudah ikut!`),
      juara && el('p', { class: 'kode', 'aria-label': `Kode juara ${s.kode.split('').join(' ')}` }, s.kode),
      el('p', { class: 'kecil' }, `${s.nama} · ${s.skor.toLocaleString('id-ID')} poin`)));
  }

  // Soal: 3 detik "lihat TV", lalu tombol. Setelah ditekan: terkunci (tidak bisa ganti), menunggu kunci jawaban.
  function soal() {
    const s = st.saya, n = st.soal.pilihan.length;
    const atas = el('p', { class: 'nomor' }, `Soal ${st.soal_ke} dari ${st.total}`);
    const jam = el('p', { class: 'jam', id: 'jam', role: 'timer', 'aria-live': 'off' });
    if (s.pilih != null || kirim) {
      const p = s.pilih ?? kirim.pilih;
      return layar(el('section', { class: 'kartu tengah' }, atas,
        el('div', { class: `terpilih ${BENTUK[p].kelas}` }, el('span', { class: 'ikon', 'aria-hidden': 'true' }, BENTUK[p].ikon), st.soal.pilihan[p]),
        el('p', { role: 'status', 'aria-live': 'polite' }, s.pilih != null ? 'Jawaban terkirim. Tunggu kunci jawaban di TV.' : 'Mengirim jawaban…'), jam));
    }
    const tombol = st.soal.pilihan.map((t, i) => el('button', { type: 'button', class: `jawab ${BENTUK[i].kelas}`, 'data-i': i, disabled: true,
      'aria-label': `${BENTUK[i].nama}: ${t}`, on: { click: () => jawab(i) } }, el('span', { class: 'ikon', 'aria-hidden': 'true' }, BENTUK[i].ikon), el('span', {}, t)));
    layar(el('section', { class: 'soal' }, atas,
      el('p', { class: 'baca', id: 'baca', role: 'status', 'aria-live': 'polite' }, 'Baca soalnya di layar TV…'),
      el('div', { class: `pilihan n${n}` }, tombol), jam));
    detak();
  }

  // Kirim jawaban; sinyal putus = coba lagi tiap 1,5 dtk selama waktu soal masih ada (server memakai jamnya sendiri).
  async function jawab(i) {
    if (kirim || st.saya.pilih != null) return;
    navigator.vibrate?.(30);
    kirim = { pilih: i, ke: st.soal_ke }; kunciTampil = ''; soal();
    while (kirim) {
      try {
        const r = await K.rpc('kuis_jawab', { p_sesi: sesi, p_soal_ke: kirim.ke, p_pilih: kirim.pilih });
        if (st.soal_ke === kirim.ke) st.saya.pilih = r.pilih;
        kirim = null;
      } catch (e) {
        if (!e.jaringan || K.waktu(st).sisa < -2) { kirim = null; sinyal.textContent = e.message; sinyal.hidden = false; break; }
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    }
    kunciTampil = ''; tampil();
  }

  // Hitung mundur (jam server). Tombol aktif setelah 3 detik baca.
  function detak() {
    if (st?.tahap !== 'soal') return;
    const w = K.waktu(st), jam = $('#jam'), baca = $('#baca');
    if (jam) jam.textContent = w.baca > 0 ? '' : w.sisa > 0 ? `${Math.ceil(w.sisa)} detik lagi` : 'Waktu habis';
    if (baca) {
      const buka = w.baca <= 0 && w.sisa > -2;
      baca.textContent = w.baca > 0 ? `Baca soalnya di layar TV… ${Math.ceil(w.baca)}` : buka ? 'Pilih jawaban kalian' : 'Waktu habis';
      for (const b of document.querySelectorAll('.jawab')) b.disabled = !buka;
    }
  }
  setInterval(detak, 250);

  // ---------- ambil keadaan ----------
  async function muat() {
    try {
      st = await K.rpc('kuis_status', { p_sesi: sesi });
      gagalBeruntun = 0; if (!kirim) sinyal.hidden = true;
    } catch (e) {
      gagalBeruntun++;
      sinyal.textContent = e.jaringan ? 'Sinyal lemah. Kuis tetap tersambung begitu sinyal kembali.' : e.message; sinyal.hidden = false;
      if (st === null && !e.jaringan) return window.DK_GAGAL($('#isi'), { rumah: true, judul: 'Kuis belum bisa dibuka', ket: 'Sebentar ya, lalu coba lagi. Kalau tetap begini, tanyakan ke kru Dua Kenari.', ulang: true });
      if (st === null) return;
    }
    tampil();
  }
  (async () => {
    const ev = await K.acara();
    if (ev?.theme?.layar && window.DK_TEMA) { window.DK_TEMA.terapkan({ motif: ev.style, ...ev.theme }); document.documentElement.classList.add('bertema'); } // tanpa pilihan pelanggan: warna Dua Kenari
    if (ev) { $('#judul').textContent = `Kuis ${K.nama(ev)}`; document.title = `Kuis · ${K.nama(ev)}`; }
    await muat();
    // Tanya server tiap 2 dtk (tiap 5 dtk saat sinyal putus), lebih jarang saat kuis tutup atau halaman di latar.
    const ulang = () => setTimeout(async () => { if (!document.hidden) await muat(); ulang(); },
      gagalBeruntun ? 5000 : st?.tahap === 'tutup' || st?.tahap === 'selesai' ? 6000 : 2000);
    ulang();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) muat(); });
  })();
})();
