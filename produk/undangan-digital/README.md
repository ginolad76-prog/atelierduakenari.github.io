# Undangan Digital · Atelier Dua Kenari

Status: ada mesin undangan dan 10 gaya. Dijual: Gebyok Asri, Rumah Kenari, Serambi Malam, Dermaga Senja, Kampung Pesta, Rumah Peranakan, Kereta Malam. Gaya lama yang masih dipakai acara atau layanan lain: Keraton Jawa, Pixel Kenangan, Modern Minimal. Dua puluh satu gaya lama dihapus 29 Des 2026 (keputusan pemilik); isinya masih ada di riwayat Git, commit 527371d.

## Coba di laptop

```powershell
cd "tjap-dua-merpati/produk/undangan-digital"
python -m http.server 8080
```

Buka `http://localhost:8080/`, lalu pilih contoh. Undangan harus dibuka lewat server seperti ini; kalau dibuka dengan klik dua kali (`file://`), datanya tidak bisa dimuat.

Alamat undangan: `/u/?e=<slug>&u=<kode tamu>`. Contoh: `/u/?e=contoh-pixel&u=k7x2`. Tanpa `u`, tamu menulis namanya sendiri di RSVP dan ucapan.

## Dua mode

| Mode | Kapan | Data acara | RSVP & ucapan |
|---|---|---|---|
| **Demo** | `config.js` masih kosong | `events/<slug>.json` | Tersimpan di HP tamu saja (localStorage) |
| **Live** | `config.js` diisi URL + anon key Supabase | Tabel `events` lewat fungsi `get_event` | Tersimpan di Supabase |

## Menyambungkan Supabase (sekali saja)

1. Buat project Supabase **baru** (terpisah dari Tjap Dua Koi).
2. Buka **SQL Editor**, tempel isi `supabase/schema.sql`, lalu jalankan.
3. Salin **Project URL** dan **anon / publishable key** ke `config.js`. Jangan pernah memasukkan `service_role` key.
4. Sebelum halaman admin (Fase 2) selesai, acara baru ditambah lewat SQL Editor sebagai pemilik. Isi `config` sama persis dengan file `events/contoh-*.json`.

Keamanan:
- Tamu tidak bisa membaca atau mengubah tabel langsung, hanya memanggil 4 fungsi.
- Ucapan dibatasi 3 per 10 menit per tamu dan dilengkapi jebakan anti-spam (honeypot).
- Tamu bisa memilih menyembunyikan namanya.

## Membuat acara baru (mode demo)

1. Salin `events/contoh-minimal.json` menjadi `events/<nama-acara>.json`.
2. Ubah isinya:
   - `style`: `gebyok-asri`, `rumah-kenari`, `serambi-malam`, `dermaga-senja`, `kampung-pesta`, `rumah-peranakan`, `kereta-malam`, `jawa`, `pixel`, atau `minimal`
   - Nama, tanggal (format `2027-09-11T18:30:00+08:00` untuk WITA), dan jadwal.
   - Tamu di `demo_guests`: kode 4–16 huruf kecil/angka, diikuti nama tamu.
3. Musik: taruh file .mp3 di folder `musik/`, lalu isi `"music": "../musik/nama-lagu.mp3"`. Bisa juga link lengkap dari R2. Tanpa `music`, gaya Pixel memakai lagu chiptune bawaannya.
4. Warna khusus klien: isi `"theme": { "bg": "#...", "fg": "#...", "accent": "#...", "card": "#..." }`.

5. Hapus `"is_sample": true` supaya label CONTOH hilang.

### Tema acara = sumber tema semua layanan

Setiap `events/contoh-<gaya>.json` punya blok `theme` lengkap. Formatnya sama dengan `events.config.theme`, jadi bisa langsung disalin ke acara klien:

```json
"theme": { "bg": "#2A1215", "fg": "#F7EDE6", "accent": "#E8B4A0", "card": "#4A2328",
           "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "scrapbook" }
```

