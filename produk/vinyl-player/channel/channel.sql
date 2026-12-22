-- Channel Koi: saluran dengar bersama untuk website Tjap Dua Koi (rancangan: vault RANCANGAN/koi/channel-koi/RANCANGAN.md).
-- SCHEMA public (milik Koi), BUKAN kenari: file ini sengaja TIDAK ada di supabase/gabung.py. Jalankan sendiri di project Usaha.
-- Pagar Kenari (RANCANGAN §6): tabel channel tidak punya event_id, tidak membaca tabel kenari.*, alamat file wajib channel/<station>/.
-- Aman dijalankan dua kali. Batal: channel-batal.sql.

create table if not exists public.channel_stations (
  id text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  judul text not null check (char_length(judul) between 1 and 60),
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.channel_stations(id, judul) values ('koi', 'Koi'), ('kolam', 'Kolam Koi') on conflict do nothing;

create table if not exists public.channel_tracks (
  id uuid primary key default gen_random_uuid(),
  station_id text not null references public.channel_stations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  artist text not null default '' check (char_length(artist) <= 120),
  duration_ms int not null check (duration_ms between 1000 and 3600000),
  mime text not null check (mime in ('audio/mpeg','audio/mp4')),
  bytes int not null check (bytes between 1000 and 30000000),
  r2_key text not null unique,
  r2_key_hemat text unique,                       -- versi 64 kbps untuk mode hemat (boleh kosong)
  cover_key text unique,
  -- Hanya kelas yang boleh disiarkan ke publik; personal_private & private_event (lagu acara) ditolak.
  rights_class text not null check (rights_class in ('commercial_licensed','original_artist_owned','royalty_free_certified')),
  position real not null default 0,
  hidden boolean not null default false,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  -- Pagar: file hanya di folder channel milik station ini (file acara events/... tidak mungkin tercatat di sini).
  constraint channel_tracks_kunci check (
    r2_key ~ ('^channel/' || station_id || '/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(mp3|m4a)$')
    and (r2_key_hemat is null or r2_key_hemat ~ ('^channel/' || station_id || '/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.m4a$'))
    and (cover_key is null or cover_key ~ ('^channel/' || station_id || '/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(webp|jpg)$')))
);
create index if not exists channel_tracks_station_pos on public.channel_tracks(station_id, position, created_at);

-- Satu baris per station: siaran pemilik. Tanpa siaran (atau penyiar hilang) = daftar bawaan dari jam server.
create table if not exists public.channel_state (
  station_id text primary key references public.channel_stations(id) on delete cascade,
  version bigint not null default 0,
  mode text not null default 'bawaan' check (mode in ('bawaan','siaran')),
  status text not null default 'playing' check (status in ('playing','paused')),
  track_id uuid references public.channel_tracks(id) on delete set null,
  started_at timestamptz,
  offset_ms int not null default 0 check (offset_ms >= 0),
  host_seen_at timestamptz,
  updated_at timestamptz not null default '-infinity'
);
insert into public.channel_state(station_id) select id from public.channel_stations on conflict do nothing;

create table if not exists public.channel_commands_seen (
  cmd_id uuid primary key,
  at timestamptz not null default now()
);
create index if not exists channel_commands_seen_at on public.channel_commands_seen(at);

-- Pendengar yang sedang memutar (untuk angka di layar pemilik). Hanya id sesi acak dari browser, tanpa data pribadi.
create table if not exists public.channel_listeners (
  station_id text not null references public.channel_stations(id) on delete cascade,
  sesi uuid not null,
  seen_at timestamptz not null default now(),
  primary key (station_id, sesi)
);
create index if not exists channel_listeners_seen on public.channel_listeners(seen_at);

-- RLS tanpa policy: anon, authenticated (member Kolam), dan kru tidak bisa membaca/menulis tabel langsung. Semua lewat RPC.
alter table public.channel_stations enable row level security;
alter table public.channel_tracks enable row level security;
alter table public.channel_state enable row level security;
alter table public.channel_commands_seen enable row level security;
alter table public.channel_listeners enable row level security;
revoke all on public.channel_stations, public.channel_tracks, public.channel_state, public.channel_commands_seen, public.channel_listeners from anon, authenticated;

-- ---------- Pembantu (tidak bisa dipanggil dari luar) ----------
-- Penyiar = akun Koi berperan pemilik saja (admin & kru tidak).
create or replace function public.channel__pemilik() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists(select 1 from kk_staff s where s.user_id = auth.uid() and s.role = 'pemilik')
$$;

create or replace function public.channel__ms(t timestamptz) returns bigint language sql immutable set search_path = public as $$
  select (extract(epoch from t) * 1000)::bigint
$$;

create or replace function public.channel__lagu(t public.channel_tracks) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'duration_ms', t.duration_ms,
    'r2_key', t.r2_key, 'r2_key_hemat', t.r2_key_hemat, 'cover_key', t.cover_key)
