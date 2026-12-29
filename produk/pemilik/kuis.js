// Tab "Kuis" di dasbor pemilik: isi 5–10 soal (2–4 pilihan, tandai yang benar), jumlah juara, kode kuis untuk kru,
// keadaan kuis & juara. Data: kuis_soal, kuis_sesi (RLS: hanya pemilik). Halaman tamu/kru/TV: produk/kuis-pengantin/.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR;
  const rest = (p, opt) => D().api(`/rest/v1/${p}`, opt);
  const rpc = (f, isi) => rest(`rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const IKON = ['▲ Merah', '◆ Biru', '● Kuning', '■ Hijau'];
  const TAHAP = { tutup: 'Belum dibuka (TV menampilkan Digicam)', tunggu: 'Terbuka: TV menampilkan QR kuis', soal: 'Sedang berjalan', kunci: 'Sedang berjalan', juara: 'Menampilkan juara', selesai: 'Selesai' };
  const link = (p) => new URL(`../kuis-pengantin/${p}`, location.href).href;
  // 10 contoh soal: nama pengantin diambil dari acara; pemilik tinggal menandai jawaban yang benar bersama pengantin.
  const contoh = (A, B) => [
    [`Di mana ${A} dan ${B} pertama kali bertemu?`, ['Sekolah atau kampus', 'Tempat kerja', 'Acara teman', 'Media sosial']],
    ['Siapa yang lebih dulu menyapa?', [A, B]],
    ['Siapa yang lebih sering datang terlambat?', [A, B]],
    ['Berapa lama mereka saling kenal sebelum menikah?', ['Kurang dari 1 tahun', '1–3 tahun', '3–5 tahun', 'Lebih dari 5 tahun']],
    ['Siapa yang lebih jago memasak?', [A, B]],
    ['Makanan favorit mereka saat kencan?', ['Bakso', 'Mi ayam', 'Sate', 'Seafood']],
    ['Siapa yang lebih dulu bilang sayang?', [A, B]],
    ['Di mana kencan pertama mereka?', ['Kafe', 'Bioskop', 'Tepian sungai', 'Rumah makan']],
    ['Siapa yang paling suka difoto?', [A, B]],
    ['Siapa yang lebih cepat minta maaf kalau bertengkar?', [A, B]],
  ].map(([teks, pilihan]) => ({ teks, pilihan, benar: 0 }));

  let a = null, soal = [], sesi = null, st = null, kodeBaru = '';
  const aktif = () => !!(a.config?.paket?.['kuis-pengantin'] || a.config?.is_sample);
  const berjalan = () => ['soal', 'kunci'].includes(st?.tahap);

  async function muat(acara) {
    a = acara; kodeBaru = '';
    const wadah = $('#kuis-acara');
    if (!aktif()) { wadah.replaceChildren(el('section', { className: 'kartu' }, el('h2', { textContent: 'Kuis Pengantin' }), window.DK_KOSONG('jelas-kuis', 'Belum dinyalakan untuk acara ini', 'Tamu menebak soal tentang pengantin dari HP, juaranya tampil di TV.', el('a', { className: 'tombol', href: `#acara/${acara.slug}/atur`, textContent: 'Nyalakan di Atur acara' })))); return; }
    wadah.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat kuis…' }));
    try {
      [soal, [sesi = null], st] = await Promise.all([
        rest(`kuis_soal?event_id=eq.${a.id}&select=teks,pilihan,benar&order=urut.asc`),
        rest(`kuis_sesi?event_id=eq.${a.id}&select=tahap,soal_ke,kuota_juara`),
        rpc('kuis_status', { p_slug: a.slug }),
      ]);
    } catch (err) {
      wadah.replaceChildren(el('p', { className: 'catatan', textContent: /kuis_/.test(err.message) ? 'Fitur Kuis Pengantin belum dipasang di database. Jalankan supabase/JALANKAN-DI-USAHA.sql terbaru.' : `Gagal memuat kuis: ${err.message}` }));
      return;
    }
    gambar();
  }
  function gambar() { $('#kuis-acara').replaceChildren(kartuJalan(), kartuSoal()); }

  // ---------- keadaan, kode kru, link, juara ----------
  function kartuJalan() {
    const kuota = el('input', { type: 'number', min: 1, max: 10, value: sesi?.kuota_juara || 3, inputMode: 'numeric', id: 'kuis-kuota' });
    const simpanKuota = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Simpan jumlah juara' });
    const info = el('p', { className: 'catatan', role: 'status' });
    simpanKuota.onclick = async () => {
      const n = Math.min(10, Math.max(1, parseInt(kuota.value, 10) || 3));
      simpanKuota.disabled = true;
      try {
        const r = await rest(`kuis_sesi?event_id=eq.${a.id}&select=event_id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ kuota_juara: n }) });
        if (!r?.length) await rest('kuis_sesi?select=event_id', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ event_id: a.id, kuota_juara: n }) });
        sesi = { ...(sesi || {}), kuota_juara: n }; info.textContent = `Tersimpan: ${n} juara. Siapkan ${n} hadiah dan catat biayanya sebagai biaya promo acara.`;
      } catch (e) { info.textContent = `Gagal menyimpan: ${e.message}`; }
      simpanKuota.disabled = false;
    };
    const kodeBtn = el('button', { type: 'button', className: 'tombol kecil utama', textContent: kodeBaru ? 'Ganti kode lagi' : 'Buat kode kuis untuk kru' });
    kodeBtn.onclick = async () => {
      if (!kodeBaru && sesi && !confirm('Kode lama (kalau ada) tidak berlaku lagi. Buat kode baru?')) return;
      kodeBtn.disabled = true;
      try { kodeBaru = await rpc('kuis_kunci_baru', { p_slug: a.slug }); sesi = sesi || { kuota_juara: 3 }; gambar(); }
      catch (e) { info.textContent = `Gagal membuat kode: ${e.message}`; kodeBtn.disabled = false; }
    };
    const waTeks = () => `Kuis ${(a.config?.names || []).join(' & ')}\nHP kru: ${link(`kru/?e=${a.slug}`)}\nKode kuis: ${kodeBaru}\nLayar TV: ${link(`tv/?e=${a.slug}`)}\n(Kalau TV memakai Digicam, kuis tampil otomatis di TV Digicam.)`;
    const juara = el('div');
    if (st && ['juara', 'selesai'].includes(st.tahap)) rpc('kuis_juara', { p_slug: a.slug, p_kunci: null }).then((j) => juara.replaceChildren(el('h3', { textContent: 'Juara' }),
      el('ol', {}, j.map((x) => el('li', { textContent: `${x.nama} · ${x.skor.toLocaleString('id-ID')} poin · kode ${x.kode}` }))))).catch(() => {});
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Jalannya kuis' }),
      el('p', {}, el('b', { textContent: TAHAP[st?.tahap || 'tutup'] }), ` · ${st?.peserta ?? 0} peserta · ${soal.length} soal`),
      juara,
      el('label', { htmlFor: 'kuis-kuota', textContent: 'Jumlah juara (hadiah)' }), el('div', { className: 'tombol-baris' }, kuota, simpanKuota),
      kodeBaru
        ? el('div', { className: 'catatan' }, 'Kode kuis untuk kru (hanya tampil sekali): ', el('b', { textContent: kodeBaru, style: 'font-size:1.3em;letter-spacing:.1em' }), ' ',
            el('a', { className: 'tombol kecil', href: `https://wa.me/?text=${encodeURIComponent(waTeks())}`, target: '_blank', rel: 'noopener', textContent: 'Kirim ke kru lewat WA' }))
        : null,
      el('div', { className: 'tombol-baris' }, kodeBtn),
      info,
      el('p', { className: 'catatan' }, 'Layar TV: ', el('a', { href: link(`tv/?e=${a.slug}`), target: '_blank', textContent: 'buka' }),
        ' · HP kru: ', el('a', { href: link(`kru/?e=${a.slug}`), target: '_blank', textContent: 'buka' }),
        ' · HP tamu: ', el('a', { href: link(`?e=${a.slug}`), target: '_blank', textContent: 'buka' })),
      window.DK_JELAS('Uji dengan 2 HP sebelum acara', 'Sekitar 10 menit sebelum acara. Sesudahnya tekan "Mulai ulang dari awal" di HP kru supaya skor uji terhapus.'));
  }

  // ---------- soal ----------
  function kartuSoal() {
    const daftar = el('ol', { className: 'daftar' });
    const galat = el('p', { className: 'catatan galat-kecil', role: 'alert' });
    const baris = (s, i) => {
      const pil = [0, 1, 2, 3].map((j) => el('div', { className: 'tombol-baris' },
        el('input', { type: 'radio', name: `benar-${i}`, value: j, checked: s.benar === j, ariaLabel: `Jawaban benar: pilihan ${IKON[j]}` }),
        el('input', { type: 'text', maxLength: 40, value: s.pilihan[j] || '', placeholder: j < 2 ? `Pilihan ${IKON[j]} (wajib)…` : `Pilihan ${IKON[j]} (boleh kosong)…`, ariaLabel: `Pilihan ${IKON[j]}` })));
      const hapus = el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Hapus soal' });
      hapus.onclick = () => { soal = baca(); soal.splice(i, 1); gambarSoal(); };
      return el('li', { className: 'baris-tamu' },
        el('textarea', { rows: 2, maxLength: 140, value: s.teks, placeholder: 'Tulis soal…', ariaLabel: `Soal ${i + 1}` }),
        el('fieldset', {}, el('legend', { textContent: 'Pilihan (bulatan = jawaban benar)' }), pil), hapus);
    };
    // Baca isian di layar → daftar soal (pilihan kosong dibuang, tanda "benar" ikut bergeser).
    const baca = () => [...daftar.children].map((li) => {
      const t = li.querySelector('textarea').value.trim();
      const isi = [...li.querySelectorAll('fieldset .tombol-baris')].map((r) => ({ teks: r.querySelector('input[type=text]').value.trim(), benar: r.querySelector('input[type=radio]').checked }));
      const ada = isi.filter((x) => x.teks);
      return { teks: t, pilihan: ada.map((x) => x.teks), benar: Math.max(0, ada.findIndex((x) => x.benar)) };
    });
    const gambarSoal = () => {
      daftar.replaceChildren(...soal.map(baris));
      tambah.disabled = soal.length >= 10; isiContoh.hidden = soal.length > 0;
    };
    const tambah = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Tambah soal' });
    tambah.onclick = () => { soal = baca(); soal.push({ teks: '', pilihan: ['', ''], benar: 0 }); gambarSoal(); daftar.lastElementChild?.querySelector('textarea').focus(); };
    const isiContoh = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Isi 10 contoh soal' });
    isiContoh.onclick = () => { const n = a.config?.names || []; soal = contoh(n[0] || 'Mempelai wanita', n[1] || 'Mempelai pria'); gambarSoal(); galat.textContent = 'Contoh terisi. Tandai jawaban yang benar bersama pengantin, lalu simpan.'; };
    const simpan = el('button', { type: 'button', className: 'tombol utama', textContent: 'Simpan soal' });
    simpan.onclick = async () => {
      const s = baca();
      const salah = s.findIndex((x) => x.teks.length < 3 || x.pilihan.length < 2);
      if (salah >= 0) { galat.textContent = `Soal ${salah + 1}: tulis soalnya dan minimal 2 pilihan.`; return; }
      if (s.length > 10) { galat.textContent = 'Maksimal 10 soal.'; return; }
      if (berjalan() && !confirm('Kuis sedang berjalan. Mengubah soal sekarang bisa mengacaukan soal yang tampil di TV. Tetap simpan?')) return;
      simpan.disabled = true; galat.textContent = '';
      try {
        await rest(`kuis_soal?event_id=eq.${a.id}`, { method: 'DELETE' });
        if (s.length) await rest('kuis_soal?select=id', { method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify(s.map((x, i) => ({ event_id: a.id, urut: i + 1, teks: x.teks, pilihan: x.pilihan, benar: x.benar }))) });
        soal = s; galat.textContent = `Tersimpan: ${s.length} soal.`;
      } catch (e) { galat.textContent = `Gagal menyimpan: ${e.message}`; }
      simpan.disabled = false;
    };
    const k = el('section', { className: 'kartu' }, el('h2', { textContent: 'Soal kuis' }),
      el('p', { className: 'catatan', textContent: 'Isi 5–10 soal singkat, tiap soal 2–4 pilihan.' }),
      daftar, el('div', { className: 'tombol-baris' }, tambah, isiContoh), galat, simpan);
    gambarSoal();
    return k;
  }

  window.DK_KUIS = { muat };
})();
