# Rencana tema undangan (perintah pemilik, 1 Des 2026)

Pemilik: minimal 15 tema, masing-masing unik. Ada yang interaktif, yang seni, yang adat, yang pahlawan super, dan yang untuk acara selain pernikahan. Semua punya pemutar musik yang bisa diatur klien. Standar: `brand/STANDAR-DESAIN.md`. Acuan mutu: gaya Jawa (lukisan asli, pintu gunungan, sampul poster).

Tiap tema wajib punya **satu gagasan**, **satu pembuka yang hanya dimiliki tema itu**, dan **bahan gambar yang sah** (karya antik domain publik/CC0, foto klien, atau gambar yang dibuat khusus). Dua tema tidak boleh memakai pembuka atau susunan sampul yang sama.

## Daftar tema

**29 Des 2026:** tema nomor 2, 4 sampai 6, 7 sampai 10, 12, 13, 15 sampai 17, 19 sampai 21, Bugis lama, dan tema dari audit pesaing (Pusaka Senja, Lukis Nusantara, Taman Mawar, Ruang Teduh) sudah dihapus atas keputusan pemilik. Daftar di bawah disimpan sebagai bank gagasan. Mengembalikan satu tema: ambil foldernya dari commit 527371d.

| No | Tema | Jenis | Gagasan | Pembuka khas | Bahan gambar | Status |
|---|---|---|---|---|---|---|
| 1 | Jawa | adat | Gunungan adalah Mahameru | Gunungan wayang terbelah | Cetakan 1869, buku wayang 1923 | **acuan, hampir selesai** |
| 2 | Jawa Keraton | adat | Pusaka keraton | Tirai beludru dan lampu gantung | Foto keraton karya Cephas (CC0) | perlu lukisan |
| 3 | Bugis: Dermaga Senja | adat | Bertamu ke rumah panggung, dari gerbang sampai teras laut | Berjalan di dermaga melewati gerbang walasuji | Model 3D sendiri (lamming, bosara, walasuji), foto rumah Bugis CC BY, ukiran kapal lama | pratinjau 26 Des 2026, menunggu oke pemilik |
| 4 | Banjar | adat | Pasar terapung, sungai kehidupan | Jukung membelah air | Cetakan Sungai Barito/Martapura abad ke-19 | perlu lukisan |
| 5 | Kutai & Dayak | adat | Mahakam dan hutan | Daun hutan tersibak | Cetakan Mahakam (Bock, 1881) | perlu lukisan |
| 6 | Peranakan Tionghoa | adat | Seribu Tahun Bersama (百年好合) | Pintu lak merah berpanel peony, 囍 emas terbelah | Peony antik, bebek mandarin, kuau emas, Pecinan Batavia, rumah Tionghoa vektor | selesai 2 Des 2026 (template tema adat) |
| 6b | Tionghoa: Rumah Peranakan | adat | Bertamu ke rumah Peranakan, dari pintu merah sampai taman belakang | Nama di papan lak, pintu 囍 terbuka, kamera berjalan masuk tanpa potongan | Model 3D sendiri, peony dan mawar domain publik | tayang 26 Des 2026 |
| 7 | Islami | adat/agama | Cahaya di serambi | Lengkung mihrab menyala | Ornamen geometris dan kaligrafi domain publik | perlu lukisan |
| 8 | Taman Cat Air | seni | Kebun botani | Halaman buku botani terbuka | Pelat botani 1800-an | perlu lukisan |
| 9 | Surat & Perangko | seni | Surat cinta lewat pos | Amplop disobek, cap pos | Perangko dan kartu pos lama | sampul khas ada |
| 10 | Scrapbook Polaroid | seni | Album tempel | Foto polaroid jatuh satu per satu | Foto klien | sampul khas ada |
| 11 | Pixel Kenangan | interaktif | Gim 8-bit: bantu pengantin bertemu | Tekan START, gim kecil | Pixel art buatan sendiri | ada |
| 12 | Tiket Bioskop | interaktif | Kisah kita tayang perdana | Tiket disobek, hitung mundur film | Foto klien sebagai poster film | sampul khas ada |
| 13 | Vinyl & Kaset | interaktif | Lagu kita | Jarum piringan diturunkan, musik mulai | Sampul album dari foto klien | sampul khas ada |
| 14 | Modern Minimal | modern | Hanya huruf dan foto | Garis tipis menggambar nama | Foto klien | ada |
| 15 | Komik Pahlawan | pahlawan super | Si kecil jadi pahlawan hari ini | Halaman komik: tiga panel muncul satu per satu, balon kata menyapa tamu, lalu BOOM! memenuhi layar | Sampul dan panel atap buatan ComfyUI lokal (`themes/komik/SUMBER-LUKISAN.md`), **tanpa tokoh berlisensi**; kartu Hero Stats (`hero_stats`) dan kartu akses QR | **ada, contoh `contoh-komik`** |
| 16 | Ulang Tahun Anak | acara lain | Pesta balon | Balon dipecahkan dengan ketukan | Ilustrasi buatan sendiri | ada |
| 17 | Pesta & Sweet Seventeen | acara lain | Malam lampu disko | Bola disko menyala | Foto klien | ada |
| 18 | Syukuran (aqiqah, khitanan, wisuda, peresmian) | acara lain | Undangan resmi serbaguna | Pita dipotong | Label kertas dan lencana | **baru** |
| 19 | Segel Lilin | seni | Janji yang disegel dengan tangan | Segel lilin diketuk sampai retak, tutup amplop terbuka, tamu menarik kartu keluar dengan pita | Segel, kertas kapas, dan bunga pres buatan ComfyUI lokal (`themes/segel-lilin/SUMBER-LUKISAN.md`) | **ada, contoh `contoh-segel-lilin`** |
| 20 | Kota Neon | interaktif | Kota pantai senja tahun 80-an, diceritakan seperti gim dunia terbuka | Layar loading: foto pasangan jadi tiga panel poster, bilah muat, tips, lalu spanduk "Misi baru" | Semua gambar SVG/CSS buatan sendiri (matahari bergaris, gedung, palem, flamingo, mobil, peta GPS), foto klien; musik synthwave WebAudio (`themes/kota-neon/SUMBER.md`). **Tanpa logo, nama, tokoh, peta, atau huruf gim mana pun** | **ada, contoh `contoh-kota-neon`** |
| 21 | Strip Photobooth | interaktif | Undangan adalah strip pertama album acara | Mesin booth mencetak strip 4 foto (kertas ditarik bertahap, lepas dan berayun); acara, RSVP, amplop jadi strip yang digeser | Strip digambar kode iPadBooth sendiri, jadi kaki strip sama dengan cetakan booth hari H; 4 warna (Ivory, Dusty blue, Marun, Hitam film) | live 10 Des 2026 |
| 22 | Gebyok Asri | adat, **produk entry** | Pintu gebyok dibuka, tamu masuk ke dunia lukisan yang terus bergerak | Film pintu gebyok jati terbuka sampai joglo di kaki air terjun, lalu melebur ke bingkai gebyok berisi foto | Pustaka studio, keluarga bukit (lihat SUMBER.md tema) | **live** 23 Des 2026 |
| 23 | Rumah Kenari | umum (bukan adat) | Datang bertamu ke rumah di ujung taman, disambut sepasang kenari | Gerbang besi terbuka, kamera masuk ke taman, berhenti di depan air mancur | Susunan sendiri dari pustaka studio + kenari merek (lihat SUMBER.md tema) | pratinjau 24 Des 2026, menunggu oke pemilik |
| 24 | Kampung Pesta | umum | Undangan yang dijelajahi: tamu jadi tokoh di kampung di atas air | Pilih tokoh, gerbang dibuka, tokohnya berjalan masuk | Model 3D sendiri (Blender) | tersambung mesin undangan 26 Des 2026, menunggu oke pemilik |
| 25 | Kereta Malam | umum | Menikah di kereta malam: berangkat berdua, sampai di pagi yang sama | Nama di papan stasiun, pintu gerbong terbuka, kamera naik tanpa potongan | Model 3D sendiri, litografi Jawa 1869, bunga Redouté, motif Morris | tayang 27 Des 2026 |

