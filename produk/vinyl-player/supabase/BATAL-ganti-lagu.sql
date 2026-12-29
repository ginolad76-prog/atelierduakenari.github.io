-- Batalkan ganti-lagu.sql. File yang sudah diganti tetap memakai yang baru; catatan file lama (kolom sebelum) hilang.
drop function if exists public.vinyl_ganti(uuid,text,text,int,text,int,text,boolean), public.vinyl_ganti_batal(uuid);
alter table public.vinyl_tracks drop column if exists sebelum;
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
