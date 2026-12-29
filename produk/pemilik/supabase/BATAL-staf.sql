drop policy if exists staf_baca_events on kenari.events;
drop policy if exists staf_baca_guests on kenari.guests;
-- Batalkan staf.sql (peran staf + riwayat ubahan). Schema kenari di project bersama. Menghapus data staf & riwayat!
drop trigger if exists riwayat_acara on kenari.events;
drop trigger if exists riwayat_tamu on kenari.guests;
drop trigger if exists tamu_arsipkan on kenari.guests;
drop function if exists kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint, jsonb), kenari.tamu__munculkan(uuid), kenari.tamu__arsipkan(),
  kenari.tamu__milik(regclass, uuid[]), kenari.riwayat__kini(kenari.riwayat), kenari.riwayat__sorot(kenari.riwayat, jsonb), kenari.riwayat_bersihkan(),
  kenari.riwayat__acara(), kenari.riwayat__tamu(), kenari.riwayat__jenis(),
  kenari.staf_daftar(), kenari.staf_tugaskan(uuid, uuid, boolean), kenari.staf_cabut(uuid), kenari.staf_ubah(uuid, text, boolean),
  kenari.staf_tambah(text, text, text), kenari.staf__hanya_pemilik(), kenari.boleh_uang(), kenari.boleh_acara(uuid), kenari.boleh(text[]), kenari.peran_saya();
drop table if exists kenari.tamu_arsip, kenari.riwayat, kenari.staf_acara, kenari.staf;
