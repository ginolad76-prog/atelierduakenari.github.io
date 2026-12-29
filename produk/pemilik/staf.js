// Akun > Staf (pemilik mengatur manajer/admin), tab "Riwayat" per acara (+ Kembalikan), dan tanda ubahan 24 jam di beranda.
// Semua lewat fungsi server di supabase/staf.sql (peran diperiksa di server). Teks dari server hanya lewat textContent.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR;
  const rpc = (f, isi = {}) => D().api(`/rest/v1/rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const PERAN = { manajer: 'Manajer', admin: 'Admin', pemilik: 'Pemilik', pengantin: 'Pengantin', sistem: 'Sistem' };

  // ---------- Akun > Staf ----------
  let staf = [];
  async function akun() {
    const ul = $('#akun-staf');
    try { staf = await rpc('staf_daftar'); } catch (e) { ul.replaceChildren(el('li', { className: 'catatan', textContent: `Daftar staf belum bisa dimuat: ${e.message}` })); return; }
    gambarStaf();
  }
  function gambarStaf() {
    const klien = D().daftarAcara().filter((a) => D().jenis(a) === 'klien' && a.status !== 'archived');
    const ul = $('#akun-staf');
    if (!staf.length) { ul.replaceChildren(el('li', { className: 'catatan', textContent: 'Belum ada staf.' })); return; }
    ul.replaceChildren(...staf.map((s) => {
      const li = el('li', { className: `staf${s.dicabut ? ' dicabut' : ''}` }); li.dataset.staf = s.user_id;
      li.append(el('p', { className: 'staf-nama' }, el('b', { textContent: s.nama || s.email }), el('span', { className: 'meta', textContent: ` ${PERAN[s.peran] || s.peran}${s.nama ? ` · ${s.email}` : ''}` })));
      if (s.dicabut) { li.append(el('p', { className: 'catatan', textContent: 'Dicabut: akun ini tidak bisa membuka dasbor lagi.' })); return li; }
      if (s.peran === 'manajer') {
        const c = el('input', { type: 'checkbox', checked: !!s.uang_nyala });
        c.onchange = () => ubah(c, () => rpc('staf_ubah', { p_user: s.user_id, p_peran: s.peran, p_uang: c.checked }));
        li.append(el('label', { className: 'staf-uang centang' }, c, ' Boleh lihat uang'));
      } else {
        li.append(el('p', { className: 'label', textContent: 'Acara yang boleh dibuka' }),
          el('div', { className: 'staf-acara' }, klien.length ? klien.map((a) => {
            const c = el('input', { type: 'checkbox', checked: (s.acara || []).includes(a.id) });
            c.onchange = () => ubah(c, () => rpc('staf_tugaskan', { p_user: s.user_id, p_event: a.id, p_nyala: c.checked }));
            return el('label', { className: 'centang' }, c, ` ${D().nama(a)}`);
          }) : el('p', { className: 'catatan', textContent: 'Belum ada acara klien.' })));
      }
      const cabut = el('button', { type: 'button', className: 'tombol staf-cabut', textContent: 'Cabut akses' });
      cabut.onclick = async () => {
        if (!confirm(`Cabut akses ${s.nama || s.email}? Akun ini langsung tidak bisa membuka dasbor.`)) return;
        cabut.disabled = true;
        try { await rpc('staf_cabut', { p_user: s.user_id }); await akun(); } catch (e) { cabut.disabled = false; alert(e.message); }
      };
      li.append(el('div', { className: 'tombol-baris' }, cabut));
      return li;
    }));
  }
  async function ubah(kotak, kirim) { // sakelar & centang: kirim langsung; gagal = kembali ke posisi lama
    kotak.disabled = true;
    try { await kirim(); staf = await rpc('staf_daftar'); } catch (e) { kotak.checked = !kotak.checked; alert(e.message); }
    kotak.disabled = false;
  }
  $('#staf-tambah').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target, tombol = f.querySelector('button[type=submit]'), pesan = $('#staf-pesan');
    pesan.textContent = ''; tombol.disabled = true;
    try {
      await rpc('staf_tambah', { p_email: $('#staf-email').value.trim(), p_peran: $('#staf-peran').value, p_nama: $('#staf-nama').value.trim() });
      f.reset(); await akun();
    } catch (e) { pesan.textContent = e.message; }
    tombol.disabled = false;
  };

  // ---------- Riwayat ----------
  const BAGIAN = { names: 'Nama pengantin', date: 'Tanggal acara', city: 'Kota', schedule: 'Jadwal acara', rundown: 'Susunan acara', theme: 'Warna & tema',
    photos: 'Foto', gallery: 'Galeri', story: 'Cerita', music: 'Lagu', vinyl: 'Lagu Acara', gift: 'Amplop digital', gift_address: 'Alamat kado', qris: 'QRIS', paket: 'Paket layanan',
    pintu: 'Pintu tamu', videos: 'Video', livestream: 'Siaran langsung', parents: 'Orang tua',
    couple: 'Mempelai', quote: 'Kutipan', dress_code: 'Dress code', rules: 'Mohon diperhatikan', turut: 'Turut mengundang', musik: 'Lagu', rsvp_tanya: 'Pertanyaan RSVP',
    amplop: 'Sakelar amplop', bagian_mati: 'Bagian yang disembunyikan', kalimat: 'Kalimat undangan', closing: 'Kalimat penutup', film: 'Film pembuka', gambar_tema: 'Gambar sampul', tanpa_foto: 'Tanpa foto', jenis: 'Jenis acara', label: 'Judul undangan' };
  const STATUS = { draft: 'Draf', live: 'Aktif', archived: 'Arsip' };
  const pendek = (v, bagian) => {
    if (v == null) return '(kosong)';
    if (bagian === 'status') return STATUS[v] || String(v);
    if (bagian === 'tamu') return v.name || '(tanpa nama)';
    if (bagian === 'config.names' && Array.isArray(v)) return v.filter(Boolean).join(' & ');
    const t = typeof v === 'string' ? v : Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join(', ') : Array.isArray(v) ? `${v.length} baris` : 'isi diubah';
    return t.length > 80 ? `${t.slice(0, 79)}…` : t;
  };
  const judul = (r) => r.bagian === 'tamu' ? `Tamu ${(r.sesudah || r.sebelum)?.name || ''} ${!r.sebelum ? 'ditambah' : !r.sesudah ? 'dihapus' : 'diubah'}`.replace(/\s+/g, ' ')
    : r.bagian === 'status' ? 'Status acara' : r.bagian === 'style' ? 'Tema undangan' : BAGIAN[r.bagian.replace(/^config\./, '')] || r.bagian.replace(/^config\./, '');
  // Isi yang akan tertimpa kalau baris ini dikembalikan. Untuk tamu hanya kolom yang berubah di baris itu; null = tidak ada yang tertimpa.
  const KOLOM = { name: 'Nama', phone: 'Nomor WhatsApp', grp: 'Kelompok', max_pax: 'Batas orang', code: 'Link', sent_at: 'Waktu kirim' };
  const kunciUrut = (v) => JSON.stringify(v ?? null, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const sama = (a, b) => kunciUrut(a) === kunciUrut(b);
  function banding(r) {
    if (r.bagian === 'tamu' && r.sebelum && r.sesudah && r.sekarang) return Object.keys(r.sebelum).filter((k) => !sama(r.sebelum[k], r.sesudah[k]))
      .map((k) => ({ nama: KOLOM[k] || k, sebelum: r.sebelum[k], sesudah: r.sesudah[k], sekarang: r.sekarang[k], teks: k !== 'code' && k !== 'sent_at' }));
    return [{ nama: r.bagian === 'tamu' ? '' : judul(r), sebelum: r.sebelum, sesudah: r.sesudah, sekarang: r.sekarang, teks: r.bagian !== 'tamu' }];
  }
  const temaBerubah = (r) => r.bagian === 'style' && r.sekarang?.theme !== undefined; // server mengirim {style, theme} bila warnanya sudah diubah lagi
  function peringatan(r) {
    if (r.bagian === 'tamu' && (!r.sebelum || !r.sekarang)) return [];   // batal tambah / munculkan lagi: tidak ada isi yang tertimpa
    if (temaBerubah(r)) return ['Warna tema sudah diubah lagi sesudah ini. Kalau dikembalikan, tema dan warnanya kembali ke isi sebelumnya.'];
    return banding(r).filter((u) => u.sekarang != null && !sama(u.sekarang, u.sesudah) && !sama(u.sekarang, u.sebelum)).map((u) => {
      const kini = pendek(u.sekarang, r.bagian === 'tamu' ? '' : r.bagian), lama = pendek(u.sebelum, r.bagian === 'tamu' ? '' : r.bagian);
      return !u.teks || kini === lama || kini === 'isi diubah' ? `${u.nama} sudah diubah lagi sesudah ini. Kalau dikembalikan, ubahan yang lebih baru tertimpa.`
        : `${u.nama} sekarang ${kini}. Kalau dikembalikan, jadi ${lama}.`;
    });
  }
  const kapan = (t) => {
    const d = new Date(t), m = (Date.now() - d) / 60000;
    if (m < 1) return 'baru saja';
    if (m < 60) return `${Math.floor(m)} menit lalu`;
    if (m < 1440) return `${Math.floor(m / 60)} jam lalu`;
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  };
  const siapa = (r) => { // "Rani (manajer)"; kalau nama = perannya sendiri cukup "Pengantin"
    const peran = PERAN[r.oleh_jenis] || r.oleh_jenis || '';
    return !r.oleh_nama || r.oleh_nama.toLowerCase() === String(r.oleh_jenis).toLowerCase() ? peran || 'Tanpa nama' : `${r.oleh_nama} (${peran.toLowerCase()})`;
  };
  async function riwayat(a) {
    const kotak = $('#riwayat-acara');
    kotak.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat riwayat…' }));
    let isi;
    try { isi = await rpc('riwayat_daftar', { p_event: a.id }); } catch (e) { kotak.replaceChildren(el('p', { className: 'catatan', role: 'alert', textContent: `Riwayat belum bisa dimuat: ${e.message}` })); return; }
    const kepala = window.DK_JELAS('Kembalikan = pakai isi sebelumnya', 'Semua ubahan isi acara dan daftar tamu tercatat di sini, oleh siapa pun. Mengembalikan juga tercatat, jadi bisa dibatalkan lagi.');
    if (!isi.length) { kotak.replaceChildren(kepala, el('p', { className: 'catatan', textContent: 'Belum ada ubahan.' })); return; }
    kotak.replaceChildren(kepala, el('ol', { className: 'riwayat' }, isi.map((r) => {
      const li = el('li'); li.dataset.riwayat = r.id;
      const tamu = r.bagian === 'tamu', nama = (r.sesudah || r.sebelum)?.name || 'tamu ini', timpa = peringatan(r);
      const sudah = 'sekarang' in r && banding(r).every((u) => sama(u.sekarang, u.sebelum)), batalTambah = tamu && !r.sebelum;
      const kembali = el('button', { type: 'button', className: 'tombol riwayat-kembali', textContent: batalTambah ? 'Sembunyikan tamu' : tamu && !r.sesudah ? 'Munculkan lagi' : timpa.length ? 'Tetap kembalikan' : 'Kembalikan' });
      kembali.onclick = async () => {
        const tanya = batalTambah ? `Sembunyikan ${nama} dari daftar tamu? Link undangannya berhenti dulu. RSVP, kehadiran, dan catatan hadiahnya ikut tersembunyi, dan muncul lagi lewat Riwayat.`
          : tamu && !r.sesudah ? `Munculkan ${nama} lagi di daftar tamu? Jawaban yang tersimpan ikut kembali.`
          : timpa.length ? `${timpa.join('\n')}\n\nLanjutkan?` : `Kembalikan "${judul(r)}" ke isi sebelumnya? Ubahan ini ikut tercatat dan bisa dibatalkan.`;
        if (!confirm(tanya)) return;
        kembali.disabled = true;
        try { await rpc('riwayat_kembalikan', { p_id: r.id, p_sekarang: r.sekarang ?? null }); await D().segarkanAcara?.(); await riwayat(a); }
        catch (e) { kembali.disabled = false; alert(e.message); if (/sudah diubah lagi/.test(e.message)) riwayat(a); }
      };
      li.append(
        el('p', { className: 'riwayat-judul' }, el('b', { textContent: judul(r) }), r.dikembalikan_dari ? el('span', { className: 'tanda', textContent: ' Dikembalikan' }) : ''),
        ...(tamu ? (r.sebelum && r.sesudah ? banding({ ...r, sekarang: r.sekarang || {} }).filter((u) => u.teks).map((u) => el('p', { className: 'riwayat-isi' }, `${u.nama}: `, el('s', { textContent: pendek(u.sebelum, '') }), ' → ', el('span', { textContent: pendek(u.sesudah, '') }))) : []) : [el('p', { className: 'riwayat-isi' }, el('s', { textContent: pendek(r.sebelum, r.bagian) }), ' → ', el('span', { textContent: pendek(r.sesudah, r.bagian) }))]),
        el('p', { className: 'meta', textContent: `${siapa(r)} · ${kapan(r.dibuat)}` }),
        ...timpa.map((t) => el('p', { className: 'riwayat-timpa', textContent: t })),
        sudah ? el('p', { className: 'catatan', textContent: batalTambah ? 'Sudah disembunyikan' : 'Isinya sudah kembali' }) : kembali);
      return li;
    })));
  }

  // ---------- Beranda: ubahan oleh staf / pengantin dalam 24 jam terakhir ----------
  async function beranda() {
    const kotak = $('#riwayat-baru');
    // shortcut: satu panggilan per acara klien aktif (maks 12 terdekat); ganti ke satu fungsi ringkasan bila acara aktif > 12
    const klien = D().daftarAcara().filter((a) => D().jenis(a) === 'klien' && a.status !== 'archived').slice(0, 12);
    const batas = Date.now() - 864e5;
    const hasil = await Promise.all(klien.map((a) => rpc('riwayat_daftar', { p_event: a.id })
      .then((r) => [a, r.filter((x) => x.oleh_jenis !== 'pemilik' && new Date(x.dibuat) >= batas).length], () => [a, 0])));
    const ada = hasil.filter(([, n]) => n);
    kotak.hidden = !ada.length;
    if (!ada.length) return;
    kotak.replaceChildren(el('h2', { textContent: 'Ubahan baru (24 jam)' }), el('ul', { className: 'daftar' }, ada.map(([a, n]) =>
      el('li', {}, el('a', { href: `#acara/${a.slug}/riwayat`, className: 'tombol' }, `${D().nama(a)}: ${n} ubahan oleh staf atau pengantin`)))));
  }

  window.DK_STAF = { akun, riwayat, beranda };
})();