Urutan kerja: selesaikan Jawa, lalu satu per satu ke bawah. Tema adat memakai resep lima bahan di `brand/STANDAR-DESAIN.md`; lukisannya disiapkan chat utama dengan `alat-lukisan/`.

Aturan pahlawan super: gaya komik buatan sendiri (panel, titik halftone, balon kata). Dilarang memakai nama, kostum, logo, atau warna khas tokoh milik pihak lain.

## Pemutar musik (semua tema)

Sekarang hanya ada satu tombol nyala/mati untuk satu lagu. Yang diminta pemilik: klien bisa mengatur musiknya.

- **Klien mengatur di dasbor** (`events.config.musik`): daftar 1–3 lagu (unggah MP3/M4A atau tempel tautan berkas), judul dan penyanyi tiap lagu, detik mulai, lagu mana yang pertama, volume awal, dan putar otomatis setelah undangan dibuka (ya/tidak). `ev.music` lama tetap jalan sebagai satu lagu.
- **Tamu melihat pemutar kecil**: tombol putar/jeda, judul lagu berjalan, garis waktu, tombol lagu berikutnya kalau lagunya lebih dari satu. Bisa dilipat jadi satu tombol bulat. Musik baru mulai setelah tamu mengetuk "Buka Undangan" (aturan browser), dan berhenti saat tab disembunyikan.
- **Bentuk mengikuti tema**: piringan berputar (Vinyl), gulungan kaset, gong kecil (Jawa), not pixel (Pixel), balon kata (Komik). Bawaan: pil sederhana dua warna tema.
- Aksesibel: label tombol jelas, bisa dipakai papan ketik, menghormati "kurangi gerakan".

