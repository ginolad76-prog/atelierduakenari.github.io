-- QR Digicam · Atelier Dua Kenari: foto jepretan tamu, Row Level Security, dan fungsi RPC.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql dan produk/bersama/supabase/perangkat.sql. Aman dijalankan ulang.
--
-- Cara kerjanya:
--  * QR di meja berisi ?e=<slug>&k=<kode perangkat>. Pemilik membuat kode itu dengan device_new('<slug>', 'QR meja').
--    HP tamu memakai kode yang sama untuk minta URL unggah ke Edge Function r2-sign (product 'qr-digicam').
--  * Tiap HP membuat sendiri "sesi tamu" acak (disimpan di HP). Yang disimpan di database hanya hash-nya.
--  * Antrean offline boleh mengirim ulang: register_photo idempoten per r2_key, jadi jepretan tidak dihitung dua kali.
--  * Pengaturan per acara di events.config.digicam: { "shots": 24, "approval": false }.
--      shots    = jatah jepretan per sesi tamu (1–99, bawaan 24)
--      approval = true: foto baru tampil di TV/album setelah disetujui pemilik/pengantin
--  * Paket (KONVENSI): aktif hanya bila events.config.paket."qr-digicam".pilihan = 'album' atau 'album-tv'.
--    Slideshow TV (get_slideshow) hanya untuk 'album-tv'.
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah. Pemilik (login) mengelola foto acaranya lewat RLS.

create extension if not exists pgcrypto;

create table if not exists public.digicam_photos (
  id uuid primary key,                                   -- sama dengan nama file di R2 (dibuat r2-sign)
  event_id uuid not null references public.events(id) on delete cascade,
  guest_session text not null check (guest_session ~ '^[0-9a-f]{64}$'),   -- sha256 sesi tamu, bukan aslinya
  r2_key text not null unique,
  hidden boolean not null default false,                 -- disembunyikan dari TV & album
  approved boolean not null default true,                -- false = menunggu persetujuan (bila acara memakai approval)
  created_at timestamptz not null default now(),
  shown_at timestamptz not null default now()            -- kapan foto mulai boleh tampil (diperbarui saat disetujui)
);
alter table public.digicam_photos add column if not exists delete_requested_at timestamptz;  -- tamu minta hapus (UU PDP)
alter table public.digicam_photos add column if not exists table_label text check (char_length(table_label) <= 40);  -- meja dari QR (&meja=)
alter table public.digicam_photos add column if not exists mission text check (char_length(mission) <= 120);        -- misi foto saat dijepret
create index if not exists digicam_photos_event_time on public.digicam_photos(event_id, shown_at desc);
create index if not exists digicam_photos_session on public.digicam_photos(event_id, guest_session);

-- Kode moderasi untuk pengantin/kru (album acara + moderasi), satu per acara. Yang disimpan hanya hash-nya.
create table if not exists public.digicam_keys (
  event_id uuid primary key references public.events(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);

-- Log aktivitas: siapa menyembunyikan/menampilkan/menyetujui foto apa, dan kapan.
create table if not exists public.digicam_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  photo_id uuid references public.digicam_photos(id) on delete set null,
  action text not null,
  actor text not null,                                   -- 'pemilik' | 'kode moderasi' | 'tamu'
  at timestamptz not null default now()
);
create index if not exists digicam_log_event on public.digicam_log(event_id, at desc);

-- ---------- Row Level Security ----------
alter table public.digicam_photos enable row level security;
alter table public.digicam_keys enable row level security;
alter table public.digicam_log enable row level security;
revoke all on public.digicam_photos, public.digicam_keys, public.digicam_log from anon;
drop policy if exists owner_digicam_log on public.digicam_log;
create policy owner_digicam_log on public.digicam_log for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
-- digicam_keys tanpa policy: pemilik pun tidak membaca hash; kode dibuat lewat digicam_new_key.

drop policy if exists owner_digicam_photos on public.digicam_photos;
create policy owner_digicam_photos on public.digicam_photos for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- Foto yang baru disetujui ikut terambil TV berikutnya (TV mengambil berdasarkan shown_at, bukan created_at).
create or replace function public.digicam__shown() returns trigger language plpgsql set search_path = public as $$
begin
  if new.approved and not new.hidden and (not old.approved or old.hidden) then new.shown_at := now(); end if;
  return new;