- `bg`, `fg`, `accent`, `card` berisi warna bawaan gaya, sama dengan variabel di `themes/<gaya>/theme.css`. Undangan memakai keempat nilai ini sebagai variabel CSS, jadi klien yang minta warna lain cukup mengubahnya di sini.
- `font_display`, `font_body`, `motif` dibaca produk lain (telepon, booth, digicam, buku tamu, serah terima) lewat `produk/bersama/tema.js`, supaya satu acara terlihat seragam. `motif` selalu sama dengan `style`.
- Gaya baru wajib punya `events/contoh-<gaya>.json` dengan blok `theme` lengkap.

### Bagian opsional (muncul hanya kalau diisi)

Contoh lengkap ada di `events/contoh-minimal.json`.

| Kunci | Isi | Tampil sebagai |
|---|---|---|
| `story` | `[{ "date", "title", "text", "photo": { "src", "alt", "pos" } }]`, `photo` opsional | Cerita kami (timeline), dengan foto per cerita kalau diisi |
| `gallery` | `[{ "src", "alt", "caption" }]`, `src` = link `https://` atau file di repo (`../events/foto/...`) | Galeri, gambar dimuat saat digulir |
| `dress_code` | `{ "text", "colors": ["#hex", ...] }` | Kartu dress code + contoh warna |
| `rules` | `["...", "..."]` | Kartu "Mohon diperhatikan" |
| `turut` | `["Keluarga Besar Bapak ...", ...]`, maks. 30 | "Turut mengundang" di bawah nama pada bagian penutup |
| `livestream` | `{ "url": "https://...", "label", "note" }` | Kartu siaran langsung. Link YouTube (watch, youtu.be, `/live/ID`) diputar di dalam undangan saat diketuk, plus tombol "Buka di YouTube". Link lain jadi tombol saja |
| `schedule[].notes` | teks | Petunjuk parkir/arah di kartu jadwal |
| `kredit` | `false` | Menyembunyikan "dibuat oleh dua kenari" (paket premium) |
| `jenis` | `wedding` (bawaan), `birthday`, `religious_family`, `milestone`, `corporate_community` | Label sampul, judul bagian (Mempelai / Yang berulang tahun / Keluarga / Yang kami rayakan / Penyelenggara), kalimat penutup. `corporate_community` menyembunyikan amplop |
| `musik` | `{ "lagu": [{ "src": "https://… atau ../musik/x.mp3", "judul", "penyanyi", "mulai": 30 }], "pertama": 0, "volume": 0.7, "otomatis": true }`, maks. 3 lagu | Pemutar kecil: tombol putar/jeda bulat, judul berjalan, garis waktu, tombol lagu berikutnya (kalau lebih dari satu). Judul tampil 6 detik lalu terlipat. Musik mulai setelah "Buka Undangan" (kalau `otomatis` bukan `false`), jeda saat tab disembunyikan, lagu berulang dari detik `mulai`. `music` lama tetap jalan sebagai satu lagu |
| `hero_stats` | `[{ "label": "Keberanian", "nilai": 9 }]`, nilai 1-10, maks. 5 | Kartu "Hero stats" di bawah nama (gaya Komik Pahlawan) |
| `gambar_tema` | `{ "sampul": url, "sampul_ada_nama": true, "aksi": url, "ledak": url }`, semua opsional | Lapisan custom klien (skill 4A). `sampul`: satu gambar utuh dari Canva yang menggantikan sampul tema Jawa, Bugis, dan Komik (tema lain memakai `sampulKlien: true` di theme.js untuk ikut). Nama, tamu, dan tombol tampil di kartu bawah; `sampul_ada_nama` menyembunyikan nama kalau sudah tertulis di gambar. Gambar gagal dimuat = lukisan bawaan kembali. `aksi`, `ledak`: panel Komik. Diisi di dasbor (Isi undangan, Sampul khusus pasangan), disimpan di penyimpanan acara klien, tidak di repo |
| `pintu` | `{ "aktif": true, "kode": "MELATI25", "wa": "62812…" }`, `kode` dan `wa` opsional | **Pintu Tamu**: undangan hanya terbuka untuk tamu dengan link pribadi (`?u=`). Link umum atau link yang diteruskan hanya menampilkan sampul; tamu bisa mengetik kode bersama + nama (otomatis jadi tamu grup "Kode bersama") atau minta izin (pengantin menyetujui/menolak di dasbor, tab Tamu). Selama aktif, RSVP/ucapan/konfirmasi hadiah tanpa kode tamu ditolak database. `pintu` tidak pernah dikirim ke tamu. SQL: `supabase/pintu.sql` |
| `palet` | `"hijau"` | Tema Komik versi hijau-ungu |
| `amplop` | `true` / `false` | Paksa amplop & kado tampil atau sembunyi, mengalahkan bawaan `jenis` |
| `rsvp_tanya` | `[{ "id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": true }]`; `tipe` = `angka`, `pilihan`, atau `teks`; `id` huruf kecil/angka/garis bawah, maks. 12 pertanyaan | Pertanyaan tambahan di RSVP, hanya untuk tamu yang hadir. Jawaban tersimpan di `rsvps.answers` (jsonb) lewat `submit_rsvp_v2`: angka jadi bilangan 0..999, teks maks. 200 huruf |

