-- Membatalkan Calon Klien: menghapus fungsi dan tabel calon_klien. Acara yang sudah dibuat dari calon klien TIDAK dihapus.
drop function if exists public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text), public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text),
  public.calon_jadikan(uuid), public.ajak_kode_buat(uuid);
drop table if exists public.ajak_kode;
drop table if exists public.calon_klien;
