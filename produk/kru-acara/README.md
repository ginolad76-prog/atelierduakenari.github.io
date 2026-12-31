# Kru Acara · Atelier Dua Kenari

Untuk tenaga lepas atau karyawan Koi yang dibayar per acara. Rancangan: `RANCANGAN/kenari/kru-acara/spec.md` (di vault, bukan di repo).

- **Kru:** buka `produk/kru-acara/`, masukkan kode kru. Kodenya sama dengan kode Cek Barang dan hanya perlu dimasukkan sekali. Langkahnya: Terima tawaran → sehari sebelum acara baca brief → di gedung tekan **Saya sudah sampai** → cek tas lewat Cek Barang sebelum pulang.
- **Pemilik:** Dasbor › Acara › tab **Kru**:
  - isi brief dan nilai acara;
  - tambah kru (orang baru otomatis dibuatkan kode);
  - kirim tawaran lewat WA;
  - tandai honor dibayar (tunai/transfer);
  - lihat untung bersih acara.
- **HP kru mati:** pemilik menekan "Catat hadir" di dasbor.
- **Kru lupa kode:** buat kode baru di Cek Barang › Kru, lalu cabut kode lama.
- **Database:** `supabase/kru-acara.sql`, masuk ke `supabase/JALANKAN-DI-USAHA.sql` lewat `python supabase/gabung.py`. Uji: `node produk/kru-acara/supabase/uji.mjs` (PGlite lokal, tidak menyentuh database asli).
- **Batas akses dijaga di database:**
  - kru hanya melihat tugasnya sendiri;
  - brief terbuka H-1 sampai H+1 WITA;
  - kru tidak pernah menerima nilai acara, data tamu, atau koordinat.

## Panduan kru

`panduan.html` dibuka dari tombol Panduan kerja. Isinya tidak ada di repo ini (publik), hanya di database: `supabase/panduan.sql`. Pasang SQL dulu, baru halamannya. Sakelar, pesan pemilik, siapa yang membaca, dan Kembalikan: dasbor pemilik > Akun > Panduan kru. Uji: `node produk/kru-acara/supabase/uji-panduan.mjs` dan `python produk/kru-acara/tes/uji-panduan.py http://127.0.0.1:<port>`.
