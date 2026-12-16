-- Membatalkan Kru Acara: menghapus fungsi dan dua tabelnya (tugas & brief ikut terhapus). Kode kru Cek Barang tetap ada.
drop function if exists public.kru_lapor(text, uuid, boolean, text), public.persiapan_isi(uuid), public.kru_saya(text), public.kru_jawab(text, uuid, boolean),
  public.kru_sampai(text, uuid, double precision, double precision, timestamptz),
  public.kru__tugas(uuid, uuid), public.kru__siapa(text), public.kru__tgl(uuid), public.kru__hari();
drop table if exists public.persiapan, public.kru_tugas, public.kru_brief;
-- Kolom tambahan di cb_kru (asal, wa) dibiarkan: tidak mengganggu Cek Barang.
