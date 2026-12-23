-- Membatalkan video-penelepon.sql. NOT VALID: pesan video yang sudah masuk tidak dihapus, hanya yang baru ditolak.
begin;
alter table kenari.audio_messages drop constraint if exists audio_messages_mime_check;
alter table kenari.audio_messages add constraint audio_messages_mime_check
  check (mime ~ '^audio/(webm|mp4|ogg|mpeg)(;.*)?$') not valid;
commit;
