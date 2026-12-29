-- Batalkan sakelar.sql di project bersama. Website kembali ke isi bawaan. Menghapus riwayat sakelar!
drop function if exists kenari.tutup__jaga() cascade;   -- penjaga "tutup sementara" membaca tabel ini: lepas dulu, supaya layanan tidak ikut mati
drop policy if exists undangan_pemilik_website on storage.objects;   -- gambar website yang sudah diunggah tetap ada
drop function if exists kenari.sakelar_baca(), kenari.sakelar_riwayat(), kenari.sakelar_simpan(jsonb, int), kenari.sakelar_kembalikan(int, int),
  kenari.sakelar__tambah(jsonb, int, int), kenari.sakelar__periksa(jsonb), kenari.sakelar__isian(jsonb), kenari.sakelar__daftar(jsonb, text[]);
drop table if exists kenari.sakelar_versi;
