-- Lagu Acara (Virtual Vinyl Player) · Atelier Dua Kenari
-- Urutan jalan: undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → file ini. Aman dijalankan ulang.
-- Prinsip (KONVENSI.md):
--  * Pemutar (iPad/proyektor) dan remote WO masuk dengan KODE PERANGKAT bersama (event_devices / device_event).
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah, dengan kunci dengar acara (link/QR dari pemilik).
--  * Aktif hanya bila events.config.paket ? 'vinyl-player'. Pengaturan di events.config.vinyl
--    (crossfade_ms, gaya, pesan_sambut, pesan_tutup, selesai, kenangan_sampai).
--  * File audio di R2 lewat r2-sign: events/<slug>/vinyl-player/<tanggal>/<id>.<ext>. GET diperiksa vinyl_boleh_lihat.
--  * Hak cipta per lagu (rights_class) menentukan di mana lagu boleh diputar. Lagu komersial di acara tetap butuh
--    lisensi LMKN venue/penyelenggara; kelas ini hanya pernyataan pengunggah, bukan izin.

create extension if not exists pgcrypto;

create table if not exists public.vinyl_tracks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  artist text not null default '' check (char_length(artist) <= 120),
  duration_ms int not null check (duration_ms between 1000 and 3600000),
  mime text not null check (mime in ('audio/mpeg','audio/mp4')),
  bytes int not null check (bytes between 1000 and 30000000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  r2_key text not null unique,
  cover_key text unique,
  rights_class text not null check (rights_class in ('personal_private','private_event','commercial_licensed','original_artist_owned','royalty_free_certified')),
  attested_at timestamptz not null default now(),
  attestation_version text not null default 'v1-2026-12',
  guest_visible boolean not null default true,
  moment text check (moment is null or char_length(moment) between 1 and 40),
  position real not null default 0,
  hidden boolean not null default false,          -- disembunyikan pemilik (file dibersihkan Serah Terima)
  created_at timestamptz not null default now(),
  unique (event_id, sha256)
);
create index if not exists vinyl_tracks_event_pos on public.vinyl_tracks(event_id, position);

-- Satu baris per acara. Hanya ditulis saat keadaan berubah (putar/jeda/ganti/geser/volume), bukan tiap detik.
create table if not exists public.vinyl_room_state (
  event_id uuid primary key references public.events(id) on delete cascade,
  version bigint not null default 0,
  status text not null default 'stopped' check (status in ('stopped','playing','paused')),
  track_id uuid references public.vinyl_tracks(id) on delete set null,
  started_at timestamptz,
  offset_ms int not null default 0 check (offset_ms >= 0),
  volume smallint not null default 80 check (volume between 0 and 100),
  locked boolean not null default false,          -- dikunci pemilik: remote hanya boleh mengatur volume
  acked_version bigint not null default 0,        -- versi terakhir yang sudah dijalankan pemutar
  host_seen_at timestamptz,                       -- detak pemutar (pemutar dianggap online bila < 8 detik)
  listen_key_hash text unique,                    -- kunci dengar tamu (hash); link tamu: ?acara=<slug>&k=<kunci>
  updated_by text not null default '',
  updated_at timestamptz not null default '-infinity'   -- batas laju 250 ms dihitung dari sini; ruang baru langsung boleh diperintah
);

-- Anti ketuk ganda: cmd_id yang sama dalam 5 menit diabaikan. Baris lebih tua dari 10 menit dihapus tiap ada perintah.
create table if not exists public.vinyl_commands_seen (
  cmd_id uuid primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists vinyl_commands_seen_at on public.vinyl_commands_seen(at);

-- ---------- Row Level Security ----------
alter table public.vinyl_tracks        enable row level security;
alter table public.vinyl_room_state    enable row level security;
alter table public.vinyl_commands_seen enable row level security;
revoke all on public.vinyl_tracks, public.vinyl_room_state, public.vinyl_commands_seen from anon;
revoke all on public.vinyl_commands_seen from authenticated;
revoke insert, update, delete on public.vinyl_tracks from authenticated;  -- lagu masuk lewat vinyl_track_add
-- Pemilik hanya boleh mengubah isian ini (bukan r2_key/event_id): judul, tampil di tamu, momen, status hak, urutan, sembunyikan.
grant update (title, artist, guest_visible, moment, rights_class, attested_at, position, hidden) on public.vinyl_tracks to authenticated;
revoke insert, update, delete on public.vinyl_room_state from authenticated;  -- keadaan hanya lewat fungsi

drop policy if exists owner_vinyl_tracks on public.vinyl_tracks;
create policy owner_vinyl_tracks on public.vinyl_tracks for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_vinyl_room_state on public.vinyl_room_state;
create policy owner_vinyl_room_state on public.vinyl_room_state for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Bantuan internal ----------
create or replace function public.vinyl__aktif(p_config jsonb) returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_config -> 'paket' ? 'vinyl-player', false)
$$;
create or replace function public.vinyl__venue(p_class text) returns boolean language sql immutable set search_path = public as $$
  select p_class in ('private_event','commercial_licensed','original_artist_owned','royalty_free_certified')