## Brief pemilik "Master Build" (1 Des 2026): 11 tema dan multi-acara

Brief ini dipetakan ke daftar di atas, bukan dibangun ulang dari nol. Arsitektur tetap (GitHub Pages + Supabase, lihat `.claude/skills/atelier-invitation-architect/SKILL.md`); Next.js tidak dipakai karena GitHub Pages tidak menjalankan server dan semua kebutuhannya sudah ada di Supabase.

| Brief | Tema kita | Yang sudah ada | Yang ditambah |
|---|---|---|---|
| 01 Arcade & mini-game | 11 Pixel Kenangan | Gim 8-bit, tombol START | Skor tamu masuk papan peringkat di buku tamu (tabel `game_scores`) |
| 02 Royal Nusantara | 1 Jawa, 3 Bugis, 2 Jawa Keraton | Jawa acuan; Bugis dan Keraton perlu lukisan | Sunda, Minangkabau, Bali dengan resep lima bahan; kartu tata cara prosesi |
| 03 Komik pahlawan | 15 Komik Pahlawan | Belum ada | Panel halftone, kartu "Hero Stats" tuan acara, tiket QR bergaya kartu akses. Tanpa tokoh berlisensi |
| 04 Vinyl & kissaten | 13 Vinyl & Kaset | Sampul khas ada | Jarum turun saat putar, sakelar Side A (jadwal, lokasi) / Side B (kisah, dress code), titip lagu (`song_requests`) |
| 05 Linen & segel lilin | **baru: Segel Lilin** | Belum ada | Amplop kertas katun, segel lilin diketuk, kartu ditarik keluar, Cormorant Garamond, tanda tangan di RSVP |
| 06 Film & Polaroid | 10 Scrapbook Polaroid | Sampul khas ada | Polaroid dibalik untuk membaca cerita, bingkai roll 35 mm, dinding foto tamu (pakai QR Digicam) |
| 07 Rumah kaca botani | 8 Taman Cat Air | Perlu lukisan | Cahaya menembus daun, kelopak melayang saat digulir, kartu ucapan botani |
| 08 Bioskop indie | 12 Tiket Bioskop | Sampul khas ada | Hitung mundur 5-4-3-2-1, RSVP dengan geser untuk menyobek tiket |
| 09 Neon & hologram | 17 Pesta & Sweet Seventeen | Bola disko | Kartu kilau hologram mengikuti sentuhan dan gyroscope, hitung mundur digital |
| 10 Paspor & boarding pass | **baru: Paspor** | Belum ada | Paspor dan boarding pass, cap kota, barcode per tamu, info sekitar lokasi |
| 11 Gala malam | **baru: Gala Malam** | Belum ada | Arang obsidian, garis emas sampanye; untuk korporat, wisuda, resepsi malam |

### Multi-acara (`config.jenis`)

`wedding` (bawaan), `birthday`, `religious_family`, `milestone`, `corporate_community`. Jenis menentukan label tuan acara, bagian yang tampil (amplop bisa dimatikan untuk korporat), dan pertanyaan RSVP tambahan (`config.rsvp_tanya`: jumlah tamu, menu/alergi, ukuran kaos, pertanyaan bebas). Tema tidak menentukan jenis: semua tema harus jalan untuk semua jenis.

### Pembagian kerja

## Tema unggulan dari audit pesaing (2 Des 2026)

- **Pusaka Senja** (`themes/pusaka-senja`): arsip hangat; pembuka segel lilin pada map bertali, tampilan belah dua di layar lebar, pemutar piringan, kartu ucapan gaya catatan arsip.
- **Ruang Teduh** (`themes/ruang-teduh`): minimalis arsitektural; pintu batu bergeser, huruf nama naik, kartu acara kaca buram di atas foto tempat, galeri asimetris.
- Halaman pratinjau berdampingan: `pratinjau/` (uji nama tamu lewat `?kepada=`).

- **Chat Undangan:** tema, engine, `config.jenis` di engine, pemutar musik, dan tabel baru milik undangan (`song_requests`, daftar kado anti-kembar, `game_scores`, ucapan realtime).
- **Chat utama:** dasbor (`produk/pemilik/`): pilihan jenis acara, pertanyaan RSVP, impor tamu dari CSV, link WhatsApp pribadi per tamu, ekspor laporan kehadiran.
- **Buku Tamu:** check-in QR hari-H (sudah ada) dan papan peringkat skor gim.
- **QR Digicam:** dinding foto tamu dengan moderasi.
