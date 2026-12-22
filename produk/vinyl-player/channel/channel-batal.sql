-- Membatalkan Channel Koi seluruhnya (lagu di R2 folder channel/ tidak ikut terhapus; hapus manual bila perlu).
begin;
drop function if exists public.channel_command(text[], uuid, text, uuid, int);
drop function if exists public.channel_library(text);
drop function if exists public.channel_track_set(uuid, text, text, boolean, real);
drop function if exists public.channel_track_add(text, text, text, text, text, text, int, text, int, text);
drop function if exists public.channel_boleh_unggah();
drop function if exists public.channel_boleh_lihat(text, text[]);
drop function if exists public.channel_now(text, uuid);
drop function if exists public.channel_now(text, boolean, uuid);
drop function if exists public.channel__keadaan(text);
drop function if exists public.channel__bawaan(text, timestamptz);
drop function if exists public.channel__lagu(public.channel_tracks);
drop function if exists public.channel__ms(timestamptz);
drop function if exists public.channel__pemilik();
drop table if exists public.channel_listeners, public.channel_commands_seen, public.channel_state, public.channel_tracks, public.channel_stations;
commit;