end $$;
drop trigger if exists digicam_photos_shown on public.digicam_photos;
create trigger digicam_photos_shown before update of approved, hidden on public.digicam_photos
  for each row execute function public.digicam__shown();

-- Setiap perubahan tampil/sembunyi/setuju tercatat. Pelakunya diisi fungsi yang mengubah (bawaan: pemilik lewat RLS).
create or replace function public.digicam__catat() returns trigger language plpgsql security definer set search_path = public as $$
declare v_actor text := coalesce(nullif(current_setting('digicam.oleh', true), ''), 'pemilik');
begin
  if new.hidden is distinct from old.hidden then
    insert into digicam_log(event_id, photo_id, action, actor) values (new.event_id, new.id, case when new.hidden then 'sembunyikan' else 'tampilkan' end, v_actor);
  end if;
  if new.approved is distinct from old.approved then
    insert into digicam_log(event_id, photo_id, action, actor) values (new.event_id, new.id, case when new.approved then 'setujui' else 'batal setujui' end, v_actor);
  end if;
  return null;
end $$;
drop trigger if exists digicam_photos_catat on public.digicam_photos;
create trigger digicam_photos_catat after update of hidden, approved on public.digicam_photos
  for each row execute function public.digicam__catat();

-- ---------- Bantuan internal ----------
create or replace function public.digicam__paket(p_config jsonb) returns text language sql immutable set search_path = public as $$
  select case when p_config #>> '{paket,qr-digicam,pilihan}' in ('album', 'album-tv') then p_config #>> '{paket,qr-digicam,pilihan}' end
$$;

create or replace function public.digicam__session(p text) returns text language sql immutable
set search_path = public, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