Menu lompat (Acara · Info tamu · RSVP · Ucapan · Galeri) otomatis berisi bagian yang ada. Gaya dengan meja jelajah tidak menampilkannya karena mejanya sudah jadi navigasi. Link selain `https://` dan file lokal ditolak, jadi data acara tidak bisa memuat skrip atau gambar dari situs lain.

### Grup tamu dan batas jumlah orang

- `schedule[].groups`: misalnya `["vip"]`. Jadwal itu hanya tampil untuk tamu dengan `guests.grp` yang cocok. Jadwal tanpa `groups` tampil untuk semua tamu.
- Batas orang per tamu dari `guests.max_pax` (lewat `get_event.guest_max`). Pilihan "Jumlah orang" di RSVP dibatasi ke angka itu, dan server juga memotongnya. Kalau kosong: 10 untuk tamu berkode, 5 untuk link umum.
- Mode demo: `demo_guests` boleh berisi `"kode": { "name": "...", "grp": "vip", "max": 2 }`. Contohnya ada di `events/contoh-minimal.json` (kode `v1p9`).

### Pratinjau link (WhatsApp, Instagram)

Tombol "Bagikan lewat WhatsApp" memakai `u/s/<gaya>.html?e=<slug>`. Halaman kecil itu berisi gambar pratinjau gaya (`og/og-<gaya>.jpg`, 1200x630, tulisan umum "Anda diundang" tanpa nama atau tanggal) lalu langsung meneruskan tamu ke undangan dengan kode yang sama. Link pribadi juga bisa dikirim dalam bentuk ini: `u/s/<gaya>.html?e=<slug>&u=<kode>`.
Setelah mengubah tampilan sampul atau menambah gaya, buat ulang gambarnya (server lokal di port 8790 harus jalan): `node produk/undangan-digital/buat-pratinjau.mjs`.

### QR check-in

Tamu dengan link pribadi (`&u=<kode>`) melihat "QR check-in di lokasi" di bawah RSVP. QR berisi link undangannya sendiri dan dibuat langsung di HP tamu oleh `engine/qr.js`, tanpa layanan luar, jadi kode tamu tidak terkirim ke pihak lain. Tablet check-in cukup memindai QR itu lalu membaca `e` dan `u` dari link. Link umum (tanpa kode) tidak menampilkan QR.

## Menambah gaya baru

**Tema berfilm (cara tercepat).** Pustaka studio punya puluhan film dengan susunan sama: pembuka, dunia, bingkai kosong. Pakai `engine/film.js` + `engine/film.css` seperti `themes/rumah-kenari/`: theme.js cukup berisi nama berkas film dan hiasan per bagian, theme.css cukup warna dan huruf. Cek `sample_aspect_ratio` filmnya dulu: yang 1080x1080 berpiksel 9:16 harus ditegakkan.

Buat folder `themes/<gaya>/` berisi:
- `theme.css`: variabel warna/huruf dan dekorasi, dengan awalan `.theme-<gaya>`.
- `theme.js`: mendaftarkan `window.UNDANGAN_THEME = { fonts, openLabel, open(stage, ev, guest), music? }`. Fungsi `open` mengembalikan Promise yang selesai saat momen pembuka berakhir.

Mesin otomatis melewati animasi pembuka kalau HP diset "kurangi gerakan".

Opsional, `ev.city` mengisi kota di cap pos gaya Surat & Perangko (bawaan: Samarinda).

