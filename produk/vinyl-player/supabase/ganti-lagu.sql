-- Lagu Acara: ganti sampul/file lagu + kembalikan yang lama, dan sakelar "Link tamu dibuka" yang dijaga di database.
-- BELUM DIPASANG. Menunggu izin pemilik. Jalankan sesudah vinyl.sql. Aman diulang. Membatalkan: BATAL-ganti-lagu.sql.
-- Di project bersama, "public." diganti "kenari." (sama seperti supabase/gabung.py).
alter table public.vinyl_tracks add column if not exists sebelum jsonb;  -- file sebelumnya (satu langkah mundur)

create or replace function public.vinyl_ganti(p_id uuid, p_r2_key text default null, p_cover_key text default null, p_duration_ms int default null,
  p_mime text default null, p_bytes int default null, p_sha256 text default null, p_attest boolean default false)
returns void language plpgsql volatile security definer set search_path = public, extensions as $$
declare t vinyl_tracks; v_slug text;
begin
  select e.slug into v_slug from vinyl_tracks x join events e on e.id = x.event_id where x.id = p_id and e.owner = public.uid_masuk();
  if v_slug is null then raise exception 'Lagu tidak ditemukan'; end if;
  select * into t from vinyl_tracks where id = p_id for update;
  if p_r2_key is null and p_cover_key is null then raise exception 'Tidak ada yang diganti'; end if;
  if p_cover_key is not null and not vinyl__key_ok(v_slug, p_cover_key, 'webp|jpg|png') then raise exception 'Alamat sampul tidak sah'; end if;
  if p_r2_key is not null then
    if p_attest is not true then raise exception 'Centang pernyataan hak lagu dulu'; end if;
    if not vinyl__key_ok(v_slug, p_r2_key, 'mp3|m4a') then raise exception 'Alamat file tidak sah'; end if;
    if p_duration_ms is null or p_mime is null or p_bytes is null or p_sha256 is null then raise exception 'Data file belum lengkap'; end if;
  end if;
  update vinyl_tracks set
    sebelum = jsonb_build_object('r2_key', t.r2_key, 'cover_key', t.cover_key, 'duration_ms', t.duration_ms, 'mime', t.mime, 'bytes', t.bytes, 'sha256', t.sha256),
    r2_key = coalesce(p_r2_key, r2_key), cover_key = coalesce(p_cover_key, cover_key),
    duration_ms = case when p_r2_key is null then duration_ms else p_duration_ms end, mime = case when p_r2_key is null then mime else p_mime end,
    bytes = case when p_r2_key is null then bytes else p_bytes end, sha256 = case when p_r2_key is null then sha256 else lower(p_sha256) end,
    attested_at = case when p_r2_key is null then attested_at else now() end
  where id = p_id;
exception when unique_violation then raise exception 'File ini sudah dipakai lagu lain di acara ini';
end $$;

-- Tukar dengan file sebelumnya. Dipanggil dua kali = kembali ke yang baru.
create or replace function public.vinyl_ganti_batal(p_id uuid) returns void language plpgsql volatile security definer set search_path = public as $$
declare t vinyl_tracks;
begin
  select x.* into t from vinyl_tracks x join events e on e.id = x.event_id where x.id = p_id and e.owner = public.uid_masuk() for update of x;
  if t.id is null or t.sebelum is null then raise exception 'Tidak ada file sebelumnya'; end if;
  update vinyl_tracks set
    sebelum = jsonb_build_object('r2_key', t.r2_key, 'cover_key', t.cover_key, 'duration_ms', t.duration_ms, 'mime', t.mime, 'bytes', t.bytes, 'sha256', t.sha256),
    r2_key = t.sebelum ->> 'r2_key', cover_key = t.sebelum ->> 'cover_key', duration_ms = (t.sebelum ->> 'duration_ms')::int,
    mime = t.sebelum ->> 'mime', bytes = (t.sebelum ->> 'bytes')::int, sha256 = t.sebelum ->> 'sha256'
  where id = p_id;
exception when unique_violation then raise exception 'File lama sudah dipakai lagu lain di acara ini';
end $$;
revoke all on function public.vinyl_ganti(uuid,text,text,int,text,int,text,boolean), public.vinyl_ganti_batal(uuid) from public, anon, authenticated;
grant execute on function public.vinyl_ganti(uuid,text,text,int,text,int,text,boolean), public.vinyl_ganti_batal(uuid) to authenticated;

-- Sakelar tamu mati: daftar lagu kosong dan file lagu tidak bisa dibuka lewat link tamu. Isi lain sama dengan vinyl.sql.
create or replace function public.vinyl_public(p_slug text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_event uuid; e events; s vinyl_room_state; v_fase text; v_now jsonb;
begin
  v_event := vinyl__event_by_listen(p_slug, p_key);
  if v_event is null then return null; end if;
  select * into e from events where id = v_event;
  select * into s from vinyl_room_state where event_id = v_event;
  v_fase := vinyl__fase(e.config);
  if s.status = 'playing' and v_fase = 'live' and not coalesce((e.config #>> '{vinyl,tamu_tutup}')::boolean, false) then
    select jsonb_build_object('title', t.title, 'artist', t.artist) into v_now from vinyl_tracks t where t.id = s.track_id;
  end if;
  return jsonb_build_object('phase', v_fase, 'now_playing', v_now,
    'event', jsonb_build_object('slug', e.slug, 'names', coalesce(e.config -> 'names', '[]'), 'theme', coalesce(e.config -> 'theme', '{}'),
      'vinyl', coalesce(e.config -> 'vinyl', '{}') - 'selesai' - 'kenangan_sampai', 'is_sample', coalesce((e.config ->> 'is_sample')::boolean, false),
      'kredit', coalesce((e.config ->> 'kredit')::boolean, true)),
    'tracks', case when v_fase = 'ended' or coalesce((e.config #>> '{vinyl,tamu_tutup}')::boolean, false) then '[]'::jsonb else coalesce((select jsonb_agg(vinyl__lagu(t) order by t.position, t.created_at)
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

create or replace function public.vinyl_boleh_lihat(p_slug text, p_key text, p_files text[]) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  with dev as (select vinyl__event(p_slug, p_key) as id),
       tam as (select vinyl__event_by_listen(p_slug, p_key) as id),
       boleh as (
         select k from vinyl_tracks t, events e, unnest(array[t.r2_key, t.cover_key]) k
         where e.id = t.event_id and not t.hidden and k is not null
           and ((t.event_id = (select id from dev) and vinyl__venue(t.rights_class))
             or (t.event_id = (select id from tam) and t.guest_visible and vinyl__publik(t.rights_class) and vinyl__fase(e.config) <> 'ended' and not coalesce((e.config #>> '{vinyl,tamu_tutup}')::boolean, false))))
  select ((select id from dev) is not null or (select id from tam) is not null)
     and coalesce(cardinality(p_files), 0) between 1 and 200
     and not exists (select 1 from unnest(p_files) f where f not in (select k from boleh));
$$;
