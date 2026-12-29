# Serah Terima Kenangan · Atelier Dua Kenari

"Kado penutup" untuk pengantin: satu halaman berisi film ucapan, wawancara tamu, buku tamu, album foto, pesan suara, poster, dan kartu terima kasih. Semua file juga diarsipkan ke Google Drive.

Status: **sudah dicoba sungguhan (1 Des 2026)** dari laptop pemilik dengan R2, Supabase, dan Google Drive, memakai acara contoh `contoh-gebyok-asri`: 14 file diarsipkan ke Drive, 8 file tersembunyi tidak ikut, film dibuat dari pesan suara, halaman terbuka dengan PIN. Kuncinya sudah terpasang di laptop pemilik.

## Coba dulu (mockup)

- Di HP: **https://kenari.dkandco.id/produk/serah-terima/?d=contoh-gebyok-asri**. PIN contohnya `123456`.
- Halaman pengingat masa simpan: **https://kenari.dkandco.id/produk/serah-terima/pemilik.html?contoh=1** (tanpa `?contoh=1` = minta login pemilik)
- Screenshot HP ada di folder `screenshot/`.

Acara contohnya `contoh-gebyok-asri` (Sekar & Wisnu), sama dengan Undangan Digital dan Buku Tamu. Warna dan huruf mengikuti gaya undangan klien.

## Cara kerja setelah acara (3 langkah)

1. (Kalau perlu) taruh lagu untuk film di `DuaKenari-Arsip\<slug>\musik.mp3`. Lalu unduh **PDF buku tamu** dan **poster** dari halaman Buku Tamu (`buku/` dan `poster/`), dan taruh di `DuaKenari-Arsip\<slug>\tambahan\`.
2. Buka PowerShell di folder `produk\serah-terima\skrip`, lalu jalankan:
   ```powershell
   python serah_terima.py siapkan <slug-acara>
   ```
   Skrip ini mengunduh semua file dari R2, membuat film ucapan, membuat ZIP album, mengunggah semuanya ke Google Drive (`Dua Kenari / <tanggal> <nama> /`), lalu mengisi halaman dan membuat PIN.
3. Buka `DuaKenari-Arsip\<slug>\PIN.txt`. Di dalamnya sudah ada pesan WhatsApp siap kirim untuk pengantin (link + PIN).

**Kalau terputus di tengah jalan** (listrik mati, internet putus), jalankan perintah yang sama sekali lagi. Yang sudah selesai dilewati dan tidak ada file dobel. PIN juga tidak berubah.

Pilihan tambahan:
- `--musik "D:\lagu.mp3"`: pakai lagu ini untuk film.
- `--hari 90`: masa simpan di R2 (60–90 hari, bawaan 75).
- `--tegak`: film tegak 9:16, untuk Story.
- `python serah_terima.py pin <slug>`: buat PIN baru. PIN lama tidak berlaku lagi.

## Masa simpan & penghapusan

- Lihat daftarnya: buka `pemilik.html`, atau jalankan `python serah_terima.py pengingat`. Acara yang tersisa 14 hari atau kurang ditandai **SEGERA**.
- Setelah masa simpan habis, jalankan `python serah_terima.py hapus <slug>`. Sebelum menghapus, skrip **mengecek satu per satu** bahwa setiap file di R2 sudah ada di Drive dengan ukuran yang sama. Kalau ada yang kurang, penghapusan **dibatalkan**. Setelah berhasil, acara ditandai `archived`. Halaman serah terima tetap jalan karena isinya dari Drive.
- Penghapusan meminta Anda mengetik `HAPUS` dulu.

## Pasang sekali di laptop

### 1. Python & paket
Python sudah ada di laptop ini. Pasang paket:
```powershell
pip install -r requirements.txt
```

### 2. Pasang ffmpeg (untuk film)
```powershell
winget install Gyan.FFmpeg
```
Tutup lalu buka lagi PowerShell. Cek dengan `ffmpeg -version`. Butuh versi 7 atau lebih baru. Laptop ini sudah punya versi 9.1.

Huruf film: kalau tema klien memakai huruf Google (misalnya Cormorant Garamond), unduh file `.ttf`-nya dari fonts.google.com, lalu taruh di `skrip\font\`. Tanpa itu, film memakai Georgia.

### 3. Kunci rahasia (TIDAK masuk GitHub)
1. Buat folder `C:\Users\<nama>\.dua-kenari\`.
2. Salin `skrip\rahasia.env.contoh` ke folder itu dengan nama `rahasia.env`, lalu isi nilainya (Supabase service key dan kunci R2).
3. Jangan pernah menaruh file ini di folder proyek.

### 4. Login Google Drive (sekali)
1. Buka console.cloud.google.com dan buat project "Dua Kenari".
2. **APIs & Services > Library**: aktifkan **Google Drive API**.
3. **Google Auth Platform > Get started**: pilih External dan isi nama aplikasi (`Dua Kenari Arsip`). Lalu di **Branding > App domain** isi beranda `https://kenari.dkandco.id/`, kebijakan privasi `.../produk/serah-terima/privasi.html`, syarat layanan `.../produk/serah-terima/syarat.html`, dan tambahkan `atelierduakenari.github.io` di Authorized domains. Simpan, lalu **Audience > Publish app**. Tanpa publish, aplikasi berstatus Testing dan login Drive kedaluwarsa tiap 7 hari (skrip akan membuka browser lagi sendiri). Sudah dilakukan untuk akun Dua Kenari pada 1 Des 2026: status **In production**, tidak perlu verifikasi karena hanya memakai izin `drive.file`.
4. **Clients > Create client**: pilih jenis **Desktop app**, lalu unduh JSON-nya.
5. Simpan file itu sebagai `C:\Users\<nama>\.dua-kenari\google-client.json`.
6. Saat pertama kali menjalankan `siapkan`, browser terbuka. Pilih akun Google Dua Kenari, lalu klik Lanjutkan/Izinkan. (Kalau aplikasinya masih Testing, muncul dulu peringatan "Google belum memverifikasi aplikasi ini": klik Lanjutkan, aplikasinya memang milik Dua Kenari sendiri.) Skrip hanya bisa melihat file yang ia buat sendiri (izin `drive.file`), bukan seluruh isi Drive Anda.

