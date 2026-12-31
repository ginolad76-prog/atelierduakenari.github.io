-- Membatalkan panduan.sql. Isi, catatan, dan riwayat baca panduan ikut terhapus; kode kru dan Kru Acara tidak tersentuh.
drop function if exists public.panduan_buka(text, text, int), public.panduan_lihat(), public.panduan_sakelar(boolean), public.panduan_catat(text, text), public.panduan_kembalikan(text, text);
drop table if exists public.panduan_baca, public.panduan_langkah, public.panduan_topik, public.panduan_setelan;