$$;
-- Link tamu: lagu milik sendiri / bebas royalti selalu; lagu umum (private_event) hanya selama acara + masa kenangan.
create or replace function public.vinyl__publik(p_class text) returns boolean language sql immutable set search_path = public as $$
  select p_class in ('private_event','original_artist_owned','royalty_free_certified')
$$;
create or replace function public.vinyl__fase(p_config jsonb) returns text language sql stable set search_path = public as $$
  select case
    when (p_config #>> '{vinyl,kenangan_sampai}') is not null and now() > (p_config #>> '{vinyl,kenangan_sampai}')::timestamptz then 'ended'
    when (p_config #>> '{vinyl,selesai}') is not null and now() > (p_config #>> '{vinyl,selesai}')::timestamptz then 'keepsake'
    else 'live' end
$$;
create or replace function public.vinyl__sha(p text) returns text language sql immutable
set search_path = public, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;
create or replace function public.vinyl__key_ok(p_slug text, p_key text, p_ext text) returns boolean language sql immutable set search_path = public as $$
  select p_key ~ ('^events/' || p_slug || '/vinyl-player/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(' || p_ext || ')$')
$$;

-- Perangkat (kode perangkat bersama) + paket aktif → id acara.
create or replace function public.vinyl__event(p_slug text, p_code text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select e.id from events e where e.id = device_event(p_slug, p_code, 'vinyl-player') and vinyl__aktif(e.config)
$$;

create or replace function public.vinyl__posisi(s public.vinyl_room_state) returns int language sql stable set search_path = public as $$
  select greatest(0, case when s.status = 'playing' and s.started_at is not null
    then s.offset_ms + (extract(epoch from (clock_timestamp() - s.started_at)) * 1000)::int else s.offset_ms end)
$$;

create or replace function public.vinyl__lagu(t public.vinyl_tracks) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'duration_ms', t.duration_ms,
    'moment', t.moment, 'r2_key', t.r2_key, 'cover_key', t.cover_key)
$$;

-- Keadaan ruang + daftar putar acara, untuk pemutar dan remote.
create or replace function public.vinyl__paket_keadaan(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s vinyl_room_state; t vinyl_tracks; e events;
begin
  select * into s from vinyl_room_state where event_id = p_event;
  select * into e from events where id = p_event;
  if s.track_id is not null then select * into t from vinyl_tracks where id = s.track_id; end if;
  return jsonb_build_object(
    'state', jsonb_build_object('version', s.version, 'status', s.status, 'track_id', s.track_id,
       'started_at', (extract(epoch from s.started_at) * 1000)::bigint, 'offset_ms', s.offset_ms, 'position_ms', vinyl__posisi(s),
       'volume', s.volume, 'locked', s.locked, 'acked_version', s.acked_version, 'updated_by', s.updated_by),
    'track', case when t.id is null then null else vinyl__lagu(t) end,
    'host_online', coalesce(s.host_seen_at > clock_timestamp() - interval '8 seconds', false),
    'server_now', (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'phase', vinyl__fase(e.config),
    'event', jsonb_build_object('slug', e.slug, 'title', coalesce(e.config #>> '{names,0}', '') || coalesce(' & ' || (e.config #>> '{names,1}'), ''),
       'names', coalesce(e.config -> 'names', '[]'), 'theme', coalesce(e.config -> 'theme', '{}'), 'vinyl', coalesce(e.config -> 'vinyl', '{}')),
    'playlist', coalesce((select jsonb_agg(vinyl__lagu(x) order by x.position, x.created_at) from vinyl_tracks x
       where x.event_id = p_event and not x.hidden and vinyl__venue(x.rights_class)), '[]'));
end $$;

create or replace function public.vinyl__pastikan_ruang(p_event uuid) returns void language sql security definer set search_path = public as $$
  insert into vinyl_room_state(event_id) values (p_event) on conflict do nothing
$$;

-- ---------- Perangkat: pemutar & remote ----------
create or replace function public.vinyl_device_ok(p_slug text, p_code text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select vinyl__event(p_slug, p_code) is not null
$$;

-- p_host = true: pemanggil adalah pemutar; detaknya menandai pemutar online.
create or replace function public.vinyl_state(p_slug text, p_code text, p_host boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  perform vinyl__pastikan_ruang(v_event);
  if p_host then update vinyl_room_state set host_seen_at = clock_timestamp() where event_id = v_event; end if;
  return vinyl__paket_keadaan(v_event);
end $$;

create or replace function public.vinyl_track_exists(p_slug text, p_code text, p_sha256 text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_event uuid; t vinyl_tracks;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  select * into t from vinyl_tracks where event_id = v_event and sha256 = lower(p_sha256);
  return case when t.id is null then null else vinyl__lagu(t) end;
end $$;

-- Catat lagu setelah file terunggah ke R2. Lagu yang sama (sha256) tidak dicatat dua kali. Maks 40 lagu per acara.
create or replace function public.vinyl_track_add(p_slug text, p_code text, p_r2_key text, p_cover_key text, p_title text,
  p_artist text, p_duration_ms int, p_mime text, p_bytes int, p_sha256 text, p_rights_class text, p_attest boolean)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; t vinyl_tracks; v_pos real;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  if p_attest is not true then raise exception 'Centang pernyataan hak lagu dulu'; end if;
  perform pg_advisory_xact_lock(hashtext('vinyl-lagu:' || v_event::text));  -- KEAMANAN: kuota 40 lagu tidak tembus lewat kiriman paralel
  if not vinyl__key_ok(p_slug, p_r2_key, 'mp3|m4a') then raise exception 'Alamat file tidak sah'; end if;
  if p_cover_key is not null and not vinyl__key_ok(p_slug, p_cover_key, 'webp|jpg|png') then raise exception 'Alamat sampul tidak sah'; end if;
  select * into t from vinyl_tracks where event_id = v_event and sha256 = lower(p_sha256);
  if t.id is not null then return vinyl__lagu(t) || '{"duplikat":true}'; end if;
  if (select count(*) from vinyl_tracks where event_id = v_event) >= 40 then raise exception 'Kuota acara penuh (40 lagu)'; end if;
  select coalesce(max(position), 0) + 1 into v_pos from vinyl_tracks where event_id = v_event;
  insert into vinyl_tracks(event_id, title, artist, duration_ms, mime, bytes, sha256, r2_key, cover_key, rights_class, position)
  values (v_event, coalesce(nullif(btrim(left(p_title, 120)), ''), 'Tanpa judul'), btrim(left(coalesce(p_artist, ''), 120)),
          p_duration_ms, p_mime, p_bytes, lower(p_sha256), p_r2_key, p_cover_key, p_rights_class, v_pos)
  returning * into t;
  perform vinyl__pastikan_ruang(v_event);
  return vinyl__lagu(t);
end $$;

-- Perintah remote. expected_version wajib untuk PLAY/NEXT/PREV/SEEK (dua remote tidak saling menimpa);
-- PAUSE dan VOLUME selalu diterima. cmd_id yang sama dalam 5 menit diabaikan. Maks 1 perintah per 250 ms per ruang.
create or replace function public.vinyl_command(p_slug text, p_code text, p_cmd text, p_payload jsonb, p_expected bigint, p_cmd_id uuid, p_label text default 'Remote')
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; s vinyl_room_state; e events; v_list uuid[]; v_idx int; v_n int; v_pos int; v_next uuid; v_ms int; v_v int; v_play boolean;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  if p_cmd not in ('PLAY','PAUSE','NEXT','PREV','SEEK','VOLUME') then raise exception 'Perintah tidak dikenal'; end if;
  select * into e from events where id = v_event;
  if vinyl__fase(e.config) <> 'live' then raise exception 'Acara sudah selesai. Pemutar hanya bisa dibuka sebagai kenangan.'; end if;
  perform vinyl__pastikan_ruang(v_event);
  delete from vinyl_commands_seen where at < clock_timestamp() - interval '10 minutes';
  if exists (select 1 from vinyl_commands_seen where cmd_id = p_cmd_id and at > clock_timestamp() - interval '5 minutes') then
    return vinyl__paket_keadaan(v_event) || '{"duplikat":true}';
  end if;
  select * into s from vinyl_room_state where event_id = v_event for update;
  if s.host_seen_at is null or s.host_seen_at < clock_timestamp() - interval '8 seconds' then raise exception 'Pemutar sedang offline'; end if;
  if s.locked and p_cmd <> 'VOLUME' then raise exception 'Kontrol sedang dikunci oleh penyelenggara'; end if;
  if p_cmd in ('PLAY','NEXT','PREV','SEEK') and p_expected is distinct from s.version then raise exception 'Barusan diubah oleh %', coalesce(nullif(s.updated_by, ''), 'perangkat lain'); end if;
  if p_cmd <> 'VOLUME' and s.updated_at > clock_timestamp() - interval '250 milliseconds' then raise exception 'Pelan-pelan, perintah sebelumnya baru saja dikirim'; end if;

  select array_agg(id order by position, created_at) into v_list from vinyl_tracks
  where event_id = v_event and not hidden and vinyl__venue(rights_class);
  v_n := coalesce(array_length(v_list, 1), 0);
  v_idx := coalesce(array_position(v_list, s.track_id), 0);   -- 1-based, 0 = tidak ada
  v_pos := vinyl__posisi(s);
  v_play := s.status = 'playing';

  if p_cmd = 'PLAY' then
    if p_payload ? 'track_id' then
      v_next := (p_payload ->> 'track_id')::uuid;
      if v_next <> all(coalesce(v_list, '{}')) then raise exception 'Lagu itu tidak ada di daftar putar acara'; end if;
      s.track_id := v_next; s.offset_ms := 0; s.status := 'playing'; s.started_at := clock_timestamp();
    elsif s.status = 'playing' then return vinyl__paket_keadaan(v_event);
    elsif v_idx = 0 then
      if v_n = 0 then raise exception 'Belum ada lagu yang boleh diputar di acara'; end if;
      s.track_id := v_list[1]; s.offset_ms := 0; s.status := 'playing'; s.started_at := clock_timestamp();
    else s.status := 'playing'; s.started_at := clock_timestamp();
    end if;
  elsif p_cmd = 'PAUSE' then
    if s.status <> 'playing' then return vinyl__paket_keadaan(v_event); end if;
    s.status := 'paused'; s.offset_ms := v_pos; s.started_at := null;
  elsif p_cmd in ('NEXT','PREV') then
    if v_n = 0 then raise exception 'Daftar putar kosong'; end if;
    if p_cmd = 'PREV' and v_pos > 3000 and v_idx > 0 then v_next := s.track_id;
    else v_next := v_list[case when p_cmd = 'NEXT' then (v_idx % v_n) + 1 else ((v_idx - 2 + v_n) % v_n) + 1 end];
    end if;
    s.track_id := v_next; s.offset_ms := 0;
    s.status := case when v_play then 'playing' when s.status = 'stopped' then 'stopped' else 'paused' end;
    s.started_at := case when v_play then clock_timestamp() end;
  elsif p_cmd = 'SEEK' then
    if v_idx = 0 then raise exception 'Belum ada lagu'; end if;
    v_ms := (p_payload ->> 'ms')::numeric::int;
    s.offset_ms := greatest(0, least(v_ms, (select duration_ms - 500 from vinyl_tracks where id = s.track_id)));
    s.started_at := case when v_play then clock_timestamp() end;
  elsif p_cmd = 'VOLUME' then
    v_v := (p_payload ->> 'volume')::numeric::int;
    if v_v is null or v_v not between 0 and 100 then raise exception 'Volume 0 sampai 100'; end if;
    s.volume := v_v;
  end if;

  update vinyl_room_state set version = s.version + 1, status = s.status, track_id = s.track_id, started_at = s.started_at,
    offset_ms = s.offset_ms, volume = s.volume, updated_by = left(coalesce(nullif(btrim(p_label), ''), 'Remote'), 40), updated_at = clock_timestamp()
  where event_id = v_event;
  insert into vinyl_commands_seen(cmd_id, event_id) values (p_cmd_id, v_event) on conflict do nothing;
  return vinyl__paket_keadaan(v_event);
end $$;

-- Laporan pemutar: 'ack' (versi sudah dijalankan), 'ended' (lagu habis → lanjut), 'resync' (pemutar sempat offline; pemutar menang).
create or replace function public.vinyl_host(p_slug text, p_code text, p_type text, p_version bigint default null,
  p_track_id uuid default null, p_status text default null, p_position_ms int default null)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; s vinyl_room_state; v_list uuid[]; v_idx int; v_n int;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  perform vinyl__pastikan_ruang(v_event);
  select * into s from vinyl_room_state where event_id = v_event for update;
  update vinyl_room_state set host_seen_at = clock_timestamp() where event_id = v_event;
  if p_type = 'ack' then
    if p_version > s.acked_version and p_version <= s.version then update vinyl_room_state set acked_version = p_version where event_id = v_event; end if;
  elsif p_type = 'ended' then
    if p_track_id is distinct from s.track_id or s.status <> 'playing' then return vinyl__paket_keadaan(v_event); end if;
    select array_agg(id order by position, created_at) into v_list from vinyl_tracks where event_id = v_event and not hidden and vinyl__venue(rights_class);
    v_n := coalesce(array_length(v_list, 1), 0); v_idx := coalesce(array_position(v_list, s.track_id), 0);
    update vinyl_room_state set version = version + 1, track_id = case when v_n > 0 then v_list[(v_idx % v_n) + 1] end,
      status = case when v_n > 0 then 'playing' else 'stopped' end, offset_ms = 0,
      started_at = case when v_n > 0 then clock_timestamp() end, updated_by = 'pemutar', updated_at = clock_timestamp()
    where event_id = v_event;
  elsif p_type = 'resync' then
    if p_track_id is not null and not exists (select 1 from vinyl_tracks where id = p_track_id and event_id = v_event and not hidden and vinyl__venue(rights_class)) then
      p_track_id := null;
    end if;
    update vinyl_room_state set version = version + 1, track_id = p_track_id,
      status = case when p_track_id is null then 'stopped' when p_status in ('playing','paused') then p_status else 'paused' end,
      offset_ms = case when p_track_id is null then 0 else greatest(0, coalesce(p_position_ms, 0)) end,
      started_at = case when p_track_id is not null and p_status = 'playing' then clock_timestamp() end,
      updated_by = 'pemutar', updated_at = clock_timestamp()
    where event_id = v_event;
  else raise exception 'Jenis laporan tidak dikenal';
  end if;
  return vinyl__paket_keadaan(v_event);
end $$;

-- ---------- Pemilik (login) ----------
-- Kunci kontrol staf, dan buat kunci dengar tamu baru (ditampilkan sekali; yang disimpan hanya hash).
create or replace function public.vinyl_lock(p_slug text, p_locked boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  perform vinyl__pastikan_ruang(v_event);
  update vinyl_room_state set locked = coalesce(p_locked, false), version = version + 1, updated_by = 'penyelenggara', updated_at = clock_timestamp() where event_id = v_event;
end $$;

create or replace function public.vinyl_listen_key_new(p_slug text) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; v_key text;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_key := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 10));
  perform vinyl__pastikan_ruang(v_event);
  update vinyl_room_state set listen_key_hash = vinyl__sha(v_key) where event_id = v_event;
  return v_key;
end $$;

-- ---------- Tamu ----------
create or replace function public.vinyl__event_by_listen(p_slug text, p_key text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select e.id from events e join vinyl_room_state s on s.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and vinyl__aktif(e.config)
    and char_length(coalesce(p_key, '')) between 6 and 40 and s.listen_key_hash = vinyl__sha(lower(p_key))
$$;

create or replace function public.vinyl_public(p_slug text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_event uuid; e events; s vinyl_room_state; v_fase text; v_now jsonb;
begin
  v_event := vinyl__event_by_listen(p_slug, p_key);
  if v_event is null then return null; end if;
  select * into e from events where id = v_event;
  select * into s from vinyl_room_state where event_id = v_event;
  v_fase := vinyl__fase(e.config);
  if s.status = 'playing' and v_fase = 'live' then
    select jsonb_build_object('title', t.title, 'artist', t.artist) into v_now from vinyl_tracks t where t.id = s.track_id;
  end if;
  return jsonb_build_object('phase', v_fase, 'now_playing', v_now,
    'event', jsonb_build_object('slug', e.slug, 'names', coalesce(e.config -> 'names', '[]'), 'theme', coalesce(e.config -> 'theme', '{}'),
      'vinyl', coalesce(e.config -> 'vinyl', '{}') - 'selesai' - 'kenangan_sampai', 'is_sample', coalesce((e.config ->> 'is_sample')::boolean, false),
      'kredit', coalesce((e.config ->> 'kredit')::boolean, true)),
    'tracks', case when v_fase = 'ended' then '[]'::jsonb else coalesce((select jsonb_agg(vinyl__lagu(t) order by t.position, t.created_at)
      from vinyl_tracks t where t.event_id = v_event and not t.hidden and t.guest_visible and vinyl__publik(t.rights_class)), '[]') end);
end $$;

-- r2-sign GET (service_role): kunci dengar → hanya lagu & sampul yang tampil untuk tamu;
-- kode perangkat → semua lagu yang boleh diputar di acara.
create or replace function public.vinyl_boleh_lihat(p_slug text, p_key text, p_files text[]) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  with dev as (select vinyl__event(p_slug, p_key) as id),
       tam as (select vinyl__event_by_listen(p_slug, p_key) as id),
       boleh as (
         select k from vinyl_tracks t, events e, unnest(array[t.r2_key, t.cover_key]) k
         where e.id = t.event_id and not t.hidden and k is not null
           and ((t.event_id = (select id from dev) and vinyl__venue(t.rights_class))
             or (t.event_id = (select id from tam) and t.guest_visible and vinyl__publik(t.rights_class) and vinyl__fase(e.config) <> 'ended')))
  select ((select id from dev) is not null or (select id from tam) is not null)
     and coalesce(cardinality(p_files), 0) between 1 and 200
     and not exists (select 1 from unnest(p_files) f where f not in (select k from boleh));
$$;

-- ---------- Hak akses fungsi ----------
revoke all on function public.vinyl__aktif(jsonb), public.vinyl__venue(text), public.vinyl__publik(text), public.vinyl__fase(jsonb),
  public.vinyl__sha(text), public.vinyl__key_ok(text,text,text), public.vinyl__event(text,text), public.vinyl__posisi(public.vinyl_room_state),
  public.vinyl__lagu(public.vinyl_tracks), public.vinyl__paket_keadaan(uuid), public.vinyl__pastikan_ruang(uuid), public.vinyl__event_by_listen(text,text),
  public.vinyl_device_ok(text,text), public.vinyl_state(text,text,boolean), public.vinyl_track_exists(text,text,text),
  public.vinyl_track_add(text,text,text,text,text,text,int,text,int,text,text,boolean),
  public.vinyl_command(text,text,text,jsonb,bigint,uuid,text), public.vinyl_host(text,text,text,bigint,uuid,text,int),
  public.vinyl_lock(text,boolean), public.vinyl_listen_key_new(text), public.vinyl_public(text,text), public.vinyl_boleh_lihat(text,text,text[])
  from public, anon, authenticated;
grant execute on function public.vinyl_device_ok(text,text), public.vinyl_state(text,text,boolean), public.vinyl_track_exists(text,text,text),
  public.vinyl_track_add(text,text,text,text,text,text,int,text,int,text,text,boolean),
  public.vinyl_command(text,text,text,jsonb,bigint,uuid,text), public.vinyl_host(text,text,text,bigint,uuid,text,int),
  public.vinyl_public(text,text) to anon, authenticated;
grant execute on function public.vinyl_lock(text,boolean), public.vinyl_listen_key_new(text) to authenticated;
grant execute on function public.vinyl_boleh_lihat(text,text,text[]) to service_role;   -- untuk Edge Function r2-sign
