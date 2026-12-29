-- Batalkan bagian "Pemilik mandiri" di guestbook.sql (sakelar, ubah/hapus/kembalikan, tempel). Schema kenari di project bersama.
-- Aman diulang. Tabel gb_catatan_riwayat SENGAJA tidak dihapus: isinya catatan yang dihapus pemilik dan masih bisa diperlukan.
-- gb_tv_feed dan gb_bersihkan versi baru tetap jalan tanpa bagian ini, jadi tidak perlu diganti.
drop trigger if exists gb_sakelar on kenari.wishes;
drop trigger if exists gb_sakelar on kenari.guestbook_entries;
drop trigger if exists gb_sakelar on kenari.guestbook_checkins;
drop trigger if exists gb_sakelar on kenari.guestbook_gifts;
drop trigger if exists gb_sakelar on kenari.time_capsule;
drop function if exists kenari.gb_catatan_ubah(text, uuid, jsonb, jsonb), kenari.gb_catatan_hapus(text, uuid), kenari.gb_catatan_kembalikan(bigint),
  kenari.gb_catatan_daftar(uuid), kenari.gb_tempel(uuid, jsonb), kenari.gb_atur(uuid, jsonb), kenari.gb__catatan_tulis(uuid, text, uuid, jsonb),
  kenari.gb__milik(uuid), kenari.gb__sakelar();
update kenari.events set config = config #- '{guestbook,mati}' where config #> '{guestbook,mati}' is not null;
