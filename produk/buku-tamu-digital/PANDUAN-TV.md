# Panduan Pemasangan Layar TV · untuk Kru Dua Kenari

Waktu pasang ±15 menit. Lakukan **paling lambat 1 jam sebelum tamu datang**.

## Yang dibawa

- Laptop (Chrome atau Edge) + charger, **atau** smart TV yang ada browsernya.
- Kabel HDMI, dan colokan atau terminal listrik.
- HP kru untuk tes kirim ucapan.
- Kertas cetak QR formulir (cadangan kalau QR di TV kurang jelas): buka formulir dari halaman moderasi, lalu cetak.
- Hotspot cadangan (HP kedua), karena sinyal gedung sering jelek.

## Langkah di lokasi

1. Sambungkan laptop ke TV dengan HDMI. Di laptop, tekan `Windows + P` lalu pilih **Duplikat** atau **Hanya layar kedua**.
2. Atur laptop supaya tidak tidur:
   - Pengaturan → Sistem → Daya → Layar & tidur → **Tidak pernah**, saat dicolok listrik.
   - Matikan juga screensaver.
3. Sambungkan laptop ke Wi-Fi gedung atau hotspot.
4. Buka link TV dari halaman moderasi: tombol **Buka layar TV**. Contoh alamat: `.../buku-tamu-digital/tv/?e=laras-bima&mode=kenari`
   Kalau undangannya dikunci, tambahkan `&d=` dan kode perangkat acara di akhir alamat. Tanpa kode, ucapan dan nama tamu tidak dikirim ke layar.
5. Klik **Mulai layar penuh**. Kalau keluar dari layar penuh, tekan `F`.
6. Tes kirim ucapan:
   - Pindai QR di pojok TV dengan HP kru, lalu kirim ucapan "Tes kru".
   - Dalam ±10 detik ucapan itu harus muncul di TV.
7. Sembunyikan ucapan tes:
   - Buka halaman moderasi di HP kru, lalu tekan **Sembunyikan** pada "Tes kru".
   - Dalam ±5 detik ucapan itu harus hilang dari TV.
8. Dari tempat duduk tamu terjauh (±3 m), cek bahwa tulisan terbaca dan QR bisa dipindai.

## Saat acara

- Pesan merah **"Sinyal putus"** di pojok kanan atas: TV tetap memutar ucapan yang sudah ada. Pindah ke hotspot, dan ucapan baru akan masuk lagi dengan sendirinya.
- Ada ucapan yang tidak pantas: buka moderasi → **Sembunyikan**. Ucapan itu hilang dari TV dalam ±5 detik.
- Klien minta semua ucapan dicek dulu: di moderasi, nyalakan **Tampil di TV hanya setelah disetujui**. Setelah itu, setiap ucapan perlu ditekan **Setujui** dulu.
- TV macet atau putih: tekan `F5` untuk memuat ulang, lalu klik **Mulai layar penuh**. Ucapan tidak hilang.
- Jangan tutup tab TV dan jangan biarkan laptop kehabisan baterai.

## Setelah acara

1. Buka **Buku tamu & PDF** dari halaman moderasi.
2. Tekan **Unduh PDF**:
   - pilih **Simpan sebagai PDF**;
   - ukuran **A5**;
   - centang **Grafik latar**.
3. Untuk mode Pohon Tumbuh: buka **Poster pohon** → **Unduh PNG**.
4. Simpan PDF dan PNG ke Google Drive klien (folder serah terima).

## Belum diuji (perlu dicek di uji coba pertama)

- Jalan terus selama 5 jam di laptop lama dan smart TV. Lakukan uji coba sekali di toko sebelum acara pertama.
- Browser bawaan smart TV, karena sebagian tidak mendukung layar penuh atau Wake Lock. Kalau ragu, pakai laptop + HDMI.

## Tablet polaroid & check-in (kalau dipesan)

1. Minta kode perangkat ke pemilik. Kode dibuat dengan `device_new`, satu kode per tablet per acara.
2. **Tablet polaroid:**
   - Buka `.../buku-tamu-digital/polaroid/index.html?e=<slug>&d=<kode>`, lalu izinkan kamera.
   - Taruh di meja dengan cahaya terang dari depan tamu.
   - Pasang ke layar utama ("Tambahkan ke Layar Utama") dan aktifkan *Guided Access* (iPad) atau *Sematkan layar* (Android) supaya tamu tidak bisa keluar.
3. **Tablet check-in** (di meja penerima tamu):
   - Buka `.../buku-tamu-digital/checkin/index.html?e=<slug>&d=<kode>`.
   - Penerima tamu mengetik sebagian nama tamu, lalu ketuk namanya. Avatar pixel tamu akan berjalan masuk di bagian bawah TV.
4. Tes sebelum tamu datang:
   - Ambil satu polaroid. Polaroid itu harus muncul di moderasi, tab **Polaroid**. Sembunyikan setelah tes.
   - Lakukan satu check-in. Avatarnya harus muncul di TV.
5. Pesan **"… menunggu sinyal untuk diunggah"** di pojok tablet: biarkan tablet tetap menyala dan terhubung. Foto terkirim sendiri begitu ada sinyal.
