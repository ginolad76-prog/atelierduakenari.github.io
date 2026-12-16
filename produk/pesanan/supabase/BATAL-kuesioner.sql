-- Membatalkan Kuesioner klien + portal acara: hapus fungsi, tabel kuesioner, dan dua sakelar. Pesanan, tagihan, brief kru tidak disentuh
-- (isi brief yang sudah disalin tetap ada). PERINGATAN: jawaban kuesioner klien ikut terhapus.
drop function if exists public.kuesioner_klien(text), public.kuesioner_simpan(text, jsonb), public.kuesioner_salin(uuid);
drop table if exists public.kuesioner;
alter table public.uang_aturan drop column if exists kuesioner_aktif, drop column if exists portal_aktif;
