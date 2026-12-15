-- Membatalkan Kuis Pengantin: menghapus fungsi dan tabel kuis_* (soal, peserta, jawaban ikut hilang). Tidak menyentuh events/guests.
drop function if exists public.kuis_status(text, text), public.kuis_gabung(text, text, text), public.kuis_jawab(text, text, int, int),
  public.kuis_maju(text, text, text), public.kuis_juara(text, text), public.kuis_ulang(text, text), public.kuis_kunci_baru(text),
  public.kuis__kru(text, text), public.kuis__papan(uuid, int), public.kuis__soal(uuid, int), public.kuis__sesi_hash(text), public.kuis__acara(text);
drop table if exists public.kuis_jawab, public.kuis_peserta, public.kuis_sesi, public.kuis_soal;
drop function if exists public.kuis__pilihan_ok(text[]);