$$;

-- Daftar bawaan berputar dari jam server: semua pendengar mendengar lagu yang sama tanpa perangkat yang menyala.
create or replace function public.channel__bawaan(p_station text, p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_total bigint; v_pos bigint; r record;
begin
  select sum(duration_ms) into v_total from channel_tracks where station_id = p_station and not hidden;
  if coalesce(v_total, 0) = 0 then return jsonb_build_object('mode', 'kosong'); end if;
  v_pos := channel__ms(p_now) % v_total;
  select x.*, x.cum - x.duration_ms as mulai into r from (
    select t.*, sum(t.duration_ms) over w as cum,
      coalesce(lead(t.title) over w, first_value(t.title) over w) as n_title,
      coalesce(lead(t.artist) over w, first_value(t.artist) over w) as n_artist
    from channel_tracks t where t.station_id = p_station and not t.hidden
    window w as (order by t.position, t.created_at, t.id)) x
  where x.cum > v_pos order by x.cum limit 1;
  return jsonb_build_object('mode', 'bawaan', 'status', 'playing',
    'track', jsonb_build_object('id', r.id, 'title', r.title, 'artist', r.artist, 'duration_ms', r.duration_ms,
       'r2_key', r.r2_key, 'r2_key_hemat', r.r2_key_hemat, 'cover_key', r.cover_key),
    'position_ms', v_pos - r.mulai, 'next', jsonb_build_object('title', r.n_title, 'artist', r.n_artist));
end $$;

create or replace function public.channel__keadaan(p_station text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s channel_state; t channel_tracks; v_now timestamptz := clock_timestamp(); v_pos bigint; v_out jsonb;
begin
  select * into s from channel_state where station_id = p_station;
  if s.mode = 'siaran' and s.track_id is not null then
    select * into t from channel_tracks where id = s.track_id and not hidden;
    if t.id is not null then
      v_pos := s.offset_ms + case when s.status = 'playing' and s.started_at is not null
        then greatest(0, channel__ms(v_now) - channel__ms(s.started_at)) else 0 end;
      -- Siaran hidup selama penyiar berdetak (< 2 menit) atau lagu yang sedang diputar belum habis.
      if s.host_seen_at > v_now - interval '2 minutes' or (s.status = 'playing' and v_pos < t.duration_ms) then
        v_out := jsonb_build_object('mode', 'siaran', 'status', s.status, 'track', channel__lagu(t),
          'position_ms', least(v_pos, t.duration_ms), 'next', null);
      end if;
    end if;
  end if;
  v_out := coalesce(v_out, channel__bawaan(p_station, v_now));
  return v_out || jsonb_build_object('version', coalesce(s.version, 0), 'server_now', channel__ms(v_now),
    'station', (select jsonb_build_object('id', id, 'judul', judul) from channel_stations where id = p_station));
end $$;

-- ---------- Publik (website) ----------
-- Lagu yang sedang diputar (chip website, KEBUTUHAN-CHIP.md). null = tidak ada siaran dan daftar bawaan kosong (chip tidak tampil).
-- p_hemat diterima supaya chip bisa mengirimnya; pilihan file hemat dilakukan chip (r2_key_hemat). Link file dari r2-sign mode channel.
-- p_sesi diisi hanya saat browser benar-benar memutar (dihitung sebagai pendengar).
drop function if exists public.channel_now(text, uuid);
create or replace function public.channel_now(p_station text, p_hemat boolean default false, p_sesi uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v jsonb; v_now bigint; v_pos bigint; v_dengar int;
begin
  if not exists(select 1 from channel_stations where id = p_station and aktif) then return null; end if;
  if p_sesi is not null then
    delete from channel_listeners where seen_at < clock_timestamp() - interval '90 seconds';
    if (select count(*) from channel_listeners) < 5000 then
      insert into channel_listeners(station_id, sesi) values (p_station, p_sesi)
      on conflict (station_id, sesi) do update set seen_at = clock_timestamp();
    end if;
  end if;
  v := channel__keadaan(p_station);
  if v->>'mode' = 'kosong' then return null; end if;
  v_now := (v->>'server_now')::bigint; v_pos := (v->>'position_ms')::bigint;
  select count(*) into v_dengar from channel_listeners where station_id = p_station;
  -- started_at + offset_ms 0: chip menghitung posisi = offset_ms + (jam server − started_at). Saat status 'paused' chip berhenti di position_ms.
  return v || jsonb_build_object('started_at', to_jsonb(to_timestamp((v_now - v_pos) / 1000.0)), 'offset_ms', 0,
    'server_now', to_jsonb(to_timestamp(v_now / 1000.0)), 'server_now_ms', v_now,
    'next_check_ms', case when v_dengar > 100 then 60000 else 30000 end);
end $$;

-- Dipakai r2-sign (service_role) sebelum menandatangani link putar: semua file harus milik lagu channel yang tidak disembunyikan.
create or replace function public.channel_boleh_lihat(p_station text, p_files text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(array_length(p_files, 1), 0) between 1 and 50
    and exists(select 1 from channel_stations where id = p_station and aktif)
    and not exists(select 1 from unnest(p_files) f where not exists(
      select 1 from channel_tracks t where t.station_id = p_station and not t.hidden
        and f in (t.r2_key, t.r2_key_hemat, t.cover_key)))
$$;
-- Dipakai r2-sign sebelum memberi link unggah ke folder channel.
create or replace function public.channel_boleh_unggah() returns boolean
language sql stable security definer set search_path = public as $$ select public.channel__pemilik() $$;

-- ---------- Pemilik (penyiar) ----------
create or replace function public.channel_track_add(p_station text, p_r2_key text, p_r2_key_hemat text, p_cover_key text,
  p_title text, p_artist text, p_duration_ms int, p_mime text, p_bytes int, p_rights text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t channel_tracks;
begin
  if not channel__pemilik() then raise exception 'Hanya pemilik Koi yang bisa menambah lagu Channel'; end if;
  if (select count(*) from channel_tracks where station_id = p_station and not hidden) >= 300 then
    raise exception 'Perpustakaan Channel penuh (300 lagu). Sembunyikan beberapa lagu dulu.'; end if;
  insert into channel_tracks(station_id, r2_key, r2_key_hemat, cover_key, title, artist, duration_ms, mime, bytes, rights_class, position)
  values (p_station, p_r2_key, nullif(p_r2_key_hemat, ''), nullif(p_cover_key, ''), btrim(p_title), btrim(coalesce(p_artist, '')),
    p_duration_ms, p_mime, p_bytes, p_rights,
    coalesce((select max(position) + 1 from channel_tracks where station_id = p_station), 0))
  returning * into t;
  return channel__lagu(t);
end $$;

create or replace function public.channel_track_set(p_id uuid, p_title text, p_artist text, p_hidden boolean, p_position real) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t channel_tracks;
begin
  if not channel__pemilik() then raise exception 'Hanya pemilik Koi yang bisa mengubah lagu Channel'; end if;
  update channel_tracks set title = coalesce(nullif(btrim(p_title), ''), title), artist = coalesce(btrim(p_artist), artist),
    hidden = coalesce(p_hidden, hidden), position = coalesce(p_position, position)
  where id = p_id returning * into t;
  if t.id is null then raise exception 'Lagu tidak ditemukan'; end if;
  return channel__lagu(t) || jsonb_build_object('hidden', t.hidden, 'position', t.position);
end $$;

-- Perpustakaan + keadaan + jumlah pendengar, untuk halaman siaran.
create or replace function public.channel_library(p_station text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not channel__pemilik() then raise exception 'Hanya pemilik Koi'; end if;
  return jsonb_build_object(
    'tracks', coalesce((select jsonb_agg(channel__lagu(t) || jsonb_build_object('hidden', t.hidden, 'position', t.position, 'rights_class', t.rights_class)
       order by t.position, t.created_at, t.id) from channel_tracks t where t.station_id = p_station), '[]'),
    'listeners', (select count(*) from channel_listeners where station_id = p_station and seen_at > clock_timestamp() - interval '60 seconds'),
    'stations', (select jsonb_agg(jsonb_build_object('id', id, 'judul', judul, 'aktif', aktif) order by created_at) from channel_stations),
    'now', channel__keadaan(p_station));
end $$;

-- Perintah siaran ke satu atau beberapa station. op: putar (lagu + detik), jeda, lanjut, selesai (kembali ke bawaan), detak.
create or replace function public.channel_command(p_stations text[], p_cmd_id uuid, p_op text, p_track uuid default null, p_offset_ms int default 0) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_now timestamptz := clock_timestamp(); v_st text;
begin
  if not channel__pemilik() then raise exception 'Hanya pemilik Koi yang bisa menyiar'; end if;
  if coalesce(array_length(p_stations, 1), 0) not between 1 and 5 then raise exception 'Pilih 1 sampai 5 station'; end if;
  if p_op not in ('putar','jeda','lanjut','selesai','detak') then raise exception 'Perintah tidak dikenal'; end if;
  if p_op <> 'detak' then
    delete from channel_commands_seen where at < v_now - interval '10 minutes';
    insert into channel_commands_seen(cmd_id) values (p_cmd_id) on conflict do nothing;
    if not found then return channel__keadaan(p_stations[1]); end if; -- ketuk ganda
  end if;
  foreach v_st in array p_stations loop
    if not exists(select 1 from channel_stations where id = v_st) then raise exception 'Station tidak ada'; end if;
    if p_op = 'detak' then
      update channel_state set host_seen_at = v_now where station_id = v_st and mode = 'siaran';
      continue;
    end if;
    if p_op <> 'putar' and (select updated_at from channel_state where station_id = v_st) > v_now - interval '250 milliseconds' then
      raise exception 'Terlalu cepat, coba lagi'; end if;
    if p_op = 'putar' then
      if not exists(select 1 from channel_tracks where id = p_track and station_id = v_st and not hidden) then
        raise exception 'Lagu belum ada di perpustakaan Channel %', v_st; end if;
      update channel_state set mode = 'siaran', status = 'playing', track_id = p_track, started_at = v_now,
        offset_ms = greatest(0, least(coalesce(p_offset_ms, 0), 3600000)), host_seen_at = v_now, version = version + 1, updated_at = v_now
      where station_id = v_st;
    elsif p_op = 'jeda' then
      update channel_state set status = 'paused', offset_ms = greatest(0, least(coalesce(p_offset_ms, 0), 3600000)),
        host_seen_at = v_now, version = version + 1, updated_at = v_now where station_id = v_st and mode = 'siaran';
    elsif p_op = 'lanjut' then
      update channel_state set status = 'playing', started_at = v_now, host_seen_at = v_now, version = version + 1, updated_at = v_now
      where station_id = v_st and mode = 'siaran' and status = 'paused';
    else -- selesai
      update channel_state set mode = 'bawaan', status = 'playing', track_id = null, started_at = null, offset_ms = 0,
        version = version + 1, updated_at = v_now where station_id = v_st;
    end if;
  end loop;
  return channel__keadaan(p_stations[1]);
end $$;

-- Hak panggil: pembantu tertutup; publik hanya channel_now; pemeriksa r2-sign hanya service_role.
revoke all on function public.channel__pemilik(), public.channel__ms(timestamptz), public.channel__lagu(public.channel_tracks),
  public.channel__bawaan(text, timestamptz), public.channel__keadaan(text) from public, anon, authenticated;
revoke all on function public.channel_boleh_lihat(text, text[]) from public, anon, authenticated;
revoke all on function public.channel_boleh_unggah() from public, anon;
grant execute on function public.channel_boleh_lihat(text, text[]) to service_role;
grant execute on function public.channel_boleh_unggah() to authenticated, service_role;
revoke all on function public.channel_now(text, boolean, uuid) from public;
grant execute on function public.channel_now(text, boolean, uuid) to anon, authenticated;
revoke all on function public.channel_track_add(text, text, text, text, text, text, int, text, int, text),
  public.channel_track_set(uuid, text, text, boolean, real), public.channel_library(text),
  public.channel_command(text[], uuid, text, uuid, int) from public, anon;
grant execute on function public.channel_track_add(text, text, text, text, text, text, int, text, int, text),
  public.channel_track_set(uuid, text, text, boolean, real), public.channel_library(text),
  public.channel_command(text[], uuid, text, uuid, int) to authenticated;
