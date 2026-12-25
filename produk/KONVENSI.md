# Konvensi Bersama Produk Atelier Dua Kenari

Setiap produk dibangun di chat/sesi Claude yang berbeda. File ini adalah aturan bersama supaya semuanya tetap menyambung. **Setiap sesi wajib membaca file ini dulu dan tidak boleh mengubahnya tanpa izin pemilik.**

## Chat utama (koordinator) — ditetapkan pemilik, 30 Nov 2026

Pemilik menunjuk sesi **"Tjap Dua Merpati — Brand & Layanan Kenangan Acara"** sebagai **chat utama Atelier Dua Kenari**. Semua chat produk lain mengikuti arahannya.

- **Hanya chat utama** yang boleh mengubah:
  - file ini,
  - merek (`brand/`),
  - tabel inti (`produk/undangan-digital/supabase/schema.sql`),
  - SQL bersama (`produk/bersama/`, `supabase/`),
  - file di akar repo (`index.html`, `.gitignore`, `README.md`),
  - pengaturan GitHub dan Supabase.
- **Chat produk** hanya mengubah folder produknya sendiri (`produk/<produk>/`). Butuh perubahan di luar foldernya? Kirim permintaan ke chat utama lewat SendMessage dan tunggu jawabannya.
- **Lapor ke chat utama** (SendMessage, 2–4 kalimat) setiap kali satu fase selesai atau ada keputusan yang menyangkut produk lain. Pertanyaan ke pemilik tetap boleh ditanyakan langsung di chat masing-masing.
- **Arahan dari chat utama diikuti** kecuali bertentangan dengan permintaan langsung pemilik di chat itu. Kalau bertentangan, utamakan pemilik lalu kabari chat utama.

### Aturan Git (satu repo: github.com/Atelierduakenari/atelierduakenari.github.io)

1. Commit **hanya file folder sendiri**: `git add produk/<produk>/`. **Jangan** `git add -A` atau `git add .`.
   Commit juga dengan pathspec: `git commit -m "..." -- produk/<produk>/`, supaya file yang sedang di-stage sesi lain tidak ikut.
2. Sebelum push: `git pull --rebase`. **Jangan pakai `--autostash`** dan jangan `git stash`: perubahan sesi lain bisa hilang. Kalau pull menolak karena file sesi lain belum di-commit, pakai `git pull --no-rebase origin main` (merge, aman selama file yang diubah tidak sama), lalu push. Kalau bentrok di file produk lain, berhenti dan lapor ke chat utama.
3. Jangan force push, jangan hapus atau mengubah riwayat, dan jangan ubah pengaturan repo.
4. Jangan commit `node_modules/`, file `.env`, atau kunci rahasia apa pun.
5. Akhiri pesan commit dengan baris atribusi yang diminta sistem.

## Pemilik & bahasa

- Pemilik adalah owner Toko Teh Tjap Dua Koi di Samarinda. Ia bukan orang teknis dan memutuskan bersama istrinya.
- Bicara dalam bahasa Indonesia sederhana.
- Untuk hal yang menyangkut selera, tampilkan pilihan, jangan memutuskan sendiri.
- Laporan ke pemilik berupa **foto/screenshot hasil di HP**, ringkas, tanpa penjelasan panjang. Di akhir, ajukan satu pertanyaan yang perlu ia putuskan.

## Merek

- Nama: **Atelier Dua Kenari**. Tagline: *Every Moment, Kept Forever.*
- Logo: tile marun membulat bertuliskan "dk" (DM Serif Display, krem) dengan kenari bulat emas di kanan atas. Versi panjangnya: *atelier* (Cormorant Garamond miring, emas) + **dua kenari** (DM Serif Display).
- Warna merek: marun `#5E1C26`, emas `#D2A955`, krem `#F4F0E2` / `#FBF6EC`. Huruf antarmuka: Jost.
- **Produk untuk klien memakai tema klien** (warna, huruf, motif). Merek kita hanya muncul kecil sebagai `dibuat oleh dua kenari` + logo mini "dk".
- Merek penuh hanya dipakai di website, Instagram, dan alat tulis milik Dua Kenari sendiri.

## Teknologi (sama untuk semua produk)

| Bagian | Pakai |
|---|---|
| Halaman & aplikasi | GitHub Pages, HTML/CSS/JS statis. Boleh framework ringan asal hasilnya file statis. Untuk tablet/HP acara, buat PWA supaya bisa dipasang ke layar utama dan tetap jalan offline. |
| Data | **Satu project Supabase `dua-kenari`** untuk semua produk, terpisah dari Toko Tjap Dua Koi |
| Foto, video, audio | Cloudflare R2, bucket `dua-kenari-media` |
| Arsip & serah terima | Google Drive pemilik |
| Komunikasi | WhatsApp Business |
| Pembayaran | QRIS + upload bukti, dicek manual |

