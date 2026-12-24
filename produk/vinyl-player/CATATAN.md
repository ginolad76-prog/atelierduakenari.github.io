# Lagu Acara (Virtual Vinyl Player) — catatan produk

Fase 1: musik acara dari satu piringan. Cetak biru: https://claude.ai/artifact/VH2Pigr4Zi314SjcvVQZE8.
Purwarupa lokal lengkap (Node + SQLite, dipakai untuk menguji alurnya): `C:\1.SEMUA YANG DIBUKA\VIRTUAL VINYL PLAYER\`.

## Halaman

| Halaman | Alamat | Siapa |
|---|---|---|
| Tamu | `produk/vinyl-player/?acara=<slug>&k=<kunci dengar>` | tamu (link/QR dari pemilik) |
| Pemutar / kios | `pemutar/?acara=<slug>` (`&layar=1` tanpa suara untuk proyektor, `&kios=1` tanpa tombol) | iPad/laptop pelaminan, kode perangkat |
| Remote | `remote/?acara=<slug>` | HP WO, kode perangkat |
| Dasbor | `kelola/?acara=<slug>` | pemilik (login dasbor pemilik) |

## Syarat aktif

1. `events.status = 'live'` dan `events.config.paket` berisi `"vinyl-player"`.
2. SQL `supabase/vinyl.sql` sudah masuk JALANKAN-PERTAMA (dirakit chat utama) dan dijalankan.
3. `TEMPEL-r2-sign.ts` terbaru sudah ditempel ulang di Supabase (r2-sign mengenal produk `vinyl-player`).

## Data

- `vinyl_tracks`: lagu + kelas hak cipta. Pemilik hanya bisa mengubah judul, tampil di tamu, momen, status hak, urutan, dan sembunyikan.
- `vinyl_room_state`: satu baris per acara; versi anti-bentrok, detak pemutar, hash kunci dengar tamu.
- `vinyl_commands_seen`: anti ketuk ganda, baris > 10 menit dibersihkan otomatis.
- Pengaturan di `events.config.vinyl`: `pesan_sambut`, `pesan_tutup`, `selesai`, `kenangan_sampai`, `crossfade_ms`, `gaya`, `lagu_tema`.
- File: `events/<slug>/vinyl-player/<tanggal>/<id>.mp3|m4a|webp` di R2. Unggah lewat r2-sign PUT dengan kode perangkat (dasbor membuat kode khusus "Lagu Acara · dasbor"). Putar lewat r2-sign GET + `vinyl_boleh_lihat`.
- Tabel `vinyl_devices` yang sempat diusulkan tidak dibuat: pemutar dan remote memakai kode perangkat bersama (`event_devices`), sama seperti produk lain.

## Hak cipta

Setiap lagu punya kelas hak yang terlihat di dasbor. `personal_private` tidak diputar di acara maupun link tamu.
Kelas hanya pernyataan pengunggah: lagu komersial yang diputar di tempat acara tetap butuh lisensi LMKN dari venue atau penyelenggara.

## Realtime (sekarang: polling, belum Broadcast)

Pemutar dan remote membaca `vinyl_state` setiap 1 detik (5 detik saat tab tersembunyi). Perintah dikirim lewat `vinyl_command` dan langsung dibalas keadaan baru, jadi tombol remote terasa cepat; pemutar mengikuti paling lambat ~1 detik.

Rencana pindah ke Broadcast di channel privat `vinyl:<slug>` (sudah disetujui chat utama). Ini belum dipakai karena channel privat butuh JWT, sedangkan perangkat acara tidak login:
1. Pemilik menyalakan **Anonymous sign-ins** di Supabase (Authentication > Providers).
2. Perangkat memanggil `auth/v1/signup` anonim → dapat JWT dengan `sub` sendiri.
3. RPC baru `vinyl_pasang_jwt(slug, kode)` mencatat `auth.uid()` perangkat untuk acara itu (kolom baru di `vinyl_room_state` atau tabel kecil).
4. Policy di `realtime.messages`: `topic = 'vinyl:' || slug` dan `auth.uid()` tercatat untuk acara itu (atau pemilik acara).
5. Trigger `vinyl_room_state` → `realtime.send(...)` setiap versi berubah; polling tetap jadi cadangan 5 detik.

## Belum di fase ini

Widget di undangan (menunggu tema Vinyl undangan dari chat Undangan; pemutar musik undangan `config.musik` tetap milik Undangan), QR otomatis di dasbor, dedikasi lagu dari buku tamu, Piringan Kenangan sisi B (pesan suara Telepon).

## Uji

```
node --test produk/vinyl-player/supabase/tes/uji.mjs
cd produk/bersama/supabase/tes && node --test uji-r2-sign.mjs
```

## Kartu kru: Lagu Acara (10 Des 2026)

**Disiapkan pemilik sebelum hari H (sekali):**
1. Di kelola, buat kode perangkat lalu ketuk **Pemutar kru (1 tombol)**.
2. Di iPad/laptop pemutar, ketik kode itu sekali. Kode tersimpan di perangkat tersebut.
3. Simpan halamannya ke layar utama (Bagikan → Tambahkan ke Layar Utama).
4. Sambungkan speaker (kabel aux lebih aman dari Bluetooth) dan remote/clicker Bluetooth.
5. Kalau perlu, iPad dikunci di halaman ini dengan Akses Terpandu.

**Kru di lokasi:**
1. Nyalakan speaker dan iPad, lalu buka ikon Lagu Acara.
2. Tekan tombol remote sekali (atau ketuk layar di mana saja). Musik langsung jalan.
3. Selama acara, pakai remote: tombol tengah/spasi = putar atau jeda, tombol kanan/PageDown = lagu berikutnya.

**Kalau mati atau di-restart:** buka ikon lagi lalu tekan remote sekali. Lagu lanjut dari posisi terakhir; kode tidak perlu diketik ulang.

**Catatan alat:**
- Browser tidak mengizinkan musik bunyi tanpa satu tekan. Satu tekan itu adalah tombol remote.
- Supaya benar-benar nol tekan, pemutar dijalankan di app pembungkus Android (seperti ALAT/piringan-tv) dengan izin putar otomatis.
- Clicker presentasi (PageDown/PageUp) paling andal. Remote "media" Bluetooth bekerja lewat tombol media sistem.
- Uji: `node produk/vinyl-player/uji-kru.mjs <server>`.

## Channel Koi (23 Des 2026, cabang channel-koi)

Saluran dengar bersama untuk website **Koi**, bukan Kenari. Rancangannya ada di vault `RANCANGAN/koi/channel-koi/`.

| Halaman | Alamat | Siapa |
|---|---|---|
| Siaran | `produk/vinyl-player/siaran/` | Pemilik Koi saja (login dasbor; SQL memeriksa `kk_staff.role = 'pemilik'`) |
| Dengar / TV karavan | `produk/vinyl-player/dengar/?st=koi` (`&kios=1` untuk TV) | Siapa saja |
| Chip website | repo Koi, `assets/channel.js` | Chat Poles UI Koi |

- **Database:** schema `public` (milik Koi) di `channel/channel.sql`, sengaja **tidak** masuk `gabung.py`. Sudah terpasang 23 Des. Batal: `channel/channel-batal.sql`. Uji: `node produk/vinyl-player/channel/uji-channel.mjs`.
- **File:** R2 `channel/<station>/<tanggal>/<id>.mp3|m4a` lewat r2-sign `mode: 'channel'`. Mode ini belum dideploy dan baru dideploy setelah "oke naik".
- **Pratinjau tanpa server:** `?contoh=1`. Siaran dan Dengar di dua tab saling terhubung lewat localStorage.
- **Pagar Kenari:** tidak ada `event_id`, alamat file wajib `channel/`, dan kelas hak acara/pribadi ditolak database.
- **Belum dibangun:** versi hemat 64 kbps saat unggah (`r2_key_hemat` masih null, mode hemat memakai file asli).

### Kartu kru: TV karavan (3 langkah)
1. Di TV, buka link `…/vinyl-player/dengar/?st=koi&kios=1` (pemilik menyimpannya sebagai bookmark).
2. Ketuk **Nyalakan suara TV** sekali. Ini wajib diulang setiap kali halaman dimuat ulang, karena browser melarang bunyi otomatis.
3. Kalau macet: muat ulang halaman, lalu ketuk lagi. Lagu tetap jalan dari daftar bawaan walaupun HP pemilik mati.

## Album, Lagu Disukai, antrean (23 Des)
- Dipakai dua halaman pemilik: `pribadi/` dan `siaran/`. Logika bersama tanpa tampilan: `bersama/album.js` (album, suka, penyimpanan) dan `bersama/antrean.js`.
- Album pribadi disimpan di `rak.json`, album siaran di `siaran.json`; keduanya di folder R2 `pribadi/<id pemilik>/`. Tidak ada perubahan database atau r2-sign.
- Gagal membaca file album = galat, bukan "kosong". Setiap ubahan diulang di atas data terbaru supaya perangkat tidak saling menimpa.
- "Atur urutan" di Semua lagu (siaran) mengubah urutan daftar bawaan website lewat `channel_track_set`.
- Belum ada: crossfade (Safari iPhone tidak mengizinkan halaman web mengatur volume), jadwal album per jam (perlu perubahan database).
- Uji: `node produk/vinyl-player/bersama/uji-album.mjs`; `python produk/vinyl-player/uji-album-layar.py pribadi` dan `... siaran`.

## Musik Koi pindah ke repo Koi (23 Des)
- Halaman siaran dan layar TV sekarang di repo Koi: `siaran/` dan `siaran/tv/` (koi.dkandco.id), login Admin Koi. Alamat lama `siaran/` dan `dengar/` di sini hanya mengantar ke sana.
- Yang tetap di repo ini: SQL `channel/`, r2-sign mode channel, lagu acara, dan Piringan Pribadi.
- Piringan Pribadi dan Musik Koi memakai salinan `album.js`, `antrean.js`, `vinyl.js`, `audio.js` masing-masing. Perbaikan bug di satu tempat perlu disalin ke tempat lain.