Opsional, **meja jelajah**: isi `hub` di `theme.js` dengan `art` (gambar di folder tema), `title`, `hint`, dan `spots`.
Tiap spot berisi `to` (bagian tujuan: `hero`, `quote`, `countdown`, `schedule`, `rsvp`, `wishes`, `gift`), `label`, serta posisi `x`, `y`, `w`, `h` dalam persen.
Benda yang diketuk menggulir ke bagian itu, lalu muncul tombol "Kembali ke meja". Spot ke bagian yang kosong (misalnya tanpa `quote`) tidak ditampilkan. Contoh: `themes/scrapbook/`.

## Deploy ke GitHub Pages

Unggah folder `produk/undangan-digital/` ke repo GitHub Pages yang sudah dipakai. Hasilnya bisa dibuka di `https://<akun>.github.io/<repo>/undangan-digital/`.

## Catatan budaya

Untuk setiap gaya budaya: **periksa dengan keluarga klien** sebelum undangan dikirim (warna, motif, istilah acara). Simbol sakral tidak dipakai sebagai hiasan.

- **Kutai & Dayak:** hanya sulur ukir abstrak (pakis). Burung enggang, wajah/figur, dan benda ritual sengaja tidak dipakai karena bermakna sakral bagi banyak keluarga Dayak. Kalau keluarga klien ingin menambahkan motif tertentu, minta contoh dan izinnya dari mereka.
- **Banjar Sasirangan:** motif gigi haruan (zigzag) dan titik jumputan, pola kain sehari-hari. Warna kain bisa disesuaikan dengan pilihan keluarga.
- **Bugis Makassar:** pola kotak lipa' sabbe (sarung sutra). Gelar seperti "Andi" atau "Puang" ditulis persis sesuai permintaan keluarga.
- **Peranakan:** ubin bunga dan pintu kayu berukir. Hiasan 囍 hanya muncul bila label acara memuat "nikah"/"wedding". Tanyakan dulu apakah keluarga menginginkannya.

Gaya Keraton Jawa memakai gunungan dan batik kawung. Keduanya lazim dipakai sebagai dekorasi pernikahan Jawa, tapi tetap konfirmasikan ke keluarga klien setiap kali.

## Belum ada (fase berikutnya)

- Katalog gaya lengkap dan halaman admin (Fase 2)
- QR check-in, ucapan ke Buku Tamu Digital, dan kapsul waktu (Fase 4)
- Foto di Cloudflare R2. Galeri belum dibuat.

## Susunan berfokus foto (bawaan semua gaya, 30 Nov 2026)

Urutan: sampul foto penuh → foto pasangan besar dalam bingkai → kutipan di pita gelap → mempelai kiri-kanan → hitung mundur angka besar di atas foto → acara dengan foto lokasi → galeri ukuran campur (ketuk untuk membesarkan, geser di dalamnya) → RSVP dan ucapan berbentuk kartu tulisan → penutup "Terima kasih" di atas foto.
Semua kolom di bawah ini opsional. Tanpa foto, undangan tetap tampil dengan susunan lama.

| Kolom di data acara | Isi |
|---|---|
| `photos.cover` | Foto sampul penuh layar. Tidak dipakai kalau gaya punya adegan (`themes/<gaya>/adegan/latar.webp`). |
| `photos.hero` | Foto pasangan besar di awal isi, dalam bingkai khas gaya. |
| `photos.countdown`, `photos.closing` | Latar foto (diredupkan) untuk hitung mundur dan penutup. |
| `photos.venue` | Foto lokasi di atas kartu acara. |
| `couple: [{ full_name, parents, photo }]` | Bagian Mempelai. Kalau diisi, baris orang tua di bagian pembuka disembunyikan. |
| `closing` | Kalimat penutup. Bawaan: "Kehadiran dan doa restu Anda adalah hadiah terbaik bagi kami." |

Format foto: `{ "src": "https://…", "alt": "…", "w": 1080, "h": 1440, "pos": "50% 30%" }`. `pos` adalah titik fokus potongan.
Gaya bisa mengatur bentuk bingkai lewat `theme.bingkai` (path SVG di kotak 0..1; Jawa memakai gunungan), warna pita gelap lewat `--gelap`, dan warna garis bingkai lewat `--bingkai-warna`.
Foto contoh: lihat `events/foto-contoh/SUMBER.md`.

