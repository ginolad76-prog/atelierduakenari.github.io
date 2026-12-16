-- Membatalkan Calon Klien: menghapus fungsi dan tabel calon_klien. Acara yang sudah dibuat dari calon klien TIDAK dihapus.
drop function if exists public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text), public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text),
  public.calon_jadikan(uuid), public.ajak_kode_buat(uuid);
drop trigger if exists ajak_voucher on public.pesanan;
drop function if exists public.ajak__voucher(), public.ajak_info(uuid), public.voucher_cek(text), public.ajak_pesanan_buat(uuid, text, text, date, bigint, bigint, boolean, text);
drop table if exists public.ajak_hadiah;
drop table if exists public.ajak_kode;
alter table if exists public.uang_aturan drop column if exists ajak_teman_persen, drop column if exists ajak_voucher_persen, drop column if exists ajak_voucher_hari;
drop table if exists public.calon_klien;