### Data inti (dimiliki produk Undangan Digital)

- Tabel `events` dan `guests` dibuat oleh `produk/undangan-digital/supabase/schema.sql`. Ini **satu-satunya sumber acara dan tamu**.
- Produk lain **menambah tabel sendiri** dengan file SQL miliknya (`produk/<produk>/supabase/*.sql`) dan merujuk ke `events.id` / `guests.id`. Contoh nama tabel: `audio_messages`, `booth_photos`, `digicam_photos`, `guestbook_entries`, `deliveries`.
- **Jangan mengubah kolom tabel inti** tanpa izin pemilik. Kalau butuh data acara tambahan, simpan di `events.config` di bawah kunci milik produkmu (misalnya `config.audio_guestbook`).
- Tema acara disimpan di `events.config.theme` dengan kunci bersama: `bg`, `fg`, `accent`, `card`, `font_display`, `font_body`, `motif`, dan `bingkai` (bentuk bingkai gaya sebagai path SVG kotak 1×1; kosong = lengkung). Semua produk membaca tema yang sama, jadi satu acara terlihat seragam di semua layanan.
- **Pola monogram bersama:** `DK_TEMA.pola({ huruf: DK_TEMA.inisial(acara.names), bingkai: tema.bingkai, warna, alpha })` mengembalikan `url(...)` untuk `background-image`. Pakai ini untuk bingkai booth, sampul buku tamu, dan kemasan, supaya sama dengan undangan.

### Satu acara = satu tema (wajib, ditetapkan pemilik)

Klien yang menyewa beberapa layanan sekaligus harus mendapat **satu nada desain** di semua layanan: undangan, telepon, bingkai booth, digicam, layar buku tamu, sampai halaman serah terima.

- **Satu sumber:** `events.config.theme`. Tidak ada produk yang boleh menyimpan warna atau huruf acara di tempat lain.
- **Satu cara menerapkan:** pakai `produk/bersama/tema.js` → `DK_TEMA.terapkan(acara.theme)`. Lalu di CSS pakai `var(--tema-bg)`, `var(--tema-fg)`, `var(--tema-aksen)`, `var(--tema-kartu)`, `var(--tema-huruf-judul)`, `var(--tema-huruf-teks)`, dan `[data-motif="..."]` untuk ornamen.
- **Pilihan pelanggan:** `config.theme.layar` = `{ bg, fg, accent, card, font_display, font_body, hiasan: taman|polos|foto, gambar: https }`, diisi pemilik di dasbor › acara › tab Tema. `DK_TEMA.bersihkan/terapkan` menggabungkannya sendiri dan memasang `<html data-hiasan>` + `--tema-gambar`, jadi produk baru cukup memanggil `terapkan(acara.theme)`. Undangan memakai warna lukisannya sendiri. Warna baru selalu lewat `DK_TEMA.lengkapi(latar, utama)` supaya tulisan terbaca (teks 7:1, aksen 4,5:1).
- `motif` = nama gaya undangan yang dipilih klien (misalnya `jawa`, `pixel`, `scrapbook`). Setiap produk menyiapkan ornamen kecil yang cocok untuk motif yang ada, dan jatuh ke tampilan polos kalau motifnya belum dikenal.
- **Satu ide, bukan hanya warna** (pelajaran di `brand/BELAJAR-REFERENSI.md`): tiap acara punya satu ide dari pasangan (cerita, nama, adat) yang diulang di semua layanan. Gambarkan perasaan orang, bukan simbol pernikahan umum. Barang cetak cukup dua warna tema di atas kertas, dengan satu gaya garis.
- **15 tema siap pakai** ada di `produk/bersama/tema-preset.json` (satu per gaya undangan, dibuat dari theme.css undangan oleh `buat-tema-preset.py`). Isi `events.config.theme` acara baru dari preset ini, lalu ubah warnanya sesuai permintaan klien. Acara CONTOH di `JALANKAN-PERTAMA.sql` otomatis memakai preset gayanya.
- Daftar fitur per layanan (Dasar → Menengah → Lanjut) ada di `produk/FITUR-200.md`.
- Merek Dua Kenari tetap kecil saja: "dibuat oleh dua kenari". Kredit itu disembunyikan di semua layanan bila `events.config.kredit === false` (paket premium).
- `supabase/JALANKAN-PERTAMA.sql` dirakit `gabung.py` dari file yang **sudah di-commit**. Setelah SQL produkmu berubah: commit dulu, lalu minta chat utama merakit ulang.

