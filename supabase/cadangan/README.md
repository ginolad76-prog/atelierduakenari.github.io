# Cadangan malam database Kenari

- **Kapan:** tiap hari sekitar 01.17 WITA, lewat GitHub Actions "Cadangan". Disimpan 90 hari sebagai berkas terkunci.
- **Merah** berarti malam itu tidak ada cadangan. Penyebabnya tertulis di halaman hasil jalannya.
- **Ikut:** semua tabel schema `kenari`. **Tidak ikut:** akun masuk (Supabase Auth) serta foto dan suara di R2.
- GitHub mematikan jadwal kalau repo tidak berubah selama 60 hari. Nyalakan lagi di tab Actions.

## Memulihkan

Butuh Node 22 dan sandi cadangan (`BACKUP_SANDI`, disimpan pemilik). Kerjakan di laptop, **di luar folder repo**, karena hasilnya berisi data klien.

1. GitHub › Actions › Cadangan › pilih malam yang hijau › unduh berkasnya di bagian Artifacts, lalu buka ZIP-nya.
2. Buat SQL pemulihan: `node supabase/cadangan/cadangan.mjs pulihkan <berkas.enc> <hasil.sql>`
3. Di database yang kosong, jalankan `supabase/JALANKAN-DI-USAHA.sql` lebih dulu.
4. Jalankan `hasil.sql`. Kalau masih ada acara klien di database itu, SQL-nya menolak dan tidak mengubah apa pun.
5. Hapus `hasil.sql`.

**Project Supabase baru:** buat dulu akun pemiliknya, lalu tambahkan `<uuid-akun-lama>=<uuid-akun-baru>` di ujung perintah langkah 2.

Uji pemulihan ke database tiruan: `node --test supabase/cadangan/uji-cadangan.mjs`. Belum pernah dipulihkan ke project Supabase sungguhan.
