// Pengaturan Cek Barang untuk Atelier Dua Kenari. URL & kunci publik dibaca dari undangan-digital/config.js (tanpa kunci rahasia).
window.CEK = {
  mode: 'kenari',
  url: (window.UNDANGAN_CONFIG || {}).SUPABASE_URL,
  key: (window.UNDANGAN_CONFIG || {}).SUPABASE_ANON_KEY,
  skema: (window.UNDANGAN_CONFIG || {}).SKEMA,
  bucket: 'kenari-cek-barang', // 'cek-barang' adalah bucket Cek Barang Tjap Dua Koi di project yang sama
  masuk: './',
  masukPemilik: '../pemilik/',
  // Ilustrasi penjelas; pembuatnya ada di vault pemilik, RANCANGAN/ringkas-teks/pembuat-gambar.
  gambar: {
    atur: { src: 'gambar/atur.webp', langkah: ['Isi barangnya', 'Foto lengkap', 'Hilang? Ketahuan'] },
    patokan: { src: 'gambar/patokan.webp', langkah: ['Foto lengkap', 'Pembanding foto kru'] },
    jadwal: { src: 'gambar/jadwal.webp', langkah: ['Nyala: tiap hari', 'Mati: hari acara'] },
    kode: { src: 'gambar/kode.webp', langkah: ['Satu orang, satu kode', 'Tampil sekali', 'Keluar? Cabut'] },
    foto: 'gambar/foto.webp', kosong: 'gambar/kosong.webp', sinyal: 'gambar/sinyal.webp', beres: 'gambar/beres.webp',
  },
  sw: 'sw.js',
};
