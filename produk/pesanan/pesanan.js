// Halaman pembayaran klien Atelier Dua Kenari: pesanan/#t=<token>. Token di bagian # supaya tidak terkirim ke server mana pun.
// Isi: status tanggal (ditahan/terkunci/lunas), tagihan (invoice bernomor), kirim bukti transfer, kuitansi, rekening, aturan batal.
// Data dari server hanya ditulis lewat textContent. Keamanan di server (supabase/pesanan.sql, fungsi pesanan_klien & bayar_bukti).
(() => {
  'use strict';
  const C = window.UNDANGAN_CONFIG || {};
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
  const rp = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
  const tgl = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00+08:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Makassar' }) : '');
  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
  const main = $('#isi');
  let d = null, sudahMuncul = false, adaTamu = false, kq = null;   // kq: kuesioner_klien (sakelar + isian), null bila fitur belum dipasang
  const MAWAR = '../undangan-digital/hiasan/kepala-jambon.webp';

  async function rpc(fn, args) {
    if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) throw new Error('Halaman belum tersambung ke server.');
    let r;
    try {
      r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', cache: 'no-store',
        headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    } catch { throw new Error('Sinyal putus. Periksa internet lalu coba lagi.'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.message || `Server sibuk (${r.status}). Coba lagi sebentar.`);
    return j;
  }

  const sisaTagihan = (t) => Math.max(0, t.jumlah - t.masuk);
  const menunggu = (t) => t.bayar.some((b) => b.status === 'menunggu');
  function statusTagihan(t) {
    if (sisaTagihan(t) === 0) return ['Lunas', 'ok'];
    if (menunggu(t)) return ['Bukti sedang dicek', 'tunggu'];
    if (d.status === 'batal') return ['Dibatalkan', '']; // tidak menagih pesanan yang sudah batal
    if (t.masuk > 0) return [`Kurang ${rp(sisaTagihan(t))}`, 'telat'];
    const lewat = new Date(`${t.jatuh_tempo}T23:59:59+08:00`) < new Date();
    return [lewat ? `Lewat jatuh tempo ${tgl(t.jatuh_tempo)}` : `Bayar sebelum ${tgl(t.jatuh_tempo)}`, lewat ? 'telat' : ''];
  }
  function judulStatus() {
    if (d.status === 'batal') return ['Pesanan dibatalkan', 'Ada pertanyaan soal pengembalian uang? Hubungi Atelier Dua Kenari, kami bantu jelaskan.'];
    if (d.status === 'lunas') return ['Semua tagihan lunas', 'Terima kasih sudah mempercayakan hari kalian pada kami. Sampai jumpa di hari bahagia.'];
    if (d.status === 'terkunci') return ['Tanggal acara sudah terkunci', `DP sudah kami terima, jadi ${tgl(d.tanggal)} kini khusus untuk kalian.`];
    return ['Tanggal masih ditahan', `Kami tahan ${tgl(d.tanggal)} untuk kalian sampai ${tgl(d.ditahan_sampai)}. Begitu DP masuk, tanggal itu terkunci.`];
  }

  // ---------- dokumen cetak: invoice per tagihan, kuitansi per pembayaran yang cocok ----------
  function cetak(jenis, t, b) {
    const doc = $('#cetak');
    const baris = (k, v) => el('tr', {}, el('th', { scope: 'row' }, k), el('td', {}, v));
    const isi = jenis === 'invoice'
      ? [el('h1', {}, 'Invoice'), el('p', { class: 'nomor' }, t.nomor),
         el('table', {}, baris('Kepada', d.klien), baris('Acara', `${d.acara} · ${tgl(d.tanggal)}`), baris('Tanggal invoice', tgl(t.dibuat)), baris('Jatuh tempo', tgl(t.jatuh_tempo))),
         el('table', { class: 'rincian' }, el('tr', {}, el('th', {}, 'Rincian'), el('th', { class: 'kanan' }, 'Jumlah')),
           el('tr', {}, el('td', {}, t.judul), el('td', { class: 'kanan' }, rp(t.jumlah))),
           t.masuk > 0 && el('tr', {}, el('td', {}, 'Sudah dibayar'), el('td', { class: 'kanan' }, `− ${rp(t.masuk)}`)),
           el('tr', { class: 'total' }, el('td', {}, 'Sisa tagihan'), el('td', { class: 'kanan' }, rp(sisaTagihan(t))))),
         d.rekening && el('p', {}, el('b', {}, 'Transfer ke: '), d.rekening),
         el('p', { class: 'kecil' }, el('b', {}, 'Aturan batal & pindah tanggal: '), d.aturan_batal)]
      : [el('h1', {}, 'Kuitansi'), el('p', { class: 'nomor' }, b.kuitansi),
         el('table', {}, baris('Telah terima dari', d.klien), baris('Sejumlah', rp(b.jumlah)), baris('Untuk', `${t.judul} (${t.nomor})`),
           baris('Acara', `${d.acara} · ${tgl(d.tanggal)}`), baris('Cara bayar', b.cara), baris('Tanggal', tgl(b.tanggal))),
         el('p', { class: 'kecil' }, 'Kuitansi ini dibuat otomatis setelah pembayaran dicek Atelier Dua Kenari.')];
    doc.replaceChildren(...[el('div', { class: 'kop' }, el('span', { class: 'dk' }, 'dk'), el('div', {}, el('b', {}, 'Atelier Dua Kenari'), el('small', {}, 'Samarinda · kenari.dkandco.id'))),
      d.contoh && el('p', { class: 'contoh' }, 'CONTOH: aturan pembayaran belum dipastikan, dokumen ini belum berlaku.'),
      ...isi,
      el('div', { class: 'tanpa-cetak tombol-baris' },
        el('button', { class: 'tombol utama', type: 'button', on: { click: () => print() } }, 'Simpan PDF / cetak'),
        el('button', { class: 'tombol', type: 'button', on: { click: tutupCetak } }, 'Kembali'))].filter(Boolean));
    doc.hidden = false; main.hidden = true; document.body.classList.add('mode-cetak'); scrollTo(0, 0);
  }
  function tutupCetak() { $('#cetak').hidden = true; main.hidden = false; document.body.classList.remove('mode-cetak'); }

  // ---------- kirim bukti: foto diperkecil di HP (maks 1280 px, JPEG) supaya cepat di sinyal lemah ----------
  async function kecilkan(file) {
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) throw new Error('Foto tidak bisa dibuka. Pilih foto JPG/PNG atau tangkapan layar.');
    const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.8, 0.65, 0.5]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 780000) return u.split(',')[1]; }
    throw new Error('Foto terlalu besar. Coba tangkapan layar bukti transfer.');
  }
  function formBukti(t) {
    const id = `b-${t.id}`;
    const jumlah = el('input', { id: `${id}-j`, inputmode: 'numeric', autocomplete: 'off', value: sisaTagihan(t).toLocaleString('id-ID'), required: true });
    const foto = el('input', { id: `${id}-f`, type: 'file', accept: 'image/*', required: true });
    const pesan = el('p', { class: 'pesan', role: 'status', 'aria-live': 'polite' });
    const kirim = el('button', { class: 'tombol utama', type: 'submit' }, 'Kirim bukti');
    return el('form', { class: 'bukti', on: { submit: async (e) => {
      e.preventDefault();
      const n = parseInt(jumlah.value.replace(/\D/g, ''), 10);
      if (!n) { pesan.textContent = 'Isi jumlah yang kalian transfer.'; jumlah.focus(); return; }
      if (!foto.files[0]) { pesan.textContent = 'Pilih foto atau tangkapan layar bukti transfer.'; return; }
      kirim.disabled = true; kirim.textContent = 'Mengirim…'; pesan.textContent = '';
      try {
        await rpc('bayar_bukti', { p_token: token, p_tagihan: t.id, p_jumlah: n, p_foto: await kecilkan(foto.files[0]) });
        await muat(); $('#pesan-umum').textContent = 'Bukti terkirim. Kami cek dan kabari lewat WhatsApp; kuitansi muncul di halaman ini.';
      } catch (er) { pesan.textContent = er.message; kirim.disabled = false; kirim.textContent = 'Kirim bukti'; }
    } } },
      el('label', { for: `${id}-j` }, 'Jumlah yang ditransfer (Rp)'), jumlah,
      el('label', { for: `${id}-f` }, 'Foto bukti transfer'), el('p', { class: 'petunjuk' }, 'Tangkapan layar dari m-banking atau aplikasi QRIS juga boleh.'), foto, pesan, kirim);
  }


  // ---------- portal acara (sakelar portal_aktif) + kuesioner klien (sakelar kuesioner_aktif) ----------
  const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
  const hariLagi = () => Math.round((new Date(`${String(d.tanggal).slice(0, 10)}T00:00:00Z`) - new Date(`${hariIni()}T00:00:00Z`)) / 864e5);
  const dataLengkap = () => !!(kq?.isi?.gedung && kq.isi.jam_mulai && kq.isi.narahubung_nama);
  function kartuPortal() {
    const h = hariLagi();
    const L = [
      ['Bayar DP supaya tanggal terkunci', d.status === 'terkunci' || d.status === 'lunas'],
      kq.kuesioner && ['Isi data acara: tempat, jam, dan narahubung', dataLengkap(), '#data-acara'],
      ['Lunasi sisa tagihan', d.status === 'lunas'],
      [`Hari bahagia kalian, ${tgl(d.tanggal)}`, h < 0],
      ['Kenangan acara kami kirim lewat halaman Serah Terima', false],
    ].filter(Boolean);
    const kini = L.findIndex((x) => !x[1]);
    return el('section', { class: 'kartu portal', 'aria-labelledby': 'portal-judul' },
      el('p', { class: 'hitung' }, el('b', {}, h > 1 ? `${h} hari lagi` : h === 1 ? 'Besok' : h === 0 ? 'Hari ini' : 'Acara sudah lewat'),
        h >= 0 && el('span', { class: 'kecil' }, ` menuju ${tgl(d.tanggal)}`)),
      el('h2', { id: 'portal-judul' }, 'Langkah kalian'),
      el('ol', { class: 'langkah' }, L.map(([teks, selesai, tautan], i) => el('li', { class: selesai ? 'selesai' : i === kini ? 'sekarang' : '' },
        el('span', { class: 'tanda', 'aria-hidden': 'true' }, selesai ? '✓' : String(i + 1)),
        tautan && !selesai ? el('a', { href: tautan }, teks) : el('span', {}, teks),
        el('span', { class: 'sr' }, selesai ? ' (selesai)' : i === kini ? ' (langkah sekarang)' : '')))));
  }

  const PILIH = {
    listrik: ['Ada colokan listrik di dekat tempat kami?', [['ada', 'Ada'], ['tidak', 'Tidak ada'], ['tanya', 'Belum tahu']]],
    sinyal: ['Sinyal HP di gedung?', [['bagus', 'Bagus'], ['lemah', 'Lemah'], ['tidak_ada', 'Tidak ada'], ['tidak_tahu', 'Belum tahu']]],
    izin_portofolio: ['Boleh foto dan video acara ini kami tampilkan sebagai contoh karya?', [['ya', 'Boleh'], ['tanpa_wajah', 'Boleh, tanpa wajah'], ['tidak', 'Tidak boleh']]],
  };
  function kartuKuesioner() {
    const isi = kq.isi || {};
    const judul = el('h2', { id: 'data-acara-judul' }, 'Data acara');
    if (kq.kunci) {
      const baris = (k, v) => v && el('div', {}, el('dt', {}, k), el('dd', {}, v));
      const pilih = (k) => (PILIH[k][1].find((x) => x[0] === isi[k]) || [])[1];
      return el('section', { class: 'kartu', id: 'data-acara', 'aria-labelledby': 'data-acara-judul' }, judul,
        el('p', { class: 'kecil' }, d.status === 'batal' ? 'Pesanan dibatalkan.' : 'Data dikunci 2 hari sebelum acara. Ada perubahan? Kabari kami lewat WhatsApp.'),
        kq.isi ? el('dl', { class: 'ringkas' }, baris('Narahubung', [isi.narahubung_nama, isi.narahubung_wa].filter(Boolean).join(' · ')), baris('Tempat', isi.gedung),
          baris('Alamat', isi.alamat), baris('Jam', [isi.jam_masuk && `masuk ${isi.jam_masuk.slice(0, 5)}`, isi.jam_mulai && `mulai ${isi.jam_mulai.slice(0, 5)}`, isi.jam_selesai && `selesai ${isi.jam_selesai.slice(0, 5)}`].filter(Boolean).join(', ')),
          baris('Perkiraan tamu', isi.tamu && String(isi.tamu)), baris('Listrik', pilih('listrik')), baris('Sinyal', pilih('sinyal')), baris('Vendor lain', isi.vendor),
          baris('Permintaan khusus', isi.catatan), baris('Contoh karya', pilih('izin_portofolio'))) : el('p', {}, 'Data acara belum diisi.'));
    }
    const KUNCI_DRAF = `dk-data-acara-${token.slice(0, 12)}`;
    let draf = {}; try { draf = JSON.parse(localStorage.getItem(KUNCI_DRAF) || '{}'); } catch { /* draf rusak: abaikan */ }
    const nilai = (k) => String(draf[k] ?? isi[k] ?? '');
    const isian = (nama, label, at = {}, bantu) => [el('label', { for: `k-${nama}` }, label), bantu && el('p', { class: 'bantu', id: `k-${nama}-b` }, bantu),
      el(at.rows ? 'textarea' : 'input', { id: `k-${nama}`, name: nama, autocomplete: 'off', 'aria-describedby': bantu && `k-${nama}-b`, ...at, value: at.rows ? null : nilai(nama) }, at.rows ? nilai(nama) : null)];
    const jam = (nama, label) => el('div', {}, el('label', { for: `k-${nama}` }, label), el('input', { id: `k-${nama}`, name: nama, type: 'time', value: nilai(nama).slice(0, 5) }));
    const pilihan = (nama) => el('fieldset', { class: 'pilih' }, el('legend', {}, PILIH[nama][0]),
      el('div', { class: 'pil-baris' }, PILIH[nama][1].map(([v, t]) => el('label', { class: 'pil' }, el('input', { type: 'radio', name: nama, value: v, checked: nilai(nama) === v }), el('span', {}, t)))));
    const pesan = el('p', { class: 'pesan', id: 'pesan-data', role: 'status', 'aria-live': 'polite' });
    const simpan = el('button', { class: 'tombol utama', type: 'submit' }, 'Simpan data acara');
    const f = el('form', { class: 'data-acara', novalidate: true },
      ...isian('narahubung_nama', 'Narahubung di hari acara', { maxlength: 40 }, 'Orang yang bisa kami hubungi di lokasi, misalnya saudara atau WO.'),
      ...isian('narahubung_wa', 'WhatsApp narahubung', { inputmode: 'tel', maxlength: 20, placeholder: '0812…' }),
      ...isian('gedung', 'Nama gedung atau tempat', { maxlength: 120 }),
      ...isian('alamat', 'Alamat', { rows: 2, maxlength: 300 }),
      ...isian('peta', 'Tautan Google Maps (kalau ada)', { inputmode: 'url', maxlength: 500, placeholder: 'https://maps.app.goo.gl/…' }),
      el('div', { class: 'tiga' }, jam('jam_masuk', 'Boleh masuk gedung'), jam('jam_mulai', 'Acara mulai'), jam('jam_selesai', 'Acara selesai')),
      ...isian('tamu', 'Perkiraan jumlah tamu', { inputmode: 'numeric', maxlength: 5 }),
      pilihan('listrik'), pilihan('sinyal'),
      ...isian('vendor', 'Vendor lain di acara (WO, dekorasi, foto, MC)', { rows: 2, maxlength: 500 }),
      ...isian('catatan', 'Permintaan khusus', { rows: 3, maxlength: 800 }),
      pilihan('izin_portofolio'),
      el('p', { class: 'bantu' }, 'Boleh diisi sebagian dulu. Bisa diubah sampai 2 hari sebelum acara.'),
      pesan, simpan);
    f.addEventListener('input', () => { try { localStorage.setItem(KUNCI_DRAF, JSON.stringify(Object.fromEntries(new FormData(f)))); } catch { /* penyimpanan HP penuh */ } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (simpan.disabled) return;
      simpan.disabled = true; simpan.textContent = 'Menyimpan…'; pesan.className = 'pesan';
      try {
        await rpc('kuesioner_simpan', { p_token: token, p_isi: Object.fromEntries(new FormData(f)) });
        try { localStorage.removeItem(KUNCI_DRAF); } catch { /* abaikan */ }
        kq = await rpc('kuesioner_klien', { p_token: token });
        tampil();
        const p = $('#pesan-data'); p.textContent = 'Tersimpan. Terima kasih, data ini kami pakai untuk menyiapkan kru.'; p.scrollIntoView({ block: 'center' });
      } catch (er) {
        pesan.className = 'pesan galat'; pesan.textContent = `${er.message} Isian kalian tetap tersimpan di HP ini.`;
        simpan.disabled = false; simpan.textContent = 'Simpan data acara';
      }
    });
    return el('section', { class: 'kartu', id: 'data-acara', 'aria-labelledby': 'data-acara-judul' }, judul,
      el('p', { class: 'kecil' }, dataLengkap() ? 'Terima kasih, data utama sudah lengkap. Ubah kalau ada yang berganti.' : 'Isi sekali, supaya kru kami datang tepat waktu dan membawa alat yang pas.'), f);
  }

  function tampil() {
    const [j, ket] = judulStatus();
    // tagihan yang perlu dibayar sekarang: yang pertama belum lunas dan buktinya belum dikirim
    const sekarang = d.status === 'batal' ? null : d.tagihan.find((t) => sisaTagihan(t) > 0 && !menunggu(t));
    const kartu = d.tagihan.map((t) => {
      const [st, kelas] = statusTagihan(t);
      const kuitansi = t.bayar.filter((b) => b.kuitansi);
      const ditolak = t.bayar.filter((b) => b.status === 'ditolak').length;
      const lunas = sisaTagihan(t) === 0;
      return el('section', { class: `kartu${t === sekarang ? ' sekarang' : ''}${lunas ? ' selesai' : ''}` },
        el('h2', {}, t.judul),
        el('span', { class: `label ${kelas}` }, st),
        el('p', { class: 'jumlah' }, rp(t.jumlah)),
        t.masuk > 0 && el('div', { class: 'kemajuan', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.min(100, (t.masuk / t.jumlah) * 100)}%` })),
        el('dl', { class: 'rincian-t' },
          el('dt', {}, 'Nomor'), el('dd', {}, t.nomor),
          d.status !== 'batal' && [el('dt', {}, 'Jatuh tempo'), el('dd', {}, tgl(t.jatuh_tempo))],
          t.masuk ? [el('dt', {}, 'Sudah masuk'), el('dd', {}, rp(t.masuk))] : null),
        ditolak > 0 && sisaTagihan(t) > 0 && !menunggu(t) && el('p', { class: 'kecil telat-teks' }, 'Bukti sebelumnya belum cocok dengan mutasi kami. Kirim ulang, atau hubungi kami kalau bingung.'),
        el('div', { class: 'tombol-baris' },
          el('button', { class: 'tombol', type: 'button', on: { click: () => cetak('invoice', t) } }, 'Lihat invoice'),
          kuitansi.map((b) => el('button', { class: 'tombol', type: 'button', on: { click: () => cetak('kuitansi', t, b) } }, `Kuitansi ${b.kuitansi}`))),
        sisaTagihan(t) > 0 && !menunggu(t) && d.status !== 'batal' && el('details', {}, el('summary', {}, 'Sudah transfer? Kirim bukti'), formBukti(t)));
    });
    const salinPesan = el('span', { class: 'kecil', role: 'status', 'aria-live': 'polite' });
    const salin = () => {
      const ok = () => { salinPesan.textContent = 'Tersalin'; setTimeout(() => { salinPesan.textContent = ''; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(d.rekening).then(ok, () => { salinPesan.textContent = 'Tekan lama teksnya untuk menyalin'; });
      else salinPesan.textContent = 'Tekan lama teksnya untuk menyalin';
    };
    const isi = [   // nilai false/kosong dibuang (dulu "false" tampil di halaman)
      d.contoh && el('p', { class: 'contoh' }, 'CONTOH: aturan pembayaran belum dipastikan Atelier Dua Kenari. Tunggu konfirmasi sebelum membayar.'),
      el('section', { class: `kartu sorot ${d.status}` },
        el('img', { class: 'mawar a', src: MAWAR, alt: '', width: 180, height: 126 }),
        el('img', { class: 'mawar b', src: MAWAR, alt: '', width: 180, height: 126 }),
        el('p', { class: 'kecil' }, `${d.acara} · untuk ${d.klien}`), el('h1', {}, j), el('p', {}, ket)),
      kq?.portal && d.status !== 'batal' && kartuPortal(),
      adaTamu && el('section', { class: 'kartu' }, el('h2', {}, 'Tamu undangan'), el('p', {}, 'Tulis nama tamu, kirim undangannya lewat WhatsApp, dan lihat siapa yang akan hadir.'),
        el('div', { class: 'tombol-baris' }, el('a', { class: 'tombol utama', href: `../undangan-digital/tamu-catin/#t=${token}` }, 'Buka daftar tamu'))),
      el('p', { id: 'pesan-umum', class: 'pesan', role: 'status', 'aria-live': 'polite' }),
      d.rekening && d.status !== 'batal' && el('section', { class: 'polos' }, el('h2', {}, 'Cara bayar'),
        el('div', { class: 'bayar-ke' }, el('p', { class: 'rekening' }, d.rekening),
          el('button', { class: 'tombol kecil-t', type: 'button', on: { click: salin } }, 'Salin'), salinPesan),
        el('p', { class: 'kecil' }, 'Sesudah bayar, kirim fotonya lewat tombol “Kirim bukti” di tagihan.')),
      d.rekening && d.status === 'batal' && el('section', { class: 'polos' }, el('h2', {}, 'Rekening tujuan'), el('p', { class: 'rekening' }, d.rekening)),
      ...kartu,
      kq?.kuesioner && kartuKuesioner(),
      el('section', { class: 'polos' }, el('h2', {}, 'Aturan batal & pindah tanggal'), el('p', {}, d.aturan_batal))].filter(Boolean);
    isi.forEach((x, i) => x.style.setProperty('--i', i));
    main.classList.toggle('muncul', !sudahMuncul);   // gerak masuk hanya saat pertama dibuka
    sudahMuncul = true;
    main.replaceChildren(...isi);
  }

  async function muat() {
    if (!/^[0-9a-f]{36}$/.test(token)) { window.DK_GAGAL(main, { taman: true, judul: 'Tagihannya belum ketemu', ket: 'Tautannya kurang lengkap. Ketuk tautan tagihan di chat WhatsApp kami sekali lagi.', wa: 'Halo Dua Kenari, tautan pembayaran kami tidak bisa dibuka.' }); return; }
    try { d = await rpc('pesanan_klien', { p_token: token }); }
    catch { if (!d) window.DK_GAGAL(main, { taman: true, judul: 'Tagihan belum bisa dibuka', ket: 'Data kalian tetap aman. Periksa internet, lalu coba lagi.', ulang: true, wa: 'Halo Dua Kenari, tautan pembayaran kami tidak bisa dibuka.' }); return; }
    if (!d) { window.DK_GAGAL(main, { taman: true, judul: 'Tautan tidak dikenali', ket: 'Tautan ini salah atau sudah diganti. Minta tautan baru ke kami, ya.', wa: 'Halo Dua Kenari, tautan pembayaran kami tidak bisa dibuka.' }); return; }
    [kq, adaTamu] = await Promise.all([rpc('kuesioner_klien', { p_token: token }).catch(() => kq), rpc('catin_ada', { p_token: token }).catch(() => adaTamu)]);   // gagal/belum dipasang: halaman tagihan tetap jalan
    document.title = `${kq?.portal ? 'Acara' : 'Pembayaran'} ${d.acara} · Atelier Dua Kenari`;
    tampil();
  }
  muat();
})();
