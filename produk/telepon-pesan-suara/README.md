# Telepon Pesan Suara · Atelier Dua Kenari

Status: **FITUR-200 tingkat Dasar, Menengah, dan Lanjut selesai** (kecuali no. 85 transkrip; lihat bawah). Tablet merekam, menyimpan di IndexedDB, lalu mengirim ke R2 + `audio_messages` saat ada sinyal. Tamu mendapat QR dengar ulang. Mode live aktif setelah `undangan-digital/config.js` diisi; selama kosong, berjalan sebagai mockup (pesan hanya di tablet).

## Alur live

1. Pemilik membuat kode perangkat (`device_new`), lalu kru memasukkannya di layar "Pasang telepon". Kode dicek dengan `audio_device_ok`.
2. Rekaman disimpan dulu di tablet. Antrean mengirim: `r2-sign` (PUT, ekstensi `weba`/`m4a`) → unggah ke R2 → `register_audio`. Antrean mencoba lagi saat sinyal kembali dan setiap 30 detik. Status antrean tampil di sudut kiri bawah.
3. QR di layar terima kasih membuka `dengar/?e=<slug>&t=<token>`: `get_my_message` → `r2-sign` GET (hanya file milik token itu) → pemutar. Tamu bisa menghapus pesannya sendiri (`delete_my_message`).
4. Data acara disimpan di tablet, jadi telepon tetap bisa dibuka tanpa sinyal setelah dimuat sekali.
5. Kredit "dibuat oleh dua kenari" disembunyikan bila `events.config.kredit === false`.
6. Masa simpan dan arsip ke Drive ditangani skrip Serah Terima (membaca `audio_messages`).

Tes database: `cd supabase/tes && node --test uji.mjs`.

## Coba di laptop

Klik dua kali `BUKA-MOCKUP.bat`. Browser terbuka di `http://localhost:8085/telepon-pesan-suara/?e=contoh-rumah-kenari`.

Ganti `e=` untuk mencoba gaya undangan lain: `contoh-rumah-kenari` (Nadia & Fajar), `contoh-gebyok-asri` (Sekar & Wisnu), `contoh-kampung-pesta` (Laras & Bima).

## Halaman

| Alamat | Untuk |
|---|---|
| `./?e=<slug>` | Tablet telepon (kios). Tanpa `?e`, membuka acara terakhir (dari layar utama/PWA). `&lang=id+en` untuk mencoba dua bahasa. |
| `jauh/?e=<slug>&u=<kode tamu>` | Tamu yang tidak datang (tambahan `pesan-jauh`, dari tombol di undangan): nama dari kode undangan, izin, rekam maks. 60 detik, kirim. Tanpa kode perangkat: r2-sign memberi tiket unggah per kode tamu, `register_audio_jauh` hanya menerima file dari tiket itu, maks. 2 pesan per tamu, ada jebakan bot. Pesannya bertanda `sumber = jauh` dan tampil di tab "Dari jauh" kotak suara pengantin. Acara CONTOH = mode uji, tidak dikirim. |
| `dengar/?e=<slug>&t=<token>` | Tamu (dari QR): dengar ulang, simpan kartu gelombang suara (PNG), hapus pesan sendiri. |
| `pemilik/` | Pemilik (masuk lewat email): dengar, sembunyikan/tampilkan, hapus (tanda hapus; baris dan file suara/foto dibersihkan skrip Serah Terima), unduh semua (ZIP + daftar.csv), ekspor CSV, buat link pengantin, jejak aktivitas. |
| `tanda/?e=<slug>` | Papan meja A4 siap cetak, mengikuti tema acara. |
| `pengantin/?e=<slug>&k=<kunci>` | Pengantin: kotak surat suara, putar semua. Kunci dibuat pemilik dengan `audio_new_listen_key`. Acara CONTOH tanpa `k` menampilkan pesan dari tablet yang sama. |

## Tingkat Menengah (sudah ada)

