// Tab "Uang" di dasbor pemilik + daftar tagihan di Beranda. Pesanan per acara: total → tagihan DP (kunci tanggal), pelunasan, jaminan;
// bukti transfer dari klien dicek di sini (cocok → kuitansi otomatis); uang tunai dicatat langsung; pesan tagih WA siap kirim.
// Data: pesanan, tagihan, pembayaran, uang_aturan (RLS: hanya pemilik). Halaman klien: produk/pesanan/#t=<token>.
// Buku uang (pemasukan/pengeluaran usaha) tetap di dasbor keuangan pemilik; di sini hanya pesanan & invoice.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const ada = (kids) => kids.flat().filter((k) => k !== '' && k != null && k !== false);   // append(null) menulis kata "null" ke layar
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...ada(kids)); return e; };
  const D = () => window.DK_DASBOR;
  const rest = (p, opt) => D().api(`/rest/v1/${p}`, opt);
  const rpc = (f, isi) => rest(`rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const rp = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
  const angka = (v) => { const n = parseInt(String(v || '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };
  const tgl = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00+08:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Makassar' }) : '');
  const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
  const sisaHari = (d) => Math.round((new Date(String(d).slice(0, 10)) - new Date(hariIni())) / 86400000);
  const STATUS = { ditahan: 'Tanggal ditahan (menunggu DP)', terkunci: 'Tanggal terkunci (DP masuk)', lunas: 'Lunas', batal: 'Dibatalkan' };
  const linkKlien = (p) => new URL(`../pesanan/#t=${p.token}`, location.href).href;
  const waKe = (no, teks) => `https://wa.me/${no ? encodeURIComponent(no.replace(/^0/, '62')) : ''}?text=${encodeURIComponent(teks)}`;

  let a = null, aturan = null, pes = null, tagihan = [], bayar = [], ajak = null, kq = null;
  const masuk = (t) => bayar.filter((b) => b.tagihan_id === t.id && b.status === 'cocok').reduce((s, b) => s + Number(b.jumlah), 0);

  async function muatData() {
    [[aturan = null], [pes = null]] = await Promise.all([
      rest('uang_aturan?select=*'),
      rest(`pesanan?event_id=eq.${a.id}&select=*`),
    ]);
    [tagihan, bayar] = pes ? await Promise.all([
      rest(`tagihan?pesanan_id=eq.${pes.id}&select=*&order=jatuh_tempo.asc,dibuat.asc`),
      rest(`pembayaran?select=id,tagihan_id,jumlah,cara,dari_klien,catatan,status,nomor_kuitansi,diputus,dibuat,tagihan!inner(pesanan_id)&tagihan.pesanan_id=eq.${pes.id}&order=dibuat.asc`),
    ]) : [[], []];
    ajak = pes ? null : await rpc('ajak_info', { p_event: a.id }).catch(() => null);   // acara ini datang dari kode ajak teman?
    kq = pes ? (await rest(`kuesioner?pesanan_id=eq.${pes.id}&select=*`).catch(() => []))[0] || null : null;   // data acara dari klien
  }
  async function muat(acara) {
    a = acara;
    const w = $('#uang-acara');
    w.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat pesanan…' }));
    try { await muatData(); } catch (e) {
      w.replaceChildren(el('p', { className: 'catatan', textContent: /pesanan|uang_aturan|tagihan/.test(e.message) ? 'Fitur Pesanan & Uang belum dipasang di database. Jalankan supabase/JALANKAN-DI-USAHA.sql terbaru.' : `Gagal memuat: ${e.message}` }));
      return;
    }
    gambar();
  }
  const gambar = () => $('#uang-acara').replaceChildren(...ada([...(pes ? [kartuBukti(), kartuTagihan(), kartuPesanan(), kartuKuesioner(), kartuTindakan()] : [kartuBaru()]), kartuAturan()]));

  // ---------- pesanan baru ----------
  function kartuBaru() {
    const tanggal = /^\d{4}-\d{2}-\d{2}/.test(a.config?.date || '') ? a.config.date.slice(0, 10) : '';
    const f = el('form', { className: 'balas-form' });
    const isian = (label, name, at = {}) => el('label', {}, label, el('input', { name, ...at }));
    f.append(...ada([
      isian('Nama klien', 'klien', { required: true, maxLength: 80, value: (a.config?.names || []).join(' & '), autocomplete: 'off' }),
      isian('WhatsApp klien', 'wa', { inputMode: 'tel', placeholder: '0812…', autocomplete: 'off' }),
      isian('Tanggal acara', 'tanggal', { type: 'date', required: true, value: tanggal }),
      isian('Total harga (Rp)', 'total', { inputMode: 'numeric', required: true, placeholder: 'Contoh: 3.500.000…', autocomplete: 'off' }),
      isian('Uang jaminan alat (Rp, boleh 0)', 'jaminan', { inputMode: 'numeric', value: '0', autocomplete: 'off' }),
      ajak ? el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: 'teman', checked: true }), ` Diskon ajak teman ${ajak.persen}% · diajak klien ${ajak.pengajak} (kode ${ajak.kode})`) : null,
      isian('Kode voucher ajak teman (kalau ada)', 'voucher', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxLength: 9, placeholder: 'VC-…' }),
      el('p', { className: 'catatan voucher-info', role: 'status' }),
      el('p', { className: 'catatan total-akhir', role: 'status' }),
      el('p', { className: 'catatan', textContent: aturan ? `DP ${aturan.dp_persen}% jatuh tempo ${aturan.tahan_hari} hari lagi (tanggal ditahan sampai itu), pelunasan H-${aturan.lunas_hari}.${aturan.contoh ? ' Angka aturan masih CONTOH: pastikan dulu di "Aturan pembayaran" di bawah.' : ''}` : '' }),
      el('p', { className: 'catatan galat-kecil', role: 'alert' }),
      el('button', { type: 'submit', className: 'tombol utama', textContent: 'Buat pesanan & tagihan' })]));
    // Pratinjau potongan (angka resminya dihitung ulang di server oleh ajak_pesanan_buat).
    let voucher = null;
    const hitung = () => {
      const h = angka(f.total.value) || 0, pt = f.teman?.checked ? ajak.persen : 0, pv = voucher?.persen || 0;
      const pot = Math.round((h * pt) / 100) + Math.round((h * pv) / 100);
      $('.total-akhir', f).textContent = pot && h ? `Total setelah diskon: ${rp(Math.max(h - pot, 0))} (potongan ${rp(pot)})` : '';
    };
    f.oninput = hitung;
    f.voucher.onchange = async () => {
      const kode = f.voucher.value.trim(), info = $('.voucher-info', f);
      voucher = null; info.textContent = ''; info.classList.remove('galat-kecil');
      if (kode) {
        try { voucher = await rpc('voucher_cek', { p_kode: kode }); info.textContent = `Voucher ${voucher.persen}% dari klien ${voucher.pengajak}, berlaku sampai ${tgl(voucher.berlaku_sampai)}.`; }
        catch (er) { info.textContent = er.message; info.classList.add('galat-kecil'); }
      }
      hitung();
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const x = Object.fromEntries(new FormData(f)), total = angka(x.total), galat = $('.galat-kecil[role=alert]', f);
      if (!total) { galat.textContent = 'Isi total harga.'; return; }
      f.querySelector('button').disabled = true;
      const pakaiAjak = !!x.teman || !!(x.voucher || '').trim();
      try {
        if (pakaiAjak) await rpc('ajak_pesanan_buat', { p_event: a.id, p_klien: x.klien, p_wa: x.wa, p_tanggal: x.tanggal, p_harga: total, p_jaminan: angka(x.jaminan) || 0, p_teman: !!x.teman, p_voucher: (x.voucher || '').trim() });
        else await rpc('pesanan_buat', { p_event: a.id, p_klien: x.klien, p_wa: x.wa, p_tanggal: x.tanggal, p_total: total, p_jaminan: angka(x.jaminan) || 0 });
        await muat(a);
      }
      catch (er) { galat.textContent = `Gagal: ${er.message}`; f.querySelector('button').disabled = false; }
    };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Pesanan & pembayaran' }),
      el('p', { className: 'catatan', textContent: 'Belum ada pesanan untuk acara ini. Buat pesanan setelah klien setuju harga; klien mendapat tautan invoice dan bisa mengirim bukti transfer.' }), f);
  }

  // ---------- ringkasan pesanan + kirim tautan / tagih ----------
  function pesanTagih(t) {
    const sisa = Math.max(0, t.jumlah - masuk(t));
    return `Halo ${pes.klien_nama}, ini tagihan ${t.judul} untuk acara tanggal ${tgl(pes.tanggal_acara)}: ${rp(sisa)}, jatuh tempo ${tgl(t.jatuh_tempo)} (${t.nomor}).\nInvoice, rekening, dan tempat kirim bukti transfer: ${linkKlien(pes)}\nTerima kasih, Atelier Dua Kenari`;
  }
  // Batal pesanan jarang dan berbahaya: dipisah ke "Tindakan lain" paling bawah, jauh dari tombol harian.
  function kartuTindakan() {
    const batal = el('button', { type: 'button', className: `tombol kecil${pes.status === 'batal' ? '' : ' bahaya'}`, textContent: pes.status === 'batal' ? 'Aktifkan lagi' : 'Batalkan pesanan' });
    batal.onclick = async () => {
      const jadi = pes.status !== 'batal';
      if (jadi && !confirm(`Batalkan pesanan ${pes.klien_nama}? Uang yang sudah masuk tetap tercatat; pengembalian dicatat di buku uang.`)) return;
      batal.disabled = true;
      try { await rpc('pesanan_batal', { p_pesanan: pes.id, p_batal: jadi }); await muat(a); } catch (e) { alert(e.message); batal.disabled = false; }
    };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Tindakan lain' }), el('div', { className: 'tombol-baris' }, batal));
  }
  function kartuPesanan() {
    const totalTagih = tagihan.reduce((s, t) => s + Number(t.jumlah), 0), totalMasuk = tagihan.reduce((s, t) => s + masuk(t), 0);
    const salin = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Salin tautan klien' });
    salin.onclick = async () => { try { await navigator.clipboard.writeText(linkKlien(pes)); salin.textContent = 'Tersalin'; } catch { prompt('Salin tautan ini:', linkKlien(pes)); } };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Pesanan & pembayaran' }),
      el('p', {}, el('b', { textContent: STATUS[pes.status] }), pes.status === 'ditahan' && pes.ditahan_sampai ? ` · ditahan sampai ${tgl(pes.ditahan_sampai)}` : ''),
      el('p', { className: 'catatan', textContent: `Klien: ${pes.klien_nama}${pes.klien_wa ? ` · WA ${pes.klien_wa}` : ''}` }),
      /Harga normal/.test(pes.catatan || '') ? el('p', { className: 'catatan', textContent: pes.catatan.replace(/(\d{5,})/g, (n) => rp(n)) }) : null,
      el('dl', { className: 'uang' }, el('dt', { textContent: 'Total tagihan' }), el('dd', { textContent: rp(totalTagih) }),
        el('dt', { textContent: 'Sudah masuk' }), el('dd', { textContent: rp(totalMasuk) }),
        el('dt', { textContent: 'Sisa' }), el('dd', { className: 'bersih', textContent: rp(totalTagih - totalMasuk) })),
      el('div', { className: 'tombol-baris' },
        el('a', { className: 'tombol kecil utama', href: linkKlien(pes), target: '_blank', rel: 'noopener', textContent: 'Buka invoice klien' }), salin),
      pes.klien_wa ? null : el('p', { className: 'catatan', textContent: 'Belum ada nomor WA klien: tombol WA membuka WhatsApp tanpa penerima.' }));
  }


  // ---------- data acara dari klien (kuesioner) → salin ke brief kru ----------
  const PILIH = { listrik: { ada: 'Ada listrik dekat area', tidak: 'Tidak ada listrik dekat area', tanya: 'Listrik: belum tahu' },
    sinyal: { bagus: 'Sinyal bagus', lemah: 'Sinyal lemah', tidak_ada: 'Tidak ada sinyal', tidak_tahu: 'Sinyal: belum tahu' },
    izin_portofolio: { ya: 'Boleh jadi contoh karya', tanpa_wajah: 'Contoh karya tanpa wajah', tidak: 'Tidak boleh jadi contoh karya' } };
  function kartuKuesioner() {
    if (!aturan?.kuesioner_aktif && !kq) return null;
    const judul = el('h2', { textContent: 'Data acara dari klien' });
    if (!kq) {
      const minta = pes.klien_wa ? el('a', { className: 'tombol kecil utama', target: '_blank', rel: 'noopener', textContent: 'Minta isi via WA',
        href: waKe(pes.klien_wa, `Halo ${pes.klien_nama}, supaya kru kami datang tepat waktu dan membawa alat yang pas, mohon isi data acara (tempat, jam, narahubung) di tautan ini. Isinya cuma beberapa menit:\n${linkKlien(pes)}\n\nTerima kasih. Atelier Dua Kenari`) }) : null;
      return el('section', { className: 'kartu' }, judul, el('p', { className: 'catatan', textContent: 'Klien belum mengisi. Kolom isiannya ada di bawah tagihan pada halaman klien.' }), minta && el('div', { className: 'tombol-baris' }, minta));
    }
    const jam = [kq.jam_masuk && `masuk ${kq.jam_masuk.slice(0, 5)}`, kq.jam_mulai && `mulai ${kq.jam_mulai.slice(0, 5)}`, kq.jam_selesai && `selesai ${kq.jam_selesai.slice(0, 5)}`].filter(Boolean).join(', ');
    const baris = [['Narahubung', [kq.narahubung_nama, kq.narahubung_wa].filter(Boolean).join(' · ')], ['Tempat', kq.gedung], ['Alamat', kq.alamat], ['Jam', jam],
      ['Perkiraan tamu', kq.tamu ? String(kq.tamu) : ''], ['Listrik', PILIH.listrik[kq.listrik]], ['Sinyal', PILIH.sinyal[kq.sinyal]],
      ['Vendor lain', kq.vendor], ['Permintaan khusus', kq.catatan], ['Contoh karya', PILIH.izin_portofolio[kq.izin_portofolio] || 'Belum dijawab']].filter((x) => x[1]);
    const hasil = el('div', { className: 'catatan', role: 'status' });
    const salin = el('button', { type: 'button', className: 'tombol kecil utama', textContent: kq.disalin ? 'Salin lagi ke brief kru' : 'Salin ke brief kru' });
    salin.onclick = async () => {
      salin.disabled = true;
      try {
        const r = await rpc('kuesioner_salin', { p_pesanan: pes.id });
        hasil.replaceChildren(...ada([el('p', { textContent: r.diisi.length ? `Terisi di brief: ${r.diisi.join(', ')}.` : 'Tidak ada kolom brief kosong yang bisa diisi.' }),
          r.beda.length ? el('p', { className: 'galat-kecil', textContent: 'Berbeda dengan brief (tidak ditimpa, cek di tab Kru):' }) : null,
          r.beda.length ? el('ul', {}, r.beda.map((b) => el('li', { textContent: `${b.label}: brief "${b.brief}", klien "${b.klien}"` }))) : null]));
        kq.disalin = new Date().toISOString(); salin.textContent = 'Salin lagi ke brief kru';
      } catch (e) { hasil.textContent = `Gagal menyalin: ${e.message}`; }
      salin.disabled = false;
    };
    return el('section', { className: 'kartu' }, judul,
      el('p', { className: 'catatan', textContent: `Diubah klien ${tgl(kq.diubah)}${kq.disalin ? ` · terakhir disalin ${tgl(kq.disalin)}` : ''}` }),
      el('dl', { className: 'uang' }, baris.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])),
      kq.peta ? el('p', {}, el('a', { href: kq.peta, target: '_blank', rel: 'noopener noreferrer', textContent: 'Buka peta lokasi' })) : null,
      el('div', { className: 'tombol-baris' }, salin), hasil,
      el('p', { className: 'catatan', textContent: 'Salin hanya mengisi kolom brief yang masih kosong. Yang sudah Anda isi tidak ditimpa.' }));
  }

  // ---------- bukti transfer menunggu dicek ----------
  function kartuBukti() {
    const tunggu = bayar.filter((b) => b.status === 'menunggu');
    if (!tunggu.length) return null;
    return el('section', { className: 'kartu' }, el('h2', { textContent: `Bukti transfer menunggu dicek (${tunggu.length})` }),
      el('p', { className: 'catatan', textContent: 'Cocokkan dengan mutasi rekening. "Cocok" membuat kuitansi otomatis dan, untuk DP, mengunci tanggal.' }),
      el('ul', { className: 'daftar' }, tunggu.map((b) => {
        const t = tagihan.find((x) => x.id === b.tagihan_id);
        const foto = el('img', { alt: `Bukti transfer ${rp(b.jumlah)}`, className: 'bukti-foto', hidden: true });
        const lihat = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Lihat foto' });
        lihat.onclick = async () => { lihat.disabled = true; try { foto.src = `data:image/jpeg;base64,${await rpc('bayar_foto', { p_bayar: b.id })}`; foto.hidden = false; lihat.hidden = true; } catch (e) { alert(e.message); lihat.disabled = false; } };
        const putus = (cocok) => async (ev) => {
          const alasan = cocok ? '' : prompt('Alasan tidak cocok (dikirim ke klien lewat WA):', 'Jumlah belum masuk di mutasi');
          if (!cocok && alasan === null) return;
          ev.target.disabled = true;
          try {
            await rpc('bayar_putus', { p_bayar: b.id, p_cocok: cocok, p_catatan: alasan || '' });
            if (!cocok && pes.klien_wa) open(waKe(pes.klien_wa, `Halo ${pes.klien_nama}, bukti transfer ${rp(b.jumlah)} untuk ${t?.judul} belum cocok dengan mutasi kami (${alasan}). Mohon cek lagi atau kirim ulang lewat ${linkKlien(pes)}`), '_blank', 'noopener');
            await muat(a);
          } catch (e) { alert(e.message); ev.target.disabled = false; }
        };
        return el('li', { className: 'baris-tamu' },
          el('div', {}, el('b', { textContent: rp(b.jumlah) }), el('span', { className: 'waktu', textContent: ` · ${t?.judul || ''} · dikirim ${tgl(b.dibuat)}` })),
          foto,
          el('div', { className: 'tombol-baris' }, lihat,
            el('button', { type: 'button', className: 'tombol kecil utama', textContent: 'Cocok, buat kuitansi', onclick: putus(true) }),
            el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Tidak cocok', onclick: putus(false) })));
      })));
  }

  // ---------- daftar tagihan ----------
  function kartuTagihan() {
    const baris = (t) => {
      const m = masuk(t), sisa = Math.max(0, t.jumlah - m), h = sisaHari(t.jatuh_tempo);
      const teks = sisa === 0 ? 'Lunas' : h < 0 ? `Lewat ${-h} hari` : h === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo ${h} hari lagi`;
      const tombol = [];
      if (sisa > 0 && pes.status !== 'batal') {
        tombol.push(el('a', { className: 'tombol kecil', href: waKe(pes.klien_wa, pesanTagih(t)), target: '_blank', rel: 'noopener', textContent: 'Tagih lewat WA' }));
        const catat = el('button', { type: 'button', className: 'tombol kecil utama', textContent: 'Catat uang diterima' });
        catat.onclick = () => { catat.closest('li').querySelector('.catat-bayar').hidden = false; catat.hidden = true; };
        tombol.push(catat);
      }
      const kw = bayar.filter((b) => b.tagihan_id === t.id && b.nomor_kuitansi).map((b) => `${b.nomor_kuitansi} (${rp(b.jumlah)}, ${b.cara})`).join(', ');
      return el('li', { className: 'baris-tamu' },
        el('div', {}, el('b', { textContent: t.judul }), el('span', { className: 'waktu', textContent: ` · ${rp(t.jumlah)}${t.nomor ? ` · ${t.nomor}` : ''}` })),
        el('div', { className: `catatan${sisa > 0 && h < 0 ? ' galat-kecil' : ''}`, textContent: `${teks}${m ? ` · masuk ${rp(m)}` : ''} · tempo ${tgl(t.jatuh_tempo)}` }),
        kw ? el('div', { className: 'catatan', textContent: `Kuitansi: ${kw}` }) : null,
        tombol.length ? el('div', { className: 'tombol-baris' }, tombol) : null,
        sisa > 0 && pes.status !== 'batal' ? formCatat(t, sisa) : null);
    };
    const tambah = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Tambah tagihan (jam tambahan, cetak, dll.)' });
    tambah.onclick = async () => {
      const judul = prompt('Nama tagihan:', 'Jam tambahan'); if (!judul) return;
      const n = angka(prompt('Jumlah (Rp):')); if (!n) return;
      try { await rpc('tagihan_tambah', { p_pesanan: pes.id, p_judul: judul.slice(0, 80), p_jumlah: n, p_tempo: String(pes.tanggal_acara).slice(0, 10) }); await muat(a); } catch (e) { alert(e.message); }
    };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Tagihan' }), el('ul', { className: 'daftar' }, tagihan.map(baris)), el('div', { className: 'tombol-baris' }, tambah));
  }

  // Catat uang diterima di tempat: jumlah + cara bayar wajib dipilih (dulu lewat kotak OK/Batal yang mudah salah pencet).
  function formCatat(t, sisa) {
    const f = el('form', { className: 'catat-bayar balas-form', hidden: true, noValidate: true }); // pesan salah ditulis sendiri di bawah, bukan gelembung browser
    const galat = el('p', { className: 'catatan galat-kecil', role: 'alert' });
    const cara = (v, teks) => el('label', { className: 'centang' }, el('input', { type: 'radio', name: 'cara', value: v }), teks);
    f.append(el('label', {}, `Jumlah diterima untuk ${t.judul} (Rp)`, el('input', { name: 'jumlah', inputMode: 'numeric', required: true, autocomplete: 'off', value: sisa.toLocaleString('id-ID') })),
      el('fieldset', { className: 'pilih-cara' }, el('legend', { textContent: 'Cara bayar' }), cara('tunai', 'Tunai'), cara('transfer', 'Transfer atau QRIS (sudah dicek di mutasi)')),
      galat, el('div', { className: 'tombol-baris' }, el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Simpan pembayaran' }),
        el('button', { type: 'button', className: 'tombol kecil', textContent: 'Batal', onclick: () => { f.hidden = true; f.closest('li').querySelector('.tombol-baris button[hidden]')?.removeAttribute('hidden'); } })));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const n = angka(f.jumlah.value);
      if (!n) { galat.textContent = 'Isi jumlah uang yang diterima.'; f.jumlah.focus(); return; }
      if (!f.cara.value) { galat.textContent = 'Pilih Tunai atau Transfer dulu.'; f.querySelector('[name=cara]').focus(); return; }
      const kirim = f.querySelector('button[type=submit]'); kirim.disabled = true; galat.textContent = '';
      try { await rpc('bayar_catat', { p_tagihan: t.id, p_jumlah: n, p_cara: f.cara.value, p_catatan: '' }); await muat(a); }
      catch (er) { galat.textContent = `Belum tersimpan: ${er.message}. Coba lagi.`; kirim.disabled = false; }
    };
    return f;
  }

  // ---------- aturan pembayaran (berlaku untuk pesanan BARU) ----------
  function kartuAturan() {
    if (!aturan) return null;
    const f = el('form', { className: 'balas-form' });
    const isian = (label, name, at) => el('label', {}, label, el('input', { name, ...at }));
    f.append(...ada([
      aturan.contoh ? el('p', { className: 'catatan galat-kecil', textContent: 'Angka di bawah masih CONTOH. Ubah sesuai keputusan Anda lalu simpan; invoice klien menampilkan tanda CONTOH sampai disimpan.' }) : null,
      isian('DP (% dari total)', 'dp', { type: 'number', min: 0, max: 100, value: aturan.dp_persen, inputMode: 'numeric' }),
      isian('Pelunasan H-berapa sebelum acara', 'lunas', { type: 'number', min: 0, max: 90, value: aturan.lunas_hari, inputMode: 'numeric' }),
      isian('Tanggal ditahan berapa hari menunggu DP', 'tahan', { type: 'number', min: 1, max: 30, value: aturan.tahan_hari, inputMode: 'numeric' }),
      'ajak_teman_persen' in aturan ? isian('Ajak teman: diskon teman yang memesan (%)', 'ajak_teman', { type: 'number', min: 0, max: 100, value: aturan.ajak_teman_persen, inputMode: 'numeric' }) : null,
      'ajak_voucher_persen' in aturan ? isian('Ajak teman: voucher pengajak untuk booking berikutnya (%)', 'ajak_voucher', { type: 'number', min: 0, max: 100, value: aturan.ajak_voucher_persen, inputMode: 'numeric' }) : null,
      'ajak_voucher_hari' in aturan ? isian('Voucher berlaku berapa hari', 'ajak_hari', { type: 'number', min: 30, max: 1100, value: aturan.ajak_voucher_hari, inputMode: 'numeric' }) : null,
      'kuesioner_aktif' in aturan ? el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: 'kuesioner_aktif', checked: aturan.kuesioner_aktif }), ' Klien bisa mengisi data acara di halaman tagihannya') : null,
      'portal_aktif' in aturan ? el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: 'portal_aktif', checked: aturan.portal_aktif }), ' Tampilkan hitung mundur dan "Langkah kalian" di halaman klien') : null,
      el('label', {}, 'Rekening tujuan transfer (tampil di invoice)', el('textarea', { name: 'rekening', rows: 2, maxLength: 300, value: aturan.rekening, placeholder: 'Contoh: BCA 1234567890 a.n. …' })),
      el('label', {}, 'Aturan batal & pindah tanggal (tampil di invoice)', el('textarea', { name: 'batal', rows: 4, maxLength: 800, value: aturan.aturan_batal })),
      el('p', { className: 'catatan', role: 'status' }),
      el('button', { type: 'submit', className: 'tombol utama', textContent: 'Simpan aturan' })]));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const x = Object.fromEntries(new FormData(f)), info = f.querySelector('[role=status]');
      try {
        const ajakIsi = { ...('ajak_teman' in x ? { ajak_teman_persen: +x.ajak_teman, ajak_voucher_persen: +x.ajak_voucher, ajak_voucher_hari: +x.ajak_hari } : {}),
          ...('kuesioner_aktif' in aturan ? { kuesioner_aktif: 'kuesioner_aktif' in x, portal_aktif: 'portal_aktif' in x } : {}) };
        await rest('uang_aturan?id=eq.1', { method: 'PATCH', body: JSON.stringify({ dp_persen: +x.dp, lunas_hari: +x.lunas, tahan_hari: +x.tahan, rekening: x.rekening.trim(), aturan_batal: x.batal.trim(), contoh: false, diubah: new Date().toISOString(), ...ajakIsi }) });
        Object.assign(aturan, ajakIsi);
        aturan = { ...aturan, dp_persen: +x.dp, lunas_hari: +x.lunas, tahan_hari: +x.tahan, rekening: x.rekening.trim(), aturan_batal: x.batal.trim(), contoh: false };
        info.textContent = 'Tersimpan. Berlaku untuk pesanan baru; pesanan lama memakai aturan saat dibuat.';
      } catch (er) { info.textContent = `Gagal menyimpan: ${er.message}`; }
    };
    return el('details', { className: 'kartu', open: !!aturan.contoh }, el('summary', { textContent: `Aturan pembayaran${aturan.contoh ? ' (masih contoh)' : ''}` }), f);
  }

  // ---------- Beranda: tagihan jatuh tempo ≤ 3 hari / lewat, bukti menunggu ----------
  async function beranda() {
    const w = $('#tagihan-beranda'); if (!w) return;
    try {
      const [ps, tg, by] = await Promise.all([
        rest('pesanan?status=in.(ditahan,terkunci)&select=id,klien_nama,klien_wa,token,tanggal_acara,events(slug)'),
        rest('tagihan?select=id,pesanan_id,judul,jumlah,jatuh_tempo'),
        rest('pembayaran?status=neq.ditolak&select=tagihan_id,jumlah,status'),
      ]);
      const item = [];
      for (const t of tg) {
        const p = ps.find((x) => x.id === t.pesanan_id); if (!p) continue;
        const m = by.filter((b) => b.tagihan_id === t.id && b.status === 'cocok').reduce((s, b) => s + Number(b.jumlah), 0);
        const tunggu = by.some((b) => b.tagihan_id === t.id && b.status === 'menunggu');
        const h = sisaHari(t.jatuh_tempo);
        if (t.jumlah - m <= 0 || (h > 3 && !tunggu)) continue;
        item.push({ h: tunggu ? -999 : h, li: el('li', {}, el('a', { href: `#acara/${p.events?.slug}/uang`, textContent: `${p.klien_nama} · ${t.judul} ${rp(t.jumlah - m)}` }),
          el('span', { className: `catatan${tunggu || h < 0 ? ' galat-kecil' : ''}`, textContent: tunggu ? ' · bukti transfer menunggu dicek' : h < 0 ? ` · lewat ${-h} hari` : h === 0 ? ' · jatuh tempo hari ini' : ` · ${h} hari lagi` })) });
      }
      item.sort((x, y) => x.h - y.h);
      w.replaceChildren(...item.map((x) => x.li));
      $('#tagihan-beranda-kosong').hidden = item.length > 0;
    } catch { $('#tagihan-beranda-kosong').hidden = false; }
  }

  window.DK_UANG = { muat, beranda };
})();
