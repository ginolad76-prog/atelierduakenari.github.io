-- Undangan Digital Atelier Dua Kenari: tabel, Row Level Security, dan fungsi RPC.
-- Jalankan sekali di Supabase (project TERPISAH dari Tjap Dua Koi): Dashboard > SQL Editor > tempel > Run.
-- Prinsip: tamu (anon) TIDAK bisa membaca/menulis tabel langsung. Tamu hanya memanggil 4 fungsi di bawah.
-- Pemilik (login Supabase Auth) mengelola acara miliknya sendiri.

create extension if not exists pgcrypto;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  style text not null check (style ~ '^[a-z0-9-]{2,30}$'),
  config jsonb not null default '{}'::jsonb,          -- names, date, schedule, theme, quote, gift, ... (sama seperti events/contoh-*.json)
  status text not null default 'draft' check (status in ('draft','live','archived')),
  owner uuid default auth.uid() references auth.users(id),          -- kosong = acara contoh, dikelola lewat SQL Editor
  created_at timestamptz not null default now()
);

create table if not exists public.guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9]{4,16}$'),
  name text not null check (char_length(name) between 1 and 80),
  grp text,
  unique (event_id, code)
);
-- Batas orang per undangan (null = bawaan 10). Ditambah 30 Nov 2026, aman diulang.
alter table public.guests add column if not exists max_pax smallint check (max_pax between 1 and 20);
-- Daftar tamu di dasbor pemilik: nomor WhatsApp (untuk kirim undangan pribadi) dan kapan undangan dikirim. Aman diulang.
alter table public.guests add column if not exists phone text check (phone is null or phone ~ '^[0-9]{8,15}$');
alter table public.guests add column if not exists sent_at timestamptz;

create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid references public.guests(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  attend boolean not null,
  people int not null default 0 check (people between 0 and 10),
  updated_at timestamptz not null default now()
);
-- Jawaban pertanyaan RSVP tambahan (config.rsvp_tanya), mis. {"menu":"Vegetarian","kaos":"L"}. Diisi hanya lewat submit_rsvp_v2.
alter table public.rsvps add column if not exists answers jsonb not null default '{}'::jsonb;
create unique index if not exists rsvps_one_per_guest on public.rsvps(event_id, guest_id) where guest_id is not null;
create unique index if not exists rsvps_one_per_name on public.rsvps(event_id, lower(name)) where guest_id is null;

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid references public.guests(id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 2 and 280),
  anon boolean not null default false,
  hidden boolean not null default false,               -- pemilik bisa menyembunyikan ucapan
  created_at timestamptz not null default now()
);
create index if not exists wishes_event_time on public.wishes(event_id, created_at desc);

-- ---------- Row Level Security ----------
alter table public.events enable row level security;
alter table public.guests enable row level security;
alter table public.rsvps  enable row level security;
alter table public.wishes enable row level security;

revoke all on public.events, public.guests, public.rsvps, public.wishes from anon;

