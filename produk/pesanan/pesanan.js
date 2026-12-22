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
  let d = null, sudahMuncul = false;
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
          el('dt', {}, 'Jatuh tempo'), el('dd', {}, tgl(t.jatuh_tempo)),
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
      el('p', { id: 'pesan-umum', class: 'pesan', role: 'status', 'aria-live': 'polite' }),
      d.rekening && d.status !== 'batal' && el('section', { class: 'polos' }, el('h2', {}, 'Cara bayar'),
        el('div', { class: 'bayar-ke' }, el('p', { class: 'rekening' }, d.rekening),
          el('button', { class: 'tombol kecil-t', type: 'button', on: { click: salin } }, 'Salin'), salinPesan),
        el('p', { class: 'kecil' }, 'Sesudah bayar, kirim fotonya lewat tombol “Kirim bukti” di tagihan.')),
      d.rekening && d.status === 'batal' && el('section', { class: 'polos' }, el('h2', {}, 'Rekening tujuan'), el('p', { class: 'rekening' }, d.rekening)),
      ...kartu,
      el('section', { class: 'polos' }, el('h2', {}, 'Aturan batal & pindah tanggal'), el('p', {}, d.aturan_batal))].filter(Boolean);
    isi.forEach((x, i) => x.style.setProperty('--i', i));
    main.classList.toggle('muncul', !sudahMuncul);   // gerak masuk hanya saat pertama dibuka
    sudahMuncul = true;
    main.replaceChildren(...isi);
  }

  async function muat() {
    if (!/^[0-9a-f]{36}$/.test(token)) { main.replaceChildren(el('section', { class: 'kartu' }, el('h1', {}, 'Tautan tidak lengkap'), el('p', {}, 'Buka lagi tautan pembayaran yang dikirim Atelier Dua Kenari lewat WhatsApp.'))); return; }
    try { d = await rpc('pesanan_klien', { p_token: token }); }
    catch (e) { if (!d) main.replaceChildren(el('section', { class: 'kartu' }, el('h1', {}, 'Tagihan belum bisa dibuka'), el('p', {}, e.message))); return; }
    if (!d) { main.replaceChildren(el('section', { class: 'kartu' }, el('h1', {}, 'Tautan tidak dikenali'), el('p', {}, 'Tautan ini salah atau sudah diganti. Minta tautan baru ke Atelier Dua Kenari.'))); return; }
    document.title = `Pembayaran ${d.acara} · Atelier Dua Kenari`;
    tampil();
  }
  muat();
})();