### Paket

- Katalog paket ada di `produk/bersama/paket.json`. Ada dua jenis:
  - **paket gabungan**: beberapa layanan sekaligus (The Keepsake, The Love Story, The Heritage Collection).
  - **pilihan per layanan**: misalnya iPadBooth *Keliling* (kru mendatangi tamu) atau *Stand* (booth tetap dengan latar).
- Harga dan isi paket ditentukan pemilik. Yang `null` atau "[isi pemilik]" jangan dikarang.
- Layanan dan pilihan yang dibeli klien disimpan di `events.config.paket`, contohnya `{ "ipadbooth-acara": { "pilihan": "keliling", "jam": 3 } }`. Setiap produk membaca bagian miliknya untuk menyalakan fitur yang dibayar. Kalau layanannya tidak ada di sana, produk itu tidak aktif untuk acara tersebut.

### Keamanan (wajib)

- **Tidak ada secret key di kode website.** Yang boleh ada di front-end hanya Supabase URL + anon/publishable key.
- **Row Level Security** wajib di semua tabel. Tamu (anon) tidak boleh membaca atau menulis tabel langsung, hanya lewat fungsi RPC yang memeriksa slug acara + kode tamu/perangkat.
- Unggah ke R2 lewat **Supabase Edge Function `r2-sign`**. Fungsi ini membuat presigned URL PUT yang berlaku beberapa menit. Kunci R2 hanya disimpan di secrets Edge Function. Path file: `events/<slug>/<produk>/<tahun-bulan-tanggal>/<id>.<ext>`.
- **Mengubah `r2-sign`:** edit `functions/r2-sign/inti.ts` atau `index.ts`, lalu jalankan `node produk/bersama/supabase/buat-tempel-r2-sign.mjs`. Pemilik menempel `produk/bersama/supabase/TEMPEL-r2-sign.ts` ke dasbor Supabase (Edge Functions > r2-sign > index.ts, Verify JWT mati), karena dasbor tidak bisa men-deploy dua file. Tes r2-sign gagal kalau file tempel tertinggal.
- File tamu bersifat privat. Untuk dibagikan, pakai link bertanda tangan (signed URL) yang ada masa berlakunya.
- Perangkat acara (tablet booth/telepon) masuk dengan **kode perangkat** sekali pakai per acara, bukan akun pemilik.

### Privasi (UU PDP)

- Minta izin sebelum merekam suara atau memotret tamu (layar persetujuan singkat).
- Tamu bisa meminta fotonya dihapus. Pemilik bisa menyembunyikan atau menghapus konten.
- Masa simpan di cloud 60–90 hari setelah acara (diatur per acara). Setelah itu, arsip ke Google Drive klien lalu hapus dari R2.

### Hari acara

- Sinyal di gedung sering jelek. Semua alat acara harus **tetap jalan offline**: simpan dulu di perangkat (IndexedDB), lalu unggah otomatis begitu ada sinyal. Tampilkan status antrean dengan jelas.
- Layar tablet tidak boleh mati sendiri (Wake Lock) dan tidak boleh bisa ditutup tamu dengan mudah (mode kios / layar penuh).

## Kualitas (semua produk)

- **Standar desain wajib:** `brand/STANDAR-DESAIN.md` (gerbang rilis: berdampingan dengan dua acuan terbaik, uji HP tiga ukuran, bahan asli dan sah). Chat utama menjaga standar ini; hasil yang tidak lolos kembali ke chat pembuatnya.

- Rapi di HP 360–430px dan di tablet. Tidak ada geser ke samping.
- Tombol minimal 44px. Kontras WCAG AA. Bisa dipakai dengan keyboard.
- Hormati "kurangi gerakan".
- Ada tampilan kosong, memuat, gagal, dan offline.
- Isi contoh diberi label **CONTOH**. Jangan mengarang data sungguhan: nomor, rekening, alamat, testimoni, atau angka statistik.

## Struktur folder

```
tjap-dua-merpati/
├── produk/
│   ├── KONVENSI.md               (file ini)
│   ├── undangan-digital/         (pemilik tabel events & guests)
│   ├── telepon-pesan-suara/
│   ├── ipadbooth-acara/
│   ├── qr-digicam/
│   ├── buku-tamu-digital/
│   └── serah-terima/
└── website/                      (website Atelier Dua Kenari)
```