-- Pemilik (admin) Dua Kenari. Akun PERTAMA yang mendaftar otomatis jadi pemilik; akun lain tidak bisa membuat acara.
-- Tambah pemilik lain lewat SQL Editor: insert into public.pemilik(user_id) select id from auth.users where email = '...';
create table if not exists public.pemilik (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.pemilik enable row level security;
drop policy if exists pemilik_diri on public.pemilik;
create policy pemilik_diri on public.pemilik for select to authenticated using (user_id = auth.uid());
-- Login 2 langkah: akun pemilik, dan akun lain yang sudah memasang authenticator, baru dianggap masuk sesudah kode 6 angka (token aal2)
-- atau lewat Google yang akunnya sudah dikunci (sesi_google).
-- uid_masuk() = auth.uid() yang sudah lolos itu, selain itu null. Fungsi security definer yang memeriksa pemilik acara WAJIB memakainya
-- (fungsi itu melewati RLS); supabase/uji-masuk.mjs menolak yang memakai auth.uid() langsung.
-- Sesi Google pemilik tetap bertanda aal1; yang tahu sesi itu sah hanya project bersama (kk__kuat, milik Koi). Project lain tidak punya fungsinya: selalu salah.
create or replace function public.sesi_google() returns boolean language plpgsql stable security definer set search_path = public as $$
declare f text := 'public' || '.kk__kuat()'; v boolean; -- dipisah supaya gabung.py tidak mengganti nama schemanya
begin
  if to_regprocedure(f) is null then return false; end if;
  execute 'select ' || f into v; return coalesce(v, false);
end $$;
revoke all on function public.sesi_google() from public, anon, authenticated;
create or replace function public.uid_masuk() returns uuid language sql stable security definer set search_path = public as $$
  select case when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or public.sesi_google()
    or not (exists (select 1 from pemilik where user_id = auth.uid())
      or exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')) then auth.uid() end;
$$;
revoke all on function public.uid_masuk() from public, anon;
grant execute on function public.uid_masuk() to authenticated, service_role;
create or replace function public.is_pemilik() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pemilik where user_id = public.uid_masuk());
$$;
create or replace function public.pemilik_pertama() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pemilik) then
    insert into pemilik(user_id) values (new.id);
    update events set owner = new.id where owner is null;  -- the sample events, so the owner can watch and test them
  end if;
  return new;
end $$;
drop trigger if exists dk_pemilik_pertama on auth.users;
create trigger dk_pemilik_pertama after insert on auth.users for each row execute function public.pemilik_pertama();
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function public.pemilik_pertama() from public, anon, authenticated;
-- Samples seeded later (owner kosong) are taken over by a pemilik from the dashboard.
create or replace function public.klaim_acara_contoh() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik'; end if;
  update events set owner = auth.uid() where owner is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.klaim_acara_contoh() from public, anon;
grant execute on function public.klaim_acara_contoh() to authenticated;
-- An account made BEFORE this owner rule existed never fired the trigger above. While there is no owner at all,
-- the first signed-in account that asks (the dashboard does, on login) becomes the owner and takes the samples.
create or replace function public.klaim_pemilik_pertama() returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  perform pg_advisory_xact_lock(4242001);  -- two first logins at once cannot both become owner
  if not exists (select 1 from pemilik) then
    insert into pemilik(user_id) values (auth.uid()) on conflict do nothing;
    update events set owner = auth.uid() where owner is null;
  end if;
  return exists (select 1 from pemilik where user_id = auth.uid());
end $$;
revoke all on function public.klaim_pemilik_pertama() from public, anon;
grant execute on function public.klaim_pemilik_pertama() to authenticated;

drop policy if exists owner_events on public.events;
create policy owner_events on public.events for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and public.is_pemilik());
-- Semua tabel lain memeriksa pemiliknya lewat events, jadi satu syarat di sini berlaku untuk semuanya (juga untuk Storage undangan).
drop policy if exists masuk_dua_langkah on public.events;
create policy masuk_dua_langkah on public.events as restrictive for all to authenticated
  using ((select public.uid_masuk()) is not null) with check ((select public.uid_masuk()) is not null);

