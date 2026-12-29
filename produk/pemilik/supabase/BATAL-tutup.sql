-- Batalkan tutup.sql di project bersama: penjaga dilepas dari semua tabel, semua layanan kembali menerima kiriman.
-- Sakelar website lain dan riwayatnya tidak disentuh. Layar tamu masih membaca isi.tutup: buka dulu semua layanan dari dasbor sebelum menjalankan ini.
drop function if exists kenari.tutup__jaga() cascade;
