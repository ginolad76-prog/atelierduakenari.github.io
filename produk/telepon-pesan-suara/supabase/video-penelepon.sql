-- Tambahan 'video-penelepon' (Halo, Pengantin!): pesan boleh berformat video. Hanya untuk schema kenari.
-- r2-sign dan audio__key_ok sudah menerima .mp4/.webm, jadi hanya aturan format di tabel ini yang berubah. Aman diulang.
begin;
alter table kenari.audio_messages drop constraint if exists audio_messages_mime_check;
alter table kenari.audio_messages add constraint audio_messages_mime_check
  check (mime ~ '^(audio/(webm|mp4|ogg|mpeg)|video/(webm|mp4))(;.*)?$');
commit;