## Pilihan tambahan (data acara)

| Kolom | Isi |
|---|---|
| `tanpa_foto: true` | Versi tanpa foto: monogram inisial di sampul, pembuka, dan mempelai; hitung mundur dan penutup jadi pita gelap; galeri foto disembunyikan. |
| `sampul: "lengkung"` | Sampul berlapis: foto `photos.cover` di dalam bingkai gaya, sulur di empat pojok (gaya bisa mengganti lewat `theme.sudut`). |
| `monogram: true` | Monogram di sampul walau tanpa foto sampul. Monogram selalu ada di penutup. |
| `huruf: "script"` | Nama dan judul bagian memakai huruf tulisan tangan gaya (`theme.script = { family, url }`, bawaan Great Vibes). |
| `couple[].instagram` | Nama akun (`@nama` atau link) tampil sebagai tombol di bagian mempelai. |
| `story[]` | Cerita cinta. Template 4 tahap: Bertemu, Saling mengenal, Lamaran, Menikah (lihat `contoh-jawa.json`). |
| `videos: [{ youtube, title }]` atau `[{ src, title }]` | Video di bagian galeri. YouTube baru dimuat saat diketuk (youtube-nocookie). |
| `gift_address: { name, phone, address }` | Alamat kirim kado + tombol salin. |
| `qris: { src, alt }` | Gambar QRIS dari pengantin. |
| `konfirmasi_hadiah: true` | Formulir "Konfirmasi sudah kirim hadiah" di mode live (butuh RPC `submit_gift`). Di mode demo selalu tampil. |
| `suka_ucapan: true` | Tombol suka di ucapan pada mode live (butuh RPC `like_wish`). Di mode demo selalu tampil. |
| `paket['telepon-pesan-suara'].tambahan` berisi `pesan-jauh` | Tombol "Kirim pesan suara" di bagian ucapan, hanya untuk tamu berkode. |

Ucapan membaca kolom opsional dari `get_wishes`: `id`, `attend` (`yes`/`no` dari RSVP), `reply` (balasan pengantin), `likes`.
Tombol "Buat gambar Story IG" membuat gambar 1080×1920 di HP tamu (foto dalam bingkai atau monogram, nama, tanggal).

## Pola monogram (1 Des 2026)

Inisial pasangan di dalam bingkai gaya (Jawa: gunungan), diulang selang-seling. Dipakai di pita gelap (kutipan, hitung mundur dan penutup versi tanpa foto), sampul lengkung, dan tepi kredit.
Layanan lain bisa membuat pola yang sama: `window.DK_POLA({ huruf: ['S','W'], bingkai: '<path 0..1>', warna: '#C99A45', alpha: .2 })` mengembalikan nilai CSS `url("data:image/svg+xml,…")`.
Simbol pernikahan umum (cincin, merpati, mawar) tidak dipakai di contoh. Burung di sampul sekarang hanya bila gaya memintanya lewat `theme.adegan.partikel`.

## Kirim ke tamu tanpa daftar tamu

Link `u/?e=<slug>&kepada=<Nama>` menampilkan nama itu di sampul ("Kepada Yth.") dan mengisi kolom nama RSVP/ucapan. Untuk yang punya acara, berikan link alat `kirim/?e=<slug>&g=<gaya>`: mereka tulis nama tamu satu per baris, pilih pesan (salam Islami atau umum, boleh diubah), lalu tekan Kirim WA per tamu. Tamu dengan kode (`&u=`) tetap memakai nama dari daftar tamu.

## Racik (mix and match)

`racik/` adalah halaman katalog: pilih tema dasar, palet warna (24 palet hasil audit pesaing), pasangan huruf, model sampul, bingkai foto, tombol, kartu, hitung mundur, dan menu bawah. Pratinjaunya memakai undangan contoh dengan `?racik=<base64 JSON>`.
Untuk acara sungguhan, simpan hasilnya di data acara sebagai `"racik": { "palet": {"bg","fg","accent","card"}, "huruf": {"judul","isi"}, "sampul", "bingkai", "tombol", "kartu", "hitung", "menu" }`. Nilai yang tidak dikenal diabaikan.
