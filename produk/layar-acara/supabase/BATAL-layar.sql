-- Batalkan layar.sql (keadaan layar + undian). Schema kenari di project bersama. Menghapus catatan undian!
drop function if exists kenari.layar_angka(text), kenari.layar_baca(text), kenari.layar_perintah(text, text, text, text, integer, uuid), kenari.undian_tarik(text, text, text),
  kenari.undian_batal(text, text, uuid), kenari.undian_catatan(uuid), kenari.layar__kru(text, text);
drop table if exists kenari.layar_undian, kenari.layar_perintah_lihat, kenari.layar_keadaan;