drop policy if exists owner_guests on public.guests;
create policy owner_guests on public.guests for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_rsvps on public.rsvps;
create policy owner_rsvps on public.rsvps for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_wishes on public.wishes;
create policy owner_wishes on public.wishes for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Fungsi untuk tamu ----------
-- Data acara (hanya yang berstatus live) + nama tamu bila kodenya cocok.
create or replace function public.get_event(p_slug text, p_code text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select e.config || jsonb_build_object(
           'style', e.style,
           'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))
  from events e left join guests g on g.event_id = e.id and g.code = lower(p_code) where e.slug = p_slug and e.status = 'live';
$$;

-- RSVP: satu jawaban per tamu (atau per nama bila tanpa kode), bisa diubah.
create or replace function public.submit_rsvp(p_slug text, p_code text, p_name text, p_attend text, p_count int)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_guest uuid; v_gname text; v_max int := 10; v_name text := btrim(coalesce(p_name, ''));
begin
  select id into v_event from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if p_code is not null then select id, name, coalesce(max_pax, 10) into v_guest, v_gname, v_max from guests where event_id = v_event and code = lower(p_code); end if;
  v_name := coalesce(v_gname, v_name);
  if char_length(v_name) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  if p_attend not in ('yes','no') then raise exception 'Pilihan tidak valid'; end if;
  if v_guest is not null then
    insert into rsvps(event_id, guest_id, name, attend, people) values (v_event, v_guest, v_name, p_attend = 'yes', greatest(0, least(coalesce(p_count,0), v_max)))
    on conflict (event_id, guest_id) where guest_id is not null do update set attend = excluded.attend, people = excluded.people, updated_at = now();
  else
    -- KEAMANAN: RSVP tanpa kode dibatasi per acara (nama baru), supaya skrip tidak bisa membanjiri jumlah tamu.
    if not exists (select 1 from rsvps where event_id = v_event and guest_id is null and lower(name) = lower(v_name))
       and ((select count(*) from rsvps where event_id = v_event and guest_id is null) >= 3000
         or (select count(*) from rsvps where event_id = v_event and updated_at > now() - interval '1 minute') >= 60) then
      raise exception 'Terlalu banyak RSVP, coba lagi nanti';
    end if;
    -- KEAMANAN: tanpa kode, nama yang sama hanya boleh mengubah jawaban dalam 2 menit (ketuk ganda / salah pilih);
    -- sesudah itu orang lain yang mengetik nama yang sama tidak bisa menimpa jawaban aslinya.
    insert into rsvps(event_id, name, attend, people) values (v_event, v_name, p_attend = 'yes', greatest(0, least(coalesce(p_count,0), 10)))
    on conflict (event_id, (lower(name))) where guest_id is null do update set attend = excluded.attend, people = excluded.people, updated_at = now()
      where rsvps.updated_at > now() - interval '2 minutes';
    if not found then raise exception 'Nama ini sudah mengisi RSVP. Untuk mengubah jawaban, hubungi yang mengundang.'; end if;
  end if;
end $$;

-- RSVP + jawaban pertanyaan tambahan. Hanya id yang ada di events.config.rsvp_tanya (maks. 12) yang disimpan;
-- tipe 'angka' jadi bilangan 0..999, lainnya teks maks. 200 huruf. Tanpa pertanyaan = sama dengan submit_rsvp.
create or replace function public.submit_rsvp_v2(p_slug text, p_code text, p_name text, p_attend text, p_count int, p_answers jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_cfg jsonb; v_guest uuid; v_gname text; v_ans jsonb;
begin
  perform public.submit_rsvp(p_slug, p_code, p_name, p_attend, p_count);
  select id, config into v_event, v_cfg from events where slug = p_slug and status = 'live';
  if p_code is not null then select id, name into v_guest, v_gname from guests where event_id = v_event and code = lower(p_code); end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or jsonb_typeof(v_cfg->'rsvp_tanya') is distinct from 'array' then return; end if;
  select coalesce(jsonb_object_agg(q->>'id', case
           when q->>'tipe' = 'angka' then to_jsonb(least(999, (substring(p_answers->>(q->>'id') from '^\d{1,6}'))::int))
           else to_jsonb(left(btrim(p_answers->>(q->>'id')), 200)) end), '{}'::jsonb)
    into v_ans
    from jsonb_array_elements(v_cfg->'rsvp_tanya') with ordinality as t(q, n)
   where n <= 12 and jsonb_typeof(q) = 'object' and coalesce(q->>'id', '') ~ '^[a-z0-9_]{1,30}$'
     and p_answers ? (q->>'id') and coalesce(btrim(p_answers->>(q->>'id')), '') <> ''
     and (q->>'tipe' is distinct from 'angka' or p_answers->>(q->>'id') ~ '^\d{1,6}');
  update rsvps set answers = v_ans
   where event_id = v_event and ((v_guest is not null and guest_id = v_guest)
      or (v_guest is null and guest_id is null and lower(name) = lower(btrim(coalesce(p_name, '')))));
end $$;

-- Ucapan: honeypot terisi = diam-diam diabaikan; maksimal 3 ucapan per 10 menit per tamu/nama.
create or replace function public.submit_wish(p_slug text, p_code text, p_name text, p_text text, p_anon boolean, p_trap text)
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_guest uuid; v_gname text; v_name text := btrim(coalesce(p_name, '')); v_recent int;
begin
  if coalesce(p_trap, '') <> '' then return; end if;
  select id into v_event from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if p_code is not null then select id, name into v_guest, v_gname from guests where event_id = v_event and code = lower(p_code); end if;
  v_name := coalesce(v_gname, v_name);
  if char_length(v_name) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  if char_length(btrim(p_text)) not between 2 and 280 then raise exception 'Ucapan terlalu pendek atau panjang'; end if;
  select count(*) into v_recent from wishes
   where event_id = v_event and created_at > now() - interval '10 minutes'
     and (guest_id = v_guest or (v_guest is null and lower(name) = lower(v_name)));
  if v_recent >= 3 then raise exception 'Terlalu banyak ucapan, coba lagi nanti'; end if;
  -- KEAMANAN: batas per ACARA (ganti nama tidak bisa melewati batas per nama).
  if (select count(*) from wishes where event_id = v_event and created_at > now() - interval '1 minute') >= 30 then raise exception 'Terlalu banyak ucapan, coba lagi nanti'; end if;
  insert into wishes(event_id, guest_id, name, body, anon) values (v_event, v_guest, v_name, btrim(p_text), coalesce(p_anon, false));
end $$;

-- Balasan pengantin dan tanda suka pada ucapan (fitur undangan 6). Aman diulang.
alter table public.wishes add column if not exists reply text check (reply is null or char_length(reply) between 1 and 280);
alter table public.wishes add column if not exists reply_at timestamptz;
alter table public.wishes add column if not exists likes int not null default 0;

-- Daftar ucapan yang tidak disembunyikan; nama dikosongkan bila tamu memilih anonim.
-- attend = jawaban RSVP penulisnya ('yes'/'no'; null kalau belum menjawab), dicocokkan lewat kode tamu atau nama.
drop function if exists public.get_wishes(text);  -- the returned columns changed; drop first so it can be re-created
drop function if exists public.get_wishes(text, text);
-- KEAMANAN: undangan dengan Pintu Tamu menyembunyikan ucapan (nama tamu, hadir/tidak) dari yang tidak punya kode tamu.
create function public.get_wishes(p_slug text, p_code text default null)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language sql stable security definer set search_path = public as $$
  select w.id, case when w.anon then null else w.name end, w.body, w.created_at,
         (select case when r.attend then 'yes' else 'no' end from rsvps r
           where r.event_id = w.event_id and ((w.guest_id is not null and r.guest_id = w.guest_id)
              or (w.guest_id is null and r.guest_id is null and lower(r.name) = lower(w.name))) limit 1),
         w.reply, w.reply_at, w.likes
  from wishes w join events e on e.id = w.event_id
  where e.slug = p_slug and e.status = 'live' and not w.hidden
    and (coalesce(e.config->'pintu'->>'aktif', 'false') <> 'true'
      or exists (select 1 from guests g where g.event_id = e.id and g.code = lower(p_code)))
  order by w.created_at desc limit 200;
$$;

-- Suka: +1 per panggilan. Satu suka per HP dijaga di HP tamu (localStorage); server hanya menolak ucapan yang tersembunyi.
create or replace function public.like_wish(p_slug text, p_wish uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update wishes w set likes = least(w.likes + 1, 100000)
    from events e where e.id = w.event_id and e.slug = p_slug and e.status = 'live' and w.id = p_wish and not w.hidden
    returning w.likes into v;
  if v is null then raise exception 'Ucapan tidak ditemukan'; end if;
  return v;
end $$;

-- Balasan pengantin: hanya pemilik acara (akun login). Teks kosong = hapus balasan.
create or replace function public.reply_wish(p_wish uuid, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_text is not null and char_length(v_text) > 280 then raise exception 'Balasan maksimal 280 huruf'; end if;
  update wishes w set reply = v_text, reply_at = case when v_text is null then null else now() end
    from events e where e.id = w.event_id and w.id = p_wish and e.owner = public.uid_masuk();
  if not found then raise exception 'Ucapan tidak ditemukan atau bukan acara Anda'; end if;
end $$;

-- Konfirmasi kirim hadiah dari undangan (fitur undangan 7): dicatat, dibaca pemilik untuk rekap hadiah.
create table if not exists public.gift_confirms (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid references public.guests(id) on delete set null,
  name varchar(60) not null,
  via text not null check (via in ('transfer', 'qris', 'kado')),
  note varchar(120),
  created_at timestamptz not null default now()
);
create index if not exists gift_confirms_event on public.gift_confirms(event_id, created_at desc);
alter table public.gift_confirms enable row level security;
drop policy if exists owner_gift_confirms on public.gift_confirms;
create policy owner_gift_confirms on public.gift_confirms for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
revoke all on public.gift_confirms from anon;

create or replace function public.submit_gift(p_slug text, p_code text, p_name text, p_via text, p_note text, p_trap text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_guest uuid; v_gname text; v_name text := btrim(coalesce(p_name, '')); v_recent int;
begin
  if coalesce(p_trap, '') <> '' then return; end if;  -- honeypot
  select id into v_event from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if p_code is not null then select id, name into v_guest, v_gname from guests where event_id = v_event and code = lower(p_code); end if;
  v_name := coalesce(v_gname, v_name);
  if char_length(v_name) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  if p_via not in ('transfer', 'qris', 'kado') then raise exception 'Pilihan tidak valid'; end if;
  select count(*) into v_recent from gift_confirms
   where event_id = v_event and created_at > now() - interval '10 minutes'
     and (guest_id = v_guest or (v_guest is null and lower(name) = lower(v_name)));
  if v_recent >= 3 then raise exception 'Terlalu banyak konfirmasi, coba lagi nanti'; end if;
  -- KEAMANAN: batas per ACARA (ganti nama tidak bisa melewati batas per nama).
  if (select count(*) from gift_confirms where event_id = v_event and created_at > now() - interval '1 minute') >= 30 then raise exception 'Terlalu banyak konfirmasi, coba lagi nanti'; end if;
  insert into gift_confirms(event_id, guest_id, name, via, note) values (v_event, v_guest, v_name, p_via, nullif(left(btrim(coalesce(p_note, '')), 120), ''));
end $$;

revoke all on function public.get_event(text,text), public.submit_rsvp(text,text,text,text,int), public.submit_rsvp_v2(text,text,text,text,int,jsonb),
  public.submit_wish(text,text,text,text,boolean,text), public.get_wishes(text,text), public.like_wish(text,uuid),
  public.submit_gift(text,text,text,text,text,text), public.reply_wish(uuid,text) from public;
grant execute on function public.get_event(text,text), public.submit_rsvp(text,text,text,text,int), public.submit_rsvp_v2(text,text,text,text,int,jsonb),
  public.submit_wish(text,text,text,text,boolean,text), public.get_wishes(text,text), public.like_wish(text,uuid),
  public.submit_gift(text,text,text,text,text,text) to anon, authenticated;
revoke all on function public.reply_wish(uuid,text) from anon;  -- Supabase grants new functions to anon directly, not only via public
grant execute on function public.reply_wish(uuid,text) to authenticated;