- Tinjau sebelum mengirim: dengar dulu, rekam ulang (langsung ke bunyi tuut), atau kirim. Kalau tamu pergi, pesan terkirim otomatis setelah 30 detik. Rekaman sunyi diberi peringatan.
- Nama dari QR undangan: tombol "Pindai QR undangan" muncul di browser yang mendukung BarcodeDetector (Chrome Android). Nama resmi diambil dari tabel `guests` lewat `get_event`.
- Sapaan menurut waktu: `config.audio_guestbook.sapaan_waktu = { pagi|siang|sore|malam: { greeting, greeting_text } }`. Tanpa pengaturan ini, suara mesin mengucapkan "Selamat pagi/siang/sore/malam".
- Menu kru (ketuk status di kiri bawah; mode live meminta kode perangkat): pilih sumber suara (gagang 3,5 mm/USB-C), uji mikrofon 3 detik, baterai dan penyimpanan, keluar mode kios, ganti kode.
- Mode kios: layar penuh, layar tidak mati (Wake Lock), klik kanan dimatikan.
- PWA: `manifest.webmanifest` + `sw.js` (ikon dk), tetap terbuka tanpa sinyal.
- Dua bahasa: `config.audio_guestbook.bahasa = "en"` atau `"id+en"` (pola sama dengan Buku Tamu).
- Server: maksimal 10 pesan per menit rekaman per acara dan 3.000 per acara. Jejak aktivitas `audio_log` (dibuat, dikirim, didengar tamu, kotak dibuka, disembunyikan, dihapus) hanya bisa dibaca pemilik.
- Acara CONTOH di server live: layar "Pasang telepon" punya tombol "Coba sebagai CONTOH". Rekaman hanya disimpan di tablet.

## Tingkat Lanjut (sudah ada)

- No. 84, beberapa telepon per acara: menu kru → "Nama telepon" (mis. "Telepon 2 · dekat pintu"). Nama ini ikut tersimpan di `audio_messages.phone`.
- No. 87, kotak untuk orang tua mempelai: `config.audio_guestbook.kotak_orangtua = true` menampilkan pilihan "Untuk pengantin / Untuk orang tua mempelai". Halaman pengantin menampilkan tab terpisah.
- No. 88, tombol **?**: petunjuk dibacakan pelan dan ditulis besar, untuk tamu lansia.
- No. 90, peringatan rekaman sunyi di layar tinjau.
- No. 91, papan meja per motif: `tanda/`.
- No. 92 dan A20, jejak audit `audio_log`. Dibaca di halaman pemilik.
- A22, menu kru → "Cek kesiapan": internet, server acara, server unggah, kode, pesan tertahan, mikrofon, layar, baterai.
- Panduan pasang untuk pemilik dan kru: `PANDUAN-PASANG.md`.

Belum / di produk lain:
- No. 85, transkrip otomatis: butuh layanan pengenal suara dari luar, dan suara tamu akan dikirim ke pihak ketiga. Ditunda sampai pemilik memilih layanan dan menyetujui sisi privasinya.
- No. 86, film pesan suara: dibuat skrip Serah Terima (`serah-terima/skrip/film.py`), yang membaca `audio_messages`.
- No. 89, pesan suara di buku tamu PDF: dikerjakan Buku Tamu (`gb_book`), dengan QR ke `pengantin/`.

Tes: `cd supabase/tes && node --test uji.mjs && node uji-zip.mjs`.

## Satu ekosistem