-- ---------- Tamu ----------
-- Catat satu jepretan setelah filenya masuk R2. Mengembalikan hitungan jatah sesi ini: {"used": 3, "shots": 24}.
-- p_table / p_mission opsional (label meja dari QR, misi foto). Versi 4 argumen lama dibuang supaya tidak ambigu.
drop function if exists public.register_photo(text, text, text, text);
create or replace function public.register_photo(p_slug text, p_code text, p_session text, p_r2_key text,
  p_table text default null, p_mission text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_event uuid := device_event(p_slug, p_code, 'qr-digicam');
  v_cfg jsonb; v_shots int; v_approval boolean; v_sess text; v_used int; v_total int; v_id uuid;
begin
  if v_event is null then raise exception 'QR acara tidak dikenali'; end if;
  if coalesce(p_session, '') !~ '^[A-Za-z0-9-]{16,64}$' then raise exception 'Sesi tamu tidak valid'; end if;
  -- Hanya file acara ini, di folder qr-digicam, nama file = uuid dari r2-sign.
  if coalesce(p_r2_key, '') !~ ('^events/' || p_slug || '/qr-digicam/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(jpg|webp)$') then
    raise exception 'Lokasi file tidak valid'; end if;
  v_id := substring(p_r2_key from '([0-9a-f-]{36})\.[a-z]+$')::uuid;

  select config into v_cfg from events where id = v_event;
  if digicam__paket(v_cfg) is null then raise exception 'Kamera acara belum aktif untuk acara ini'; end if;
  v_shots := greatest(1, least(99, coalesce((v_cfg #>> '{digicam,shots}')::int, 24)));
  v_approval := coalesce((v_cfg #>> '{digicam,approval}')::boolean, false);
  v_sess := digicam__session(p_session);

  -- Satu sesi diproses bergantian, supaya dua unggahan bersamaan tidak melewati jatah.
  perform pg_advisory_xact_lock(hashtext(v_event::text || v_sess));

  if not exists (select 1 from digicam_photos where r2_key = p_r2_key) then
    select count(*) into v_used from digicam_photos where event_id = v_event and guest_session = v_sess;
    if v_used >= v_shots then raise exception 'Rol film habis'; end if;
    -- Batas kasar per acara, menahan penyalahgunaan QR yang tersebar.
    select count(*) into v_total from digicam_photos where event_id = v_event;
    if v_total >= 20000 then raise exception 'Album acara penuh'; end if;
    insert into digicam_photos(id, event_id, guest_session, r2_key, approved, table_label, mission)
    values (v_id, v_event, v_sess, p_r2_key, not v_approval,
            nullif(left(btrim(regexp_replace(coalesce(p_table, ''), '[[:cntrl:]]', '', 'g')), 40), ''),
            nullif(left(btrim(regexp_replace(coalesce(p_mission, ''), '[[:cntrl:]]', '', 'g')), 120), ''))
    on conflict (r2_key) do nothing;
  elsif not exists (select 1 from digicam_photos where r2_key = p_r2_key and event_id = v_event and guest_session = v_sess) then
    raise exception 'Lokasi file tidak valid';
  end if;

  select count(*) into v_used from digicam_photos where event_id = v_event and guest_session = v_sess;
  return jsonb_build_object('used', v_used, 'shots', v_shots);
end $$;

-- Slideshow TV: foto yang tampil (tidak disembunyikan & sudah disetujui), terbaru setelah p_since.
-- TV memanggil ulang dengan p_since = nilai "now" sebelumnya. "hidden" = id foto yang baru disembunyikan,
-- supaya TV bisa membuangnya dari antrean. null bila acara tidak ditemukan / tidak live.
create or replace function public.get_slideshow(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with ev as (select id from events where slug = p_slug and status = 'live' and digicam__paket(config) = 'album-tv')
  select case when not exists (select 1 from ev) then null else jsonb_build_object(
    'now', now(),
    'total', (select count(*) from digicam_photos d join ev on ev.id = d.event_id where not d.hidden and d.approved),
    'items', coalesce((select jsonb_agg(p order by p.at) from (
       select d.id, d.r2_key, d.shown_at as at from digicam_photos d join ev on ev.id = d.event_id
       where not d.hidden and d.approved and d.shown_at > coalesce(p_since, '-infinity')
       order by d.shown_at desc limit 200) p), '[]'),
    'hidden', coalesce((select jsonb_agg(h.id) from (
       select d.id from digicam_photos d join ev on ev.id = d.event_id
       where d.hidden or not d.approved order by d.created_at desc limit 2000) h), '[]')
  ) end;
$$;

-- Tamu minta semua fotonya dihapus (UU PDP): langsung disembunyikan dari TV & album, ditandai untuk dihapus
-- permanen dari R2 oleh pemilik. Mengembalikan jumlah foto yang terkena.
create or replace function public.digicam_minta_hapus(p_slug text, p_code text, p_session text)
returns int language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid := device_event(p_slug, p_code, 'qr-digicam'); v_n int;
begin
  if v_event is null then raise exception 'QR acara tidak dikenali'; end if;
  if coalesce(p_session, '') !~ '^[A-Za-z0-9-]{16,64}$' then raise exception 'Sesi tamu tidak valid'; end if;
  perform set_config('digicam.oleh', 'tamu', true);
  update digicam_photos set hidden = true, delete_requested_at = coalesce(delete_requested_at, now())
   where event_id = v_event and guest_session = digicam__session(p_session);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- Pengantin/kru: album acara + moderasi dengan kode moderasi ----------
-- Pemilik: buat (atau ganti) kode moderasi 10 karakter. Kode asli hanya tampil sekali.
create or replace function public.digicam_new_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(15), 'base64'), '+/=01lIoO', ''), 1, 10));
  insert into digicam_keys(event_id, code_hash) values (v_event, crypt(v_code, gen_salt('bf')))
  on conflict (event_id) do update set code_hash = excluded.code_hash, created_at = now();
  return v_code;
end $$;

create or replace function public.digicam__event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = public, extensions as $$
  select e.id from events e join digicam_keys k on k.event_id = e.id
  where e.slug = p_slug and char_length(coalesce(p_key, '')) between 6 and 40 and k.code_hash = crypt(lower(p_key), k.code_hash);
$$;

-- Semua foto acara (termasuk yang disembunyikan/menunggu), terbaru dulu, plus 50 log terakhir.
create or replace function public.digicam_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_event uuid := digicam__event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return jsonb_build_object(
    'approval', (select coalesce((config #>> '{digicam,approval}')::boolean, false) from events where id = v_event),
    'paket', (select digicam__paket(config) from events where id = v_event),
    'items', coalesce((select jsonb_agg(x order by x.at desc) from (
      select id, r2_key, created_at as at, hidden, approved, delete_requested_at is not null as minta_hapus, table_label as meja, mission as misi
      from digicam_photos where event_id = v_event order by created_at desc limit 5000) x), '[]'),
    'log', coalesce((select jsonb_agg(l order by l.at desc) from (
      select photo_id, action, actor, at from digicam_log where event_id = v_event order by at desc limit 50) l), '[]'));
end $$;

create or replace function public.digicam_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := digicam__event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if not exists (select 1 from digicam_photos where id = p_id and event_id = v_event) then raise exception 'Foto tidak ditemukan'; end if;
  perform set_config('digicam.oleh', 'kode moderasi', true);
  case p_action
    when 'hide' then update digicam_photos set hidden = true where id = p_id;
    when 'show' then update digicam_photos set hidden = false where id = p_id and delete_requested_at is null; -- permintaan hapus tamu dihormati
    when 'approve' then update digicam_photos set approved = true where id = p_id;
    when 'unapprove' then update digicam_photos set approved = false where id = p_id;
    else raise exception 'Aksi tidak dikenal';
  end case;
end $$;

-- Nyalakan/matikan "setujui dulu sebelum tampil". Hanya kunci config.digicam.approval yang bisa diubah.
create or replace function public.digicam_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := digicam__event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{digicam}', coalesce(config->'digicam', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
end $$;

-- Untuk Edge Function r2-sign (GET): boleh membuat URL lihat sementara bila kode QR acara cocok
-- dan SEMUA file yang diminta adalah foto acara ini yang sedang tampil (tidak disembunyikan, sudah disetujui).
-- Dipakai slideshow TV dan album acara. Hanya service_role.
create or replace function public.digicam_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = public, extensions as $$
  with ev as (select e.id from events e where e.id = device_event(p_slug, p_key, 'qr-digicam') and digicam__paket(e.config) is not null),
       md as (select digicam__event_by_key(p_slug, p_key) as id)       -- kode moderasi: boleh melihat semua foto acara
  select ((select id from ev) is not null or (select id from md) is not null)
     and coalesce(cardinality(p_files), 0) between 1 and 200
     and not exists (
       select 1 from unnest(p_files) f
       where not exists (select 1 from digicam_photos d
                         where d.r2_key = f
                           and ((d.event_id = (select id from ev) and not d.hidden and d.approved) or d.event_id = (select id from md))));
$$;

-- Supabase memberi anon hak execute secara bawaan, jadi dicabut dulu lalu diberi seperlunya.
revoke all on function public.digicam__session(text), public.digicam__shown(), public.digicam__paket(jsonb), public.register_photo(text,text,text,text,text,text),
  public.get_slideshow(text,timestamptz), public.digicam_boleh_lihat(text,text,text[]),
  public.digicam_minta_hapus(text,text,text), public.digicam__catat(), public.digicam_new_key(text), public.digicam__event_by_key(text,text),
  public.digicam_mod_list(text,text), public.digicam_mod_set(text,text,uuid,text), public.digicam_mod_approval(text,text,boolean)
  from public, anon, authenticated;
grant execute on function public.digicam_new_key(text) to authenticated;
grant execute on function public.digicam_mod_list(text,text), public.digicam_mod_set(text,text,uuid,text),
  public.digicam_mod_approval(text,text,boolean) to anon, authenticated;
grant execute on function public.register_photo(text,text,text,text,text,text), public.get_slideshow(text,timestamptz),
  public.digicam_minta_hapus(text,text,text) to anon, authenticated;
grant execute on function public.digicam_boleh_lihat(text,text,text[]) to service_role;   -- untuk Edge Function r2-sign