### 5. Database
Pemilik cukup menjalankan file gabungan `supabase/JALANKAN-PERTAMA.sql` di Supabase SQL Editor. Isi `supabase/delivery.sql` sudah ikut di dalamnya. Setiap kali Serah Terima mengubah `delivery.sql`, chat utama merakit ulang file gabungan itu, dan pemilik menjalankannya lagi (aman diulang).

## Uji (tanpa internet)

```powershell
python skrip\uji_acara.py
```
Uji ini memakai satu acara contoh lengkap, dengan R2, Drive, dan database tiruan. Yang diperiksa: arsip lengkap, foto yang disembunyikan tidak ikut, aman diulang, bisa lanjut setelah terputus, pengingat, dan penghapusan aman. Uji ini juga memastikan tabel yang belum dipasang (misalnya Wawancara Tamu) dianggap kosong, tetapi izin yang ditolak membuat skrip berhenti. Hasil 1 Des 2026: **34/34 lolos**.

```powershell
python skrip\uji_film.py
```
Uji ini memakai 50 klip campuran: tegak/miring, iPhone (HEVC, 60 fps, metadata putar), Android (WebM), tanpa suara, terlalu pendek, rusak, ditambah 3 pesan suara dan musik.

## Keamanan & privasi

- Halaman dibuka dengan link rahasia + PIN 6 angka. Setelah 5 kali salah, halaman terkunci 15 menit. Di database hanya tersimpan hash PIN.
- File yang **disembunyikan pemilik atau diminta hapus oleh tamu** (di Booth, Wawancara Tamu, Digicam, Telepon, dan Buku Tamu) **tidak ikut diarsipkan**, dan ikut terhapus dari R2. Foto penelepon (Telepon) ikut pesannya: diarsip di folder Pesan Suara, dan ikut terhapus kalau pesannya dihapus.
- Folder Drive acara dibagikan "siapa pun yang punya link". Link-nya hanya muncul setelah PIN dimasukkan, kecuali link folder Album Foto yang memang untuk tamu (lewat kartu terima kasih).
- Service key Supabase, kunci R2, dan token Google hanya ada di laptop pemilik.
- `privasi.html` dan `syarat.html` adalah kebijakan privasi dan syarat layanan untuk aplikasi Google "Dua Kenari Arsip" (skrip arsip ini). Google mewajibkannya sebelum aplikasi bisa dipublikasikan. Kalau cara kerja arsip berubah (masa simpan, siapa yang bisa melihat), perbarui juga dua halaman itu.

## Satu ekosistem

- Acara, tamu, dan tema diambil dari Undangan Digital. Config yang dipakai juga `undangan-digital/config.js`.
- File acara di R2: `events/<slug>/<produk>/...`. Skrip mengenali `ipadbooth`, `qr-digicam`, `telepon-pesan-suara`, dan `buku-tamu-digital`. Video Wawancara Tamu (folder `ipadbooth-acara`) dikenali dari tabel `booth_interviews` dan masuk folder Drive "Wawancara Tamu". Film wawancara dibuat kalau paket punya tambahan `film-wawancara`. Pertanyaan muncul sebagai kartu sebelum jawaban-jawabannya. Pesan suara "dari jauh" diberi label itu di nama file dan di halaman.
- Halaman ini punya tombol menuju flipbook dan poster milik Buku Tamu Digital.

## Belum ada

- Gambar halaman flipbook dari PDF Buku Tamu dibuat otomatis. Sekarang halaman-halaman itu ikut kalau Buku Tamu mengunggah `halaman-001.jpg` dan seterusnya ke R2, atau kalau ditaruh di folder `tambahan\`.
- iPadbooth versi lama menyimpan foto di penyimpanan Supabase (`booth`), bukan di R2. Foto dari versi itu belum ikut terunduh.
