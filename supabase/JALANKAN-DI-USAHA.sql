-- ATELIER DUA KENARI · schema "kenari" di project bersama "Usaha Koi & Kenari" (trqjrhgtvvfviwcdhccp). Aman diulang.
-- File ini DIBUAT OTOMATIS oleh supabase/gabung.py dari SQL tiap produk (nama schema diganti kenari). Jangan diedit langsung.
-- Tidak menyentuh tabel, fungsi, policy, atau bucket Tjap Dua Koi; supabase/uji-usaha.mjs memeriksanya. Panduan: supabase/USAHA.md.

create schema if not exists kenari;
select set_config('search_path', 'kenari, extensions', true); -- nama tanpa schema jatuh ke kenari, hanya selama skrip ini
-- Hak akses API (baris tetap dijaga RLS). Seperti project Supabase baru: fungsi boleh dipanggil, tiap produk mencabut yang tidak boleh.
-- Anon tidak mendapat tabel apa pun. service_role dipakai Edge Function r2-sign dan skrip serah terima.
grant usage on schema kenari to anon, authenticated, service_role;
alter default privileges in schema kenari grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema kenari grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema kenari grant usage, select on sequences to authenticated;
alter default privileges in schema kenari grant all on tables to service_role;
alter default privileges in schema kenari grant all on sequences to service_role;
grant select, insert, update, delete on all tables in schema kenari to authenticated;
grant usage, select on all sequences in schema kenari to authenticated;
grant all on all tables in schema kenari to service_role;
grant all on all sequences in schema kenari to service_role;

-- ===================== Undangan Digital: events, guests, rsvps, wishes (produk/undangan-digital/supabase/schema.sql)
-- Undangan Digital Atelier Dua Kenari: tabel, Row Level Security, dan fungsi RPC.
-- Jalankan sekali di Supabase (project TERPISAH dari Tjap Dua Koi): Dashboard > SQL Editor > tempel > Run.
-- Prinsip: tamu (anon) TIDAK bisa membaca/menulis tabel langsung. Tamu hanya memanggil 4 fungsi di bawah.
-- Pemilik (login Supabase Auth) mengelola acara miliknya sendiri.

create extension if not exists pgcrypto;

create table if not exists kenari.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  style text not null check (style ~ '^[a-z0-9-]{2,30}$'),
  config jsonb not null default '{}'::jsonb,          -- names, date, schedule, theme, quote, gift, ... (sama seperti events/contoh-*.json)
  status text not null default 'draft' check (status in ('draft','live','archived')),
  owner uuid default auth.uid() references auth.users(id),          -- kosong = acara contoh, dikelola lewat SQL Editor
  created_at timestamptz not null default now()
);

create table if not exists kenari.guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9]{4,16}$'),
  name text not null check (char_length(name) between 1 and 80),
  grp text,
  unique (event_id, code)
);
-- Batas orang per undangan (null = bawaan 10). Ditambah 30 Nov 2026, aman diulang.
alter table kenari.guests add column if not exists max_pax smallint check (max_pax between 1 and 20);
-- Daftar tamu di dasbor pemilik: nomor WhatsApp (untuk kirim undangan pribadi) dan kapan undangan dikirim. Aman diulang.
alter table kenari.guests add column if not exists phone text check (phone is null or phone ~ '^[0-9]{8,15}$');
alter table kenari.guests add column if not exists sent_at timestamptz;

create table if not exists kenari.rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid references kenari.guests(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  attend boolean not null,
  people int not null default 0 check (people between 0 and 10),
  updated_at timestamptz not null default now()
);
-- Jawaban pertanyaan RSVP tambahan (config.rsvp_tanya), mis. {"menu":"Vegetarian","kaos":"L"}. Diisi hanya lewat submit_rsvp_v2.
alter table kenari.rsvps add column if not exists answers jsonb not null default '{}'::jsonb;
create unique index if not exists rsvps_one_per_guest on kenari.rsvps(event_id, guest_id) where guest_id is not null;
create unique index if not exists rsvps_one_per_name on kenari.rsvps(event_id, lower(name)) where guest_id is null;

create table if not exists kenari.wishes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid references kenari.guests(id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 2 and 280),
  anon boolean not null default false,
  hidden boolean not null default false,               -- pemilik bisa menyembunyikan ucapan
  created_at timestamptz not null default now()
);
create index if not exists wishes_event_time on kenari.wishes(event_id, created_at desc);

-- ---------- Row Level Security ----------
alter table kenari.events enable row level security;
alter table kenari.guests enable row level security;
alter table kenari.rsvps  enable row level security;
alter table kenari.wishes enable row level security;

revoke all on kenari.events, kenari.guests, kenari.rsvps, kenari.wishes from anon;

-- Pemilik (admin) Dua Kenari. Akun PERTAMA yang mendaftar otomatis jadi pemilik; akun lain tidak bisa membuat acara.
-- Tambah pemilik lain lewat SQL Editor: insert into kenari.pemilik(user_id) select id from auth.users where email = '...';
create table if not exists kenari.pemilik (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table kenari.pemilik enable row level security;
drop policy if exists pemilik_diri on kenari.pemilik;
create policy pemilik_diri on kenari.pemilik for select to authenticated using (user_id = auth.uid());
-- Login 2 langkah: akun pemilik, dan akun lain yang sudah memasang authenticator, baru dianggap masuk sesudah kode 6 angka (token aal2)
-- atau lewat Google yang akunnya sudah dikunci (sesi_google).
-- uid_masuk() = auth.uid() yang sudah lolos itu, selain itu null. Fungsi security definer yang memeriksa pemilik acara WAJIB memakainya
-- (fungsi itu melewati RLS); supabase/uji-masuk.mjs menolak yang memakai auth.uid() langsung.
-- Sesi Google pemilik tetap bertanda aal1; yang tahu sesi itu sah hanya project bersama (kk__kuat, milik Koi). Project lain tidak punya fungsinya: selalu salah.
create or replace function kenari.sesi_google() returns boolean language plpgsql stable security definer set search_path = kenari as $$
declare f text := 'public' || '.kk__kuat()'; v boolean; -- dipisah supaya gabung.py tidak mengganti nama schemanya
begin
  if to_regprocedure(f) is null then return false; end if;
  execute 'select ' || f into v; return coalesce(v, false);
end $$;
revoke all on function kenari.sesi_google() from public, anon, authenticated;
create or replace function kenari.uid_masuk() returns uuid language sql stable security definer set search_path = kenari as $$
  select case when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or kenari.sesi_google()
    or not (exists (select 1 from pemilik where user_id = auth.uid())
      or exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')) then auth.uid() end;
$$;
revoke all on function kenari.uid_masuk() from public, anon;
grant execute on function kenari.uid_masuk() to authenticated, service_role;
create or replace function kenari.is_pemilik() returns boolean language sql stable security definer set search_path = kenari as $$
  select exists (select 1 from pemilik where user_id = kenari.uid_masuk());
$$;
create or replace function kenari.pemilik_pertama() returns trigger language plpgsql security definer set search_path = kenari as $$
begin
  if not exists (select 1 from pemilik) then
    insert into pemilik(user_id) values (new.id);
    update events set owner = new.id where owner is null;  -- the sample events, so the owner can watch and test them
  end if;
  return new;
end $$;
drop trigger if exists dk_pemilik_pertama on auth.users;
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function kenari.pemilik_pertama() from public, anon, authenticated;
-- Samples seeded later (owner kosong) are taken over by a pemilik from the dashboard.
create or replace function kenari.klaim_acara_contoh() returns int language plpgsql security definer set search_path = kenari as $$
declare n int;
begin
  if not kenari.is_pemilik() then raise exception 'Hanya pemilik'; end if;
  update events set owner = auth.uid() where owner is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function kenari.klaim_acara_contoh() from public, anon;
grant execute on function kenari.klaim_acara_contoh() to authenticated;
-- An account made BEFORE this owner rule existed never fired the trigger above. While there is no owner at all,
-- the first signed-in account that asks (the dashboard does, on login) becomes the owner and takes the samples.
create or replace function kenari.klaim_pemilik_pertama() returns boolean language plpgsql security definer set search_path = kenari as $$
begin
  if auth.uid() is null then return false; end if;
  perform pg_advisory_xact_lock(4242001);  -- two first logins at once cannot both become owner
  if not exists (select 1 from pemilik) then
    insert into pemilik(user_id) values (auth.uid()) on conflict do nothing;
    update events set owner = auth.uid() where owner is null;
  end if;
  return exists (select 1 from pemilik where user_id = auth.uid());
end $$;
revoke all on function kenari.klaim_pemilik_pertama() from public, anon;
grant execute on function kenari.klaim_pemilik_pertama() to authenticated;

drop policy if exists owner_events on kenari.events;
create policy owner_events on kenari.events for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid() and kenari.is_pemilik());
-- Semua tabel lain memeriksa pemiliknya lewat events, jadi satu syarat di sini berlaku untuk semuanya (juga untuk Storage undangan).
drop policy if exists masuk_dua_langkah on kenari.events;
create policy masuk_dua_langkah on kenari.events as restrictive for all to authenticated
  using ((select kenari.uid_masuk()) is not null) with check ((select kenari.uid_masuk()) is not null);

drop policy if exists owner_guests on kenari.guests;
create policy owner_guests on kenari.guests for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_rsvps on kenari.rsvps;
create policy owner_rsvps on kenari.rsvps for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_wishes on kenari.wishes;
create policy owner_wishes on kenari.wishes for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Fungsi untuk tamu ----------
-- Data acara (hanya yang berstatus live) + nama tamu bila kodenya cocok.
create or replace function kenari.get_event(p_slug text, p_code text default null)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select e.config || jsonb_build_object(
           'style', e.style,
           'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))
  from events e left join guests g on g.event_id = e.id and g.code = lower(p_code) where e.slug = p_slug and e.status = 'live';
$$;

-- RSVP: satu jawaban per tamu (atau per nama bila tanpa kode), bisa diubah.
create or replace function kenari.submit_rsvp(p_slug text, p_code text, p_name text, p_attend text, p_count int)
returns void language plpgsql security definer set search_path = kenari as $$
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
create or replace function kenari.submit_rsvp_v2(p_slug text, p_code text, p_name text, p_attend text, p_count int, p_answers jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = kenari as $$
declare v_event uuid; v_cfg jsonb; v_guest uuid; v_gname text; v_ans jsonb;
begin
  perform kenari.submit_rsvp(p_slug, p_code, p_name, p_attend, p_count);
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
create or replace function kenari.submit_wish(p_slug text, p_code text, p_name text, p_text text, p_anon boolean, p_trap text)
returns void language plpgsql security definer set search_path = kenari as $$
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
alter table kenari.wishes add column if not exists reply text check (reply is null or char_length(reply) between 1 and 280);
alter table kenari.wishes add column if not exists reply_at timestamptz;
alter table kenari.wishes add column if not exists likes int not null default 0;

-- Daftar ucapan yang tidak disembunyikan; nama dikosongkan bila tamu memilih anonim.
-- attend = jawaban RSVP penulisnya ('yes'/'no'; null kalau belum menjawab), dicocokkan lewat kode tamu atau nama.
drop function if exists kenari.get_wishes(text);  -- the returned columns changed; drop first so it can be re-created
drop function if exists kenari.get_wishes(text, text);
-- KEAMANAN: undangan dengan Pintu Tamu menyembunyikan ucapan (nama tamu, hadir/tidak) dari yang tidak punya kode tamu.
create function kenari.get_wishes(p_slug text, p_code text default null)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language sql stable security definer set search_path = kenari as $$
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
create or replace function kenari.like_wish(p_slug text, p_wish uuid)
returns int language plpgsql security definer set search_path = kenari as $$
declare v int;
begin
  update wishes w set likes = least(w.likes + 1, 100000)
    from events e where e.id = w.event_id and e.slug = p_slug and e.status = 'live' and w.id = p_wish and not w.hidden
    returning w.likes into v;
  if v is null then raise exception 'Ucapan tidak ditemukan'; end if;
  return v;
end $$;

-- Balasan pengantin: hanya pemilik acara (akun login). Teks kosong = hapus balasan.
create or replace function kenari.reply_wish(p_wish uuid, p_text text)
returns void language plpgsql security definer set search_path = kenari as $$
declare v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_text is not null and char_length(v_text) > 280 then raise exception 'Balasan maksimal 280 huruf'; end if;
  update wishes w set reply = v_text, reply_at = case when v_text is null then null else now() end
    from events e where e.id = w.event_id and w.id = p_wish and e.owner = kenari.uid_masuk();
  if not found then raise exception 'Ucapan tidak ditemukan atau bukan acara Anda'; end if;
end $$;

-- Konfirmasi kirim hadiah dari undangan (fitur undangan 7): dicatat, dibaca pemilik untuk rekap hadiah.
create table if not exists kenari.gift_confirms (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid references kenari.guests(id) on delete set null,
  name varchar(60) not null,
  via text not null check (via in ('transfer', 'qris', 'kado')),
  note varchar(120),
  created_at timestamptz not null default now()
);
create index if not exists gift_confirms_event on kenari.gift_confirms(event_id, created_at desc);
alter table kenari.gift_confirms enable row level security;
drop policy if exists owner_gift_confirms on kenari.gift_confirms;
create policy owner_gift_confirms on kenari.gift_confirms for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
revoke all on kenari.gift_confirms from anon;

create or replace function kenari.submit_gift(p_slug text, p_code text, p_name text, p_via text, p_note text, p_trap text default '')
returns void language plpgsql security definer set search_path = kenari as $$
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

revoke all on function kenari.get_event(text,text), kenari.submit_rsvp(text,text,text,text,int), kenari.submit_rsvp_v2(text,text,text,text,int,jsonb),
  kenari.submit_wish(text,text,text,text,boolean,text), kenari.get_wishes(text,text), kenari.like_wish(text,uuid),
  kenari.submit_gift(text,text,text,text,text,text), kenari.reply_wish(uuid,text) from public;
grant execute on function kenari.get_event(text,text), kenari.submit_rsvp(text,text,text,text,int), kenari.submit_rsvp_v2(text,text,text,text,int,jsonb),
  kenari.submit_wish(text,text,text,text,boolean,text), kenari.get_wishes(text,text), kenari.like_wish(text,uuid),
  kenari.submit_gift(text,text,text,text,text,text) to anon, authenticated;
revoke all on function kenari.reply_wish(uuid,text) from anon;  -- Supabase grants new functions to anon directly, not only via public
grant execute on function kenari.reply_wish(uuid,text) to authenticated;


-- ===================== Pintu Tamu: undangan khusus tamu yang diundang (produk/undangan-digital/supabase/pintu.sql)
-- Pintu Tamu: undangan yang hanya terbuka untuk tamu yang diundang. Aman diulang. Tanpa kolom baru di tabel inti.
-- Pengaturan ada di events.config.pintu = { aktif: true, kode: 'MAWAR25' (opsional), wa: '628…' (opsional) }.
--   * Tamu dengan link pribadi (?u=<kode tamu>) langsung masuk, seperti biasa.
--   * Tanpa kode tamu: undangan hanya menampilkan sampul (nama, tanggal, tema). Alamat, jadwal, rekening, galeri, cerita, dan nama
--     orang tua tidak dikirim. Kunci lain (paket, buku tamu, tema) tetap ada, jadi Buku Tamu, Telepon, dan Digicam tetap jalan.
--     Tamu bisa (a) mengetik kode bersama + namanya -> dibuatkan kode tamu sendiri (pintu_masuk), atau
--     (b) minta izin ke pengantin (pintu_minta) -> pengantin menyetujui/menolak di dasbor (pintu_setujui / pintu_tolak).
--   * Selama pintu aktif, RSVP / ucapan / konfirmasi hadiah tanpa kode tamu ditolak (trigger), jadi link yang nyasar tidak bisa
--     menambah tamu asing. config.pintu tidak pernah ikut terkirim ke tamu (kode bersama tetap rahasia).

-- Jadwal per kelompok tamu: item schedule/rundown yang punya "groups" hanya dikirim ke tamu dengan guests.grp yang cocok, jadi alamat
-- akad tidak ikut terkirim ke HP tamu resepsi. Aturannya sama dengan engine/jadwal.js, termasuk pindahnya tanggal utama.
create or replace function kenari.jadwal_untuk(c jsonb, p_grp text)
returns jsonb language sql immutable set search_path = kenari as $$
  with item as (
    select k.kunci, x.v, x.n,
      case when jsonb_typeof(x.v->'groups') = 'array' and jsonb_array_length(x.v->'groups') > 0
        then coalesce(btrim(p_grp), '') <> '' and exists (select 1 from jsonb_array_elements_text(x.v->'groups') g where lower(btrim(g)) = lower(btrim(p_grp)))
        else true end as boleh
    from (values ('schedule'), ('rundown')) k(kunci)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(c->k.kunci) = 'array' then c->k.kunci else '[]'::jsonb end) with ordinality x(v, n)
  ), j as (
    select min(v->>'start') filter (where boleh and v->>'start' <> '') as awal,
      coalesce(bool_or(boleh and v->>'start' = c->>'date'), false) as utama_terlihat,
      coalesce(bool_or(not boleh and v->>'start' = c->>'date'), false) as utama_tertutup,
      coalesce(bool_or(boleh and left(v->>'start', 10) = left(c->>'date', 10)), false) as hari_terlihat,
      coalesce(bool_or(not boleh), false) as ada_tertutup
    from item where kunci = 'schedule'
  )
  select c
    || case when jsonb_typeof(c->'schedule') = 'array' then jsonb_build_object('schedule', (select coalesce(jsonb_agg(v order by n), '[]'::jsonb) from item where kunci = 'schedule' and boleh)) else '{}'::jsonb end
    || case when jsonb_typeof(c->'rundown') = 'array' then jsonb_build_object('rundown', (select coalesce(jsonb_agg(v order by n), '[]'::jsonb) from item where kunci = 'rundown' and boleh)) else '{}'::jsonb end
    || case when j.awal is not null and j.ada_tertutup and not j.utama_terlihat and (j.utama_tertutup or not j.hari_terlihat) then jsonb_build_object('date', j.awal) else '{}'::jsonb end
  from j;
$$;
revoke all on function kenari.jadwal_untuk(jsonb, text) from public, anon, authenticated;

-- ---------- Link pribadi diteruskan ke HP lain: Pantau atau Kunci (25 Des 2026) ----------
-- Tanpa baris di undangan_atur = acara lama, tidak ada yang berubah. Pantau: siapa pun yang memegang link bisa membuka, jumlah HP dihitung.
-- Kunci: isi undangan hanya dikirim ke HP yang terdaftar; HP di atas batas minta izin ke pengantin. Diatur lewat catin.sql.
create table if not exists kenari.undangan_atur (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  mode text not null default 'pantau' check (mode in ('pantau', 'kunci'))
);
create table if not exists kenari.tamu_atur (
  guest_id uuid primary key references kenari.guests(id) on delete cascade,
  batas_hp smallint not null default 2 check (batas_hp between 1 and 10),
  link_baru boolean not null default false,          -- link diganti dan yang baru belum dikirim
  diingatkan timestamptz
);
create table if not exists kenari.tamu_hp (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references kenari.guests(id) on delete cascade,
  hp_hash text not null,                              -- sha256 kunci acak di HP tamu; kunci aslinya tidak disimpan
  status text not null check (status in ('masuk', 'menunggu', 'ditolak', 'dikeluarkan')),
  siapa varchar(60),
  pertama timestamptz not null default now(),
  unique (guest_id, hp_hash)
);
alter table kenari.undangan_atur enable row level security;
alter table kenari.tamu_atur enable row level security;
alter table kenari.tamu_hp enable row level security;
revoke all on kenari.undangan_atur, kenari.tamu_atur, kenari.tamu_hp from anon, authenticated;

create or replace function kenari.undangan__kunci(p_event uuid)
returns boolean language sql stable security definer set search_path = kenari as $$
  select exists (select 1 from undangan_atur where event_id = p_event and mode = 'kunci');
$$;
revoke all on function kenari.undangan__kunci(uuid) from public, anon, authenticated;

-- Kode bersama yang berlaku (tanpa spasi/tanda, huruf besar); null bila bukan kode buatan dasbor (minimal 10, ada huruf dan angka).
create or replace function kenari.pintu_kode(p text)
returns text language sql immutable set search_path = kenari as $$
  select case when length(k) >= 10 and k ~ '[0-9]' and k ~ '[A-Z]' then k end
  from (select regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g') as k) x;
$$;

-- Tamu (undangan): sampul saja kalau terkunci; isi lengkap tanpa config.pintu kalau kode tamu cocok atau pintu mati.
create or replace function kenari.get_event(p_slug text, p_code text default null)
returns jsonb language sql stable security definer set search_path = kenari as $$
  -- guestbook.kunci_suara/link_suara open every voice message (Telepon): only gb_book (moderation key) may return them
  select (case
    -- locked: every key other products need (names, date, theme, paket, buku tamu, ...) stays; the private parts go
    -- mode Kunci: a personal link gets the cover too; undangan_buka hands out the rest to registered phones
    when k.kunci or (coalesce(e.config->'pintu'->>'aktif', 'false') = 'true' and g.id is null) then
      (e.config - array['pintu', 'schedule', 'rundown', 'gift', 'gift_address', 'qris', 'gallery', 'videos', 'story', 'livestream', 'siaran',
                        'couple', 'parents', 'photos', 'dress_code', 'rules', 'turut', 'rsvp_tanya', 'quote', 'hero_stats', 'musik', 'music'])
      || jsonb_strip_nulls(jsonb_build_object(
        'photos', jsonb_strip_nulls(jsonb_build_object('cover', coalesce(e.config->'photos'->'cover', e.config->'photos'->'hero'))),
        'style', e.style, 'pintu_terkunci', true, 'hp_kunci', case when k.kunci and g.id is not null then true end, 'guest_name', case when k.kunci then g.name end,
        'pintu_bersama', kenari.pintu_kode(e.config->'pintu'->>'kode') is not null,
        'pintu_wa', nullif(regexp_replace(coalesce(e.config->'pintu'->>'wa', ''), '[^0-9]', '', 'g'), '')))
    else kenari.jadwal_untuk(e.config - 'pintu', g.grp) || jsonb_build_object(
           'style', e.style,
           'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))
  end) #- '{guestbook,kunci_suara}' #- '{guestbook,link_suara}'
  from events e left join guests g on g.event_id = e.id and g.code = lower(p_code)
  cross join lateral (select kenari.undangan__kunci(e.id) as kunci) k where e.slug = p_slug and e.status = 'live';
$$;

-- Tamu menekan "Buka undangan". p_hp = kunci acak yang disimpan HP itu. Jawaban: masuk | penuh | menunggu | ditolak | salah.
-- Di mode Kunci, isi lengkap hanya ikut bersama status "masuk".
create or replace function kenari.undangan_buka(p_slug text, p_code text, p_hp text, p_siapa text default null)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare e events; g guests; h tamu_hp; v_hash text; v_mode text; v_batas int; v_ada int; v_siapa text := btrim(regexp_replace(coalesce(p_siapa, ''), '\s+', ' ', 'g'));
begin
  select * into e from events where slug = p_slug and status = 'live';
  -- KEAMANAN: baris tamu dikunci, jadi dua HP yang menekan bersamaan tidak bisa sama-sama lolos dari batas.
  select * into g from guests where event_id = e.id and code = lower(p_code) for no key update;
  if g.id is null then return jsonb_build_object('status', 'salah'); end if;
  select mode into v_mode from undangan_atur where event_id = e.id;
  if v_mode is null then return jsonb_build_object('status', 'masuk'); end if;
  if coalesce(p_hp, '') !~ '^[A-Za-z0-9-]{20,64}$' then raise exception 'HP tidak dikenali. Muat ulang undangan.' using errcode = '22023'; end if;
  v_hash := encode(sha256(convert_to(p_hp, 'UTF8')), 'hex');
  select * into h from tamu_hp where guest_id = g.id and hp_hash = v_hash;
  select count(*) into v_ada from tamu_hp where guest_id = g.id and status = 'masuk';

  if v_mode = 'pantau' then
    if h.id is null and (select count(*) from tamu_hp where guest_id = g.id) < 60 then  -- KEAMANAN: satu link tidak bisa membanjiri tabel
      insert into tamu_hp(guest_id, hp_hash, status) values (g.id, v_hash, 'masuk');
    elsif h.status = 'menunggu' then update tamu_hp set status = 'masuk' where id = h.id;
    end if;
    return jsonb_build_object('status', 'masuk');
  end if;

  v_batas := coalesce((select batas_hp from tamu_atur where guest_id = g.id), 2);
  if h.status is distinct from 'masuk' then
    if h.status = 'ditolak' then return jsonb_build_object('status', 'ditolak'); end if;
    if h.status is distinct from 'dikeluarkan' and v_ada < v_batas then
      insert into tamu_hp(guest_id, hp_hash, status) values (g.id, v_hash, 'masuk') on conflict (guest_id, hp_hash) do update set status = 'masuk';
    elsif h.status = 'menunggu' then return jsonb_build_object('status', 'menunggu');
    elsif char_length(v_siapa) between 2 and 60 then
      if (select count(*) from tamu_hp where guest_id = g.id and status in ('menunggu', 'ditolak')) >= 10 then
        raise exception 'Terlalu banyak permintaan untuk undangan ini. Hubungi yang mengundang.' using errcode = 'P0001';
      end if;
      insert into tamu_hp(guest_id, hp_hash, status, siapa) values (g.id, v_hash, 'menunggu', v_siapa)
        on conflict (guest_id, hp_hash) do update set status = 'menunggu', siapa = excluded.siapa;
      return jsonb_build_object('status', 'menunggu');
    else return jsonb_build_object('status', 'penuh', 'dibuka', v_ada);
    end if;
  end if;
  return jsonb_build_object('status', 'masuk', 'isi', (kenari.jadwal_untuk(e.config - 'pintu', g.grp) || jsonb_build_object(
    'style', e.style, 'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))) #- '{guestbook,kunci_suara}' #- '{guestbook,link_suara}');
end $$;

-- RSVP, ucapan, dan konfirmasi hadiah dari undangan mode Kunci lewat sini, supaya HP-nya ikut diperiksa (pemicu hp_jaga).
create or replace function kenari.tamu_kirim(p_slug text, p_code text, p_hp text, p_apa text, p_isi jsonb)
returns void language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform set_config('kenari.hp', encode(sha256(convert_to(coalesce(p_hp, ''), 'UTF8')), 'hex'), true);
  if p_apa = 'rsvp' then
    perform kenari.submit_rsvp_v2(p_slug, p_code, p_isi->>'name', p_isi->>'attend', least(99, (substring(p_isi->>'count' from '^\d{1,4}'))::int), coalesce(p_isi->'answers', '{}'::jsonb));
  elsif p_apa = 'ucapan' then
    perform kenari.submit_wish(p_slug, p_code, p_isi->>'name', p_isi->>'text', coalesce(p_isi->>'anon', '') = 'true', p_isi->>'trap');
  elsif p_apa = 'hadiah' then
    perform kenari.submit_gift(p_slug, p_code, p_isi->>'name', p_isi->>'via', p_isi->>'note', p_isi->>'trap');
  else raise exception 'Isian tidak dikenali' using errcode = '22023';
  end if;
end $$;

-- Ucapan di mode Kunci hanya untuk HP yang terdaftar (nama tamu dan hadir/tidak ikut terbaca di sana). Menimpa get_wishes dari schema.sql.
create or replace function kenari.get_wishes(p_slug text, p_code text default null)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language sql stable security definer set search_path = kenari as $$
  select w.id, case when w.anon then null else w.name end, w.body, w.created_at,
         (select case when r.attend then 'yes' else 'no' end from rsvps r
           where r.event_id = w.event_id and ((w.guest_id is not null and r.guest_id = w.guest_id)
              or (w.guest_id is null and r.guest_id is null and lower(r.name) = lower(w.name))) limit 1),
         w.reply, w.reply_at, w.likes
  from wishes w join events e on e.id = w.event_id
  where e.slug = p_slug and e.status = 'live' and not w.hidden
    and (coalesce(e.config->'pintu'->>'aktif', 'false') <> 'true'
      or exists (select 1 from guests g where g.event_id = e.id and g.code = lower(p_code)))
    and (not kenari.undangan__kunci(e.id) or exists (select 1 from guests g join tamu_hp h on h.guest_id = g.id
      where g.event_id = e.id and g.code = lower(p_code) and h.status = 'masuk' and h.hp_hash = current_setting('kenari.hp', true)))
  order by w.created_at desc limit 200;
$$;
create or replace function kenari.tamu_ucapan(p_slug text, p_code text, p_hp text)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform set_config('kenari.hp', encode(sha256(convert_to(coalesce(p_hp, ''), 'UTF8')), 'hex'), true);
  return query select * from kenari.get_wishes(p_slug, p_code);
end $$;
revoke all on function kenari.tamu_ucapan(text,text,text) from public, anon, authenticated;
grant execute on function kenari.tamu_ucapan(text,text,text) to anon, authenticated;

create or replace function kenari.hp_jaga()
returns trigger language plpgsql security definer set search_path = kenari as $$
begin
  if kenari.undangan__kunci(new.event_id) and not coalesce(kenari.is_pemilik(), false) and not exists (
    select 1 from tamu_hp where guest_id = new.guest_id and status = 'masuk' and hp_hash = current_setting('kenari.hp', true)) then
    raise exception 'HP ini belum diizinkan membuka undangan. Buka lagi link kalian.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function kenari.hp_jaga(), kenari.undangan_buka(text,text,text,text), kenari.tamu_kirim(text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function kenari.undangan_buka(text,text,text,text), kenari.tamu_kirim(text,text,text,text,jsonb) to anon, authenticated;
drop trigger if exists hp_jaga on kenari.rsvps;
create trigger hp_jaga before insert or update on kenari.rsvps for each row execute function kenari.hp_jaga();
drop trigger if exists hp_jaga on kenari.wishes;
create trigger hp_jaga before insert on kenari.wishes for each row execute function kenari.hp_jaga();
drop trigger if exists hp_jaga on kenari.gift_confirms;
create trigger hp_jaga before insert on kenari.gift_confirms for each row execute function kenari.hp_jaga();

-- Percobaan kode bersama yang salah (untuk batas tebakan) dan permintaan izin dari tamu.
create table if not exists kenari.pintu_coba (
  event_id uuid not null references kenari.events(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists pintu_coba_event on kenari.pintu_coba(event_id, created_at desc);
alter table kenari.pintu_coba enable row level security;
revoke all on kenari.pintu_coba from anon, authenticated;

create table if not exists kenari.pintu_minta (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  name varchar(60) not null,
  phone varchar(15) not null check (phone ~ '^[0-9]{8,15}$'),
  note varchar(160),
  status text not null default 'baru' check (status in ('baru', 'disetujui', 'ditolak')),
  guest_id uuid references kenari.guests(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pintu_minta_event on kenari.pintu_minta(event_id, created_at desc);
alter table kenari.pintu_minta enable row level security;
drop policy if exists owner_pintu_minta on kenari.pintu_minta;
create policy owner_pintu_minta on kenari.pintu_minta for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
revoke all on kenari.pintu_minta from anon;

-- Nomor HP Indonesia ke bentuk 62…; null kalau tidak masuk akal.
create or replace function kenari.pintu_hp(p text)
returns text language sql immutable set search_path = kenari as $$
  select case when d ~ '^0[0-9]{7,13}$' then '62' || substr(d, 2) when d ~ '^[0-9]{8,15}$' then d end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;

-- Kode bersama + nama -> kode tamu pribadi (tamu yang sama dengan nama yang sama mendapat kode yang sama); kode salah -> null.
-- KEAMANAN: maks. 20 tebakan salah per acara per 10 menit, maks. 60 tamu baru lewat kode bersama per jam.
create or replace function kenari.pintu_masuk(p_slug text, p_kode text, p_nama text)
returns text language plpgsql security definer set search_path = kenari as $$
declare v_event uuid; v_cfg jsonb; v_nama text := btrim(coalesce(p_nama, '')); v_code text;
begin
  select id, config into v_event, v_cfg from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if coalesce(v_cfg->'pintu'->>'aktif', 'false') <> 'true' or kenari.pintu_kode(v_cfg->'pintu'->>'kode') is null then raise exception 'Undangan ini tidak memakai kode bersama'; end if;
  -- KEAMANAN: the right code is checked first, so a flood of wrong guesses cannot lock invited guests out;
  -- only wrong guesses count toward the cap (100 per 10 minutes per event).
  if kenari.pintu_kode(p_kode) is distinct from kenari.pintu_kode(v_cfg->'pintu'->>'kode') then
    if (select count(*) from pintu_coba where event_id = v_event and created_at > now() - interval '10 minutes') >= 100 then
      raise exception 'Terlalu banyak percobaan. Coba lagi 10 menit lagi, atau minta izin ke pengantin.';
    end if;
    insert into pintu_coba(event_id) values (v_event);
    return null;  -- wrong code: no exception, so the attempt above stays recorded for the guess limit
  end if;
  if char_length(v_nama) not between 2 and 60 then raise exception 'Tulis nama Anda (2–60 huruf)'; end if;
  -- KEAMANAN: never hand back another guest's personal code just because the name matches; every entry gets
  -- its own new code (a guest re-entering on a new phone, or sharing a name with someone on the list, is not stuck).
  if (select count(*) from guests where event_id = v_event and grp = 'Kode bersama') >= 2000 then raise exception 'Kuota tamu kode bersama penuh, minta izin ke pengantin'; end if;
  loop
    v_code := substr(md5(gen_random_uuid()::text), 1, 12);
    exit when not exists (select 1 from guests where event_id = v_event and code = v_code);
  end loop;
  insert into guests(event_id, code, name, grp) values (v_event, v_code, v_nama, 'Kode bersama');
  return v_code;
end $$;

-- Minta izin ke pengantin: honeypot terisi = diam-diam diabaikan.
-- KEAMANAN: satu nomor maks. 3 permintaan per hari per acara; maks. 60 permintaan per acara per jam.
create or replace function kenari.pintu_minta_izin(p_slug text, p_nama text, p_hp text, p_pesan text, p_trap text default '')
returns void language plpgsql security definer set search_path = kenari as $$
declare v_event uuid; v_nama text := btrim(coalesce(p_nama, '')); v_hp text := kenari.pintu_hp(p_hp);
begin
  if coalesce(p_trap, '') <> '' then return; end if;
  select id into v_event from events where slug = p_slug and status = 'live' and (coalesce(config->'pintu'->>'aktif', 'false') = 'true' or kenari.undangan__kunci(id));
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if char_length(v_nama) not between 2 and 60 then raise exception 'Tulis nama Anda (2–60 huruf)'; end if;
  if v_hp is null then raise exception 'Nomor WhatsApp tidak valid'; end if;
  if (select count(*) from pintu_minta where event_id = v_event and phone = v_hp and created_at > now() - interval '1 day') >= 3
     or (select count(*) from pintu_minta where event_id = v_event and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Permintaan sudah terkirim. Tunggu kabar dari pengantin.';
  end if;
  insert into pintu_minta(event_id, name, phone, note) values (v_event, v_nama, v_hp, nullif(left(btrim(coalesce(p_pesan, '')), 160), ''));
end $$;

-- Pengantin menyetujui: dibuatkan tamu dengan kode pribadi (dan nomornya), kode dikembalikan untuk dikirim lewat WhatsApp.
create or replace function kenari.pintu_setujui(p_id uuid)
returns text language plpgsql security definer set search_path = kenari as $$
declare r record; v_code text;
begin
  select m.*, e.owner into r from pintu_minta m join events e on e.id = m.event_id where m.id = p_id;
  if r.id is null or r.owner is null or r.owner is distinct from kenari.uid_masuk() then raise exception 'Permintaan tidak ditemukan atau bukan acara Anda'; end if;
  if r.guest_id is not null then select code into v_code from guests where id = r.guest_id; end if;
  if v_code is null then
    loop
      v_code := substr(md5(gen_random_uuid()::text), 1, 12);
      exit when not exists (select 1 from guests where event_id = r.event_id and code = v_code);
    end loop;
    insert into guests(event_id, code, name, grp, phone) values (r.event_id, v_code, r.name, 'Minta izin', r.phone) returning id into r.guest_id;
  end if;
  update pintu_minta set status = 'disetujui', guest_id = r.guest_id where id = p_id;
  return v_code;
end $$;

create or replace function kenari.pintu_tolak(p_id uuid)
returns void language plpgsql security definer set search_path = kenari as $$
begin
  update pintu_minta m set status = 'ditolak' from events e where e.id = m.event_id and m.id = p_id and e.owner = kenari.uid_masuk();
  if not found then raise exception 'Permintaan tidak ditemukan atau bukan acara Anda'; end if;
end $$;

-- Selama pintu aktif: RSVP, ucapan, dan konfirmasi hadiah hanya dari tamu yang punya kode (guest_id terisi).
create or replace function kenari.pintu_jaga()
returns trigger language plpgsql security definer set search_path = kenari as $$
begin
  if new.guest_id is null and exists (select 1 from events e where e.id = new.event_id and coalesce(e.config->'pintu'->>'aktif', 'false') = 'true') then
    raise exception 'Undangan ini hanya untuk tamu yang diundang';
  end if;
  return new;
end $$;
drop trigger if exists pintu_jaga on kenari.rsvps;
create trigger pintu_jaga before insert or update on kenari.rsvps for each row execute function kenari.pintu_jaga();
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function kenari.pintu_jaga() from public, anon, authenticated;
drop trigger if exists pintu_jaga on kenari.wishes;
create trigger pintu_jaga before insert on kenari.wishes for each row execute function kenari.pintu_jaga();
drop trigger if exists pintu_jaga on kenari.gift_confirms;
create trigger pintu_jaga before insert on kenari.gift_confirms for each row execute function kenari.pintu_jaga();

revoke all on function kenari.pintu_kode(text), kenari.pintu_masuk(text,text,text), kenari.pintu_minta_izin(text,text,text,text,text),
  kenari.pintu_setujui(uuid), kenari.pintu_tolak(uuid), kenari.pintu_hp(text), kenari.pintu_jaga() from public, anon;
grant execute on function kenari.get_event(text,text), kenari.pintu_masuk(text,text,text), kenari.pintu_minta_izin(text,text,text,text,text) to anon, authenticated;
grant execute on function kenari.pintu_setujui(uuid), kenari.pintu_tolak(uuid) to authenticated;


-- ===================== Perangkat acara bersama (event_devices) (produk/bersama/supabase/perangkat.sql)
-- Kode perangkat acara (BERSAMA untuk semua produk Dua Kenari: buku tamu, booth, telepon, digicam).
-- KONVENSI: tablet/telepon acara masuk dengan kode perangkat per acara, bukan akun pemilik.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql, SEBELUM file SQL produk yang memakainya.

create extension if not exists pgcrypto;

create table if not exists kenari.event_devices (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  label text not null default 'Perangkat acara' check (char_length(label) between 1 and 80),
  code_hash text not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table kenari.event_devices enable row level security;
revoke all on kenari.event_devices from anon;
drop policy if exists owner_event_devices on kenari.event_devices;
-- Pemilik boleh melihat & mencabut perangkat acaranya (kolom code_hash tidak berguna tanpa kode aslinya).
create policy owner_event_devices on kenari.event_devices for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- KEAMANAN: kode boleh dibatasi ke satu produk (kolom produk). Kode QR meja digicam dibagikan ke tamu, jadi kode itu
-- tidak boleh membuka buku tamu, telepon, booth, atau pemutar lagu. produk kosong = kode tablet/perangkat umum (seperti dulu).
alter table kenari.event_devices add column if not exists produk text
  check (produk is null or produk in ('buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player'));
-- 'buku-tamu-pos' = QR pos penerima tamu: hanya untuk mendaftarkan HP kru, yang baru bekerja setelah disetujui pemilik (guestbook.sql).
alter table kenari.event_devices drop constraint if exists event_devices_produk_check;
alter table kenari.event_devices add constraint event_devices_produk_check
  check (produk is null or produk in ('buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player', 'buku-tamu-pos'));

-- Pemilik: buat kode perangkat baru untuk satu acara. Kode hanya tampil sekali (yang disimpan hanya hash).
drop function if exists kenari.device_new(text, text);
create or replace function kenari.device_new(p_slug text, p_label text default 'Perangkat acara', p_produk text default null)
returns text language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 8));
  insert into event_devices(event_id, label, code_hash, produk) values (v_event, coalesce(nullif(btrim(p_label), ''), 'Perangkat acara'), crypt(v_code, gen_salt('bf')), p_produk);
  return v_code;
end $$;

-- Dipakai fungsi produk lain dan Edge Function r2-sign: id acara bila kode perangkat cocok & acara live.
-- p_produk = produk yang bertanya; kode yang dibatasi ke produk lain ditolak. Tanpa p_produk (r2-sign versi lama) semua kode diterima.
drop function if exists kenari.device_event(text, text);
create or replace function kenari.device_event(p_slug text, p_code text, p_produk text default null)
returns uuid language sql stable security definer set search_path = kenari, extensions as $$
  select e.id from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (p_produk is null or d.produk is null or d.produk = p_produk)
    and char_length(coalesce(p_code, '')) between 6 and 40 and d.code_hash = crypt(lower(p_code), d.code_hash)
  limit 1;
$$;

revoke all on function kenari.device_new(text,text,text), kenari.device_event(text,text,text) from public, anon, authenticated;
grant execute on function kenari.device_new(text,text,text) to authenticated;
grant execute on function kenari.device_event(text,text,text) to service_role;   -- untuk Edge Function r2-sign


-- ===================== Foto & musik undangan (Supabase Storage) (supabase/penyimpanan.sql)
-- Foto & musik undangan disimpan di Supabase Storage (bucket "undangan"), PUBLIK karena tamu harus bisa melihatnya.
-- Hanya pemilik acara yang bisa mengunggah, mengganti, atau menghapus file di folder <slug>/ miliknya. Aman diulang.
-- Foto tamu (booth, digicam, buku tamu) dan suara TETAP di Cloudflare R2 yang privat; bucket ini khusus isi undangan.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if; -- local test database without Supabase Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('undangan', 'undangan', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists undangan_pemilik_lihat on storage.objects';
  execute $p$create policy undangan_pemilik_lihat on storage.objects for select to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from kenari.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_tulis on storage.objects';
  execute $p$create policy undangan_pemilik_tulis on storage.objects for insert to authenticated
    with check (bucket_id = 'undangan' and exists (select 1 from kenari.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_ubah on storage.objects';
  execute $p$create policy undangan_pemilik_ubah on storage.objects for update to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from kenari.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))
    with check (bucket_id = 'undangan' and exists (select 1 from kenari.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_hapus on storage.objects';
  execute $p$create policy undangan_pemilik_hapus on storage.objects for delete to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from kenari.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
end $$;


-- ===================== iPadBooth (produk/ipadbooth-acara/supabase/booth.sql)
-- iPadBooth Acara · Atelier Dua Kenari
-- Urutan (produk/LAPORAN-EKOSISTEM.md): undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → file ini.
-- Aman dijalankan ulang.
-- Prinsip (KONVENSI.md):
--  * Perangkat booth masuk dengan KODE PERANGKAT bersama (kenari.event_devices, dibuat pemilik lewat device_new()).
--  * Offline dulu: perangkat membuat sendiri id foto + kode bagikan, jadi QR bisa langsung diberikan sebelum
--    foto terunggah. Halaman hasil menampilkan "sedang dikirim" sampai baris fotonya ada.
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah. File ada di R2 lewat Edge Function bersama r2-sign
--    (folder events/<slug>/ipadbooth-acara/...).

create extension if not exists pgcrypto with schema extensions;

-- Versi lama file ini punya tabel sendiri booth_devices; sekarang memakai event_devices bersama.
drop function if exists kenari.booth_new_device(text,text), kenari.booth_pair(text,text), kenari.booth_event(text),
  kenari.booth_photo_add(text,uuid,text,text,text,text,timestamptz), kenari.booth_gallery(text,timestamptz),
  kenari.booth_boleh_unggah(text,text), kenari.booth_boleh_lihat(text,text), kenari.booth__device(text);

create table if not exists kenari.booth_photos (
  id uuid primary key,                  -- dibuat perangkat (offline)
  event_id uuid not null references kenari.events(id) on delete cascade,
  device_id uuid references kenari.event_devices(id) on delete set null,
  r2_key text not null unique,
  kind text not null check (kind in ('foto','video')),
  layout text not null check (layout ~ '^[a-z0-9]{2,20}$'),
  share_hash text not null,             -- sha256 kode bagikan di QR tamu
  status text not null default 'tampil' check (status in ('tampil','disembunyikan','dihapus')),
  delete_requested_at timestamptz,      -- tamu minta hapus lewat halaman hasil
  taken_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists booth_photos_event_time on kenari.booth_photos(event_id, created_at desc);
drop table if exists kenari.booth_devices cascade;  -- cascade: lepas FK lama dari booth_photos

-- ---------- Row Level Security ----------
alter table kenari.booth_photos enable row level security;
revoke all on kenari.booth_photos from anon;
drop policy if exists owner_booth_photos on kenari.booth_photos;
create policy owner_booth_photos on kenari.booth_photos for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Bantuan internal ----------
create or replace function kenari.booth__sha(p text) returns text language sql immutable
set search_path = kenari, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

-- Perangkat aktif dari kode perangkat bersama (aturan sama dengan device_event, plus id perangkatnya).
create or replace function kenari.booth__device(p_slug text, p_code text)
returns table(device_id uuid, event_id uuid) language sql stable security definer set search_path = kenari, extensions as $$
  select d.id, e.id from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (d.produk is null or d.produk = 'ipadbooth-acara')
    and char_length(coalesce(p_code, '')) between 6 and 40 and d.code_hash = crypt(lower(p_code), d.code_hash)
  limit 1;
$$;

-- ---------- Perangkat booth ----------
-- Data acara untuk perangkat: tema dan pengaturan booth ikut events.config (sama dengan undangan).
create or replace function kenari.booth_event(p_slug text, p_code text)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object('slug', e.slug, 'style', e.style, 'config', e.config)
  from booth__device(p_slug, p_code) x join events e on e.id = x.event_id;
$$;

-- Catat foto setelah filenya masuk R2 (p_r2_key = key dari r2-sign). Idempoten: antrean offline boleh mengirim ulang.
create or replace function kenari.booth_photo_add(p_slug text, p_code text, p_id uuid, p_share text, p_r2_key text,
  p_kind text, p_layout text, p_taken_at timestamptz)
returns boolean language plpgsql security definer set search_path = kenari as $$
declare x record;
begin
  select * into x from booth__device(p_slug, p_code);
  if x.device_id is null then raise exception 'Kode perangkat salah'; end if;
  if char_length(coalesce(p_share, '')) not between 16 and 64 then raise exception 'Kode bagikan tidak valid'; end if;
  if p_r2_key !~ ('^events/' || p_slug || '/ipadbooth-acara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[A-Za-z0-9-]{8,64}\.(jpg|webm|mp4)$') then
    raise exception 'Lokasi file tidak valid'; end if;
  insert into booth_photos(id, event_id, device_id, r2_key, kind, layout, share_hash, taken_at)
  values (p_id, x.event_id, x.device_id, p_r2_key, p_kind, p_layout, booth__sha(p_share),
          least(coalesce(p_taken_at, now()), now()))
  on conflict (id) do nothing;
  return true;
end $$;

-- Slideshow TV / galeri perangkat: foto terbaru yang tidak disembunyikan.
create or replace function kenari.booth_gallery(p_slug text, p_code text, p_since timestamptz default null)
returns table(id uuid, r2_key text, kind text, layout text, created_at timestamptz)
language sql stable security definer set search_path = kenari as $$
  select p.id, p.r2_key, p.kind, p.layout, p.created_at
  from booth__device(p_slug, p_code) x join booth_photos p on p.event_id = x.event_id
  where p.status = 'tampil' and (p_since is null or p.created_at > p_since)
  order by p.created_at desc limit 200;
$$;

-- ---------- TV acara (EKOSISTEM v3: hardware dulu) ----------
-- Foto booth & keliling terbaru untuk slideshow TV, bentuk sama dengan get_slideshow Digicam supaya TV bisa
-- mencampur keduanya. Tanpa kode: TV publik di acara. TV memanggil ulang dengan p_since = nilai "now" sebelumnya;
-- "hidden" = id foto yang disembunyikan/dihapus, supaya TV membuangnya dari antrean. null bila acara tidak live
-- atau tidak membeli paket ipadbooth-acara. Isi file tetap butuh r2-sign (kode perangkat booth / kode QR acara Digicam).
create or replace function kenari.booth_slideshow(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = kenari as $$
  with ev as (select id from events where slug = p_slug and status = 'live' and config #> '{paket,ipadbooth-acara}' is not null)
  select case when not exists (select 1 from ev) then null else jsonb_build_object(
    'now', now(),
    'total', (select count(*) from booth_photos p join ev on ev.id = p.event_id where p.status = 'tampil' and p.kind = 'foto'),
    'items', coalesce((select jsonb_agg(x order by x.at) from (
       select p.id, p.r2_key, p.layout, p.created_at as at from booth_photos p join ev on ev.id = p.event_id
       where p.status = 'tampil' and p.kind = 'foto' and p.created_at > coalesce(p_since, '-infinity')
       order by p.created_at desc limit 200) x), '[]'),
    'hidden', coalesce((select jsonb_agg(h.id) from (
       select p.id from booth_photos p join ev on ev.id = p.event_id
       where p.status <> 'tampil' order by p.created_at desc limit 2000) h), '[]')
  ) end;
$$;

-- ---------- Tamu (halaman hasil dari QR) ----------
-- 'dikirim' = belum terunggah (atau kode salah; sengaja tidak dibedakan).
create or replace function kenari.booth_photo_get(p_id uuid, p_share text)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select coalesce(
    (select case when p.status = 'tampil'
              then jsonb_build_object('status', 'ada', 'slug', e.slug, 'r2_key', p.r2_key, 'kind', p.kind, 'layout', p.layout,
                                      'names', e.config->'names', 'theme', coalesce(e.config->'theme', '{}'::jsonb),
                                      'kredit', coalesce(e.config->'kredit', 'true'::jsonb) <> 'false'::jsonb)
              else jsonb_build_object('status', 'dihapus') end
     from booth_photos p join events e on e.id = p.event_id
     where p.id = p_id and p.share_hash = booth__sha(p_share)),
    jsonb_build_object('status', 'dikirim'));
$$;

-- Tamu minta fotonya dihapus: langsung disembunyikan; file dihapus dari R2 oleh pembersihan pemilik.
create or replace function kenari.booth_photo_delete(p_id uuid, p_share text)
returns boolean language plpgsql security definer set search_path = kenari as $$
begin
  update booth_photos set status = 'dihapus', delete_requested_at = now()
   where id = p_id and share_hash = booth__sha(p_share) and status <> 'dihapus';
  return found;
end $$;

-- ---------- Pemeriksa untuk r2-sign mode GET (dipanggil dengan service_role) ----------
-- true hanya bila SEMUA file di p_files adalah foto acara p_slug yang masih tampil, dan p_key adalah:
--  * kode bagikan foto itu (tamu dari QR), atau
--  * kode perangkat aktif acara itu (slideshow semua tablet, FITUR 107/111), atau
--  * kode QR acara Digicam (TV acara yang memutar foto booth bersama foto Digicam; fotonya memang tampil publik di TV).
create or replace function kenari.booth_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = kenari as $$
  with f as (select distinct x from unnest(p_files) x),
       perangkat as (select exists (select 1 from booth__device(p_slug, p_key)) or device_event(p_slug, p_key, 'qr-digicam') is not null as ok)
  select coalesce(array_length(p_files, 1), 0) between 1 and 200
     and not exists (select 1 from f where x not like 'events/' || p_slug || '/ipadbooth-acara/%' or x like '%..%')
     and (select count(distinct p.r2_key) from booth_photos p join events e on e.id = p.event_id, perangkat
          where e.slug = p_slug and p.status = 'tampil' and p.r2_key in (select x from f)
            and (perangkat.ok or p.share_hash = booth__sha(p_key))) = (select count(*) from f);
$$;

revoke all on function kenari.booth__sha(text), kenari.booth__device(text,text) from public, anon, authenticated;
revoke all on function kenari.booth_boleh_lihat(text,text,text[]) from public, anon, authenticated;
grant execute on function kenari.booth_boleh_lihat(text,text,text[]) to service_role;
revoke all on function kenari.booth_event(text,text),
  kenari.booth_photo_add(text,text,uuid,text,text,text,text,timestamptz), kenari.booth_gallery(text,text,timestamptz),
  kenari.booth_photo_get(uuid,text), kenari.booth_photo_delete(uuid,text), kenari.booth_slideshow(text,timestamptz) from public;
grant execute on function kenari.booth_event(text,text),
  kenari.booth_photo_add(text,text,uuid,text,text,text,text,timestamptz), kenari.booth_gallery(text,text,timestamptz),
  kenari.booth_photo_get(uuid,text), kenari.booth_photo_delete(uuid,text), kenari.booth_slideshow(text,timestamptz) to anon, authenticated;


-- ===================== iPadBooth: wawancara tamu (produk/ipadbooth-acara/supabase/wawancara.sql)
-- Wawancara Tamu · Atelier Dua Kenari (layanan 'wawancara-tamu', dibangun di atas iPadBooth Acara)
-- Urutan: undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → ipadbooth-acara/supabase/booth.sql → file ini.
-- Aman dijalankan ulang.
-- Kru merekam video jawaban tamu atas kartu pertanyaan. File di R2 lewat r2-sign (product 'ipadbooth-acara').
-- UU PDP: izin_pengantin wajib true untuk menyimpan; izin_promosi terpisah, bawaan false.
-- Tamu/anon tidak bisa membaca apa pun; pemilik membaca lewat RLS (events.owner).

create table if not exists kenari.booth_interviews (
  id uuid primary key,                  -- dibuat perangkat (offline)
  event_id uuid not null references kenari.events(id) on delete cascade,
  device_id uuid references kenari.event_devices(id) on delete set null,
  r2_key text not null unique,
  pertanyaan text not null check (char_length(pertanyaan) between 1 and 300),
  nama_tamu text check (char_length(nama_tamu) <= 80),
  hubungan text check (hubungan in ('keluarga','teman','kantor','lainnya')),
  durasi numeric(5,1) check (durasi between 0 and 120),   -- detik
  izin_pengantin boolean not null check (izin_pengantin),  -- tanpa izin ini tidak boleh direkam
  izin_promosi boolean not null default false,             -- boleh dipakai Atelier Dua Kenari di IG/TikTok
  status text not null default 'tampil' check (status in ('tampil','disembunyikan')),
  delete_requested_at timestamptz,      -- tamu minta dihapus (dicatat pemilik); file dibersihkan skrip serah terima
  taken_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists booth_interviews_event_time on kenari.booth_interviews(event_id, created_at desc);

alter table kenari.booth_interviews enable row level security;
revoke all on kenari.booth_interviews from anon;
drop policy if exists owner_booth_interviews on kenari.booth_interviews;
create policy owner_booth_interviews on kenari.booth_interviews for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- Catat klip setelah filenya masuk R2. Hanya untuk acara yang paketnya berisi 'wawancara-tamu'. Idempoten per id.
create or replace function kenari.wawancara_add(p_slug text, p_code text, p_id uuid, p_r2_key text, p_pertanyaan text,
  p_nama text, p_hubungan text, p_durasi numeric, p_izin_pengantin boolean, p_izin_promosi boolean, p_taken_at timestamptz)
returns boolean language plpgsql security definer set search_path = kenari as $$
declare x record;
begin
  select * into x from booth__device(p_slug, p_code);
  if x.device_id is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events e where e.id = x.event_id and e.config->'paket' ? 'wawancara-tamu') then
    raise exception 'Wawancara Tamu tidak termasuk paket acara ini'; end if;
  if p_izin_pengantin is not true then raise exception 'Izin tamu belum diberikan'; end if;
  if p_r2_key !~ ('^events/' || p_slug || '/ipadbooth-acara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[A-Za-z0-9-]{8,64}\.(webm|mp4)$') then
    raise exception 'Lokasi file tidak valid'; end if;
  insert into booth_interviews(id, event_id, device_id, r2_key, pertanyaan, nama_tamu, hubungan, durasi,
                               izin_pengantin, izin_promosi, taken_at)
  values (p_id, x.event_id, x.device_id, p_r2_key, left(p_pertanyaan, 300), nullif(left(trim(p_nama), 80), ''),
          nullif(p_hubungan, ''), least(greatest(coalesce(p_durasi, 0), 0), 120), true, coalesce(p_izin_promosi, false),
          least(coalesce(p_taken_at, now()), now()))
  on conflict (id) do nothing;
  return true;
end $$;

-- Statistik untuk layar kru: jumlah klip acara ini (semua perangkat) dan yang boleh untuk promosi.
create or replace function kenari.wawancara_jumlah(p_slug text, p_code text)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object('klip', count(i.id), 'promosi', count(i.id) filter (where i.izin_promosi))
  from booth__device(p_slug, p_code) x left join booth_interviews i on i.event_id = x.event_id and i.status = 'tampil'
  having count(x.device_id) > 0;
$$;

revoke all on function kenari.wawancara_add(text,text,uuid,text,text,text,text,numeric,boolean,boolean,timestamptz),
  kenari.wawancara_jumlah(text,text) from public;
grant execute on function kenari.wawancara_add(text,text,uuid,text,text,text,text,numeric,boolean,boolean,timestamptz),
  kenari.wawancara_jumlah(text,text) to anon, authenticated;


-- ===================== Buku Tamu Digital (produk/buku-tamu-digital/supabase/guestbook.sql)
-- Buku Tamu Digital Atelier Dua Kenari: tabel tambahan, Row Level Security, dan fungsi RPC.
-- Urutan: produk/undangan-digital/supabase/schema.sql -> produk/bersama/supabase/perangkat.sql -> file ini.
-- Tidak mengubah kolom tabel inti. Ucapan tetap di tabel `wishes` milik Undangan Digital.
-- Pengaturan per acara ada di events.config.guestbook = { "mode": "kenari"|"lampion"|"pohon", "approval": false }.
-- Paket yang dibeli: events.config.paket['buku-tamu-digital'] = { "pilihan": "tv"|"polaroid"|"meja-tamu", "tambahan": ["kapsul","cetak-buku","checkin"] }.
-- Tanpa paket itu, layanan tidak aktif untuk acara tersebut (KONVENSI: Paket). Fungsi di bawah memeriksanya di server.

create extension if not exists pgcrypto;

-- Ucapan yang sudah disetujui (dipakai hanya bila config.guestbook.approval = true).
create table if not exists kenari.guestbook_moderation (
  wish_id uuid primary key references kenari.wishes(id) on delete cascade,
  event_id uuid not null references kenari.events(id) on delete cascade,
  approved_at timestamptz not null default now()
);

-- Kode moderasi untuk pengantin/kru (disimpan sebagai hash, bukan teks asli).
create table if not exists kenari.guestbook_keys (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);

-- Polaroid + tanda tangan (tahap 4). File di R2: events/<slug>/buku-tamu-digital/<yyyy-mm-dd>/<id>.jpg
create table if not exists kenari.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest text not null check (char_length(guest) between 1 and 60),
  r2_key text not null check (r2_key ~ '^events/[a-z0-9-]+/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

-- Kapsul waktu (tahap 4): pesan dikirim ke pengantin pada tanggal tertentu.
create table if not exists kenari.time_capsule (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest text check (char_length(guest) between 1 and 60),
  pesan text not null check (char_length(pesan) between 2 and 1000),
  kirim_pada date not null,
  terkirim boolean not null default false,
  created_at timestamptz not null default now()
);

-- Check-in tamu di pintu masuk (tahap 4): satu baris per tamu undangan; avatar pixel-nya disambut di TV.
create table if not exists kenari.guestbook_checkins (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid not null references kenari.guests(id) on delete cascade,
  at timestamptz not null default now(),
  unique (event_id, guest_id)
);

-- ---------- Row Level Security: tamu (anon) tidak menyentuh tabel; pemilik hanya acaranya sendiri ----------
alter table kenari.guestbook_moderation enable row level security;
alter table kenari.guestbook_keys       enable row level security;
alter table kenari.guestbook_entries    enable row level security;
alter table kenari.time_capsule         enable row level security;
alter table kenari.guestbook_checkins   enable row level security;
revoke all on kenari.guestbook_moderation, kenari.guestbook_keys, kenari.guestbook_entries, kenari.time_capsule, kenari.guestbook_checkins from anon;
drop policy if exists owner_gb_checkins on kenari.guestbook_checkins;
create policy owner_gb_checkins on kenari.guestbook_checkins for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_gb_moderation on kenari.guestbook_moderation;
create policy owner_gb_moderation on kenari.guestbook_moderation for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_entries on kenari.guestbook_entries;
create policy owner_gb_entries on kenari.guestbook_entries for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_time_capsule on kenari.time_capsule;
create policy owner_time_capsule on kenari.time_capsule for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
-- guestbook_keys: tidak ada policy = tidak ada yang bisa membaca hash lewat API. Kode dibuat lewat guestbook_new_key().

-- ---------- Pemilik: buat kode moderasi (kode lama otomatis tidak berlaku) ----------
create or replace function kenari.guestbook_new_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 10));
  insert into guestbook_keys(event_id, code_hash) values (v_event, crypt(v_code, gen_salt('bf')))
  on conflict (event_id) do update set code_hash = excluded.code_hash, created_at = now();
  return v_code;
end $$;

-- Acara dari slug + kode moderasi. Kode salah = null.
create or replace function kenari.gb_event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = kenari, extensions as $$
  select e.id from events e join guestbook_keys k on k.event_id = e.id
  where e.slug = p_slug and e.status in ('live','archived')
    and char_length(coalesce(p_key, '')) between 6 and 40 and k.code_hash = crypt(lower(p_key), k.code_hash);
$$;

-- TV (gb_tv_feed): lihat bagian versi akhir di bawah.

-- ---------- Moderasi (pengantin/kru dengan kode) ----------
create or replace function kenari.gb_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return jsonb_build_object(
    'approval', (select coalesce((config #>> '{guestbook,approval}')::boolean, false) from events where id = v_event),
    'items', coalesce((select jsonb_agg(x order by x.at desc) from (
      select w.id, w.name, w.anon, w.body as text, w.created_at as at, w.hidden, (m.wish_id is not null) as approved
      from wishes w left join guestbook_moderation m on m.wish_id = w.id
      where w.event_id = v_event order by w.created_at desc limit 3000) x), '[]'),
    'entries', coalesce((select jsonb_agg(x order by x.at desc) from (
      select id, guest as name, r2_key, hidden, created_at as at from guestbook_entries where event_id = v_event) x), '[]'),
    'capsules', (select count(*) from time_capsule where event_id = v_event),
    'checkins', (select count(*) from guestbook_checkins where event_id = v_event));
end $$;

create or replace function kenari.gb_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if not exists (select 1 from wishes where id = p_id and event_id = v_event) then raise exception 'Ucapan tidak ditemukan'; end if;
  case p_action
    when 'hide' then update wishes set hidden = true where id = p_id;
    when 'show' then update wishes set hidden = false where id = p_id;
    when 'approve' then insert into guestbook_moderation(wish_id, event_id) values (p_id, v_event) on conflict do nothing;
    when 'unapprove' then delete from guestbook_moderation where wish_id = p_id;
    else raise exception 'Aksi tidak dikenal';
  end case;
end $$;

-- Hanya kunci config.guestbook.approval yang bisa diubah dengan kode moderasi.
create or replace function kenari.gb_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
end $$;

-- ---------- Buku tamu (flipbook/PDF/poster): semua ucapan yang tidak disembunyikan, urut waktu ----------
create or replace function kenari.gb_book(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return (select e.config || jsonb_build_object('style', e.style)
    || jsonb_build_object('wishes', coalesce((select jsonb_agg(x order by x.at) from (
         select case when w.anon then null else w.name end as name, w.body as text, w.created_at as at
         from wishes w where w.event_id = v_event and not w.hidden) x), '[]'))
    || jsonb_build_object('entries', coalesce((select jsonb_agg(x order by x.at) from (
         select g.id, g.guest as name, g.r2_key, g.created_at as at from guestbook_entries g where g.event_id = v_event and not g.hidden) x), '[]'))
    from events e where e.id = v_event);
  -- shortcut: pesan suara (audio_messages) belum ada karena produk Telepon Pesan Suara belum dibuat; tambahkan di sini saat tabelnya ada.
end $$;

revoke all on function kenari.guestbook_new_key(text), kenari.gb_event_by_key(text,text),
  kenari.gb_mod_list(text,text), kenari.gb_mod_set(text,text,uuid,text), kenari.gb_mod_approval(text,text,boolean), kenari.gb_book(text,text) from public, anon, authenticated;
-- Supabase memberi anon hak execute secara default, jadi dicabut eksplisit di atas lalu diberi lagi seperlunya.
grant execute on function kenari.gb_mod_list(text,text), kenari.gb_mod_set(text,text,uuid,text),
  kenari.gb_mod_approval(text,text,boolean), kenari.gb_book(text,text) to anon, authenticated;
grant execute on function kenari.guestbook_new_key(text) to authenticated;

-- =====================================================================================
-- Tahap 4: polaroid + tanda tangan, kapsul waktu, check-in. Perlu produk/bersama/supabase/perangkat.sql.
-- =====================================================================================

-- Tablet polaroid: simpan catatan foto yang sudah diunggah ke R2 lewat Edge Function r2-sign.
create or replace function kenari.gb_entry_add(p_slug text, p_device text, p_guest text, p_r2_key text)
returns uuid language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital'); v_id uuid;
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #>> '{paket,buku-tamu-digital,pilihan}' = 'polaroid') then raise exception 'Tidak termasuk paket'; end if;
  if p_r2_key !~ ('^events/' || p_slug || '/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$') then raise exception 'File tidak valid'; end if;
  if char_length(btrim(coalesce(p_guest, ''))) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  insert into guestbook_entries(event_id, guest, r2_key) values (v_event, btrim(p_guest), p_r2_key)
  returning id into v_id;
  return v_id;
end $$;

create or replace function kenari.gb_mod_set_entry(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_action not in ('hide', 'show') then raise exception 'Aksi tidak dikenal'; end if;
  update guestbook_entries set hidden = (p_action = 'hide') where id = p_id and event_id = v_event;
  if not found then raise exception 'Foto tidak ditemukan'; end if;
end $$;

-- Kapsul waktu: tamu menulis pesan yang baru bisa dibuka pengantin di ulang tahun pernikahan pertama.
-- Pengiriman lewat WhatsApp oleh tim (manual): lihat gb_capsules_due().
create or replace function kenari.gb_capsule_submit(p_slug text, p_name text, p_text text, p_trap text)
returns date language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid; v_date date; v_name text := btrim(coalesce(p_name, '')); v_recent int;
begin
  if coalesce(p_trap, '') <> '' then return null; end if;
  select id, (coalesce((config->>'date')::timestamptz::date, current_date) + interval '1 year')::date
    into v_event, v_date from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  if not exists (select 1 from events where id = v_event and config #> '{paket,buku-tamu-digital,tambahan}' ? 'kapsul') then raise exception 'Tidak termasuk paket'; end if;
  if char_length(v_name) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  if char_length(btrim(coalesce(p_text, ''))) not between 2 and 1000 then raise exception 'Pesan terlalu pendek atau panjang'; end if;
  select count(*) into v_recent from time_capsule
   where event_id = v_event and lower(guest) = lower(v_name) and created_at > now() - interval '10 minutes';
  if v_recent >= 3 then raise exception 'Terlalu banyak pesan, coba lagi nanti'; end if;
  -- KEAMANAN: batas per ACARA (ganti nama tidak bisa melewati batas per nama).
  if (select count(*) from time_capsule where event_id = v_event and created_at > now() - interval '1 minute') >= 30 then raise exception 'Terlalu banyak pesan, coba lagi nanti'; end if;
  -- KEAMANAN: batas total per acara, supaya skrip yang sabar tidak memenuhi database.
  if (select count(*) from time_capsule where event_id = v_event) >= 3000 then raise exception 'Kapsul waktu sudah penuh'; end if;
  insert into time_capsule(event_id, guest, pesan, kirim_pada) values (v_event, v_name, btrim(p_text), v_date);
  return v_date;
end $$;

-- Pengantin membuka kapsul dengan kode moderasi. Isi pesan baru dikirim pada/sesudah tanggalnya (dijaga server).
create or replace function kenari.gb_capsule_open(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_date date;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  select min(kirim_pada) into v_date from time_capsule where event_id = v_event;
  return jsonb_build_object(
    'open_on', v_date, 'count', (select count(*) from time_capsule where event_id = v_event),
    'items', case when v_date is not null and current_date >= v_date then coalesce((select jsonb_agg(x order by x.at) from (
      select guest as name, pesan as text, created_at as at from time_capsule where event_id = v_event) x), '[]') else '[]' end);
end $$;

-- Tim Dua Kenari (login pemilik): acara yang kapsulnya jatuh tempo dalam p_days hari dan belum dikirim.
create or replace function kenari.gb_capsules_due(p_days int default 14)
returns table(slug text, names jsonb, kirim_pada date, jumlah bigint) language sql stable security definer set search_path = kenari as $$
  select e.slug, e.config->'names', min(t.kirim_pada), count(*)
  from time_capsule t join events e on e.id = t.event_id
  where e.owner = kenari.uid_masuk() and not t.terkirim and t.kirim_pada <= current_date + greatest(0, least(p_days, 366))
  group by e.slug, e.config->'names' order by 3;
$$;
create or replace function kenari.gb_capsule_mark_sent(p_slug text)
returns int language plpgsql volatile security definer set search_path = kenari as $$
declare n int;
begin
  update time_capsule t set terkirim = true from events e
   where e.id = t.event_id and e.slug = p_slug and e.owner = kenari.uid_masuk() and not t.terkirim;
  get diagnostics n = row_count; return n;
end $$;

-- Check-in: tablet kru memindai QR/kode undangan tamu. Avatar pixel tamu lalu muncul di TV.
create or replace function kenari.gb_checkin(p_slug text, p_device text, p_code text)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital'); v_guest uuid; v_name text; v_new boolean;
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #> '{paket,buku-tamu-digital,tambahan}' ? 'checkin') then raise exception 'Tidak termasuk paket'; end if;
  select id, name into v_guest, v_name from guests where event_id = v_event and code = lower(btrim(coalesce(p_code, '')));
  if v_guest is null then raise exception 'Kode tamu tidak ditemukan'; end if;
  insert into guestbook_checkins(event_id, guest_id) values (v_event, v_guest) on conflict do nothing;
  v_new := found;
  return jsonb_build_object('name', v_name, 'first', v_new);
end $$;

revoke all on function kenari.gb_entry_add(text,text,text,text), kenari.gb_mod_set_entry(text,text,uuid,text),
  kenari.gb_capsule_submit(text,text,text,text), kenari.gb_capsule_open(text,text), kenari.gb_capsules_due(int),
  kenari.gb_capsule_mark_sent(text), kenari.gb_checkin(text,text,text) from public, anon, authenticated;
grant execute on function kenari.gb_entry_add(text,text,text,text), kenari.gb_mod_set_entry(text,text,uuid,text),
  kenari.gb_capsule_submit(text,text,text,text), kenari.gb_capsule_open(text,text), kenari.gb_checkin(text,text,text) to anon, authenticated;
grant execute on function kenari.gb_capsules_due(int), kenari.gb_capsule_mark_sent(text) to authenticated;
grant execute on function kenari.gb_event_by_key(text,text) to service_role;   -- untuk Edge Function r2-sign (mode GET)

-- Check-in tanpa QR: penerima tamu mengetik sebagian nama tamu undangan (maks 10 hasil).
create or replace function kenari.gb_guest_search(p_slug text, p_device text, p_q text)
returns table(code text, name text, checked_in boolean) language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital');
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #> '{paket,buku-tamu-digital,tambahan}' ? 'checkin') then raise exception 'Tidak termasuk paket'; end if;
  if char_length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  return query select g.code, g.name, exists (select 1 from guestbook_checkins c where c.guest_id = g.id)
    from guests g where g.event_id = v_event and g.name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
    order by g.name limit 10;
end $$;
revoke all on function kenari.gb_guest_search(text,text,text) from public, anon, authenticated;
grant execute on function kenari.gb_guest_search(text,text,text) to anon, authenticated;

-- =====================================================================================
-- FITUR-200 (Buku Tamu): sorotan pengantin, filter kata kasar, log moderasi, permintaan hapus data, pesan suara di buku.
-- gb_tv_feed, gb_mod_list, gb_mod_set, gb_mod_set_entry, gb_mod_approval, gb_book di bawah MENGGANTIKAN versi di atas.
-- =====================================================================================

-- 173. Ucapan pilihan pengantin (disorot di TV).
create table if not exists kenari.guestbook_highlights (
  wish_id uuid primary key references kenari.wishes(id) on delete cascade,
  event_id uuid not null references kenari.events(id) on delete cascade,
  at timestamptz not null default now()
);
-- 20. Log aktivitas moderasi (siapa = "kode moderasi" atau "pemilik").
create table if not exists kenari.guestbook_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  actor text not null default 'kode moderasi',
  action text not null,
  target text,
  at timestamptz not null default now()
);
-- 8. Tamu minta datanya dihapus (ucapan, polaroid, kapsul). Tim/pengantin menindaklanjuti dari halaman moderasi.
create table if not exists kenari.guestbook_delete_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  what text not null check (what in ('ucapan', 'polaroid', 'kapsul', 'semua')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table kenari.guestbook_highlights enable row level security;
alter table kenari.guestbook_log enable row level security;
alter table kenari.guestbook_delete_requests enable row level security;
revoke all on kenari.guestbook_highlights, kenari.guestbook_log, kenari.guestbook_delete_requests from anon;
drop policy if exists owner_gb_highlights on kenari.guestbook_highlights;
create policy owner_gb_highlights on kenari.guestbook_highlights for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_log on kenari.guestbook_log;
create policy owner_gb_log on kenari.guestbook_log for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_delreq on kenari.guestbook_delete_requests;
create policy owner_gb_delreq on kenari.guestbook_delete_requests for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- 165. Filter kata kasar: ucapan yang cocok tidak tampil di TV sampai disetujui/disorot pengantin.
-- shortcut: daftar kata sederhana (Indonesia + daerah umum); tambah kata di sini bila ada yang lolos.
create or replace function kenari.gb_kasar(p text) returns boolean language sql immutable set search_path = kenari as $$
  select lower(coalesce(p, '')) ~ '(^|[^a-z])(anjing|anjir|anjay|bangsat|bajingan|brengsek|kontol|memek|ngentot|entot|jancok|jancuk|cuk|asu|goblok|goblog|tolol|bego|idiot|babi|tai|taik|kampret|keparat|setan|sialan|pelacur|lonte|perek|fuck|shit|bitch)([^a-z]|$)';
$$;

create or replace function kenari.gb__log(p_event uuid, p_action text, p_target text) returns void
language sql volatile security definer set search_path = kenari as $$
  insert into guestbook_log(event_id, action, target) values (p_event, p_action, left(p_target, 200));
$$;

-- TV: + sorotan (star), kata kasar ditahan, jumlah tamu hadir (check-in).
-- KEAMANAN: undangan yang dikunci (pintu aktif atau mode Kunci) hanya mengirim ucapan & nama ke layar yang membawa kode perangkat acara ini.
drop function if exists kenari.gb_tv_feed(text, timestamptz);
create or replace function kenari.gb_tv_feed(p_slug text, p_since timestamptz default null, p_device text default null)
returns jsonb language sql stable security definer set search_path = kenari as $$
  with acara as (
    select id, (coalesce(config->'pintu'->>'aktif', 'false') = 'true' or undangan__kunci(id)) as kunci, coalesce((config #>> '{guestbook,approval}')::boolean, false) as approval
    from events where slug = p_slug and status = 'live' and config->'paket' ? 'buku-tamu-digital'
  ), ev as (
    select id, approval from acara where case when kunci then id = device_event(p_slug, p_device, 'buku-tamu-digital') else true end
  ), vis as (
    select w.id, case when w.anon then null else w.name end as name, w.body as text,
           (h.wish_id is not null) as star,
           greatest(w.created_at, coalesce(m.approved_at, w.created_at), coalesce(h.at, w.created_at)) as at
    from wishes w join ev on ev.id = w.event_id
    left join guestbook_moderation m on m.wish_id = w.id
    left join guestbook_highlights h on h.wish_id = w.id
    where not w.hidden
      and (h.wish_id is not null or m.wish_id is not null or (not ev.approval and not gb_kasar(w.name || ' ' || w.body)))
  )
  select case when not exists (select 1 from acara) then null else jsonb_build_object(
    'now', now(), 'kunci', not exists (select 1 from ev),
    'items', coalesce((select jsonb_agg(v order by v.at) from (select * from vis where at > coalesce(p_since, '-infinity') order by at limit 300) v), '[]'),
    'hidden', coalesce((select jsonb_agg(w.id) from (select w.id from wishes w join ev on ev.id = w.event_id where w.hidden limit 2000) w), '[]'),
    'arrivals', coalesce((select jsonb_agg(a order by a.at) from (
      select c.id, g.name, c.at from guestbook_checkins c join ev on ev.id = c.event_id join guests g on g.id = c.guest_id
      where c.at > greatest(coalesce(p_since, now() - interval '2 minutes'), now() - interval '10 minutes') order by c.at limit 50) a), '[]'),
    'hadir', (select count(*) from guestbook_checkins c join ev on ev.id = c.event_id)
  ) end;
$$;
revoke all on function kenari.gb_tv_feed(text,timestamptz,text) from public, anon, authenticated;
grant execute on function kenari.gb_tv_feed(text,timestamptz,text) to anon, authenticated;

create or replace function kenari.gb_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return jsonb_build_object(
    'approval', (select coalesce((config #>> '{guestbook,approval}')::boolean, false) from events where id = v_event),
    'items', coalesce((select jsonb_agg(x order by x.at desc) from (
      select w.id, w.name, w.anon, w.body as text, w.created_at as at, w.hidden, (m.wish_id is not null) as approved,
             (h.wish_id is not null) as star, gb_kasar(w.name || ' ' || w.body) as kasar
      from wishes w left join guestbook_moderation m on m.wish_id = w.id left join guestbook_highlights h on h.wish_id = w.id
      where w.event_id = v_event order by w.created_at desc limit 3000) x), '[]'),
    'entries', gb__entries(v_event, true),
    'capsules', (select count(*) from time_capsule where event_id = v_event),
    'checkins', (select count(*) from guestbook_checkins where event_id = v_event),
    'requests', coalesce((select jsonb_agg(x order by x.created_at) from (
      select id, name, what, note, created_at from guestbook_delete_requests where event_id = v_event and done_at is null) x), '[]'),
    'log', coalesce((select jsonb_agg(x order by x.at desc) from (
      select actor, action, target, at from guestbook_log where event_id = v_event order by at desc limit 50) x), '[]'));
end $$;

create or replace function kenari.gb_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_who text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  select coalesce(name, '?') || ': ' || left(body, 60) into v_who from wishes where id = p_id and event_id = v_event;
  if v_who is null then raise exception 'Ucapan tidak ditemukan'; end if;
  case p_action
    when 'hide' then update wishes set hidden = true where id = p_id;
    when 'show' then update wishes set hidden = false where id = p_id;
    when 'approve' then insert into guestbook_moderation(wish_id, event_id) values (p_id, v_event) on conflict do nothing;
    when 'unapprove' then delete from guestbook_moderation where wish_id = p_id;
    when 'star' then insert into guestbook_highlights(wish_id, event_id) values (p_id, v_event) on conflict do nothing;
    when 'unstar' then delete from guestbook_highlights where wish_id = p_id;
    else raise exception 'Aksi tidak dikenal';
  end case;
  perform gb__log(v_event, p_action, v_who);
end $$;

create or replace function kenari.gb_mod_set_entry(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_who text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_action not in ('hide', 'show') then raise exception 'Aksi tidak dikenal'; end if;
  update guestbook_entries set hidden = (p_action = 'hide') where id = p_id and event_id = v_event returning 'polaroid ' || guest into v_who;
  if v_who is null then raise exception 'Foto tidak ditemukan'; end if;
  perform gb__log(v_event, p_action, v_who);
end $$;

create or replace function kenari.gb_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
  perform gb__log(v_event, case when p_on then 'approval-on' else 'approval-off' end, null);
end $$;

-- 8. Permintaan hapus dari tamu (tanpa akun). Jebakan anti-spam + maks 3 per 10 menit per nama.
create or replace function kenari.gb_delete_request(p_slug text, p_name text, p_what text, p_note text, p_trap text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if coalesce(p_trap, '') <> '' then return; end if;
  select id into v_event from events where slug = p_slug and status in ('live', 'archived');
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  if char_length(v_name) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  if (select count(*) from guestbook_delete_requests where event_id = v_event and lower(name) = lower(v_name) and created_at > now() - interval '10 minutes') >= 3
    then raise exception 'Terlalu banyak permintaan, coba lagi nanti'; end if;
  -- KEAMANAN: batas per ACARA (ganti nama tidak bisa melewati batas per nama).
  if (select count(*) from guestbook_delete_requests where event_id = v_event and created_at > now() - interval '10 minutes') >= 20 then raise exception 'Terlalu banyak permintaan, coba lagi nanti'; end if;
  insert into guestbook_delete_requests(event_id, name, what, note) values (v_event, v_name, p_what, nullif(left(btrim(coalesce(p_note, '')), 300), ''));
end $$;
create or replace function kenari.gb_mod_request_done(p_slug text, p_key text, p_id uuid)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_who text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update guestbook_delete_requests set done_at = now() where id = p_id and event_id = v_event and done_at is null returning name || ' (' || what || ')' into v_who;
  if v_who is null then raise exception 'Permintaan tidak ditemukan'; end if;
  perform gb__log(v_event, 'hapus-selesai', v_who);
end $$;

-- 170. Pesan suara di buku tamu: dibaca dari tabel Telepon Pesan Suara bila tabelnya sudah ada (tidak wajib).
create or replace function kenari.gb_book(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_voices jsonb := '[]';
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if to_regclass('kenari.audio_messages') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('name', guest_name, 'duration', duration) order by recorded_at), '[]')
               from audio_messages where event_id = $1 and status = 'ready'$q$ into v_voices using v_event;
  end if;
  return (select e.config || jsonb_build_object('style', e.style)
    || jsonb_build_object('wishes', coalesce((select jsonb_agg(x order by x.at) from (
         select case when w.anon then null else w.name end as name, w.body as text, w.created_at as at,
                exists (select 1 from guestbook_highlights h where h.wish_id = w.id) as star
         from wishes w where w.event_id = v_event and not w.hidden) x), '[]'))
    || jsonb_build_object('entries', gb__entries(v_event, false))
    || jsonb_build_object('voices', v_voices)
    from events e where e.id = v_event);
end $$;

revoke all on function kenari.gb_kasar(text), kenari.gb__log(uuid,text,text), kenari.gb_delete_request(text,text,text,text,text),
  kenari.gb_mod_request_done(text,text,uuid) from public, anon, authenticated;
grant execute on function kenari.gb_delete_request(text,text,text,text,text), kenari.gb_mod_request_done(text,text,uuid) to anon, authenticated;

-- =====================================================================================
-- 176. Gambar tangan / stiker tamu: HANYA dari tablet berkode perangkat (keputusan chat utama), disimpan seperti polaroid.
-- Tersedia di paket pilihan "polaroid" (tablet sudah ada di acara).
-- =====================================================================================
alter table kenari.guestbook_entries add column if not exists kind text not null default 'polaroid';
do $$ begin
  alter table kenari.guestbook_entries add constraint guestbook_entries_kind check (kind in ('polaroid', 'gambar'));
exception when duplicate_object then null; end $$;

drop function if exists kenari.gb_entry_add(text,text,text,text);
create or replace function kenari.gb_entry_add(p_slug text, p_device text, p_guest text, p_r2_key text, p_kind text default 'polaroid')
returns uuid language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital'); v_id uuid;
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #>> '{paket,buku-tamu-digital,pilihan}' = 'polaroid') then raise exception 'Tidak termasuk paket'; end if;
  if coalesce(p_kind, '') not in ('polaroid', 'gambar') then raise exception 'Jenis tidak valid'; end if;
  if p_r2_key !~ ('^events/' || p_slug || '/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$') then raise exception 'File tidak valid'; end if;
  if char_length(btrim(coalesce(p_guest, ''))) not between 1 and 60 then raise exception 'Nama tidak valid'; end if;
  insert into guestbook_entries(event_id, guest, r2_key, kind) values (v_event, btrim(p_guest), p_r2_key, p_kind)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function kenari.gb_entry_add(text,text,text,text,text) from public, anon, authenticated;
grant execute on function kenari.gb_entry_add(text,text,text,text,text) to anon, authenticated;

-- Daftar polaroid/gambar untuk moderasi (semua) dan buku (yang tidak disembunyikan); dipakai gb_mod_list & gb_book.
create or replace function kenari.gb__entries(p_event uuid, p_all boolean) returns jsonb
language sql stable security definer set search_path = kenari as $$
  select coalesce(jsonb_agg(x order by x.at), '[]') from (
    select id, guest as name, r2_key, kind, hidden, created_at as at from guestbook_entries
    where event_id = p_event and (p_all or not hidden)) x;
$$;
revoke all on function kenari.gb__entries(uuid, boolean) from public, anon, authenticated;


-- =====================================================================================
-- Meja Penerima Tamu (paket "The Welcome Table": pilihan buku-tamu-digital = "meja-tamu").
-- Tablet di meja depan: check-in tamu undangan / tamu tanpa undangan, jumlah orang, dan hadiah (foto + catatan).
-- Data hadiah PRIBADI: tamu & anon tidak bisa membaca; pemilik lewat RLS (events.owner); pengantin lewat kode moderasi.
-- Nominal amplop hanya disimpan bila events.config.guestbook.catat_nominal = true (keputusan klien).
-- =====================================================================================
alter table kenari.guestbook_checkins alter column guest_id drop not null;
alter table kenari.guestbook_checkins add column if not exists nama text check (char_length(nama) between 1 and 80);
alter table kenari.guestbook_checkins add column if not exists asal text check (asal in ('keluarga', 'kantor', 'teman', 'lainnya'));
alter table kenari.guestbook_checkins add column if not exists pax smallint not null default 1 check (pax between 1 and 50);
alter table kenari.guestbook_checkins add column if not exists perangkat_id uuid references kenari.event_devices(id) on delete set null;
do $$ begin
  alter table kenari.guestbook_checkins add constraint guestbook_checkins_siapa check (guest_id is not null or nama is not null);
exception when duplicate_object then null; end $$;

create table if not exists kenari.guestbook_gifts (
  id uuid primary key default gen_random_uuid(),          -- dibuat tablet (antrean offline: kirim ulang tidak dobel)
  event_id uuid not null references kenari.events(id) on delete cascade,
  checkin_id uuid not null references kenari.guestbook_checkins(id) on delete cascade,
  jenis text not null check (jenis in ('amplop', 'kado', 'transfer', 'lainnya')),
  r2_key text,                                           -- foto hadiah (opsional)
  catatan text check (char_length(catatan) <= 300),
  nominal bigint check (nominal >= 0),                   -- rupiah, opsional
  perangkat_id uuid references kenari.event_devices(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists guestbook_gifts_checkin on kenari.guestbook_gifts(checkin_id);
alter table kenari.guestbook_gifts enable row level security;
revoke all on kenari.guestbook_gifts from anon;
drop policy if exists owner_gb_gifts on kenari.guestbook_gifts;
create policy owner_gb_gifts on kenari.guestbook_gifts for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- Acara + perangkat dari kode perangkat, hanya untuk acara live berpaket meja-tamu.
create or replace function kenari.gb__meja(p_slug text, p_device text, out v_event uuid, out v_device uuid)
language plpgsql stable security definer set search_path = kenari, extensions as $$
begin
  select e.id, d.id into v_event, v_device from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (d.produk is null or d.produk = 'buku-tamu-digital')
    and char_length(coalesce(p_device, '')) between 6 and 40 and d.code_hash = crypt(lower(p_device), d.code_hash)
  limit 1;
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #>> '{paket,buku-tamu-digital,pilihan}' = 'meja-tamu') then raise exception 'Tidak termasuk paket'; end if;
end $$;

-- Cari nama tamu undangan: kini juga untuk meja-tamu (selain tambahan "checkin").
create or replace function kenari.gb_guest_search(p_slug text, p_device text, p_q text)
returns table(code text, name text, checked_in boolean) language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital');
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and (config #> '{paket,buku-tamu-digital,tambahan}' ? 'checkin'
      or config #>> '{paket,buku-tamu-digital,pilihan}' = 'meja-tamu')) then raise exception 'Tidak termasuk paket'; end if;
  if char_length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  return query select g.code, g.name, exists (select 1 from guestbook_checkins c where c.guest_id = g.id)
    from guests g where g.event_id = v_event and g.name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
    order by g.name limit 10;
end $$;

-- Catat kedatangan. p_code = tamu undangan; tanpa kode = tamu tanpa undangan (p_nama + p_asal).
-- p_id dibuat tablet; kirim ulang dari antrean offline hanya memperbarui jumlah orang. Hasil: id check-in untuk hadiah.
create or replace function kenari.gb_meja_catat(p_slug text, p_device text, p_id uuid, p_code text, p_nama text, p_asal text, p_pax int)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare m record; v_guest uuid; v_name text; v_id uuid; v_first boolean; v_pax int := least(greatest(coalesce(p_pax, 1), 1), 50);
begin
  select * into m from gb__meja(p_slug, p_device);
  if nullif(btrim(coalesce(p_code, '')), '') is not null then
    select id, name into v_guest, v_name from guests where event_id = m.v_event and code = lower(btrim(p_code));
    if v_guest is null then raise exception 'Kode tamu tidak ditemukan'; end if;
    insert into guestbook_checkins as c (id, event_id, guest_id, pax, perangkat_id) values (coalesce(p_id, gen_random_uuid()), m.v_event, v_guest, v_pax, m.v_device)
      on conflict (event_id, guest_id) do update set pax = excluded.pax
      returning c.id, (xmax = 0) into v_id, v_first;
  else
    v_name := btrim(coalesce(p_nama, ''));
    if char_length(v_name) not between 1 and 80 then raise exception 'Nama tidak valid'; end if;
    if p_asal is not null and p_asal not in ('keluarga', 'kantor', 'teman', 'lainnya') then raise exception 'Asal tidak valid'; end if;
    if p_id is null then raise exception 'Id tidak valid'; end if;
    insert into guestbook_checkins as c (id, event_id, nama, asal, pax, perangkat_id) values (p_id, m.v_event, v_name, p_asal, v_pax, m.v_device)
      on conflict (id) do update set pax = excluded.pax where c.event_id = m.v_event
      returning c.id, (xmax = 0) into v_id, v_first;
    if v_id is null then raise exception 'Id tidak valid'; end if;
  end if;
  return jsonb_build_object('id', v_id, 'name', v_name, 'first', v_first,
    'hadiah', (select count(*) from guestbook_gifts where checkin_id = v_id));
end $$;

-- Catat satu hadiah untuk satu check-in. p_id dibuat tablet (kirim ulang tidak dobel).
create or replace function kenari.gb_meja_hadiah(p_slug text, p_device text, p_id uuid, p_checkin uuid, p_jenis text, p_r2_key text, p_catatan text, p_nominal bigint)
returns uuid language plpgsql volatile security definer set search_path = kenari as $$
declare m record; v_nominal boolean;
begin
  select * into m from gb__meja(p_slug, p_device);
  if p_id is null or not exists (select 1 from guestbook_checkins where id = p_checkin and event_id = m.v_event) then raise exception 'Tamu tidak ditemukan'; end if;
  if coalesce(p_jenis, '') not in ('amplop', 'kado', 'transfer', 'lainnya') then raise exception 'Jenis tidak valid'; end if;
  if p_r2_key is not null and p_r2_key !~ ('^events/' || p_slug || '/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$') then raise exception 'File tidak valid'; end if;
  if char_length(coalesce(p_catatan, '')) > 300 then raise exception 'Catatan terlalu panjang'; end if;
  select coalesce((config #>> '{guestbook,catat_nominal}')::boolean, false) into v_nominal from events where id = m.v_event;
  insert into guestbook_gifts(id, event_id, checkin_id, jenis, r2_key, catatan, nominal, perangkat_id)
    values (p_id, m.v_event, p_checkin, p_jenis, p_r2_key, nullif(btrim(coalesce(p_catatan, '')), ''),
            case when v_nominal and p_nominal >= 0 then p_nominal end, m.v_device)
    on conflict (id) do nothing;
  return p_id;
end $$;

-- Rekap untuk pengantin (kode moderasi): semua yang hadir + hadiahnya. Untuk unduh CSV / PDF ucapan terima kasih.
create or replace function kenari.gb_meja_rekap(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return jsonb_build_object(
    'catat_nominal', (select coalesce((config #>> '{guestbook,catat_nominal}')::boolean, false) from events where id = v_event),
    'tamu', coalesce((select jsonb_agg(x order by x.at) from (
      select c.id, coalesce(g.name, c.nama) as nama, c.asal, c.pax, (c.guest_id is not null) as undangan, g.grp as grup, c.at,
        d.label as perangkat,
        coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'jenis', h.jenis, 'r2_key', h.r2_key, 'catatan', h.catatan,
          'nominal', h.nominal, 'at', h.created_at) order by h.created_at) from guestbook_gifts h where h.checkin_id = c.id), '[]') as hadiah
      from guestbook_checkins c left join guests g on g.id = c.guest_id left join event_devices d on d.id = c.perangkat_id
      where c.event_id = v_event) x), '[]'));
end $$;

revoke all on function kenari.gb__meja(text,text), kenari.gb_meja_catat(text,text,uuid,text,text,text,int),
  kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint), kenari.gb_meja_rekap(text,text),
  kenari.gb_guest_search(text,text,text) from public, anon, authenticated;
grant execute on function kenari.gb_meja_catat(text,text,uuid,text,text,text,int), kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint),
  kenari.gb_meja_rekap(text,text), kenari.gb_guest_search(text,text,text) to anon, authenticated;

-- =====================================================================================
-- Ekosistem (10 Des 2026): halaman pengantin (kode moderasi) menautkan ke Serah Terima begitu kenangan siap.
-- Token Serah Terima tetap butuh PIN untuk membuka isinya; yang dibuka di sini hanya alamatnya.
-- =====================================================================================
create or replace function kenari.gb_serah(p_slug text, p_key text)
returns text language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_token text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if to_regclass('kenari.deliveries') is null then return null; end if;   -- produk Serah Terima belum dipasang
  execute $q$select token from deliveries where event_id = $1 and status = 'ready'$q$ into v_token using v_event;
  return v_token;
end $$;
revoke all on function kenari.gb_serah(text,text) from public, anon, authenticated;
grant execute on function kenari.gb_serah(text,text) to anon, authenticated;

-- =====================================================================================
-- Penerima tamu banyak pos + pengaman lengkap (pemilik 20-22 Des 2026). Rancangan: RANCANGAN/kenari/buku-tamu/
-- SKETSA-TAHAP-1-HP-USHER.md dan PENGAMAN-LENGKAP-POS.md. Kolom/tabel baru hanya milik buku tamu (bukan events/guests).
-- * Pos dari label perangkat ("Pos A", "Pos B2"); nomor stempel hadiah A-38; mode Santai/Private; pihak tamu.
-- * QR pos (event_devices.produk = 'buku-tamu-pos') BUKAN kunci: hanya untuk mendaftarkan HP. HP baru bekerja setelah
--   pemilik menyetujui (satu ketuk), bisa dicabut, dan QR hanya berlaku H-1 12.00 s.d. H+1 06.00 WITA.
-- * Catatan akses (gb_log) dan hapus otomatis sesudah batas simpan pilihan klien (30/60/90 hari).
-- =====================================================================================
alter table kenari.guestbook_checkins add column if not exists pihak text check (pihak in ('pria', 'wanita', 'keluarga', 'teman'));
alter table kenari.guestbook_checkins add column if not exists izin boolean not null default false;   -- mode Private: diizinkan tuan rumah
alter table kenari.guestbook_gifts add column if not exists nomor text check (nomor ~ '^[A-D][1-9]?-[0-9]{1,4}$');
create unique index if not exists guestbook_gifts_nomor on kenari.guestbook_gifts(event_id, nomor) where nomor is not null;

-- HP kru yang mendaftar lewat QR pos. Kunci HP dibuat di HP (128 bit acak); server hanya menyimpan sha256-nya.
create table if not exists kenari.gb_hp (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  pos_id uuid not null references kenari.event_devices(id) on delete cascade,
  rahasia text not null unique,
  nama text not null check (char_length(nama) between 1 and 40),
  status text not null default 'menunggu' check (status in ('menunggu', 'disetujui', 'dicabut')),
  dibuat timestamptz not null default now(),
  diatur timestamptz,
  terakhir timestamptz
);
alter table kenari.gb_hp enable row level security;
revoke all on kenari.gb_hp from anon, authenticated;
alter table kenari.guestbook_checkins add column if not exists hp_id uuid references kenari.gb_hp(id) on delete set null;
alter table kenari.guestbook_gifts add column if not exists hp_id uuid references kenari.gb_hp(id) on delete set null;

-- Catatan akses: siapa (HP/pemilik) melakukan apa, kapan. Dibaca pemilik lewat gb_hp_list.
create table if not exists kenari.gb_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  hp_id uuid references kenari.gb_hp(id) on delete set null,
  nama text,
  aksi text not null check (aksi in ('daftar', 'setujui', 'cabut', 'cari', 'catat', 'hadiah', 'hapus')),
  at timestamptz not null default now()
);
create index if not exists gb_log_hp on kenari.gb_log(hp_id, aksi, at);
alter table kenari.gb_log enable row level security;
revoke all on kenari.gb_log from anon, authenticated;

-- Foto hadiah yang datanya sudah dihapus: menunggu r2-sign (mode "bersihkan", login pemilik) menghapus filenya di R2.
create table if not exists kenari.gb_hapus_r2 (
  r2_key text primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  at timestamptz not null default now()
);
alter table kenari.gb_hapus_r2 enable row level security;
revoke all on kenari.gb_hapus_r2 from anon, authenticated;

-- Pos perangkat dari labelnya: "Pos A" -> A, "Pos B2" -> B2.
create or replace function kenari.gb__pos(p_label text) returns text language sql immutable as $$
  select upper((regexp_match(coalesce(p_label, ''), '^\s*pos\s+([a-d][1-9]?)\M', 'i'))[1]);
$$;

-- QR pos berlaku H-1 12.00 sampai H+1 06.00 WITA. Tanpa tanggal acara = tidak berlaku (gagal tertutup).
create or replace function kenari.gb__jendela(p_event uuid) returns boolean language sql stable security definer set search_path = kenari as $$
  select coalesce((select now() between (left(config->>'date', 10)::date::timestamp at time zone 'Asia/Makassar') - interval '12 hours'
                                     and (left(config->>'date', 10)::date::timestamp at time zone 'Asia/Makassar') + interval '30 hours'
                   from events where id = p_event and config->>'date' ~ '^\d{4}-\d{2}-\d{2}'), false);
$$;

-- Penjaga semua fungsi HP usher. Kode tablet umum (produk kosong/buku-tamu-digital) bekerja seperti dulu;
-- kode QR pos wajib HP yang disetujui, belum dicabut, dan masih dalam jendela waktu acara.
create or replace function kenari.gb__usher(p_slug text, p_device text, p_hp text, p_paket_meja boolean default true,
  out v_event uuid, out v_device uuid, out v_hp uuid, out v_nama text)
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_produk text; v_status text;
begin
  select e.id, d.id, d.produk into v_event, v_device, v_produk from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (d.produk is null or d.produk in ('buku-tamu-digital', 'buku-tamu-pos'))
    and char_length(coalesce(p_device, '')) between 6 and 40 and d.code_hash = crypt(lower(p_device), d.code_hash)
  limit 1;
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if p_paket_meja and not exists (select 1 from events where id = v_event and config #>> '{paket,buku-tamu-digital,pilihan}' = 'meja-tamu') then raise exception 'Tidak termasuk paket'; end if;
  if v_produk = 'buku-tamu-pos' then
    if not gb__jendela(v_event) then raise exception 'Di luar waktu acara'; end if;
    if coalesce(p_hp, '') !~ '^[a-f0-9]{32}$' then raise exception 'HP belum terdaftar'; end if;
    select id, status, nama into v_hp, v_status, v_nama from gb_hp where rahasia = encode(digest(p_hp, 'sha256'), 'hex') and pos_id = v_device;
    if v_hp is null then raise exception 'HP belum terdaftar'; end if;
    if v_status = 'menunggu' then raise exception 'HP menunggu persetujuan pemilik'; end if;
    if v_status = 'dicabut' then raise exception 'HP ini sudah dicabut'; end if;
    update gb_hp set terakhir = now() where id = v_hp;
  end if;
end $$;

-- Kru memindai QR pos: HP didaftarkan dan menunggu persetujuan pemilik. Hasil: status HP ini.
create or replace function kenari.gb_hp_daftar(p_slug text, p_kode text, p_hp text, p_nama text)
returns text language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_device uuid; v_nama text := btrim(coalesce(p_nama, '')); v_status text;
begin
  if coalesce(p_hp, '') !~ '^[a-f0-9]{32}$' then raise exception 'HP tidak valid'; end if;
  select e.id, d.id into v_event, v_device from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked and d.produk = 'buku-tamu-pos'
    and char_length(coalesce(p_kode, '')) between 6 and 40 and d.code_hash = crypt(lower(p_kode), d.code_hash) limit 1;
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not gb__jendela(v_event) then raise exception 'Di luar waktu acara'; end if;
  select status into v_status from gb_hp where rahasia = encode(digest(p_hp, 'sha256'), 'hex');
  if v_status is not null then return v_status; end if;
  if char_length(v_nama) not between 1 and 40 then raise exception 'Nama tidak valid'; end if;
  if (select count(*) from gb_hp where pos_id = v_device and status = 'menunggu') >= 20 then raise exception 'Terlalu banyak HP menunggu'; end if;
  insert into gb_hp(event_id, pos_id, rahasia, nama) values (v_event, v_device, encode(digest(p_hp, 'sha256'), 'hex'), v_nama);
  insert into gb_log(event_id, hp_id, nama, aksi) select v_event, id, v_nama, 'daftar' from gb_hp where rahasia = encode(digest(p_hp, 'sha256'), 'hex');
  return 'menunggu';
end $$;

-- HP menunggu menanyakan statusnya (tanpa membedakan "tidak ada" dari "kode salah").
create or replace function kenari.gb_hp_status(p_slug text, p_kode text, p_hp text)
returns text language sql stable security definer set search_path = kenari, extensions as $$
  select h.status from gb_hp h join event_devices d on d.id = h.pos_id join events e on e.id = h.event_id
  where e.slug = p_slug and coalesce(p_hp, '') ~ '^[a-f0-9]{32}$' and h.rahasia = encode(digest(p_hp, 'sha256'), 'hex')
    and char_length(coalesce(p_kode, '')) between 6 and 40 and d.code_hash = crypt(lower(p_kode), d.code_hash);
$$;

-- r2-sign (unggah foto hadiah dari HP usher): boleh hanya bila HP disetujui & dalam jendela waktu.
create or replace function kenari.gb_hp_boleh(p_slug text, p_kode text, p_hp text) returns boolean
language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform gb__usher(p_slug, p_kode, p_hp);
  return true;
exception when others then return false;
end $$;

-- Pemilik (login): daftar HP kru + 150 catatan akses terakhir untuk acaranya.
create or replace function kenari.gb_hp_list(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  return jsonb_build_object(
    'hp', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'nama', h.nama, 'pos', gb__pos(d.label), 'status', h.status,
            'dibuat', h.dibuat, 'terakhir', h.terakhir) order by h.status <> 'menunggu', h.dibuat desc)
          from gb_hp h join event_devices d on d.id = h.pos_id where h.event_id = v_event), '[]'),
    'log', coalesce((select jsonb_agg(x order by x.at desc) from (select l.aksi, l.nama, l.at from gb_log l where l.event_id = v_event order by l.at desc limit 150) x), '[]'));
end $$;

-- Pemilik: setujui atau cabut satu HP (satu ketuk).
create or replace function kenari.gb_hp_atur(p_id uuid, p_status text)
returns text language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid; v_nama text;
begin
  if p_status not in ('disetujui', 'dicabut') then raise exception 'Status tidak valid'; end if;
  select h.event_id, h.nama into v_event, v_nama from gb_hp h join events e on e.id = h.event_id where h.id = p_id and e.owner = kenari.uid_masuk();
  if v_event is null then raise exception 'HP tidak ditemukan'; end if;
  update gb_hp set status = p_status, diatur = now() where id = p_id;
  insert into gb_log(event_id, hp_id, nama, aksi) values (v_event, p_id, v_nama, case when p_status = 'disetujui' then 'setujui' else 'cabut' end);
  return p_status;
end $$;

-- Info awal HP usher: pos, mode tamu, nomor stempel terbesar pos ini.
drop function if exists kenari.gb_meja_info(text,text);
create or replace function kenari.gb_meja_info(p_slug text, p_device text, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare m record; v_pos text;
begin
  select * into m from gb__usher(p_slug, p_device, p_hp);
  select gb__pos(label) into v_pos from event_devices where id = m.v_device;
  return jsonb_build_object('pos', v_pos, 'nama', m.v_nama,
    'mode', case when (select config #>> '{guestbook,mode_tamu}' from events where id = m.v_event) = 'private' then 'private' else 'santai' end,
    'nomor', coalesce((select max(split_part(nomor, '-', 2)::int) from guestbook_gifts where event_id = m.v_event and split_part(nomor, '-', 1) = v_pos), 0));
end $$;

-- Cari nama tamu undangan. Kode QR pos: HP disetujui, maksimal 8 nama, 30 pencarian per menit per HP, tercatat.
drop function if exists kenari.gb_guest_search(text,text,text);
create or replace function kenari.gb_guest_search(p_slug text, p_device text, p_q text, p_hp text default null)
returns table(code text, name text, checked_in boolean) language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital'); m record; v_batas int := 10;
begin
  if v_event is null then
    select * into m from gb__usher(p_slug, p_device, p_hp, false);   -- QR pos (atau kode salah -> galat yang sama)
    v_event := m.v_event; v_batas := 8;
    if (select count(*) from gb_log where hp_id = m.v_hp and aksi = 'cari' and at > now() - interval '1 minute') >= 30 then raise exception 'Terlalu banyak pencarian'; end if;
    insert into gb_log(event_id, hp_id, nama, aksi) values (v_event, m.v_hp, m.v_nama, 'cari');
  end if;
  if not exists (select 1 from events where id = v_event and (config #> '{paket,buku-tamu-digital,tambahan}' ? 'checkin'
      or config #>> '{paket,buku-tamu-digital,pilihan}' = 'meja-tamu')) then raise exception 'Tidak termasuk paket'; end if;
  if char_length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  return query select g.code, g.name, exists (select 1 from guestbook_checkins c where c.guest_id = g.id)
    from guests g where g.event_id = v_event and g.name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
    order by g.name limit v_batas;
end $$;

drop function if exists kenari.gb_meja_catat(text,text,uuid,text,text,text,int);
drop function if exists kenari.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean);
create or replace function kenari.gb_meja_catat(p_slug text, p_device text, p_id uuid, p_code text, p_nama text, p_asal text, p_pax int,
  p_pihak text default null, p_izin boolean default false, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare m record; v_guest uuid; v_name text; v_id uuid; v_first boolean; v_pax int := least(greatest(coalesce(p_pax, 1), 1), 50); v_awal record;
begin
  select * into m from gb__usher(p_slug, p_device, p_hp);
  if p_pihak is not null and p_pihak not in ('pria', 'wanita', 'keluarga', 'teman') then raise exception 'Pihak tidak valid'; end if;
  if nullif(btrim(coalesce(p_code, '')), '') is not null then
    select id, name into v_guest, v_name from guests where event_id = m.v_event and code = lower(btrim(p_code));
    if v_guest is null then raise exception 'Kode tamu tidak ditemukan'; end if;
    insert into guestbook_checkins as c (id, event_id, guest_id, pax, perangkat_id, pihak, hp_id) values (coalesce(p_id, gen_random_uuid()), m.v_event, v_guest, v_pax, m.v_device, p_pihak, m.v_hp)
      on conflict (event_id, guest_id) do update set pax = excluded.pax, pihak = coalesce(excluded.pihak, c.pihak)
      returning c.id, (xmax = 0) into v_id, v_first;
  else
    -- mode Private: tamu yang tidak ada di daftar hanya masuk bila tuan rumah mengizinkan (usher tidak memutuskan sendiri)
    if (select config #>> '{guestbook,mode_tamu}' from events where id = m.v_event) = 'private' and not coalesce(p_izin, false)
       and not exists (select 1 from guestbook_checkins where id = p_id and event_id = m.v_event) then raise exception 'Tidak ada di daftar'; end if;
    v_name := btrim(coalesce(p_nama, ''));
    if char_length(v_name) not between 1 and 80 then raise exception 'Nama tidak valid'; end if;
    if p_asal is not null and p_asal not in ('keluarga', 'kantor', 'teman', 'lainnya') then raise exception 'Asal tidak valid'; end if;
    if p_id is null then raise exception 'Id tidak valid'; end if;
    insert into guestbook_checkins as c (id, event_id, nama, asal, pax, perangkat_id, pihak, izin, hp_id) values (p_id, m.v_event, v_name, p_asal, v_pax, m.v_device, p_pihak, coalesce(p_izin, false), m.v_hp)
      on conflict (id) do update set pax = excluded.pax, pihak = coalesce(excluded.pihak, c.pihak) where c.event_id = m.v_event
      returning c.id, (xmax = 0) into v_id, v_first;
    if v_id is null then raise exception 'Id tidak valid'; end if;
  end if;
  if m.v_hp is not null then insert into gb_log(event_id, hp_id, nama, aksi) values (m.v_event, m.v_hp, m.v_nama, 'catat'); end if;
  select gb__pos(d.label) as pos, c.at into v_awal from guestbook_checkins c left join event_devices d on d.id = c.perangkat_id where c.id = v_id;
  return jsonb_build_object('id', v_id, 'name', v_name, 'first', v_first,
    'hadiah', (select count(*) from guestbook_gifts where checkin_id = v_id),
    'pos_awal', v_awal.pos, 'at_awal', v_awal.at);   -- "Sudah tercatat di Pos B, 19.42"
end $$;

drop function if exists kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint);
drop function if exists kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text);
create or replace function kenari.gb_meja_hadiah(p_slug text, p_device text, p_id uuid, p_checkin uuid, p_jenis text, p_r2_key text, p_catatan text, p_nominal bigint,
  p_nomor text default null, p_hp text default null)
returns uuid language plpgsql volatile security definer set search_path = kenari as $$
declare m record; v_nominal boolean; v_pos text; v_nomor text := nullif(upper(btrim(coalesce(p_nomor, ''))), '');
begin
  select * into m from gb__usher(p_slug, p_device, p_hp);
  if p_id is null or not exists (select 1 from guestbook_checkins where id = p_checkin and event_id = m.v_event) then raise exception 'Tamu tidak ditemukan'; end if;
  if coalesce(p_jenis, '') not in ('amplop', 'kado', 'transfer', 'lainnya') then raise exception 'Jenis tidak valid'; end if;
  if p_r2_key is not null and p_r2_key !~ ('^events/' || p_slug || '/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$') then raise exception 'File tidak valid'; end if;
  if char_length(coalesce(p_catatan, '')) > 300 then raise exception 'Catatan terlalu panjang'; end if;
  if v_nomor is not null then
    select gb__pos(label) into v_pos from event_devices where id = m.v_device;
    if v_nomor !~ '^[A-D][1-9]?-[0-9]{1,4}$' or (v_pos is not null and split_part(v_nomor, '-', 1) <> v_pos) then raise exception 'Nomor hadiah tidak valid'; end if;
    if exists (select 1 from guestbook_gifts where event_id = m.v_event and nomor = v_nomor and id <> p_id) then raise exception 'Nomor hadiah sudah dipakai'; end if;
  end if;
  select coalesce((config #>> '{guestbook,catat_nominal}')::boolean, false) into v_nominal from events where id = m.v_event;
  insert into guestbook_gifts(id, event_id, checkin_id, jenis, r2_key, catatan, nominal, perangkat_id, nomor, hp_id)
    values (p_id, m.v_event, p_checkin, p_jenis, p_r2_key, nullif(btrim(coalesce(p_catatan, '')), ''),
            case when v_nominal and p_nominal >= 0 then p_nominal end, m.v_device, v_nomor, m.v_hp)
    on conflict (id) do nothing;
  if m.v_hp is not null then insert into gb_log(event_id, hp_id, nama, aksi) values (m.v_event, m.v_hp, m.v_nama, 'hadiah'); end if;
  return p_id;
end $$;

-- Rekap pengantin: + pos, pihak, izin, nomor hadiah, nama kru yang mencatat.
create or replace function kenari.gb_meja_rekap(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  return jsonb_build_object(
    'catat_nominal', (select coalesce((config #>> '{guestbook,catat_nominal}')::boolean, false) from events where id = v_event),
    'mode', case when (select config #>> '{guestbook,mode_tamu}' from events where id = v_event) = 'private' then 'private' else 'santai' end,
    'tamu', coalesce((select jsonb_agg(x order by x.at) from (
      select c.id, coalesce(g.name, c.nama) as nama, c.asal, c.pax, (c.guest_id is not null) as undangan, g.grp as grup, c.at,
        coalesce(h.nama, d.label) as perangkat, gb__pos(d.label) as pos, c.pihak, c.izin,
        coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'jenis', x.jenis, 'r2_key', x.r2_key, 'catatan', x.catatan,
          'nominal', x.nominal, 'nomor', x.nomor, 'at', x.created_at) order by x.created_at) from guestbook_gifts x where x.checkin_id = c.id), '[]') as hadiah
      from guestbook_checkins c left join guests g on g.id = c.guest_id left join event_devices d on d.id = c.perangkat_id left join gb_hp h on h.id = c.hp_id
      where c.event_id = v_event) x), '[]'));
end $$;

-- Pengantin memilih mode tamu (Santai/Private) dan batas simpan data meja (30/60/90 hari sesudah acara).
create or replace function kenari.gb_mod_mode_tamu(p_slug text, p_key text, p_mode text)
returns text language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_mode not in ('santai', 'private') then raise exception 'Mode tidak valid'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('mode_tamu', p_mode)) where id = v_event;
  return p_mode;
end $$;
create or replace function kenari.gb_mod_hapus_hari(p_slug text, p_key text, p_hari int)
returns int language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_hari not in (30, 60, 90) then raise exception 'Pilihan tidak valid'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('hapus_hari', p_hari)) where id = v_event;
  return p_hari;
end $$;

-- Hapus otomatis (pemilik login; dipanggil dasbor & halaman HP kru): acara yang sudah lewat batas simpan -> data meja,
-- HP kru, catatan akses dihapus; foto hadiah masuk antrean gb_hapus_r2 untuk dihapus r2-sign. Hasil: jumlah check-in yang dihapus.
create or replace function kenari.gb_bersihkan() returns int language plpgsql volatile security definer set search_path = kenari as $$
declare v_ev record; v_n int := 0; v_k int;
begin
  for v_ev in select e.id from events e where e.owner = kenari.uid_masuk() and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}'
      and left(e.config->>'date', 10)::date + coalesce(nullif(e.config #>> '{guestbook,hapus_hari}', '')::int, 90) < (now() at time zone 'Asia/Makassar')::date loop
    insert into gb_hapus_r2(r2_key, event_id) select r2_key, event_id from guestbook_gifts where event_id = v_ev.id and r2_key is not null on conflict do nothing;
    delete from guestbook_gifts where event_id = v_ev.id;
    delete from guestbook_checkins where event_id = v_ev.id;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
    delete from gb_log where event_id = v_ev.id;
    delete from gb_hp where event_id = v_ev.id;
  end loop;
  return v_n;
end $$;
create or replace function kenari.gb_hapus_r2_ambil() returns text[] language sql stable security definer set search_path = kenari as $$
  select coalesce(array_agg(r.r2_key order by r.at), '{}') from (select h.r2_key, h.at from gb_hapus_r2 h join events e on e.id = h.event_id where e.owner = kenari.uid_masuk() limit 200) r;
$$;
create or replace function kenari.gb_hapus_r2_selesai(p_keys text[]) returns int language plpgsql volatile security definer set search_path = kenari as $$
declare v int;
begin
  delete from gb_hapus_r2 h using events e where e.id = h.event_id and e.owner = kenari.uid_masuk() and h.r2_key = any(p_keys);
  get diagnostics v = row_count; return v;
end $$;

revoke all on function kenari.gb__pos(text), kenari.gb__jendela(uuid), kenari.gb__usher(text,text,text,boolean), kenari.gb_hp_daftar(text,text,text,text),
  kenari.gb_hp_status(text,text,text), kenari.gb_hp_boleh(text,text,text), kenari.gb_hp_list(text), kenari.gb_hp_atur(uuid,text),
  kenari.gb_meja_info(text,text,text), kenari.gb_guest_search(text,text,text,text), kenari.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean,text),
  kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text,text), kenari.gb_meja_rekap(text,text), kenari.gb_mod_mode_tamu(text,text,text),
  kenari.gb_mod_hapus_hari(text,text,int), kenari.gb_bersihkan(), kenari.gb_hapus_r2_ambil(), kenari.gb_hapus_r2_selesai(text[]) from public, anon, authenticated;
grant execute on function kenari.gb_hp_daftar(text,text,text,text), kenari.gb_hp_status(text,text,text), kenari.gb_meja_info(text,text,text),
  kenari.gb_guest_search(text,text,text,text), kenari.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean,text),
  kenari.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text,text), kenari.gb_meja_rekap(text,text), kenari.gb_mod_mode_tamu(text,text,text),
  kenari.gb_mod_hapus_hari(text,text,int) to anon, authenticated;
grant execute on function kenari.gb_hp_list(text), kenari.gb_hp_atur(uuid,text), kenari.gb_bersihkan(), kenari.gb_hapus_r2_ambil(), kenari.gb_hapus_r2_selesai(text[]) to authenticated;
grant execute on function kenari.gb_hp_boleh(text,text,text) to service_role;   -- r2-sign


-- ===================== Serah Terima (produk/serah-terima/supabase/delivery.sql)
-- Serah Terima Kenangan · Atelier Dua Kenari
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh tabel events).
-- Supabase Dashboard > SQL Editor > tempel > Run. Aman dijalankan ulang.
-- Prinsip: pengantin (anon) tidak menyentuh tabel. Hanya 2 fungsi: delivery_cover (sampul tanpa isi) dan open_delivery (isi, butuh PIN).
-- Skrip laptop pemilik memakai service_role key yang disimpan di laptop pemilik (BUKAN di repo / website).

create extension if not exists pgcrypto with schema extensions;

create table if not exists kenari.deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references kenari.events(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),  -- link rahasia: ?d=<token>
  pin_hash text,                                    -- bcrypt; PIN asli tidak pernah disimpan di database
  drive_url text,                                   -- folder Google Drive acara
  film_url text,                                    -- pratinjau film ucapan di Drive
  manifest jsonb not null default '{}'::jsonb,      -- daftar isi halaman (id file Drive per layanan), diisi skrip
  status text not null default 'preparing' check (status in ('preparing','ready','purged')),
  retention_days int not null default 75 check (retention_days between 60 and 90),
  ready_at timestamptz,                             -- kapan halaman diserahkan
  purge_after timestamptz,                          -- ready_at + retention_days (diisi otomatis)
  r2_file_count int,                                -- jumlah file acara di R2 saat diarsipkan
  drive_file_count int,                             -- jumlah file asli yang terbukti ada di Drive
  purged_at timestamptz,
  failed_pins int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create or replace function kenari.deliveries_touch() returns trigger language plpgsql set search_path = kenari as $$
begin
  new.updated_at := now();
  if new.ready_at is not null then new.purge_after := new.ready_at + make_interval(days => new.retention_days); end if;
  return new;
end $$;
drop trigger if exists deliveries_touch on kenari.deliveries;
create trigger deliveries_touch before insert or update on kenari.deliveries for each row execute function kenari.deliveries_touch();

-- ---------- Row Level Security ----------
alter table kenari.deliveries enable row level security;
revoke all on kenari.deliveries from anon;

drop policy if exists owner_deliveries on kenari.deliveries;
create policy owner_deliveries on kenari.deliveries for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- Pengingat masa simpan untuk halaman pemilik (RLS tetap berlaku karena security_invoker).
create or replace view kenari.delivery_reminders with (security_invoker = true) as
  select d.event_id, e.slug, e.config->'names' as names, e.config->>'date' as event_date,
         d.status, d.ready_at, d.purge_after, d.r2_file_count, d.drive_file_count,
         ceil(extract(epoch from (d.purge_after - now())) / 86400)::int as days_left
  from kenari.deliveries d join kenari.events e on e.id = d.event_id
  where d.status = 'ready';
revoke all on kenari.delivery_reminders from anon;

-- ---------- Fungsi untuk pengantin ----------
-- Sampul halaman (nama + tema) supaya layar PIN sudah bertema. Tidak berisi file apa pun.
create or replace function kenari.delivery_cover(p_token text)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object('label', e.config->>'label', 'names', e.config->'names', 'style', e.style, 'kredit', e.config->'kredit', 'theme', coalesce(e.config->'theme', '{}'::jsonb))
  from deliveries d join events e on e.id = d.event_id
  where d.token = p_token and d.status in ('ready','purged');
$$;

-- Buka isi halaman dengan PIN. 5 kali salah = terkunci 15 menit.
-- Sengaja mengembalikan {error} alih-alih raise, supaya hitungan salah PIN tidak ikut dibatalkan.
create or replace function kenari.open_delivery(p_token text, p_pin text)
returns jsonb language plpgsql security definer set search_path = kenari, extensions as $$
declare d deliveries; v_cfg jsonb; v_style text;
begin
  select * into d from deliveries where token = p_token and status in ('ready','purged') for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if d.locked_until is not null and d.locked_until > now() then
    return jsonb_build_object('error', 'locked', 'until', d.locked_until);
  end if;
  if d.pin_hash is null or p_pin is null or crypt(p_pin, d.pin_hash) <> d.pin_hash then
    update deliveries set failed_pins = case when d.failed_pins + 1 >= 5 then 0 else d.failed_pins + 1 end,
                          locked_until = case when d.failed_pins + 1 >= 5 then now() + interval '15 minutes' else null end
     where id = d.id;
    return jsonb_build_object('error', 'pin', 'left', greatest(0, 4 - d.failed_pins));
  end if;
  update deliveries set failed_pins = 0, locked_until = null where id = d.id;
  select config, style into v_cfg, v_style from events where id = d.event_id;
  return jsonb_build_object(
    'event', jsonb_build_object('label', v_cfg->>'label', 'names', v_cfg->'names', 'date', v_cfg->>'date',
                                'timezone', v_cfg->>'timezone', 'tz_label', v_cfg->>'tz_label', 'style', v_style, 'paket', v_cfg->'paket', 'kredit', v_cfg->'kredit', 'theme', coalesce(v_cfg->'theme', '{}'::jsonb)),
    'manifest', d.manifest, 'drive_url', d.drive_url, 'film_url', d.film_url,
    'status', d.status, 'purge_after', d.purge_after);
end $$;

-- PIN baru (dipanggil skrip pemilik). Hanya service_role atau pemilik acara.
create or replace function kenari.set_delivery_pin(p_event uuid, p_pin text)
returns void language plpgsql security definer set search_path = kenari, extensions as $$
begin
  if p_pin !~ '^[0-9]{6}$' then raise exception 'PIN harus 6 angka'; end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and not exists (select 1 from events where id = p_event and owner = kenari.uid_masuk()) then
    raise exception 'Bukan acara Anda';
  end if;
  update deliveries set pin_hash = crypt(p_pin, gen_salt('bf')), failed_pins = 0, locked_until = null where event_id = p_event;
end $$;

-- ---------- Ulasan, izin dipakai sebagai contoh, dan pilihan foto album cetak (fitur 199-200) ----------
create table if not exists kenari.delivery_feedback (
  delivery_id uuid primary key references kenari.deliveries(id) on delete cascade,
  rating int check (rating between 1 and 5),
  body text check (char_length(body) <= 600),
  izin text not null default 'tidak' check (izin in ('boleh','tanpa_wajah','tidak')),
  favorit jsonb not null default '[]'::jsonb check (jsonb_array_length(favorit) <= 300),
  updated_at timestamptz not null default now()
);
alter table kenari.delivery_feedback enable row level security;
revoke all on kenari.delivery_feedback from anon;
drop policy if exists owner_feedback on kenari.delivery_feedback;
create policy owner_feedback on kenari.delivery_feedback for select to authenticated
  using (exists (select 1 from kenari.deliveries d join kenari.events e on e.id = d.event_id where d.id = delivery_id and e.owner = auth.uid()));

-- Kirim ulasan / pilihan foto. PIN dicek dengan hitungan salah yang sama seperti open_delivery.
-- Kolom yang dikirim null tidak menimpa isian sebelumnya.
create or replace function kenari.kirim_umpan_balik(p_token text, p_pin text, p_rating int, p_body text, p_izin text, p_favorit jsonb)
returns jsonb language plpgsql security definer set search_path = kenari, extensions as $$
declare d deliveries;
begin
  select * into d from deliveries where token = p_token and status in ('ready','purged') for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if d.locked_until is not null and d.locked_until > now() then return jsonb_build_object('error', 'locked'); end if;
  if d.pin_hash is null or p_pin is null or crypt(p_pin, d.pin_hash) <> d.pin_hash then
    update deliveries set failed_pins = case when d.failed_pins + 1 >= 5 then 0 else d.failed_pins + 1 end,
                          locked_until = case when d.failed_pins + 1 >= 5 then now() + interval '15 minutes' else null end
     where id = d.id;
    return jsonb_build_object('error', 'pin');
  end if;
  if p_izin is not null and p_izin not in ('boleh','tanpa_wajah','tidak') then return jsonb_build_object('error', 'izin'); end if;
  if p_favorit is not null and (jsonb_typeof(p_favorit) <> 'array' or jsonb_array_length(p_favorit) > 300) then return jsonb_build_object('error', 'favorit'); end if;
  insert into delivery_feedback(delivery_id, rating, body, izin, favorit)
  values (d.id, p_rating, left(btrim(p_body), 600), coalesce(p_izin, 'tidak'), coalesce(p_favorit, '[]'::jsonb))
  on conflict (delivery_id) do update set
    rating = case when p_rating is null then delivery_feedback.rating else excluded.rating end,
    body = case when p_body is null then delivery_feedback.body else excluded.body end,
    izin = case when p_izin is null then delivery_feedback.izin else excluded.izin end,
    favorit = case when p_favorit is null then delivery_feedback.favorit else excluded.favorit end,
    updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

revoke all on function kenari.kirim_umpan_balik(text,text,int,text,text,jsonb) from public;
grant execute on function kenari.kirim_umpan_balik(text,text,int,text,text,jsonb) to anon, authenticated;

revoke all on function kenari.delivery_cover(text), kenari.open_delivery(text,text), kenari.set_delivery_pin(uuid,text) from public;
grant execute on function kenari.delivery_cover(text), kenari.open_delivery(text,text) to anon, authenticated;
grant execute on function kenari.set_delivery_pin(uuid,text) to authenticated, service_role;

-- Skrip laptop pemilik (serah_terima.py) memakai kunci secret = peran service_role.
-- Di project Supabase baru, tabel buatan SQL Editor tidak otomatis bisa dibaca service_role.
-- service_role tetap hanya ada di laptop pemilik dan Edge Function, tidak pernah di website.
grant usage on schema kenari to service_role;
grant select, insert, update, delete on all tables in schema kenari to service_role;
grant usage, select on all sequences in schema kenari to service_role;
alter default privileges in schema kenari grant select, insert, update, delete on tables to service_role;
alter default privileges in schema kenari grant usage, select on sequences to service_role;


-- ===================== Telepon Pesan Suara (produk/telepon-pesan-suara/supabase/audio.sql)
-- Telepon Pesan Suara · Atelier Dua Kenari
-- Urutan jalan: undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → file ini. Aman dijalankan ulang.
-- Prinsip (KONVENSI.md):
--  * Tablet telepon masuk dengan KODE PERANGKAT bersama (kenari.event_devices / device_event), bukan akun pemilik.
--  * Offline dulu: tablet membuat sendiri id pesan + token dengar ulang, jadi QR bisa langsung diberikan.
--    Halaman dengar ulang menampilkan "sedang dikirim" sampai filenya terunggah.
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah. File ada di R2 lewat Edge Function r2-sign.
--  * Tamu hanya bisa membuka pesannya sendiri (token per pesan). Pengantin membuka semua lewat kunci dengar rahasia.

create extension if not exists pgcrypto;

create table if not exists kenari.audio_messages (
  id uuid primary key,                  -- dibuat tablet (offline)
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid references kenari.guests(id) on delete set null,   -- terisi bila tamu memindai QR undangan
  guest_name text check (guest_name is null or char_length(guest_name) between 1 and 60),
  r2_key text unique,                   -- null = metadata sudah masuk, file belum terunggah
  duration numeric(5,1) not null check (duration > 0 and duration <= 600),
  mime text not null check (mime ~ '^audio/(webm|mp4|ogg|mpeg)(;.*)?$'),
  share_hash text not null unique,      -- sha256 token dengar ulang di QR tamu
  status text not null default 'pending' check (status in ('pending','ready','hidden')),
  delete_requested_at timestamptz,      -- tamu minta pesannya dihapus
  recorded_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- Tambahan 'video-penelepon': pesan boleh berformat video (sama dengan video-penelepon.sql).
alter table kenari.audio_messages drop constraint if exists audio_messages_mime_check;
alter table kenari.audio_messages add constraint audio_messages_mime_check
  check (mime ~ '^(audio/(webm|mp4|ogg|mpeg)|video/(webm|mp4))(;.*)?$');
create index if not exists audio_messages_event_time on kenari.audio_messages(event_id, recorded_at);
-- Tingkat Lanjut: beberapa telepon per acara (no. 84) dan kotak terpisah untuk orang tua mempelai (no. 87).
alter table kenari.audio_messages add column if not exists phone text check (phone is null or char_length(phone) between 1 and 40);
alter table kenari.audio_messages add column if not exists untuk text not null default 'pengantin' check (untuk in ('pengantin','orangtua'));
-- Tambahan berbayar 'foto-penelepon': kamera depan tablet memotret tamu saat mulai merekam (izin di layar tamu).
alter table kenari.audio_messages add column if not exists photo_r2_key text unique;
-- Tambahan 'pesan-jauh': tamu yang tidak datang merekam dari undangan digital (jauh/?e=&u=). 'telepon' = tablet di acara.
alter table kenari.audio_messages add column if not exists sumber text not null default 'telepon' check (sumber in ('telepon','jauh'));

-- Tiket unggah pesan-jauh: r2-sign mencatat setiap file yang ia izinkan untuk satu kode tamu. register_audio_jauh hanya
-- menerima file dari tiket milik kode tamu itu, jadi kode tamu tidak bisa mencatat file orang lain.
create table if not exists kenari.audio_jauh_tiket (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid not null references kenari.guests(id) on delete cascade,
  r2_key text not null unique,
  at timestamptz not null default now()
);
create index if not exists audio_jauh_tiket_guest on kenari.audio_jauh_tiket(guest_id, at);

-- Kunci dengar pengantin (link rahasia "kotak surat suara"). Hanya hash yang disimpan.
create table if not exists kenari.audio_listen_keys (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now()
);

-- Jejak aktivitas: kapan pesan dibuat, terkirim, didengar, disembunyikan, dihapus, dan oleh siapa (FITUR-200 no. 20 & 92).
create table if not exists kenari.audio_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  message_id uuid,                      -- tanpa FK: baris log tetap ada setelah pesannya dihapus
  action text not null check (action in ('dibuat','dikirim','didengar_tamu','kotak_dibuka','disembunyikan','ditampilkan','dihapus_tamu','dihapus_pemilik')),
  actor uuid,                           -- akun pemilik; null = tamu / perangkat / pengantin
  at timestamptz not null default now()
);
create index if not exists audio_log_event_time on kenari.audio_log(event_id, at desc);

-- ---------- Row Level Security ----------
alter table kenari.audio_messages    enable row level security;
alter table kenari.audio_listen_keys enable row level security;
alter table kenari.audio_log         enable row level security;
alter table kenari.audio_jauh_tiket  enable row level security;
revoke all on kenari.audio_messages, kenari.audio_listen_keys, kenari.audio_log, kenari.audio_jauh_tiket from anon;
revoke insert, update, delete on kenari.audio_jauh_tiket from authenticated;  -- hanya ditulis fungsi di bawah

-- Pemilik acara: dengarkan, sembunyikan (status = 'hidden'), atau hapus pesan acaranya sendiri.
drop policy if exists owner_audio_messages on kenari.audio_messages;
create policy owner_audio_messages on kenari.audio_messages for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_audio_listen_keys on kenari.audio_listen_keys;
create policy owner_audio_listen_keys on kenari.audio_listen_keys for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_audio_jauh_tiket on kenari.audio_jauh_tiket;
create policy owner_audio_jauh_tiket on kenari.audio_jauh_tiket for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_audio_log on kenari.audio_log;
create policy owner_audio_log on kenari.audio_log for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
revoke insert, update, delete on kenari.audio_log from authenticated;  -- log hanya ditulis fungsi di bawah
-- Pesan tidak pernah dihapus permanen dari browser (file R2 tidak ikut terhapus): pemilik memberi tanda hapus
-- (status 'hidden' + delete_requested_at); skrip Serah Terima yang membersihkan baris dan filenya.
revoke delete on kenari.audio_messages from authenticated;

-- ---------- Bantuan internal ----------
create or replace function kenari.audio__sha(p text) returns text language sql immutable
set search_path = kenari, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

create or replace function kenari.audio__key_ok(p_slug text, p_key text) returns boolean
language sql immutable set search_path = kenari as $$
  -- KONVENSI: events/<slug>/<produk>/<tahun-bulan-tanggal>/<id>.<ext> (id dibuat r2-sign, bukan id pesan)
  select p_key ~ ('^events/' || p_slug || '/telepon-pesan-suara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(weba|webm|m4a|mp4|ogg|mp3)$')
$$;

create or replace function kenari.audio__photo_key_ok(p_slug text, p_key text) returns boolean
language sql immutable set search_path = kenari as $$
  select p_key ~ ('^events/' || p_slug || '/telepon-pesan-suara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.jpg$')
$$;

create or replace function kenari.audio__log_trg() returns trigger
language plpgsql security definer set search_path = kenari as $$
begin
  if tg_op = 'INSERT' then
    insert into audio_log(event_id, message_id, action, actor) values (new.event_id, new.id, case when new.status = 'ready' then 'dikirim' else 'dibuat' end, auth.uid());
  elsif tg_op = 'UPDATE' and (old.status is distinct from new.status or (old.delete_requested_at is null and new.delete_requested_at is not null)) then
    insert into audio_log(event_id, message_id, action, actor) values (new.event_id, new.id,
      -- Tanda hapus: tamu (RPC, tanpa akun) atau pemilik (login). File R2-nya dihapus skrip Serah Terima.
      case when old.delete_requested_at is null and new.delete_requested_at is not null then (case when auth.uid() is null then 'dihapus_tamu' else 'dihapus_pemilik' end)
           when new.status = 'ready' and old.status = 'pending' then 'dikirim'
           when new.status = 'hidden' then 'disembunyikan'
           else 'ditampilkan' end, auth.uid());
  elsif tg_op = 'DELETE' then
    insert into audio_log(event_id, message_id, action, actor) select old.event_id, old.id, 'dihapus_pemilik', auth.uid()
    where exists (select 1 from events where id = old.event_id);  -- acara ikut terhapus: tidak perlu dicatat
  end if;
  return null;
end $$;
drop trigger if exists audio_messages_log on kenari.audio_messages;
create trigger audio_messages_log after insert or update or delete on kenari.audio_messages
  for each row execute function kenari.audio__log_trg();
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function kenari.audio__log_trg() from public, anon, authenticated;

-- ---------- Tablet telepon ----------
-- Cek kode perangkat saat kru memasang tablet (supaya salah ketik ketahuan sebelum tamu merekam).
create or replace function kenari.audio_device_ok(p_slug text, p_device_code text)
returns boolean language sql stable security definer set search_path = kenari, extensions as $$
  select device_event(p_slug, p_device_code, 'telepon-pesan-suara') is not null;
$$;

-- Catat pesan. Boleh dipanggil dua kali oleh antrean offline:
--   1) tanpa r2_key  → status 'pending' (QR sudah berlaku, halaman tamu: "sedang dikirim")
--   2) dengan r2_key → status 'ready'
-- Idempoten: mengirim ulang data yang sama tidak membuat baris ganda.
drop function if exists kenari.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz);  -- versi lama (10 parameter)
create or replace function kenari.register_audio(
  p_slug text, p_device_code text, p_id uuid, p_token text, p_r2_key text,
  p_duration numeric, p_mime text, p_guest_code text default null, p_guest_name text default null,
  p_recorded_at timestamptz default null, p_phone text default null, p_untuk text default 'pengantin')
returns text language plpgsql security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_guest uuid; v_gname text; v_name text; v_status text;
begin
  v_event := device_event(p_slug, p_device_code, 'telepon-pesan-suara');
  if v_event is null then raise exception 'Kode perangkat salah atau acara belum live'; end if;
  if char_length(coalesce(p_token, '')) not between 16 and 40 then raise exception 'Token dengar ulang tidak valid'; end if;
  if p_r2_key is not null and not audio__key_ok(p_slug, p_r2_key) then raise exception 'Lokasi file tidak valid'; end if;
  if p_guest_code is not null then
    select id, name into v_guest, v_gname from guests where event_id = v_event and code = lower(p_guest_code);
  end if;
  v_name := left(nullif(btrim(coalesce(v_gname, p_guest_name, '')), ''), 60);

  -- Batas kiriman (FITUR-200 no. 16): satu telepon wajar ≤ 1 pesan/menit (nada sambung + sapaan + rekam).
  -- Dihitung per menit REKAMAN, bukan per menit kirim, supaya antrean yang tertahan offline boleh dikirim sekaligus.
  perform pg_advisory_xact_lock(hashtext('audio:' || v_event::text));  -- KEAMANAN: permintaan paralel tidak melewati batas
  if not exists (select 1 from audio_messages where id = p_id) then
    if (select count(*) from audio_messages where event_id = v_event
          and date_trunc('minute', recorded_at) = date_trunc('minute', least(coalesce(p_recorded_at, now()), now()))) >= 10
       or (select count(*) from audio_messages where event_id = v_event) >= 3000 then
      raise exception 'Terlalu banyak pesan';
    end if;
  end if;

  insert into audio_messages(id, event_id, guest_id, guest_name, r2_key, duration, mime, share_hash, status, recorded_at, phone, untuk)
  values (p_id, v_event, v_guest, v_name, p_r2_key, round(p_duration, 1), p_mime, audio__sha(p_token),
          case when p_r2_key is null then 'pending' else 'ready' end,
          least(coalesce(p_recorded_at, now()), now()),
          left(nullif(btrim(coalesce(p_phone, '')), ''), 40),
          case when p_untuk = 'orangtua' then 'orangtua' else 'pengantin' end)
  on conflict (id) do update
    set r2_key = coalesce(audio_messages.r2_key, excluded.r2_key),
        status = case when audio_messages.status = 'pending' and excluded.r2_key is not null then 'ready' else audio_messages.status end
    where audio_messages.event_id = excluded.event_id and audio_messages.share_hash = excluded.share_hash
  returning status into v_status;
  if v_status is null then raise exception 'Id pesan sudah dipakai'; end if;
  return v_status;
end $$;

-- Foto penelepon: diunggah sesudah suaranya tercatat. Hanya tablet acara itu (kode perangkat) dan hanya untuk pesan
-- yang tokennya cocok. Sekali terisi tidak bisa ditimpa (kirim ulang antrean aman).
create or replace function kenari.register_audio_photo(p_slug text, p_device_code text, p_id uuid, p_token text, p_photo_r2_key text)
returns boolean language plpgsql security definer set search_path = kenari, extensions as $$
declare v_event uuid := device_event(p_slug, p_device_code, 'telepon-pesan-suara');
begin
  if v_event is null then raise exception 'Kode perangkat salah atau acara belum live'; end if;
  if not coalesce(audio__photo_key_ok(p_slug, p_photo_r2_key), false) then raise exception 'Lokasi foto tidak valid'; end if;
  update audio_messages set photo_r2_key = coalesce(photo_r2_key, p_photo_r2_key)
   where id = p_id and event_id = v_event and share_hash = audio__sha(p_token);
  if not found then raise exception 'Pesan tidak ditemukan'; end if;
  return true;
end $$;

-- ---------- Pesan dari jauh (tambahan 'pesan-jauh'): tanpa kode perangkat, kuncinya kode tamu undangan ----------
-- guest_id bila acara live, tambahan 'pesan-jauh' dibeli, dan kode tamu ada di acara itu; selain itu null.
create or replace function kenari.audio__jauh_ok(p_slug text, p_guest_code text)
returns uuid language sql stable security definer set search_path = kenari as $$
  select g.id from events e join guests g on g.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and g.code = lower(coalesce(p_guest_code, ''))
    and coalesce(e.config->'paket'->'telepon-pesan-suara'->'tambahan', '[]'::jsonb) ? 'pesan-jauh';
$$;

-- Dipanggil r2-sign (service role) SEBELUM memberi URL unggah. false = tolak (403).
-- Batas: 6 tiket per kode tamu, 3 per 10 menit, 1000 per acara (tiket = izin unggah, termasuk yang batal dipakai).
create or replace function kenari.audio_jauh_tiket_baru(p_slug text, p_guest_code text, p_r2_key text)
returns boolean language plpgsql security definer set search_path = kenari as $$
declare v_guest uuid := audio__jauh_ok(p_slug, p_guest_code); v_event uuid;
begin
  if v_guest is null or not coalesce(audio__key_ok(p_slug, p_r2_key), false) then return false; end if;
  select event_id into v_event from guests where id = v_guest;
  perform pg_advisory_xact_lock(hashtext('audio-jauh:' || v_event::text));  -- KEAMANAN: permintaan paralel tidak melewati batas
  if (select count(*) from audio_jauh_tiket where guest_id = v_guest) >= 6
     or (select count(*) from audio_jauh_tiket where guest_id = v_guest and at > now() - interval '10 minutes') >= 3
     or (select count(*) from audio_jauh_tiket where event_id = v_event) >= 1000 then
    return false;
  end if;
  insert into audio_jauh_tiket(event_id, guest_id, r2_key) values (v_event, v_guest, p_r2_key) on conflict (r2_key) do nothing;
  return found;
end $$;

-- Catat pesan dari jauh. p_website = jebakan bot (kolom tersembunyi): terisi → pura-pura berhasil, tidak disimpan.
-- Maksimal 2 pesan per kode tamu dan 500 per acara (hanya id baru; kirim ulang id yang sama aman).
create or replace function kenari.register_audio_jauh(
  p_slug text, p_guest_code text, p_id uuid, p_token text, p_r2_key text, p_duration numeric, p_mime text,
  p_guest_name text default null, p_website text default null)
returns text language plpgsql security definer set search_path = kenari, extensions as $$
declare v_guest uuid; v_event uuid; v_gname text; v_max numeric; v_status text;
begin
  if nullif(btrim(coalesce(p_website, '')), '') is not null then return 'ready'; end if;
  v_guest := audio__jauh_ok(p_slug, p_guest_code);
  if v_guest is null then raise exception 'Link undangan tidak berlaku untuk pesan suara'; end if;
  select g.event_id, g.name, coalesce((e.config->'audio_guestbook'->>'max_seconds')::numeric, 60)
    into v_event, v_gname, v_max from guests g join events e on e.id = g.event_id where g.id = v_guest;
  if char_length(coalesce(p_token, '')) not between 16 and 40 then raise exception 'Token dengar ulang tidak valid'; end if;
  if not exists (select 1 from audio_jauh_tiket where r2_key = p_r2_key and guest_id = v_guest) then raise exception 'Lokasi file tidak valid'; end if;
  if coalesce(p_duration, 0) <= 0 or p_duration > v_max + 3 then raise exception 'Durasi pesan tidak valid'; end if;
  perform pg_advisory_xact_lock(hashtext('audio-jauh:' || v_event::text));  -- KEAMANAN: permintaan paralel tidak melewati batas
  if not exists (select 1 from audio_messages where id = p_id) then
    if (select count(*) from audio_messages where guest_id = v_guest and sumber = 'jauh') >= 2 then raise exception 'Batas pesan untuk undangan ini sudah tercapai'; end if;
    if (select count(*) from audio_messages where event_id = v_event and sumber = 'jauh') >= 500 then raise exception 'Terlalu banyak pesan'; end if;
  end if;
  insert into audio_messages(id, event_id, guest_id, guest_name, r2_key, duration, mime, share_hash, status, recorded_at, sumber)
  values (p_id, v_event, v_guest, left(nullif(btrim(coalesce(v_gname, p_guest_name, '')), ''), 60), p_r2_key, round(p_duration, 1), p_mime,
          audio__sha(p_token), 'ready', now(), 'jauh')
  on conflict (id) do update set status = audio_messages.status
    where audio_messages.event_id = excluded.event_id and audio_messages.share_hash = excluded.share_hash and audio_messages.sumber = 'jauh'
  returning status into v_status;
  if v_status is null then raise exception 'Id pesan sudah dipakai'; end if;
  return v_status;
end $$;

-- ---------- Tamu: halaman dengar ulang (dari QR) ----------
-- 'dikirim' = belum terunggah (atau token salah; sengaja tidak dibedakan). Hanya pesan milik token itu.
create or replace function kenari.get_my_message(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare m audio_messages; e events;
begin
  if char_length(coalesce(p_token, '')) between 16 and 40 then
    select * into m from audio_messages where share_hash = audio__sha(p_token);
  end if;
  if m.id is null then return jsonb_build_object('status', 'dikirim'); end if;
  select * into e from events where id = m.event_id;
  if m.status = 'hidden' then return jsonb_build_object('status', 'dihapus'); end if;
  if m.status = 'pending' then
    return jsonb_build_object('status', 'dikirim', 'names', e.config->'names', 'style', e.style, 'theme', coalesce(e.config->'theme', '{}'::jsonb), 'kredit', e.config->'kredit');
  end if;
  insert into audio_log(event_id, message_id, action) values (m.event_id, m.id, 'didengar_tamu');
  return jsonb_build_object('status', 'ada', 'slug', e.slug, 'r2_key', m.r2_key, 'mime', m.mime, 'duration', m.duration,
    'guest_name', m.guest_name, 'recorded_at', m.recorded_at,
    'names', e.config->'names', 'style', e.style, 'theme', coalesce(e.config->'theme', '{}'::jsonb), 'kredit', e.config->'kredit');
end $$;

-- Tamu minta pesannya dihapus: langsung disembunyikan; file dihapus dari R2 oleh pembersihan pemilik.
create or replace function kenari.delete_my_message(p_token text)
returns boolean language plpgsql security definer set search_path = kenari as $$
begin
  update audio_messages set status = 'hidden', delete_requested_at = now()
   where char_length(coalesce(p_token, '')) between 16 and 40 and share_hash = audio__sha(p_token) and status <> 'hidden';
  return found;
end $$;

-- ---------- Pemilik ----------
-- Buat (atau ganti) kunci dengar pengantin. Kunci asli hanya tampil sekali; kunci lama langsung tidak berlaku.
create or replace function kenari.audio_new_listen_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_key text;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_key := encode(gen_random_bytes(16), 'hex');   -- 32 karakter: muat di batas kode r2-sign (6–40)
  insert into audio_listen_keys(event_id, key_hash) values (v_event, audio__sha(v_key))
  on conflict (event_id) do update set key_hash = excluded.key_hash, created_at = now();
  return v_key;
end $$;

-- ---------- Pengantin: kotak surat suara (link rahasia) ----------
create or replace function kenari.audio__event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = kenari as $$
  select e.id from events e join audio_listen_keys k on k.event_id = e.id
  where e.slug = p_slug and char_length(coalesce(p_key, '')) between 6 and 40 and k.key_hash = audio__sha(p_key);
$$;

create or replace function kenari.audio_inbox(p_slug text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := audio__event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Link dengar salah'; end if;
  insert into audio_log(event_id, action) values (v_event, 'kotak_dibuka');
  return (select jsonb_build_object('names', e.config->'names', 'style', e.style, 'theme', coalesce(e.config->'theme', '{}'::jsonb), 'kredit', e.config->'kredit',
           'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'guest_name', m.guest_name, 'r2_key', m.r2_key,
                                   'mime', m.mime, 'duration', m.duration, 'recorded_at', m.recorded_at,
                                   'phone', m.phone, 'untuk', m.untuk, 'photo_r2_key', m.photo_r2_key, 'sumber', m.sumber) order by m.recorded_at)
                                 from audio_messages m where m.event_id = v_event and m.status = 'ready'), '[]'::jsonb))
          from events e where e.id = v_event);
end $$;

-- ---------- Izin lihat untuk Edge Function r2-sign (dipanggil dengan service role) ----------
-- p_key = kunci dengar pengantin (semua pesan 'ready' acara itu) ATAU token dengar ulang tamu (hanya file pesannya sendiri).
-- p_files wajib dicek di sini: token tamu tidak boleh membuka file tamu lain di folder acara yang sama.
create or replace function kenari.audio_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = kenari as $$
  with k as (select audio__event_by_key(p_slug, p_key) as ev)
  select cardinality(coalesce(p_files, '{}')) > 0 and (
    -- pengantin: setiap file harus pesan 'ready' di acara itu
    ((select ev from k) is not null and not exists (
       select 1 from unnest(p_files) f
       where not exists (select 1 from audio_messages m where m.event_id = (select ev from k) and f in (m.r2_key, m.photo_r2_key) and m.status = 'ready')))
    or
    -- tamu: tepat satu file (suara atau fotonya), milik token itu
    (cardinality(p_files) = 1 and exists (
       select 1 from audio_messages m join events e on e.id = m.event_id
       where e.slug = p_slug and p_files[1] in (m.r2_key, m.photo_r2_key) and m.status = 'ready'
         and char_length(coalesce(p_key, '')) between 16 and 40 and m.share_hash = audio__sha(p_key))));
$$;

-- ---------- Hak akses fungsi ----------
revoke all on function kenari.audio__sha(text), kenari.audio__key_ok(text,text), kenari.audio__photo_key_ok(text,text),
  kenari.register_audio_photo(text,text,uuid,text,text),
  kenari.audio__jauh_ok(text,text), kenari.audio_jauh_tiket_baru(text,text,text),
  kenari.register_audio_jauh(text,text,uuid,text,text,numeric,text,text,text),
  kenari.audio__event_by_key(text,text), kenari.audio_boleh_lihat(text,text,text[]),
  kenari.audio_new_listen_key(text),
  kenari.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz,text,text),
  kenari.get_my_message(text), kenari.delete_my_message(text), kenari.audio_inbox(text,text),
  kenari.audio_device_ok(text,text)
  from public, anon, authenticated;
grant execute on function kenari.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz,text,text),
  kenari.register_audio_photo(text,text,uuid,text,text),
  kenari.register_audio_jauh(text,text,uuid,text,text,numeric,text,text,text),
  kenari.get_my_message(text), kenari.delete_my_message(text), kenari.audio_inbox(text,text),
  kenari.audio_device_ok(text,text) to anon, authenticated;
grant execute on function kenari.audio_new_listen_key(text) to authenticated;
grant execute on function kenari.audio_boleh_lihat(text,text,text[]) to service_role;   -- hanya r2-sign
grant execute on function kenari.audio_jauh_tiket_baru(text,text,text) to service_role; -- hanya r2-sign (jalur PUT kode tamu)


-- ===================== QR Digicam (produk/qr-digicam/supabase/digicam.sql)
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

create table if not exists kenari.digicam_photos (
  id uuid primary key,                                   -- sama dengan nama file di R2 (dibuat r2-sign)
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_session text not null check (guest_session ~ '^[0-9a-f]{64}$'),   -- sha256 sesi tamu, bukan aslinya
  r2_key text not null unique,
  hidden boolean not null default false,                 -- disembunyikan dari TV & album
  approved boolean not null default true,                -- false = menunggu persetujuan (bila acara memakai approval)
  created_at timestamptz not null default now(),
  shown_at timestamptz not null default now()            -- kapan foto mulai boleh tampil (diperbarui saat disetujui)
);
alter table kenari.digicam_photos add column if not exists delete_requested_at timestamptz;  -- tamu minta hapus (UU PDP)
alter table kenari.digicam_photos add column if not exists table_label text check (char_length(table_label) <= 40);  -- meja dari QR (&meja=)
alter table kenari.digicam_photos add column if not exists mission text check (char_length(mission) <= 120);        -- misi foto saat dijepret
create index if not exists digicam_photos_event_time on kenari.digicam_photos(event_id, shown_at desc);
create index if not exists digicam_photos_session on kenari.digicam_photos(event_id, guest_session);

-- Kode moderasi untuk pengantin/kru (album acara + moderasi), satu per acara. Yang disimpan hanya hash-nya.
create table if not exists kenari.digicam_keys (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);

-- Log aktivitas: siapa menyembunyikan/menampilkan/menyetujui foto apa, dan kapan.
create table if not exists kenari.digicam_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  photo_id uuid references kenari.digicam_photos(id) on delete set null,
  action text not null,
  actor text not null,                                   -- 'pemilik' | 'kode moderasi' | 'tamu'
  at timestamptz not null default now()
);
create index if not exists digicam_log_event on kenari.digicam_log(event_id, at desc);

-- ---------- Row Level Security ----------
alter table kenari.digicam_photos enable row level security;
alter table kenari.digicam_keys enable row level security;
alter table kenari.digicam_log enable row level security;
revoke all on kenari.digicam_photos, kenari.digicam_keys, kenari.digicam_log from anon;
drop policy if exists owner_digicam_log on kenari.digicam_log;
create policy owner_digicam_log on kenari.digicam_log for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
-- digicam_keys tanpa policy: pemilik pun tidak membaca hash; kode dibuat lewat digicam_new_key.

drop policy if exists owner_digicam_photos on kenari.digicam_photos;
create policy owner_digicam_photos on kenari.digicam_photos for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- Foto yang baru disetujui ikut terambil TV berikutnya (TV mengambil berdasarkan shown_at, bukan created_at).
create or replace function kenari.digicam__shown() returns trigger language plpgsql set search_path = kenari as $$
begin
  if new.approved and not new.hidden and (not old.approved or old.hidden) then new.shown_at := now(); end if;
  return new;
end $$;
drop trigger if exists digicam_photos_shown on kenari.digicam_photos;
create trigger digicam_photos_shown before update of approved, hidden on kenari.digicam_photos
  for each row execute function kenari.digicam__shown();

-- Setiap perubahan tampil/sembunyi/setuju tercatat. Pelakunya diisi fungsi yang mengubah (bawaan: pemilik lewat RLS).
create or replace function kenari.digicam__catat() returns trigger language plpgsql security definer set search_path = kenari as $$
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
drop trigger if exists digicam_photos_catat on kenari.digicam_photos;
create trigger digicam_photos_catat after update of hidden, approved on kenari.digicam_photos
  for each row execute function kenari.digicam__catat();

-- ---------- Bantuan internal ----------
create or replace function kenari.digicam__paket(p_config jsonb) returns text language sql immutable set search_path = kenari as $$
  select case when p_config #>> '{paket,qr-digicam,pilihan}' in ('album', 'album-tv') then p_config #>> '{paket,qr-digicam,pilihan}' end
$$;

create or replace function kenari.digicam__session(p text) returns text language sql immutable
set search_path = kenari, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

-- ---------- Tamu ----------
-- Catat satu jepretan setelah filenya masuk R2. Mengembalikan hitungan jatah sesi ini: {"used": 3, "shots": 24}.
-- p_table / p_mission opsional (label meja dari QR, misi foto). Versi 4 argumen lama dibuang supaya tidak ambigu.
drop function if exists kenari.register_photo(text, text, text, text);
create or replace function kenari.register_photo(p_slug text, p_code text, p_session text, p_r2_key text,
  p_table text default null, p_mission text default null)
returns jsonb language plpgsql volatile security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.get_slideshow(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = kenari as $$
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
create or replace function kenari.digicam_minta_hapus(p_slug text, p_code text, p_session text)
returns int language plpgsql volatile security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.digicam_new_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(15), 'base64'), '+/=01lIoO', ''), 1, 10));
  insert into digicam_keys(event_id, code_hash) values (v_event, crypt(v_code, gen_salt('bf')))
  on conflict (event_id) do update set code_hash = excluded.code_hash, created_at = now();
  return v_code;
end $$;

create or replace function kenari.digicam__event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = kenari, extensions as $$
  select e.id from events e join digicam_keys k on k.event_id = e.id
  where e.slug = p_slug and char_length(coalesce(p_key, '')) between 6 and 40 and k.code_hash = crypt(lower(p_key), k.code_hash);
$$;

-- Semua foto acara (termasuk yang disembunyikan/menunggu), terbaru dulu, plus 50 log terakhir.
create or replace function kenari.digicam_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = kenari as $$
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

create or replace function kenari.digicam_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = kenari as $$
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
create or replace function kenari.digicam_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := digicam__event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{digicam}', coalesce(config->'digicam', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
end $$;

-- Untuk Edge Function r2-sign (GET): boleh membuat URL lihat sementara bila kode QR acara cocok
-- dan SEMUA file yang diminta adalah foto acara ini yang sedang tampil (tidak disembunyikan, sudah disetujui).
-- Dipakai slideshow TV dan album acara. Hanya service_role.
create or replace function kenari.digicam_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = kenari, extensions as $$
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
revoke all on function kenari.digicam__session(text), kenari.digicam__shown(), kenari.digicam__paket(jsonb), kenari.register_photo(text,text,text,text,text,text),
  kenari.get_slideshow(text,timestamptz), kenari.digicam_boleh_lihat(text,text,text[]),
  kenari.digicam_minta_hapus(text,text,text), kenari.digicam__catat(), kenari.digicam_new_key(text), kenari.digicam__event_by_key(text,text),
  kenari.digicam_mod_list(text,text), kenari.digicam_mod_set(text,text,uuid,text), kenari.digicam_mod_approval(text,text,boolean)
  from public, anon, authenticated;
grant execute on function kenari.digicam_new_key(text) to authenticated;
grant execute on function kenari.digicam_mod_list(text,text), kenari.digicam_mod_set(text,text,uuid,text),
  kenari.digicam_mod_approval(text,text,boolean) to anon, authenticated;
grant execute on function kenari.register_photo(text,text,text,text,text,text), kenari.get_slideshow(text,timestamptz),
  kenari.digicam_minta_hapus(text,text,text) to anon, authenticated;
grant execute on function kenari.digicam_boleh_lihat(text,text,text[]) to service_role;   -- untuk Edge Function r2-sign


-- ===================== Lagu Acara (Virtual Vinyl Player) (produk/vinyl-player/supabase/vinyl.sql)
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

create table if not exists kenari.vinyl_tracks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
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
create index if not exists vinyl_tracks_event_pos on kenari.vinyl_tracks(event_id, position);

-- Satu baris per acara. Hanya ditulis saat keadaan berubah (putar/jeda/ganti/geser/volume), bukan tiap detik.
create table if not exists kenari.vinyl_room_state (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  version bigint not null default 0,
  status text not null default 'stopped' check (status in ('stopped','playing','paused')),
  track_id uuid references kenari.vinyl_tracks(id) on delete set null,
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
create table if not exists kenari.vinyl_commands_seen (
  cmd_id uuid primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists vinyl_commands_seen_at on kenari.vinyl_commands_seen(at);

-- ---------- Row Level Security ----------
alter table kenari.vinyl_tracks        enable row level security;
alter table kenari.vinyl_room_state    enable row level security;
alter table kenari.vinyl_commands_seen enable row level security;
revoke all on kenari.vinyl_tracks, kenari.vinyl_room_state, kenari.vinyl_commands_seen from anon;
revoke all on kenari.vinyl_commands_seen from authenticated;
revoke insert, update, delete on kenari.vinyl_tracks from authenticated;  -- lagu masuk lewat vinyl_track_add
-- Pemilik hanya boleh mengubah isian ini (bukan r2_key/event_id): judul, tampil di tamu, momen, status hak, urutan, sembunyikan.
grant update (title, artist, guest_visible, moment, rights_class, attested_at, position, hidden) on kenari.vinyl_tracks to authenticated;
revoke insert, update, delete on kenari.vinyl_room_state from authenticated;  -- keadaan hanya lewat fungsi

drop policy if exists owner_vinyl_tracks on kenari.vinyl_tracks;
create policy owner_vinyl_tracks on kenari.vinyl_tracks for all to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_vinyl_room_state on kenari.vinyl_room_state;
create policy owner_vinyl_room_state on kenari.vinyl_room_state for select to authenticated
  using (exists (select 1 from kenari.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Bantuan internal ----------
create or replace function kenari.vinyl__aktif(p_config jsonb) returns boolean language sql immutable set search_path = kenari as $$
  select coalesce(p_config -> 'paket' ? 'vinyl-player', false)
$$;
create or replace function kenari.vinyl__venue(p_class text) returns boolean language sql immutable set search_path = kenari as $$
  select p_class in ('private_event','commercial_licensed','original_artist_owned','royalty_free_certified')
$$;
-- Link tamu: lagu milik sendiri / bebas royalti selalu; lagu umum (private_event) hanya selama acara + masa kenangan.
create or replace function kenari.vinyl__publik(p_class text) returns boolean language sql immutable set search_path = kenari as $$
  select p_class in ('private_event','original_artist_owned','royalty_free_certified')
$$;
create or replace function kenari.vinyl__fase(p_config jsonb) returns text language sql stable set search_path = kenari as $$
  select case
    when (p_config #>> '{vinyl,kenangan_sampai}') is not null and now() > (p_config #>> '{vinyl,kenangan_sampai}')::timestamptz then 'ended'
    when (p_config #>> '{vinyl,selesai}') is not null and now() > (p_config #>> '{vinyl,selesai}')::timestamptz then 'keepsake'
    else 'live' end
$$;
create or replace function kenari.vinyl__sha(p text) returns text language sql immutable
set search_path = kenari, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;
create or replace function kenari.vinyl__key_ok(p_slug text, p_key text, p_ext text) returns boolean language sql immutable set search_path = kenari as $$
  select p_key ~ ('^events/' || p_slug || '/vinyl-player/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(' || p_ext || ')$')
$$;

-- Perangkat (kode perangkat bersama) + paket aktif → id acara.
create or replace function kenari.vinyl__event(p_slug text, p_code text) returns uuid
language sql stable security definer set search_path = kenari, extensions as $$
  select e.id from events e where e.id = device_event(p_slug, p_code, 'vinyl-player') and vinyl__aktif(e.config)
$$;

create or replace function kenari.vinyl__posisi(s kenari.vinyl_room_state) returns int language sql stable set search_path = kenari as $$
  select greatest(0, case when s.status = 'playing' and s.started_at is not null
    then s.offset_ms + (extract(epoch from (clock_timestamp() - s.started_at)) * 1000)::int else s.offset_ms end)
$$;

create or replace function kenari.vinyl__lagu(t kenari.vinyl_tracks) returns jsonb language sql stable set search_path = kenari as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'duration_ms', t.duration_ms,
    'moment', t.moment, 'r2_key', t.r2_key, 'cover_key', t.cover_key)
$$;

-- Keadaan ruang + daftar putar acara, untuk pemutar dan remote.
create or replace function kenari.vinyl__paket_keadaan(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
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

create or replace function kenari.vinyl__pastikan_ruang(p_event uuid) returns void language sql security definer set search_path = kenari as $$
  insert into vinyl_room_state(event_id) values (p_event) on conflict do nothing
$$;

-- ---------- Perangkat: pemutar & remote ----------
create or replace function kenari.vinyl_device_ok(p_slug text, p_code text) returns boolean
language sql stable security definer set search_path = kenari, extensions as $$
  select vinyl__event(p_slug, p_code) is not null
$$;

-- p_host = true: pemanggil adalah pemutar; detaknya menandai pemutar online.
create or replace function kenari.vinyl_state(p_slug text, p_code text, p_host boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  perform vinyl__pastikan_ruang(v_event);
  if p_host then update vinyl_room_state set host_seen_at = clock_timestamp() where event_id = v_event; end if;
  return vinyl__paket_keadaan(v_event);
end $$;

create or replace function kenari.vinyl_track_exists(p_slug text, p_code text, p_sha256 text) returns jsonb
language plpgsql stable security definer set search_path = kenari, extensions as $$
declare v_event uuid; t vinyl_tracks;
begin
  v_event := vinyl__event(p_slug, p_code);
  if v_event is null then raise exception 'Kode perangkat salah atau Lagu Acara belum aktif'; end if;
  select * into t from vinyl_tracks where event_id = v_event and sha256 = lower(p_sha256);
  return case when t.id is null then null else vinyl__lagu(t) end;
end $$;

-- Catat lagu setelah file terunggah ke R2. Lagu yang sama (sha256) tidak dicatat dua kali. Maks 40 lagu per acara.
create or replace function kenari.vinyl_track_add(p_slug text, p_code text, p_r2_key text, p_cover_key text, p_title text,
  p_artist text, p_duration_ms int, p_mime text, p_bytes int, p_sha256 text, p_rights_class text, p_attest boolean)
returns jsonb language plpgsql volatile security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.vinyl_command(p_slug text, p_code text, p_cmd text, p_payload jsonb, p_expected bigint, p_cmd_id uuid, p_label text default 'Remote')
returns jsonb language plpgsql volatile security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.vinyl_host(p_slug text, p_code text, p_type text, p_version bigint default null,
  p_track_id uuid default null, p_status text default null, p_position_ms int default null)
returns jsonb language plpgsql volatile security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.vinyl_lock(p_slug text, p_locked boolean) returns void
language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  perform vinyl__pastikan_ruang(v_event);
  update vinyl_room_state set locked = coalesce(p_locked, false), version = version + 1, updated_by = 'penyelenggara', updated_at = clock_timestamp() where event_id = v_event;
end $$;

create or replace function kenari.vinyl_listen_key_new(p_slug text) returns text
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v_event uuid; v_key text;
begin
  select id into v_event from events where slug = p_slug and owner = kenari.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_key := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 10));
  perform vinyl__pastikan_ruang(v_event);
  update vinyl_room_state set listen_key_hash = vinyl__sha(v_key) where event_id = v_event;
  return v_key;
end $$;

-- ---------- Tamu ----------
create or replace function kenari.vinyl__event_by_listen(p_slug text, p_key text) returns uuid
language sql stable security definer set search_path = kenari, extensions as $$
  select e.id from events e join vinyl_room_state s on s.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and vinyl__aktif(e.config)
    and char_length(coalesce(p_key, '')) between 6 and 40 and s.listen_key_hash = vinyl__sha(lower(p_key))
$$;

create or replace function kenari.vinyl_public(p_slug text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = kenari, extensions as $$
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
create or replace function kenari.vinyl_boleh_lihat(p_slug text, p_key text, p_files text[]) returns boolean
language sql stable security definer set search_path = kenari, extensions as $$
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
revoke all on function kenari.vinyl__aktif(jsonb), kenari.vinyl__venue(text), kenari.vinyl__publik(text), kenari.vinyl__fase(jsonb),
  kenari.vinyl__sha(text), kenari.vinyl__key_ok(text,text,text), kenari.vinyl__event(text,text), kenari.vinyl__posisi(kenari.vinyl_room_state),
  kenari.vinyl__lagu(kenari.vinyl_tracks), kenari.vinyl__paket_keadaan(uuid), kenari.vinyl__pastikan_ruang(uuid), kenari.vinyl__event_by_listen(text,text),
  kenari.vinyl_device_ok(text,text), kenari.vinyl_state(text,text,boolean), kenari.vinyl_track_exists(text,text,text),
  kenari.vinyl_track_add(text,text,text,text,text,text,int,text,int,text,text,boolean),
  kenari.vinyl_command(text,text,text,jsonb,bigint,uuid,text), kenari.vinyl_host(text,text,text,bigint,uuid,text,int),
  kenari.vinyl_lock(text,boolean), kenari.vinyl_listen_key_new(text), kenari.vinyl_public(text,text), kenari.vinyl_boleh_lihat(text,text,text[])
  from public, anon, authenticated;
grant execute on function kenari.vinyl_device_ok(text,text), kenari.vinyl_state(text,text,boolean), kenari.vinyl_track_exists(text,text,text),
  kenari.vinyl_track_add(text,text,text,text,text,text,int,text,int,text,text,boolean),
  kenari.vinyl_command(text,text,text,jsonb,bigint,uuid,text), kenari.vinyl_host(text,text,text,bigint,uuid,text,int),
  kenari.vinyl_public(text,text) to anon, authenticated;
grant execute on function kenari.vinyl_lock(text,boolean), kenari.vinyl_listen_key_new(text) to authenticated;
grant execute on function kenari.vinyl_boleh_lihat(text,text,text[]) to service_role;   -- untuk Edge Function r2-sign


-- ===================== Cek Barang Rutin (produk/cek-barang/supabase/cek-barang.sql)
-- Cek Barang Rutin · Atelier Dua Kenari
-- Kru mengecek isi tiap tas/kotak alat (Ada / Rusak / Hilang) lalu memotret isinya; pemilik membandingkan dengan foto patokan.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh events + is_pemilik).
-- Supabase > SQL Editor > tempel > Run. Aman diulang. Tidak menghapus tabel atau data. Batalkan: BATAL-cek-barang.sql.
-- Daftar barang awal diisi sebagai DRAF (lihat bagian Draf di bawah); pemilik mengoreksinya di produk/cek-barang/pemilik.html.
-- Kru TIDAK punya akun: pemilik membuat kode kru (satu per orang). Nama kru disimpan di database, bukan di kode.

create extension if not exists pgcrypto with schema extensions;

-- ---------- Tabel ----------
create table if not exists kenari.cb_tas (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (char_length(btrim(nama)) between 1 and 60),
  tempat text not null default '' check (char_length(tempat) <= 80),        -- di mana tas disimpan
  urut int not null default 0,
  foto_patokan text check (foto_patokan ~ '^patokan/[0-9a-f-]{36}-[0-9]{1,15}\.jpg$'),
  arsip boolean not null default false,                                      -- tidak dihapus, cukup diarsipkan
  dibuat timestamptz not null default now()
);
create table if not exists kenari.cb_barang (
  id uuid primary key default gen_random_uuid(),
  tas_id uuid not null references kenari.cb_tas(id),
  nama text not null check (char_length(btrim(nama)) between 1 and 80),
  jumlah int not null default 1 check (jumlah between 1 and 999),
  catatan text not null default '' check (char_length(catatan) <= 200),
  urut int not null default 0,
  arsip boolean not null default false,
  dibuat timestamptz not null default now()
);
-- Kapan cek dilakukan. harian = wajib tiap hari; tidak harian = wajib di hari yang ada acaranya.
create table if not exists kenari.cb_jadwal (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (char_length(btrim(nama)) between 1 and 40),
  harian boolean not null default false,
  urut int not null default 0,
  aktif boolean not null default true
);
create table if not exists kenari.cb_kru (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (char_length(btrim(nama)) between 1 and 40),
  kode_hash text not null,
  aktif boolean not null default true,
  dibuat timestamptz not null default now()
);
-- Folder unggah sementara untuk kru (kru tidak login, jadi izin unggah lewat token acak berumur pendek).
create table if not exists kenari.cb_unggah (
  token text primary key check (token ~ '^t[0-9a-f]{32}$'),
  kru_id uuid not null references kenari.cb_kru(id),
  sampai timestamptz not null
);
create table if not exists kenari.cb_cek (
  id uuid primary key,                                  -- dibuat HP: kirim ulang tidak membuat cek dobel
  tas_id uuid not null references kenari.cb_tas(id),
  jadwal_id uuid references kenari.cb_jadwal(id),
  jadwal_nama text not null default '',
  event_id uuid references kenari.events(id) on delete set null,
  oleh_nama text not null,
  oleh_kru uuid references kenari.cb_kru(id),
  oleh_user uuid,
  foto text not null unique,
  catatan text not null default '' check (char_length(catatan) <= 300),
  waktu timestamptz not null default now(),             -- jam SERVER saat cek diterima
  waktu_hp timestamptz                                  -- jam di HP saat dicek (keterangan saja; HP bisa salah jam)
);
create index if not exists cb_cek_waktu on kenari.cb_cek (waktu desc);
create index if not exists cb_cek_tas on kenari.cb_cek (tas_id, waktu desc);
create table if not exists kenari.cb_cek_baris (
  cek_id uuid not null references kenari.cb_cek(id),
  barang_id uuid not null references kenari.cb_barang(id),
  nama text not null,                                   -- salinan nama & jumlah saat dicek
  jumlah int not null,
  ada int not null,
  status text not null check (status in ('ada','rusak','hilang','belum')),
  catatan text not null default '' check (char_length(catatan) <= 200),
  foto text unique,
  primary key (cek_id, barang_id)
);
create index if not exists cb_cek_baris_barang on kenari.cb_cek_baris (barang_id);

-- Jadwal bawaan (keputusan pemilik). Hanya diisi kalau belum ada jadwal sama sekali; pemilik bisa mengubahnya.
insert into kenari.cb_jadwal (nama, harian, urut)
select v.nama, false, v.urut from (values ('Sebelum berangkat', 1), ('Setelah pulang acara', 2)) v(nama, urut)
where not exists (select 1 from kenari.cb_jadwal);

-- ---------- Draf daftar barang awal (Atelier Dua Kenari, dari FITUR-200-TAHAP-2 #88 dan alat iPadBooth / Buku Tamu / Telepon) ----------
-- Aturan pemilik (4 Des 2026, lewat chat PUSAT): Claude mengisi draf supaya pemilik tinggal mengoreksi di layar Atur.
-- Semua tas bertanda "(draf)" dan barangnya "draf, cek ulang". Hanya diisi kalau belum ada tas sama sekali.
-- Foto patokan sengaja kosong sampai ada foto asli. Yang salah: ubah atau Arsipkan di layar Atur.
do $$
declare t uuid;
begin
  if exists (select 1 from kenari.cb_tas) then return; end if;
    insert into kenari.cb_tas (nama, tempat, urut) values ('(draf) Tas iPadBooth', '', 0) returning id into t;
    insert into kenari.cb_barang (tas_id, nama, jumlah, catatan, urut) select t, v.n, v.j, v.c, row_number() over () from (values ('iPad',1,'draf, cek ulang'),('Charger iPad',1,'draf, cek ulang'),('Tripod / stand iPad',1,'draf, cek ulang'),('Ring light',1,'draf, cek ulang'),('Powerbank',1,'draf, cek ulang'),('Kabel roll panjang',1,'draf, cek ulang')) v(n, j, c);
    insert into kenari.cb_tas (nama, tempat, urut) values ('(draf) Kotak printer foto', '', 1) returning id into t;
    insert into kenari.cb_barang (tas_id, nama, jumlah, catatan, urut) select t, v.n, v.j, v.c, row_number() over () from (values ('Printer foto',1,'draf, cek ulang'),('Kertas foto (pak)',1,'draf, cek ulang'),('Tinta / ribbon',1,'draf, cek ulang'),('Kabel daya printer',1,'draf, cek ulang')) v(n, j, c);
    insert into kenari.cb_tas (nama, tempat, urut) values ('(draf) Tas layar TV', '', 2) returning id into t;
    insert into kenari.cb_barang (tas_id, nama, jumlah, catatan, urut) select t, v.n, v.j, v.c, row_number() over () from (values ('TV layar galeri',1,'draf, cek ulang'),('Kabel HDMI',1,'draf, cek ulang'),('Stand TV',1,'draf, cek ulang'),('Remote TV',1,'draf, cek ulang')) v(n, j, c);
    insert into kenari.cb_tas (nama, tempat, urut) values ('(draf) Kotak Telepon Pesan Suara', '', 3) returning id into t;
    insert into kenari.cb_barang (tas_id, nama, jumlah, catatan, urut) select t, v.n, v.j, v.c, row_number() over () from (values ('Gagang telepon',1,'draf, cek ulang'),('Kabel / charger telepon',1,'draf, cek ulang')) v(n, j, c);
    insert into kenari.cb_tas (nama, tempat, urut) values ('(draf) Kotak Buku Tamu & Digicam', '', 4) returning id into t;
    insert into kenari.cb_barang (tas_id, nama, jumlah, catatan, urut) select t, v.n, v.j, v.c, row_number() over () from (values ('Tablet meja tamu',1,'draf, cek ulang'),('Stand tablet',1,'draf, cek ulang'),('Papan QR meja',1,'draf, cek ulang'),('Lampu',1,'draf, cek ulang')) v(n, j, c);
end $$;

-- ---------- Hak akses ----------
alter table kenari.cb_tas enable row level security;
alter table kenari.cb_barang enable row level security;
alter table kenari.cb_jadwal enable row level security;
alter table kenari.cb_kru enable row level security;
alter table kenari.cb_unggah enable row level security;
alter table kenari.cb_cek enable row level security;
alter table kenari.cb_cek_baris enable row level security;
revoke all on kenari.cb_tas, kenari.cb_barang, kenari.cb_jadwal, kenari.cb_kru, kenari.cb_unggah, kenari.cb_cek, kenari.cb_cek_baris from public, anon, authenticated;
-- Pemilik: atur tas, barang, jadwal langsung (tanpa hak hapus: barang diarsipkan). Riwayat cek hanya dibaca.
grant select, insert, update on kenari.cb_tas, kenari.cb_barang, kenari.cb_jadwal to authenticated;
grant select on kenari.cb_cek, kenari.cb_cek_baris to authenticated;
grant select (id, nama, aktif, dibuat), update (nama, aktif) on kenari.cb_kru to authenticated;
do $$
declare t text;
begin
  foreach t in array array['cb_tas','cb_barang','cb_jadwal','cb_kru','cb_cek','cb_cek_baris'] loop
    execute format('drop policy if exists cb_pemilik on kenari.%I', t);
    execute format('create policy cb_pemilik on kenari.%I for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik())', t);
  end loop;
end $$;
-- Kru (anon) tidak menyentuh tabel sama sekali: hanya lewat fungsi di bawah, yang memeriksa kode kru.

-- ---------- Internal ----------
create or replace function kenari.cb__kru(p_kode text) returns uuid
language sql stable security definer set search_path = kenari, extensions as $$
  select k.id from cb_kru k
  where k.aktif and char_length(coalesce(p_kode, '')) between 6 and 40
    and k.kode_hash = crypt(lower(btrim(p_kode)), k.kode_hash)
  limit 1
$$;
-- Folder unggah yang sah untuk pemanggil saat ini: pemilik = u-<id akun>, kru = token yang masih berlaku.
create or replace function kenari.cb__folder_ok(p_folder text) returns boolean
language sql stable security definer set search_path = kenari as $$
  select coalesce(p_folder, '') <> '' and (
    (kenari.is_pemilik() and p_folder = 'u-' || auth.uid()::text)
    or exists (select 1 from cb_unggah u where u.token = p_folder and u.sampai > now()))
$$;
-- Foto milik cek ini: cek/<folder pemanggil>/<id cek>-<n>.jpg, dan berkasnya benar-benar sudah terunggah.
create or replace function kenari.cb__foto_ok(p_path text, p_cek uuid, p_kru uuid) returns boolean
language sql stable security definer set search_path = kenari as $$
  select coalesce(p_path ~ ('^cek/[a-z0-9-]{8,40}/' || p_cek::text || '-[0-9]{1,3}\.jpg$'), false)
    and case when p_kru is null then split_part(p_path, '/', 2) = 'u-' || auth.uid()::text
             else exists (select 1 from cb_unggah u where u.token = split_part(p_path, '/', 2) and u.kru_id = p_kru) end
    and exists (select 1 from storage.objects o where o.bucket_id = 'kenari-cek-barang' and o.name = p_path)
$$;
revoke all on function kenari.cb__kru(text), kenari.cb__foto_ok(text, uuid, uuid) from public, anon, authenticated;
revoke all on function kenari.cb__folder_ok(text) from public, anon, authenticated;
grant execute on function kenari.cb__folder_ok(text) to anon, authenticated;   -- dipakai aturan unggah Storage

-- Siapa yang mengecek: pemilik (akun) atau kru (kode). Gagal = error yang dibaca HP sebagai "kode salah".
create or replace function kenari.cb__siapa(p_kode text, out kru uuid, out nama text)
language plpgsql stable security definer set search_path = kenari as $$
begin
  if kenari.is_pemilik() then nama := 'Pemilik'; return; end if;
  kru := kenari.cb__kru(p_kode);
  if kru is null then raise exception 'Kode kru salah atau sudah dicabut' using errcode = '28000'; end if;
  select k.nama into nama from cb_kru k where k.id = kru;
end $$;
revoke all on function kenari.cb__siapa(text) from public, anon, authenticated;

-- ---------- Untuk kru ----------
-- Daftar tas aktif + barangnya, jadwal, dan acara dekat (untuk dikaitkan ke cek).
create or replace function kenari.cb_data(p_kode text default null) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare s record;
begin
  s := kenari.cb__siapa(p_kode);
  return jsonb_build_object(
    'nama', s.nama, 'sekarang', now(),
    'jadwal', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'nama', j.nama) order by j.urut, j.nama), '[]') from cb_jadwal j where j.aktif),
    'tas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nama', t.nama, 'tempat', t.tempat,
              'terakhir', (select max(c.waktu) from cb_cek c where c.tas_id = t.id),
              'barang', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nama', b.nama, 'jumlah', b.jumlah, 'catatan', b.catatan) order by b.urut, b.nama), '[]')
                           from cb_barang b where b.tas_id = t.id and not b.arsip)) order by t.urut, t.nama), '[]')
            from cb_tas t where not t.arsip),
    'acara', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id,
                'nama', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug),
                'tanggal', e.config->>'date') order by e.config->>'date'), '[]')
              from events e
              where e.status <> 'archived' and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}'
                and (left(e.config->>'date', 10))::date between (now() at time zone 'Asia/Makassar')::date - 2 and (now() at time zone 'Asia/Makassar')::date + 7));
end $$;

-- Izin unggah foto: folder sementara (3 jam). Pemilik memakai folder akunnya sendiri.
create or replace function kenari.cb_mulai(p_kode text default null) returns text
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare s record; v text;
begin
  s := kenari.cb__siapa(p_kode);
  if s.kru is null then return 'u-' || auth.uid()::text; end if;
  if (select count(*) from cb_unggah where kru_id = s.kru and sampai > now()) >= 20 then raise exception 'Terlalu banyak percobaan. Tunggu sebentar.'; end if;
  v := 't' || encode(gen_random_bytes(16), 'hex');
  insert into cb_unggah (token, kru_id, sampai) values (v, s.kru, now() + interval '3 hours');
  return v;
end $$;

-- Kirim satu cek. p_cek = {id, tas, jadwal, acara, foto, catatan, waktu_hp, dimuat, barang:[{id, status, ada, catatan, foto}]}.
-- Semua diperiksa di sini: barang milik tas, status, jumlah, catatan & foto barang rusak, foto benar-benar terunggah.
-- Kirim ulang id yang sama -> {status:'sudah'} tanpa membuat cek kedua.
create or replace function kenari.cb_kirim(p_kode text, p_cek jsonb) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare
  s record; v_id uuid; v_tas uuid; v_jad uuid; v_jnama text := ''; v_event uuid; v_foto text; v_hp timestamptz; v_dimuat timestamptz;
  v_baris jsonb; b record; x jsonb; v_status text; v_ada int; v_cat text; v_fb text; v_waktu timestamptz;
begin
  s := kenari.cb__siapa(p_kode);
  if jsonb_typeof(p_cek) <> 'object' then raise exception 'Data cek tidak sah'; end if;
  v_id := (p_cek->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtext('cb_kirim:' || v_id::text));
  select c.waktu into v_waktu from cb_cek c where c.id = v_id;
  if found then return jsonb_build_object('status', 'sudah', 'waktu', v_waktu); end if;

  select t.id into v_tas from cb_tas t where t.id = (p_cek->>'tas')::uuid and not t.arsip;
  if v_tas is null then raise exception 'Tas tidak ditemukan atau sudah diarsipkan'; end if;
  if nullif(p_cek->>'jadwal', '') is not null then
    select j.id, j.nama into v_jad, v_jnama from cb_jadwal j where j.id = (p_cek->>'jadwal')::uuid;
    if v_jad is null then raise exception 'Jadwal tidak ditemukan'; end if;
  end if;
  if nullif(p_cek->>'acara', '') is not null then
    select e.id into v_event from events e where e.id = (p_cek->>'acara')::uuid;
    if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  end if;
  v_foto := p_cek->>'foto';
  if not kenari.cb__foto_ok(v_foto, v_id, s.kru) then raise exception 'Foto isi tas belum terunggah'; end if;
  begin v_hp := (p_cek->>'waktu_hp')::timestamptz; exception when others then v_hp := null; end;
  if v_hp is not null and abs(extract(epoch from now() - v_hp)) > 30 * 86400 then v_hp := null; end if;
  begin v_dimuat := (p_cek->>'dimuat')::timestamptz; exception when others then v_dimuat := null; end;
  v_baris := coalesce(p_cek->'barang', '[]');
  if jsonb_typeof(v_baris) <> 'array' or jsonb_array_length(v_baris) > 300 then raise exception 'Daftar barang tidak sah'; end if;

  insert into cb_cek (id, tas_id, jadwal_id, jadwal_nama, event_id, oleh_nama, oleh_kru, oleh_user, foto, catatan, waktu_hp)
  values (v_id, v_tas, v_jad, coalesce(v_jnama, ''), v_event, s.nama, s.kru, case when s.kru is null then auth.uid() end,
          v_foto, left(btrim(coalesce(p_cek->>'catatan', '')), 300), v_hp)
  returning waktu into v_waktu;

  for b in select * from cb_barang where tas_id = v_tas and not arsip order by urut, nama loop
    x := (select e from jsonb_array_elements(v_baris) e where e->>'id' = b.id::text limit 1);
    if x is null then
      -- barang yang ditambahkan pemilik SETELAH kru membuka daftar: dicatat "belum dicek", cek tetap diterima
      if v_dimuat is not null and b.dibuat > v_dimuat then
        insert into cb_cek_baris (cek_id, barang_id, nama, jumlah, ada, status) values (v_id, b.id, b.nama, b.jumlah, 0, 'belum');
        continue;
      end if;
      raise exception 'Barang belum dicentang: %', b.nama;
    end if;
    v_status := x->>'status';
    if v_status is null or v_status not in ('ada', 'rusak', 'hilang') then raise exception 'Status barang tidak sah: %', b.nama; end if;
    if v_status = 'hilang' then v_ada := 0;
    else
      begin v_ada := coalesce((x->>'ada')::int, b.jumlah); exception when others then raise exception 'Jumlah tidak sah: %', b.nama; end;
      if v_ada < 0 or v_ada > b.jumlah then raise exception 'Jumlah % harus 0 sampai %', b.nama, b.jumlah; end if;
      if v_status = 'ada' and v_ada = 0 then v_status := 'hilang'; end if;
    end if;
    v_cat := left(btrim(coalesce(x->>'catatan', '')), 200);
    v_fb := null;
    if v_status = 'rusak' then
      if v_cat = '' then raise exception 'Tulis catatan untuk barang rusak: %', b.nama; end if;
      v_fb := x->>'foto';
      if not kenari.cb__foto_ok(v_fb, v_id, s.kru) or v_fb = v_foto then raise exception 'Foto barang rusak belum ada: %', b.nama; end if;
    end if;
    insert into cb_cek_baris (cek_id, barang_id, nama, jumlah, ada, status, catatan, foto) values (v_id, b.id, b.nama, b.jumlah, v_ada, v_status, v_cat, v_fb);
  end loop;
  return jsonb_build_object('status', 'baru', 'waktu', v_waktu);
end $$;

-- ---------- Untuk pemilik ----------
-- Kode kru baru. Kode hanya tampil sekali; yang disimpan hanya hash-nya.
create or replace function kenari.cb_kru_baru(p_nama text) returns text
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v text;
begin
  if not kenari.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if char_length(btrim(coalesce(p_nama, ''))) not between 1 and 40 then raise exception 'Nama kru 1 sampai 40 huruf'; end if;
  v := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 8));
  insert into cb_kru (nama, kode_hash) values (btrim(p_nama), crypt(v, gen_salt('bf')));
  return v;
end $$;

-- Ringkasan satu hari (WITA): cek hari itu, tas yang belum dicek, barang yang bermasalah (status terakhirnya).
create or replace function kenari.cb_ringkas(p_tanggal date default null) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare v_hari date := coalesce(p_tanggal, (now() at time zone 'Asia/Makassar')::date); v_ada_acara boolean;
begin
  if not kenari.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  v_ada_acara := exists (select 1 from events e where e.status <> 'archived' and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}' and left(e.config->>'date', 10)::date = v_hari);
  return jsonb_build_object(
    'hari', v_hari,
    'cek', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tas', t.nama, 'tas_id', t.id, 'jadwal', c.jadwal_nama, 'oleh', c.oleh_nama,
              'waktu', c.waktu, 'waktu_hp', c.waktu_hp, 'foto', c.foto, 'patokan', t.foto_patokan, 'catatan', c.catatan,
              'acara', (select coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug) from events e where e.id = c.event_id),
              'masalah', (select coalesce(jsonb_agg(jsonb_build_object('nama', r.nama, 'status', r.status, 'ada', r.ada, 'jumlah', r.jumlah, 'catatan', r.catatan, 'foto', r.foto) order by r.nama), '[]')
                          from cb_cek_baris r where r.cek_id = c.id and (r.status <> 'ada' or r.ada < r.jumlah)),
              'jml', (select count(*) from cb_cek_baris r where r.cek_id = c.id)) order by c.waktu desc), '[]')
            from cb_cek c join cb_tas t on t.id = c.tas_id
            where (c.waktu at time zone 'Asia/Makassar')::date = v_hari),
    'belum', (select coalesce(jsonb_agg(jsonb_build_object('tas', t.nama, 'jadwal', j.nama) order by j.urut, t.urut, t.nama), '[]')
              from cb_jadwal j cross join cb_tas t
              where j.aktif and not t.arsip and (j.harian or v_ada_acara)
                and not exists (select 1 from cb_cek c where c.tas_id = t.id and c.jadwal_id = j.id and (c.waktu at time zone 'Asia/Makassar')::date = v_hari)),
    'masalah', (select coalesce(jsonb_agg(m order by m->>'waktu' desc), '[]') from (
                 select jsonb_build_object('barang', b.nama, 'tas', t.nama, 'status', r.status, 'ada', r.ada, 'jumlah', r.jumlah,
                          'catatan', r.catatan, 'foto', r.foto, 'oleh', c.oleh_nama, 'waktu', c.waktu) m
                 from cb_barang b join cb_tas t on t.id = b.tas_id
                 cross join lateral (select r2.*, c2.waktu from cb_cek_baris r2 join cb_cek c2 on c2.id = r2.cek_id
                                     where r2.barang_id = b.id and r2.status <> 'belum' order by c2.waktu desc limit 1) r
                 join cb_cek c on c.id = r.cek_id
                 where not b.arsip and not t.arsip and (r.status <> 'ada' or r.ada < r.jumlah)) q));
end $$;

revoke all on function kenari.cb_data(text), kenari.cb_mulai(text), kenari.cb_kirim(text, jsonb), kenari.cb_kru_baru(text), kenari.cb_ringkas(date) from public, anon, authenticated;
grant execute on function kenari.cb_data(text), kenari.cb_mulai(text), kenari.cb_kirim(text, jsonb) to anon, authenticated;
grant execute on function kenari.cb_kru_baru(text), kenari.cb_ringkas(date) to authenticated;

-- ---------- Foto (Supabase Storage, bucket PRIVAT) ----------
-- cek/<folder>/<id cek>-<n>.jpg = foto cek (kru & pemilik). patokan/<id tas>-<waktu>.jpg = foto patokan (pemilik).
-- Hanya pemilik yang bisa melihat (lewat link bertanda tangan). Tidak ada yang bisa mengganti atau menghapus foto.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if; -- database uji tanpa Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('kenari-cek-barang', 'kenari-cek-barang', false, 409600, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = 409600, allowed_mime_types = array['image/jpeg'];
  execute 'drop policy if exists kenari_cb_unggah on storage.objects';
  execute $p$create policy kenari_cb_unggah on storage.objects for insert to anon, authenticated with check (bucket_id = 'kenari-cek-barang' and (
      ((storage.foldername(name))[1] = 'cek' and kenari.cb__folder_ok((storage.foldername(name))[2]))
      or ((storage.foldername(name))[1] = 'patokan' and kenari.is_pemilik())))$p$;
  execute 'drop policy if exists kenari_cb_lihat on storage.objects';
  execute $p$create policy kenari_cb_lihat on storage.objects for select to authenticated using (bucket_id = 'kenari-cek-barang' and kenari.is_pemilik())$p$;
end $$;


-- ===================== Kru Acara (butuh Cek Barang) (produk/kru-acara/supabase/kru-acara.sql)
-- Kru Acara · Atelier Dua Kenari
-- Pemilik menugaskan orang (tenaga lepas / karyawan Koi) ke satu acara; orangnya menerima/menolak dari HP, membaca brief, absen di lokasi.
-- Jalankan SETELAH produk/cek-barang/supabase/cek-barang.sql (butuh events, is_pemilik, cb_kru, cb__kru, cb_tas).
-- Aman diulang. Tidak mengubah events/guests. Batalkan: BATAL-kru-acara.sql.
-- Kru TIDAK punya akun: memakai kode kru Cek Barang (cb_kru). Kru tidak menyentuh tabel; hanya lewat fungsi kru_* di bawah.
-- Batas waktu (brief terbuka H-1 s.d. H+1 WITA) dijaga di sini, bukan di HP.

-- ---------- Tabel ----------
alter table kenari.cb_kru add column if not exists asal text not null default 'lepas' check (asal in ('lepas', 'koi'));
alter table kenari.cb_kru add column if not exists wa text check (wa is null or wa ~ '^[0-9]{8,15}$');
grant select (asal, wa), update (asal, wa) on kenari.cb_kru to authenticated;   -- pemilik (RLS cb_pemilik); kode_hash tetap tertutup

create table if not exists kenari.kru_brief (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  tempat text not null default '' check (char_length(tempat) <= 120),
  peta text not null default '' check (peta = '' or (char_length(peta) <= 500 and peta ~ '^https://[^[:space:]<>"]+$')),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  kumpul time,                                                                  -- jam kumpul (WITA) pada tanggal acara
  pakaian text not null default '' check (char_length(pakaian) <= 120),
  pj_nama text not null default '' check (char_length(pj_nama) <= 40),
  pj_wa text check (pj_wa is null or pj_wa ~ '^[0-9]{8,15}$'),
  catatan text not null default '' check (char_length(catatan) <= 500),
  tas uuid[] not null default '{}' check (cardinality(tas) <= 20),              -- tas Cek Barang yang dibawa
  nilai_acara bigint check (nilai_acara between 0 and 10000000000),             -- hanya pemilik; tidak pernah dikirim ke kru
  biaya_lain bigint not null default 0 check (biaya_lain between 0 and 10000000000),
  diubah timestamptz not null default now()
);
create table if not exists kenari.kru_tugas (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  kru_id uuid not null references kenari.cb_kru(id),
  peran text not null check (peran in ('booth', 'buku_tamu', 'checkin', 'digicam', 'telepon', 'koordinator', 'lain')),
  honor int not null default 0 check (honor between 0 and 50000000),
  status text not null default 'ditawarkan' check (status in ('ditawarkan', 'diterima', 'ditolak', 'batal')),
  dijawab timestamptz,
  sampai timestamptz,                                                           -- waktu server saat absen diterima
  sampai_hp timestamptz,                                                        -- waktu di HP saat tombol ditekan (absen yang antre karena sinyal)
  jarak int check (jarak >= 0),                                                 -- meter ke titik lokasi; koordinat HP tidak disimpan
  sampai_oleh text check (sampai_oleh in ('kru', 'pemilik')),
  dibayar timestamptz,
  bayar_cara text check (bayar_cara in ('tunai', 'transfer')),
  dibuat timestamptz not null default now(),
  unique (event_id, kru_id, peran)
);
create index if not exists kru_tugas_kru on kenari.kru_tugas (kru_id);
create index if not exists kru_tugas_acara on kenari.kru_tugas (event_id);

-- Gelombang 3 sisi usaha: cek lokasi + lini masa hari H (di brief), laporan selesai kru (momen "tutup"), checklist persiapan pemilik.
alter table kenari.kru_brief add column if not exists jam_masuk time;                 -- boleh masuk gedung
alter table kenari.kru_brief add column if not exists jam_mulai time;                 -- acara mulai (alat harus siap)
alter table kenari.kru_brief add column if not exists jam_bongkar time;               -- mulai bongkar
alter table kenari.kru_brief add column if not exists colokan text not null default '' check (char_length(colokan) <= 120);
alter table kenari.kru_brief add column if not exists sinyal text check (sinyal in ('bagus', 'lemah', 'tidak_ada'));
alter table kenari.kru_brief add column if not exists posisi text not null default '' check (char_length(posisi) <= 200);
alter table kenari.kru_tugas add column if not exists laporan text check (char_length(laporan) <= 500);
alter table kenari.kru_tugas add column if not exists alat_ok boolean;
alter table kenari.kru_tugas add column if not exists laporan_waktu timestamptz;
-- Checklist persiapan per acara (H-30 … H+7), diisi otomatis dari paket yang dibeli; hanya pemilik.
create table if not exists kenari.persiapan (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  h smallint not null check (h between -60 and 30),                                    -- -7 = H-7, 0 = hari H, 1 = H+1
  judul text not null check (char_length(judul) between 1 and 140),
  layanan text not null default '' check (char_length(layanan) <= 40),
  selesai timestamptz,
  unique (event_id, h, judul)
);

-- ---------- Hak: hanya pemilik membaca/menulis tabel ----------
do $$
declare t text;
begin
  foreach t in array array['kru_brief', 'kru_tugas', 'persiapan'] loop
    execute format('alter table kenari.%I enable row level security', t);
    execute format('revoke all on kenari.%I from anon', t);
    execute format('grant select, insert, update, delete on kenari.%I to authenticated', t);
    execute format('drop policy if exists kru_pemilik on kenari.%I', t);
    execute format('create policy kru_pemilik on kenari.%I for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik())', t);
  end loop;
end $$;

-- ---------- Internal ----------
create or replace function kenari.kru__tgl(p_event uuid) returns date
language sql stable security definer set search_path = kenari as $$
  select case when e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}' then left(e.config->>'date', 10)::date end
  from events e where e.id = p_event and e.status <> 'archived'
$$;
create or replace function kenari.kru__hari() returns date
language sql stable as $$ select (now() at time zone 'Asia/Makassar')::date $$;
-- Kru pemanggil; kode salah/dicabut = error yang sama, tanpa membedakan sebabnya.
create or replace function kenari.kru__siapa(p_kode text) returns uuid
language plpgsql stable security definer set search_path = kenari as $$
declare v uuid;
begin
  v := kenari.cb__kru(p_kode);
  if v is null then raise exception 'Kode kru salah atau sudah dicabut' using errcode = '28000'; end if;
  return v;
end $$;
-- Tugas milik kru ini saja; selain itu "tidak ditemukan" (tidak membedakan tugas orang lain dari yang tidak ada).
create or replace function kenari.kru__tugas(p_kru uuid, p_tugas uuid) returns kenari.kru_tugas
language plpgsql stable security definer set search_path = kenari as $$
declare t kru_tugas;
begin
  select * into t from kru_tugas where id = p_tugas and kru_id = p_kru;
  if t.id is null or kenari.kru__tgl(t.event_id) is null then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
  return t;
end $$;
revoke all on function kenari.kru__tgl(uuid), kenari.kru__siapa(text), kenari.kru__tugas(uuid, uuid) from public, anon, authenticated;

-- ---------- Untuk kru (kode) ----------
-- Tawaran + brief (hanya dalam jendela H-1..H+1 dan sudah diterima) + riwayat honor singkat.
create or replace function kenari.kru_saya(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare k uuid; h date := kenari.kru__hari();
begin
  k := kenari.kru__siapa(p_kode);
  return jsonb_build_object(
    'nama', (select nama from cb_kru where id = k), 'sekarang', now(), 'hari', h,
    'tugas', (select coalesce(jsonb_agg(x.j order by x.tgl, x.kumpul), '[]') from (
      select d.tgl, b.kumpul,
        jsonb_build_object('id', t.id, 'tanggal', d.tgl, 'peran', t.peran, 'honor', t.honor, 'status', t.status,
          'tempat', coalesce(b.tempat, ''), 'kumpul', to_char(b.kumpul, 'HH24:MI'),
          'bisa_ubah', h <= d.tgl - 2, 'buka', d.tgl - 1)
        || case when t.status = 'diterima' and h between d.tgl - 1 and d.tgl + 1 then jsonb_build_object('brief', jsonb_build_object(
          'acara', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), 'Acara Dua Kenari'),
          'peta', coalesce(b.peta, ''), 'ada_titik', b.lat is not null and b.lng is not null, 'pakaian', coalesce(b.pakaian, ''),
          'pj_nama', coalesce(b.pj_nama, ''), 'pj_wa', b.pj_wa, 'catatan', coalesce(b.catatan, ''),
          'tas', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nama', s.nama) order by s.urut, s.nama), '[]') from cb_tas s where s.id = any(coalesce(b.tas, '{}')) and not s.arsip),
          'sampai', t.sampai, 'sampai_hp', t.sampai_hp, 'jarak', t.jarak,
          'jam_masuk', to_char(b.jam_masuk, 'HH24:MI'), 'jam_mulai', to_char(b.jam_mulai, 'HH24:MI'), 'jam_bongkar', to_char(b.jam_bongkar, 'HH24:MI'),
          'colokan', coalesce(b.colokan, ''), 'sinyal', b.sinyal, 'posisi', coalesce(b.posisi, ''),
          'laporan_waktu', t.laporan_waktu, 'alat_ok', t.alat_ok)) else '{}'::jsonb end as j
      from kru_tugas t
      join events e on e.id = t.event_id and e.status <> 'archived'
      cross join lateral (select kenari.kru__tgl(t.event_id) as tgl) d
      left join kru_brief b on b.event_id = t.event_id
      where t.kru_id = k and t.status in ('ditawarkan', 'diterima') and d.tgl >= h - 1) x),
    'riwayat', (select coalesce(jsonb_agg(jsonb_build_object('tanggal', r.tgl, 'peran', r.peran, 'honor', r.honor, 'dibayar', r.dibayar is not null) order by r.tgl desc), '[]') from (
      select kenari.kru__tgl(t.event_id) as tgl, t.peran, t.honor, t.dibayar from kru_tugas t
      where t.kru_id = k and t.status = 'diterima' and kenari.kru__tgl(t.event_id) < h - 1
      order by 1 desc limit 10) r));
end $$;

-- Terima/tolak. Jawaban pertama boleh sampai hari acara; mengubah jawaban hanya sampai H-2.
create or replace function kenari.kru_jawab(p_kode text, p_tugas uuid, p_terima boolean) returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare k uuid; t kru_tugas; d date; v text;
begin
  k := kenari.kru__siapa(p_kode);
  t := kenari.kru__tugas(k, p_tugas);
  d := kenari.kru__tgl(t.event_id);
  if p_terima is null or t.status = 'batal' then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
  v := case when p_terima then 'diterima' else 'ditolak' end;
  if t.status = v then return v; end if;                                       -- kirim ulang = hasil sama
  if kenari.kru__hari() > d or (t.status <> 'ditawarkan' and kenari.kru__hari() > d - 2) then
    raise exception 'Jawaban sudah tidak bisa diubah. Hubungi penanggung jawab.' using errcode = 'P0001';
  end if;
  update kru_tugas set status = v, dijawab = now() where id = t.id;
  return v;
end $$;

-- "Saya sudah sampai": hanya tugas diterima, dalam jendela acara, sekali saja (kirim ulang = hasil pertama).
-- Jarak dihitung di sini dari titik lokasi acara; koordinat HP tidak disimpan.
create or replace function kenari.kru_sampai(p_kode text, p_tugas uuid, p_lat double precision default null, p_lng double precision default null, p_waktu timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare k uuid; t kru_tugas; d date; b kru_brief; j int;
begin
  k := kenari.kru__siapa(p_kode);
  t := kenari.kru__tugas(k, p_tugas);
  d := kenari.kru__tgl(t.event_id);
  if t.status <> 'diterima' or kenari.kru__hari() not between d - 1 and d + 1 then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
  if t.sampai is not null then return jsonb_build_object('sampai', t.sampai, 'sampai_hp', t.sampai_hp, 'jarak', t.jarak); end if;
  select * into b from kru_brief where event_id = t.event_id;
  if b.lat is not null and b.lng is not null and p_lat between -90 and 90 and p_lng between -180 and 180 then
    j := round(2 * 6371000 * asin(least(1, sqrt(power(sin(radians(p_lat - b.lat) / 2), 2)
           + cos(radians(b.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - b.lng) / 2), 2)))));
  end if;
  update kru_tugas set sampai = now(), jarak = j, sampai_oleh = 'kru',
    sampai_hp = case when p_waktu between now() - interval '12 hours' and now() + interval '5 minutes' then p_waktu end
  where id = t.id returning * into t;
  return jsonb_build_object('sampai', t.sampai, 'sampai_hp', t.sampai_hp, 'jarak', t.jarak);
end $$;

-- Laporan selesai (momen "tutup" kru): semua alat kembali ke tas? + masalah/alat kurang. Hanya setelah absen sampai, hari H s.d. H+1.
-- Kirim ulang = menimpa laporan sebelumnya (kru boleh melengkapi), waktu laporan pertama tetap.
create or replace function kenari.kru_lapor(p_kode text, p_tugas uuid, p_alat_ok boolean, p_catatan text default '') returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare k uuid; t kru_tugas; d date;
begin
  k := kenari.kru__siapa(p_kode);
  t := kenari.kru__tugas(k, p_tugas);
  d := kenari.kru__tgl(t.event_id);
  if t.status <> 'diterima' or t.sampai is null or kenari.kru__hari() not between d and d + 1 then raise exception 'Laporan dibuka setelah kamu absen sampai di hari acara' using errcode = 'P0001'; end if;
  if p_alat_ok is null then raise exception 'Pilih apakah semua alat sudah kembali ke tas' using errcode = '22023'; end if;
  update kru_tugas set alat_ok = p_alat_ok, laporan = nullif(left(btrim(regexp_replace(coalesce(p_catatan, ''), '[[:cntrl:]]', ' ', 'g')), 500), ''),
    laporan_waktu = coalesce(laporan_waktu, now()) where id = t.id returning * into t;
  return jsonb_build_object('laporan_waktu', t.laporan_waktu, 'alat_ok', t.alat_ok);
end $$;

-- Pemilik: isi checklist persiapan dari paket acara (events.config.paket). Item yang sudah ada tidak diduplikasi.
create or replace function kenari.persiapan_isi(p_event uuid) returns int
language plpgsql volatile security definer set search_path = kenari as $$
declare pk jsonb; n int;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select coalesce(config->'paket', '{}') into pk from events where id = p_event;
  if pk is null then raise exception 'Acara tidak ditemukan' using errcode = 'P0002'; end if;
  insert into persiapan(event_id, h, judul, layanan)
  select p_event, x.h, x.judul, x.layanan from (values
    (-30, 'Kirim formulir data klien (mempelai, susunan acara, narahubung)', ''),
    (-14, 'Cek lokasi: colokan, sinyal, posisi meja, jam boleh masuk (isi di brief kru)', ''),
    (-14, 'Kru lengkap dan sudah menerima tugas', ''),
    (-7, 'Pelunasan diterima', ''),
    (-7, 'Konfirmasi H-7 ke klien: jam masuk gedung, susunan acara, narahubung', ''),
    (-3, 'Brief kru lengkap: lini masa, pakaian, tas yang dibawa', ''),
    (-1, 'Uji alat: semua dicas, internet cadangan (MiFi/hotspot) aktif', ''),
    (-1, 'Tas dicek di Cek Barang dan siap dimuat', ''),
    (0, 'Kru absen sampai dan alat terpasang sebelum acara mulai', ''),
    (0, 'Laporan selesai kru masuk, semua alat kembali ke tas', ''),
    (1, 'Alat dicek ulang: rusak/kurang dicatat di Cek Barang', ''),
    (1, 'Honor kru dibayar', ''),
    (3, 'Minta ulasan + testimoni klien', ''),
    (7, 'Batas serah terima: semua hasil sudah dikirim ke klien (Serah Terima)', ''),
    (14, 'Tawarkan lanjutan: cetak album, Piringan, perpanjang simpan', ''),
    (-7, 'Undangan sudah dikirim ke tamu', 'undangan-digital'),
    (-1, 'Tablet buku tamu dicas, tema & daftar tamu dicek', 'buku-tamu-digital'),
    (-1, 'Uji cetak printer + stok kertas/tinta untuk jumlah tamu', 'ipadbooth-acara'),
    (-3, 'Kartu QR meja dicetak, TV slideshow diuji dengan kode acara', 'qr-digicam'),
    (-1, 'Telepon pesan suara dicas, rekam & putar ulang diuji', 'telepon-pesan-suara'),
    (-3, 'Daftar pertanyaan wawancara disetujui klien', 'wawancara-tamu'),
    (-3, 'Soal kuis diisi & ditandai jawabannya, kode kuis dikirim ke kru', 'kuis-pengantin')
  ) as x(h, judul, layanan)
  where x.layanan = '' or pk ? x.layanan
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function kenari.kru_saya(text), kenari.kru_jawab(text, uuid, boolean), kenari.kru_sampai(text, uuid, double precision, double precision, timestamptz) from public;
revoke all on function kenari.kru_lapor(text, uuid, boolean, text), kenari.persiapan_isi(uuid) from public;
grant execute on function kenari.kru_lapor(text, uuid, boolean, text) to anon, authenticated;
grant execute on function kenari.persiapan_isi(uuid) to authenticated;
grant execute on function kenari.kru_saya(text), kenari.kru_jawab(text, uuid, boolean), kenari.kru_sampai(text, uuid, double precision, double precision, timestamptz) to anon, authenticated;


-- ===================== Pesanan & Uang (invoice, DP, pelunasan) (produk/pesanan/supabase/pesanan.sql)
-- Pesanan & Uang · Atelier Dua Kenari (gelombang 1 sisi usaha: saran 14–20).
-- Satu pesanan per acara: total, jadwal bayar (DP → tanggal terkunci, pelunasan H-n, jaminan alat), invoice & kuitansi bernomor urut,
-- klien mengunggah bukti transfer lewat tautan rahasia → pemilik menandai cocok/tidak. Pembayaran otomatis (Midtrans) belum ada.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh events, is_pemilik). Aman diulang. Tidak mengubah events/guests.
-- Batalkan: BATAL-pesanan.sql.
-- Keuangan HANYA untuk pemilik (RLS is_pemilik). Klien hanya melihat pesanannya sendiri lewat fungsi pesanan_klien(token).
-- Kru tidak punya jalan ke tabel atau fungsi di sini.

create extension if not exists pgcrypto;

-- ---------- Aturan pembayaran (satu baris, diatur pemilik di dasbor) ----------
-- contoh = true: angka bawaan belum dipastikan pemilik; dasbor & invoice menandainya "contoh".
create table if not exists kenari.uang_aturan (
  id smallint primary key default 1 check (id = 1),
  dp_persen smallint not null default 30 check (dp_persen between 0 and 100),
  lunas_hari smallint not null default 7 check (lunas_hari between 0 and 90),          -- pelunasan H-n sebelum acara
  tahan_hari smallint not null default 3 check (tahan_hari between 1 and 30),          -- tanggal ditahan sekian hari menunggu DP
  aturan_batal text not null default 'Batal lebih dari 30 hari sebelum acara: DP kembali 50%. Batal 30 hari atau kurang: DP hangus. Pindah tanggal gratis 1 kali. Uang kembali dalam 7 hari kerja.'
    check (char_length(aturan_batal) <= 800),
  rekening text not null default '' check (char_length(rekening) <= 300),             -- tujuan transfer, tampil di invoice
  contoh boolean not null default true,
  diubah timestamptz not null default now()
);
insert into kenari.uang_aturan(id) values (1) on conflict do nothing;

create sequence if not exists kenari.uang_no_invoice;
create sequence if not exists kenari.uang_no_kuitansi;

create table if not exists kenari.pesanan (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references kenari.events(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),             -- tautan klien (rahasia)
  klien_nama text not null check (char_length(klien_nama) between 1 and 80),
  klien_wa text check (klien_wa is null or klien_wa ~ '^[0-9]{8,15}$'),
  tanggal_acara date not null,
  total bigint not null check (total between 0 and 10000000000),
  status text not null default 'ditahan' check (status in ('ditahan', 'terkunci', 'lunas', 'batal')),
  ditahan_sampai date,                                                                -- tanggal acara ditahan sampai DP masuk
  aturan_batal text not null default '' check (char_length(aturan_batal) <= 800),    -- disalin dari aturan saat pesanan dibuat
  catatan text not null default '' check (char_length(catatan) <= 500),
  dibuat timestamptz not null default now()
);
create table if not exists kenari.tagihan (
  id uuid primary key default gen_random_uuid(),
  pesanan_id uuid not null references kenari.pesanan(id) on delete cascade,
  jenis text not null check (jenis in ('dp', 'pelunasan', 'jaminan', 'lain')),
  judul text not null check (char_length(judul) between 1 and 80),
  jumlah bigint not null check (jumlah between 0 and 10000000000),
  jatuh_tempo date not null,
  nomor text not null unique,                                                         -- INV-2026-0001
  dibuat timestamptz not null default now()
);
create table if not exists kenari.pembayaran (
  id uuid primary key default gen_random_uuid(),
  tagihan_id uuid not null references kenari.tagihan(id) on delete cascade,
  jumlah bigint not null check (jumlah between 1 and 10000000000),
  cara text not null check (cara in ('transfer', 'tunai', 'qris')),
  dari_klien boolean not null default false,
  bukti bytea check (bukti is null or octet_length(bukti) <= 600000),                -- foto bukti (JPEG kecil dari HP klien)
  catatan text not null default '' check (char_length(catatan) <= 200),
  status text not null default 'menunggu' check (status in ('menunggu', 'cocok', 'ditolak')),
  nomor_kuitansi text unique,                                                         -- KW-2026-0001, diberi saat cocok
  diputus timestamptz,
  dibuat timestamptz not null default now()
);
create index if not exists tagihan_pesanan on kenari.tagihan (pesanan_id);
create index if not exists pembayaran_tagihan on kenari.pembayaran (tagihan_id);

-- ---------- Hak: hanya pemilik ----------
do $$
declare t text;
begin
  foreach t in array array['uang_aturan', 'pesanan', 'tagihan', 'pembayaran'] loop
    execute format('alter table kenari.%I enable row level security', t);
    execute format('revoke all on kenari.%I from anon', t);
    execute format('grant select, insert, update, delete on kenari.%I to authenticated', t);
    execute format('drop policy if exists uang_pemilik on kenari.%I', t);
    execute format('create policy uang_pemilik on kenari.%I for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik())', t);
  end loop;
end $$;
revoke all on sequence kenari.uang_no_invoice, kenari.uang_no_kuitansi from anon, authenticated;
-- Nomor & status hanya diatur fungsi di bawah, supaya nomor urut tidak bisa diubah tangan.
revoke insert, update, delete on kenari.tagihan, kenari.pembayaran from authenticated;
grant update (judul, jumlah, jatuh_tempo) on kenari.tagihan to authenticated;
grant update (catatan) on kenari.pembayaran to authenticated;
revoke update on kenari.pesanan from authenticated;
grant update (klien_nama, klien_wa, tanggal_acara, total, ditahan_sampai, aturan_batal, catatan) on kenari.pesanan to authenticated;
revoke insert on kenari.pesanan from authenticated;

-- ---------- Internal ----------
create or replace function kenari.uang__nomor(p_awal text, p_seq regclass) returns text
language sql volatile security definer set search_path = kenari as $$
  select p_awal || '-' || to_char(now() at time zone 'Asia/Makassar', 'YYYY') || '-' || lpad(nextval(p_seq)::text, 4, '0')
$$;
create or replace function kenari.uang__tagih(p_pesanan uuid, p_jenis text, p_judul text, p_jumlah bigint, p_tempo date) returns uuid
language sql volatile security definer set search_path = kenari as $$
  insert into tagihan(pesanan_id, jenis, judul, jumlah, jatuh_tempo, nomor)
  values (p_pesanan, p_jenis, p_judul, p_jumlah, p_tempo, uang__nomor('INV', 'kenari.uang_no_invoice')) returning id
$$;
-- Status pesanan dari uang yang sudah cocok: DP lunas → terkunci; semua tagihan lunas → lunas. Batal tidak disentuh.
create or replace function kenari.uang__segarkan(p_pesanan uuid) returns void
language plpgsql volatile security definer set search_path = kenari as $$
declare dp_ok boolean; semua_ok boolean;
begin
  select coalesce(bool_and(t.masuk >= t.jumlah) filter (where t.jenis = 'dp'), true), coalesce(bool_and(t.masuk >= t.jumlah), false)
    into dp_ok, semua_ok
  from (select tg.jenis, tg.jumlah, coalesce((select sum(p.jumlah) from pembayaran p where p.tagihan_id = tg.id and p.status = 'cocok'), 0) masuk
        from tagihan tg where tg.pesanan_id = p_pesanan) t;
  update pesanan set status = case when semua_ok then 'lunas' when dp_ok then 'terkunci' else 'ditahan' end
  where id = p_pesanan and status <> 'batal';
end $$;
revoke all on function kenari.uang__nomor(text, regclass), kenari.uang__tagih(uuid, text, text, bigint, date), kenari.uang__segarkan(uuid) from public, anon, authenticated;

-- ---------- Pemilik ----------
-- Buat pesanan untuk satu acara: tagihan DP (jatuh tempo = batas tahan), pelunasan (H-lunas_hari), dan jaminan alat bila ada.
create or replace function kenari.pesanan_buat(p_event uuid, p_klien text, p_wa text, p_tanggal date, p_total bigint, p_jaminan bigint default 0)
returns uuid language plpgsql volatile security definer set search_path = kenari as $$
declare a uang_aturan; v uuid; dp bigint; tahan date; lunas date;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_total is null or p_total < 0 or coalesce(p_jaminan, 0) < 0 then raise exception 'Jumlah tidak valid' using errcode = '22023'; end if;
  select * into a from uang_aturan where id = 1;
  dp := round(p_total * a.dp_persen / 100.0);
  tahan := least((now() at time zone 'Asia/Makassar')::date + a.tahan_hari, p_tanggal);
  lunas := greatest(p_tanggal - a.lunas_hari, (now() at time zone 'Asia/Makassar')::date);
  insert into pesanan(event_id, klien_nama, klien_wa, tanggal_acara, total, ditahan_sampai, aturan_batal)
  values (p_event, btrim(p_klien), nullif(regexp_replace(coalesce(p_wa, ''), '[^0-9]', '', 'g'), ''), p_tanggal, p_total, tahan, a.aturan_batal)
  returning id into v;
  if dp > 0 then perform uang__tagih(v, 'dp', format('DP %s%% (kunci tanggal)', a.dp_persen), dp, tahan); end if;
  if p_total - dp > 0 then perform uang__tagih(v, 'pelunasan', 'Pelunasan', p_total - dp, lunas); end if;
  if coalesce(p_jaminan, 0) > 0 then perform uang__tagih(v, 'jaminan', 'Uang jaminan alat (kembali setelah alat dicek)', p_jaminan, lunas); end if;
  perform uang__segarkan(v);
  return v;
end $$;

-- Tagihan tambahan (jam tambahan, cetak, dll.).
create or replace function kenari.tagihan_tambah(p_pesanan uuid, p_judul text, p_jumlah bigint, p_tempo date) returns uuid
language plpgsql volatile security definer set search_path = kenari as $$
declare v uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if not exists (select 1 from pesanan where id = p_pesanan) then raise exception 'Pesanan tidak ditemukan' using errcode = 'P0002'; end if;
  v := uang__tagih(p_pesanan, 'lain', btrim(p_judul), p_jumlah, p_tempo);
  perform uang__segarkan(p_pesanan);
  return v;
end $$;

-- Pemilik mencatat uang yang diterima langsung (tunai/transfer yang sudah dicek): langsung cocok + kuitansi.
create or replace function kenari.bayar_catat(p_tagihan uuid, p_jumlah bigint, p_cara text, p_catatan text default '') returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare p uuid; k text;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select pesanan_id into p from tagihan where id = p_tagihan;
  if p is null then raise exception 'Tagihan tidak ditemukan' using errcode = 'P0002'; end if;
  k := uang__nomor('KW', 'kenari.uang_no_kuitansi');
  insert into pembayaran(tagihan_id, jumlah, cara, catatan, status, nomor_kuitansi, diputus)
  values (p_tagihan, p_jumlah, p_cara, left(coalesce(p_catatan, ''), 200), 'cocok', k, now());
  perform uang__segarkan(p);
  return k;
end $$;

-- Pemilik memutus bukti transfer dari klien: cocok (dapat nomor kuitansi) atau ditolak. Sekali putus; ulangi = hasil sama.
create or replace function kenari.bayar_putus(p_bayar uuid, p_cocok boolean, p_catatan text default '') returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare b pembayaran; p uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into b from pembayaran where id = p_bayar for update;
  if b.id is null then raise exception 'Pembayaran tidak ditemukan' using errcode = 'P0002'; end if;
  if b.status <> 'menunggu' then return b.status; end if;
  update pembayaran set status = case when p_cocok then 'cocok' else 'ditolak' end, diputus = now(),
    nomor_kuitansi = case when p_cocok then uang__nomor('KW', 'kenari.uang_no_kuitansi') end,
    catatan = left(coalesce(nullif(p_catatan, ''), catatan), 200)
  where id = b.id;
  select pesanan_id into p from tagihan where id = b.tagihan_id;
  perform uang__segarkan(p);
  return case when p_cocok then 'cocok' else 'ditolak' end;
end $$;

-- Batal / aktifkan lagi. Uang yang sudah masuk tidak dihapus; pengembalian dicatat pemilik di buku uang.
create or replace function kenari.pesanan_batal(p_pesanan uuid, p_batal boolean) returns text
language plpgsql volatile security definer set search_path = kenari as $$
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_batal then update pesanan set status = 'batal' where id = p_pesanan;
  else update pesanan set status = 'ditahan' where id = p_pesanan and status = 'batal'; perform uang__segarkan(p_pesanan); end if;
  return (select status from pesanan where id = p_pesanan);
end $$;

-- Foto bukti transfer (base64) untuk dilihat pemilik.
create or replace function kenari.bayar_foto(p_bayar uuid) returns text
language plpgsql stable security definer set search_path = kenari as $$
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  return (select encode(bukti, 'base64') from pembayaran where id = p_bayar);
end $$;

-- ---------- Klien (tautan rahasia) ----------
-- Invoice, kuitansi, status, aturan batal, rekening. Tanpa total untung, honor, atau data acara lain.
create or replace function kenari.pesanan_klien(p_token text) returns jsonb
language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object(
    'klien', p.klien_nama, 'tanggal', p.tanggal_acara, 'status', p.status, 'ditahan_sampai', p.ditahan_sampai, 'total', p.total,
    'acara', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), 'Acara'),
    'aturan_batal', p.aturan_batal, 'rekening', a.rekening, 'contoh', a.contoh, 'sekarang', now(),
    'tagihan', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nomor', t.nomor, 'jenis', t.jenis, 'judul', t.judul, 'jumlah', t.jumlah,
        'jatuh_tempo', t.jatuh_tempo, 'dibuat', t.dibuat,
        'masuk', coalesce((select sum(b.jumlah) from pembayaran b where b.tagihan_id = t.id and b.status = 'cocok'), 0),
        'bayar', coalesce((select jsonb_agg(jsonb_build_object('jumlah', b.jumlah, 'cara', b.cara, 'status', b.status, 'kuitansi', b.nomor_kuitansi,
            'tanggal', coalesce(b.diputus, b.dibuat)) order by b.dibuat) from pembayaran b where b.tagihan_id = t.id), '[]'))
      order by t.jatuh_tempo, t.dibuat) from tagihan t where t.pesanan_id = p.id), '[]'))
  from pesanan p join events e on e.id = p.event_id cross join uang_aturan a
  where a.id = 1 and char_length(coalesce(p_token, '')) = 36 and p.token = p_token
$$;

-- Klien mengirim bukti transfer untuk satu tagihan. Maks. 5 bukti menunggu per pesanan (cegah banjir).
create or replace function kenari.bayar_bukti(p_token text, p_tagihan uuid, p_jumlah bigint, p_foto text) returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare p pesanan; img bytea;
begin
  select * into p from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token;
  if p.id is null or not exists (select 1 from tagihan where id = p_tagihan and pesanan_id = p.id) then
    raise exception 'Tautan pembayaran tidak dikenali' using errcode = 'P0002';
  end if;
  if p.status = 'batal' then raise exception 'Pesanan ini sudah dibatalkan. Hubungi Atelier Dua Kenari.' using errcode = 'P0001'; end if;
  if p_jumlah is null or p_jumlah < 1 or p_jumlah > 10000000000 then raise exception 'Isi jumlah yang ditransfer' using errcode = '22023'; end if;
  begin img := decode(coalesce(p_foto, ''), 'base64'); exception when others then img := null; end;
  if img is null or octet_length(img) < 1000 or octet_length(img) > 600000
     or not (substr(img, 1, 3) = '\xffd8ff'::bytea or substr(img, 1, 8) = '\x89504e470d0a1a0a'::bytea) then
    raise exception 'Foto bukti tidak terbaca. Pilih foto atau tangkapan layar bukti transfer.' using errcode = '22023';
  end if;
  if (select count(*) from pembayaran b join tagihan t on t.id = b.tagihan_id where t.pesanan_id = p.id and b.status = 'menunggu') >= 5 then
    raise exception 'Bukti sebelumnya masih dicek. Tunggu kabar dari Atelier Dua Kenari.' using errcode = 'P0001';
  end if;
  insert into pembayaran(tagihan_id, jumlah, cara, dari_klien, bukti) values (p_tagihan, p_jumlah, 'transfer', true, img);
  return 'menunggu';
end $$;

revoke all on function kenari.pesanan_buat(uuid, text, text, date, bigint, bigint), kenari.tagihan_tambah(uuid, text, bigint, date),
  kenari.bayar_catat(uuid, bigint, text, text), kenari.bayar_putus(uuid, boolean, text), kenari.pesanan_batal(uuid, boolean), kenari.bayar_foto(uuid),
  kenari.pesanan_klien(text), kenari.bayar_bukti(text, uuid, bigint, text) from public;
grant execute on function kenari.pesanan_buat(uuid, text, text, date, bigint, bigint), kenari.tagihan_tambah(uuid, text, bigint, date),
  kenari.bayar_catat(uuid, bigint, text, text), kenari.bayar_putus(uuid, boolean, text), kenari.pesanan_batal(uuid, boolean), kenari.bayar_foto(uuid) to authenticated;
grant execute on function kenari.pesanan_klien(text), kenari.bayar_bukti(text, uuid, bigint, text) to anon, authenticated;


-- ===================== Calon Klien (formulir tanya website) (produk/calon-klien/supabase/calon.sql)
-- Calon Klien · Atelier Dua Kenari (gelombang 2 sisi usaha: saran 1–6).
-- Formulir tanya di website → daftar calon klien di dasbor pemilik (tahap: baru → dibalas → penawaran → dp / batal + alasan),
-- sumber klien, lalu "Jadikan acara" membuat acara draf yang siap diberi pesanan & tagihan (produk/pesanan).
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql dan produk/pesanan/supabase/pesanan.sql (butuh events, is_pemilik, pesanan, uang_aturan). Aman diulang. Tidak mengubah kolom events/guests.
-- Batalkan: BATAL-calon.sql. Data calon klien hanya untuk pemilik; pengunjung website hanya bisa MENGIRIM lewat tanya_kirim.

create table if not exists kenari.calon_klien (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (char_length(nama) between 1 and 80),
  wa text not null check (wa ~ '^[0-9]{8,15}$'),
  tanggal_acara date,
  jenis_acara text not null default 'pernikahan' check (jenis_acara in ('pernikahan', 'lamaran', 'ulang_tahun', 'perusahaan', 'lain')),
  jumlah_tamu int check (jumlah_tamu between 1 and 20000),
  lokasi text not null default '' check (char_length(lokasi) <= 120),
  layanan text[] not null default '{}' check (cardinality(layanan) <= 10),
  pesan text not null default '' check (char_length(pesan) <= 500),
  sumber text not null default 'lain' check (sumber in ('instagram', 'tiktok', 'google', 'teman', 'vendor', 'wa', 'lain')),
  tahap text not null default 'baru' check (tahap in ('baru', 'dibalas', 'penawaran', 'dp', 'batal')),
  alasan_batal text check (alasan_batal is null or alasan_batal in ('harga', 'tanggal_penuh', 'pilih_vendor_lain', 'acara_batal', 'tidak_membalas', 'lain')),
  dibalas timestamptz,
  penawaran timestamptz,
  event_id uuid references kenari.events(id) on delete set null,
  catatan text not null default '' check (char_length(catatan) <= 500),
  dari_website boolean not null default false,
  dibuat timestamptz not null default now()
);
create index if not exists calon_klien_dibuat on kenari.calon_klien (dibuat desc);

alter table kenari.calon_klien enable row level security;
revoke all on kenari.calon_klien from anon;
grant select, insert, update, delete on kenari.calon_klien to authenticated;
drop policy if exists calon_pemilik on kenari.calon_klien;
create policy calon_pemilik on kenari.calon_klien for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik());

-- ---------- Ajak teman (saran 39) ----------
-- Tiap klien yang acaranya selesai mendapat kode (mis. RINA-4821) di WA tawaran lanjutan H+14. Calon klien baru mengisi kode itu
-- di formulir tanya; di dasbor tercatat dia datang dari acara siapa. Hadiah dicatat terpisah setelah pemilik menentukan hadiahnya.
create table if not exists kenari.ajak_kode (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  kode text not null unique check (kode ~ '^[A-Z]{2,8}-[0-9]{4}$'),
  dibuat timestamptz not null default now()
);
alter table kenari.ajak_kode enable row level security;
revoke all on kenari.ajak_kode from anon;
revoke insert, update, delete on kenari.ajak_kode from authenticated;            -- kode hanya dibuat lewat ajak_kode_buat
grant select on kenari.ajak_kode to authenticated;
drop policy if exists ajak_pemilik on kenari.ajak_kode;
create policy ajak_pemilik on kenari.ajak_kode for select to authenticated using (kenari.is_pemilik());
alter table kenari.calon_klien add column if not exists ajak_kode text check (ajak_kode is null or char_length(ajak_kode) <= 20);
alter table kenari.calon_klien add column if not exists ajak_event uuid references kenari.events(id) on delete set null;

-- ---------- Pengunjung website ----------
-- Kirim formulir tanya. p_madu = kolom jebakan (tersembunyi; diisi = robot, diterima diam-diam tanpa disimpan).
-- Batas: nomor WA yang sama sekali per 10 menit; 150 kiriman per hari untuk seluruh website.
-- p_kode = kode ajak teman (boleh kosong). Kode yang tidak dikenal tetap disimpan apa adanya, tanpa memberi tahu pengirim
-- apakah kodenya benar (supaya kode orang lain tidak bisa ditebak-tebak).
drop function if exists kenari.tanya_kirim(text, text, date, text, int, text, text[], text, text, text);
create or replace function kenari.tanya_kirim(p_nama text, p_wa text, p_tanggal date, p_jenis text, p_tamu int, p_lokasi text,
  p_layanan text[], p_pesan text, p_sumber text, p_madu text default '', p_kode text default '') returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare v_wa text := regexp_replace(coalesce(p_wa, ''), '[^0-9]', '', 'g'); bersih text;
  v_kode text := nullif(left(upper(regexp_replace(coalesce(p_kode, ''), '[^A-Za-z0-9-]', '', 'g')), 20), '');
  v_ajak uuid := (select event_id from ajak_kode where kode = v_kode);
begin
  if coalesce(p_madu, '') <> '' then return 'ok'; end if;
  if v_wa like '0%' then v_wa := '62' || substr(v_wa, 2); end if;
  if v_wa !~ '^[0-9]{8,15}$' then raise exception 'Nomor WhatsApp belum benar' using errcode = '22023'; end if;
  bersih := left(btrim(regexp_replace(regexp_replace(coalesce(p_nama, ''), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g')), 80);
  if bersih = '' then raise exception 'Nama belum diisi' using errcode = '22023'; end if;
  if p_tanggal is not null and (p_tanggal < (now() at time zone 'Asia/Makassar')::date or p_tanggal > (now() at time zone 'Asia/Makassar')::date + 1100) then
    raise exception 'Tanggal acara belum benar' using errcode = '22023';
  end if;
  if exists (select 1 from calon_klien where calon_klien.wa = v_wa and dibuat > now() - interval '10 minutes') then return 'ok'; end if; -- kirim dobel
  if (select count(*) from calon_klien where dari_website and dibuat > now() - interval '1 day') >= 150 then
    raise exception 'Formulir sedang ramai. Langsung chat WhatsApp kami saja.' using errcode = 'P0001';
  end if;
  insert into calon_klien(nama, wa, tanggal_acara, jenis_acara, jumlah_tamu, lokasi, layanan, pesan, sumber, dari_website, ajak_kode, ajak_event)
  values (bersih, v_wa, p_tanggal,
    case when p_jenis in ('pernikahan', 'lamaran', 'ulang_tahun', 'perusahaan', 'lain') then p_jenis else 'lain' end,
    case when p_tamu between 1 and 20000 then p_tamu end,
    left(btrim(regexp_replace(coalesce(p_lokasi, ''), '[[:cntrl:]<>]', '', 'g')), 120),
    coalesce((select array_agg(distinct x) from unnest(coalesce(p_layanan, '{}')) x where x ~ '^[a-z-]{2,30}$'), '{}')::text[],
    left(btrim(regexp_replace(coalesce(p_pesan, ''), '[[:cntrl:]<>]', ' ', 'g')), 500),
    case when v_ajak is not null then 'teman' when p_sumber in ('instagram', 'tiktok', 'google', 'teman', 'vendor', 'wa', 'lain') then p_sumber else 'lain' end,
    true, v_kode, v_ajak);
  return 'ok';
end $$;

-- ---------- Pemilik ----------
-- Jadikan acara: membuat acara DRAF (nama + tanggal dari calon klien), lalu pemilik membuat pesanan & tagihan di tab Uang.
create or replace function kenari.calon_jadikan(p_calon uuid) returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare c calon_klien; dasar text; s text; n int := 1; v uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into c from calon_klien where id = p_calon for update;
  if c.id is null then raise exception 'Calon klien tidak ditemukan' using errcode = 'P0002'; end if;
  if c.event_id is not null then return (select slug from events where id = c.event_id); end if;
  dasar := left(trim(both '-' from regexp_replace(lower(c.nama), '[^a-z0-9]+', '-', 'g')), 40);
  if char_length(dasar) < 3 then dasar := 'acara'; end if;
  dasar := dasar || coalesce('-' || to_char(c.tanggal_acara, 'DDMMYY'), '');
  s := dasar;
  while exists (select 1 from events where slug = s) loop n := n + 1; s := dasar || '-' || n; end loop;
  insert into events(slug, style, status, config)
  values (s, 'jawa', 'draft', jsonb_strip_nulls(jsonb_build_object('names', jsonb_build_array(c.nama),
    'date', case when c.tanggal_acara is not null then to_char(c.tanggal_acara, 'YYYY-MM-DD') || 'T10:00' end,
    'venue', nullif(c.lokasi, ''), 'paket', '{}'::jsonb)))
  returning id into v;
  update calon_klien set event_id = v, tahap = case when tahap in ('baru', 'dibalas') then 'penawaran' else tahap end,
    penawaran = coalesce(penawaran, now()) where id = c.id;
  return s;
end $$;

-- Pemilik: kode ajak teman untuk satu acara (dibuat sekali, dipakai ulang). Awalan dari nama pertama mempelai.
create or replace function kenari.ajak_kode_buat(p_event uuid) returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare k text; dasar text;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select kode into k from ajak_kode where event_id = p_event;
  if k is not null then return k; end if;
  select left(upper(regexp_replace(translate(coalesce(config->'names'->>0, ''), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜàáâãäèéêëìíîïòóôõöùúûü', 'AAAAAEEEEIIIIOOOOOUUUUaaaaaeeeeiiiiooooouuuu'), '[^A-Za-z]', '', 'g')), 8)
    into dasar from events where id = p_event;
  if dasar is null then raise exception 'Acara tidak ditemukan' using errcode = 'P0002'; end if;
  if char_length(dasar) < 2 then dasar := 'KENARI'; end if;
  loop
    k := dasar || '-' || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not exists (select 1 from ajak_kode where kode = k);
  end loop;
  insert into ajak_kode(event_id, kode) values (p_event, k);
  return k;
end $$;

revoke all on function kenari.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text), kenari.calon_jadikan(uuid), kenari.ajak_kode_buat(uuid) from public;
grant execute on function kenari.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text) to anon, authenticated;
grant execute on function kenari.ajak_kode_buat(uuid) to authenticated;
grant execute on function kenari.calon_jadikan(uuid) to authenticated;

-- ---------- Hadiah ajak teman (pemilik 16 Des: teman diskon 10%, pengajak voucher 30% untuk booking berikutnya, tanpa batas rupiah) ----------
-- Diskon teman dipotong saat pesanan dibuat (ajak_pesanan_buat). Voucher pengajak TERBIT OTOMATIS saat DP teman masuk (pesanan
-- teman jadi terkunci/lunas), berlaku ajak_voucher_hari, sekali pakai, boleh dipakai keluarga. Biaya promo = kolom nilai.
alter table kenari.uang_aturan add column if not exists ajak_teman_persen smallint not null default 10 check (ajak_teman_persen between 0 and 100);
alter table kenari.uang_aturan add column if not exists ajak_voucher_persen smallint not null default 30 check (ajak_voucher_persen between 0 and 100);
alter table kenari.uang_aturan add column if not exists ajak_voucher_hari smallint not null default 365 check (ajak_voucher_hari between 30 and 1100);
create table if not exists kenari.ajak_hadiah (
  id uuid primary key default gen_random_uuid(),
  jenis text not null check (jenis in ('diskon_teman', 'voucher')),
  kode text unique check (kode is null or kode ~ '^VC-[A-Z0-9]{6}$'),               -- hanya voucher
  calon_id uuid references kenari.calon_klien(id) on delete set null,            -- teman yang memesan
  pengajak_event uuid references kenari.events(id) on delete set null,
  untuk_event uuid references kenari.events(id) on delete set null,              -- acara yang memakai diskon/voucher
  persen smallint not null check (persen between 0 and 100),
  nilai bigint not null default 0 check (nilai >= 0),                             -- rupiah yang dipotong (biaya promo)
  berlaku_sampai date,
  dipakai timestamptz,
  dikirim timestamptz,                                                            -- voucher sudah dikirim ke pengajak (WA)
  dibuat timestamptz not null default now()
);
create unique index if not exists ajak_hadiah_voucher_per_calon on kenari.ajak_hadiah (calon_id) where jenis = 'voucher';
create unique index if not exists ajak_hadiah_diskon_per_acara on kenari.ajak_hadiah (untuk_event) where jenis = 'diskon_teman';
alter table kenari.ajak_hadiah enable row level security;
revoke all on kenari.ajak_hadiah from anon, authenticated;
grant select, update (dikirim) on kenari.ajak_hadiah to authenticated;
drop policy if exists ajak_hadiah_pemilik on kenari.ajak_hadiah;
create policy ajak_hadiah_pemilik on kenari.ajak_hadiah for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik());

-- Voucher terbit saat pesanan teman pertama kali terkunci/lunas (DP cocok). Sekali per teman; batal setelahnya tidak menarik voucher.
create or replace function kenari.ajak__voucher() returns trigger
language plpgsql security definer set search_path = kenari as $$
declare c calon_klien; a uang_aturan; k text;
begin
  if new.status not in ('terkunci', 'lunas') or (tg_op = 'UPDATE' and old.status in ('terkunci', 'lunas')) then return new; end if;
  select * into c from calon_klien where event_id = new.event_id and ajak_event is not null and ajak_event <> new.event_id limit 1;
  if c.id is null or exists (select 1 from ajak_hadiah where calon_id = c.id and jenis = 'voucher') then return new; end if;
  select * into a from uang_aturan where id = 1;
  loop
    k := 'VC-' || upper(substr(translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=01lIoO', ''), 1, 6));
    exit when char_length(k) = 9 and not exists (select 1 from ajak_hadiah where kode = k);
  end loop;
  insert into ajak_hadiah(jenis, kode, calon_id, pengajak_event, persen, berlaku_sampai)
  values ('voucher', k, c.id, c.ajak_event, coalesce(a.ajak_voucher_persen, 30), (now() at time zone 'Asia/Makassar')::date + coalesce(a.ajak_voucher_hari, 365));
  return new;
end $$;
revoke all on function kenari.ajak__voucher() from public, anon, authenticated;
drop trigger if exists ajak_voucher on kenari.pesanan;
create trigger ajak_voucher after insert or update of status on kenari.pesanan for each row execute function kenari.ajak__voucher();

-- Pemilik: info diskon untuk pesanan baru (apakah acara ini datang dari kode teman).
create or replace function kenari.ajak_info(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare c calon_klien;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into c from calon_klien where event_id = p_event and ajak_event is not null and ajak_event <> p_event limit 1;
  if c.id is null then return null; end if;
  return jsonb_build_object('persen', (select ajak_teman_persen from uang_aturan where id = 1), 'kode', c.ajak_kode,
    'pengajak', (select coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug) from events e where e.id = c.ajak_event));
end $$;

-- Pemilik: cek voucher sebelum dipakai.
create or replace function kenari.voucher_cek(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare h ajak_hadiah;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into h from ajak_hadiah where jenis = 'voucher' and kode = upper(btrim(coalesce(p_kode, '')));
  if h.id is null then raise exception 'Kode voucher tidak ditemukan' using errcode = 'P0002'; end if;
  if h.dipakai is not null then raise exception 'Voucher sudah dipakai' using errcode = 'P0001'; end if;
  if h.berlaku_sampai < (now() at time zone 'Asia/Makassar')::date then raise exception 'Voucher sudah lewat masa berlaku' using errcode = 'P0001'; end if;
  return jsonb_build_object('kode', h.kode, 'persen', h.persen, 'berlaku_sampai', h.berlaku_sampai,
    'pengajak', (select coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug) from events e where e.id = h.pengajak_event));
end $$;

-- Pemilik: buat pesanan dengan diskon teman dan/atau voucher. Potongan dihitung di sini dari harga normal (keduanya dari harga awal).
create or replace function kenari.ajak_pesanan_buat(p_event uuid, p_klien text, p_wa text, p_tanggal date, p_harga bigint, p_jaminan bigint default 0,
  p_teman boolean default false, p_voucher text default '') returns uuid
language plpgsql volatile security definer set search_path = kenari as $$
declare c calon_klien; h ajak_hadiah; pt int := 0; pv int := 0; ct bigint := 0; cv bigint := 0; v uuid; ket text[] := '{}';
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_harga is null or p_harga < 0 then raise exception 'Jumlah tidak valid' using errcode = '22023'; end if;
  if p_teman then
    select * into c from calon_klien where event_id = p_event and ajak_event is not null and ajak_event <> p_event limit 1;
    if c.id is null then raise exception 'Acara ini tidak datang dari kode ajak teman' using errcode = 'P0001'; end if;
    pt := (select ajak_teman_persen from uang_aturan where id = 1);
    ct := round(p_harga * pt / 100.0);
    ket := ket || format('diskon ajak teman %s%% (kode %s) -%s', pt, c.ajak_kode, ct);
  end if;
  if nullif(btrim(coalesce(p_voucher, '')), '') is not null then
    perform voucher_cek(p_voucher);
    select * into h from ajak_hadiah where jenis = 'voucher' and kode = upper(btrim(p_voucher)) for update;
    if h.dipakai is not null then raise exception 'Voucher sudah dipakai' using errcode = 'P0001'; end if; -- dua pesanan bersamaan
    pv := h.persen; cv := round(p_harga * pv / 100.0);
    ket := ket || format('voucher %s %s%% -%s', h.kode, pv, cv);
  end if;
  v := pesanan_buat(p_event, p_klien, p_wa, p_tanggal, greatest(p_harga - ct - cv, 0), p_jaminan);
  if cardinality(ket) > 0 then
    update pesanan set catatan = left(format('Harga normal %s; %s', p_harga, array_to_string(ket, '; ')), 500) where id = v;
  end if;
  if ct > 0 or p_teman then
    insert into ajak_hadiah(jenis, calon_id, pengajak_event, untuk_event, persen, nilai, dipakai) values ('diskon_teman', c.id, c.ajak_event, p_event, pt, ct, now());
  end if;
  if h.id is not null then update ajak_hadiah set dipakai = now(), untuk_event = p_event, nilai = cv where id = h.id; end if;
  return v;
end $$;
revoke all on function kenari.ajak_info(uuid), kenari.voucher_cek(text), kenari.ajak_pesanan_buat(uuid, text, text, date, bigint, bigint, boolean, text) from public;
grant execute on function kenari.ajak_info(uuid), kenari.voucher_cek(text), kenari.ajak_pesanan_buat(uuid, text, text, date, bigint, bigint, boolean, text) to authenticated;


-- ===================== Kuis Pengantin Live (produk/kuis-pengantin/supabase/kuis.sql)
-- Kuis Pengantin Live · Atelier Dua Kenari
-- Soal tampil di TV, tamu menjawab dari HP (tombol warna + bentuk), papan skor, juara dengan kode 4 angka.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh events, is_pemilik). Aman diulang. Tidak mengubah events/guests.
-- Batalkan: BATAL-kuis.sql.
-- Aktif hanya bila events.config.paket punya "kuis-pengantin" (atau acara CONTOH).
-- Tamu tidak menyentuh tabel; hanya fungsi kuis_* di bawah. Kru memajukan kuis dengan kode kuis (dibuat pemilik di dasbor).
-- Waktu jawab dihitung di server: 3 detik baca, 15 detik jawab, toleransi sinyal 2 detik.
-- Kunci jawaban tidak pernah dikirim selama soal masih dibuka.

create extension if not exists pgcrypto;

-- Pilihan: 2–4 teks, masing-masing 1–40 huruf.
create or replace function kenari.kuis__pilihan_ok(p text[]) returns boolean language sql immutable as $$
  select cardinality(p) between 2 and 4 and coalesce((select bool_and(x is not null and char_length(btrim(x)) between 1 and 40) from unnest(p) x), false)
$$;

create table if not exists kenari.kuis_soal (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  urut smallint not null check (urut between 1 and 10),
  teks text not null check (char_length(teks) between 3 and 140),
  pilihan text[] not null check (kenari.kuis__pilihan_ok(pilihan)),
  benar smallint not null check (benar >= 0 and benar < cardinality(pilihan)),
  unique (event_id, urut)
);
create table if not exists kenari.kuis_sesi (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  kunci_hash text,                                                              -- kode kru (bcrypt); kode asli hanya tampil sekali
  tahap text not null default 'tutup' check (tahap in ('tutup', 'tunggu', 'soal', 'kunci', 'juara', 'selesai')),
  -- tutup = TV Digicam biasa; tunggu = TV menampilkan QR kuis; soal/kunci = per soal; juara = 3 besar; selesai = kembali ke Digicam, hasil tetap
  soal_ke smallint not null default 0 check (soal_ke between 0 and 10),
  mulai timestamptz,                                                            -- saat soal ini muncul di TV
  kuota_juara smallint not null default 3 check (kuota_juara between 1 and 10),
  diubah timestamptz not null default now()
);
create table if not exists kenari.kuis_peserta (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  sesi_hash text not null,                                                      -- hash sesi acak di HP tamu, bukan data pribadi
  nama text not null check (char_length(nama) between 1 and 30),
  kode text not null check (kode ~ '^[0-9]{4}$'),                               -- ditunjukkan juara di pelaminan
  dibuat timestamptz not null default now(),
  unique (event_id, sesi_hash)
);
create table if not exists kenari.kuis_jawab (
  peserta_id uuid not null references kenari.kuis_peserta(id) on delete cascade,
  soal_ke smallint not null,
  event_id uuid not null references kenari.events(id) on delete cascade,
  pilih smallint not null check (pilih between 0 and 3),
  benar boolean not null,
  skor int not null check (skor between 0 and 1000),
  dijawab timestamptz not null default now(),
  primary key (peserta_id, soal_ke)
);
create index if not exists kuis_jawab_acara on kenari.kuis_jawab (event_id, soal_ke);

-- ---------- Hak: hanya pemilik membaca/menulis tabel ----------
do $$
declare t text;
begin
  foreach t in array array['kuis_soal', 'kuis_sesi', 'kuis_peserta', 'kuis_jawab'] loop
    execute format('alter table kenari.%I enable row level security', t);
    execute format('revoke all on kenari.%I from anon', t);
    execute format('grant select, insert, update, delete on kenari.%I to authenticated', t);
    execute format('drop policy if exists kuis_pemilik on kenari.%I', t);
    execute format('create policy kuis_pemilik on kenari.%I for all to authenticated using (kenari.is_pemilik()) with check (kenari.is_pemilik())', t);
  end loop;
end $$;
-- Kode kru (kunci_hash) tidak bisa dibaca/diubah langsung, juga oleh pemilik: hanya lewat kuis_kunci_baru.
revoke all on kenari.kuis_sesi from authenticated;
grant select (event_id, tahap, soal_ke, mulai, kuota_juara, diubah), insert (event_id, kuota_juara),
  update (tahap, soal_ke, mulai, kuota_juara, diubah), delete on kenari.kuis_sesi to authenticated;

-- ---------- Internal ----------
create or replace function kenari.kuis__acara(p_slug text) returns uuid
language sql stable security definer set search_path = kenari as $$
  select id from events where slug = p_slug and status <> 'archived'
    and (config->'paket' ? 'kuis-pengantin' or coalesce((config->>'is_sample')::boolean, false))
$$;
create or replace function kenari.kuis__sesi_hash(p text) returns text
language plpgsql immutable set search_path = kenari, extensions as $$
begin
  if coalesce(p, '') !~ '^[A-Za-z0-9-]{16,64}$' then raise exception 'Sesi HP tidak valid' using errcode = '22023'; end if;
  return encode(digest(p, 'sha256'), 'hex');
end $$;
-- Soal ke-n menurut urutan (1 = pertama).
create or replace function kenari.kuis__soal(p_event uuid, p_n int) returns kenari.kuis_soal
language sql stable security definer set search_path = kenari as $$
  select * from kuis_soal where event_id = p_event order by urut offset greatest(p_n - 1, 0) limit 1
$$;
-- Papan skor: total per peserta, seri = yang lebih dulu bergabung.
create or replace function kenari.kuis__papan(p_event uuid, p_n int) returns jsonb
language sql stable security definer set search_path = kenari as $$
  select coalesce(jsonb_agg(jsonb_build_object('nama', x.nama, 'skor', x.skor) order by x.skor desc, x.dibuat), '[]') from (
    select p.nama, p.dibuat, coalesce(sum(j.skor), 0)::int as skor from kuis_peserta p
    left join kuis_jawab j on j.peserta_id = p.id
    where p.event_id = p_event group by p.id order by 3 desc, p.dibuat limit p_n) x
$$;
create or replace function kenari.kuis__kru(p_slug text, p_kunci text) returns uuid
language plpgsql stable security definer set search_path = kenari, extensions as $$
declare v uuid := kuis__acara(p_slug);
begin
  if v is not null and (is_pemilik() or exists (select 1 from kuis_sesi s where s.event_id = v and s.kunci_hash is not null
       and char_length(coalesce(p_kunci, '')) between 6 and 40 and s.kunci_hash = crypt(lower(btrim(p_kunci)), s.kunci_hash))) then
    return v;
  end if;
  raise exception 'Kode kuis salah' using errcode = '28000';
end $$;
revoke all on function kenari.kuis__acara(text), kenari.kuis__sesi_hash(text), kenari.kuis__soal(uuid, int), kenari.kuis__papan(uuid, int),
  kenari.kuis__kru(text, text) from public, anon, authenticated;

-- ---------- Untuk semua (TV, HP tamu, HP kru) ----------
-- Keadaan kuis. p_sesi (opsional, HP tamu) menambah "saya": nama, kode, jawaban soal ini, skor & peringkat.
create or replace function kenari.kuis_status(p_slug text, p_sesi text default null) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare v uuid := kuis__acara(p_slug); s kuis_sesi; q kuis_soal; n int; r jsonb; me kuis_peserta; buka boolean;
begin
  if v is null then return null; end if;
  select * into s from kuis_sesi where event_id = v;
  if s.event_id is null then s.tahap := 'tutup'; s.soal_ke := 0; s.kuota_juara := 3; end if;
  n := (select count(*) from kuis_soal where event_id = v);
  r := jsonb_build_object('tahap', s.tahap, 'soal_ke', s.soal_ke, 'total', n, 'sekarang', now(), 'baca', 3, 'jawab', 15,
         'peserta', (select count(*) from kuis_peserta where event_id = v), 'siap', n > 0);
  buka := s.tahap in ('soal', 'kunci') and s.soal_ke > 0;
  if buka then
    q := kuis__soal(v, s.soal_ke);
    r := r || jsonb_build_object('soal', jsonb_build_object('teks', q.teks, 'pilihan', to_jsonb(q.pilihan), 'mulai', s.mulai),
           'dijawab', (select count(*) from kuis_jawab where event_id = v and soal_ke = s.soal_ke));
  end if;
  if s.tahap = 'kunci' then
    r := r || jsonb_build_object('benar', q.benar, 'papan', kuis__papan(v, 5),
           'hitung', (select jsonb_agg((select count(*) from kuis_jawab j where j.event_id = v and j.soal_ke = s.soal_ke and j.pilih = i) order by i)
                      from generate_series(0, cardinality(q.pilihan) - 1) i));
  elsif s.tahap in ('juara', 'selesai') then
    r := r || jsonb_build_object('juara', kuis__papan(v, s.kuota_juara));
  end if;
  if p_sesi is not null then
    select * into me from kuis_peserta where event_id = v and sesi_hash = kuis__sesi_hash(p_sesi);
    if me.id is not null then
      r := r || jsonb_build_object('saya', jsonb_build_object('nama', me.nama, 'kode', me.kode,
        'pilih', (select pilih from kuis_jawab where peserta_id = me.id and soal_ke = s.soal_ke),
        'benar', case when s.tahap <> 'soal' then (select benar from kuis_jawab where peserta_id = me.id and soal_ke = s.soal_ke) end,
        'skor', (select coalesce(sum(skor), 0) from kuis_jawab where peserta_id = me.id and not (s.tahap = 'soal' and soal_ke = s.soal_ke)),
        'peringkat', case when s.tahap <> 'soal' then (select count(*) + 1 from (
            select p.id, p.dibuat, coalesce(sum(j.skor), 0) t from kuis_peserta p left join kuis_jawab j on j.peserta_id = p.id
            where p.event_id = v group by p.id) o
          where o.t > (select coalesce(sum(skor), 0) from kuis_jawab where peserta_id = me.id)
             or (o.t = (select coalesce(sum(skor), 0) from kuis_jawab where peserta_id = me.id) and o.dibuat < me.dibuat)) end));
    end if;
  end if;
  return r;
end $$;

-- Tamu bergabung (atau ganti nama). Nama dibersihkan dan dipotong 30 huruf. Maks. 400 peserta per acara.
create or replace function kenari.kuis_gabung(p_slug text, p_sesi text, p_nama text) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare v uuid := kuis__acara(p_slug); h text := kuis__sesi_hash(p_sesi); nm text; me kuis_peserta;
begin
  if v is null then raise exception 'Kuis tidak ditemukan' using errcode = 'P0002'; end if;
  nm := left(btrim(regexp_replace(regexp_replace(coalesce(p_nama, ''), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g')), 30);
  if char_length(nm) < 1 then raise exception 'Nama belum diisi' using errcode = '22023'; end if;
  update kuis_peserta set nama = nm where event_id = v and sesi_hash = h returning * into me;
  if me.id is null then
    if (select count(*) from kuis_peserta where event_id = v) >= 400 then raise exception 'Peserta kuis sudah penuh' using errcode = 'P0001'; end if;
    insert into kuis_peserta(event_id, sesi_hash, nama, kode) values (v, h, nm, lpad((floor(random() * 10000))::int::text, 4, '0'))
    on conflict (event_id, sesi_hash) do update set nama = excluded.nama returning * into me;
  end if;
  return jsonb_build_object('nama', me.nama, 'kode', me.kode);
end $$;

-- Tamu menjawab soal yang sedang dibuka. Satu jawaban per soal; kirim ulang = jawaban pertama (tidak bisa diganti).
-- Skor: benar = 500 + bonus cepat sampai 500 (dihitung dari waktu server), salah = 0.
create or replace function kenari.kuis_jawab(p_slug text, p_sesi text, p_soal_ke int, p_pilih int) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare v uuid := kuis__acara(p_slug); s kuis_sesi; q kuis_soal; pid uuid; lama int; t numeric; ok boolean;
begin
  if v is null then raise exception 'Kuis tidak ditemukan' using errcode = 'P0002'; end if;
  select id into pid from kuis_peserta where event_id = v and sesi_hash = kuis__sesi_hash(p_sesi);
  if pid is null then raise exception 'Isi nama dulu' using errcode = 'P0002'; end if;
  select pilih into lama from kuis_jawab where peserta_id = pid and soal_ke = p_soal_ke;
  if lama is not null then return jsonb_build_object('pilih', lama); end if;
  select * into s from kuis_sesi where event_id = v;
  t := extract(epoch from now() - s.mulai) - 3;                                 -- detik sejak tombol jawab muncul
  if s.tahap is distinct from 'soal' or s.soal_ke <> p_soal_ke or t < -0.5 or t > 17 then
    raise exception 'Waktu menjawab soal ini sudah habis' using errcode = 'P0001';
  end if;
  q := kuis__soal(v, p_soal_ke);
  if p_pilih is null or p_pilih < 0 or p_pilih >= cardinality(q.pilihan) then raise exception 'Pilihan tidak valid' using errcode = '22023'; end if;
  ok := p_pilih = q.benar;
  insert into kuis_jawab(peserta_id, soal_ke, event_id, pilih, benar, skor)
  values (pid, p_soal_ke, v, p_pilih, ok, case when ok then 500 + round(500 * (1 - least(greatest(t, 0), 15) / 15))::int else 0 end)
  on conflict do nothing;
  return jsonb_build_object('pilih', (select pilih from kuis_jawab where peserta_id = pid and soal_ke = p_soal_ke));
end $$;

-- ---------- Untuk kru (kode kuis) atau pemilik ----------
-- Satu tombol "maju". p_dari = keadaan yang dilihat kru ('soal:2'); kalau sudah berubah (tombol ditekan dua kali,
-- clicker + HP bersamaan) tidak terjadi apa-apa, jadi tidak ada soal yang terlewat.
create or replace function kenari.kuis_maju(p_slug text, p_kunci text, p_dari text) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare v uuid := kuis__kru(p_slug, p_kunci); s kuis_sesi; n int;
begin
  insert into kuis_sesi(event_id) values (v) on conflict do nothing;
  select * into s from kuis_sesi where event_id = v for update;
  n := (select count(*) from kuis_soal where event_id = v);
  if p_dari is distinct from s.tahap || ':' || s.soal_ke then return kuis_status(p_slug); end if;
  if s.tahap = 'tutup' then
    if n = 0 then raise exception 'Soal kuis belum diisi' using errcode = 'P0001'; end if;
    update kuis_sesi set tahap = 'tunggu', diubah = now() where event_id = v;
  elsif s.tahap = 'tunggu' then
    if n = 0 then raise exception 'Soal kuis belum diisi' using errcode = 'P0001'; end if;
    update kuis_sesi set tahap = 'soal', soal_ke = 1, mulai = now(), diubah = now() where event_id = v;
  elsif s.tahap = 'soal' then
    update kuis_sesi set tahap = 'kunci', diubah = now() where event_id = v;
  elsif s.tahap = 'kunci' and s.soal_ke < n then
    update kuis_sesi set tahap = 'soal', soal_ke = s.soal_ke + 1, mulai = now(), diubah = now() where event_id = v;
  elsif s.tahap = 'kunci' then
    update kuis_sesi set tahap = 'juara', diubah = now() where event_id = v;
  elsif s.tahap = 'juara' then
    update kuis_sesi set tahap = 'selesai', diubah = now() where event_id = v;
  end if;
  return kuis_status(p_slug);
end $$;

-- Kru memeriksa juara di pelaminan: nama + kode 4 angka (kode tidak tampil di TV).
create or replace function kenari.kuis_juara(p_slug text, p_kunci text) returns jsonb
language plpgsql stable security definer set search_path = kenari as $$
declare v uuid := kuis__kru(p_slug, p_kunci);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('nama', x.nama, 'kode', x.kode, 'skor', x.skor) order by x.skor desc, x.dibuat), '[]') from (
    select p.nama, p.kode, p.dibuat, coalesce(sum(j.skor), 0)::int skor from kuis_peserta p left join kuis_jawab j on j.peserta_id = p.id
    where p.event_id = v group by p.id order by 4 desc, p.dibuat
    limit (select coalesce(max(kuota_juara), 3) from kuis_sesi where event_id = v)) x);
end $$;

-- Mulai ulang dari awal (uji 10 menit sebelum acara, atau ulang di acara): semua jawaban & peserta dihapus, TV kembali ke Digicam.
create or replace function kenari.kuis_ulang(p_slug text, p_kunci text) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare v uuid := kuis__kru(p_slug, p_kunci);
begin
  delete from kuis_peserta where event_id = v;                                  -- jawaban ikut terhapus (cascade)
  insert into kuis_sesi(event_id) values (v) on conflict (event_id) do update set tahap = 'tutup', soal_ke = 0, mulai = null, diubah = now();
  return kuis_status(p_slug);
end $$;

-- ---------- Pemilik ----------
-- Buat (atau ganti) kode kuis untuk kru: 8 huruf/angka, hanya tampil sekali.
create or replace function kenari.kuis_kunci_baru(p_slug text) returns text
language plpgsql volatile security definer set search_path = kenari, extensions as $$
declare v uuid; c text;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select id into v from events where slug = p_slug;
  if v is null then raise exception 'Acara tidak ditemukan' using errcode = 'P0002'; end if;
  c := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 8));
  insert into kuis_sesi(event_id, kunci_hash) values (v, crypt(c, gen_salt('bf')))
  on conflict (event_id) do update set kunci_hash = excluded.kunci_hash, diubah = now();
  return c;
end $$;

revoke all on function kenari.kuis_status(text, text), kenari.kuis_gabung(text, text, text), kenari.kuis_jawab(text, text, int, int),
  kenari.kuis_maju(text, text, text), kenari.kuis_juara(text, text), kenari.kuis_ulang(text, text), kenari.kuis_kunci_baru(text) from public;
grant execute on function kenari.kuis_status(text, text), kenari.kuis_gabung(text, text, text), kenari.kuis_jawab(text, text, int, int),
  kenari.kuis_maju(text, text, text), kenari.kuis_juara(text, text), kenari.kuis_ulang(text, text) to anon, authenticated;
grant execute on function kenari.kuis_kunci_baru(text) to authenticated;


-- ===================== Kuesioner klien + portal acara (butuh Pesanan & Kru Acara) (produk/pesanan/supabase/kuesioner.sql)
-- Kuesioner klien + portal acara satu halaman (riset 16 Des 2026, gelombang 1). Butuh pesanan.sql dan kru-acara.sql.
-- Klien mengisi lewat halaman tagihan yang sama (produk/pesanan/#t=<token>); pemilik melihat jawaban di tab Uang
-- dan menyalinnya ke brief kru (hanya kolom brief yang masih kosong). Dua sakelar di uang_aturan, bawaan MATI.
-- Edit klien dikunci 2 hari sebelum acara. Aman diulang. Batal: BATAL-kuesioner.sql.

alter table kenari.uang_aturan add column if not exists kuesioner_aktif boolean not null default false;
alter table kenari.uang_aturan add column if not exists portal_aktif boolean not null default false;

create table if not exists kenari.kuesioner (
  pesanan_id uuid primary key references kenari.pesanan(id) on delete cascade,
  narahubung_nama text not null default '' check (char_length(narahubung_nama) <= 40),
  narahubung_wa text check (narahubung_wa is null or narahubung_wa ~ '^[0-9]{8,15}$'),
  gedung text not null default '' check (char_length(gedung) <= 120),
  alamat text not null default '' check (char_length(alamat) <= 300),
  peta text not null default '' check (peta = '' or (char_length(peta) <= 500 and peta ~ '^https://[^[:space:]<>"]+$')),
  jam_masuk time,                                                              -- boleh masuk gedung
  jam_mulai time,                                                              -- acara mulai
  jam_selesai time,                                                            -- acara selesai
  tamu int check (tamu between 1 and 5000),                                    -- perkiraan jumlah tamu
  listrik text check (listrik in ('ada', 'tidak', 'tanya')),                   -- listrik dekat area kami
  sinyal text check (sinyal in ('bagus', 'lemah', 'tidak_ada', 'tidak_tahu')),
  vendor text not null default '' check (char_length(vendor) <= 500),          -- WO, dekor, foto, MC
  catatan text not null default '' check (char_length(catatan) <= 800),
  izin_portofolio text check (izin_portofolio in ('ya', 'tanpa_wajah', 'tidak')),
  diubah timestamptz not null default now(),
  disalin timestamptz                                                          -- terakhir disalin ke brief kru
);

alter table kenari.kuesioner enable row level security;
revoke all on kenari.kuesioner from anon;
revoke insert, update, delete on kenari.kuesioner from authenticated;
grant select on kenari.kuesioner to authenticated;
drop policy if exists kuesioner_pemilik on kenari.kuesioner;
create policy kuesioner_pemilik on kenari.kuesioner for select to authenticated using (kenari.is_pemilik());

-- Klien: sakelar, status kunci, dan isian yang sudah tersimpan. Token salah = null.
create or replace function kenari.kuesioner_klien(p_token text) returns jsonb
language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object(
    'kuesioner', a.kuesioner_aktif, 'portal', a.portal_aktif,
    'kunci', p.status = 'batal' or p.tanggal_acara - 2 <= (now() at time zone 'Asia/Makassar')::date,
    'isi', case when a.kuesioner_aktif then (select to_jsonb(k) - 'pesanan_id' - 'disalin' from kuesioner k where k.pesanan_id = p.id) end)
  from pesanan p cross join uang_aturan a
  where a.id = 1 and char_length(coalesce(p_token, '')) = 36 and p.token = p_token
$$;

-- Klien menyimpan isian (boleh sebagian). Hanya kolom yang dikenal dibaca; teks dipotong ke batasnya.
create or replace function kenari.kuesioner_simpan(p_token text, p_isi jsonb) returns text
language plpgsql volatile security definer set search_path = kenari as $$
declare
  p pesanan; a uang_aturan;
  t text; wa text; jam time[] := '{}'; n int;
begin
  select * into p from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token;
  if p.id is null then raise exception 'Tautan tidak dikenali. Minta tautan baru ke Atelier Dua Kenari.' using errcode = 'P0002'; end if;
  select * into a from uang_aturan where id = 1;
  if not a.kuesioner_aktif then raise exception 'Kuesioner belum dibuka. Hubungi Atelier Dua Kenari.' using errcode = 'P0001'; end if;
  if p.status = 'batal' then raise exception 'Pesanan ini sudah dibatalkan.' using errcode = 'P0001'; end if;
  if p.tanggal_acara - 2 <= (now() at time zone 'Asia/Makassar')::date then
    raise exception 'Isian sudah dikunci karena acara tinggal 2 hari lagi. Kabari perubahan lewat WhatsApp.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_isi) is distinct from 'object' or octet_length(p_isi::text) > 8000 then
    raise exception 'Isian tidak terbaca. Muat ulang halaman lalu coba lagi.' using errcode = '22023';
  end if;

  wa := regexp_replace(coalesce(p_isi->>'narahubung_wa', ''), '\D', '', 'g');
  if wa like '62%' then wa := '0' || substr(wa, 3); end if;
  if wa = '' then wa := null; elsif wa !~ '^[0-9]{8,15}$' then
    raise exception 'Nomor WhatsApp narahubung tidak dikenali. Contoh: 0812 3456 7890.' using errcode = '22023';
  end if;
  t := btrim(coalesce(p_isi->>'peta', ''));
  if t <> '' and (char_length(t) > 500 or t !~ '^https://[^[:space:]<>"]+$') then
    raise exception 'Tautan peta harus diawali https:// (salin dari Google Maps).' using errcode = '22023';
  end if;
  foreach t in array array['jam_masuk', 'jam_mulai', 'jam_selesai'] loop
    begin jam := jam || nullif(btrim(coalesce(p_isi->>t, '')), '')::time;
    exception when others then raise exception 'Jam tidak terbaca. Pakai format 08.30.' using errcode = '22023'; end;
  end loop;
  t := regexp_replace(coalesce(p_isi->>'tamu', ''), '\D', '', 'g');
  n := case when t = '' then null when char_length(t) > 5 then 99999 else t::int end;
  if n is not null and n not between 1 and 5000 then raise exception 'Jumlah tamu antara 1 dan 5000.' using errcode = '22023'; end if;
  if coalesce(p_isi->>'listrik', '') not in ('', 'ada', 'tidak', 'tanya')
     or coalesce(p_isi->>'sinyal', '') not in ('', 'bagus', 'lemah', 'tidak_ada', 'tidak_tahu')
     or coalesce(p_isi->>'izin_portofolio', '') not in ('', 'ya', 'tanpa_wajah', 'tidak') then
    raise exception 'Pilihan tidak dikenali. Muat ulang halaman lalu coba lagi.' using errcode = '22023';
  end if;

  insert into kuesioner as k (pesanan_id, narahubung_nama, narahubung_wa, gedung, alamat, peta, jam_masuk, jam_mulai, jam_selesai,
                              tamu, listrik, sinyal, vendor, catatan, izin_portofolio, diubah)
  values (p.id, left(btrim(coalesce(p_isi->>'narahubung_nama', '')), 40), wa, left(btrim(coalesce(p_isi->>'gedung', '')), 120),
          left(btrim(coalesce(p_isi->>'alamat', '')), 300), btrim(coalesce(p_isi->>'peta', '')), jam[1], jam[2], jam[3], n,
          nullif(p_isi->>'listrik', ''), nullif(p_isi->>'sinyal', ''), left(btrim(coalesce(p_isi->>'vendor', '')), 500),
          left(btrim(coalesce(p_isi->>'catatan', '')), 800), nullif(p_isi->>'izin_portofolio', ''), now())
  on conflict (pesanan_id) do update set
    narahubung_nama = excluded.narahubung_nama, narahubung_wa = excluded.narahubung_wa, gedung = excluded.gedung, alamat = excluded.alamat,
    peta = excluded.peta, jam_masuk = excluded.jam_masuk, jam_mulai = excluded.jam_mulai, jam_selesai = excluded.jam_selesai,
    tamu = excluded.tamu, listrik = excluded.listrik, sinyal = excluded.sinyal, vendor = excluded.vendor, catatan = excluded.catatan,
    izin_portofolio = excluded.izin_portofolio, diubah = now();
  return 'tersimpan';
end $$;

-- Pemilik: salin jawaban ke brief kru. Kolom brief yang sudah terisi TIDAK ditimpa; yang berbeda dikembalikan untuk dicek.
create or replace function kenari.kuesioner_salin(p_pesanan uuid) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare
  k kuesioner; e uuid; b jsonb; patch jsonb := '{}'; diisi text[] := '{}'; beda jsonb := '[]';
  r record;
begin
  if not kenari.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into k from kuesioner where pesanan_id = p_pesanan;
  if k.pesanan_id is null then raise exception 'Klien belum mengisi kuesioner.' using errcode = 'P0002'; end if;
  select event_id into e from pesanan where id = p_pesanan;
  insert into kru_brief(event_id) values (e) on conflict (event_id) do nothing;
  select to_jsonb(x) into b from kru_brief x where event_id = e for update;
  for r in select * from (values
      ('tempat', 'Tempat', nullif(k.gedung, '')), ('peta', 'Peta', nullif(k.peta, '')),
      ('pj_nama', 'Penanggung jawab', nullif(k.narahubung_nama, '')), ('pj_wa', 'WA penanggung jawab', k.narahubung_wa),
      ('jam_masuk', 'Jam masuk gedung', k.jam_masuk::text), ('jam_mulai', 'Jam acara mulai', k.jam_mulai::text),
      ('jam_bongkar', 'Jam bongkar', k.jam_selesai::text),
      ('sinyal', 'Sinyal', case when k.sinyal <> 'tidak_tahu' then k.sinyal end),
      ('colokan', 'Colokan listrik', case k.listrik when 'ada' then 'Kata klien: ada listrik dekat area kami'
                                                    when 'tidak' then 'Kata klien: tidak ada listrik dekat area, bawa terminal panjang'
                                                    when 'tanya' then 'Kata klien: belum tahu, tanyakan ke WO/gedung' end)
    ) v(kolom, label, nilai) where nilai is not null
  loop
    if coalesce(b->>r.kolom, '') = '' then
      patch := patch || jsonb_build_object(r.kolom, r.nilai); diisi := diisi || r.label;
    elsif b->>r.kolom <> r.nilai then
      beda := beda || jsonb_build_object('label', r.label, 'brief', b->>r.kolom, 'klien', r.nilai);
    end if;
  end loop;
  if patch <> '{}' then
    update kru_brief x set (tempat, peta, pj_nama, pj_wa, jam_masuk, jam_mulai, jam_bongkar, sinyal, colokan, diubah) =
      (select n.tempat, n.peta, n.pj_nama, n.pj_wa, n.jam_masuk, n.jam_mulai, n.jam_bongkar, n.sinyal, n.colokan, now()
       from jsonb_populate_record(null::kru_brief, b || patch) n)
    where x.event_id = e;
  end if;
  update kuesioner set disalin = now() where pesanan_id = p_pesanan;
  return jsonb_build_object('diisi', to_jsonb(diisi), 'beda', beda);
end $$;

revoke all on function kenari.kuesioner_klien(text), kenari.kuesioner_simpan(text, jsonb), kenari.kuesioner_salin(uuid) from public;
grant execute on function kenari.kuesioner_klien(text), kenari.kuesioner_simpan(text, jsonb) to anon, authenticated;
revoke execute on function kenari.kuesioner_salin(uuid) from anon;
grant execute on function kenari.kuesioner_salin(uuid) to authenticated;


-- ===================== Satu dasbor: peran staf + riwayat ubahan (produk/pemilik/supabase/staf.sql)
-- Satu dasbor Kenari (T4 + T5, 22 Des 2026): peran staf (pemilik / manajer / admin) + riwayat ubahan & Kembalikan.
-- Ditulis dengan "kenari." seperti produk lain; supabase/gabung.py mengganti ke schema "kenari". Aman diulang.
-- Kesepakatan dengan chat Koi · Satu dasbor pemilik: nama staf, peran_saya(), boleh(text[]) (RANCANGAN/kenari/satu-dasbor).
-- Keamanan: semua akses lewat fungsi security definer yang memeriksa peran di server; tabel staf, staf_acara, riwayat
-- ber-RLS TANPA policy (tidak terbaca langsung oleh siapa pun selain service role). Batal: BATAL-staf.sql.

-- ---------- T4: staf & tugas per acara ----------
create table if not exists kenari.staf (
  user_id uuid primary key references auth.users(id) on delete cascade,
  peran text not null check (peran in ('manajer', 'admin')),
  nama text not null default '' check (char_length(nama) <= 60),
  uang_nyala boolean not null default false,          -- manajer boleh melihat uang hanya bila pemilik menyalakan; admin tidak pernah
  dicabut timestamptz,                                -- terisi = tidak punya akses lagi (diperiksa di setiap panggilan)
  dibuat timestamptz not null default now()
);
create table if not exists kenari.staf_acara (        -- admin hanya melihat acara yang ditugaskan (riset 13.1)
  user_id uuid not null references kenari.staf(user_id) on delete cascade,
  event_id uuid not null references kenari.events(id) on delete cascade,
  dibuat timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table kenari.staf enable row level security;
alter table kenari.staf_acara enable row level security;
revoke all on kenari.staf, kenari.staf_acara from anon, authenticated;

create or replace function kenari.peran_saya() returns text language sql stable security definer set search_path = kenari as $$
  select case when kenari.uid_masuk() is null then null
              when kenari.is_pemilik() then 'pemilik'
              else (select s.peran from kenari.staf s where s.user_id = auth.uid() and s.dicabut is null) end
$$;
create or replace function kenari.boleh(p_peran text[]) returns boolean language sql stable security definer set search_path = kenari as $$
  select coalesce(kenari.is_pemilik() or kenari.peran_saya() = any(p_peran), false)
$$;
create or replace function kenari.boleh_acara(p_event uuid) returns boolean language sql stable security definer set search_path = kenari as $$
  select coalesce(kenari.is_pemilik()
    or kenari.peran_saya() = 'manajer'
    or (kenari.peran_saya() = 'admin' and exists (select 1 from kenari.staf_acara a where a.user_id = auth.uid() and a.event_id = p_event)), false)
$$;
create or replace function kenari.boleh_uang() returns boolean language sql stable security definer set search_path = kenari as $$
  select coalesce(kenari.is_pemilik()
    or exists (select 1 from kenari.staf s where s.user_id = kenari.uid_masuk() and s.dicabut is null and s.peran = 'manajer' and s.uang_nyala), false)
$$;

create or replace function kenari.staf__hanya_pemilik() returns void language plpgsql stable security definer set search_path = kenari as $$
begin
  if not kenari.is_pemilik() then raise exception 'Hanya pemilik yang mengatur staf' using errcode = '42501'; end if;
end $$;

-- Akun staf dibuat dulu di Supabase (Authentication > Add user) atau lewat undangan email; di sini hanya diberi peran.
create or replace function kenari.staf_tambah(p_email text, p_peran text, p_nama text) returns uuid
language plpgsql volatile security definer set search_path = kenari as $$
declare u uuid;
begin
  perform kenari.staf__hanya_pemilik();
  if p_peran not in ('manajer', 'admin') then raise exception 'Peran harus manajer atau admin' using errcode = '22023'; end if;
  select id into u from auth.users where lower(email) = lower(trim(coalesce(p_email, '')));
  if u is null then raise exception 'Email ini belum punya akun. Buat akunnya dulu, lalu tambahkan lagi.' using errcode = 'P0002'; end if;
  if exists (select 1 from kenari.pemilik where user_id = u) then raise exception 'Akun ini sudah pemilik' using errcode = '22023'; end if;
  insert into kenari.staf(user_id, peran, nama) values (u, p_peran, left(trim(coalesce(p_nama, '')), 60))
    on conflict (user_id) do update set peran = excluded.peran, nama = excluded.nama, dicabut = null, uang_nyala = false;
  return u;
end $$;
create or replace function kenari.staf_ubah(p_user uuid, p_peran text, p_uang boolean) returns void
language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform kenari.staf__hanya_pemilik();
  if p_peran not in ('manajer', 'admin') then raise exception 'Peran harus manajer atau admin' using errcode = '22023'; end if;
  update kenari.staf set peran = p_peran, uang_nyala = coalesce(p_uang, false) and p_peran = 'manajer' where user_id = p_user;
  if not found then raise exception 'Staf tidak ditemukan' using errcode = 'P0002'; end if;
end $$;
create or replace function kenari.staf_cabut(p_user uuid) returns void
language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform kenari.staf__hanya_pemilik();
  update kenari.staf set dicabut = now(), uang_nyala = false where user_id = p_user and dicabut is null;
  delete from kenari.staf_acara where user_id = p_user;
end $$;
create or replace function kenari.staf_tugaskan(p_user uuid, p_event uuid, p_nyala boolean) returns void
language plpgsql volatile security definer set search_path = kenari as $$
begin
  perform kenari.staf__hanya_pemilik();
  if p_nyala then
    insert into kenari.staf_acara(user_id, event_id) select p_user, p_event
      where exists (select 1 from kenari.staf where user_id = p_user and dicabut is null) on conflict do nothing;
  else
    delete from kenari.staf_acara where user_id = p_user and event_id = p_event;
  end if;
end $$;
create or replace function kenari.staf_daftar() returns table (user_id uuid, email text, nama text, peran text, uang_nyala boolean, dicabut timestamptz, acara uuid[])
language plpgsql stable security definer set search_path = kenari as $$
begin
  perform kenari.staf__hanya_pemilik();
  return query select s.user_id, u.email::text, s.nama, s.peran, s.uang_nyala, s.dicabut,
    coalesce((select array_agg(a.event_id) from kenari.staf_acara a where a.user_id = s.user_id), '{}')
    from kenari.staf s join auth.users u on u.id = s.user_id order by s.dicabut nulls first, s.dibuat;
end $$;

-- ---------- T4b (izin pemilik 23 Des): staf MEMBACA acara & tamu sesuai peran. Hanya SELECT: mengubah tetap pemilik. ----------
-- Manajer: semua acara; admin: acara yang dicentang; dicabut: tidak ada. Uang ada di tabel lain (pesanan/tagihan/pembayaran), tidak ikut.
drop policy if exists staf_baca_events on kenari.events;
create policy staf_baca_events on kenari.events for select to authenticated
  using (kenari.peran_saya() in ('manajer', 'admin') and kenari.boleh_acara(id));
drop policy if exists staf_baca_guests on kenari.guests;
create policy staf_baca_guests on kenari.guests for select to authenticated
  using (kenari.peran_saya() in ('manajer', 'admin') and kenari.boleh_acara(event_id));

-- ---------- T5: riwayat ubahan (siapa, kapan, bagian, isi lama, isi baru) + Kembalikan ----------
create table if not exists kenari.riwayat (
  id bigint generated always as identity primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  oleh uuid,                                          -- akun yang mengubah; kosong = pengantin (lewat fungsi server) atau sistem
  oleh_jenis text not null check (oleh_jenis in ('pemilik', 'manajer', 'admin', 'pengantin', 'sistem')),
  bagian text not null check (char_length(bagian) <= 80),   -- 'config.<kunci>', 'status', 'tamu'
  baris uuid,                                         -- id tamu untuk bagian 'tamu'
  sebelum jsonb,
  sesudah jsonb,
  dikembalikan_dari bigint references kenari.riwayat(id) on delete set null,
  dibuat timestamptz not null default now()
);
create index if not exists riwayat_acara on kenari.riwayat(event_id, dibuat desc);
alter table kenari.riwayat enable row level security;
revoke all on kenari.riwayat from anon, authenticated;

-- Siapa yang mengubah: akun yang masuk selalu dicatat dengan perannya sendiri (tidak bisa menyamar sebagai pengantin);
-- tanpa akun, fungsi server pengantin menandai dirinya lewat set_config('kenari.oleh', 'pengantin', true).
create or replace function kenari.riwayat__jenis() returns text language sql stable security definer set search_path = kenari as $$
  select case when auth.uid() is not null then coalesce(kenari.peran_saya(), 'sistem')
              when current_setting('kenari.oleh', true) = 'pengantin' then 'pengantin' else 'sistem' end
$$;
create or replace function kenari.riwayat__acara() returns trigger language plpgsql security definer set search_path = kenari as $$
declare k text; j text := kenari.riwayat__jenis(); dari bigint := nullif(current_setting('kenari.kembali', true), '')::bigint;
begin
  for k in select x from jsonb_object_keys(coalesce(old.config, '{}') || coalesce(new.config, '{}')) x loop
    if old.config -> k is distinct from new.config -> k then
      insert into kenari.riwayat(event_id, oleh, oleh_jenis, bagian, sebelum, sesudah, dikembalikan_dari)
        values (new.id, auth.uid(), j, 'config.' || left(k, 70), old.config -> k, new.config -> k, dari);
    end if;
  end loop;
  if old.status is distinct from new.status then
    insert into kenari.riwayat(event_id, oleh, oleh_jenis, bagian, sebelum, sesudah, dikembalikan_dari)
      values (new.id, auth.uid(), j, 'status', to_jsonb(old.status), to_jsonb(new.status), dari);
  end if;
  return new;
end $$;
drop trigger if exists riwayat_acara on kenari.events;
create trigger riwayat_acara after update of config, status on kenari.events for each row execute function kenari.riwayat__acara();

create or replace function kenari.riwayat__tamu() returns trigger language plpgsql security definer set search_path = kenari as $$
declare dari bigint := nullif(current_setting('kenari.kembali', true), '')::bigint;
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then return new; end if;
  insert into kenari.riwayat(event_id, oleh, oleh_jenis, bagian, baris, sebelum, sesudah, dikembalikan_dari)
    values (coalesce(new.event_id, old.event_id), auth.uid(), kenari.riwayat__jenis(), 'tamu', coalesce(new.id, old.id),
            case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end, dari);
  return coalesce(new, old);
end $$;
drop trigger if exists riwayat_tamu on kenari.guests;
create trigger riwayat_tamu after insert or update or delete on kenari.guests for each row execute function kenari.riwayat__tamu();

create or replace function kenari.riwayat_daftar(p_event uuid) returns table (id bigint, oleh uuid, oleh_nama text, oleh_jenis text, bagian text, baris uuid,
  sebelum jsonb, sesudah jsonb, dikembalikan_dari bigint, dibuat timestamptz)
language plpgsql stable security definer set search_path = kenari as $$
begin
  if not kenari.boleh_acara(p_event) then raise exception 'Tidak boleh melihat acara ini' using errcode = '42501'; end if;
  return query select r.id, r.oleh, coalesce(nullif(s.nama, ''), case when kenari.is_pemilik() then u.email::text end, r.oleh_jenis) /* email hanya untuk pemilik */, r.oleh_jenis, r.bagian, r.baris, r.sebelum, r.sesudah, r.dikembalikan_dari, r.dibuat
    from kenari.riwayat r left join kenari.staf s on s.user_id = r.oleh left join auth.users u on u.id = r.oleh
    where r.event_id = p_event order by r.dibuat desc, r.id desc limit 500;
end $$;

-- Kembalikan satu baris riwayat ke isi "sebelum". Kembalikan sendiri ikut tercatat (dikembalikan_dari), jadi bisa dibatalkan.
create or replace function kenari.riwayat_kembalikan(p_id bigint) returns void
language plpgsql volatile security definer set search_path = kenari as $$
declare r kenari.riwayat; k text;
begin
  select * into r from kenari.riwayat where id = p_id;
  if r.id is null or not kenari.boleh_acara(r.event_id) then raise exception 'Tidak boleh mengubah acara ini' using errcode = '42501'; end if;
  perform set_config('kenari.kembali', r.id::text, true);
  if r.bagian like 'config.%' then
    k := substr(r.bagian, 8);
    update kenari.events set config = case when r.sebelum is null then config - k else jsonb_set(config, array[k], r.sebelum, true) end where id = r.event_id;
  elsif r.bagian = 'status' then
    update kenari.events set status = r.sebelum #>> '{}' where id = r.event_id;
  elsif r.bagian = 'tamu' then
    if r.sebelum is null then
      delete from kenari.guests where id = r.baris and event_id = r.event_id;
    elsif exists (select 1 from kenari.guests where id = r.baris) then
      update kenari.guests g set code = x.code, name = x.name, grp = x.grp, max_pax = x.max_pax, phone = x.phone, sent_at = x.sent_at
        from jsonb_populate_record(null::kenari.guests, r.sebelum) x where g.id = r.baris and g.event_id = r.event_id;
    else
      insert into kenari.guests select * from jsonb_populate_record(null::kenari.guests, r.sebelum) x where x.event_id = r.event_id;
    end if;
  else
    raise exception 'Bagian ini tidak bisa dikembalikan' using errcode = '22023';
  end if;
  perform set_config('kenari.kembali', '', true);
end $$;

-- Simpan riwayat sampai kira-kira serah terima + 30 hari.
-- shortcut: patokannya tanggal acara + 60 hari (serah terima biasanya <30 hari); ganti ke tanggal serah terima asli bila sudah tercatat.
create or replace function kenari.riwayat_bersihkan() returns integer
language plpgsql volatile security definer set search_path = kenari as $$
declare n integer;
begin
  if not kenari.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  delete from kenari.riwayat r using kenari.events e
    where e.id = r.event_id and (e.config ->> 'date') is not null
      and left(e.config ->> 'date', 10) ~ '^\d{4}-\d{2}-\d{2}$' and left(e.config ->> 'date', 10)::date < current_date - 60;
  get diagnostics n = row_count;
  return n;
end $$;

-- Fungsi pembantu & pemicu tidak dipanggil langsung dari luar.
revoke execute on function kenari.staf__hanya_pemilik(), kenari.riwayat__jenis(), kenari.riwayat__acara(), kenari.riwayat__tamu() from anon, authenticated, public;
revoke execute on function kenari.peran_saya(), kenari.boleh(text[]), kenari.boleh_acara(uuid), kenari.boleh_uang(), kenari.staf_tambah(text, text, text),
  kenari.staf_ubah(uuid, text, boolean), kenari.staf_cabut(uuid), kenari.staf_tugaskan(uuid, uuid, boolean), kenari.staf_daftar(),
  kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint), kenari.riwayat_bersihkan() from anon, public;
grant execute on function kenari.peran_saya(), kenari.boleh(text[]), kenari.boleh_acara(uuid), kenari.boleh_uang(), kenari.staf_tambah(text, text, text),
  kenari.staf_ubah(uuid, text, boolean), kenari.staf_cabut(uuid), kenari.staf_tugaskan(uuid, uuid, boolean), kenari.staf_daftar(),
  kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint), kenari.riwayat_bersihkan() to authenticated;


-- ===================== Layar Acara: remote layar + undian (produk/layar-acara/supabase/layar.sql)
-- Layar Acara (22 Des 2026): keadaan layar per peran + remote kru (L2) dan undian doorprize (L5).
-- Ditulis dengan "kenari." seperti produk lain; supabase/gabung.py mengganti ke schema "kenari". Aman diulang. Batal: BATAL-layar.sql.
-- Keamanan: layar (anon) hanya MEMBACA mode & pemenang terakhir. Semua perubahan lewat fungsi yang memeriksa kode perangkat kru
-- (device_event dengan produk 'layar-acara': kode umum diterima, kode QR digicam / kode produk lain ditolak).
-- Pola sama dengan Lagu Acara: versi anti bentrok + nomor perintah anti ketuk ganda.

create table if not exists kenari.layar_keadaan (
  event_id uuid not null references kenari.events(id) on delete cascade,
  peran text not null check (peran in ('utama', 'depan', 'booth', 'band', 'besar')),
  mode text not null check (mode ~ '^[a-z]{2,20}$'),
  versi integer not null default 1,
  diubah timestamptz not null default now(),
  primary key (event_id, peran)
);
create table if not exists kenari.layar_perintah_lihat (   -- anti ketuk ganda; baris > 10 menit dibersihkan saat ada perintah baru
  cmd uuid primary key,
  event_id uuid not null references kenari.events(id) on delete cascade,
  dibuat timestamptz not null default now()
);
create table if not exists kenari.layar_undian (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references kenari.events(id) on delete cascade,
  guest_id uuid references kenari.guests(id) on delete set null,
  nama text not null,
  hadiah text not null check (char_length(hadiah) between 1 and 60),
  ditarik timestamptz not null default now(),
  batal boolean not null default false
);
create index if not exists layar_undian_acara on kenari.layar_undian(event_id, ditarik desc);
alter table kenari.layar_keadaan enable row level security;
alter table kenari.layar_perintah_lihat enable row level security;
alter table kenari.layar_undian enable row level security;
revoke all on kenari.layar_keadaan, kenari.layar_perintah_lihat, kenari.layar_undian from anon, authenticated;

-- Layar membaca: mode tiap peran + pemenang undian terakhir yang tidak dibatalkan. Acara tidak ada / belum live = null.
create or replace function kenari.layar_baca(p_slug text) returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object(
    'keadaan', coalesce((select jsonb_agg(jsonb_build_object('peran', k.peran, 'mode', k.mode, 'versi', k.versi) order by k.peran)
                         from layar_keadaan k where k.event_id = e.id), '[]'::jsonb),
    'undian', (select jsonb_build_object('id', u.id, 'nama', u.nama, 'hadiah', u.hadiah, 'ditarik', u.ditarik)
               from layar_undian u where u.event_id = e.id and not u.batal
                 and u.ditarik > now() - interval '12 hours' -- privasi: nama pemenang hanya terbaca selama acara
               order by u.ditarik desc limit 1))
  from events e where e.slug = p_slug and e.status = 'live'
$$;

-- Angka hidup di layar: HANYA tiga jumlah (tanpa nama/isi). Yang disembunyikan, belum disetujui, atau minta dihapus tidak dihitung.
-- hadir = jumlah orang check-in (pax); ucapan = ucapan undangan + tulisan buku tamu; foto = Digicam + photobooth.
create or replace function kenari.layar_angka(p_slug text) returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object(
    'hadir', (select coalesce(sum(c.pax), 0)::int from guestbook_checkins c where c.event_id = e.id),
    'ucapan', (select count(*)::int from wishes w where w.event_id = e.id and not coalesce(w.hidden, false))
            + (select count(*)::int from guestbook_entries g where g.event_id = e.id and not coalesce(g.hidden, false)),
    'foto', (select count(*)::int from digicam_photos d where d.event_id = e.id and not d.hidden and d.approved and d.delete_requested_at is null)
          + (select count(*)::int from booth_photos b where b.event_id = e.id and b.status = 'tampil' and b.kind = 'foto'))
  from events e where e.slug = p_slug and e.status = 'live'
$$;

create or replace function kenari.layar__kru(p_slug text, p_code text) returns uuid language plpgsql stable security definer set search_path = kenari as $$
declare v uuid := kenari.device_event(p_slug, p_code, 'layar-acara');
begin
  if v is null then raise exception 'Kode kru salah atau acara belum aktif' using errcode = '42501'; end if;
  return v;
end $$;

-- Remote kru: ganti mode satu peran, atau 'semua' (ambil alih / layar tenang). p_versi = versi yang dilihat remote; lebih lama = bentrok.
create or replace function kenari.layar_perintah(p_slug text, p_code text, p_peran text, p_mode text, p_versi integer, p_cmd uuid)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := kenari.layar__kru(p_slug, p_code); v_baru boolean; v_kini integer; v_konflik boolean := false;
begin
  if p_peran not in ('utama', 'depan', 'booth', 'band', 'besar', 'semua') then raise exception 'Peran layar tidak dikenal' using errcode = '22023'; end if;
  if coalesce(p_mode, '') !~ '^[a-z]{2,20}$' then raise exception 'Mode layar tidak dikenal' using errcode = '22023'; end if;
  delete from layar_perintah_lihat where dibuat < now() - interval '10 minutes';
  insert into layar_perintah_lihat(cmd, event_id) values (coalesce(p_cmd, gen_random_uuid()), v_event) on conflict do nothing;
  get diagnostics v_baru = row_count;
  if v_baru then
    if p_peran = 'semua' then
      insert into layar_keadaan(event_id, peran, mode) values (v_event, 'utama', p_mode) on conflict (event_id, peran) do nothing;
      update layar_keadaan set mode = p_mode, versi = versi + 1, diubah = now() where event_id = v_event;
    else
      select versi into v_kini from layar_keadaan where event_id = v_event and peran = p_peran;
      if v_kini is not null and p_versi is not null and p_versi < v_kini then
        v_konflik := true;
      else
        insert into layar_keadaan(event_id, peran, mode) values (v_event, p_peran, p_mode)
          on conflict (event_id, peran) do update set mode = excluded.mode, versi = layar_keadaan.versi + 1, diubah = now();
      end if;
    end if;
  end if;
  return kenari.layar_baca(p_slug) || jsonb_build_object('konflik', v_konflik);
end $$;

-- Undian: acak dari tamu yang sudah check-in dan belum pernah ditarik (termasuk yang dibatalkan, supaya tidak terpilih lagi).
-- gen_random_uuid memakai pembangkit acak kriptografis Postgres.
create or replace function kenari.undian_tarik(p_slug text, p_code text, p_hadiah text) returns jsonb
language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := kenari.layar__kru(p_slug, p_code); g record; v_id uuid; v_sisa integer;
begin
  if char_length(btrim(coalesce(p_hadiah, ''))) not between 1 and 60 then raise exception 'Nama hadiah 1 sampai 60 huruf' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('undian:' || v_event::text));   -- dua tarikan bersamaan tidak memilih orang yang sama
  select gs.id, gs.name into g from guestbook_checkins c join guests gs on gs.id = c.guest_id
    where c.event_id = v_event and not exists (select 1 from layar_undian u where u.event_id = v_event and u.guest_id = gs.id)
    order by gen_random_uuid() limit 1;
  if g.id is null then
    if exists (select 1 from guestbook_checkins where event_id = v_event) then raise exception 'Semua tamu yang hadir sudah pernah menang: undian habis' using errcode = 'P0002'; end if;
    raise exception 'Belum ada tamu yang check-in untuk diundi' using errcode = 'P0002';
  end if;
  insert into layar_undian(event_id, guest_id, nama, hadiah) values (v_event, g.id, g.name, btrim(p_hadiah)) returning id into v_id;
  select count(*) into v_sisa from guestbook_checkins c where c.event_id = v_event
    and not exists (select 1 from layar_undian u where u.event_id = v_event and u.guest_id = c.guest_id);
  return jsonb_build_object('id', v_id, 'nama', g.name, 'hadiah', btrim(p_hadiah), 'sisa', v_sisa);
end $$;

create or replace function kenari.undian_batal(p_slug text, p_code text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = kenari as $$
declare v_event uuid := kenari.layar__kru(p_slug, p_code);
begin
  update layar_undian set batal = true where id = p_id and event_id = v_event;
  if not found then raise exception 'Undian tidak ditemukan' using errcode = 'P0002'; end if;
end $$;

-- Catatan undian untuk pemilik (diunduh dari dasbor).
create or replace function kenari.undian_catatan(p_event uuid) returns table (nama text, hadiah text, ditarik timestamptz, batal boolean)
language plpgsql stable security definer set search_path = kenari as $$
begin
  if not exists (select 1 from events where id = p_event and owner = kenari.uid_masuk()) then raise exception 'Hanya pemilik acara' using errcode = '42501'; end if;
  return query select u.nama, u.hadiah, u.ditarik, u.batal from layar_undian u where u.event_id = p_event order by u.ditarik;
end $$;

revoke execute on function kenari.layar__kru(text, text) from public, anon, authenticated;
revoke execute on function kenari.layar_angka(text) from public;
grant execute on function kenari.layar_angka(text) to anon, authenticated;
revoke execute on function kenari.layar_baca(text), kenari.layar_perintah(text, text, text, text, integer, uuid), kenari.undian_tarik(text, text, text),
  kenari.undian_batal(text, text, uuid), kenari.undian_catatan(uuid) from public;
grant execute on function kenari.layar_baca(text), kenari.layar_perintah(text, text, text, text, integer, uuid), kenari.undian_tarik(text, text, text),
  kenari.undian_batal(text, text, uuid) to anon, authenticated;
grant execute on function kenari.undian_catatan(uuid) to authenticated;
revoke execute on function kenari.undian_catatan(uuid) from anon;


-- ===================== Tamu catin: PIN + daftar tamu pengantin (butuh Pesanan & Staf) (produk/undangan-digital/supabase/catin.sql)
-- Tamu catin: pengantin mengelola daftar tamunya sendiri lewat link tagihan (pesanan.token) + PIN 4 angka dari pemilik.
-- Butuh schema.sql, pintu.sql, pesanan.sql, staf.sql. Aman diulang. Batal: BATAL-catin.sql. Kolom events/guests tidak berubah.
-- KEAMANAN: pengantin tidak punya akun. Semua lewat catin_data / catin_ubah; acaranya dicari dari token, tidak pernah dari kiriman HP.
-- PIN salah dijawab lewat nilai balik, bukan exception: exception membatalkan catatan jumlah salahnya.

create table if not exists kenari.catin_akses (
  event_id uuid primary key references kenari.events(id) on delete cascade,
  pin_hash text not null,
  salah smallint not null default 0,
  kali_terkunci smallint not null default 0,
  terkunci_sampai timestamptz,
  pesan text check (char_length(pesan) <= 1500),
  pengingat text check (char_length(pengingat) <= 1500)
);
alter table kenari.catin_akses enable row level security;
revoke all on kenari.catin_akses from anon, authenticated;

-- Pemilik: buat PIN baru (tampil sekali, tidak bisa dibaca lagi). p_link_baru = true kalau link bocor: link tagihan lama langsung mati.
create or replace function kenari.catin_pin_buat(p_event uuid, p_link_baru boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare v_pin text; v_token text; b bytea := extensions.gen_random_bytes(4);
begin
  if not coalesce(kenari.is_pemilik(), false) then raise exception 'Hanya pemilik yang membuat PIN' using errcode = '42501'; end if;
  if p_link_baru then update pesanan set token = encode(extensions.gen_random_bytes(18), 'hex') where event_id = p_event; end if;
  select token into v_token from pesanan where event_id = p_event and status <> 'batal';
  if v_token is null then raise exception 'Buat pesanan untuk acara ini dulu' using errcode = 'P0002'; end if;
  v_pin := lpad((((get_byte(b, 0) & 127)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3)) % 10000)::text, 4, '0');
  insert into catin_akses(event_id, pin_hash) values (p_event, extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
    on conflict (event_id) do update set pin_hash = excluded.pin_hash, salah = 0, kali_terkunci = 0, terkunci_sampai = null;
  insert into undangan_atur(event_id) values (p_event) on conflict do nothing;
  return jsonb_build_object('pin', v_pin, 'token', v_token);
end $$;

-- Token + PIN -> satu acara. Lima kali salah: terkunci 15 menit, lalu dua kali lipat tiap terkunci lagi (maks. 1 hari).
create or replace function kenari.catin__cek(p_token text, p_pin text, out acara uuid, out tolak jsonb)
language plpgsql volatile security definer set search_path = kenari as $$
declare a catin_akses; v_event uuid;
begin
  select event_id into v_event from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token and status <> 'batal';
  if v_event is null then tolak := '{"ok":false,"alasan":"link"}'; return; end if;
  select * into a from catin_akses where event_id = v_event for update;  -- tebakan bersamaan diperiksa bergiliran
  if a.event_id is null then tolak := '{"ok":false,"alasan":"belum"}'; return; end if;
  if a.terkunci_sampai > now() then tolak := jsonb_build_object('ok', false, 'alasan', 'terkunci', 'sampai', a.terkunci_sampai); return; end if;
  if coalesce(p_pin, '') ~ '^[0-9]{4}$' and extensions.crypt(p_pin, a.pin_hash) = a.pin_hash then
    if a.salah > 0 or a.kali_terkunci > 0 then update catin_akses set salah = 0, kali_terkunci = 0, terkunci_sampai = null where event_id = v_event; end if;
    acara := v_event; return;
  end if;
  if a.salah >= 4 then
    update catin_akses set salah = 0, kali_terkunci = least(kali_terkunci + 1, 10), terkunci_sampai = now() + least(interval '15 minutes' * power(2, kali_terkunci), interval '1 day')
      where event_id = v_event returning terkunci_sampai into a.terkunci_sampai;
    tolak := jsonb_build_object('ok', false, 'alasan', 'terkunci', 'sampai', a.terkunci_sampai); return;
  end if;
  update catin_akses set salah = salah + 1 where event_id = v_event;
  tolak := jsonb_build_object('ok', false, 'alasan', 'pin', 'sisa', 4 - a.salah);
end $$;

-- Daftar tamu boleh diubah sampai H-1 hari terakhir acara (akad dan resepsi bisa beda hari).
create or replace function kenari.catin__tutup(p_event uuid)
returns boolean language sql stable security definer set search_path = kenari as $$
  select greatest(p.tanggal_acara::text, (select max(left(x->>'start', 10)) from jsonb_array_elements(case when jsonb_typeof(e.config->'schedule') = 'array' then e.config->'schedule' else '[]' end) x
      where x->>'start' ~ '^\d{4}-\d{2}-\d{2}')) <= (now() at time zone 'Asia/Makassar')::date::text
  from events e join pesanan p on p.event_id = e.id where e.id = p_event;
$$;

create or replace function kenari.catin__isi(p_event uuid)
returns jsonb language sql stable security definer set search_path = kenari as $$
  select jsonb_build_object('ok', true, 'slug', e.slug, 'style', e.style, 'names', e.config->'names', 'mode', u.mode, 'tutup', kenari.catin__tutup(e.id),
    'pesan', a.pesan, 'pengingat', a.pengingat,
    -- jadwal yang dilihat tiap pilihan; dihitung dengan aturan yang sama dengan undangan
    'jadwal', (select jsonb_object_agg(k.acara, coalesce((select jsonb_agg(jsonb_build_object('title', s->'title', 'start', s->'start')) from jsonb_array_elements(
        case when jsonb_typeof(e.config->'schedule') = 'array' then kenari.jadwal_untuk(e.config, k.grp)->'schedule' else '[]' end) s), '[]'))
      from (values ('akad', 'akad'), ('resepsi', 'teman'), ('keduanya', 'keluarga')) k(acara, grp)),
    'tamu', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nama', g.name, 'hp', g.phone, 'kode', g.code, 'orang', g.max_pax,
        'acara', case lower(btrim(g.grp)) when 'akad' then 'akad' when 'teman' then 'resepsi' when 'keluarga' then 'keduanya' end,
        'terkirim', g.sent_at, 'batas', coalesce(t.batas_hp, 2), 'link_baru', coalesce(t.link_baru, false), 'diingatkan', t.diingatkan,
        'dibuka', (select count(*) from tamu_hp h where h.guest_id = g.id and h.status = 'masuk'),
        'hadir', r.attend, 'datang', r.people) order by g.name)
      from guests g left join tamu_atur t on t.guest_id = g.id left join rsvps r on r.guest_id = g.id where g.event_id = e.id), '[]'),
    'izin', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'tamu', g.id, 'siapa', h.siapa) order by h.pertama)
      from tamu_hp h join guests g on g.id = h.guest_id where g.event_id = e.id and h.status = 'menunggu'), '[]'))
  from events e join undangan_atur u on u.event_id = e.id join catin_akses a on a.event_id = e.id where e.id = p_event;
$$;

create or replace function kenari.catin_data(p_token text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare c record;
begin
  select * into c from kenari.catin__cek(p_token, p_pin);
  return coalesce(c.tolak, kenari.catin__isi(c.acara));
end $$;

-- Halaman tagihan: tampilkan tautan ke daftar tamu hanya kalau PIN sudah dibuat. Tidak memeriksa PIN, jadi tidak menghitung salah.
create or replace function kenari.catin_ada(p_token text)
returns boolean language sql stable security definer set search_path = kenari as $$
  select exists (select 1 from pesanan p join catin_akses a on a.event_id = p.event_id where char_length(p_token) = 36 and p.token = p_token and p.status <> 'batal');
$$;

-- Satu pintu untuk semua ubahan; hanya kunci yang disebut di sini yang dibaca. Tamu acara lain = "tidak ditemukan".
create or replace function kenari.catin_ubah(p_token text, p_pin text, p_aksi text, p_isi jsonb)
returns jsonb language plpgsql volatile security definer set search_path = kenari as $$
declare c record; g guests; h tamu_hp; x jsonb; v_nama text; v_hp text; v_grp text; v_orang int; v_batas int; v_id uuid; v_code text;
begin
  select * into c from kenari.catin__cek(p_token, p_pin);
  if c.tolak is not null then return c.tolak; end if;
  if jsonb_typeof(p_isi) is distinct from 'object' or octet_length(p_isi::text) > 100000 then raise exception 'Isian tidak terbaca. Muat ulang halaman.' using errcode = '22023'; end if;
  perform set_config('kenari.oleh', 'pengantin', true);  -- riwayat: "diubah pengantin"

  if p_aksi in ('tambah', 'ubah', 'hapus') and coalesce(kenari.catin__tutup(c.acara), true) then
    raise exception 'Daftar tamu sudah ditutup karena acaranya hari ini. Kabari kami lewat WhatsApp.' using errcode = 'P0001';
  end if;
  if p_aksi in ('tambah', 'ubah') then
    v_grp := case p_isi->>'acara' when 'akad' then 'akad' when 'resepsi' then 'teman' when 'keduanya' then 'keluarga' end;
    if p_isi ? 'acara' and v_grp is null then raise exception 'Pilih akad, resepsi, atau keduanya.' using errcode = '22023'; end if;
    v_orang := (substring(p_isi->>'orang' from '^\d{1,3}$'))::int; v_batas := (substring(p_isi->>'batas' from '^\d{1,3}$'))::int;
    if (p_isi ? 'orang' and coalesce(v_orang, 0) not between 1 and 20) or (p_isi ? 'batas' and coalesce(v_batas, 0) not between 1 and 10) then
      raise exception 'Jumlah orang 1 sampai 20, jumlah HP 1 sampai 10.' using errcode = '22023';
    end if;
  end if;

  if p_aksi = 'tambah' then
    if jsonb_typeof(p_isi->'tamu') is distinct from 'array' or jsonb_array_length(p_isi->'tamu') not between 1 and 300 then
      raise exception 'Masukkan 1 sampai 300 nama sekali kirim.' using errcode = '22023';
    end if;
    if (select count(*) from guests where event_id = c.acara) + jsonb_array_length(p_isi->'tamu') > 5000 then raise exception 'Daftar tamu sudah penuh.' using errcode = 'P0001'; end if;
    for x in select * from jsonb_array_elements(p_isi->'tamu') loop
      v_nama := btrim(regexp_replace(coalesce(x->>'nama', ''), '[[:cntrl:][:space:]]+', ' ', 'g')); v_hp := kenari.pintu_hp(x->>'hp');
      if char_length(v_nama) not between 2 and 60 then raise exception 'Nama tamu 2 sampai 60 huruf: %', left(v_nama, 40) using errcode = '22023'; end if;
      if coalesce(x->>'hp', '') <> '' and v_hp is null then raise exception 'Nomor WhatsApp belum benar: %', v_nama using errcode = '22023'; end if;
      continue when exists (select 1 from guests where event_id = c.acara and lower(name) = lower(v_nama));  -- kirim dua kali = tetap satu
      insert into guests(event_id, code, name, grp, max_pax, phone) values (c.acara, substr(md5(gen_random_uuid()::text), 1, 12), v_nama, v_grp, coalesce(v_orang, 2), v_hp);
    end loop;

  elsif p_aksi in ('ubah', 'hapus', 'terkirim', 'ingatkan', 'ganti_hp', 'ganti_link') then
    begin v_id := (p_isi->>'id')::uuid; exception when others then v_id := null; end;
    select * into g from guests where id = v_id and event_id = c.acara for no key update;
    if g.id is null then raise exception 'Tamu tidak ditemukan. Muat ulang halaman.' using errcode = 'P0002'; end if;
    if p_aksi <> 'hapus' then insert into tamu_atur(guest_id) values (g.id) on conflict do nothing; end if;
    if p_aksi = 'ubah' then
      v_nama := btrim(regexp_replace(coalesce(p_isi->>'nama', ''), '[[:cntrl:][:space:]]+', ' ', 'g')); v_hp := kenari.pintu_hp(p_isi->>'hp');
      if char_length(v_nama) not between 2 and 60 then raise exception 'Nama tamu 2 sampai 60 huruf.' using errcode = '22023'; end if;
      if coalesce(p_isi->>'hp', '') <> '' and v_hp is null then raise exception 'Nomor WhatsApp belum benar.' using errcode = '22023'; end if;
      if exists (select 1 from guests where event_id = c.acara and id <> g.id and lower(name) = lower(v_nama)) then raise exception '% sudah ada di daftar.', v_nama using errcode = '23505'; end if;
      update guests set name = v_nama, phone = v_hp, grp = coalesce(v_grp, grp), max_pax = coalesce(v_orang, max_pax) where id = g.id;
      update tamu_atur set batas_hp = coalesce(v_batas, batas_hp) where guest_id = g.id;
    elsif p_aksi = 'hapus' then delete from guests where id = g.id;
    elsif p_aksi = 'terkirim' then
      update guests set sent_at = case when p_isi->>'batal' = 'true' then null else now() end where id = g.id;
      update tamu_atur set link_baru = false where guest_id = g.id;
    elsif p_aksi = 'ingatkan' then update tamu_atur set diingatkan = case when p_isi->>'batal' = 'true' then null else now() end where guest_id = g.id;
    elsif p_aksi = 'ganti_hp' then update tamu_hp set status = 'dikeluarkan' where guest_id = g.id;
    else
      loop
        v_code := substr(md5(gen_random_uuid()::text), 1, 12);
        exit when not exists (select 1 from guests where event_id = c.acara and code = v_code);
      end loop;
      update guests set code = v_code where id = g.id;
      delete from tamu_hp where guest_id = g.id;
      update tamu_atur set link_baru = true where guest_id = g.id;
    end if;

  elsif p_aksi in ('izinkan', 'tolak') then
    begin v_id := (p_isi->>'id')::uuid; exception when others then v_id := null; end;
    select t.* into h from tamu_hp t join guests y on y.id = t.guest_id where t.id = v_id and y.event_id = c.acara and t.status = 'menunggu';
    if h.id is null then raise exception 'Permintaan ini sudah dijawab. Muat ulang halaman.' using errcode = 'P0002'; end if;
    update tamu_hp set status = case p_aksi when 'izinkan' then 'masuk' else 'ditolak' end where id = h.id;  -- izin hanya untuk HP ini

  elsif p_aksi = 'mode' then
    if coalesce(p_isi->>'mode', '') not in ('pantau', 'kunci') then raise exception 'Pilih Pantau atau Kunci.' using errcode = '22023'; end if;
    update undangan_atur set mode = p_isi->>'mode' where event_id = c.acara;
  elsif p_aksi = 'pesan' then
    if exists (select 1 from unnest(array[p_isi->>'pesan', p_isi->>'pengingat']) t where t is not null and (char_length(t) > 1500 or position('{link}' in t) = 0)) then
      raise exception 'Pesan maksimal 1500 huruf dan harus berisi {link}.' using errcode = '22023';
    end if;
    update catin_akses set pesan = coalesce(p_isi->>'pesan', pesan), pengingat = coalesce(p_isi->>'pengingat', pengingat) where event_id = c.acara;
  else raise exception 'Perintah tidak dikenali' using errcode = '22023';
  end if;
  return kenari.catin__isi(c.acara);
end $$;

revoke all on function kenari.catin__cek(text, text), kenari.catin__tutup(uuid), kenari.catin__isi(uuid), kenari.catin_pin_buat(uuid, boolean),
  kenari.catin_ada(text), kenari.catin_data(text, text), kenari.catin_ubah(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function kenari.catin_pin_buat(uuid, boolean) to authenticated;
grant execute on function kenari.catin_ada(text), kenari.catin_data(text, text), kenari.catin_ubah(text, text, text, jsonb) to anon, authenticated;


-- ===================== Acara CONTOH untuk uji coba (boleh dihapus kapan saja)
insert into kenari.events(slug, style, config, status, owner) values ('contoh-banjar', 'banjar', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Siti Rahmah", "Ahmad Fauzi"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-04-24T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Bismillah. Dengan rahmat Allah, kami menyatukan dua keluarga.", "source": "Siti & Fauzi"}, "schedule": [{"title": "Akad Nikah", "start": "2027-04-24T09:00:00+08:00", "end": "2027-04-24T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda"}, {"title": "Bausung & Resepsi", "start": "2027-04-24T11:00:00+08:00", "end": "2027-04-24T15:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F6F1E7", "fg": "#21312A", "accent": "#1F5E4A", "card": "#ECE4D3", "font_display": "Prata", "font_body": "Jost", "motif": "banjar"}, "couple": [{"full_name": "Siti Rahmah", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Ahmad Fauzi", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "tanpa_foto": true, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Hasan & Keluarga', null, null from kenari.events where slug = 'contoh-banjar' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-bioskop', 'bioskop', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Tasya", "Galih"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-09-25T18:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Kencan pertama kami di bioskop, film yang sama sekali tidak kami tonton. Kali ini kalian semua ikut menonton.", "source": "Tasya & Galih"}, "schedule": [{"title": "Akad Nikah", "start": "2027-09-25T09:00:00+08:00", "end": "2027-09-25T10:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-09-25T18:30:00+08:00", "end": "2027-09-25T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#120A0C", "fg": "#F7EBD3", "accent": "#E6B656", "card": "#241316", "font_display": "Limelight", "font_body": "Jost", "motif": "bioskop"}, "photos": {"hero": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan, tersenyum", "w": 1080, "h": 1764, "pos": "50% 30%"}, "countdown": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan", "w": 1080, "h": 1764}], "couple": [{"full_name": "Tasya", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Galih", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Kak Dinda & Partner', null, null from kenari.events where slug = 'contoh-bioskop' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-bugis', 'bugis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Andi Nurul", "Rizal"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-11-13T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dengan memohon ridho Allah SWT, kami mengundang Bapak/Ibu/Saudara/i untuk hadir di hari bahagia kami.", "source": "Nurul & Rizal"}, "schedule": [{"title": "Akad Nikah", "start": "2027-11-13T09:00:00+08:00", "end": "2027-11-13T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Resepsi", "start": "2027-11-13T19:00:00+08:00", "end": "2027-11-13T22:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan gedung, pintu masuk dari sisi timur."}], "theme": {"bg": "#FBF5EC", "fg": "#3A1418", "accent": "#7D1A2A", "card": "#F2E6D6", "font_display": "Gilda Display", "font_body": "Jost", "motif": "bugis", "bingkai": "M.08 1V.08Q.5 0 .92 .08Q.78 .5 .92 1Z"}, "couple": [{"full_name": "Andi Nurul", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.nurul"}, {"full_name": "Rizal", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.rizal"}], "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami bertemu di pelabuhan Samarinda, sama-sama menunggu kapal ke Makassar."}, {"date": "2022", "title": "Saling mengenal", "text": "Satu pelayaran berlanjut jadi banyak obrolan, lalu Rizal mulai rutin bertamu ke rumah."}, {"date": "2026", "title": "Mappettu ada", "text": "Keluarga Rizal datang melamar. Hari baik dan uang panai disepakati bersama."}, {"date": "2027", "title": "Menikah", "text": "Akad di Masjid Al-Ikhlas, lalu resepsi bersama keluarga dan sahabat."}], "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "dress_code": {"text": "Baju bodo, jas tutup, atau busana formal bernuansa marun, emas, dan hijau.", "colors": ["#7D1A2A", "#C2416B", "#C9973F", "#1F6B52", "#F3E7CF"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "gift": [{"bank": "Bank Contoh", "holder": "Andi Nurul", "number": "0000 1111 2222"}, {"bank": "Dompet Contoh", "holder": "Rizal", "number": "0812 0000 0000"}], "gift_address": {"name": "Andi Nurul", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "city": "Samarinda", "rundown": [{"time": "08.30", "title": "Mappenre'' botting, rombongan pengantin pria tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "10.00", "title": "Ramah tamah keluarga"}, {"time": "19.00", "title": "Resepsi"}, {"time": "20.30", "title": "Foto bersama keluarga dan sahabat"}], "turut": ["Keluarga Besar Puang Hasan", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Andi Mappanyukki"], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Puang Hasnah & Keluarga', null, null from kenari.events where slug = 'contoh-bugis' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-cat-air', 'cat-air', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Kirana", "Bayu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-19T16:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Kami memilih merayakan di taman, di antara bunga dan orang-orang yang kami sayangi.", "source": "Kirana & Bayu"}, "schedule": [{"title": "Pemberkatan & Garden Party", "start": "2027-06-19T16:00:00+08:00", "end": "2027-06-19T20:00:00+08:00", "place": "Taman Kota, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#FBF8F3", "fg": "#33402F", "accent": "#6F8C69", "card": "#F1EEE6", "font_display": "Italiana", "font_body": "Jost", "motif": "cat-air"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di jalan setapak taman", "w": 1080, "h": 1620, "pos": "50% 55%"}, "hero": {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620, "pos": "50% 55%"}, "countdown": {"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di bawah pepohonan", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berfoto berdua", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620}], "couple": [{"full_name": "Kirana", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Bayu", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "sampul": "lengkung", "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Kak Mega & Keluarga', null, null from kenari.events where slug = 'contoh-cat-air' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-dermaga-senja', 'dermaga-senja', '{"is_sample": true, "label": "Pernikahan", "names": ["Tenri", "Fadli"], "parents": "Putri dari Bapak Andi Baso Mappe & Ibu Hj. Nurhayati\nPutra dari Bapak Syarifuddin & Ibu Rosdiana", "date": "2027-09-18T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-18T08:00:00+08:00", "end": "2027-09-18T09:30:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-18T10:00:00+08:00", "end": "2027-09-18T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#2B1B45", "fg": "#FBEBD6", "accent": "#F3C67E", "card": "#3A2456", "font_display": "Marcellus", "font_body": "Alegreya Sans", "motif": "dermaga-senja", "bingkai": "tengah", "warna": [{"id": "", "nama": "Emas Lampu", "accent": "#F3C67E"}, {"id": "mawar", "nama": "Merah Jambu", "accent": "#F6BFC0"}, {"id": "gading", "nama": "Gading", "accent": "#F6E7CB"}, {"id": "jingga", "nama": "Jingga Senja", "accent": "#FFB27A"}, {"id": "lembayung", "nama": "Lembayung", "accent": "#D9C3F2"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Andi Tenri Ayu", "parents": "Putri pertama Bapak Andi Baso Mappe & Ibu Hj. Nurhayati", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.tenri"}, {"full_name": "Fadli Rahman", "parents": "Putra kedua Bapak Syarifuddin & Ibu Rosdiana", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.fadli"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Menunggu kapal", "text": "Kapal ke Parepare telat empat jam. Kami duduk bersebelahan dan berbagi roti sampai kapalnya datang.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Fadli bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Fadli datang membawa dua belas bosara. Yang paling cepat habis barongko buatan ibunya.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Andi Tenri Ayu", "number": "0000 3333 4444"}], "gift_address": {"name": "Andi Tenri Ayu", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Marun, ungu tua, atau krem.", "colors": ["#6E1F33", "#3A2456", "#C98F4E", "#FBEBD6"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Andi Baso Mappe", "Keluarga Besar Bapak Syarifuddin"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-dermaga-senja' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-dermaga-senja' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-gebyok-asri', 'gebyok-asri', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di lapangan sebelah pendopo."}], "theme": {"bg": "#F4EDE0", "fg": "#3A2A20", "accent": "#5A1414", "card": "#FBF6EC", "font_display": "Cormorant SC", "font_body": "EB Garamond", "motif": "gebyok-asri", "warna": [{"id": "", "nama": "Marun", "accent": "#5A1414"}, {"id": "jati", "nama": "Cokelat Jati", "accent": "#4A2C17"}, {"id": "lumut", "nama": "Hijau Lumut", "accent": "#2F4430"}, {"id": "wedelan", "nama": "Biru Wedelan", "accent": "#24405A"}, {"id": "manggis", "nama": "Ungu Manggis", "accent": "#4B2140"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari.", "photo": {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: bertemu", "pos": "50% 30%"}}, {"date": "2022", "title": "Saling mengenal", "text": "Sering latihan bareng, lalu Wisnu mulai rutin mengantar Sekar pulang setelah latihan.", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: saling mengenal", "pos": "50% 35%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah.", "photo": {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: lamaran", "pos": "50% 30%"}}, {"date": "2027", "title": "Menikah", "text": "Ijab kabul di Masjid Al-Ikhlas, lalu panggih di pendopo bersama keluarga dan sahabat.", "photo": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: menikah", "pos": "50% 30%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.30", "title": "Tamu akad tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Upacara panggih"}, {"time": "11.30", "title": "Resepsi dan ramah tamah"}, {"time": "13.30", "title": "Foto bersama keluarga"}], "dress_code": {"text": "Batik atau kebaya, nuansa cokelat sogan dan krem.", "colors": ["#4A2C17", "#845E1C", "#C99A45", "#EBDDBE", "#F4EBD6"]}, "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Eyang Sastro Wiryo"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-gebyok-asri' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-islami', 'islami', '{"is_sample": true, "label": "Walimatul ''Ursy", "names": ["Aisyah", "Fikri"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-10-15T08:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-10-15T08:00:00+08:00", "end": "2027-10-15T09:00:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda"}, {"title": "Walimah", "start": "2027-10-15T11:00:00+08:00", "end": "2027-10-15T13:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#0B2E26", "fg": "#F4EEDC", "accent": "#D4AF5A", "card": "#134238", "font_display": "Amiri", "font_body": "Jost", "motif": "islami"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1771539552926-3adb525631a0?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan tertawa memegang buku nikah", "w": 1080, "h": 744, "pos": "50% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berbusana putih saling menatap", "w": 1080, "h": 1620, "pos": "50% 30%"}, "countdown": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1771539552926-3adb525631a0?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan tertawa", "w": 1080, "h": 744}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1415}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita menatap jauh", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan tersenyum", "w": 1080, "h": 1529}], "couple": [{"full_name": "Aisyah", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Fikri", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "sampul": "setengah", "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-islami' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-jawa-keraton', 'jawa-keraton', '{"is_sample": true, "label": "Pawiwahan", "names": ["Sekar Ayu", "Bagus Wicaksono"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-12T08:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Ijab Kabul", "start": "2027-06-12T08:00:00+08:00", "end": "2027-06-12T09:30:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda"}, {"title": "Panggih & Resepsi", "start": "2027-06-12T11:00:00+08:00", "end": "2027-06-12T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tamu tersedia di halaman samping pendopo."}], "story": [{"date": "2021", "title": "Bertemu di sanggar tari", "text": "Kami berkenalan saat sama-sama ikut latihan tari, lalu berteman hampir dua tahun."}, {"date": "2026", "title": "Nontoni & lamaran", "text": "Keluarga bertemu, dan lamaran berlangsung sederhana di rumah."}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "dress_code": {"text": "Kebaya atau batik, nuansa marun dan krem.", "colors": ["#6E1E24", "#F1E6CF", "#4F5B3A"]}, "theme": {"bg": "#F1E6CF", "fg": "#2E1C14", "accent": "#6E1E24", "card": "#EADCBF", "font_display": "Cormorant Garamond", "font_body": "Lora", "motif": "jawa-keraton"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}, "closing": {"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "couple": [{"full_name": "Sekar Ayu", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}}, {"full_name": "Bagus Wicaksono", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}}], "city": "Samarinda", "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-jawa-keraton' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-jawa-lengkung', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda"}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Cormorant Garamond", "font_body": "Lora", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}, "closing": {"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Dua tahun berjalan pelan: latihan bersama, pulang bersama, dan banyak cerita."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Kami melangkah ke ijab kabul dan panggih, dengan doa restu dari Anda."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "sampul": "lengkung", "huruf": "script", "city": "Samarinda", "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-jawa-lengkung' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-jawa-tanpa-foto', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda"}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Cormorant Garamond", "font_body": "Lora", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "instagram": "contoh.wisnu"}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Dua tahun berjalan pelan: latihan bersama, pulang bersama, dan banyak cerita."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Kami melangkah ke ijab kabul dan panggih, dengan doa restu dari Anda."}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "tanpa_foto": true, "city": "Samarinda", "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-jawa-tanpa-foto' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-jawa', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di lapangan sebelah pendopo."}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Vidaloka", "font_body": "Poppins", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Sering latihan bareng, lalu Wisnu mulai rutin mengantar Sekar pulang setelah latihan."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Ijab kabul di Masjid Al-Ikhlas, lalu panggih di pendopo bersama keluarga dan sahabat."}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "huruf": "script", "rundown": [{"time": "08.30", "title": "Tamu akad tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Upacara panggih"}, {"time": "11.30", "title": "Resepsi dan ramah tamah"}, {"time": "13.30", "title": "Foto bersama keluarga"}], "dress_code": {"text": "Batik atau kebaya, nuansa cokelat sogan dan krem.", "colors": ["#4A2C17", "#845E1C", "#C99A45", "#EBDDBE", "#F4EBD6"]}, "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Eyang Sastro Wiryo"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-jawa' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-kampung-pesta', 'kampung-pesta', '{"is_sample": true, "label": "Pernikahan", "names": ["Nadira", "Rizky"], "parents": "Putri dari Bapak Hendra & Ibu Lestari\nPutra dari Bapak Surya & Ibu Wulan", "date": "2027-09-18T11:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-18T08:00:00+08:00", "end": "2027-09-18T09:30:00+08:00", "place": "Rumah mempelai wanita, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-18T11:00:00+08:00", "end": "2027-09-18T14:00:00+08:00", "place": "Gedung Contoh, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FFF3DF", "fg": "#4A2130", "accent": "#B8304F", "card": "#FFFDF8", "font_display": "Marcellus", "font_body": "Nunito", "motif": "kampung-pesta"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Nadira Azzahra", "parents": "Putri pertama Bapak Hendra & Ibu Lestari", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.nadira"}, {"full_name": "Rizky Pratama", "parents": "Putra kedua Bapak Surya & Ibu Wulan", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.rizky"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2023", "title": "Foto berdua pertama", "text": "Antre bilik foto di pasar malam. Hasilnya buram, tapi masih kami simpan sampai sekarang.", "photo": {"src": "../themes/kampung-pesta/a/dekat-foto.webp", "alt": "Bilik foto di kampung", "w": 1080, "h": 760}}, {"date": "2026", "title": "Lamaran di bawah pohon", "text": "Rizky menggantung satu kertas di pohon belakang rumah. Nadira membacanya, lalu mengangguk.", "photo": {"src": "../themes/kampung-pesta/a/dekat-pohon.webp", "alt": "Pohon ucapan yang berbunga", "w": 1080, "h": 760}}, {"date": "2027", "title": "Hari ini", "text": "Sekampung ikut ramai, dan kalian sudah sampai di sini.", "photo": {"src": "../themes/kampung-pesta/a/dekat-pelaminan.webp", "alt": "Pelaminan di kampung pesta", "w": 1080, "h": 760}}], "gift": [{"bank": "Bank Contoh", "holder": "Nadira Azzahra", "number": "0000 1234 5678"}], "gift_address": {"name": "Nadira Azzahra", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "11.00", "title": "Resepsi dibuka"}, {"time": "13.00", "title": "Lempar buket"}], "dress_code": {"text": "Merah marun, krem, atau biru malam.", "colors": ["#7A1F36", "#FFF3DF", "#E9B35E", "#1B2F5E"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hendra", "Keluarga Besar Bapak Surya"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-kampung-pesta' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-kampung-pesta' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-kereta-malam', 'kereta-malam', '{"is_sample": true, "label": "Pernikahan", "names": ["Nadine", "Aksa"], "parents": "Putri dari Bapak Hartono & Ibu Mirna\nPutra dari Bapak Iskandar & Ibu Yulia", "date": "2027-06-12T18:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-06-12T16:00:00+08:00", "end": "2027-06-12T17:00:00+08:00", "place": "Rumah keluarga Bapak Hartono, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 15.30."}, {"title": "Resepsi Malam", "start": "2027-06-12T18:30:00+08:00", "end": "2027-06-12T21:30:00+08:00", "place": "Gedung Contoh, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FCEEE7", "fg": "#1B2547", "accent": "#22356F", "card": "#FFFAF3", "font_display": "Federo", "font_body": "Cabin", "motif": "kereta-malam", "bingkai": "jendela", "warna": [{"id": "", "nama": "Biru Malam", "accent": "#22356F"}, {"id": "marun", "nama": "Marun Beludru", "accent": "#7E2642"}, {"id": "hijau", "nama": "Hijau Gerbong", "accent": "#1F5247"}, {"id": "ungu", "nama": "Ungu Senja", "accent": "#5A2F6E"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Nadine Hartono", "parents": "Putri pertama Bapak Hartono & Ibu Mirna", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.nadine"}, {"full_name": "Aksa Iskandar", "parents": "Putra kedua Bapak Iskandar & Ibu Yulia", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.aksa"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Kursi yang tertukar", "text": "Aksa duduk di kursi Nadine di kereta malam ke Solo. Nadine membiarkannya, asal boleh menumpang isi daya ponsel.", "photo": {"src": "../themes/kereta-malam/a/cerita-1.webp", "alt": "Lukisan Solo tahun 1869", "w": 900, "h": 600}}, {"date": "2025", "title": "Fajar di Bromo", "text": "Dinginnya sampai cincin hampir jatuh ke pasir. Nadine bilang iya sebelum Aksa selesai bertanya.", "photo": {"src": "../themes/kereta-malam/a/cerita-2.webp", "alt": "Lukisan gunung Bromo tahun 1869", "w": 900, "h": 600}}, {"date": "2027", "title": "Berangkat berdua", "text": "Kali ini kursinya bersebelahan, dan kalian ikut di gerbong yang sama.", "photo": {"src": "../themes/kereta-malam/a/cerita-3.webp", "alt": "Lukisan pantai Anyer tahun 1869", "w": 900, "h": 600}}], "gift": [{"bank": "Bank Contoh", "holder": "Nadine Hartono", "number": "0000 5555 6666"}], "gift_address": {"name": "Nadine Hartono", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "16.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "17.00", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "18.30", "title": "Resepsi dibuka"}, {"time": "20.30", "title": "Lempar buket"}], "dress_code": {"text": "Biru malam, merah muda, marun, atau krem.", "colors": ["#22356F", "#E294A0", "#7E2642", "#FFF3E2"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hartono", "Keluarga Besar Bapak Iskandar"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-kereta-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-kereta-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-komik', 'komik', '{"is_sample": true, "label": "Ulang Tahun ke-7", "names": ["Bima"], "parents": "Anak dari Ayah Damar & Bunda Sekar", "date": "2027-02-21T15:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Pahlawan paling berani pun tetap butuh teman untuk tiup lilin. Datang ya!", "source": "Bima"}, "schedule": [{"title": "Pesta Ulang Tahun", "start": "2027-02-21T15:30:00+08:00", "end": "2027-02-21T18:00:00+08:00", "place": "Taman Bermain Pelangi, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#FFF4DC", "fg": "#17181C", "accent": "#0B6F6A", "card": "#FFFFFF", "font_display": "Bangers", "font_body": "Nunito", "motif": "komik", "bingkai": "M.05 0H1L.95 1H0Z"}, "jenis": "birthday", "tanpa_foto": true, "hero_stats": [{"label": "Keberanian", "nilai": 9}, {"label": "Suka kue", "nilai": 10}, {"label": "Tidur siang", "nilai": 3}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Rafa & Bunda', null, null from kenari.events where slug = 'contoh-komik' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-kota-neon', 'kota-neon', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Raka"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-10-16T19:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Kami bertemu di jalan pantai, waktu matahari tinggal separuh. Sejak itu semua perjalanan terasa lebih dekat kalau berdua.", "source": "Nadia & Raka"}, "schedule": [{"title": "Akad Nikah", "start": "2027-10-16T09:00:00+08:00", "end": "2027-10-16T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Resepsi", "start": "2027-10-16T19:00:00+08:00", "end": "2027-10-16T22:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan gedung, pintu masuk dari sisi timur."}], "theme": {"bg": "#140A26", "fg": "#FFF1F7", "accent": "#FF4FA3", "card": "#1F1038", "font_display": "Bungee", "font_body": "Jost", "motif": "kota-neon", "bingkai": "M.08 0H1V.92L.92 1H0V.08Z"}, "couple": [{"full_name": "Nadia Kirana", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari", "instagram": "contoh.nadia"}, {"full_name": "Raka Pratama", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "instagram": "contoh.raka"}], "photos": {"hero": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: wajah pasangan berdampingan", "w": 1080, "h": 1764, "pos": "50% 40%"}, "countdown": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan bergandengan tangan di depan pintu", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: wajah pasangan berdampingan", "w": 1080, "h": 1764}, {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan", "w": 1080, "h": 1620}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "story": [{"date": "2021", "title": "Jalan pantai", "text": "Motor Raka mogok di jalan pantai. Nadia lewat dan menawarkan tumpangan sampai bengkel."}, {"date": "2022", "title": "Misi sampingan", "text": "Dari bengkel jadi kopi sore, dari kopi sore jadi perjalanan akhir pekan keliling kota."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Raka datang melamar. Tanggal baik disepakati bersama."}, {"date": "2027", "title": "Misi utama", "text": "Akad di Masjid Al-Ikhlas, lalu pesta malam bersama keluarga dan sahabat."}], "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "dress_code": {"text": "Gaya pantai malam: kemeja motif, batik, atau busana formal warna pink, ungu, dan toska.", "colors": ["#FF4FA3", "#6A1A66", "#3EF0D9", "#FFB347", "#140A26"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "gift": [{"bank": "Bank Contoh", "holder": "Nadia Kirana", "number": "0000 1111 2222"}, {"bank": "Dompet Contoh", "holder": "Raka Pratama", "number": "0812 0000 0000"}], "gift_address": {"name": "Nadia Kirana", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "city": "Samarinda", "rundown": [{"time": "09.00", "title": "Akad nikah"}, {"time": "10.00", "title": "Ramah tamah keluarga"}, {"time": "19.00", "title": "Resepsi dibuka"}, {"time": "20.00", "title": "Dansa pertama pengantin"}, {"time": "21.00", "title": "Foto bersama keluarga dan sahabat"}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto"], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bro Dimas & Partner', null, null from kenari.events where slug = 'contoh-kota-neon' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-kutai-dayak', 'kutai-dayak', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Lestari", "Yohanes"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-07-17T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dua keluarga, satu rumah panjang. Terima kasih sudah datang menyaksikan.", "source": "Lestari & Yohanes"}, "schedule": [{"title": "Pemberkatan", "start": "2027-07-17T10:00:00+08:00", "end": "2027-07-17T11:30:00+08:00", "place": "Gereja Santo Yosef, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-07-17T18:30:00+08:00", "end": "2027-07-17T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#141110", "fg": "#F4EFE6", "accent": "#E3B23C", "card": "#221C19", "font_display": "Tenor Sans", "font_body": "Jost", "motif": "kutai-dayak"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Markus & Keluarga', null, null from kenari.events where slug = 'contoh-kutai-dayak' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-banjar', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Aulia", "Fikri"], "parents": "Putri dari Bapak H. Syahrani & Ibu Hj. Noorhayati\nPutra dari Bapak Ahmad Rizani & Ibu Siti Mariam", "date": "2027-05-22T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-05-22T09:00:00+08:00", "end": "2027-05-22T10:00:00+08:00", "place": "Masjid Baitul Muttaqien, Samarinda", "maps_query": "Islamic Center Samarinda"}, {"title": "Resepsi", "start": "2027-05-22T11:00:00+08:00", "end": "2027-05-22T14:00:00+08:00", "place": "Rumah keluarga mempelai wanita, Jl. Pahlawan, Samarinda", "maps_query": "Jalan Pahlawan Samarinda"}], "theme": {"bg": "#DCE8D4", "fg": "#1F3A2E", "accent": "#3F6B52", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#1F3A2E", "emas": "#D4AF6A", "lembut": "#DCE8D4"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Aulia Rahmah", "parents": "Putri kedua Bapak H. Syahrani & Ibu Hj. Noorhayati", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.aulia"}, {"full_name": "Muhammad Fikri", "parents": "Putra pertama Bapak Ahmad Rizani & Ibu Siti Mariam", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.fikri"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Satu kelas pengajian", "text": "Kami sering duduk di saf yang berseberangan setiap Kamis malam, tanpa pernah benar-benar berkenalan."}, {"date": "2025", "title": "Berkenalan", "text": "Kakak Aulia yang akhirnya memperkenalkan kami, lewat acara buka puasa keluarga."}, {"date": "2027", "title": "Menikah", "text": "Dengan restu kedua keluarga, kami melangkah ke akad di kota kelahiran kami, Samarinda."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Aulia Rahmah", "number": "0000 4444 6666"}], "gift_address": {"name": "Aulia Rahmah", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Samarinda", "dress_code": {"text": "Busana muslim formal bernuansa hijau tua, krem, atau emas lembut.", "colors": ["#1F3A2E", "#3F6B52", "#B8954A", "#EFE6D2", "#F8F3E8"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "banjar", "pojok": "buket-mawar", "gaya": "banjar"}, "racik": {"huruf": {"judul": "Gilda Display", "isi": "Jost"}, "bingkai": "kubah", "kartu": "kaca", "hitung": "kotak", "tombol": "garis"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-banjar' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-bugis', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nurul", "Rizal"], "parents": "Putri dari Bapak Andi Mappanyompa & Ibu Hj. Sitti Aisyah\nPutra dari Bapak Baharuddin & Ibu Hasnah", "date": "2027-06-12T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-12T10:00:00+08:00", "end": "2027-06-12T11:00:00+08:00", "place": "Masjid Al-Markaz Al-Islami, Makassar", "maps_query": "Masjid Al Markaz Makassar"}, {"title": "Resepsi", "start": "2027-06-12T19:00:00+08:00", "end": "2027-06-12T22:00:00+08:00", "place": "Gedung pertemuan keluarga, Makassar", "maps_query": "Makassar"}], "theme": {"bg": "#F3E1EE", "fg": "#2A0A26", "accent": "#8E1F6B", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#5A1650", "emas": "#E6B54A", "lembut": "#F3E1EE"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Andi Nurul Fadillah", "parents": "Putri dari Bapak Andi Mappanyompa & Ibu Hj. Sitti Aisyah", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.nurul"}, {"full_name": "Muhammad Rizal", "parents": "Putra dari Bapak Baharuddin & Ibu Hasnah", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.rizal"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Pantai Losari", "text": "Bertemu saat lari pagi di Losari, sama-sama selalu terlambat bangun."}, {"date": "2026", "title": "Mappettu ada", "text": "Dua keluarga bersepakat, uang panai dan tanggal pernikahan ditetapkan."}, {"date": "2027", "title": "Menikah", "text": "Akad pagi hari lalu resepsi malam bersama keluarga besar."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Andi Nurul Fadillah", "number": "0000 1212 3434"}], "gift_address": {"name": "Andi Nurul Fadillah", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Makassar", "dress_code": {"text": "Baju bodo atau busana formal bernuansa ungu, merah muda, dan emas.", "colors": ["#2A0A26", "#5A1650", "#8E1F6B", "#E6B54A", "#F3E1EE"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "bugis", "pojok": "buket-peony", "gaya": "bugis"}, "racik": {"huruf": {"judul": "Playfair Display", "isi": "Poppins"}, "bingkai": "oval", "kartu": "garis", "hitung": "pil", "tombol": "pil"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-bugis' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-dayak', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Maria", "Yohanes"], "parents": "Putri dari Bapak Petrus Lahang & Ibu Martha Ding\nPutra dari Bapak Paulus Juk & Ibu Lusia Uyang", "date": "2027-11-20T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Kasih itu sabar; kasih itu murah hati; ia tidak cemburu. Ia tidak memegahkan diri dan tidak sombong.", "source": "1 Korintus 13:4"}, "schedule": [{"title": "Pemberkatan Nikah", "start": "2027-11-20T10:00:00+08:00", "end": "2027-11-20T11:30:00+08:00", "place": "Gereja Katolik Santo Petrus, Tenggarong", "maps_query": "Tenggarong"}, {"title": "Resepsi", "start": "2027-11-20T18:00:00+08:00", "end": "2027-11-20T21:00:00+08:00", "place": "Lamin adat, Tenggarong", "maps_query": "Tenggarong"}], "theme": {"bg": "#F2E2B8", "fg": "#141414", "accent": "#B3261E", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#161616", "emas": "#E0A526", "lembut": "#F2E2B8"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Maria Lusiana", "parents": "Putri dari Bapak Petrus Lahang & Ibu Martha Ding", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.maria"}, {"full_name": "Yohanes Laing", "parents": "Putra dari Bapak Paulus Juk & Ibu Lusia Uyang", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.yohanes"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2020", "title": "Festival Erau", "text": "Bertemu saat sama-sama menari di panggung festival budaya Tenggarong."}, {"date": "2025", "title": "Lamaran", "text": "Keluarga Yohanes datang membawa seserahan sesuai adat."}, {"date": "2027", "title": "Menikah", "text": "Pemberkatan di gereja, lalu pesta adat di lamin bersama seluruh kampung."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Maria Lusiana", "number": "0000 1212 3434"}], "gift_address": {"name": "Maria Lusiana", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Tenggarong", "dress_code": {"text": "Busana adat atau formal bernuansa hitam, merah, dan kuning.", "colors": ["#141414", "#B3261E", "#E0A526", "#F2E2B8", "#FFFFFF"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "dayak", "pojok": "melati", "gaya": "dayak"}, "racik": {"huruf": {"judul": "Cinzel Decorative", "isi": "Josefin Sans"}, "bingkai": "persegi", "kartu": "bayang", "hitung": "besar", "tombol": "kotak"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-dayak' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-joglo', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Putri", "Dimas"], "parents": "Putri dari Bapak Haryo Sudarmo & Ibu Endang Lestari\nPutra dari Bapak Bambang Wicaksono & Ibu Retno Ayu", "date": "2027-09-18T08:00:00+07:00", "timezone": "Asia/Jakarta", "tz_label": "WIB", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-09-18T08:00:00+07:00", "end": "2027-09-18T09:00:00+07:00", "place": "Pendopo Ndalem, Kotagede, Yogyakarta", "maps_query": "Kotagede Yogyakarta"}, {"title": "Resepsi", "start": "2027-09-18T11:00:00+07:00", "end": "2027-09-18T13:30:00+07:00", "place": "Pendopo Ndalem, Kotagede, Yogyakarta", "maps_query": "Kotagede Yogyakarta"}], "theme": {"bg": "#F2DCD4", "fg": "#2A1A1C", "accent": "#5E1C26", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#4A1620", "emas": "#D9B26A", "lembut": "#F2DCD4"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Putri Ayu Lestari", "parents": "Putri bungsu Bapak Haryo Sudarmo & Ibu Endang Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.putri"}, {"full_name": "Dimas Wicaksono", "parents": "Putra kedua Bapak Bambang Wicaksono & Ibu Retno Ayu", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.dimas"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2020", "title": "Sanggar batik", "text": "Dimas belajar membatik di sanggar milik bude Putri, dan selalu kehabisan malam."}, {"date": "2024", "title": "Kain pertama", "text": "Kain batik pertama buatan Dimas yang layak pakai ia berikan untuk Putri."}, {"date": "2027", "title": "Menikah", "text": "Akad dan resepsi sederhana di pendopo keluarga, dengan gamelan dari teman-teman sanggar."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Putri Ayu Lestari", "number": "0000 5555 7777"}], "gift_address": {"name": "Putri Ayu Lestari", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Yogyakarta", "dress_code": {"text": "Batik atau kebaya bernuansa marun, cokelat, dan krem.", "colors": ["#2A1A1C", "#5E1C26", "#A0522D", "#E9DCC4", "#FBF6EC"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "joglo", "pojok": "buket-peony", "gaya": "joglo"}, "racik": {"huruf": {"judul": "Pinyon Script", "isi": "EB Garamond"}, "bingkai": "kubah", "kartu": "kertas", "hitung": "besar", "tombol": "pil"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-joglo' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-minang', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Rara", "Fadhil"], "parents": "Putri dari Bapak Syafrizal & Ibu Yusnita\nPutra dari Bapak Hendri Datuak Rajo & Ibu Rosmaini", "date": "2027-07-10T09:00:00+07:00", "timezone": "Asia/Jakarta", "tz_label": "WIB", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-07-10T09:00:00+07:00", "end": "2027-07-10T10:00:00+07:00", "place": "Masjid Raya Sumatera Barat, Padang", "maps_query": "Masjid Raya Sumatera Barat"}, {"title": "Baralek (Resepsi)", "start": "2027-07-10T11:00:00+07:00", "end": "2027-07-10T15:00:00+07:00", "place": "Rumah Gadang keluarga, Padang", "maps_query": "Padang"}], "theme": {"bg": "#F6E1D3", "fg": "#2B0A0A", "accent": "#7A1010", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#7A1010", "emas": "#E0B24A", "lembut": "#F6E1D3"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Rara Ananda", "parents": "Putri dari Bapak Syafrizal & Ibu Yusnita", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.rara"}, {"full_name": "Fadhil Rahman", "parents": "Putra dari Bapak Hendri Datuak Rajo & Ibu Rosmaini", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.fadhil"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2022", "title": "Satu rantau", "text": "Sama-sama merantau ke Jakarta, bertemu di arisan urang awak setiap bulan."}, {"date": "2026", "title": "Maminang", "text": "Keluarga Rara datang maminang ke rumah Fadhil, sesuai adat Minang."}, {"date": "2027", "title": "Baralek", "text": "Pulang kampung untuk akad dan baralek di ranah Minang."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Rara Ananda", "number": "0000 1212 3434"}], "gift_address": {"name": "Rara Ananda", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Padang", "dress_code": {"text": "Busana Minang atau batik bernuansa merah, emas, dan hitam.", "colors": ["#1A0505", "#7A1010", "#B8862B", "#E0B24A", "#F6E1D3"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "minang", "pojok": "ukir-emas", "gaya": "minang"}, "racik": {"huruf": {"judul": "Cinzel", "isi": "Lora"}, "bingkai": "kubah", "kartu": "kertas", "hitung": "kotak", "tombol": "kotak"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-minang' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis-sunda', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sarah", "Rizky"], "parents": "Putri dari Bapak Asep Sunarya & Ibu Euis Komariah\nPutra dari Bapak Dadang Hermawan & Ibu Nining Sumarni", "date": "2027-04-17T08:00:00+07:00", "timezone": "Asia/Jakarta", "tz_label": "WIB", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-04-17T08:00:00+07:00", "end": "2027-04-17T09:00:00+07:00", "place": "Masjid Pusdai, Bandung", "maps_query": "Pusdai Bandung"}, {"title": "Resepsi", "start": "2027-04-17T11:00:00+07:00", "end": "2027-04-17T14:00:00+07:00", "place": "Saung keluarga, Lembang", "maps_query": "Lembang"}], "theme": {"bg": "#DDEFE3", "fg": "#0D2A1C", "accent": "#1F7A4D", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#0F5132", "emas": "#F2C14E", "lembut": "#DDEFE3"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Sarah Nurhasanah", "parents": "Putri dari Bapak Asep Sunarya & Ibu Euis Komariah", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sarah"}, {"full_name": "Rizky Permana", "parents": "Putra dari Bapak Dadang Hermawan & Ibu Nining Sumarni", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.rizky"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2019", "title": "Kampus Dago", "text": "Satu kelompok tugas akhir, satu-satunya yang selalu datang tepat waktu."}, {"date": "2026", "title": "Neundeun omong", "text": "Keluarga Rizky datang menyampaikan niat baik ke rumah Sarah."}, {"date": "2027", "title": "Menikah", "text": "Akad pagi lalu syukuran di saung keluarga di Lembang."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Sarah Nurhasanah", "number": "0000 1212 3434"}], "gift_address": {"name": "Sarah Nurhasanah", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Bandung", "dress_code": {"text": "Kebaya Sunda atau batik bernuansa hijau, putih, dan kuning emas.", "colors": ["#0D2A1C", "#0F5132", "#1F7A4D", "#F2C14E", "#DDEFE3"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "sunda", "pojok": "melati", "gaya": "sunda"}, "racik": {"huruf": {"judul": "Cormorant Garamond", "isi": "Nunito Sans"}, "bingkai": "lengkung", "kartu": "bayang", "hitung": "pil", "tombol": "pil"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis-sunda' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-lukis', 'lukis', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Aulia", "Fikri"], "parents": "Putri dari Bapak H. Syahrani & Ibu Hj. Noorhayati\nPutra dari Bapak Ahmad Rizani & Ibu Siti Mariam", "date": "2027-05-22T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-05-22T09:00:00+08:00", "end": "2027-05-22T10:00:00+08:00", "place": "Masjid Baitul Muttaqien, Samarinda", "maps_query": "Islamic Center Samarinda"}, {"title": "Resepsi", "start": "2027-05-22T11:00:00+08:00", "end": "2027-05-22T14:00:00+08:00", "place": "Rumah keluarga mempelai wanita, Jl. Pahlawan, Samarinda", "maps_query": "Jalan Pahlawan Samarinda"}], "theme": {"bg": "#DCE8D4", "fg": "#1F3A2E", "accent": "#3F6B52", "card": "#FFFDF8", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "lukis", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z", "pita": "#1F3A2E", "emas": "#D4AF6A", "lembut": "#DCE8D4"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Aulia Rahmah", "parents": "Putri kedua Bapak H. Syahrani & Ibu Hj. Noorhayati", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.aulia"}, {"full_name": "Muhammad Fikri", "parents": "Putra pertama Bapak Ahmad Rizani & Ibu Siti Mariam", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.fikri"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Satu kelas pengajian", "text": "Kami sering duduk di saf yang berseberangan setiap Kamis malam, tanpa pernah benar-benar berkenalan."}, {"date": "2025", "title": "Berkenalan", "text": "Kakak Aulia yang akhirnya memperkenalkan kami, lewat acara buka puasa keluarga."}, {"date": "2027", "title": "Menikah", "text": "Dengan restu kedua keluarga, kami melangkah ke akad di kota kelahiran kami, Samarinda."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Aulia Rahmah", "number": "0000 4444 6666"}], "gift_address": {"name": "Aulia Rahmah", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Samarinda", "dress_code": {"text": "Busana muslim formal bernuansa hijau tua, krem, atau emas lembut.", "colors": ["#1F3A2E", "#3F6B52", "#B8954A", "#EFE6D2", "#F8F3E8"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "hiasan": {"latar": "banjar", "pojok": "buket-mawar", "gaya": "banjar"}, "racik": {"huruf": {"judul": "Gilda Display", "isi": "Jost"}, "bingkai": "kubah", "kartu": "kaca", "hitung": "kotak", "tombol": "garis"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-lukis' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-minimal', 'minimal', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Fajar"], "date": "2027-09-11T18:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "schedule": [{"title": "Pemberkatan & Resepsi", "start": "2027-09-11T18:30:00+08:00", "end": "2027-09-11T21:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di basement gedung, pintu masuk dari jalan samping."}, {"title": "Jamuan Keluarga & VIP", "start": "2027-09-11T17:00:00+08:00", "end": "2027-09-11T18:00:00+08:00", "place": "Ruang Anggrek, Samarinda", "maps_query": "Samarinda", "groups": ["vip"]}], "gift": [{"bank": "Bank Contoh", "holder": "Nadia Putri", "number": "0000 1111 2222"}], "theme": {"bg": "#FAFAF7", "fg": "#141414", "accent": "#9C3D2E", "card": "#F0EFEA", "font_display": "Bodoni Moda", "font_body": "Jost", "motif": "minimal"}, "story": [{"date": "2019", "title": "Satu kantor, beda lantai", "text": "Bertemu di lift setiap pagi selama setahun sebelum akhirnya menyapa."}, {"date": "2025", "title": "Lamaran", "text": "Disaksikan dua keluarga di rumah Nadia."}], "gallery": [{"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan", "w": 1080, "h": 1764}], "dress_code": {"text": "Nuansa netral: hitam, putih, atau krem.", "colors": ["#141414", "#FAFAF7", "#D8CBB3"]}, "rules": ["Acara khusus dewasa.", "Mohon tidak mengirim karangan bunga papan."], "livestream": {"url": "https://www.youtube.com/", "label": "Tonton siaran langsung", "note": "Bagi yang berhalangan hadir."}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan bergandengan tangan", "w": 1080, "h": 1620, "pos": "50% 60%"}, "hero": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan, tersenyum", "w": 1080, "h": 1764, "pos": "50% 30%"}, "countdown": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "couple": [{"full_name": "Nadia", "parents": ""}, {"full_name": "Fajar", "parents": ""}], "sampul": "atas", "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Kak Mega', null, null from kenari.events where slug = 'contoh-minimal' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'v1p9', 'Bapak Direktur & Ibu', 'vip', 2 from kenari.events where slug = 'contoh-minimal' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-peranakan', 'peranakan', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Mei Lan", "Kevin"], "parents": "Putri dari Bapak Lim Hok Seng & Ibu Tan Siu Lan\nPutra dari Bapak Wijaya Gunawan & Ibu Liem Hwa", "date": "2027-02-06T11:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dua hati menjadi satu, dua keluarga menjadi satu rumah. Kami mohon doa restu untuk langkah kami.", "source": "Mei Lan & Kevin"}, "schedule": [{"title": "Upacara Teh (Tea Pai)", "start": "2027-02-06T11:00:00+08:00", "end": "2027-02-06T13:00:00+08:00", "place": "Rumah keluarga mempelai wanita, Samarinda", "maps_query": "Samarinda", "notes": "Khusus keluarga. Parkir di depan rumah."}, {"title": "Resepsi", "start": "2027-02-06T18:30:00+08:00", "end": "2027-02-06T21:30:00+08:00", "place": "Restoran Bunga Teratai, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di area restoran."}], "theme": {"bg": "#FBF3E6", "fg": "#3B1210", "accent": "#A8231F", "card": "#F3E4CF", "font_display": "Yeseva One", "font_body": "Jost", "motif": "peranakan", "bingkai": "M.5 0A.5 .5 0 1 1 .5 1A.5 .5 0 1 1 .5 0Z"}, "couple": [{"full_name": "Lim Mei Lan", "parents": "Putri pertama Bapak Lim Hok Seng & Ibu Tan Siu Lan", "instagram": "contoh.meilan"}, {"full_name": "Kevin Wijaya", "parents": "Putra kedua Bapak Wijaya Gunawan & Ibu Liem Hwa", "instagram": "contoh.kevin"}], "tanpa_foto": true, "story": [{"date": "2019", "title": "Bertemu", "text": "Kami bertemu di paduan suara gereja dan klenteng yang sama-sama mengisi acara Cap Go Meh di Samarinda."}, {"date": "2021", "title": "Saling mengenal", "text": "Dari latihan bersama jadi makan bakmi tiap Sabtu, lalu saling mengenalkan keluarga."}, {"date": "2026", "title": "Sangjit", "text": "Keluarga Kevin datang membawa seserahan dalam nampan merah. Hari baik pernikahan disepakati."}, {"date": "2027", "title": "Menikah", "text": "Upacara teh untuk orang tua di pagi hari, lalu resepsi bersama keluarga dan sahabat."}], "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "dress_code": {"text": "Nuansa merah, emas, atau krem. Cheongsam, kebaya encim, atau batik dipersilakan.", "colors": ["#A8231F", "#C9973F", "#2D7F78", "#F3E4CF", "#3B1210"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "gift": [{"bank": "Bank Contoh", "holder": "Lim Mei Lan", "number": "0000 1111 2222"}, {"bank": "Dompet Contoh", "holder": "Kevin Wijaya", "number": "0812 0000 0000"}], "gift_address": {"name": "Lim Mei Lan", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "city": "Samarinda", "rundown": [{"time": "10.30", "title": "Keluarga berkumpul"}, {"time": "11.00", "title": "Upacara teh untuk orang tua dan sesepuh"}, {"time": "12.00", "title": "Makan siang keluarga"}, {"time": "18.30", "title": "Resepsi"}, {"time": "20.30", "title": "Foto bersama keluarga dan sahabat"}], "turut": ["Keluarga Besar Lim", "Keluarga Besar Wijaya", "Keluarga Besar Tan"], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Om Hendra & Keluarga', null, null from kenari.events where slug = 'contoh-peranakan' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-pesta', 'pesta', '{"is_sample": true, "label": "Sweet Seventeen", "names": ["Alya"], "date": "2027-07-30T19:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Satu malam, lampu disko, dan playlist yang sudah aku siapkan dari bulan lalu.", "source": "Alya"}, "schedule": [{"title": "Party", "start": "2027-07-30T19:00:00+08:00", "end": "2027-07-30T23:00:00+08:00", "place": "Taman Bermain Pelangi, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#1A0F24", "fg": "#F7EFFA", "accent": "#F2C14E", "card": "#2A1A3A", "font_display": "Righteous", "font_body": "Jost", "motif": "pesta"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Nayla', null, null from kenari.events where slug = 'contoh-pesta' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-pixel', 'pixel', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Laras", "Bima"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-02-14T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Player 2 telah bergabung. Petualangan baru dimulai.", "source": "Laras & Bima"}, "schedule": [{"title": "Akad Nikah", "start": "2027-02-14T10:00:00+08:00", "end": "2027-02-14T11:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-02-14T19:00:00+08:00", "end": "2027-02-14T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#1E2246", "fg": "#F7F1E3", "accent": "#FFC857", "card": "#2B3063", "font_display": "Pixelify Sans", "font_body": "Pixelify Sans", "motif": "pixel"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Sari & Keluarga', null, null from kenari.events where slug = 'contoh-pixel' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'p4m9', 'Dimas', null, null from kenari.events where slug = 'contoh-pixel' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-pusaka-senja', 'pusaka-senja', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Larasati", "Bima"], "parents": "Putri dari Bapak Hartono Wibisono & Ibu Sri Rahayu\nPutra dari Bapak Agus Setiawan & Ibu Dewi Kartika", "date": "2027-08-14T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-08-14T09:00:00+08:00", "end": "2027-08-14T10:00:00+08:00", "place": "Masjid Islamic Center, Samarinda", "maps_query": "Islamic Center Samarinda"}, {"title": "Resepsi", "start": "2027-08-14T19:00:00+08:00", "end": "2027-08-14T21:30:00+08:00", "place": "Pendopo Rumah Keluarga, Jl. Juanda, Samarinda", "maps_query": "Jalan Juanda Samarinda"}], "theme": {"bg": "#F7F3EB", "fg": "#1F1B18", "accent": "#A67C52", "card": "#FBF8F1", "font_display": "Bodoni Moda", "font_body": "Manrope", "motif": "pusaka-senja", "bingkai": "M0 1V.36C0 .16.22 0 .5 0S1 .16 1 .36V1Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Larasati Anindita", "parents": "Putri kedua Bapak Hartono Wibisono & Ibu Sri Rahayu", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.laras"}, {"full_name": "Bima Prakoso", "parents": "Putra pertama Bapak Agus Setiawan & Ibu Dewi Kartika", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.bima"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2019", "title": "Perpustakaan kampus", "text": "Kami berebut satu buku sejarah yang sama. Bima mengalah, lalu minta dipinjami setelah Laras selesai."}, {"date": "2023", "title": "Surat pertama", "text": "Bima menulis surat dengan tangan, karena katanya pesan singkat terlalu mudah dilupakan."}, {"date": "2026", "title": "Lamaran", "text": "Dua keluarga bertemu di ruang tamu rumah Laras, dengan teh hangat dan kue lapis."}, {"date": "2027", "title": "Menikah", "text": "Akad pagi hari, lalu malamnya makan bersama keluarga dan sahabat di pendopo."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Larasati Anindita", "number": "0000 2222 4444"}], "gift_address": {"name": "Larasati Anindita", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Samarinda", "dress_code": {"text": "Busana formal bernuansa krem, cokelat tua, atau emas lembut.", "colors": ["#1F1B18", "#6E4F35", "#A67C52", "#E7DCC9", "#F7F3EB"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-pusaka-senja' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-ruang-teduh', 'ruang-teduh', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Arga"], "parents": "Putri dari Bapak Rahmat Hidayat & Ibu Nur Aini\nPutra dari Bapak Teguh Santoso & Ibu Wening Asih", "date": "2027-10-09T16:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Rumah bukan tentang dinding dan atap, tapi tentang dengan siapa kita pulang.", "source": "Nadia & Arga"}, "schedule": [{"title": "Pemberkatan", "start": "2027-10-09T16:00:00+08:00", "end": "2027-10-09T17:00:00+08:00", "place": "Kapel Taman, Balikpapan", "maps_query": "Balikpapan"}, {"title": "Resepsi", "start": "2027-10-09T18:30:00+08:00", "end": "2027-10-09T21:00:00+08:00", "place": "Ruang Atrium, Jl. Jenderal Sudirman, Balikpapan", "maps_query": "Jalan Jenderal Sudirman Balikpapan"}], "theme": {"bg": "#F4F4F1", "fg": "#141413", "accent": "#5F6F58", "card": "#FFFFFF", "font_display": "Instrument Serif", "font_body": "Inter Tight", "motif": "ruang-teduh", "bingkai": "M0 0H1V1H0Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Nadia Kirana", "parents": "Putri dari Bapak Rahmat Hidayat & Ibu Nur Aini", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.nadia"}, {"full_name": "Arga Mahendra", "parents": "Putra dari Bapak Teguh Santoso & Ibu Wening Asih", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.arga"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2020", "title": "Satu meja kerja", "text": "Kami bertemu di studio arsitek yang sama. Arga selalu lupa membawa penggaris, Nadia selalu membawa dua."}, {"date": "2024", "title": "Rumah pertama di atas kertas", "text": "Iseng merancang rumah impian bersama, lalu sadar rancangannya sama-sama punya jendela besar menghadap timur."}, {"date": "2027", "title": "Menikah", "text": "Sore yang tenang di kapel taman, lalu makan malam sederhana bersama orang-orang terdekat."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Nadia Kirana", "number": "0000 3333 5555"}], "gift_address": {"name": "Nadia Kirana", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Balikpapan", "dress_code": {"text": "Semi formal dalam nada netral: putih tulang, abu batu, hijau sage.", "colors": ["#141413", "#8A9A82", "#C9B99A", "#E8E6E1", "#F4F4F1"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-ruang-teduh' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-rumah-kenari', 'rumah-kenari', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Alya", "Rendra"], "parents": "Putri dari Bapak Irwan Hidayat & Ibu Lestari Ningsih\nPutra dari Bapak Agus Firmansyah & Ibu Dewi Kartika", "date": "2027-09-19T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-19T08:00:00+08:00", "end": "2027-09-19T09:30:00+08:00", "place": "Aula Kenari, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-19T10:00:00+08:00", "end": "2027-09-19T13:00:00+08:00", "place": "Taman Kenari, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#F5EDDC", "fg": "#2F3128", "accent": "#2C4433", "card": "#FCF7EC", "font_display": "Marcellus", "font_body": "Lora", "motif": "rumah-kenari", "bingkai": "lengkung", "warna": [{"id": "", "nama": "Hijau Botol", "accent": "#2C4433"}, {"id": "biru", "nama": "Biru Senja", "accent": "#2A4358"}, {"id": "bata", "nama": "Merah Bata", "accent": "#74361F"}, {"id": "anggur", "nama": "Merah Anggur", "accent": "#5C2236"}, {"id": "kayu", "nama": "Cokelat Kayu", "accent": "#54391F"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Alya Rahmadani", "parents": "Putri pertama Bapak Irwan Hidayat & Ibu Lestari Ningsih", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.alya"}, {"full_name": "Rendra Firmansyah", "parents": "Putra kedua Bapak Agus Firmansyah & Ibu Dewi Kartika", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.rendra"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Satu meja", "text": "Kami duduk semeja di pernikahan teman, lalu mengobrol sampai kursi mulai dibereskan.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Rendra bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Dua keluarga makan malam bersama di rumah Alya. Cincinnya sempat tertinggal di mobil.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Alya Rahmadani", "number": "0000 3333 4444"}], "gift_address": {"name": "Alya Rahmadani", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Hijau zaitun, krem, atau cokelat muda.", "colors": ["#36472F", "#7C8462", "#CDBB93", "#EFE3CB"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Irwan Hidayat", "Keluarga Besar Bapak Agus Firmansyah"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-rumah-kenari' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-rumah-kenari' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-rumah-peranakan', 'rumah-peranakan', '{"is_sample": true, "label": "Pernikahan", "names": ["Laras", "Bima"], "parents": "Putri dari Bapak Hendra Wijaya & Ibu Lanny\nPutra dari Bapak Surya Gunawan & Ibu Meilan", "date": "2027-02-14T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Seia sekata dalam suka dan duka, rukun sampai rambut memutih bersama.", "source": "Doa kedua keluarga"}, "schedule": [{"title": "Upacara Minum Teh", "groups": ["keluarga"], "start": "2027-02-14T08:00:00+08:00", "end": "2027-02-14T09:30:00+08:00", "place": "Rumah keluarga Bapak Hendra Wijaya, Samarinda", "maps_query": "Samarinda", "notes": "Untuk keluarga kedua mempelai."}, {"title": "Resepsi", "start": "2027-02-14T10:00:00+08:00", "end": "2027-02-14T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FBF1DC", "fg": "#4A1420", "accent": "#8E1224", "card": "#FFF9EC", "font_display": "Marcellus", "font_body": "Alegreya Sans", "motif": "rumah-peranakan", "bingkai": "tengah", "warna": [{"id": "", "nama": "Merah Lak", "accent": "#8E1224"}, {"id": "giok", "nama": "Hijau Giok", "accent": "#14625A"}, {"id": "peony", "nama": "Merah Peony", "accent": "#A82450"}, {"id": "biru", "nama": "Biru Porselen", "accent": "#23508C"}, {"id": "kayu", "nama": "Kayu Tua", "accent": "#6B3A1C"}]}, "photos": {"cover": {"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 30%"}, "hero": {"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Laras Wijaya", "parents": "Putri pertama Bapak Hendra Wijaya & Ibu Lanny", "photo": {"src": "../events/foto-contoh/peranakan-wanita.jpg", "alt": "Foto contoh: potret pengantin wanita", "w": 900, "h": 1200, "pos": "50% 30%"}, "instagram": "contoh.laras"}, {"full_name": "Bima Gunawan", "parents": "Putra kedua Bapak Surya Gunawan & Ibu Meilan", "photo": {"src": "../events/foto-contoh/peranakan-pria.jpg", "alt": "Foto contoh: potret pengantin pria", "w": 900, "h": 1200, "pos": "50% 30%"}, "instagram": "contoh.bima"}], "gallery": [{"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 14%"}, {"src": "../events/foto-contoh/peranakan-angpao.jpg", "alt": "Foto contoh: pengantin wanita menebar angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "../events/foto-contoh/peranakan-sepatu.jpg", "alt": "Foto contoh: pengantin pria memasangkan sepatu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "../events/foto-contoh/peranakan-teman.jpg", "alt": "Foto contoh: pengantin pria dan dua temannya memegang angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2021", "title": "Salah meja", "text": "Bima duduk di meja yang salah di pesta sepupunya. Laras yang menunjukkan kursinya, lalu mereka mengobrol sampai lampu gedung dimatikan.", "photo": {"src": "../events/foto-contoh/peranakan-teman.jpg", "alt": "Foto contoh: pengantin pria dan dua temannya memegang angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Belajar kue lapis", "text": "Bima belajar membuat kue lapis dari nenek Laras. Tiga loyang pertama gosong, yang keempat habis sore itu juga.", "photo": {"src": "../events/foto-contoh/peranakan-kartu.jpg", "alt": "Foto contoh: pasangan memegang kartu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Bima datang membawa dua belas baki. Laras menjawab iya sebelum pertanyaannya selesai.", "photo": {"src": "../events/foto-contoh/peranakan-sepatu.jpg", "alt": "Foto contoh: pengantin pria memasangkan sepatu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Laras Wijaya", "number": "0000 3333 4444"}], "gift_address": {"name": "Laras Wijaya", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Upacara minum teh", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Merah, merah muda, hijau giok, atau krem.", "colors": ["#8E1224", "#E79AA8", "#175850", "#F4E6C9"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hendra Wijaya", "Keluarga Besar Bapak Surya Gunawan"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-rumah-peranakan' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-rumah-peranakan' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-scrapbook', 'scrapbook', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Raka"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-05-08T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-05-08T10:00:00+08:00", "end": "2027-05-08T11:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-05-08T19:00:00+08:00", "end": "2027-05-08T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#2A1215", "fg": "#F7EDE6", "accent": "#E8B4A0", "card": "#4A2328", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "scrapbook"}, "photos": {"hero": {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620, "pos": "50% 55%"}, "countdown": {"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di bawah pepohonan", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berfoto berdua", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620}], "couple": [{"full_name": "Nadia", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Raka", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Sari & Keluarga', null, null from kenari.events where slug = 'contoh-scrapbook' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'p4m9', 'Dimas', null, null from kenari.events where slug = 'contoh-scrapbook' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-segel-lilin', 'segel-lilin', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Anindya", "Raka"], "parents": "Putri dari Bapak Hendra Wijaya & Ibu Laras Pertiwi\nPutra dari Bapak Bagus Santosa & Ibu Ratih Kusuma", "date": "2027-03-27T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Beberapa janji ditulis dengan tinta dan disegel dengan lilin, supaya tidak ada yang lupa siapa yang menulisnya.", "source": "Anindya & Raka"}, "schedule": [{"title": "Akad Nikah", "start": "2027-03-27T10:00:00+08:00", "end": "2027-03-27T11:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-03-27T19:00:00+08:00", "end": "2027-03-27T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F5F0E7", "fg": "#2E2924", "accent": "#7E2430", "card": "#FBF8F2", "font_display": "Cormorant Garamond", "font_body": "Figtree", "motif": "segel-lilin"}, "photos": {"hero": {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620, "pos": "50% 55%"}, "countdown": {"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di bawah pepohonan", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berfoto berdua", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620}], "couple": [{"full_name": "Anindya Paramitha", "parents": "Putri dari Bapak Hendra Wijaya & Ibu Laras Pertiwi"}, {"full_name": "Raka Adiputra", "parents": "Putra dari Bapak Bagus Santosa & Ibu Ratih Kusuma"}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bu Ratna & Keluarga', null, null from kenari.events where slug = 'contoh-segel-lilin' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-serambi-malam', 'serambi-malam', '{"is_sample": true, "label": "Walimatul ''Ursy", "names": ["Aisyah", "Fahri"], "parents": "Putri dari Bapak Irwan Hidayat & Ibu Lestari Ningsih\nPutra dari Bapak Agus Firmansyah & Ibu Dewi Kartika", "date": "2027-09-19T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-19T08:00:00+08:00", "end": "2027-09-19T09:30:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-19T10:00:00+08:00", "end": "2027-09-19T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#0E2F38", "fg": "#F4EAD2", "accent": "#EBCB8B", "card": "#143E47", "font_display": "EB Garamond", "font_body": "Alegreya Sans", "motif": "serambi-malam", "bingkai": "data:image/webp;base64,UklGRkQEAABXRUJQVlA4IDgEAAAwFACdASo8AGsAPt1oq1CopiOiqTQJmRAbiUAYR4as/Fc/LW0x7SAi1atcg0uZaAvpB6Dfwy81QpdhZeAJbYB9K9Ad7f0Qh+sW3ZF3fe8d8d8KwurMBah2ebIGm+H4QLIrrmU7zQ3d5GXYuhem056VT826bIVyURrflnm1DrdEZrgvP/qHzIhx94jSNTk5ubl6C5gPfz6R6t8Jy6lff1aEYPQAUlR3r6oKhAD+2tBm/1gJOk4ja7OdfYgmJOCo8p17BaEViKoTIpf1e77gA1VKeq3Hl86PJ5lefhYjT8/iWil/cu01GO5MS+n4DwP06P9VUUykudepQ5HtIIgEqp/DQeysfgZIsacXnJRLYydiQ0vSuvz3fEDQ1Xd/Shk9z50kRb6Vj2nYD9ziKuR9OQbXLLirtgY7+K8EFK1NoHtoeJZhn8z13KkSdBtcjFKyTqMMJfIA5uJUruuPs2B/JXS8PojLKWBS46qcjFQGiSXpBIeECwJBSs80Q8H0diYmuexxxpM9GYFmhHRzy/bmypFPC8lR0hdargnexW+/DIbFmTbsIGpm1vJEhM8jQbFkZxA4TxspYOjBWaTto9bTLk6rUoxdvspgZfm28yHiEsoeWgOkt5i3pVhBS1mFDIjwbip7Cu7QnTxBGqfrbOq3djqSuNTqsIn+IOEB4hchiGAYXwoF0TTsuLbZN7ysNW4yZGEPVyQ2jGFeuhxDkWLCJYX+quVNDFJQbKykGvXNtX0/HS5yOfL0iZQKoRXinq8UnmNJQ9PQ/NHCZ4QaVnuKIqtFFj1goRZF8z7Vnm8xA7Uw4OfQTEvYDl3xknAlhA0ZenvY1EmBUneQXvuOgYL/2SYxU4Ae4BF3geT4yi1zhJjd1SvkLUft08s6Cv9Op6Oz5rV80+i3Oh6KgiGYEaGcigCIEforSSZmy6IlpWleBYqZtSas1lj/2Ivn9W5RyHnzrFtVAFqggfHn1MNdamCC3+gBHLFdcEqPVyYzteUcIsHlFXQ4uJH+5mZGalu/w9EhE9WYnsnKl8o+DWva8LgfFrEKG1A7KNjCi/agU3DSOIHLzlQI/PikYi/oi5Dfmtr4qty0+4+t3vQvuGulTk1ZHWTxcVMKCQbYZbObadDVBFQNfcfAg8AJbb8Jkazu4kodWQ3nmIAXvA37Hahkog0gXzcJEno9iPgfDZZESx6Xii/lXx2zBIr75mgt95hzmoHY+DuUb7D5l5BRTS7TZiBbutkiIGq/h/7VZaRdDm94AZuo1CIT9aWgChj4KiSW0L7yeAEuvCIn/ygl1DEcRDcXfFk+UmMexlPcVaQp4J7pKHp8zeuyS66YaKypcwhE1sbcU1l1MkfaibXv9ZbQPzGvRO+17QG0hvGtccju9CC2ib5rBrg5uqK0u/CiXVHNo/1AmMZdxcMNsvQrYNdjd+Eg0oq1CNWVYn+AAAA=", "warna": [{"id": "", "nama": "Emas", "accent": "#EBCB8B"}, {"id": "perak", "nama": "Perak Bulan", "accent": "#DCE3DE"}, {"id": "mawar", "nama": "Emas Mawar", "accent": "#EDBFA6"}, {"id": "gading", "nama": "Gading", "accent": "#F3E6C8"}, {"id": "zaitun", "nama": "Hijau Zaitun", "accent": "#CBD8A6"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Aisyah Nabila", "parents": "Putri pertama Bapak Irwan Hidayat & Ibu Lestari Ningsih", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.aisyah"}, {"full_name": "Fahri Ramadhan", "parents": "Putra kedua Bapak Agus Firmansyah & Ibu Dewi Kartika", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.fahri"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Satu meja", "text": "Kami duduk semeja di pernikahan teman, lalu mengobrol sampai kursi mulai dibereskan.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Fahri bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Dua keluarga makan malam bersama di rumah Aisyah. Cincinnya sempat tertinggal di mobil.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Aisyah Nabila", "number": "0000 3333 4444"}], "gift_address": {"name": "Aisyah Nabila", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Hijau tua, krem, atau emas pucat.", "colors": ["#1D4A52", "#8FA89A", "#E3CD9E", "#F4EAD2"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Irwan Hidayat", "Keluarga Besar Bapak Agus Firmansyah"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from kenari.events where slug = 'contoh-serambi-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from kenari.events where slug = 'contoh-serambi-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-strip', 'strip', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Raka"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Gedung Serbaguna Nusantara, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di lapangan sebelah pendopo."}], "theme": {"bg": "#F6F1E7", "fg": "#2B2421", "accent": "#856536", "card": "#FFFDF8", "font_display": "Young Serif", "font_body": "Jost", "motif": "strip"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Nadia Kirana Putri", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Raka Adhitya Pratama", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami pertama kali berfoto berdua di photobooth pesta kawan. Stripnya masih kami simpan."}, {"date": "2022", "title": "Saling mengenal", "text": "Sering latihan bareng, lalu Raka mulai rutin mengantar Nadia pulang setelah latihan."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Raka datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Ijab kabul di Masjid Al-Ikhlas, lalu panggih di pendopo bersama keluarga dan sahabat."}], "gift": [{"bank": "Bank Contoh", "holder": "Nadia Kirana Putri", "number": "0000 1111 2222"}], "gift_address": {"name": "Nadia Kirana Putri", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "acara"}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.30", "title": "Tamu akad tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Upacara panggih"}, {"time": "11.30", "title": "Resepsi dan ramah tamah"}, {"time": "13.30", "title": "Foto bersama keluarga"}], "dress_code": {"text": "Batik atau kebaya, nuansa cokelat sogan dan krem.", "colors": ["#4A2C17", "#845E1C", "#C99A45", "#EBDDBE", "#F4EBD6"]}, "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Eyang Sastro Wiryo"], "booth": {"template": "garis"}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-strip' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-surat', 'surat', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Wulan", "Arif"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-03-27T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Kami dulu berkirim surat setiap minggu. Kali ini, surat terakhir sebelum kami tinggal serumah.", "source": "Wulan & Arif"}, "schedule": [{"title": "Akad Nikah", "start": "2027-03-27T10:00:00+08:00", "end": "2027-03-27T11:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-03-27T19:00:00+08:00", "end": "2027-03-27T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F3EAD8", "fg": "#2B2A3A", "accent": "#2F4A7A", "card": "#EADFC8", "font_display": "IM Fell English", "font_body": "Jost", "motif": "surat"}, "photos": {"hero": {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620, "pos": "50% 55%"}, "countdown": {"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1762708551197-24c74ea894b8?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di bawah pepohonan", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762709414221-f8011b8ffcef?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berfoto berdua", "w": 1080, "h": 720}, {"src": "https://images.unsplash.com/photo-1762708551194-de4ef6baff9b?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di taman", "w": 1080, "h": 1620}], "couple": [{"full_name": "Wulan", "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Arif", "parents": "Putra dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bu Ratna & Keluarga', null, null from kenari.events where slug = 'contoh-surat' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-taman', 'taman', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nayla", "Arkan"], "parents": "Putri dari Bapak Hendra Gunawan & Ibu Rina Marlina\nPutra dari Bapak Ferry Santoso & Ibu Dewi Anggraini", "date": "2027-11-06T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-11-06T10:00:00+08:00", "end": "2027-11-06T11:00:00+08:00", "place": "Masjid Agung At-Taqwa, Balikpapan", "maps_query": "Masjid Agung At Taqwa Balikpapan"}, {"title": "Resepsi", "start": "2027-11-06T18:30:00+08:00", "end": "2027-11-06T21:00:00+08:00", "place": "Taman Kota, Balikpapan", "maps_query": "Balikpapan"}], "theme": {"bg": "#EEF2EC", "fg": "#2F3D30", "accent": "#B4657A", "card": "#FFFFFF", "font_display": "Cormorant Garamond", "font_body": "Jost", "motif": "taman", "bingkai": "M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Nayla Putri Gunawan", "parents": "Putri pertama Bapak Hendra Gunawan & Ibu Rina Marlina", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.nayla"}, {"full_name": "Arkan Santoso", "parents": "Putra kedua Bapak Ferry Santoso & Ibu Dewi Anggraini", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.arkan"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2022", "title": "Pameran bunga", "text": "Nayla menjaga stan mawar, Arkan datang membeli satu pot dan kembali minggu depannya."}, {"date": "2026", "title": "Lamaran", "text": "Arkan datang membawa keluarga dan sebuket mawar putih."}, {"date": "2027", "title": "Menikah", "text": "Akad pagi hari, lalu resepsi di taman saat matahari terbenam."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Nayla Putri Gunawan", "number": "0000 8888 2222"}], "gift_address": {"name": "Aulia Rahmah", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "city": "Balikpapan", "dress_code": {"text": "Busana formal bernuansa hijau sage, merah muda, atau putih.", "colors": ["#4F6450", "#7E9580", "#B4657A", "#F6E9EA", "#FFFFFF"]}, "siaran": {"url": "https://www.youtube.com/", "label": "Akad disiarkan langsung untuk keluarga dan sahabat yang belum bisa hadir."}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from kenari.events where slug = 'contoh-taman' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-ulang-tahun-anak', 'ulang-tahun-anak', '{"is_sample": true, "label": "Ulang Tahun ke-5", "names": ["Kenzo"], "parents": "Anak dari Ayah Rendra & Bunda Melati", "date": "2027-02-21T15:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Ayo main, makan kue, dan tiup lilin bareng Kenzo!", "source": "Kenzo"}, "schedule": [{"title": "Pesta Ulang Tahun", "start": "2027-02-21T15:30:00+08:00", "end": "2027-02-21T18:00:00+08:00", "place": "Taman Bermain Pelangi, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#FFF7DE", "fg": "#2A2A3A", "accent": "#E2483F", "card": "#FFFFFF", "font_display": "Baloo 2", "font_body": "Baloo 2", "motif": "ulang-tahun-anak"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Rafa & Bunda', null, null from kenari.events where slug = 'contoh-ulang-tahun-anak' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into kenari.events(slug, style, config, status, owner) values ('contoh-vinyl', 'vinyl', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Dimas", "Ayu"], "parents": "Putra dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutri dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-08-21T19:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Lagu yang sama, diputar berulang-ulang, dan kami belum pernah bosan.", "source": "Dimas & Ayu"}, "schedule": [{"title": "Akad Nikah", "start": "2027-08-21T09:00:00+08:00", "end": "2027-08-21T10:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi & Dansa", "start": "2027-08-21T19:00:00+08:00", "end": "2027-08-21T22:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#17120F", "fg": "#F3E9DA", "accent": "#E0A93B", "card": "#241C17", "font_display": "Gloock", "font_body": "Jost", "motif": "vinyl"}, "photos": {"hero": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan, tersenyum", "w": 1080, "h": 1764, "pos": "50% 30%"}, "countdown": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "gallery": [{"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan", "w": 1080, "h": 1764}], "couple": [{"full_name": "Dimas", "parents": "Putra dari Bapak Hadi Santoso & Ibu Ratna Wulandari"}, {"full_name": "Ayu", "parents": "Putri dari Bapak Suryo Pranoto & Ibu Endah Lestari"}], "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into kenari.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Mas Bayu & Partner', null, null from kenari.events where slug = 'contoh-vinyl' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;

-- ===================== Khusus project bersama (bukan dari file produk)
-- Member Kolam Koi juga bisa membuat akun di sini, jadi "akun pertama otomatis jadi pemilik" dimatikan: tidak ada trigger
-- di auth.users, dan klaim_pemilik_pertama hanya menjawab "apakah saya pemilik". Pemilik baru: lihat supabase/USAHA.md.
drop trigger if exists dk_pemilik_pertama on auth.users;
create or replace function kenari.klaim_pemilik_pertama() returns boolean language sql stable security definer set search_path = kenari as $$
  select exists (select 1 from pemilik where user_id = auth.uid());
$$;
