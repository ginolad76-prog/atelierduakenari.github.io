// Tab "Isi undangan" di dasbor pemilik: semua isi undangan diatur dari HP, tanpa mengedit file.
// Kunci config sama dengan yang dibaca engine undangan (lihat produk/undangan-digital/README.md, "Bagian opsional").
// Foto dan musik diunggah ke bucket R2 publik "undangan/<slug>/" lewat r2-sign mode 'undangan'. Selama R2 publik belum
// disiapkan (r2-sign menjawab BELUM_SIAP atau versi lama), unggahan masuk ke Supabase Storage bucket "undangan" (supabase/penyimpanan.sql);
// foto diperkecil dulu di HP (maks. 1600 px, JPEG) supaya undangan tetap ringan.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.filter((k) => k !== '' && k != null)); return e; };
  const D = () => window.DK_DASBOR; // api, token, C, sedang(), simpanIsi(config)
  const KUTIPAN = [
    ['QS. Ar-Rum: 21', 'Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya, dan dijadikan-Nya di antaramu rasa kasih dan sayang.'],
    ['Kolose 3:14', 'Dan di atas semuanya itu: kenakanlah kasih, sebagai pengikat yang mempersatukan dan menyempurnakan.'],
    ['Markus 10:9', 'Karena itu, apa yang telah dipersatukan Allah, tidak boleh diceraikan manusia.'],
  ];
  let isi = {}, slug = '';
  // Guest groups (guests.grp) known for this event: { name, count }. Filled after the guest list loads; pickers redraw through segarKelompok.
  let kelompok = [], segarKelompok = [], segarRingkas = () => {}, segarLaci = () => {};
  const samaKelompok = (x, y) => String(x).trim().toLowerCase() === String(y).trim().toLowerCase();
  const tambahKelompok = (nama, n = 0) => { nama = String(nama || '').trim(); if (!nama) return; const k = kelompok.find((x) => samaKelompok(x.nama, nama)); if (k) k.n += n; else kelompok.push({ nama, n }); };
  function pilihKelompok(row) {
    const s = el('select', {}, new Option('Semua tamu', ''), new Option('Kelompok tertentu saja', 'pilih')), chip = el('div', { className: 'kelompok' });
    const baru = el('input', { type: 'text', maxLength: 40, placeholder: 'keluarga, teman, kantor' }), tambah = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Tambah kelompok' });
    const isiBaru = el('div', { className: 'kelompok-baru' }, el('label', {}, 'Kelompok lain', baru), tambah);
    const gambar = () => {
      s.value = Array.isArray(row.groups) ? 'pilih' : ''; chip.hidden = isiBaru.hidden = !s.value;
      chip.replaceChildren(...kelompok.map((k) => el('label', { className: 'centang' }, el('input', { type: 'checkbox', checked: (row.groups || []).some((g) => samaKelompok(g, k.nama)),
        onchange: (e) => { row.groups = (row.groups || []).filter((g) => !samaKelompok(g, k.nama)); if (e.target.checked) row.groups.push(k.nama); segarkan(); } }), `${k.nama} (${k.n ? `${k.n} tamu` : 'belum ada tamu'})`)));
    };
    s.onchange = () => { row.groups = s.value ? [] : undefined; segarkan(); };
    const masukkan = () => { const n = baru.value.trim(); if (!n) return; tambahKelompok(n); row.groups = [...(row.groups || []).filter((g) => !samaKelompok(g, n)), kelompok.find((k) => samaKelompok(k.nama, n)).nama]; baru.value = ''; segarkan(); };
    tambah.onclick = masukkan; baru.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); masukkan(); } };
    segarKelompok.push(gambar); gambar();
    return el('div', { className: 'pilih-kelompok' }, el('label', {}, 'Siapa yang melihat', s), chip, isiBaru);
  }
  const segarkan = () => { segarKelompok.forEach((f) => f()); segarRingkas(); segarLaci(); };
  const segarHasil = () => { segarRingkas(); segarLaci(); };
  // What each group will actually see, so a wrong tick is noticed before the invitation goes out.
  function ringkasKelompok() {
    const kotak = el('div', { className: 'ringkas-kelompok', role: 'status' });
    segarRingkas = () => {
      const dipakai = [...isi.schedule, ...isi.rundown].some((x) => Array.isArray(x.groups)); kotak.hidden = !dipakai; if (!dipakai) return;
      const lihat = (g) => window.DK_JADWAL({ schedule: isi.schedule.filter((x) => x.title), rundown: [] }, g).schedule.map((x) => x.title).join(', ') || 'tidak melihat jadwal apa pun';
      kotak.replaceChildren(el('p', { className: 'label', textContent: 'Yang dilihat tamu' }), el('ul', {}, ...kelompok.map((k) => el('li', {}, el('b', { textContent: k.nama }), `: ${lihat(k.nama)}`)),
        el('li', {}, el('b', { textContent: 'Tanpa kelompok atau link umum' }), `: ${lihat(null)}`)));
    };
    return kotak;
  }
  const R2_DOMAIN_SENDIRI = false;

  // ---------- upload ----------
  async function kecilkan(file, maks = 1600) {
    if (!file.type.startsWith('image/')) return { blob: file, w: 0, h: 0 };
    const img = await createImageBitmap(file);
    const skala = Math.min(1, maks / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * skala), height: Math.round(img.height * skala) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    return { blob, w: c.width, h: c.height };
  }
  const r2 = async (body) => {
    const { C, token } = D();
    return fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'undangan', slug, ...body }) });
  };
  // Upload to the public R2 bucket; null = R2 not set up yet (or r2-sign not redeployed), so the caller uses Supabase Storage.
  async function keR2(blob, jenis, ext) {
    const r = await r2({ op: 'put', jenis, ext, size: blob.size });
    const d = await r.json().catch(() => ({}));
    if (r.status === 404 || d.error === 'BELUM_SIAP' || d.error === 'BAD_MODE' || d.error === 'BAD_PRODUCT') return null;
    if (/\.r2\.dev\//.test(d.src || '')) return null; // r2.dev is blocked by Indonesian ISPs: guests would not see it; wait for a custom domain
    if (!r.ok) throw new Error(d.error === 'NOT_OWNER' ? 'Akun ini bukan pemilik acara ini.' : d.error === 'BAD_SIZE' ? 'File terlalu besar.' : d.error === 'BAD_TYPE' ? 'Jenis file tidak didukung.' : `Gagal menyiapkan unggahan (${d.error || r.status}).`);
    const up = await fetch(d.url, { method: 'PUT', headers: { 'Content-Type': d.headers['content-type'] }, body: blob });
    if (!up.ok) throw new Error(`Gagal mengunggah (HTTP ${up.status}).`);
    return d.src;
  }
  async function unggah(file, jenis = 'foto') {
    const { C, token } = D();
    const { blob, w, h } = jenis === 'foto' ? await kecilkan(file) : { blob: file, w: 0, h: 0 };
    if (blob.size > 8 * 1024 * 1024) throw new Error('File lebih dari 8 MB.');
    const ext = jenis === 'foto' ? 'jpg' : (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '');
    const src = await keR2(blob, jenis, ext);
    if (src) return { src, w, h };
    const path = `${slug}/${jenis}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const r = await fetch(`${C.SUPABASE_URL}/storage/v1/object/undangan/${path}`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': blob.type || file.type, 'x-upsert': 'false' }, body: blob });
    if (!r.ok) throw new Error(r.status === 400 || r.status === 404 ? 'Penyimpanan foto belum disiapkan: jalankan PERBARUI.sql dulu.' : `Gagal mengunggah (HTTP ${r.status}).`);
    return { src: `${C.SUPABASE_URL}/storage/v1/object/public/undangan/${path}`, w, h };
  }

  // One photo slot: preview + choose + remove. get/set read and write the value inside `isi`.
  function slotFoto(judul, get, set, alt) {
    const pratinjau = el('div', { className: 'slot-foto' });
    const status = el('p', { className: 'catatan', role: 'status' });
    const pilih = el('input', { type: 'file', accept: 'image/*', className: 'sembunyi' });
    const tombol = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Pilih foto' });
    const hapus = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Hapus' });
    const gambar = () => { const v = get(); pratinjau.replaceChildren(v?.src ? el('img', { src: v.src, alt: v.alt || alt, width: v.w || 300, height: v.h || 400 }) : el('span', { textContent: 'Belum ada foto' })); hapus.hidden = !v?.src; };
    tombol.onclick = () => pilih.click();
    pilih.onchange = async () => {
      const f = pilih.files[0]; if (!f) return;
      tombol.disabled = true; status.textContent = 'Mengunggah…';
      try { const x = await unggah(f); set({ src: x.src, alt, w: x.w, h: x.h }); status.textContent = 'Terunggah. Jangan lupa tekan Simpan.'; gambar(); segarkan(); }
      catch (err) { status.textContent = err.message; } finally { tombol.disabled = false; pilih.value = ''; }
    };
    hapus.onclick = () => { set(null); gambar(); status.textContent = 'Foto dilepas. Tekan Simpan.'; };
    gambar();
    return el('div', { className: 'blok-foto' }, el('p', { className: 'label', textContent: judul }), pratinjau, el('div', { className: 'tombol-baris' }, tombol, hapus), status, pilih);
  }

  // Editable list: each row is a small form; rows can be added, removed, and moved.
  function daftarIsi(rows, kolom, kosong, tambahLabel) {
    const wadah = el('div', { className: 'daftar-isi' });
    const gambar = () => {
      wadah.replaceChildren(...rows.map((row, i) => {
        const isian = kolom.map(([k, label, tipe = 'text', opsi]) => {
          if (tipe === 'pilih') { const s = el('select', {}, ...opsi.map(([v, t]) => new Option(t, v))); s.value = row[k] || opsi[0][0]; row[k] = s.value; s.onchange = () => { row[k] = s.value; }; return el('label', {}, label, s); }
          if (tipe === 'kelompok') return pilihKelompok(row);
          if (tipe === 'foto') return slotFoto(label, () => row[k], (v) => { row[k] = v; }, opsi || 'Foto');
          if (tipe === 'centang') return el('label', { className: 'centang' }, el('input', { type: 'checkbox', checked: !!row[k], onchange: (e) => { row[k] = e.target.checked; } }), ` ${label}`);
          const input = tipe === 'area' ? el('textarea', { value: row[k] ?? '', rows: 3 }) : el('input', { type: tipe, value: tipe === 'datetime-local' && row[k] ? row[k].slice(0, 16) : (row[k] ?? '') });
          input.oninput = () => { row[k] = tipe === 'datetime-local' && input.value ? `${input.value}:00+08:00` : input.value; };
          return el('label', {}, label, input);
        });
        const aksi = el('div', { className: 'tombol-baris' },
          el('button', { type: 'button', className: 'tombol kecil', textContent: 'Naik', disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; gambar(); } }),
          el('button', { type: 'button', className: 'tombol kecil', textContent: 'Turun', disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; gambar(); } }),
          el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Hapus', onclick: () => { rows.splice(i, 1); gambar(); } }));
        return el('div', { className: 'baris-isi' }, ...isian, aksi);
      }));
      if (!rows.length) wadah.append(el('p', { className: 'catatan', textContent: kosong }));
      wadah.append(el('button', { type: 'button', className: 'tombol kecil', textContent: tambahLabel, onclick: () => { rows.push(Object.fromEntries(kolom.filter(([, , t]) => t !== 'kelompok').map(([k]) => [k, '']))); gambar(); } }));
    };
    gambar();
    return wadah;
  }
  const bagian = (judul, ...isiBagian) => el('fieldset', { className: 'bagian-isi' }, el('legend', { textContent: judul }), ...isiBagian);
  // Satu laci = beberapa bagian yang dicari bersamaan. cek() memberi [nama bagian, terisi?] untuk keterangan di kepala laci.
  function laci(judul, cek, ...isiLaci) {
    const hitung = el('span', { className: 'laci-hitung' }), ket = el('small', {});
    const d = el('details', { className: 'laci' }, el('summary', {}, el('span', { className: 'laci-judul' }, el('b', { textContent: judul }), ket), hitung), ...isiLaci);
    d.segar = () => { const semua = cek(), kosong = semua.filter(([, ada]) => !ada).map(([n]) => n);
      hitung.textContent = `${semua.length - kosong.length} dari ${semua.length}`; hitung.classList.toggle('penuh', !kosong.length);
      ket.textContent = kosong.length ? `Belum diisi: ${kosong.join(', ')}` : 'Semua terisi'; };
    return d;
  }
  const kolomTeks = (label, get, set, tipe = 'text', bantu = '') => { const i = tipe === 'area' ? el('textarea', { value: get() || '', rows: 3 }) : el('input', { type: tipe, value: get() || '' }); i.oninput = () => set(i.value); return el('label', {}, label, i, bantu ? el('span', { className: 'catatan', textContent: bantu }) : ''); };

  // config.rsvp_tanya (bentuk dari chat Undangan): [{ id /^[a-z0-9_]{1,30}$/, label, tipe angka|pilihan|teks, pilihan?, wajib? }], maks 12.
  // id lama dipertahankan supaya jawaban yang sudah masuk tetap cocok; id baru dibuat dari pertanyaannya.
  function tanyaBersih(rows) {
    const dipakai = new Set();
    return rows.filter((q) => q.label?.trim()).slice(0, 12).map((q) => {
      let id = /^[a-z0-9_]{1,30}$/.test(q.id || '') ? q.id : (q.label.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 26) || 'tanya');
      for (let n = 2; dipakai.has(id); n++) id = `${id.slice(0, 26)}_${n}`;
      dipakai.add(id);
      const pilihan = q.tipe === 'pilihan' ? [...new Set(String(q.pilihan || '').split(',').map((p) => p.trim()).filter(Boolean))].slice(0, 20) : undefined;
      return { id, label: q.label.trim().slice(0, 120), tipe: pilihan?.length ? 'pilihan' : q.tipe === 'pilihan' ? 'teks' : q.tipe, ...(pilihan?.length ? { pilihan } : {}), ...(q.wajib ? { wajib: true } : {}) };
    });
  }

  // Lagu tanpa src dibuang; src harus https:// atau path di situs ini (aturan engine). Tanpa lagu = musik bawaan gaya.
  function musikBersih(m) {
    const asli = m.lagu.map((g, i) => ({ ...g, i, src: String(g.src || '').trim() })).filter((g) => /^(https:\/\/|\.\.\/|\/(?!\/))/.test(g.src)).slice(0, 3);
    const pertama = Math.max(0, asli.findIndex((g) => g.i === m.pertama));
    const lagu = asli.map((g) => {
      const mulai = Math.max(0, Math.floor(+g.mulai || 0));
      return { src: g.src, ...(g.judul?.trim() ? { judul: g.judul.trim().slice(0, 80) } : {}), ...(g.penyanyi?.trim() ? { penyanyi: g.penyanyi.trim().slice(0, 80) } : {}), ...(mulai ? { mulai } : {}) };
    });
    if (!lagu.length) return undefined;
    return { lagu, pertama, volume: Math.min(1, Math.max(0.05, +m.volume || 0.7)), otomatis: m.otomatis !== false };
  }

  // Old files still in Supabase Storage: one button copies them to R2 and points the invitation at the copies.
  function pindahR2(c) {
    // shortcut: hidden while R2 only has an r2.dev address (blocked in Indonesia); show again once a custom domain is set
    if (!R2_DOMAIN_SENDIRI || !JSON.stringify(c).includes('/storage/v1/object/public/undangan/')) return '';
    const status = el('p', { className: 'catatan', role: 'status' });
    const tombol = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Pindahkan ke R2' });
    tombol.onclick = async () => {
      tombol.disabled = true; status.textContent = 'Memindahkan…';
      try {
        const r = await r2({ op: 'pindah' }), d = await r.json().catch(() => ({}));
        if (d.error === 'BELUM_SIAP' || d.error === 'BAD_PRODUCT') throw new Error('R2 publik belum disiapkan. Ikuti langkah di produk/bersama/supabase/R2-UNDANGAN.md.');
        if (!r.ok) throw new Error(d.error === 'SALIN' ? `Gagal menyalin ${d.file}. Undangan tidak diubah; coba lagi.` : `Gagal (${d.error || r.status}).`);
        status.textContent = `Selesai: ${d.disalin} file disalin, ${d.diganti} alamat diganti. Halaman dimuat ulang…`;
        setTimeout(() => location.reload(), 1500);
      } catch (err) { status.textContent = err.message; tombol.disabled = false; }
    };
    return bagian('Penyimpanan',
      el('p', { className: 'catatan', textContent: 'Foto dan musik acara ini masih di penyimpanan lama (Supabase, gratis 1 GB). Pindahkan ke R2 (gratis 10 GB). File lama tidak dihapus.' }),
      tombol, status);
  }

  function muat(a) {
    slug = a.slug; kelompok = []; segarKelompok = [];
    const c = a.config || {};
    isi = {
      tanpa_foto: c.tanpa_foto === true,
      gambar_tema: { ...(c.gambar_tema || {}) },
      photos: { ...(c.photos || {}) },
      couple: [0, 1].map((i) => ({ full_name: '', parents: '', instagram: '', ...(c.couple?.[i] || {}) })),
      quote: { text: '', source: '', ...(c.quote || {}) },
      schedule: (c.schedule || []).map((s) => ({ ...s, groups: s.groups?.length ? [...s.groups] : undefined })),
      rundown: (c.rundown || []).map((r) => ({ ...r, groups: r.groups?.length ? [...r.groups] : undefined })),
      rsvp_tanya: (c.rsvp_tanya || []).map((q) => ({ ...q, pilihan: (q.pilihan || []).join(', ') })),
      amplop: c.amplop === true ? 'ya' : c.amplop === false ? 'tidak' : '',
      story: (c.story || []).map((s) => ({ ...s })),
      gallery: (c.gallery || []).map((g) => ({ ...g })),
      gift: (c.gift || []).map((g) => ({ ...g })),
      gift_address: { name: '', phone: '', address: '', ...(c.gift_address || {}) },
      qris: c.qris || null,
      dress_code: { text: '', colors: [], ...(c.dress_code || {}) },
      rules: (c.rules || []).map((t) => ({ t })),
      turut: (c.turut || []).map((t) => ({ t })),
      livestream: { url: '', label: '', note: '', ...(c.livestream || {}) },
      musik: { pertama: 0, volume: 0.7, otomatis: true, ...(c.musik || {}), lagu: (c.musik?.lagu || (c.music ? [{ src: c.music }] : [])).slice(0, 3).map((g) => ({ src: '', judul: '', penyanyi: '', mulai: '', ...g })) },
    };
    for (const x of [...isi.schedule, ...isi.rundown]) (x.groups || []).forEach((g) => tambahKelompok(g));
    D().api(`/rest/v1/guests?event_id=eq.${a.id}&select=grp&limit=2000`).then((r) => { if (slug !== a.slug) return; for (const g of r) tambahKelompok(g.grp, 1); segarkan(); }).catch(() => {});
    const nama = c.names || [];
    // Sampul khusus klien (skill 4A): satu gambar utuh dari Canva, hanya untuk tema yang mendukungnya.
    const tema = a.style || c.theme?.style || '';
    const sampulKhusus = ['jawa', 'bugis', 'komik'].includes(tema) ? bagian('Sampul khusus pasangan',
      el('p', { className: 'catatan', textContent: 'Desain sampul dari Canva yang dibuat khusus untuk pasangan ini. Ekspor sebagai satu gambar utuh (PNG atau JPG, tegak 9:16). Kosongkan untuk memakai lukisan bawaan tema.' }),
      slotFoto('Gambar sampul', () => (isi.gambar_tema.sampul ? { src: isi.gambar_tema.sampul } : null), (v) => { isi.gambar_tema.sampul = v?.src || undefined; }, `Sampul ${nama.join(' & ')}`),
      el('label', { className: 'centang' }, el('input', { type: 'checkbox', checked: isi.gambar_tema.sampul_ada_nama === true, onchange: (e) => { isi.gambar_tema.sampul_ada_nama = e.target.checked || undefined; } }), 'Nama pasangan sudah tertulis di gambar (nama tidak ditulis ulang di atasnya)')) : '';
    const tanpaFoto = el('input', { type: 'checkbox', checked: isi.tanpa_foto, onchange: (e) => { isi.tanpa_foto = e.target.checked; } });
    const kutipanPilih = el('select', {}, new Option('Pilih kutipan siap pakai…', ''), ...KUTIPAN.map(([s]) => new Option(s, s)));
    const kutipanTeks = el('textarea', { value: isi.quote.text, rows: 4, oninput: (e) => { isi.quote.text = e.target.value; } });
    const kutipanSumber = el('input', { value: isi.quote.source, oninput: (e) => { isi.quote.source = e.target.value; } });
    kutipanPilih.onchange = () => { const k = KUTIPAN.find(([s]) => s === kutipanPilih.value); if (k) { isi.quote = { source: k[0], text: k[1] }; kutipanTeks.value = k[1]; kutipanSumber.value = k[0]; } };
    const isiTemplateCerita = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Isi template 4 tahap' });
    const ceritaWadah = el('div');
    const gambarCerita = () => ceritaWadah.replaceChildren(daftarIsi(isi.story, [['date', 'Waktu (misalnya 2019)'], ['title', 'Judul'], ['text', 'Cerita', 'area'], ['photo', 'Foto cerita (opsional)', 'foto', 'Foto cerita']], 'Belum ada cerita.', '+ Tambah cerita'));
    isiTemplateCerita.onclick = () => { if (isi.story.length && !confirm('Ganti cerita yang ada dengan template?')) return; isi.story = [['Pertama bertemu'], ['Mulai dekat'], ['Lamaran'], ['Menikah']].map(([t]) => ({ date: '', title: t, text: '' })); gambarCerita(); };
    gambarCerita();

    const galeri = el('div', { className: 'galeri-isi' });
    const galeriStatus = el('p', { className: 'catatan', role: 'status' });
    const galeriPilih = el('input', { type: 'file', accept: 'image/*', multiple: true, className: 'sembunyi' });
    const gambarGaleri = () => galeri.replaceChildren(...isi.gallery.map((g, i) => el('div', { className: 'item-galeri' },
      el('img', { src: g.src, alt: g.alt || 'Foto galeri', width: g.w || 300, height: g.h || 300, loading: 'lazy' }),
      el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Hapus', ariaLabel: `Hapus foto galeri ${i + 1}`, onclick: () => { isi.gallery.splice(i, 1); gambarGaleri(); } }))));
    galeriPilih.onchange = async () => {
      const files = [...galeriPilih.files]; if (!files.length) return;
      for (const [i, f] of files.entries()) {
        galeriStatus.textContent = `Mengunggah ${i + 1} dari ${files.length}…`;
        try { const x = await unggah(f); isi.gallery.push({ src: x.src, alt: `Foto ${nama.join(' & ')}`, w: x.w, h: x.h }); gambarGaleri(); }
        catch (err) { galeriStatus.textContent = err.message; galeriPilih.value = ''; return; }
      }
      galeriStatus.textContent = 'Terunggah. Jangan lupa tekan Simpan.'; galeriPilih.value = ''; segarkan();
    };
    gambarGaleri();

    const warnaDress = el('div', { className: 'warna' });
    const gambarWarna = () => warnaDress.replaceChildren(...[0, 1, 2, 3, 4].map((i) => {
      const w = el('input', { type: 'color', value: isi.dress_code.colors[i] || '#d9cbb3', ariaLabel: `Warna dress code ${i + 1}` });
      const pakai = el('input', { type: 'checkbox', checked: !!isi.dress_code.colors[i], ariaLabel: `Pakai warna ${i + 1}` });
      const set = () => { const arr = [0, 1, 2, 3, 4].map((j) => (j === i ? (pakai.checked ? w.value : null) : isi.dress_code.colors[j] || null)); isi.dress_code.colors = arr.filter(Boolean); };
      w.oninput = () => { pakai.checked = true; set(); }; pakai.onchange = set;
      return el('label', { className: 'centang' }, pakai, w);
    }));
    gambarWarna();

    // config.musik (bentuk dari chat Undangan): { lagu: [{ src, judul?, penyanyi?, mulai? }] maks 3, pertama?, volume? 0.05..1, otomatis? }.
    const musikStatus = el('p', { className: 'catatan', role: 'status' });
    const musikDaftar = el('div', { className: 'daftar-isi' });
    const musikPilih = el('input', { type: 'file', accept: 'audio/mpeg,audio/mp4,.mp3,.m4a', className: 'sembunyi' });
    const laguPertama = el('select', { onchange: (e) => { isi.musik.pertama = +e.target.value; } });
    const volumeTeks = el('span', {});
    const volume = el('input', { type: 'range', min: 5, max: 100, step: 5, value: Math.round(isi.musik.volume * 100), ariaLabel: 'Volume awal',
      oninput: (e) => { isi.musik.volume = e.target.value / 100; volumeTeks.textContent = `${e.target.value}%`; } });
    volumeTeks.textContent = `${volume.value}%`;
    const otomatis = el('input', { type: 'checkbox', checked: isi.musik.otomatis, onchange: (e) => { isi.musik.otomatis = e.target.checked; } });
    let slotUnggah = -1;
    const gambarMusik = () => {
      const L = isi.musik.lagu;
      musikDaftar.replaceChildren(...L.map((g, i) => el('div', { className: 'baris-isi' },
        g.src ? el('audio', { controls: true, preload: 'none', src: g.src }) : el('p', { className: 'catatan', textContent: 'Belum ada file lagu.' }),
        el('div', { className: 'tombol-baris' },
          el('button', { type: 'button', className: 'tombol kecil', textContent: g.src ? 'Ganti file' : 'Unggah mp3/m4a', onclick: () => { slotUnggah = i; musikPilih.click(); } })),
        kolomTeks('Atau tempel link file lagu (https://…)', () => g.src, (v) => { g.src = v.trim(); }, 'text', 'Terisi sendiri setelah unggah. Link tempelan harus diawali https://'),
        kolomTeks('Judul lagu', () => g.judul, (v) => { g.judul = v; }),
        kolomTeks('Penyanyi', () => g.penyanyi, (v) => { g.penyanyi = v; }),
        kolomTeks('Mulai dari detik ke-', () => g.mulai, (v) => { g.mulai = v; }, 'number', 'Kosongkan untuk mulai dari awal'),
        el('div', { className: 'tombol-baris' }, el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Hapus lagu', onclick: () => { L.splice(i, 1); gambarMusik(); } })))));
      if (!L.length) musikDaftar.append(el('p', { className: 'catatan', textContent: 'Belum ada lagu. Tanpa lagu, undangan memakai musik bawaan gaya (kalau ada).' }));
      if (L.length < 3) musikDaftar.append(el('button', { type: 'button', className: 'tombol kecil', textContent: '+ Tambah lagu', onclick: () => { L.push({ src: '', judul: '', penyanyi: '', mulai: '' }); gambarMusik(); } }));
      if (isi.musik.pertama >= L.length) isi.musik.pertama = 0;
      laguPertama.replaceChildren(...L.map((g, i) => new Option(g.judul || `Lagu ${i + 1}`, i)));
      laguPertama.value = isi.musik.pertama; laguPertama.disabled = L.length < 2;
    };
    musikPilih.onchange = async () => {
      const f = musikPilih.files[0]; const g = isi.musik.lagu[slotUnggah]; if (!f || !g) return;
      musikStatus.textContent = 'Mengunggah lagu…';
      try { g.src = (await unggah(f, 'musik')).src; if (!g.judul) g.judul = f.name.replace(/\.[^.]+$/, '').slice(0, 60); musikStatus.textContent = 'Terunggah. Jangan lupa tekan Simpan.'; gambarMusik(); segarkan(); }
      catch (err) { musikStatus.textContent = err.message; } finally { musikPilih.value = ''; }
    };
    gambarMusik();

    const simpanTombol = el('button', { type: 'submit', className: 'tombol utama lebar', textContent: 'Simpan isi undangan' });
    const pesan = el('p', { className: 'catatan', role: 'status' });
    const ringkasJadwal = ringkasKelompok();
    const laciSemua = [
      laci('Mempelai & foto', () => [['nama lengkap', isi.couple.some((m) => m.full_name)], ['foto', isi.tanpa_foto || isi.photos.cover || isi.photos.hero || isi.gambar_tema.sampul], ['kutipan', isi.quote.text]],
      bagian('Mempelai', ...isi.couple.map((m, i) => el('div', { className: 'mempelai' },
        el('p', { className: 'label', textContent: nama[i] ? `Mempelai: ${nama[i]}` : `Mempelai ${i + 1}` }),
        kolomTeks('Nama lengkap (boleh dengan gelar)', () => m.full_name, (v) => { m.full_name = v; }),
        kolomTeks('Orang tua', () => m.parents, (v) => { m.parents = v; }, 'text', 'Contoh: Putri kedua Bapak Hadi & Ibu Ratna'),
        kolomTeks('Instagram (opsional)', () => m.instagram, (v) => { m.instagram = v; }, 'text', 'Tanpa @, misalnya sekarayu'),
        slotFoto('Foto', () => m.photo, (v) => { m.photo = v || undefined; }, m.full_name || `Mempelai ${i + 1}`)))),
      bagian('Foto',
        el('label', { className: 'centang' }, tanpaFoto, 'Undangan tanpa foto (ornamen dan monogram menggantikan foto)'),
        slotFoto('Foto sampul', () => isi.photos.cover, (v) => { isi.photos.cover = v || undefined; }, `Foto ${nama.join(' & ')}`),
        slotFoto('Foto pasangan (di halaman dalam)', () => isi.photos.hero, (v) => { isi.photos.hero = v || undefined; }, `Foto ${nama.join(' & ')}`)),
      sampulKhusus,
      bagian('Kutipan atau ayat', kutipanPilih, el('label', {}, 'Teks', kutipanTeks), el('label', {}, 'Sumber', kutipanSumber))),
      laci('Jadwal & tempat', () => [['jadwal', isi.schedule.some((x) => x.title)], ['susunan acara', isi.rundown.some((x) => x.title)], ['siaran langsung', isi.livestream.url]],
      bagian('Jadwal acara', daftarIsi(isi.schedule, [['title', 'Nama acara (Akad, Resepsi…)'], ['start', 'Mulai (WITA)', 'datetime-local'], ['end', 'Selesai (WITA)', 'datetime-local'], ['place', 'Tempat'], ['maps_query', 'Alamat untuk Google Maps'], ['notes', 'Petunjuk parkir/arah (opsional)', 'area'], ['groups', '', 'kelompok']], 'Belum ada jadwal.', '+ Tambah acara'), ringkasJadwal),
      bagian('Susunan acara', el('p', { className: 'catatan', textContent: 'Urutan kegiatan di hari H, tampil sebagai garis waktu di bawah jadwal. Kosongkan kalau tidak perlu.' }),
        daftarIsi(isi.rundown, [['time', 'Jam (misalnya 09.00)'], ['title', 'Kegiatan (Akad nikah, Panggih…)'], ['note', 'Keterangan singkat (opsional)'], ['groups', '', 'kelompok']], 'Belum ada susunan acara.', '+ Tambah kegiatan')),
      bagian('Siaran langsung',
        kolomTeks('Link (YouTube atau Instagram Live)', () => isi.livestream.url, (v) => { isi.livestream.url = v; }, 'url'),
        kolomTeks('Tulisan tombol', () => isi.livestream.label, (v) => { isi.livestream.label = v; }, 'text', 'Misalnya: Tonton akad secara langsung'),
        kolomTeks('Catatan', () => isi.livestream.note, (v) => { isi.livestream.note = v; }))),
      laci('Cerita, galeri & musik', () => [['cerita', isi.story.some((x) => x.title || x.text)], ['galeri', isi.gallery.length], ['musik', isi.musik.lagu.some((x) => x.src)]],
      bagian('Cerita cinta', isiTemplateCerita, ceritaWadah),
      bagian('Galeri', galeri, el('button', { type: 'button', className: 'tombol kecil', textContent: '+ Tambah foto', onclick: () => galeriPilih.click() }), galeriStatus, galeriPilih),
      bagian('Musik', el('p', { className: 'catatan', textContent: 'Sampai 3 lagu. Lagu diputar bergantian, lalu kembali ke lagu pertama.' }), musikDaftar,
        el('label', {}, 'Lagu pertama', laguPertama),
        el('label', {}, 'Volume awal ', volumeTeks, volume),
        el('label', { className: 'centang' }, otomatis, ' Putar otomatis setelah tamu membuka undangan'),
        musikStatus, musikPilih)),
      laci('Pesan untuk tamu', () => [['pertanyaan RSVP', isi.rsvp_tanya.some((x) => x.label)], ['dress code', isi.dress_code.text || isi.dress_code.colors.length], ['aturan', isi.rules.some((x) => x.t)], ['turut mengundang', isi.turut.some((x) => x.t)]],
      bagian('Pertanyaan RSVP tambahan', el('p', { className: 'catatan', textContent: 'Ditanyakan hanya kepada tamu yang hadir, misalnya pilihan menu, alergi, atau ukuran kaos. Paling banyak 12 pertanyaan.' }),
        daftarIsi(isi.rsvp_tanya, [['label', 'Pertanyaan'], ['tipe', 'Jenis jawaban', 'pilih', [['pilihan', 'Pilih salah satu'], ['angka', 'Angka'], ['teks', 'Isian bebas']]], ['pilihan', 'Pilihan jawaban, pisahkan dengan koma (untuk "Pilih salah satu")'], ['wajib', 'Wajib dijawab', 'centang']], 'Belum ada pertanyaan tambahan.', '+ Tambah pertanyaan')),
      bagian('Dress code', kolomTeks('Keterangan', () => isi.dress_code.text, (v) => { isi.dress_code.text = v; }, 'area'), el('p', { className: 'label', textContent: 'Contoh warna (centang yang dipakai)' }), warnaDress),
      bagian('Mohon diperhatikan', daftarIsi(isi.rules, [['t', 'Aturan']], 'Belum ada aturan.', '+ Tambah aturan')),
      bagian('Turut mengundang', el('p', { className: 'catatan', textContent: 'Keluarga besar yang ikut mengundang, tampil di bagian penutup. Satu baris satu nama, maksimal 30.' }),
        daftarIsi(isi.turut, [['t', 'Nama']], 'Belum ada nama.', '+ Tambah nama'))),
      laci('Amplop & kado', () => [['rekening', isi.gift.some((x) => x.number)], ['alamat kado', isi.gift_address.address], ['QRIS', isi.qris]],
      bagian('Amplop digital & kado',
        el('label', {}, 'Tampilkan amplop', (() => { const s = el('select', {}, new Option('Ikuti jenis acara', ''), new Option('Tampilkan', 'ya'), new Option('Sembunyikan', 'tidak')); s.value = isi.amplop; s.onchange = () => { isi.amplop = s.value; }; return s; })(),
          el('span', { className: 'catatan', textContent: 'Bawaannya amplop tampil, kecuali acara perusahaan dan komunitas.' })),
        daftarIsi(isi.gift, [['bank', 'Bank / e-wallet'], ['holder', 'Atas nama'], ['number', 'Nomor rekening']], 'Belum ada rekening. Bagian amplop tidak tampil.', '+ Tambah rekening'),
        el('p', { className: 'label', textContent: 'Alamat kirim kado (opsional)' }),
        kolomTeks('Nama penerima', () => isi.gift_address.name, (v) => { isi.gift_address.name = v; }),
        kolomTeks('Telepon penerima', () => isi.gift_address.phone, (v) => { isi.gift_address.phone = v; }, 'tel'),
        kolomTeks('Alamat lengkap', () => isi.gift_address.address, (v) => { isi.gift_address.address = v; }, 'area'),
        slotFoto('Gambar QRIS (opsional)', () => isi.qris, (v) => { isi.qris = v; }, 'Kode QRIS untuk tanda kasih'))),
    ];
    const form = el('form', { className: 'isi-form' }, ...laciSemua, el('div', { className: 'bilah-simpan' }, pesan, simpanTombol));
    let tersimpan = JSON.stringify(isi);
    segarLaci = () => { laciSemua.forEach((d) => d.segar()); const berubah = JSON.stringify(isi) !== tersimpan; form.classList.toggle('berubah', berubah); if (berubah) pesan.textContent = 'Ada ubahan yang belum disimpan.'; };
    form.addEventListener('input', segarHasil); form.addEventListener('change', segarHasil); form.addEventListener('click', () => setTimeout(segarHasil));
    // Isian salah di laci tertutup tidak bisa difokus browser: buka dulu lacinya.
    form.addEventListener('invalid', (e) => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
    segarkan();
    form.onsubmit = async (e) => {
      e.preventDefault();
      // "certain groups" with nothing ticked would otherwise be saved as "everyone"
      const kosong = [...isi.schedule, ...isi.rundown].find((x) => Array.isArray(x.groups) && !x.groups.length && (x.title || x.start));
      if (kosong) { pesan.textContent = `Belum tersimpan: centang dulu kelompok yang boleh melihat "${kosong.title || 'acara ini'}", atau pilih "Semua tamu".`; return; }
      const dikirim = JSON.stringify(isi); simpanTombol.disabled = true; pesan.textContent = 'Menyimpan…';
      try {
        const bersih = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)));
        const live = bersih(isi.livestream), alamat = bersih(isi.gift_address), dress = bersih(isi.dress_code);
        await D().simpanIsi({
          tanpa_foto: isi.tanpa_foto,
          photos: bersih(isi.photos),
          gambar_tema: Object.keys(bersih(isi.gambar_tema)).length ? bersih(isi.gambar_tema) : undefined,
          couple: isi.couple.map((m) => bersih(m)).filter((m) => m.full_name),
          quote: isi.quote.text ? bersih(isi.quote) : undefined,
          schedule: isi.schedule.filter((s) => s.title || s.start).map(bersih),
          rundown: isi.rundown.filter((r) => r.title).map(bersih),
          rsvp_tanya: tanyaBersih(isi.rsvp_tanya),
          amplop: isi.amplop === 'ya' ? true : isi.amplop === 'tidak' ? false : undefined,
          story: isi.story.filter((s) => s.title || s.text).map(bersih),
          gallery: isi.gallery,
          gift: isi.gift.filter((g) => g.number).map(bersih),
          gift_address: alamat.address ? alamat : undefined,
          qris: isi.qris || undefined,
          dress_code: dress.text || dress.colors ? dress : undefined,
          rules: isi.rules.map((r) => r.t).filter(Boolean),
          turut: isi.turut.map((r) => r.t).filter(Boolean),
          livestream: live.url ? live : undefined,
          musik: musikBersih(isi.musik),
          music: undefined,
        });
        tersimpan = dikirim; segarLaci(); if (!form.classList.contains('berubah')) pesan.textContent = 'Tersimpan. Buka undangan untuk melihat hasilnya.';
      } catch (err) { pesan.textContent = `Gagal menyimpan: ${err.message}`; } finally { simpanTombol.disabled = false; }
    };
    $('#isi-undangan').replaceChildren(el('div', { className: 'baris-judul' }, el('h2', { textContent: 'Isi undangan' }),
      el('a', { className: 'tombol kecil', href: new URL(`../undangan-digital/u/?e=${encodeURIComponent(slug)}`, location.href).href, target: '_blank', rel: 'noopener', textContent: 'Lihat undangan' })), form, pindahR2(c));
  }
  window.DK_ISI = { muat, unggahUntuk: (untuk, file) => { slug = untuk; return unggah(file); } };
})();
