// Daftar produk Atelier Dua Kenari: SATU sumber untuk menu Produk di dasbor dan link tiap acara.
// Aturan: produk baru WAJIB didaftarkan di sini (halaman pemilik, layar kru, layar pengantin). Uji: uji-produk.mjs.
// Peran link: pemilik (dasbor/pengaturan), kru (layar kerja di acara, pakai kode), pengantin (pakai kode pengantin), tamu.
(() => {
  const I = { // ikon garis 24x24, satu gaya dengan menu dasbor
    undangan: 'M4 6h16v12H4zM4 7l8 6 8-6',
    buku: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
    kamera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    telepon: 'M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2',
    booth: 'M5 3h14v18H5zM9 7h6v5H9zM9 16h6',
    mik: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3M6 11a6 6 0 0 0 12 0M12 17v4',
    kado: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
    kuis: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01M4 4h16v16H4z',
    piringan: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    tas: 'M3 7h18v13H3zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M8 13l3 3 5-6',
    kru: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21c1-4 4-6 7-6s6 2 7 6M17 11a3 3 0 1 0 0-6M19 15c2 1 3 3 3 6',
    uang: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 9v.01M18 15v.01',
  };
  // path relatif ke folder produk/. {e} = slug acara. Hanya untuk menu Produk (link acara lengkap dibuat tautanAcara).
  const daftar = [
    { id: 'undangan-digital', nama: 'Undangan Digital', ikon: I.undangan, ringkas: 'Undangan web bertema, RSVP, ucapan, amplop.',
      pemilik: [{ label: 'Galeri tema', path: 'undangan-digital/' }, { label: 'Racik undangan', path: 'undangan-digital/racik/' }, { label: 'Kirim ke tamu', path: 'undangan-digital/kirim/' }],
      kru: [], pengantin: [] },
    { id: 'buku-tamu-digital', nama: 'Buku Tamu Digital', ikon: I.buku, ringkas: 'Tamu menulis ucapan di HP atau tablet, tampil di TV.',
      pemilik: [{ label: 'HP kru penerima tamu (setujui/cabut)', path: 'buku-tamu-digital/hp/' }],
      kru: [{ label: 'Check-in tamu', path: 'buku-tamu-digital/checkin/' }, { label: 'Meja penerima tamu', path: 'buku-tamu-digital/meja/' }, { label: 'Polaroid', path: 'buku-tamu-digital/polaroid/' }, { label: 'Layar TV', path: 'buku-tamu-digital/tv/' }],
      pengantin: [{ label: 'Moderasi ucapan', path: 'buku-tamu-digital/moderasi/' }, { label: 'Rekap tamu & hadiah', path: 'buku-tamu-digital/rekap/' }] },
    { id: 'qr-digicam', nama: 'QR Digicam', ikon: I.kamera, ringkas: 'Tamu memotret dari HP lewat QR meja, foto masuk album & TV.',
      pemilik: [{ label: 'Cetak kartu meja', path: 'qr-digicam/kartu/' }],
      kru: [{ label: 'Layar TV', path: 'qr-digicam/tv/' }], pengantin: [{ label: 'Album pengantin', path: 'qr-digicam/moderasi/' }] },
    { id: 'telepon-pesan-suara', nama: 'Halo, Pengantin!', ikon: I.telepon, ringkas: 'Telepon antik: tamu meninggalkan pesan suara atau video.',
      pemilik: [{ label: 'Halaman pemilik', path: 'telepon-pesan-suara/pemilik/' }],
      kru: [{ label: 'Tablet telepon', path: 'telepon-pesan-suara/' }], pengantin: [{ label: 'Kotak suara pengantin', path: 'telepon-pesan-suara/pengantin/' }] },
    { id: 'ipadbooth-acara', nama: 'iPadBooth', ikon: I.booth, ringkas: 'Photobooth iPad dengan bingkai tema acara.',
      pemilik: [], kru: [{ label: 'Pasang iPadBooth ke acara', path: 'ipadbooth-acara/' }], pengantin: [] },
    { id: 'wawancara-tamu', nama: 'Wawancara Tamu', ikon: I.mik, ringkas: 'Tamu menjawab pertanyaan singkat di depan kamera booth.',
      pemilik: [], kru: [{ label: 'Layar wawancara', path: 'ipadbooth-acara/wawancara/' }], pengantin: [] },
    { id: 'kuis-pengantin', nama: 'Kuis Pengantin Live', ikon: I.kuis, ringkas: 'Kuis tentang pengantin dari HP tamu, papan skor di TV.',
      pemilik: [], kru: [{ label: 'HP kru kuis', path: 'kuis-pengantin/kru/' }, { label: 'Layar TV', path: 'kuis-pengantin/tv/' }], pengantin: [] },
    { id: 'serah-terima', nama: 'Serah Terima Kenangan', ikon: I.kado, ringkas: 'Satu halaman berisi semua hasil acara untuk pengantin.',
      pemilik: [{ label: 'Halaman pemilik', path: 'serah-terima/pemilik.html' }], kru: [], pengantin: [{ label: 'Halaman kenangan', path: 'serah-terima/' }] },
    { id: 'lagu-acara', nama: 'Lagu Acara', ikon: I.piringan, ringkas: 'Pemutar lagu acara dan piringan pribadi.', alat: true,
      pemilik: [{ label: 'Piringan pribadi', path: 'vinyl-player/pribadi/' }, { label: 'Kelola lagu acara', path: 'vinyl-player/kelola/' }],
      kru: [{ label: 'Pemutar', path: 'vinyl-player/pemutar/' }, { label: 'Remote', path: 'vinyl-player/remote/' }], pengantin: [] },
    { id: 'cek-barang', nama: 'Cek Barang', ikon: I.tas, ringkas: 'Tas & alat tiap acara, dicek kru sebelum berangkat.', alat: true,
      pemilik: [{ label: 'Atur barang & lihat cek', path: 'cek-barang/pemilik.html' }], kru: [{ label: 'Cek barang kru', path: 'cek-barang/' }], pengantin: [] },
    { id: 'kru-acara', nama: 'Kru Acara', ikon: I.kru, ringkas: 'Jadwal, brief, dan absen kru per acara.', alat: true,
      pemilik: [], kru: [{ label: 'HP kru', path: 'kru-acara/' }, { label: 'Lapor alat rusak', path: 'kru-acara/rusak.html' }], pengantin: [] },
    { id: 'pesanan', nama: 'Tagihan & Pembayaran', ikon: I.uang, ringkas: 'Tagihan klien, bukti bayar, kuitansi.', alat: true,
      pemilik: [], kru: [], pengantin: [{ label: 'Halaman tagihan klien', path: 'pesanan/' }] },
  ];

  // Semua link satu acara (urutan & label sama dengan versi lama di dasbor). Hasil: [label, url, peran].
  function tautanAcara(a, kode = {}, basis = location.href) {
    const u = (p) => new URL(`../${p}`, basis).href;
    const e = encodeURIComponent(a.slug), pk = a.config?.paket || {}, L = [];
    const tambah = (peran, ...pasang) => { for (const [n, h] of pasang) L.push([n, u(h), peran]); };
    tambah('tamu', ['Undangan', `undangan-digital/u/?e=${e}`]);
    if (kode.tamu) tambah('tamu', ['Undangan pribadi tamu uji', `undangan-digital/u/?e=${e}&u=${kode.tamu}`]);
    if (kode.tamu && (pk['telepon-pesan-suara']?.tambahan || []).includes('pesan-jauh')) tambah('tamu', ['Pesan suara dari jauh (tamu uji)', `telepon-pesan-suara/jauh/?e=${e}&u=${kode.tamu}`]);
    const bt = pk['buku-tamu-digital'];
    if (bt) {
      // ?dc= = kode QR Digicam (khusus kamera, sudah tercetak di meja tamu): TV, check-in & meja menampilkan QR kamera acara
      const dc = pk['qr-digicam'] && kode.digidev ? `&dc=${kode.digidev}` : '';
      tambah('tamu', ['Buku tamu: formulir tamu', `buku-tamu-digital/tulis/?e=${e}${dc}`]);
      tambah('kru', ['Buku tamu: layar TV', `buku-tamu-digital/tv/?e=${e}${dc}`]);
      if (kode.dev && (bt.tambahan || []).includes('checkin')) tambah('kru', ['Check-in tamu (tablet)', `buku-tamu-digital/checkin/?e=${e}&d=${kode.dev}${dc}`]);
      if (kode.dev && bt.pilihan === 'meja-tamu') tambah('kru', ['Meja penerima tamu (QR pos / tablet)', `buku-tamu-digital/meja/?e=${e}&d=${kode.dev}${dc}`]);
      if (bt.pilihan === 'meja-tamu') tambah('pemilik', ['HP kru penerima tamu: setujui / cabut (pemilik)', `buku-tamu-digital/hp/?e=${e}`]);
      if (kode.dev && bt.pilihan === 'polaroid') tambah('kru', ['Polaroid buku tamu (tablet)', `buku-tamu-digital/polaroid/?e=${e}&d=${kode.dev}`]);
      if (kode.gb) tambah('pengantin', ['Moderasi buku tamu (pengantin)', `buku-tamu-digital/moderasi/?e=${e}&k=${kode.gb}`], ['Rekap tamu & hadiah (pengantin)', `buku-tamu-digital/rekap/?e=${e}&k=${kode.gb}`]);
    }
    // QR meja dibagikan ke tamu, jadi memakai kode KHUSUS digicam (digidev), bukan kode perangkat umum (keamanan).
    if (pk['qr-digicam'] && kode.digidev) {
      tambah('tamu', ['Digicam: QR meja tamu', `qr-digicam/?e=${e}&k=${kode.digidev}`]);
      tambah('kru', ['Digicam: layar TV', `qr-digicam/tv/?e=${e}&k=${kode.digidev}`]);
      tambah('pemilik', ['Digicam: cetak kartu meja (PDF)', `qr-digicam/kartu/?e=${e}&k=${kode.digidev}`]);
    }
    if (pk['qr-digicam'] && kode.digi) tambah('pengantin', ['Digicam: album pengantin', `qr-digicam/moderasi/?e=${e}&m=${kode.digi}`]);
    if (pk['telepon-pesan-suara']) {
      tambah('kru', [`Telepon: tablet${kode.dev ? ` (kode ${kode.dev})` : ' (isi kode perangkat)'}`, `telepon-pesan-suara/?e=${e}`]);
      tambah('pemilik', ['Telepon: halaman pemilik', `telepon-pesan-suara/pemilik/?e=${e}`]);
    }
    if (pk['telepon-pesan-suara'] && kode.suara) tambah('pengantin', ['Telepon: kotak suara pengantin', `telepon-pesan-suara/pengantin/?e=${e}&k=${kode.suara}`]);
    if (pk['ipadbooth-acara']) tambah('kru', [`iPadBooth: pasang ke acara ${a.slug}${kode.dev ? `, kode ${kode.dev}` : ''}`, 'ipadbooth-acara/']);
    if (pk['serah-terima']) tambah('pemilik', ['Serah terima: halaman pemilik', `serah-terima/pemilik.html?e=${e}`]);
    if (pk['kuis-pengantin']) {
      tambah('kru', ['Kuis: layar TV', `kuis-pengantin/tv/?e=${e}`], ['Kuis: HP kru (kode kuis di tab Kuis)', `kuis-pengantin/kru/?e=${e}`]);
      tambah('tamu', ['Kuis: HP tamu', `kuis-pengantin/?e=${e}`]);
    }
    tambah('pemilik', ['Lagu Acara: kelola lagu acara', `vinyl-player/kelola/?acara=${e}`]); // Lagu Acara memakai ?acara=, bukan ?e=
    return L;
  }

  window.DK_PRODUK = { daftar, tautanAcara, ikon: I };
})();