- **Data acara** diambil dari `../undangan-digital/events/<slug>.json`, yaitu sumber yang sama dengan Buku Tamu, QR Digicam, dan iPadBooth. Saat live (langkah 2), data ini diambil dari tabel `events` lewat `get_event`.
- **Tampilan**: satu acara = satu tema. Tampilan hanya diatur lewat `../bersama/tema.js` (`DK_TEMA.terapkan`). Warnanya `--tema-aksen` untuk badan telepon dan tombol, `--tema-bg` untuk pelat, dan `--tema-fg` untuk tulisan, gagang, dan piringan. Ornamen dipilih per `data-motif` (motif = gaya undangan): `jawa`, `banjar`, dan `kutai-dayak` memakai pelat nama kuningan; `minimal` dan `pixel` memakai sudut tegas; motif lain tampil polos.
- **Paket**: `config.paket['telepon-pesan-suara']`. Pilihan `satu` menampilkan "Sentuh untuk menelepon". Pilihan `gagang` menampilkan "Angkat gagang telepon". Tambahan `film-suara` menambah kalimat persetujuan bahwa pesan bisa diputar di film. Acara tanpa paket ini menampilkan "Telepon belum aktif". Acara CONTOH tanpa paket dianggap `satu`; tambahkan `&paket=gagang` di alamat untuk mencoba pilihan gagang.
- **Foto penelepon** (tambahan berbayar `foto-penelepon`, bagian paket The Welcome Table): kamera depan tablet memotret tamu sekali saat mulai merekam. Kalimat izinnya tampil di layar nama. Foto diunggah sebagai `.jpg` lewat `r2-sign`, lalu dicatat dengan `register_audio_photo` ke kolom `audio_messages.photo_r2_key`. Foto tampil di kotak suara pengantin dan di halaman pemilik, dan ikut masuk ZIP. Tanpa tambahan ini, kamera tidak dipakai sama sekali. Kalau kamera gagal, suara tetap terekam tanpa foto.
- **Alur tamu sederhana** (bawaan): sentuh layar atau angkat gagang, isi nama, lalu tekan Mulai menelepon (layar ini sekaligus persetujuan). Setelah itu tamu mendengar sapaan, merekam, dan melihat layar terima kasih dengan QR dengar ulang. `config.audio_guestbook.alur_lengkap = true` mengembalikan layar persetujuan terpisah, tinjau/rekam ulang, kartu gelombang, dan pindai QR undangan.
- **Pengaturan produk** disimpan di `config.audio_guestbook`: `max_seconds`, `greeting` (file sapaan), `greeting_text`, `dial_tone`, dan `text`. Kalau kosong, dipakai nilai bawaan. Sapaan bawaan dibacakan suara mesin dari nama pengantin.
- **Hiasan** (poles 22 Des 2026): dua kepala mawar antik domain publik di sudut pelat dan di kepala kotak suara pengantin, bergoyang pelan; diam saat "kurangi gerakan" dan di perangkat lemah (kelas `.ringan`). File dan sumbernya: `hiasan/SUMBER.md`. Gaya pixel tidak memakai mawar.
- **Merek** hanya muncul kecil sebagai "dibuat oleh dua kenari" + logo mini dk.
- Kolom pesan di tablet (`event_slug`, `guest_name`, `duration`, `mime`, `peaks`) sudah disiapkan untuk tabel `audio_messages`. Nantinya Buku Tamu (`gb_book`) dan Serah Terima ikut membaca tabel itu.

## Format rekaman

Utamakan `audio/webm;codecs=opus`. Kalau tidak didukung (Safari/iPad), pakai `audio/mp4`. Untuk menguji format tertentu, tambahkan `&mime=mp4` atau `&mime=webm` di alamat.

## Angkat gagang + video penelepon (Des 2026)

- **Sakelar gagang** (`gagang.js`): sakelar dudukan telepon jadul → papan tombol USB → tombol keyboard. Diatur per tablet di Menu kru: ditahan / satu ketukan / terbalik, dan pilih tombolnya. Bawaan: mati.
- **Video** (tambahan paket `video-penelepon`): kamera depan + suara gagang, MP4 lebih dulu, 2 Mbps, ±11,5 MB per menit (diukur di Chrome laptop). Menggantikan `foto-penelepon`. Kamera gagal, ditolak, atau ruang tablet < 150 MB → suara saja.
- Video disimpan di database browser terpisah (`video-lokal.js`), satu file per pesan. Bila sisa ruang < 500 MB, video yang sudah sampai di server dihapus dari tablet.
- **Sebelum dijual:** pasang `supabase/video-penelepon.sql` (batal: `BATAL-video-penelepon.sql`). Tanpa itu video tetap aman di tablet tetapi tidak terkirim.
- Mencoba dengan keyboard: `?e=contoh-rumah-kenari&gagang=tahan&video=1`, sentuh layar sekali, lalu tahan Spasi.
- Uji: `node --test tes/uji-gagang.mjs`, `python tes/uji-angkat.py`.
